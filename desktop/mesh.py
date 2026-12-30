"""Bluetooth advertisements identify candidates. Signed probes verify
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
import unicodedata
from .transport import NETWORKS
from .sessions import Sessions, wlan

PEER = re.compile('[a-f0-9]{8}')
MAX_DEVICES = 24
MAX_HOPS = 8
TRANSPORTS = ('auto','wifi','ble')
PORT = 43619
PREFIX = 'f25ad1a5-f24b-4939-'
WRITE = 'f25ad1a2-f24b-4939-b6f2-163c8c91fec0'
READ = 'f25ad1a3-f24b-4939-b6f2-163c8c91fec0'
REASONS = {
    'P':'manually paused on the phone', 'N':'no recent beacon from the next phone',
    'C':'duplicate device identity', 'K':'receiver rejected the text or encryption key',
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
    return hashlib.sha256(('pea5:'+pin).encode()).hexdigest()[:8]

def mac(pin, value):
    data=hmac.digest(pin.encode(),value.encode(),'sha256')[:8]
    return base64.urlsafe_b64encode(data).decode().rstrip('=')

def encode(text):
    return base64.urlsafe_b64encode(text.encode()).decode().rstrip('=')

def decode(text):
    return base64.b64decode(text+'='*(-len(text)%4),altchars=b'-_',validate=True).decode()

def packet(pin,mid,route,kind,text,labels=None,kinds=(),desk=''):
    path='.'.join(route)
    names='.'.join(encode(n) for n in (labels or route))
    signed='|'.join([mid,path,kind,names,text])
    radios=''.join(t[0] for t in kinds) if desk or 'wifi' in kinds[1:] else ''
    material='links|'+radios+'|'+signed if radios else signed
    proof=mac(pin,('desk|'+desk+'|' if desk else '')+material)
    body=dict(i=mid,r=path,k=kind,t=text,s=proof,l=names)
    if desk:body["d"]=desk
    if radios:body["h"]=radios
    return (json.dumps(body,separators=(',',':'),ensure_ascii=False)+'\n').encode(),proof

def check_reply(pin,proof,reply):
    if not reply.isascii() or not 12<=len(reply)<=1024:
        raise LinkFailure('Incomplete response. Check that all devices have the same app update and room code.')
    body=reply[:-11]
    if not hmac.compare_digest(mac(pin,proof+'|'+body),reply[-11:]):
        raise LinkFailure('Receipt did not match this packet.')
    if re.fullmatch('F[a-f0-9]{8}[A-Z]',body):
        raise LinkFailure(body[1:9]+' reported '+REASONS.get(body[-1],'an unknown link failure')+'.')
    if body!='D' and not body.startswith(('P|','Q|')):
        raise LinkFailure('Unexpected phone response.')
    return body

def valid_name(name):
    return isinstance(name,str) and bool(name.strip()) and len(name)<=24 and name.isprintable()

def name_key(name):
    return unicodedata.normalize('NFKC',name.strip()).casefold()

def parse_status(body,expected):
    try:
        fields=body.split('|')
        metrics={}
        if len(fields)==9:
            extra=fields.pop().split(',')
            if extra[0] in ('w','h') and len(extra)==2 and -126<=int(extra[1])<0:
                metrics=dict(wifiDbm=int(extra[1]),hotspot=extra[0]=='h')
        kind,n,battery,flags,title,peers,paused,pending=fields
        if pending.endswith(('~b','~w')):
            metrics['pickup']='ble' if pending[-1]=='b' else 'wifi'
            pending=pending[:-2]
            if not pending:raise ValueError
        label=decode(title).strip()
        if (kind!='P' or not PEER.fullmatch(n) or expected not in ('*',n)
            or not valid_name(label) or not 0<=int(battery)<=101 or not 0<=int(flags)<=15
            or paused not in ('0','1') or (pending and not re.fullmatch('[0-9a-f]{16}',pending))):
            raise ValueError
        weights={}
        for pair in peers.split(',') if peers else []:
            if not re.fullmatch('[a-f0-9]{8}[1-9w]',pair) or pair[:8]==n:raise ValueError
            transport='wifi' if pair[-1]=='w' else 'ble'
            weights[pair[:8],transport]=1 if transport=='wifi' else int(pair[-1])
        flags=int(flags)
        return dict(id=n,name=label,**metrics,battery=int(battery) if int(battery)<=100 else None,
                    wifi=bool(flags&1),paused=paused=='1',online=paused=='0',
                    radio=('Wi-Fi only' if flags&8 else 'Bluetooth error' if flags&4 else
                           'Bluetooth off' if flags&2 else 'Bluetooth enabled')),weights,pending
    except (ValueError,TypeError) as exc:
        raise LinkFailure('Invalid device report. Check the phone app update.') from exc

def weight(rssi):
    return min(9,max(1,(-rssi-30)//6))

def lan_candidate(pin,query,raw,source):
    """Only accept a response for this discovery cycle, from the advertised IP."""
    try:
        line=raw.decode('ascii')
        prefix,letter,ip,sig=line.rsplit('|',3)
        if prefix==query and PEER.fullmatch(letter) and ip==source and private(ip):
            if hmac.compare_digest(mac(pin,line.rsplit('|',1)[0]),sig):
                return letter,ip
    except (UnicodeError,ValueError):
        pass

async def lan_discover(pin,hint):
    query='PEA5|'+tag(pin)+'|'+secrets.token_hex(6)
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
    room=tag(pin)
    stem=PREFIX+room[:4]+'-'+room[4:]
    peers=[]
    for device,ad in seen.values():
        for raw in ad.service_uuids or []:
            uuid=raw.lower()
            if uuid.startswith(stem) and PEER.fullmatch(uuid[len(stem):]):
                peers.append((uuid[len(stem):],device,ad.rssi))
                break
    return peers

async def exchange(transport,peer,raw,hops):
    async with asyncio.timeout(14*hops+4):
        if transport=='wifi':
            if not private(peer):raise LinkFailure('LAN address rejected.')
            reader,writer=await asyncio.wait_for(asyncio.open_connection(peer,PORT,limit=1100),3)
            try:
                writer.write(raw)
                await writer.drain()
                return (await reader.readuntil(b'\n')).strip().decode('ascii')
            finally:
                writer.close()
        from bleak import BleakClient
        async with BleakClient(peer,timeout=8) as client:
            return await gatt_io(client,raw)

async def gatt_io(client,raw):
    for i in range(0,len(raw),20):
        await client.write_gatt_char(WRITE,raw[i:i+20],response=True)
    parts=[]
    while len(parts)<=60:
        answer=bytes(await client.read_gatt_char(READ,use_cached=False)).decode('ascii')
        if not parts and answer=='W':
            await asyncio.sleep(.22)
            continue
        if not answer.startswith('+'):return ''.join(parts)+answer
        if len(answer)!=20:raise LinkFailure('Short Bluetooth response page.')
        parts.append(answer[1:])
        await client.write_gatt_char(WRITE,bytes((255,len(parts))),response=True)
    raise LinkFailure('Bluetooth reply too long.')

def battery_penalty(battery,enabled):
    if not enabled or battery is None:return 0
    return 9 if battery<15 else 4 if battery<30 else 0

def routes(edges,nodes,dest,mode='auto',smart=True,prefs=None):
    """Lowest cost first, with a bounded set of alternatives for retry."""
    prefs=prefs or {}
    relay=mode[4:] if mode.startswith('via:') else None
    queue=[(0,0,('A',),(),0)]
    result=[]
    visits={}
    outgoing={}
    for e in edges:
        if e.get('on',True) and prefs.get(e['b'],'auto') in ('auto',e['type']):
            outgoing.setdefault(e['a'],[]).append(e)
    while queue and len(result)<6:
        score,hops,path,kinds,penalty=heapq.heappop(queue)
        u=path[-1]
        if u==dest:
            if relay and len(path)<3:continue
            result.append(dict(route=list(path),kinds=list(kinds),cost=score,penalty=penalty))
            continue
        if hops>=MAX_HOPS or (mode=='direct' and hops):continue
        idx=(u,hops)
        visits[idx]=visits.get(idx,0)+1
        if visits[idx]>6:continue
        extra=0 if u=='A' else battery_penalty(nodes.get(u,{}).get('battery'),smart)
        for e in outgoing.get(u,[]):
            v=e['b']
            if v in path or nodes.get(v,{}).get('paused'):continue
            if relay and u=='A' and v!=relay:continue
            if mode in ('wifi','ble') and e['type']!=mode:continue
            heapq.heappush(queue,(score+e['cost']+extra,hops+1,path+(v,),kinds+(e['type'],),penalty+extra))
    result.sort(key=lambda p:(p['cost'],len(p['route']),p['route'],p['kinds'].count('ble')))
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
    if isinstance(exc,ConnectionRefusedError):return 'The phone refused the connection. Open the app and tap Join room.'
    if isinstance(exc,ConnectionError):return 'Connection closed before the receipt arrived.'
    if isinstance(exc,OSError):
        return 'Operating system link error '+str(getattr(exc,'winerror',None) or exc.errno or '')+'. Check Bluetooth and network access.'
    if 'bluetooth' in str(exc).lower() and ('off' in str(exc).lower() or 'powered' in str(exc).lower()):
        return 'The laptop Bluetooth adapter reported a power problem.'
    return type(exc).__name__+' during radio access. Check Bluetooth and device support.'

class Mesh:
    def __init__(self,ble=ble_discover,lan=lan_discover,send=exchange):
        self.ble,self.lan,self.exchange=ble,lan,send
        self.sessions=Sessions()
        self.desk=''
        self.fingerprint=None
        self.reset()

    def reset(self):
        self.snapshot=None
        self.names={}
        self.last_seen={}
        self.recent_lan={}
        self.last_ble=set()
        self.incoming_paths={}
        self.last_route={}
        self.previous={}
        self.previous_links={}
        self.name_owners={}
        self.log=deque(maxlen=100)
        self.peers={}

    def event(self,text):
        self.log.appendleft(dict(time=round(time.time()*1000),text=text))

    def label(self,n):
        return self.laptop if n=='A' else self.names.get(n,'Device '+n[-4:])

    def describe(self,path):
        return ' → '.join(map(self.label,path['route']))

    async def ask(self,pin,path,kind,mid,text):
        route=path['route']
        raw,proof=packet(pin,mid,route,kind,text,list(map(self.label,route)),path['kinds'],self.desk)
        transport=path['kinds'][0]
        peer=self.peers[route[1],transport]
        if transport=='ble' and self.exchange is exchange:
            async with asyncio.timeout(14*(len(route)-1)+5):
                answer=await self.sessions.exchange(route[1],peer,lambda client:gatt_io(client,raw))
        else:
            answer=await self.exchange(transport,peer,raw,len(route)-1)
        return check_reply(pin,proof,answer)

    async def scan(self,pin,hint='',acks=None,prefs=None):
        acks=acks or {}
        self.snapshot=None
        self.peers={}
        nodes,edges,issues,failures={},{},[],{}
        confirmed,pending={},{}
        conflicts=set()
        deadline=time.monotonic()+85
        def remember(n,transport,peer,cost,rssi=None):
            if not PEER.fullmatch(n):return
            key=n,transport
            if key in self.peers and self.peers[key]!=peer:
                conflicts.add(n)
                failures[n]='Duplicate device identity. Restart the affected sessions and scan again.'
                return
            if n not in direct and len(direct)>=MAX_DEVICES:
                if 'Room full' not in issues:issues.append('Room full')
                return
            direct.add(n)
            self.peers[key]=peer
            edges['A',n,transport]=dict(a='A',b=n,type=transport,cost=cost,on=False,
                                          reason='Waiting for a probe.',rssi=rssi)
        direct=set()
        await self.sessions.clean()
        held=self.sessions.connected()
        ble,lan,signal=await asyncio.gather(self.ble(pin),self.lan(pin,hint),asyncio.to_thread(wlan),return_exceptions=True)
        if not isinstance(ble,Exception) and not isinstance(lan,Exception):
            # A busy peripheral can miss a single advertising window.
            current={n for n,_,_ in ble} | {n for n,_ in lan}
            missing=self.last_ble-current-held.keys()
            self.last_ble=set()
            if missing:
                self.event("A Bluetooth phone missed the first scan. Checking again.")
                try:
                    more=await self.ble(pin)
                    ble=list(ble)+[item for item in more if item[0] not in current]
                except Exception as exc:issues.append('Second Bluetooth scan · '+why(exc))
        if isinstance(ble,Exception):issues.append('Laptop Bluetooth · '+why(ble))
        else:
            for n,device,rssi in ble:
                valid=isinstance(rssi,int) and -126<=rssi<0
                remember(n,'ble',device,weight(rssi) if valid else 9,rssi if valid else None)
        for n,device in held.items():
            if (n,'ble') not in self.peers:
                remember(n,'ble',device,9)
        if isinstance(lan,Exception):issues.append('LAN discovery · '+why(lan))
        else:
            for n,ip in lan:remember(n,'wifi',ip,1)
        # A dropped broadcast does not mean an established LAN path is gone.
        # Recheck recent addresses with a fresh signed probe before showing them.
        if not isinstance(lan,Exception):
            for n,(ip,stamp) in list(self.recent_lan.items()):
                if time.monotonic()-stamp>40:
                    del self.recent_lan[n]
                elif (n,'wifi') not in self.peers and ip not in self.peers.values():
                    remember(n,'wifi',ip,1)
        if hint and hint not in self.peers.values():
            # An IP identifies itself with a signed report even on LANs that block UDP.
            self.peers['*','wifi']=hint
            try:
                raw=await self.ask(pin,dict(route=['A','*'],kinds=['wifi']),'probe',secrets.token_hex(8),'')
                identity,_,_=parse_status(raw,'*')
                remember(identity['id'],'wifi',hint,1)
            except Exception as exc:issues.append('Manual Wi-Fi address · '+why(exc))
            finally:self.peers.pop(('*','wifi'),None)

        async def probe(path,link):
            n=link['b']
            try:
                async with asyncio.timeout(max(.1,deadline-time.monotonic())):
                    start=time.monotonic()
                    raw=await self.ask(pin,path,'probe',secrets.token_hex(8),acks.get(n,''))
                node,neighbors,reply=parse_status(raw,n)
                link['ms']=round((time.monotonic()-start)*1000)
                if link['type']=='ble' and link['a']=='A':link['held']=n in self.sessions.connected()
            except Exception as exc:
                reason=why(exc)
                link.update(on=False,reason=reason,verified=False)
                failures[n]=reason
                self.event(self.describe(path)+' · '+link['type'].upper()+' · '+reason)
                return
            if link['a']=='A' and link['type']=='ble':
                self.last_ble.add(n)
            if link['a']=='A' and link['type']=='wifi':
                self.recent_lan[n]=(self.peers[n,'wifi'],time.monotonic())
            self.names[n]=node['name']
            nodes[n]=node
            self.last_seen[n]=round(time.time()*1000)
            paused=node['paused']
            link.update(on=not paused,verified=True,reason='Paused by user.' if paused else 'Probe confirmed.')
            node['reason']='Paused by user.' if paused else 'Status received. '+node['radio']+'.'
            if n not in confirmed or path['kinds'][0]=='wifi':
                confirmed[n]=path
                self.last_route[n]=path['route']
            if reply:pending[n]=reply
            if not paused:
                for (v,transport),cost in neighbors.items():
                    if v in conflicts:continue
                    if v not in known and len(known)>=MAX_DEVICES:
                        if 'Room full' not in issues:issues.append('Room full')
                        continue
                    known.add(v)
                    edges.setdefault((n,v,transport),dict(a=n,b=v,type=transport,cost=cost,on=True,
                        verified=False,reason='Neighbor reported by this phone. Delivery will check this hop.'))

        known=set(direct)
        for link in sorted(list(edges.values()),key=lambda e:e['type']!='wifi'):
            n=link['b']
            if n in conflicts:continue
            if time.monotonic()>=deadline:
                link['reason']='Scan time limit reached. Retry Scan.'
                continue
            path=dict(route=['A',n],kinds=[link['type']])
            await probe(path,link)
            if link['type']=='ble' and n not in nodes and not link.get('verified') and time.monotonic()+10<deadline:
                self.event(self.label(n)+' · Bluetooth check failed. Retrying once.')
                await asyncio.sleep(.4)
                await probe(path,link)
        # Neighbors must answer a probe through a reachable parent before joining.
        attempted=set()
        while time.monotonic()<deadline:
            candidates=[]
            for n in sorted(known-nodes.keys()-conflicts):
                for path in routes(edges.values(),nodes,n):
                    pathkey=tuple(path['route']),tuple(path['kinds'])
                    if pathkey in attempted or any(v not in nodes for v in path['route'][1:-1]):continue
                    candidates.append((len(path['route']),path['cost'],pathkey,path))
                    break
            if not candidates:break
            _,_,mark,path=min(candidates,key=lambda t:t[:3])
            attempted.add(mark)
            src,dst=path['route'][-2:]
            await probe(path,edges[src,dst,path['kinds'][-1]])

        # A newcomer or a rename must never displace the owner on the next scan.
        used={name_key(self.laptop):'A'}
        def priority(n):
            owner=self.name_owners.get(name_key(nodes[n]['name']))
            return (n!=owner,n not in self.previous,n)
        for n in sorted(nodes,key=priority):
            node=nodes[n]
            key=name_key(node['name'])
            if key in used:
                node.update(online=False,conflict=True,reason='This name already exists. Leave the room on the duplicate phone and choose another name.')
                issues.append(node['name']+' · duplicate name on device '+n[-4:]+'. Rename it and scan again.')
                try:
                    async with asyncio.timeout(8):
                        await self.ask(pin,confirmed[n],'collision',secrets.token_hex(8),'')
                except Exception:pass
            else:used[key]=n
        self.name_owners=used
        for n in sorted(known | self.last_seen.keys()):
            if n not in nodes:
                reason=failures.get(n,'No current beacon or reachable relay. Check the room code, radios and app screen.')
                for hop in self.last_route.get(n,[])[1:-1]:
                    if not nodes.get(hop,{}).get('online'):
                        state='paused' if nodes.get(hop,{}).get('paused') else 'unreachable'
                        reason=f'Last route used {self.label(hop)}, now {state}. No alternate route.'
                        break
                nodes[n]=dict(id=n,name=self.label(n),online=False,reason=reason,paused=False,wifi=None,battery=None)
            nodes[n]['lastSeen']=self.last_seen.get(n)
        for e in edges.values():
            for v in (e['a'],e['b']):
                if v!='A' and not nodes[v]['online']:
                    if e['on'] or v in conflicts:e['reason']=nodes[v]['reason']
                    e['on']=False
        reachable=set(breadth(edges.values(),nodes))
        for n,node in nodes.items():
            if node['online'] and n not in reachable:
                node.update(online=False,reason='The relay is unavailable. Check its name and connection.')
            state=node['name'],node['reason']
            if self.previous.get(n)!=state:self.event(' · '.join(state))
            self.previous[n]=state
        incoming=[]
        self.incoming_paths={}
        for n,mid in pending.items():
            if not nodes[n]['online'] or acks.get(n)==mid:continue
            paths=routes(edges.values(),nodes,n,mode=nodes[n].get('pickup','auto'),prefs=prefs)
            if not paths:continue
            try:
                async with asyncio.timeout(max(.1,deadline-time.monotonic())):
                    result=await self.ask(pin,paths[0],'pull',secrets.token_hex(8),'')
                kind,ref,body=result.split('|')
                if kind!='Q' or ref!=mid:raise LinkFailure('Unexpected reply ID.')
                incoming.append(dict(id=mid,source=n,text=decode(body),route=paths[0]['route'][::-1]))
                if self.desk:incoming[-1]['kinds']=paths[0]['kinds'][::-1]
                self.incoming_paths[n]=(mid,paths[0])
            except Exception as exc:issues.append(self.label(n)+' · reply waiting · '+why(exc))
        # Preserve the last missing edge as a dated failure, never as a live route.
        for n,previous in self.previous_links.items():
            if n not in nodes:continue
            for kind in previous:
                if ('A',n,kind) not in edges:
                    issue=ble if kind=='ble' else lan
                    reason=why(issue) if isinstance(issue,Exception) else ('No Bluetooth advertisement or open session this scan.' if kind=='ble' else 'No local Wi-Fi response this scan.')
                    edges['A',n,kind]=dict(a='A',b=n,type=kind,on=False,verified=False,cost=0,reason=reason)
        self.previous_links={n:{e['type'] for e in edges.values() if e['a']=='A' and e['b']==n} for n in nodes}
        if not known and not nodes:
            issues.append('No phones responded. Join the same room on the updated app, allow nearby devices and keep it open.')
        for issue in issues:
            if not self.log or self.log[0]['text']!=issue:self.event(issue)
        self.snapshot=dict(wlan=signal if isinstance(signal,dict) else {},nodes=nodes,edges=list(edges.values()),issues=issues,incoming=incoming,
                           scanned=round(time.time()*1000))
        return self.snapshot

    async def handle(self,data):
        pin=data.get('pin','')
        if not isinstance(pin,str) or not re.fullmatch('[0-9]{8}',pin):raise ValueError('Use the same eight digits as the phones.')
        hint=data.get('ip','')
        if not isinstance(hint,str) or (hint and not private(hint)):raise ValueError('Enter a private IPv4 address.')
        laptop=data.get('laptop','Laptop')
        if not valid_name(laptop):raise ValueError('Enter a laptop name of 1–24 characters.')
        action=data.get('action')
        if action not in ('scan','send','sos','ack'):raise ValueError('Choose scan, send or SOS.')
        dest=data.get('dest','')
        mode=data.get('mode','auto')
        if not isinstance(mode,str) or not re.fullmatch('auto|direct|ble|wifi|via:[a-f0-9]{8}',mode):
            raise ValueError('Check the route mode.')
        if action=='send' and (not isinstance(dest,str) or not PEER.fullmatch(dest) or mode=='via:'+dest):
            raise ValueError('Choose a destination different from the relay.')
        prefs=data.get('prefs',{})
        acks=data.get('acks',{})
        for mapping in (prefs,acks):
            if not isinstance(mapping,dict) or any(not PEER.fullmatch(k) for k in mapping):
                raise ValueError('Check the device list.')
        if any(t not in TRANSPORTS for t in prefs.values()):raise ValueError('Invalid transport.')
        if any(not isinstance(t,str) or not re.fullmatch('[a-f0-9]{16}',t) for t in acks.values()):
            raise ValueError('Invalid reply ID.')
        desk=data.get('desk','')
        if not isinstance(desk,str) or (desk and not PEER.fullmatch(desk)):
            raise ValueError('Invalid desktop ID.')
        if action=='ack':
            # Only acknowledge replies already returned to this browser and decoded.
            confirmed=[]
            if self.fingerprint==pin and self.desk==desk:
                for n,entry in list(self.incoming_paths.items()):
                    mid,path=entry
                    if acks.get(n)!=mid:continue
                    try:
                        async with asyncio.timeout(12):
                            answer=await self.ask(pin,path,'probe',secrets.token_hex(8),mid)
                        _,_,pending=parse_status(answer,n)
                        if pending!=mid:
                            confirmed.append(n)
                            del self.incoming_paths[n]
                            self.event('Receipt returned to '+self.label(n))
                    except Exception:
                        self.event('Will confirm the reply from '+self.label(n)+' on the next scan.')
            return dict(confirmed=confirmed)
        if action!='scan':
            mid=data.get('id','')
            text=data.get('text','')
            if not isinstance(mid,str) or not re.fullmatch('[a-f0-9]{16}',mid):raise ValueError('Invalid message ID.')
            if not isinstance(text,str) or not text.strip() or len(text.encode())>240:raise ValueError('Use 1–240 UTF-8 bytes.')
        if self.fingerprint!=pin or self.desk!=desk:
            await self.sessions.clean(all_links=True)
            self.reset()
            self.desk=desk
            self.fingerprint=pin
        settings=laptop.strip(),hint
        if action=='scan' or not self.snapshot or time.time()*1000-self.snapshot['scanned']>12000 or settings!=getattr(self,'settings',None):
            self.settings=settings
            self.laptop=settings[0]
            await self.scan(pin,hint,acks,prefs)
        result=dict(self.snapshot)
        result['results']=[]
        if action!='scan':
            edges,nodes=result['edges'],result['nodes']
            dests=breadth(edges,nodes) if action=='sos' else [dest]
            if not dests:self.event('No reachable phone in this scan.')
            for target in dests:
                choices=routes(edges,nodes,target,'auto' if action=='sos' else mode,bool(data.get('smart',True)),prefs)
                item=dict(id=mid,target=target,ok=False,attempts=[],reason='No matching path. Check transport choices and device status.')
                for path in choices[:3]:
                    trial=dict(**path)
                    item['attempts'].append(trial)
                    try:
                        if await self.ask(pin,path,'sos' if action=='sos' else 'msg',mid,text)!='D':
                            raise LinkFailure('Destination did not confirm this message.')
                        item.update(ok=True,reason='Destination accepted this ID.',**path)
                        self.event(('SOS ' if action=='sos' else '')+mid[-6:]+' · delivered · '+self.describe(path))
                        for i,t in enumerate(path['kinds']):
                            for e in edges:
                                if (e['a'],e['b'],e['type'])==(path['route'][i],path['route'][i+1],t):
                                    e.update(verified=True,reason='Delivery confirmed.')
                        break
                    except Exception as exc:
                        item['reason']=trial['error']=why(exc)
                        self.event(self.describe(path)+' · '+trial['error'])
                        if 'rejected the text' in item['reason']:break
                if not choices:self.event(self.label(target)+' · '+item['reason'])
                result['results'].append(item)
            if any(not r['ok'] for r in result['results']):self.snapshot=None
        result['log']=list(self.log)
        return result
