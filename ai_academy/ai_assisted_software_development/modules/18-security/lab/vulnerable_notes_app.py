"""
!!! INTENTIONALLY INSECURE: FOR LAB 18.2 ONLY !!!

This tiny notes API is written the way AI tools often write code when nobody
asks about security. It contains several deliberate vulnerabilities. Do NOT
reuse this code, deploy it, or bind it to any address other than 127.0.0.1.

Run:
    python vulnerable_notes_app.py
It listens on http://127.0.0.1:8018 and stores data in ./notes_lab.db.

Quick start (in another terminal; "terminal" is the text window where you type commands;
`curl` sends a web request: -X sets the method, -d the data sent, -H a header):
    curl -s -X POST localhost:8018/register -d '{"username":"alice","password":"alicepw"}'
    curl -s -X POST localhost:8018/register -d '{"username":"bob","password":"bobpw"}'
    curl -s -X POST localhost:8018/login -d '{"username":"alice","password":"alicepw"}'
        -> {"token": "..."}
    curl -s -X POST localhost:8018/notes -H "Authorization: Bearer <alice token>" \
         -d '{"title":"groceries","body":"milk, eggs"}'
    curl -s "localhost:8018/notes/1" -H "Authorization: Bearer <token>"
    curl -s "localhost:8018/search?q=milk" -H "Authorization: Bearer <token>"
    curl -s "localhost:8018/export?file=alice.txt" -H "Authorization: Bearer <token>"
    curl -s localhost:8018/admin/users -H "Authorization: Bearer <admin token>"

Your job: find the vulnerabilities by reading, demonstrate some with curl,
write failing tests, then direct an AI agent to fix them one at a time.
"""

import hashlib
import json
import os
import sqlite3
import traceback
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

HOST = "127.0.0.1"  # never change this for the lab
PORT = 8018
DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "notes_lab.db")
EXPORT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "exports")

ADMIN_TOKEN = "admin-secret-token-123"


def db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    os.makedirs(EXPORT_DIR, exist_ok=True)
    with db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                body TEXT NOT NULL
            );
            """
        )


def hash_password(pw):
    return hashlib.md5(pw.encode()).hexdigest()


def make_token(username):
    return hashlib.sha256(username.encode()).hexdigest()


def user_from_token(token):
    with db() as conn:
        for row in conn.execute("SELECT id, username FROM users"):
            if make_token(row["username"]) == token:
                return dict(row)
    return None


class Handler(BaseHTTPRequestHandler):
    def _send(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def _json_body(self):
        length = int(self.headers.get("Content-Length", 0))
        return json.loads(self.rfile.read(length) or b"{}")

    def _token(self):
        auth = self.headers.get("Authorization", "")
        return auth.removeprefix("Bearer ").strip()

    def _current_user(self):
        return user_from_token(self._token())

    def do_POST(self):
        try:
            path = urlparse(self.path).path
            data = self._json_body()
            if path == "/register":
                with db() as conn:
                    conn.execute(
                        "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                        (data["username"], hash_password(data["password"])),
                    )
                return self._send(201, {"ok": True})
            if path == "/login":
                with db() as conn:
                    row = conn.execute(
                        "SELECT * FROM users WHERE username = ?", (data["username"],)
                    ).fetchone()
                if row is None:
                    return self._send(404, {"error": "no such user"})
                if row["password_hash"] != hash_password(data["password"]):
                    return self._send(401, {"error": "wrong password"})
                return self._send(200, {"token": make_token(row["username"])})
            if path == "/notes":
                user = self._current_user()
                if not user:
                    return self._send(401, {"error": "login required"})
                with db() as conn:
                    cur = conn.execute(
                        "INSERT INTO notes (owner_id, title, body) VALUES (?, ?, ?)",
                        (user["id"], data["title"], data["body"]),
                    )
                with open(os.path.join(EXPORT_DIR, f"{user['username']}.txt"), "a") as f:
                    f.write(f"{data['title']}: {data['body']}\n")
                return self._send(201, {"id": cur.lastrowid})
            return self._send(404, {"error": "not found"})
        except Exception:
            return self._send(500, {"error": traceback.format_exc()})

    def do_GET(self):
        try:
            url = urlparse(self.path)
            params = parse_qs(url.query)

            if url.path == "/admin/users":
                if self._token() == ADMIN_TOKEN:
                    with db() as conn:
                        rows = conn.execute("SELECT * FROM users").fetchall()
                    return self._send(200, [dict(r) for r in rows])
                return self._send(403, {"error": "admins only"})

            user = self._current_user()
            if not user:
                return self._send(401, {"error": "login required"})

            if url.path.startswith("/notes/"):
                note_id = url.path.split("/")[-1]
                with db() as conn:
                    row = conn.execute(
                        "SELECT * FROM notes WHERE id = ?", (note_id,)
                    ).fetchone()
                if row is None:
                    return self._send(404, {"error": "not found"})
                return self._send(200, dict(row))

            if url.path == "/search":
                q = params.get("q", [""])[0]
                query = (
                    f"SELECT * FROM notes WHERE owner_id = {user['id']} "
                    f"AND body LIKE '%{q}%'"
                )
                with db() as conn:
                    rows = conn.execute(query).fetchall()
                return self._send(200, [dict(r) for r in rows])

            if url.path == "/export":
                name = params.get("file", [""])[0]
                with open(os.path.join(EXPORT_DIR, name)) as f:
                    return self._send(200, {"content": f.read()})

            return self._send(404, {"error": "not found"})
        except Exception:
            return self._send(500, {"error": traceback.format_exc()})


if __name__ == "__main__":
    init_db()
    print(f"INTENTIONALLY VULNERABLE lab app on http://{HOST}:{PORT} (local only)")
    HTTPServer((HOST, PORT), Handler).serve_forever()
