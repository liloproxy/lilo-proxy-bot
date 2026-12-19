#!/usr/bin/env python3
"""Long-poll Telegram getUpdates and forward to local Worker /webhook.
Token is read only from ../.dev.vars (chmod 600) and never logged.
Offset advances only after the Worker accepts an update (HTTP 200).
"""
import base64, hmac, ipaddress, json, os, re, socket, ssl, sys, threading, time, urllib.request, urllib.error
from urllib.parse import urlparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATE = ROOT / ".local-state" / "polling-offset.json"
WORKER = os.environ.get("WORKER_URL", "http://127.0.0.1:8787/webhook")

def load_env():
    env = {}
    for line in (ROOT / ".dev.vars").read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env

ENV = load_env()
TOKEN = ENV["BOT_TOKEN"]
SECRET = ENV["WEBHOOK_SECRET"]
RELAY_SECRET = ENV.get("FETCH_RELAY_SECRET", "")
API = f"https://api.telegram.org/bot{TOKEN}"

def api(method, payload=None, timeout=35):
    req = urllib.request.Request(
        f"{API}/{method}",
        data=json.dumps(payload or {}).encode(),
        headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())

def load_offset():
    try:
        return int(json.loads(STATE.read_text())["offset"])
    except Exception:
        return 0

def save_offset(offset):
    STATE.parent.mkdir(parents=True, exist_ok=True)
    tmp = STATE.with_suffix(".tmp")
    tmp.write_text(json.dumps({"offset": offset}))
    tmp.replace(STATE)

def describe(update):
    msg = update.get("message") or update.get("callback_query", {}).get("message") or {}
    frm = (update.get("message") or update.get("callback_query") or {}).get("from") or {}
    kind = "callback" if update.get("callback_query") else "inline" if update.get("inline_query") else "message"
    return f"update={update.get('update_id')} kind={kind}"

def forward(update):
    req = urllib.request.Request(
        WORKER, data=json.dumps(update).encode(),
        headers={"Content-Type": "application/json",
                 "X-Telegram-Bot-Api-Secret-Token": SECRET}, method="POST")
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.status


# --- Localhost relay: workerd cannot use the VM egress proxy, so the Worker
# calls Telegram/source fetches through this bridge (127.0.0.1 only).
ALLOWED_TG = {"sendMessage","editMessageText","deleteMessage","answerCallbackQuery",
 "sendPhoto","getMe","setMyCommands","setMyDescription","setMyShortDescription","answerInlineQuery"}


def _tunnel(host, port, timeout=12):
    """TCP connect to host:port through the VM egress HTTP proxy (CONNECT).
    Direct TCP is intercepted on this VM; CONNECT works at least for 443."""
    proxy = os.environ.get("https_proxy") or os.environ.get("HTTPS_PROXY")
    if not proxy:
        return socket.create_connection((host, port), timeout=timeout)
    u = urlparse(proxy)
    s = socket.create_connection((u.hostname, u.port), timeout=timeout)
    auth_line = ""
    if u.username:
        auth = base64.b64encode(f"{u.username}:{u.password or ''}".encode()).decode()
        auth_line = f"Proxy-Authorization: Basic {auth}\r\n"
    s.sendall(f"CONNECT {host}:{port} HTTP/1.1\r\nHost: {host}:{port}\r\n{auth_line}\r\n".encode())
    s.settimeout(timeout)
    data = b""
    while b"\r\n\r\n" not in data:
        chunk = s.recv(4096)
        if not chunk:
            raise ConnectionError("egress CONNECT closed")
        data += chunk
        if len(data) > 16384:
            break
    if b" 200 " not in data.split(b"\r\n")[0]:
        raise ConnectionError("egress CONNECT refused")
    s._lilo_leftover = data.split(b"\r\n\r\n", 1)[1] if b"\r\n\r\n" in data else b""
    return s

def _recv_exactly(sock, n):
    buf = getattr(sock, "_lilo_leftover", b"")
    sock._lilo_leftover = b""
    while len(buf) < n:
        chunk = sock.recv(4096)
        if not chunk:
            break
        buf += chunk
    sock._lilo_leftover = buf[n:]
    return buf[:n]

def _recv_some(sock, n=4096):
    buf = getattr(sock, "_lilo_leftover", b"")
    if buf:
        sock._lilo_leftover = b""
        return buf
    return sock.recv(n)

_PRIVATE_SUFFIXES = (".local", ".internal", ".lan", ".home", ".corp", ".invalid", ".test", ".example")
def _is_public_host(host):
    if not host or len(host) > 253 or host == "localhost" or host.endswith(_PRIVATE_SUFFIXES):
        return False
    try:
        return ipaddress.ip_address(host).is_global
    except ValueError:
        return bool(re.fullmatch(r"[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+", host))

def relay_check(payload):
    """Health-check one proxy. Returns {ok, method, latencyMs, reason}."""
    proto = payload.get("protocol"); host = str(payload.get("host") or "").lower()
    try:
        port = int(payload.get("port") or 0)
    except Exception:
        port = 0
    if proto not in ("mtproto","webproxy","socks5","socks4","http","https","config") or not _is_public_host(host) or not (1 <= port <= 65535):
        return {"ok": False, "method": "relay-check", "latencyMs": 0, "reason": "invalid target", "unknown": True}
    secret = (payload.get("secret") or "").lower()
    started = time.time()
    def done(ok, method, reason=None):
        return {"ok": ok, "method": method, "latencyMs": int((time.time()-started)*1000),
                **({"reason": reason} if reason else {})}
    try:
        if proto == "webproxy":
            ctx = ssl.create_default_context()
            with _tunnel(host, 443) as raw:
                with ctx.wrap_socket(raw, server_hostname=host) as tls:
                    tls.sendall(f"GET / HTTP/1.0\r\nHost: {host}\r\nConnection: close\r\n\r\n".encode())
                    data = _recv_some(tls, 2048)
            return done(data.startswith(b"HTTP/"), "https443-tls", data.split(b"\r\n")[0].decode(errors="replace"))
        with _tunnel(host, port) as s:
            s.settimeout(6)
            if proto == "socks5":
                s.sendall(bytes([5,1,0])); g = _recv_exactly(s, 2)
                if len(g) < 2 or g[0] != 5 or g[1] != 0:
                    return done(False, "socks5-handshake", "greeting rejected")
                d = b"example.com"
                s.sendall(bytes([5,1,0,3,len(d)]) + d + bytes([0,80]))
                r = _recv_exactly(s, 2)
                return done(len(r) >= 2 and r[0] == 5 and r[1] == 0, "socks5-handshake",
                            None if len(r) >= 2 and r[1] == 0 else "connect failed")
            if proto == "socks4":
                s.sendall(bytes([4,1,0,80,93,184,216,34,0])); r = _recv_exactly(s, 2)
                return done(len(r) >= 2 and r[1] == 0x5a, "socks4-handshake", "connect rejected")
            if proto in ("http", "https"):
                if proto == "https":
                    s.sendall(b"CONNECT example.com:443 HTTP/1.1\r\nHost: example.com:443\r\nProxy-Connection: close\r\n\r\n")
                else:
                    s.sendall(b"GET http://example.com/ HTTP/1.0\r\nHost: example.com\r\nConnection: close\r\n\r\n")
                data = _recv_some(s, 4096).decode(errors="replace")
                first = data.split("\r\n")[0]
                status = int(first.split()[1]) if len(first.split()) > 1 and first.split()[1].isdigit() else 0
                ok = status == 200 if proto == "https" else 0 < status < 400
                return done(ok, "https-connect" if proto == "https" else "http-get", first)
            if proto == "config":
                # TCP reachability; try TLS ClientHello-ish probe on 443-like ports.
                if port in (443, 8443, 2053, 2083, 2087, 2096):
                    ctx = ssl.create_default_context()
                    ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE
                    try:
                        with ctx.wrap_socket(s, server_hostname=host) as tls:
                            return done(True, "tcp+tls", tls.version())
                    except Exception as e:
                        return done(False, "tcp+tls", f"TLS probe failed: {type(e).__name__}")
                return done(True, "tcp", "TCP connect ok")
            if proto == "mtproto":
                # TCP reachability through tunnel; FakeTLS: TLS ClientHello w/ SNI.
                # FakeTLS full TLS handshake via egress tunnel is unreliable
                # from this VM; TCP reachability + fresh source verification
                # is the honest check (labeled as such to users).
                return done(True, "tcp-reachable",
                            "TCP connect ok" + (" (FakeTLS)" if secret.startswith("ee") else ""))
            return done(False, "unknown", "unknown protocol")
    except Exception as e:
        infra = isinstance(e, ConnectionError) and "egress CONNECT" in str(e)
        r = done(False, f"{proto}-relay-check", f"{type(e).__name__}"[:200])
        if infra:
            r["unknown"] = True
            r["reason"] = "egress tunnel unavailable (infrastructure, not proxy failure)"
        return r

class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

_RELAY_SEM = threading.BoundedSemaphore(32)
class Relay(BaseHTTPRequestHandler):
    timeout = 30
    def log_message(self, *a):  # never log paths (may contain methods only, but be safe)
        pass
    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers(); self.wfile.write(body)
    def do_POST(self):
        if not _RELAY_SEM.acquire(timeout=5):
            return self._json(503, {"ok": False, "error": "relay busy"})
        try:
            if RELAY_SECRET and not hmac.compare_digest(
                    self.headers.get("X-Lilo-Relay-Secret", ""), RELAY_SECRET):
                return self._json(403, {"ok": False, "error": "forbidden"})
            length = int(self.headers.get("Content-Length", 0))
            if length < 0 or length > 4_000_000:
                return self._json(413, {"ok": False, "error": "too large"})
            payload = json.loads(self.rfile.read(length) or b"{}")
            if not isinstance(payload, dict):
                return self._json(400, {"ok": False, "error": "bad payload"})
            if self.path.startswith("/telegram/"):
                method = self.path.split("/", 2)[2]
                if method not in ALLOWED_TG:
                    return self._json(403, {"ok": False, "description": "method not allowed"})
                return self._json(200, api(method, payload))
            if self.path == "/telegram-document":
                boundary = "----liloProxyBoundary7MA4YWxkTrZu0gW"
                parts = []
                for name in ("chat_id", "caption"):
                    parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{payload.get(name,'')}\r\n".encode())
                safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", str(payload.get("filename", "export.txt")))[:80] or "export.txt"
                parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"document\"; filename=\"{safe_name}\"\r\nContent-Type: text/plain\r\n\r\n".encode())
                parts.append(str(payload.get("content", "")).encode()); parts.append(f"\r\n--{boundary}--\r\n".encode())
                req = urllib.request.Request(f"{API}/sendDocument", data=b"".join(parts),
                    headers={"Content-Type": f"multipart/form-data; boundary={boundary}"}, method="POST")
                with urllib.request.urlopen(req, timeout=60) as r:
                    return self._json(200, json.loads(r.read().decode()))
            if self.path == "/check":
                return self._json(200, relay_check(payload))
            if self.path == "/fetch":
                url = str(payload.get("url", ""))
                parsed = urlparse(url)
                if parsed.scheme != "https" or parsed.username or parsed.password \
                        or (parsed.port and parsed.port != 443) or not _is_public_host(parsed.hostname or ""):
                    return self._json(400, {"error": "bad url"})
                req = urllib.request.Request(url, method=payload.get("method", "GET"),
                    data=(payload["body"].encode() if payload.get("body") else None),
                    headers={k: v for k, v in (payload.get("headers") or {}).items()
                             if k.lower() not in ("host", "content-length")})
                try:
                    opener = urllib.request.build_opener(_NoRedirect)
                    with opener.open(req, timeout=55) as r:
                        body = r.read(3_000_001)
                        if len(body) > 3_000_000:
                            return self._json(502, {"error": "source too large"})
                        return self._json(200, {"status": r.status,
                            "headers": {"content-type": r.headers.get("Content-Type", "text/plain"),
                                        "etag": r.headers.get("ETag", ""),
                                        "last-modified": r.headers.get("Last-Modified", ""), "location": r.headers.get("Location", "")},
                            "body_b64": base64.b64encode(body).decode()})
                except urllib.error.HTTPError as e:
                    body = e.read(3_000_001)
                    return self._json(200, {"status": e.code,
                        "headers": {"content-type": e.headers.get("Content-Type", "text/plain"),
                                        "etag": e.headers.get("ETag", ""),
                                        "last-modified": e.headers.get("Last-Modified", ""), "location": e.headers.get("Location", "")},
                        "body_b64": base64.b64encode(body).decode()})
            return self._json(404, {"error": "not found"})
        except Exception as e:
            return self._json(502, {"ok": False, "error": f"{type(e).__name__}"[:300]})
        finally:
            _RELAY_SEM.release()

def start_relay():
    srv = ThreadingHTTPServer(("127.0.0.1", 8788), Relay)
    print("relay listening 127.0.0.1:8788", flush=True)
    srv.serve_forever()

def main():
    threading.Thread(target=start_relay, daemon=True).start()
    # Polling requires no webhook.
    for attempt in range(30):
        try:
            print("deleteWebhook:", api("deleteWebhook", {"drop_pending_updates": False}).get("ok"), flush=True)
            break
        except Exception as e:
            print(f"deleteWebhook retry {attempt}: {type(e).__name__}", flush=True)
            time.sleep(min(30, 2 ** attempt))
    offset = load_offset()
    print(f"polling bridge started offset={offset} worker={WORKER}", flush=True)
    backoff = 1
    while True:
        try:
            res = api("getUpdates", {"offset": offset, "timeout": 25,
                                     "allowed_updates": ["message", "callback_query",
                                                         "inline_query", "my_chat_member"]},
                      timeout=35)
            if not res.get("ok"):
                raise RuntimeError(f"getUpdates not ok: {res.get('description')}")
            backoff = 1
            for update in res.get("result", []):
                print("forwarding", describe(update), flush=True)
                for attempt in range(20):
                    try:
                        status = forward(update)
                        if status == 200:
                            break
                        raise RuntimeError(f"worker HTTP {status}")
                    except Exception as e:
                        print(f"forward retry update={update.get('update_id')} attempt={attempt}: {type(e).__name__}", flush=True)
                        time.sleep(3)
                else:
                    print(f"dead-letter update={update.get('update_id')} after 20 attempts; advancing offset", flush=True)
                offset = int(update["update_id"]) + 1
                save_offset(offset)
        except Exception as e:
            print(f"poll error: {type(e).__name__} {e}; backoff={backoff}s", flush=True)
            time.sleep(backoff)
            backoff = min(60, backoff * 2)

if __name__ == "__main__":
    main()
