"""Phase 2. Bluetooth advertisements identify candidates. Signed probes verify
each reachable phone and return a row of its directed neighbor graph."""
from __future__ import annotations
import asyncio
import base64
from collections import deque
import hashlib
import heapq
import hmac
import ipaddress
import json
import re
import secrets
import socket
import time
from .transport import NETWORKS

IDS = 'BCDE'
PORT = 43619
PREFIX = 'f25ad1a0-f24b-4939-b6f2-'
WRITE = 'f25ad1a2-f24b-4939-b6f2-163c8c91fec0'
READ = 'f25ad1a3-f24b-4939-b6f2-163c8c91fec0'
REASONS = {
    'P':'manually paused on the phone', 'N':'no recent beacon from the next phone',
    'C':'two nearby phones have the same letter', 'K':'receiver rejected the text or encryption key',
    'A':'Bluetooth permission denied', 'B':'Bluetooth is off',
    'T':'next hop timed out', 'G':'Bluetooth connection or service failed',
    'R':'no matching downstream receipt'
}

class LinkFailure(Exception):
    pass

def private(ip):
    try:
        return any(ipaddress.IPv4Address(ip) in n for n in NETWORKS)
    except (TypeError,ValueError):
        return False

def tag(pin):
    return hashlib.sha256(('pea3:'+pin).encode()).hexdigest()[:8]

def mac(pin, value):
    data=hmac.digest(pin.encode(),value.encode(),'sha256')[:8]
    return base64.urlsafe_b64encode(data).decode().rstrip('=')

def packet(pin,mid,route,kind,text):
    proof=mac(pin,'|'.join([mid,route,kind,text]))
    body=dict(i=mid,r=route,k=kind,t=text,s=proof)
    return (json.dumps(body,separators=(',',':'),ensure_ascii=False)+'\n').encode(),proof

def check_reply(pin,proof,reply):
    body=reply[:-11]
    if not re.fullmatch(r'(?:D|P[0-9a-f]{2}[0-7][0-9]{4}[01]|F[B-E][A-Z])',body):
        raise LinkFailure('No matching receipt. Check the room code and app version.')
    if not reply.isascii() or not hmac.compare_digest(mac(pin,proof+'|'+body),reply[-11:]):
        raise LinkFailure('Receipt did not match this packet.')
    if body.startswith('F'):
        raise LinkFailure(body[1]+' reported '+REASONS.get(body[2],'an unknown link failure')+'.')
    return body

def weight(rssi):
    return min(9,max(1,(-rssi-30)//6))

def lan_candidate(pin,query,raw,source):
    """Only accept a response for this discovery cycle, from the advertised IP."""
    try:
        line=raw.decode('ascii')
        prefix,letter,ip,sig=line.rsplit('|',3)
        if prefix==query and letter in list(IDS) and ip==source and private(ip):
            if hmac.compare_digest(mac(pin,line.rsplit('|',1)[0]),sig):
                return letter,ip
    except (UnicodeError,ValueError):
        pass

async def lan_discover(pin,hint):
    query='PEA3|'+tag(pin)+'|'+secrets.token_hex(6)
    found=set()
    with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as sock:
        sock.setsockopt(socket.SOL_SOCKET,socket.SO_BROADCAST,1)
        sock.bind(('',0))
        sock.setblocking(False)
        loop=asyncio.get_running_loop()
        for host in (['255.255.255.255',hint] if hint else ['255.255.255.255']):
            try:
                await loop.sock_sendto(sock,query.encode(),(host,PORT))
            except OSError:
                pass
        try:
            async with asyncio.timeout(1.1):
                while True:
                    raw,addr=await loop.sock_recvfrom(sock,160)
                    result=lan_candidate(pin,query,raw,addr[0])
                    if result:found.add(result)
        except (TimeoutError,OSError):
            pass
    return sorted(found)

async def ble_discover(pin):
    from bleak import BleakScanner
    seen=await BleakScanner.discover(timeout=3.2,return_adv=True)
    stem=PREFIX+tag(pin)
    peers=[]
    for device,ad in seen.values():
        for raw in ad.service_uuids or []:
            uuid=raw.lower()
            if uuid.startswith(stem) and re.fullmatch('[b-e][0-9]{3}',uuid[32:]):
                peers.append((uuid[32].upper(),device,ad.rssi))
                break
    return peers

async def exchange(transport,peer,raw,hops):
    async with asyncio.timeout(14*hops+4):
        if transport=='wifi':
            if not private(peer):raise LinkFailure('LAN address rejected.')
            reader,writer=await asyncio.wait_for(asyncio.open_connection(peer,PORT,limit=64),3)
            try:
                writer.write(raw)
                await writer.drain()
                return (await reader.readuntil(b'\n')).strip().decode('ascii')
            finally:
                writer.close()
        from bleak import BleakClient
        async with BleakClient(peer,timeout=8) as client:
            for i in range(0,len(raw),20):
                await client.write_gatt_char(WRITE,raw[i:i+20],response=True)
            while True:
                answer=bytes(await client.read_gatt_char(READ,use_cached=False)).decode('ascii')
                if answer!='W':return answer
                await asyncio.sleep(.22)

def battery_penalty(battery,enabled):
    if not enabled or battery is None:return 0
    return 9 if battery<15 else 4 if battery<30 else 0

def routes(edges,nodes,dest,mode='auto',smart=True):
    """Uniform cost expansion of loop-free paths. Keep alternatives for retry."""
    queue=[(0,0,'A',(),0)]
    result=[]
    while queue:
        score,hops,path,kinds,penalty=heapq.heappop(queue)
        u=path[-1]
        if u==dest:
            if mode=='via' and (len(path)<3 or path[1]!='B' or kinds[0]!='ble'):continue
            result.append(dict(route=path,kinds=list(kinds),cost=score,penalty=penalty))
            continue
        if mode=='direct' and hops:continue
        extra=0 if u=='A' else battery_penalty(nodes.get(u,{}).get('battery'),smart)
        for e in edges:
            v=e['b']
            if e['a']!=u or v in path or not e.get('on',True):continue
            if any(nodes.get(n,{}).get('paused') for n in (u,v)):continue
            if mode=='via' and u=='A' and (v!='B' or e['type']!='ble'):continue
            if mode=='ble' and e['type']!='ble':continue
            heapq.heappush(queue,(score+e['cost']+extra,hops+1,path+v,kinds+(e['type'],),penalty+extra))
    # On an exact tie for the same path, prefer the direct LAN transport.
    result.sort(key=lambda p:(p['cost'],len(p['route']),p['route'],p['kinds'][0]!='wifi'))
    return result

def breadth(edges,nodes):
    q=deque(['A'])
    visited={'A'}
    order=[]
    while q:
        u=q.popleft()
        for e in edges:
            v=e['b']
            if u==e['a'] and v not in visited and e.get('on',True) and not nodes.get(v,{}).get('paused'):
                q.append(v)
                visited.add(v)
                order.append(v)
    return order

def why(exc):
    if isinstance(exc,LinkFailure):return str(exc)
    if isinstance(exc,TimeoutError):return 'Connection or receipt timed out.'
    if isinstance(exc,ImportError):return 'Install Bleak using Start-Paighaam.bat.'
    if isinstance(exc,PermissionError):return 'Access denied. Check local Bluetooth permissions.'
    if isinstance(exc,ConnectionRefusedError):return 'The phone refused the connection. Check Start mesh.'
    if isinstance(exc,ConnectionError):return 'Connection closed before the receipt arrived.'
    if isinstance(exc,OSError):return 'Operating system reported a network error.'
    if 'bluetooth' in str(exc).lower() and ('off' in str(exc).lower() or 'powered' in str(exc).lower()):
        return 'The laptop Bluetooth adapter reported a power problem.'
    return type(exc).__name__+' during radio access. Check Bluetooth and device support.'

class Mesh:
    def __init__(self,ble=ble_discover,lan=lan_discover,send=exchange):
        self.ble,self.lan,self.exchange=ble,lan,send
        self.fingerprint=None
        self.previous={}
        self.last_seen={}
        self.last_route={}
        self.log=deque(maxlen=100)
        self.snapshot=None

    def event(self,msg):
        self.log.appendleft(dict(time=round(time.time()*1000),text=msg))

    async def ask(self,pin,path,kind,mid,text):
        route=path['route']
        raw,proof=packet(pin,mid,route,kind,text)
        transport=path['kinds'][0]
        peer=self.peers[(route[1],transport)]
        answer=await self.exchange(transport,peer,raw,len(route)-1)
        return check_reply(pin,proof,answer)

    async def scan(self,pin,hint=''):
        self.snapshot=None
        self.peers={}
        nodes,edges,issues,failures={},{},[],{}
        seen={}
        def add(n,transport,peer,cost):
            k=(n,transport)
            if k in seen and seen[k]!=peer:
                failures[n]='Duplicate '+n+' IDs. Assign a different letter on each phone.'
                return
            seen[k]=peer
            self.peers[k]=peer
            edges['A',n,transport]=dict(a='A',b=n,type=transport,cost=cost)
        ble,lan=await asyncio.gather(self.ble(pin),self.lan(pin,hint),return_exceptions=True)
        if isinstance(ble,Exception):issues.append('Laptop Bluetooth · '+why(ble))
        else:
            for n,device,rssi in ble:add(n,'ble',device,weight(rssi))
        if isinstance(lan,Exception):issues.append('LAN discovery · '+why(lan))
        else:
            for n,ip in lan:add(n,'wifi',ip,1)
        # A manual IP for C should also work when a LAN blocks UDP. An
        # authenticated probe over TCP is still required before using that link.
        if hint and ('C','wifi') not in seen and not any(ip==hint for (n,t),ip in seen.items() if t=='wifi'):
            add('C','wifi',hint,1)
        conflicts=set(failures)
        for e in edges.values():
            if e['b'] in conflicts:e['on']=False
        # Query direct neighbors first, then phones reachable only through them.
        tried=set()
        while True:
            todo=[]
            for n in IDS:
                if n in nodes or n in conflicts:continue
                for p in routes(edges.values(),nodes,n):
                    key=(p['route'],p['kinds'][0])
                    if key not in tried and all(v in nodes for v in p['route'][1:-1]):
                        todo.append((n,p,key));break
            if not todo or len(tried)>=12:break
            n,p,key=min(todo,key=lambda t:(len(t[1]['route']),t[1]['cost'],t[0]))
            tried.add(key)
            try:
                status=await self.ask(pin,p,'probe',secrets.token_hex(8),'')
                if not status.startswith('P'):raise LinkFailure('Expected a status report.')
                battery=int(status[1:3],16)
                flags=int(status[3])
                paused=status[8]=='1'
                reason=('Manually paused on phone '+n+'.' if paused else
                        'Bluetooth is off. LAN is available.' if flags&2 else
                        'Phone reports a Bluetooth scan error.' if flags&4 else
                        'Status confirmed over '+('Wi-Fi' if p['kinds'][0]=='wifi' and len(p['route'])==2 else 'Bluetooth')+'.')
                nodes[n]=dict(id=n,battery=battery if battery<=100 else None,wifi=bool(flags&1),
                              paused=paused,online=not paused,reason=reason)
                self.last_seen[n]=round(time.time()*1000)
                self.last_route[n]=p['route']
                if not paused:
                    for v,cost in zip(IDS,status[4:8]):
                        if v!=n and cost!='0' and v not in conflicts:
                            edges[n,v,'ble']=dict(a=n,b=v,type='ble',cost=int(cost))
            except Exception as exc:
                failures[n]=why(exc)
                self.event('Probe '+' → '.join(p['route'])+' · '+failures[n])
                if len(p['route'])==2:
                    edges['A',n,p['kinds'][0]]['on']=False
        for n in IDS:
            if n not in nodes:
                reason=failures.get(n,'No current beacon or reachable relay. Exact cause unknown.' if n in self.last_seen else 'No matching beacon yet. Check room code and Start mesh.')
                if n not in failures:
                    for hop in self.last_route.get(n,'')[1:-1]:
                        if not nodes.get(hop,{}).get('online'):
                            why_hop='paused' if nodes.get(hop,{}).get('paused') else 'unreachable'
                            reason=f'Last route used {hop}, now {why_hop}. No alternate route. {n} has not reported its own status.'
                            break
                nodes[n]=dict(id=n,battery=None,wifi=None,online=False,paused=False,reason=reason)
            nodes[n]['lastSeen']=self.last_seen.get(n)
            if self.previous.get(n)!=nodes[n]['reason'] and (n in self.previous or n in self.last_seen or n in failures):
                self.event(n+' · '+nodes[n]['reason'])
            self.previous[n]=nodes[n]['reason']
        for e in edges.values():
            e['on']=e.get('on',True) and nodes[e['b']]['online'] and (e['a']=='A' or nodes[e['a']]['online'])
        for issue in issues:
            if not self.log or self.log[0]['text']!=issue:self.event(issue)
        self.snapshot=dict(nodes=nodes,edges=list(edges.values()),issues=issues,scanned=round(time.time()*1000))
        return self.snapshot

    async def handle(self,data):
        pin=data.get('pin','')
        if not isinstance(pin,str) or not re.fullmatch('[0-9]{8}',pin):raise ValueError('Use the same eight digits as the phones.')
        hint=data.get('ip','')
        if not isinstance(hint,str) or (hint and not private(hint)):raise ValueError('Use a private IPv4 address for the optional LAN hint.')
        if self.fingerprint!=tag(pin):
            self.previous.clear();self.last_seen.clear();self.last_route.clear();self.log.clear();self.snapshot=None
            self.fingerprint=tag(pin)
        action=data.get('action')
        if action not in ('scan','send','sos'):raise ValueError('Choose scan, send or SOS.')
        dest=data.get('dest','C')
        mode=data.get('mode','auto')
        if dest not in list(IDS) or mode not in ('auto','via','direct','ble'):raise ValueError('Check destination and route mode.')
        if action!='scan':
            mid=data.get('id','')
            text=data.get('text','')
            if not isinstance(mid,str) or not re.fullmatch('[a-f0-9]{16}',mid):raise ValueError('Invalid message ID.')
            if not isinstance(text,str) or not text.strip() or len(text.encode())>240:raise ValueError('Use 1–240 UTF-8 bytes.')
        if action=='scan' or not self.snapshot or time.time()*1000-self.snapshot['scanned']>12000 or hint!=getattr(self,'hint',''):
            self.hint=hint
            await self.scan(pin,hint)
        result=dict(self.snapshot)
        result['results']=[]
        if action!='scan':
            edges,nodes=result['edges'],result['nodes']
            dests=breadth(edges,nodes) if action=='sos' else [dest]
            if not dests:self.event('SOS held · no reachable phone in this scan.')
            for target in dests:
                choices=routes(edges,nodes,target,'auto' if action=='sos' else mode,bool(data.get('smart',True)))
                item=dict(id=mid,target=target,ok=False,attempts=[],reason='No route matches this mode. Check the device diagnostics.')
                # Bound retries. Every attempt shares one ID, even after receipt loss.
                for path in choices[:3]:
                    trial=dict(**path)
                    item['attempts'].append(trial)
                    try:
                        if await self.ask(pin,path,'sos' if action=='sos' else 'msg',mid,text)!='D':
                            raise LinkFailure('Destination did not confirm this message.')
                        item.update(ok=True,reason='Destination accepted this ID.',**path)
                        self.event(('SOS ' if action=='sos' else '')+mid[-6:]+' · confirmed by '+target+' via '+' → '.join(path['route'])+' · cost '+str(path['cost']))
                        break
                    except Exception as exc:
                        item['reason']=trial['error']=why(exc)
                        self.event(' → '.join(path['route'])+' · '+trial['error'])
                        if 'rejected the text' in item['reason'] or 'manually paused' in item['reason'] and item['reason'].startswith(target):break
                if not choices:self.event(target+' · '+item['reason'])
                result['results'].append(item)
            if any(not r['ok'] for r in result['results']):self.snapshot=None
        result['log']=list(self.log)
        return result
