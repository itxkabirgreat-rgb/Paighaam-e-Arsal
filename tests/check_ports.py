import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import asyncio, json, http.client, socket
from unittest.mock import patch
from contextlib import ExitStack
import run

real_create = run.ThreadingHTTPServer
real_new = asyncio.new_event_loop

for case in ('normal','busy','10013'):
    with ExitStack() as env:
        if case=='busy':
            listener=env.enter_context(socket.socket())
            listener.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
            listener.bind(run.ADDRESS)
            listener.listen(1)
        if case=='10013':
            def factory(addr,handler):
                if addr==run.ADDRESS:
                    raise PermissionError(10013,"Windows denied bind")
                return real_create(addr,handler)
            env.enter_context(patch.object(run,'ThreadingHTTPServer',side_effect=factory))
        loop=real_new()
        env.enter_context(patch.object(asyncio,'new_event_loop',return_value=loop))
        def browse(url):
            loop.call_soon(loop.stop)
            result.append(url)
        result=[]
        env.enter_context(patch.object(run.webbrowser,'open',side_effect=browse))
        def verify(url):
            assert (url==run.ORIGINAL_ORIGIN)==(case=='normal'),(case,url)
            assert url.startswith("http://127.0.0.1:")
            def get(path,headers={}):
                c=http.client.HTTPConnection(url.split('//')[1],timeout=3)
                c.request('GET',path,headers=headers)
                reply=c.getresponse()
                body=reply.read()
                c.close()
                return reply.status,body
            assert get('/')[0]==200
            status,body=get('/app.js')
            assert status==200 and ('location.origin==="'+url+'"').encode() in body
            status,body=get('/api/session')
            assert status==200 and json.loads(body)['token']==run.TOKEN
            assert get('/api/session',{'Host':'unrelated.invalid'})[0]==403
            for origin,expect in [(url,400),('http://other.invalid',403)]:
                c=http.client.HTTPConnection(url.split('//')[1],timeout=3)
                c.request('POST','/api/send',body=b'[]',headers={'Content-Type':'application/json','Origin':origin,'X-Session':run.TOKEN})
                resp=c.getresponse()
                assert resp.status==expect
                c.close()
            browse(url)
        run.webbrowser.open.side_effect=verify
        run.main()
        assert len(result)==1
        print(case,'PASSED',result)
