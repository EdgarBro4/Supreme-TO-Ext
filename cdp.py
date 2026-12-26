import json, socket, base64, hashlib, struct, threading, time, os, sys, urllib.request

GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

class CDP:
    def __init__(self, ws_url):
        # ws://host:port/path
        assert ws_url.startswith('ws://')
        rest = ws_url[5:]
        hostport, path = rest.split('/', 1)
        path = '/' + path
        if ':' in hostport:
            host, port = hostport.rsplit(':',1); port=int(port)
        else:
            host, port = hostport, 80
        self.sock = socket.create_connection((host, port), timeout=10)
        key = base64.b64encode(os.urandom(16)).decode()
        req = (
            f"GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\nUpgrade: websocket\r\n"
            f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode())
        resp = b''
        while b'\r\n\r\n' not in resp:
            chunk = self.sock.recv(4096)
            if not chunk: raise RuntimeError('bad handshake')
            resp += chunk
        accept = base64.b64encode(hashlib.sha1((key+GUID).encode()).digest()).decode()
        if accept.lower().encode() not in resp.lower():
            raise RuntimeError('handshake failed: '+resp.decode(errors='ignore')[:200])
        self._id = 0
        self._lock = threading.Lock()
        self._cond = threading.Condition(self._lock)
        self._pending = {}
        self._events = []
        self._closed = False
        self._buf = b''
        threading.Thread(target=self._reader, daemon=True).start()

    def _recv_exact(self, n):
        while len(self._buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk: raise EOFError('socket closed')
            self._buf += chunk
        out, self._buf = self._buf[:n], self._buf[n:]
        return out

    def _recv_frame(self):
        h = self._recv_exact(2)
        b1,b2 = h[0],h[1]
        fin = (b1>>7)&1
        op = b1 & 0x0f
        masked = (b2>>7)&1
        ln = b2 & 0x7f
        if ln == 126:
            ln = struct.unpack('!H', self._recv_exact(2))[0]
        elif ln == 127:
            ln = struct.unpack('!Q', self._recv_exact(8))[0]
        mask = self._recv_exact(4) if masked else b''
        payload = self._recv_exact(ln)
        if masked:
            payload = bytes(b ^ mask[i%4] for i,b in enumerate(payload))
        return fin, op, payload

    def _reader(self):
        try:
            frag_op = None
            frag = b''
            while True:
                fin, op, payload = self._recv_frame()
                if op == 0x8: # close
                    break
                if op == 0x9: # ping
                    self._send_frame(0xA, payload)
                    continue
                if op == 0xA:
                    continue
                if op == 0x1 or op == 0x0:
                    if op == 0x1:
                        frag_op = 0x1; frag = payload
                    else:
                        frag += payload
                    if fin:
                        msg = json.loads(frag.decode('utf-8', errors='replace'))
                        with self._cond:
                            if 'id' in msg:
                                self._pending[msg['id']] = msg
                            else:
                                self._events.append(msg)
                            self._cond.notify_all()
                        frag = b''; frag_op = None
        except Exception as e:
            with self._cond:
                self._closed = True
                self._err = e
                self._cond.notify_all()

    def _send_frame(self, op, payload=b''):
        b1 = 0x80 | op
        mask_bit = 0x80
        ln = len(payload)
        hdr = bytes([b1])
        if ln < 126:
            hdr += bytes([mask_bit|ln])
        elif ln < 65536:
            hdr += bytes([mask_bit|126]) + struct.pack('!H', ln)
        else:
            hdr += bytes([mask_bit|127]) + struct.pack('!Q', ln)
        mask = os.urandom(4)
        hdr += mask
        masked = bytes(b ^ mask[i%4] for i,b in enumerate(payload))
        self.sock.sendall(hdr+masked)

    def call(self, method, params=None, timeout=30):
        with self._lock:
            self._id += 1
            rid = self._id
        msg = {'id': rid, 'method': method}
        if params is not None: msg['params'] = params
        self._send_frame(0x1, json.dumps(msg).encode())
        deadline = time.time()+timeout
        with self._cond:
            while rid not in self._pending:
                if self._closed: raise RuntimeError('cdp closed: '+str(getattr(self,'_err','')))
                rem = deadline-time.time()
                if rem <= 0: raise TimeoutError(method)
                self._cond.wait(timeout=rem)
            return self._pending.pop(rid)

    def eval(self, expression, returnByValue=True, awaitPromise=False, timeout=30):
        r = self.call('Runtime.evaluate', {
            'expression': expression, 'returnByValue': returnByValue,
            'awaitPromise': awaitPromise, 'replMode': True,
        }, timeout=timeout)
        if 'exceptionDetails' in r.get('result',{}) or 'exceptionDetails' in r:
            ex = r.get('result',{}).get('exceptionDetails') or r.get('exceptionDetails')
            raise RuntimeError('eval: '+json.dumps(ex)[:500])
        res = r.get('result',{}).get('result',{})
        return res.get('value')

    def close(self):
        try: self._send_frame(0x8, struct.pack('!H',1000))
        except: pass
        try: self.sock.close()
        except: pass

def get_tanki(target_id=None, uid=None):
    tabs = json.loads(urllib.request.urlopen('http://127.0.0.1:9222/json/list', timeout=5).read())
    candidates = [t for t in tabs if 'tankionline.com' in t.get('url','') and t.get('type')=='page']
    if target_id:
        for t in candidates:
            if t.get('id') == target_id:
                return CDP(t['webSocketDebuggerUrl'])
        raise RuntimeError('tanki tab not found: '+target_id)
    if uid:
        for t in candidates:
            c = CDP(t['webSocketDebuggerUrl'])
            try:
                val = c.eval("(()=>{const t=document.body.innerText||''; const m=t.match(/UID:\\s*(\\S+)/); return m?m[1]:null;})()")
            except Exception:
                val = None
            if val == uid:
                return c
            c.close()
        raise RuntimeError('tanki tab uid not found: '+uid)
    if len(candidates) == 1:
        return CDP(candidates[0]['webSocketDebuggerUrl'])
    # ambiguous: prefer env, else fail loudly
    env_id = os.environ.get('TANKI_TARGET_ID')
    env_uid = os.environ.get('TANKI_UID')
    if env_id or env_uid:
        return get_tanki(target_id=env_id, uid=env_uid)
    raise RuntimeError('multiple tanki tabs open; set TANKI_TARGET_ID/TANKI_UID or pass target_id/uid')
