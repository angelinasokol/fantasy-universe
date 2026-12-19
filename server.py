"""Private development server for the direct bookstore. Python 3.10+."""
import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import sqlite3
import time
from contextlib import closing
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent
DATA = Path(os.getenv("FANTASY_DATA", str(Path.home() / ".fantasy-universe"))).resolve()
BOOKS = set(re.findall(r"id: '([a-z-]+)'", (ROOT / 'js/catalog.js').read_text(encoding="utf-8")))
INSTRUCTIONS = os.environ.get("ORDER_INSTRUCTIONS", "").strip()
SECURE = os.getenv("SECURE_COOKIE", "1") != "0"
ADMIN = os.getenv("AUTHOR_EMAIL", "").strip().lower()
SESSION = "fantasy_session"
COOKIE = "; HttpOnly; SameSite=Lax; Path=/" + ("; Secure" if SECURE else "")


def connect():
    db = sqlite3.connect(DATA / "store.sqlite3", timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("pragma foreign_keys=on")
    return db


def password_hash(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=32768, r=8, p=2, maxmem=67108864)


def initialize():
    if DATA.is_relative_to(ROOT):
        raise SystemExit("Храните базу данных вне папки сайта.")
    DATA.mkdir(parents=True, mode=0o700, exist_ok=True)
    with closing(connect()) as db, db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS users(
          id INTEGER PRIMARY KEY,email TEXT UNIQUE,salt BLOB,password BLOB,admin INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS sessions(
          hash TEXT PRIMARY KEY,user INTEGER REFERENCES users(id), expires INTEGER);
        CREATE TABLE IF NOT EXISTS attempts(address TEXT,ts INTEGER);
        CREATE TABLE IF NOT EXISTS books(
          id TEXT PRIMARY KEY,intro TEXT,price INTEGER,free INTEGER DEFAULT 1,
          manuscript TEXT DEFAULT '',published INTEGER DEFAULT 0,revision INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS orders(
          id INTEGER PRIMARY KEY, user INTEGER REFERENCES users(id), book TEXT REFERENCES books(id),
          price INTEGER NOT NULL, status TEXT DEFAULT 'pending', created INTEGER, confirmed INTEGER,
          UNIQUE(user,book));
        """)
        db.executemany("INSERT OR IGNORE INTO books(id) VALUES (?)", [(i,) for i in BOOKS])
        secret = os.environ.get("AUTHOR_PASSWORD", "")
        if ADMIN and not db.execute("SELECT id FROM users WHERE admin=1").fetchone():
            if not 14 <= len(secret) <= 128:
                raise SystemExit("Для первого запуска с автором задайте AUTHOR_PASSWORD (14–128 символов).")
            salt = secrets.token_bytes(16)
            db.execute("INSERT INTO users(email,salt,password,admin) VALUES(?,?,?,1)",
                       (ADMIN,salt,password_hash(secret,salt)))


class Invalid(Exception):
    def __init__(self, message, status=400):
        self.status = status
        super().__init__(message)


def split_chapters(manuscript):
    parts = re.split(r"^# +([^\n]+)$", manuscript, flags=re.MULTILINE)
    if parts[0].strip():
        raise Invalid("Начните рукопись со строки «# Название главы».")
    result = []
    for title, text in zip(parts[1::2], parts[2::2]):
        if not title.strip() or not text.strip():
            raise Invalid("У каждой главы должны быть название и текст.")
        result.append((title.strip(), text.strip()))
    return result


def integer(value, low=0, high=100000):
    try:
        n = int(str(value))
    except ValueError:
        raise Invalid("Проверьте числовые поля.") from None
    if not low <= n <= high:
        raise Invalid("Число за пределами допустимого диапазона.")
    return n


def details(row):
    chapters = split_chapters(row["manuscript"]) if row["published"] else []
    return dict(intro=row["intro"] if row["published"] else None,
                price=row["price"] if row["published"] else None,
                free=row["free"], titles=[title for title,_ in chapters],
                available=bool(INSTRUCTIONS and len(chapters) > row["free"] and row["price"]))


def dispatch(db, method, route, data, identity, address):
    token = hashlib.sha256(identity.encode()).hexdigest()
    now = int(time.time())
    user = db.execute("""SELECT users.* FROM sessions JOIN users ON sessions.user=users.id
                          WHERE hash=? AND expires>?""", (token,now)).fetchone()
    uid = user["id"] if user else None
    admin = bool(user and user["admin"])
    book = data.get("book", "")
    if not isinstance(book,str):
        raise Invalid("Неверная книга.")
    row = db.execute("SELECT * FROM books WHERE id=?", (book,)).fetchone()
    if method == "GET" and route == "state":
        orders = db.execute("SELECT id,book,price,status FROM orders WHERE user=? ORDER BY id DESC",(uid,))
        return dict(books={x["id"]:details(x) for x in db.execute("SELECT * FROM books")},
                    user=user["email"] if user else None, admin=admin, orders=list(map(dict,orders)),
                    instructions=INSTRUCTIONS if uid else "")
    if method == "GET" and route == "chapter":
        if not row or not row["published"]:
            raise Invalid("Глава недоступна.",404)
        i = integer(data.get("index"))
        if i >= row["free"] and not db.execute(
            "SELECT id FROM orders WHERE user=? AND book=? AND status='paid'",(uid,book)).fetchone():
            raise Invalid("Для чтения этой главы нужен доступ к книге.",403)
        chapters = split_chapters(row["manuscript"])
        if i >= len(chapters):
            raise Invalid("Глава не найдена.",404)
        return dict(text=chapters[i][1])
    if method == "POST" and route in ("register","login"):
        email, password = data.get("email"),data.get("password")
        if not isinstance(email,str) or not isinstance(password,str):
            raise Invalid("Заполните поля входа.")
        email = email.strip().lower()
        if len(email)>254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+",email) or not 10<=len(password)<=128:
            raise Invalid("Проверьте почту и пароль (от 10 до 128 символов).")
        db.execute("DELETE FROM attempts WHERE ts < ?", (now-300,))
        if db.execute("SELECT count(*) FROM attempts WHERE address=?", (address,)).fetchone()[0] >= 15:
            raise Invalid("Слишком много попыток. Попробуйте через пять минут.",429)
        db.execute("INSERT INTO attempts VALUES(?,?)",(address,now))
        db.commit()
        account = db.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        if route == "register":
            if account or email == ADMIN:
                raise Invalid("Не удалось создать аккаунт. Попробуйте войти.")
            salt = secrets.token_bytes(16)
            uid = db.execute("INSERT INTO users(email,salt,password) VALUES(?,?,?)",
                             (email,salt,password_hash(password,salt))).lastrowid
        else:
            derived = password_hash(password,account["salt"] if account else bytes(16))
            if not account or not hmac.compare_digest(account["password"],derived):
                raise Invalid("Проверьте почту или пароль.",401)
            uid = account["id"]
        db.execute("DELETE FROM sessions WHERE expires<=? OR hash=?", (now,token))
        sid = secrets.token_urlsafe(32)
        db.execute("INSERT INTO sessions VALUES(?,?,?)",
                   (hashlib.sha256(sid.encode()).hexdigest(),uid,now+604800))
        return {"_cookie":SESSION+"="+sid+"; Max-Age=604800"+COOKIE}
    if method == "POST" and route == "logout":
        db.execute("DELETE FROM sessions WHERE hash=?",(token,))
        return {"_cookie":SESSION+"=; Max-Age=0"+COOKIE}
    if not user:
        raise Invalid("Войдите в личный кабинет.",401)
    if method == "POST" and route == "order":
        if not row or not details(row)["available"] or row["price"]!=data.get("price"):
            raise Invalid("Условия заказа изменились. Обновите страницу.",409)
        db.execute("""INSERT OR IGNORE INTO orders(user,book,price,created)
                      VALUES(?,?,?,?)""",(uid,book,row["price"],now))
        return {}
    if not admin:
        raise Invalid("Доступ только для автора.",403)
    if method == "GET" and route == "pending":
        orders = db.execute("""SELECT orders.id,book,price,email FROM orders JOIN users ON users.id=orders.user
                                WHERE status='pending' ORDER BY orders.id""")
        return {"orders":list(map(dict,orders))}
    if method == "POST" and route == "approve":
        db.execute("UPDATE orders SET status='paid', confirmed=? WHERE id=? AND status='pending'",
                   (now,integer(data.get('id'),1,2**63-1)))
        return {}
    if method == "GET" and route == "edit" and row:
        return dict(row)
    if method == "POST" and route == "save" and row:
        price,free = integer(data.get("price"),1),integer(data.get("free"),1)
        manuscript, intro = data.get("manuscript"),data.get("intro")
        if not isinstance(manuscript,str) or not isinstance(intro,str) or len(intro)>3000:
            raise Invalid("Проверьте текст книги.")
        manuscript = manuscript.replace("\r\n","\n").strip()
        published = data.get("published")=="on"
        if published and len(split_chapters(manuscript))<free:
            raise Invalid("Добавьте главы или уменьшите число бесплатных.")
        if not published and db.execute("SELECT id FROM orders WHERE book=?",(book,)).fetchone():
            raise Invalid("Есть заказы. Доступ читателей к этой книге нельзя отключить.")
        updated = db.execute("""UPDATE books SET intro=?,price=?,free=?,manuscript=?,published=?,revision=revision+1
                                WHERE id=? AND revision=?""",
                             (intro,price,free,manuscript,published,book,integer(data.get("revision"))))
        if not updated.rowcount:
            raise Invalid("Эта книга уже изменена. Откройте редактор заново.",409)
        return {}
    raise Invalid("Не найдено.",404)


class Handler(BaseHTTPRequestHandler):
    def reply(self, body, mime, status=200, cookie=None):
        self.send_response(status)
        self.send_header("Content-Type",mime)
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        if cookie:
            self.send_header("Set-Cookie",cookie)
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def serve(self):
        path = urlsplit(self.path)
        if self.command=="GET" and path.path in ("/","/index.html"):
            page = (ROOT / "index.html").read_bytes().replace(b"<head>",b'<head><meta name="store-api" content="/api/">')
            return self.reply(page, "text/html; charset=utf-8")
        if self.command=="GET" and re.fullmatch(r"/(?:css|js|assets/web|assets/fonts)/[\w.-]+\.(?:css|js|webp|woff|txt)",path.path):
            target = ROOT / path.path[1:]
            if target.is_file() and target.resolve().is_relative_to(ROOT):
                return self.reply(target.read_bytes(),mimetypes.guess_type(str(target))[0] or "application/octet-stream")
        status,cookie = 200,None
        try:
            if not path.path.startswith("/api/"):
                raise Invalid("Страница не найдена.",404)
            if self.command == "POST":
                if self.headers.get("X-Book-Request")!="1" or self.headers.get_content_type()!="application/json":
                    raise Invalid("Неверный формат запроса.",403)
                length = integer(self.headers.get("Content-Length"),1,8000000)
                data = json.loads(self.rfile.read(length))
                if not isinstance(data,dict):
                    raise Invalid("Нужен объект.")
            else:
                data = {k:v[0] for k,v in parse_qs(path.query).items()}
            jar = SimpleCookie(self.headers.get("Cookie",""))
            sid = jar[SESSION].value if SESSION in jar else ""
            with closing(connect()) as db, db:
                if self.command == "POST":
                    db.execute("BEGIN IMMEDIATE")
                result = dispatch(db,self.command,path.path[5:],data,sid,self.client_address[0])
                cookie = result.pop("_cookie",None)
        except Invalid as exc:
            status,result = exc.status,{"error":str(exc)}
        except (ValueError,sqlite3.IntegrityError):
            status,result = 400,{"error":"Проверьте введённые данные."}
        self.reply(json.dumps(result,ensure_ascii=False).encode(),"application/json; charset=utf-8",status,cookie)

    do_GET = serve
    do_POST = serve


if __name__=="__main__":
    initialize()
    port = int(os.getenv("PORT","8000"))
    print(f"Откройте http://localhost:{port}", flush=True)
    ThreadingHTTPServer(("127.0.0.1",port),Handler).serve_forever()
