"""Tiny ticketing status service for the T6 container lab (standard library only).

Endpoints:
  GET /healthz  -> 200 if the process is alive (liveness)
  GET /readyz   -> 200 only if Postgres and Redis accept TCP connections (readiness)
  GET /visits   -> increments a counter in Redis and returns it
  GET /config   -> shows non-secret configuration (never echo secrets!)

Configuration comes from environment variables, never from values baked into the image:
  APP_PORT (default 8080), APP_HOST (default 127.0.0.1; compose.yaml sets 0.0.0.0 inside the container, see README),
  DB_HOST, DB_PORT, REDIS_HOST, REDIS_PORT, SECRET_KEY (required).
"""
import json
import os
import socket
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = os.environ.get("APP_HOST", "127.0.0.1")  # loopback unless told otherwise
PORT = int(os.environ.get("APP_PORT", "8080"))
DB = (os.environ.get("DB_HOST", "db"), int(os.environ.get("DB_PORT", "5432")))
REDIS = (os.environ.get("REDIS_HOST", "cache"), int(os.environ.get("REDIS_PORT", "6379")))
SECRET_KEY = os.environ.get("SECRET_KEY")


def tcp_ok(addr, timeout=0.5):
    try:
        with socket.create_connection(addr, timeout=timeout):
            return True
    except OSError:
        return False


def redis_incr(key, timeout=0.5):
    """Send INCR using the Redis wire protocol (RESP) and return the integer reply."""
    with socket.create_connection(REDIS, timeout=timeout) as s:
        k = key.encode()
        s.sendall(b"*2\r\n$4\r\nINCR\r\n$" + str(len(k)).encode() + b"\r\n" + k + b"\r\n")
        reply = s.recv(64)
    if not reply.startswith(b":"):
        raise RuntimeError(f"unexpected Redis reply: {reply!r}")
    return int(reply[1:].split(b"\r\n")[0])


class Handler(BaseHTTPRequestHandler):
    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/healthz":
            return self._json(200, {"status": "alive"})
        if self.path == "/readyz":
            deps = {"db": tcp_ok(DB), "cache": tcp_ok(REDIS)}
            return self._json(200 if all(deps.values()) else 503, deps)
        if self.path == "/visits":
            try:
                return self._json(200, {"visits": redis_incr("visits")})
            except (OSError, RuntimeError) as e:
                return self._json(503, {"error": "cache unavailable", "detail": type(e).__name__})
        if self.path == "/config":
            return self._json(200, {"db": f"{DB[0]}:{DB[1]}", "cache": f"{REDIS[0]}:{REDIS[1]}", "secret_key_set": bool(SECRET_KEY)})
        return self._json(404, {"error": "not found"})

    def log_message(self, fmt, *args):
        # one line per request on stdout, so `docker logs` / `docker compose logs` can show it
        sys.stdout.write("%s %s\n" % (self.log_date_time_string(), fmt % args))
        sys.stdout.flush()


def main():
    if not SECRET_KEY:
        sys.exit("SECRET_KEY is not set. Put it in .env (never in the Dockerfile).")
    print(f"listening on {HOST}:{PORT} db={DB[0]}:{DB[1]} cache={REDIS[0]}:{REDIS[1]}", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()


if __name__ == "__main__":
    main()
