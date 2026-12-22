"""Private development server for the direct bookstore. Python 3.10+."""
import base64, ssl, smtplib
from email.message import EmailMessage
from build_pages import PAGES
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

from datetime import date, datetime, timedelta, timezone

ROOT = Path(__file__).resolve().parent
DATA = Path(os.getenv("FANTASY_DATA", str(Path.home() / ".fantasy-universe"))).resolve()
BOOKS = list(re.findall(r"id: '([a-z-]+)'", (ROOT / 'js/catalog.js').read_text(encoding="utf-8")))
INSTRUCTIONS = os.environ.get("ORDER_INSTRUCTIONS", "").strip()
SECURE = os.getenv("SECURE_COOKIE", "1") != "0"
ADMIN = os.getenv("AUTHOR_EMAIL", "").strip().lower()
GIFT_INSTRUCTIONS = os.getenv("GIFT_INSTRUCTIONS", "").strip()
SESSION = "fantasy_session_v2"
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
          id TEXT PRIMARY KEY,intro TEXT,price INTEGER,free INTEGER DEFAULT 2,
          manuscript TEXT DEFAULT '',published INTEGER DEFAULT 0,revision INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS orders(
          id INTEGER PRIMARY KEY, user INTEGER REFERENCES users(id), book TEXT REFERENCES books(id),
          price INTEGER NOT NULL, status TEXT DEFAULT 'pending', created INTEGER, confirmed INTEGER,
          UNIQUE(user,book));
        """)
        db.executescript("""
        CREATE TABLE IF NOT EXISTS links(
          digest TEXT PRIMARY KEY, user INTEGER REFERENCES users(id), kind TEXT, expires INTEGER);
        CREATE TABLE IF NOT EXISTS history(
          id INTEGER PRIMARY KEY, order_id INTEGER, status TEXT, price INTEGER, ts INTEGER, actor INTEGER, book TEXT);
        CREATE TABLE IF NOT EXISTS consents(
          user INTEGER REFERENCES users(id), kind TEXT, version TEXT, ts INTEGER);
        CREATE INDEX IF NOT EXISTS attempts_time ON attempts(ts);
        CREATE INDEX IF NOT EXISTS orders_status ON orders(status);
        CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
        """)
        migrations = {
            'books': {'meta':"TEXT DEFAULT '{}'",'chapters':'TEXT','removed':'INTEGER DEFAULT 0'},
            'users': {'verified':'INTEGER DEFAULT 0','name':"TEXT DEFAULT ''",'created':'INTEGER','temporary':'INTEGER DEFAULT 0'}
        }
        for table, fields in migrations.items():
            present = {row[1] for row in db.execute(f'PRAGMA table_info({table})')}
            for key, definition in fields.items():
                if key not in present:
                    db.execute(f'ALTER TABLE {table} ADD COLUMN {key} {definition}')
        db.execute("UPDATE users SET verified=1 WHERE admin=1")
        db.executemany("INSERT OR IGNORE INTO books(id,published) VALUES (?,1)", [(i,) for i in BOOKS])
        db.execute("UPDATE books SET published=1 WHERE revision=0 AND removed=0 AND manuscript=''")


        db.execute("CREATE UNIQUE INDEX IF NOT EXISTS sole_author ON users(admin) WHERE admin=1")
        if ADMIN and not re.fullmatch(r"[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}",ADMIN):
            raise SystemExit("Проверьте почту автора.")
        secret = os.environ.get("AUTHOR_PASSWORD", "")
        if ADMIN and not db.execute("SELECT id FROM users WHERE admin=1").fetchone():
            if db.execute("SELECT id FROM users WHERE email=?",(ADMIN,)).fetchone():
                raise SystemExit("Почта автора уже принадлежит читателю. Выберите отдельный адрес.")
            if not 14 <= len(secret) <= 128:
                raise SystemExit("Для первого запуска с автором задайте AUTHOR_PASSWORD (14–128 символов).")
            salt = secrets.token_bytes(16)
            db.execute("INSERT INTO users(email,salt,password,admin,verified) VALUES(?,?,?,1,1)",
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


def documents():
    result = {}
    for kind in ('terms', 'privacy', 'consent'):
        path = DATA / (kind+'.txt')
        if path.is_file():
            result[kind] = path.read_text(encoding="utf-8").strip()
    return result


def agree(db, uid, kind, now):
    doc = documents().get(kind)
    if not doc:
        raise Invalid("Документы ещё не опубликованы.", 409)
    db.execute("INSERT INTO consents VALUES (?,?,?,?)", (uid, kind, digest(doc), now))


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def string(value, limit, required=False):
    if not isinstance(value, str) or len(value) > limit or (required and not value.strip()):
        raise Invalid("Проверьте текстовые поля.")
    return value


def photo(value):
    string(value, 2666800)
    head, _, encoded = value.partition(',')
    raw = base64.b64decode(encoded, validate=True)
    valid = {
        'data:image/png;base64': raw.startswith(b'\x89PNG\r\n\x1a\n'),
        'data:image/jpeg;base64': raw.startswith(b'\xff\xd8\xff'),
        'data:image/webp;base64': raw.startswith(b'RIFF') and raw[8:12]==b'WEBP'
    }
    if not valid.get(head) or not 16 <= len(raw) <= 2000000:
        raise Invalid("Допустимы только JPEG, PNG и WebP до 2 МБ.")
    return value


def chapters(row, include_drafts=False):
    if row["chapters"] is not None:
        items = json.loads(row["chapters"])
    else:
        items = [dict(title=t, body=b, photos=[], draft=False)
                 for t,b in split_chapters(row["manuscript"])]
    return [c for c in items if include_drafts or not c["draft"]]


def promotion(data):
    mode = data.get('mode', 'paid')
    if mode not in ('paid', 'discount', 'free', 'temporary'):
        raise Invalid('Выберите режим продажи.')
    discount = integer(data.get('discount'), 1, 99) if mode == 'discount' else 0
    start = end = ''
    if mode in ('temporary', 'discount'):
        try:
            start = date.fromisoformat(data.get('start')).isoformat()
            end = date.fromisoformat(data.get('end')).isoformat()
        except (ValueError, TypeError):
            raise Invalid('Укажите обе даты акции.') from None
        if start > end:
            raise Invalid('Проверьте даты акции.')
    return dict(mode=mode, start=start, end=end, discount=discount)


def today_moscow():
    return datetime.now(timezone(timedelta(hours=3))).date().isoformat()


def details(row, today=None):
    info = json.loads(row['meta'])
    key = row["id"]
    info.setdefault('position', BOOKS.index(key)+1 if key in BOOKS else 100000)
    if key=='not-last':
        info.setdefault('status','В процессе')
    if row["intro"] is not None:
        info["intro"] = row["intro"]
    titles = [item["title"] for item in chapters(row)] if row["published"] else []
    free = 2
    today = today or today_moscow()
    period = info.get('start', '') <= today <= info.get('end', '')
    mode = info.get('mode', 'paid')
    full = mode == 'free' or (mode == 'temporary' and period)
    percent = info['discount'] if mode == 'discount' and period else 0
    base = row['price']
    price = 0 if full else base * (100 - percent) / 100 if percent else base
    sale = (not full and INSTRUCTIONS and len(titles)>free and row["price"]
            and all(len(documents().get(k,'')) for k in ('terms','privacy','consent')))
    return dict(info, price=price, basePrice=base, fullFree=full, activeDiscount=percent, free=free, titles=titles, available=bool(sale),
                published=bool(row['published']), revision=row['revision'])


def store_book(db, data, row, key):
    if not row and not re.fullmatch('book-[0-9]{10,18}',key):
        raise Invalid('Неверный код книги.')
    revision = integer(data.get('revision'))
    if (row and row['revision']!=revision) or (not row and revision):
        raise Invalid('Откройте актуальную версию книги перед сохранением.',409)
    offer = promotion(data)
    price = integer(data.get('price'), 0 if offer['mode']=='free' else 1)
    meta = dict(**offer, title=string(data.get("title"),180,True).strip(), genre=string(data.get("genre",""),90),
                age=string(data.get("age",""),12),position=integer(data.get("position"),1),
                status=data.get("status"),cover=photo(data.get('cover')) if data.get('cover') or key not in BOOKS else '')
    if meta['status'] not in ('Завершена','В процессе'):
        raise Invalid('Проверьте статус книги.')
    free = 2
    if offer['mode']!='free' and row and details(row).get('status')=='В процессе' and meta['status']=='Завершена' and price <= (row['price'] or 0):
        raise Invalid("При завершении книги укажите цену выше цены подписки.")
    intro = string(data.get("intro",""),50000)
    items = data.get('chapters')
    if not isinstance(items,list) or len(items)>1000:
        raise Invalid('Проверьте список глав.')
    clean = []
    for c in items:
        if not isinstance(c,dict) or not isinstance(c.get('photos',[]),list):
            raise Invalid('Проверьте главу.')
        draft = c.get("draft") is not False
        clean.append(dict(title=string(c.get("title"),180,not draft),body=string(c.get("body"),1000000,not draft),
                          photos=[photo(p) for p in c.get('photos',[])],draft=draft))
    published = data.get('published') is True
    count = sum(not c["draft"] for c in clean)
    if published and offer['mode']=='free' and not count:
        raise Invalid("Опубликуйте хотя бы одну главу.")
    # Allow editing a catalogue announcement before its sample is ready.
    announcement = key in BOOKS and row and not chapters(row) and count == 0
    if published and not announcement and offer['mode']!='free' and count<free and meta['status']=='Завершена':
        raise Invalid("Опубликуйте первые две главы.")
    if row and db.execute("SELECT id FROM orders WHERE book=? AND status IN ('paid','pending')",(key,)).fetchone():
        if not published or count<len(chapters(row)):
            raise Invalid("Нельзя закрыть доступ к заказанным главам.")
    if not row:
        db.execute('INSERT INTO books(id) VALUES (?)',(key,))
    db.execute("""UPDATE books SET intro=?,price=?,free=?,manuscript='',published=?,meta=?,chapters=?,
                  revision=revision+1 WHERE id=?""",
               (intro,price,free,published,json.dumps(meta,ensure_ascii=False),json.dumps(clean,ensure_ascii=False),key))
    return {}


def send_link(email, kind, code):
    url = os.getenv('PUBLIC_URL','').rstrip('/')
    host = os.getenv('SMTP_HOST')
    sender = os.getenv('SMTP_FROM')
    if not host or not sender or not re.fullmatch('https://[a-zA-Z0-9.:-]+',url):
        raise Invalid("Почта сайта пока не подключена.",503)
    msg = EmailMessage()
    msg['From'],msg['To'] = sender,email
    msg['Subject'] = 'Вселенная фэнтези · '+('Подтверждение почты' if kind=='verify' else 'Новый пароль')
    page = 'verify' if kind=='verify' else 'recover'
    msg.set_content(f'Ссылка действует 30 минут.\n{url}/{page}.html?token={code}\nЕсли вы не отправляли запрос, проигнорируйте письмо.')
    try:
        with smtplib.SMTP_SSL(host,int(os.getenv('SMTP_PORT','465')),timeout=8,context=ssl.create_default_context()) as mail:
            if os.getenv('SMTP_USER'):
                mail.login(os.environ['SMTP_USER'],os.getenv('SMTP_PASSWORD',''))
            mail.send_message(msg)
    except OSError:
        raise Invalid('Не удалось отправить письмо. Повторите позже.',503) from None


def account_action(db, route, data, address, now, token):
    db.execute("DELETE FROM attempts WHERE ts < ?", (now-300,))
    if db.execute("SELECT count(*) FROM attempts WHERE address=?",(address,)).fetchone()[0]>=15:
        raise Invalid("Повторите через пять минут.",429)
    db.execute("INSERT INTO attempts VALUES(?,?)",(address,now))
    db.commit()
    db.execute("BEGIN IMMEDIATE")
    if route in ('reset','verify'):
        link = db.execute("SELECT user FROM links WHERE digest=? AND expires>? AND kind=?",
                          (digest(string(data.get('token'),128,True)),now,route)).fetchone()
        if not link:
            raise Invalid('Ссылка недействительна или устарела.')
        uid = link['user']
        if route=='reset':
            password = string(data.get("password"),128)
            if len(password)<10:
                raise Invalid('Минимум 10 символов.')
            if len(password)<14 and db.execute("SELECT admin FROM users WHERE id=?",(uid,)).fetchone()[0]:
                raise Invalid('Для автора нужно минимум 14 символов.')
            salt = secrets.token_bytes(16)
            db.execute("UPDATE users SET salt=?,password=? WHERE id=?",(salt,password_hash(password,salt),uid))
            db.execute("DELETE FROM sessions WHERE user=?",(uid,))
        db.execute("UPDATE users SET verified=1 WHERE id=?",(uid,))
        db.execute("DELETE FROM links WHERE user=?",(uid,))
        return {}
    email = string(data.get("email"),254).strip().lower()
    if not re.fullmatch(r"[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}",email):
        raise Invalid('Проверьте адрес почты.')
    account = db.execute("SELECT * FROM users WHERE email=?",(email,)).fetchone()
    if route!='recover':
        password = string(data.get("password"),128)
        if len(password)<10:
            raise Invalid('Минимум 10 символов.')
    if route == 'login':
        derived = password_hash(password,account["salt"] if account else bytes(16))
        if not account or not hmac.compare_digest(account["password"],derived):
            raise Invalid("Проверьте почту или пароль.",401)
        if not account['verified']:
            raise Invalid('Подтвердите почту. Для получения новой ссылки воспользуйтесь восстановлением пароля.',403)
        db.execute("DELETE FROM sessions WHERE expires<=? OR hash=?",(now,token))
        sid = secrets.token_urlsafe(32)
        lifetime = 8*3600 if account['admin'] else 24*3600
        db.execute("INSERT INTO sessions VALUES(?,?,?)",(digest(sid),account['id'],now+lifetime))
        return {"_cookie":SESSION+"="+sid+COOKIE, "admin":bool(account["admin"] and not account["temporary"])}
    if route=='register':
        if not db.execute('SELECT 1 FROM users WHERE admin=1').fetchone():
            raise Invalid('Сначала необходимо настроить аккаунт автора.',503)
        if data.get('consent')!='on' or not documents().get('privacy'):
            raise Invalid('Для регистрации требуется согласие и опубликованная политика.')
        if account or email==ADMIN:
            raise Invalid('Этот адрес уже использован. Попробуйте восстановить пароль.')
        salt = secrets.token_bytes(16)
        uid = db.execute("INSERT INTO users(email,salt,password,created) VALUES(?,?,?,?)",
                         (email,salt,password_hash(password,salt),now)).lastrowid
        agree(db,uid,'consent',now)
        kind='verify'
    elif account:
        uid,kind = account['id'],'reset'
    else:
        return {'sent':True}
    code = secrets.token_urlsafe(32)
    db.execute('DELETE FROM links WHERE expires<=? OR (user=? AND kind=?)',(now,uid,kind))
    db.execute('INSERT INTO links VALUES(?,?,?,?)',(digest(code),uid,kind,now+1800))
    send_link(email,kind,code)
    return {'sent':True}


def dispatch(db, method, route, data, identity, address):
    token = hashlib.sha256(identity.encode()).hexdigest()
    now = int(time.time())
    user = db.execute("""SELECT users.* FROM sessions JOIN users ON sessions.user=users.id
                          WHERE hash=? AND expires>?""", (token,now)).fetchone()
    uid = user["id"] if user else None
    temporary = bool(user and user["temporary"])
    admin = bool(user and user["admin"] and not temporary)
    if temporary and route not in ("state","password","logout","chapter"):
        raise Invalid("Смените временный пароль в личном кабинете.",403)
    book = data.get("id" if route=="store-book" else "book","")
    if not isinstance(book,str):
        raise Invalid("Неверная книга.")
    row = db.execute("SELECT * FROM books WHERE id=? AND removed=0",(book,)).fetchone()
    if method=="GET" and route=="state":
        orders = db.execute("SELECT id,book,price,status FROM orders WHERE user=? ORDER BY id DESC",(uid,))
        rows = db.execute("SELECT * FROM books WHERE removed=0 AND (published=1 OR ?)",(admin,))
        today = today_moscow()
        catalog = {x["id"]: details(x, today) for x in rows}
        if not uid:
            catalog = {k:v for k,v in catalog.items() if not v['fullFree']}
        return dict(books=catalog,documents=documents(),
                    user=user["email"] if user else None,name=user["name"] if user else '',
                    gifts=bool(GIFT_INSTRUCTIONS),admin=admin,temporary=temporary,orders=list(map(dict,orders)),instructions=INSTRUCTIONS if uid else "")
    if method=="GET" and route=="chapter":
        if not row or not row["published"]:
            raise Invalid("Глава недоступна.",404)
        i = integer(data.get("index"))
        info = details(row)
        if info['fullFree'] and not uid:
            raise Invalid("Глава недоступна.",404)
        if not info['fullFree'] and i >= info["free"] and not admin and not db.execute(
            "SELECT id FROM orders WHERE user=? AND book=? AND status='paid'",(uid,book)).fetchone():
            raise Invalid("Для чтения этой главы нужен доступ к книге.",403)
        items = chapters(row)
        if i>=len(items):
            raise Invalid("Глава не найдена.",404)
        return items[i]
    if method=="POST" and route=="gift":
        if not row or not row["published"] or not GIFT_INSTRUCTIONS:
            raise Invalid("Приём подарков пока не подключён.",409)
        amount = integer(data.get("amount"),150,2**53-1)
        return dict(amount=amount, instructions=GIFT_INSTRUCTIONS)
    if method=="POST" and route in ("register","login","verify","reset","recover"):
        return account_action(db,route,data,address,now,token)
    if method=="POST" and route=="logout":
        db.execute("DELETE FROM sessions WHERE hash=?",(token,))
        return {"_cookie":SESSION+"=; Max-Age=0"+COOKIE}
    if not user:
        raise Invalid("Войдите в личный кабинет.",401)
    if method=="POST" and route=="password":
        old = string(data.get("old"),128,True)
        new = string(data.get("new"),128,True)
        if len(new)<14 or old==new:
            raise Invalid("Выберите другой пароль длиной от 14 символов.")
        if not hmac.compare_digest(password_hash(old,user["salt"]),user["password"]):
            raise Invalid("Неверный текущий пароль.",403)
        salt=secrets.token_bytes(16)
        db.execute("UPDATE users SET password=?,salt=?,temporary=0 WHERE id=?",(password_hash(new,salt),salt,uid))
        db.execute("DELETE FROM sessions WHERE user=?",(uid,))
        return {"_cookie":SESSION+"=; Max-Age=0"+COOKIE}
    if method=="POST" and route=="profile":
        db.execute('UPDATE users SET name=? WHERE id=?',(string(data.get("name"),80,True).strip(),uid))
        return {}
    if method=="POST" and route=="order":
        offer = details(row) if row else None
        if not offer or not offer["available"] or offer["price"]!=data.get("price") or data.get('accepted') is not True:
            raise Invalid("Проверьте условия заказа и согласие с офертой.",409)
        prior = db.execute("SELECT * FROM orders WHERE user=? AND book=?",(uid,book)).fetchone()
        if prior and prior['status'] in ('paid','pending'):
            return {}
        agree(db,uid,'terms',now)
        # Keep a distinct ID for retries so old approvals cannot affect a new order.
        if prior:
            db.execute("DELETE FROM orders WHERE id=?",(prior['id'],))
        number = max(db.execute('SELECT coalesce(max(id),0) FROM orders').fetchone()[0],
                     db.execute('SELECT coalesce(max(order_id),0) FROM history').fetchone()[0],
                     prior['id'] if prior else 0)+1
        db.execute("INSERT INTO orders(id,user,book,price,created) VALUES(?,?,?,?,?)",(number,uid,book,offer["price"],now))
        db.execute("INSERT INTO history(order_id,status,price,ts,actor,book) VALUES(?,?,?,?,?,?)",
                   (number,'pending',offer["price"],now,uid,book))
        return {}
    if not admin:
        raise Invalid("Доступ только для автора.",403)
    if method=="GET" and route=="orders":
        orders = db.execute("""SELECT orders.id,book,price,email,status,orders.created FROM orders
                               JOIN users ON users.id=orders.user ORDER BY orders.id DESC""")
        return {"orders":list(map(dict,orders))}
    if method=="POST" and route in ("approve","refunded","failed"):
        number = integer(data.get('id'),1,2**63-1)
        previous = 'paid' if route=='refunded' else 'pending'
        status = 'paid' if route=='approve' else route
        order = db.execute('SELECT * FROM orders WHERE id=?',(number,)).fetchone()
        if not order:
            raise Invalid('Заказ не найден.',404)
        if order['status']==status:
            return {}
        if order['status']!=previous:
            raise Invalid('Статус изменился. Обновите список заказов.',409)
        db.execute("UPDATE orders SET status=?,confirmed=? WHERE id=?",(status,now,number))
        db.execute("INSERT INTO history(order_id,status,price,ts,actor,book) VALUES(?,?,?,?,?,?)",
                   (number,status,order['price'],now,uid,order['book']))
        return {}
    if method=="GET" and route=="edit" and row:
        return dict(details(row),chapters=chapters(row,True))
    if method=="POST" and route=="store-book":
        return store_book(db,data,row,book)
    if method=="POST" and route=="delete" and row:
        if db.execute('SELECT id FROM orders WHERE book=?',(book,)).fetchone():
            raise Invalid('У книги есть заказы.')
        if integer(data.get('revision'))!=row['revision']:
            raise Invalid("Книга уже изменена.",409)
        db.execute("UPDATE books SET removed=1,published=0,revision=revision+1 WHERE id=?",(book,))
        return {}
    raise Invalid("Не найдено.",404)


class Handler(BaseHTTPRequestHandler):
    def log_request(self, code="-", size="-"):
        self.log_message("%s %s %s",self.command,self.path.split("?")[0],code)

    def reply(self, body, mime, status=200, cookie=None):
        self.send_response(status)
        self.send_header("Content-Type",mime)
        self.send_header("Referrer-Policy","no-referrer" if "token" in parse_qs(urlsplit(self.path).query) else "same-origin")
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
        if getattr(self.server,"local_instance",False) and self.headers.get("Host")!=f"127.0.0.1:{self.server.server_port}":
            return self.reply(b"Invalid host","text/plain",403)
        path = urlsplit(self.path)
        if self.command=="GET" and path.path in ["/"]+["/"+p+".html" for p in PAGES]:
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
                if path.path=="/api/state":
                    result["local"]=getattr(self.server,"local_instance",False)
                cookie = result.pop("_cookie",None)
        except Invalid as exc:
            status,result = exc.status,{"error":str(exc)}
        except (ValueError,RecursionError,sqlite3.IntegrityError):
            status,result = 400,{"error":"Проверьте введённые данные."}
        self.reply(json.dumps(result,ensure_ascii=False).encode(),"application/json; charset=utf-8",status,cookie)

    do_GET = serve
    do_POST = serve


if __name__=="__main__":
    initialize()
    port = int(os.getenv("PORT","8000"))
    print(f"Откройте http://localhost:{port}", flush=True)
    ThreadingHTTPServer(("127.0.0.1",port),Handler).serve_forever()
