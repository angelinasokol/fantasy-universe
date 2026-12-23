"""Integration tests for the bookstore, using a disposable database."""
import json
import os
import secrets
import tempfile
import threading
import unittest
from http.cookiejar import CookieJar
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import build_opener, HTTPCookieProcessor, Request

import server


def client():
    opener = build_opener(HTTPCookieProcessor(CookieJar()))
    def request(path, data=None, expected=200):
        headers = {"Content-Type":"application/json","X-Book-Request":"1"}
        req = Request(base + path, json.dumps(data).encode() if data is not None else None, headers)
        try:
            response = opener.open(req, timeout=5)
        except HTTPError as exc:
            response = exc
        with response:
            request.cookie = response.headers.get("Set-Cookie", "")
            raw = response.read()
            assert response.status == expected, (path, response.status, raw[:200])
            return json.loads(raw) if response.headers.get_content_type()=="application/json" else raw
    return request


class StoreTest(unittest.TestCase):
    def setUp(self):
        global base
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        server.DATA = Path(folder.name)
        server.ADMIN = 'author@example.test'
        server.INSTRUCTIONS = 'Проверка заказа'
        server.SECURE = False
        server.COOKIE = server.COOKIE.replace("; Secure", "")
        self.password = secrets.token_urlsafe(24)
        with patch.dict(os.environ, AUTHOR_PASSWORD=self.password):
            server.initialize()
        http = server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        base = 'http://127.0.0.1:%s' % http.server_port
        self.addCleanup(http.server_close)
        self.addCleanup(http.shutdown)
        threading.Thread(target=http.serve_forever,daemon=True).start()

        self.guest, self.reader, self.author = client(),client(),client()
        self.creds = dict(email='reader@example.test', password=self.password)
        self.author('/api/login',dict(email=server.ADMIN,password=self.password))
        self.data = dict(id='meteorite',free=1,price=230,revision=0,intro='Проверка',position=1,
                         title='Метеорит',status='Завершена',published=True,
                         chapters=[dict(title='Начало',body='Привет!',draft=False),
                                   dict(title='Черновик',body='Тайна',draft=True),
                                   dict(title='Вторая',body='Второй текст',draft=False),
                                   dict(title='Продолжение',body='Секрет',draft=False)])
        for k in ('consent','terms','privacy'):
            (server.DATA/(k+'.txt')).write_text('Тест',encoding='utf-8')
        self.url = '/api/chapter?book=meteorite&index='

    def register(self):
        with patch.object(server,'send_link') as mail:
            self.reader('/api/register',dict(self.creds,consent='on'))
            self.reader('/api/login',self.creds,403)
            code = mail.call_args.args[-1]
        self.reader('/api/verify',dict(token=code))
        self.reader('/api/verify',dict(token=code),400)
        self.reader('/api/login',self.creds)

    def test_author_login(self):
        self.assertIn(server.SESSION+"=",self.author.cookie)
        self.assertNotIn("Max-Age",self.author.cookie)
        self.assertTrue(self.author('/api/state')['admin'])
        self.guest('/api/login',dict(email=server.ADMIN,password='invalid-password'),401)
        self.guest('/api/orders',expected=401)
        self.register()
        self.assertFalse(self.reader('/api/state')['admin'])
        self.reader('/api/orders',expected=403)
        self.author('/api/logout',{})
        self.assertFalse(self.author('/api/state')['admin'])
        self.author('/api/orders',expected=401)

    def test_common_login(self):
        self.assertTrue(self.guest('/api/login',dict(email=server.ADMIN,password=self.password))['admin'])
        self.register()
        self.assertFalse(self.reader('/api/login',dict(self.creds,admin=True))['admin'])
        self.reader('/api/orders',expected=403)
        server.initialize()
        self.assertTrue(self.author('/api/state')['admin'])
        self.assertEqual(self.reader('/api/state')['user'],self.creds['email'])

    def test_expiry(self):
        self.register()
        with patch.object(server.time,'time',return_value=server.time.time()+8*3600+5):
            self.assertFalse(self.author('/api/state')['admin'])
            self.assertTrue(self.reader('/api/state')['user'])
        with patch.object(server.time,'time',return_value=server.time.time()+24*3600+5):
            self.assertFalse(self.reader('/api/state')['user'])

    def test_pages(self):
        for p in server.PAGES:
            self.assertIn(b'store-api',self.guest('/'+p+'.html'))
        for p in ('/store.sqlite3','/server.py','/terms.txt','/assets/images/private.txt'):
            self.guest(p,expected=404)
        self.assertEqual(len(self.guest('/api/state')['books']),5)

    def test_reset(self):
        self.register()
        self.reader('/api/profile',dict(name='Иван'))
        self.assertEqual(self.reader('/api/state')['name'],'Иван')
        with patch.object(server,'send_link') as mail:
            self.guest('/api/recover',dict(email=self.creds['email']))
            new = secrets.token_urlsafe(16)
            self.guest('/api/reset',dict(password=new,token=mail.call_args.args[-1]))
        self.assertFalse(self.reader('/api/state')['user'])
        self.reader('/api/login',self.creds,401)
        self.reader('/api/login',dict(self.creds,password=new))

    def test_publication(self):
        a,g = self.author,self.guest
        a('/api/store-book',dict(self.data,published=False))
        self.assertNotIn('meteorite',g('/api/state')['books'])
        g(self.url+'0',expected=404)
        a('/api/store-book',self.data,409)
        a('/api/store-book',dict(self.data,revision=1))
        self.assertEqual(g(self.url+'0')['body'],'Привет!')
        self.assertNotIn('Черновик',str(g('/api/state')))
        self.assertEqual(len(a('/api/edit?book=meteorite')['chapters']),4)
        g(self.url+'2',expected=403)
        g('/api/edit?book=meteorite',expected=401)
        key = 'book-1234567890123'
        a('/api/store-book',dict(self.data,id=key,cover='data:image/png;base64,QQ=='),400)
        cover = 'data:image/webp;base64,'+server.base64.b64encode((server.ROOT/'assets/web/menu.webp').read_bytes()).decode()
        a('/api/store-book',dict(self.data,id=key,cover=cover))
        self.assertIn(key,g('/api/state')['books'])
        a('/api/delete',dict(book=key,revision=1))
        a('/api/delete',dict(book='meteorite',revision=2))
        server.initialize()
        self.assertEqual(len(g('/api/state')['books']),4)

    def test_restore(self):
        from backup import backup
        self.author('/api/store-book', self.data)
        copy = backup(server.DATA/'store.sqlite3',server.DATA/'archive')
        with server.closing(server.sqlite3.connect(copy)) as db:
            chapters = db.execute("SELECT chapters FROM books WHERE id='meteorite'").fetchone()[0]
            self.assertEqual(json.loads(chapters)[3]['body'],'Секрет')

    def test_initial_password(self):
        with server.closing(server.connect()) as db,db:
            db.execute("UPDATE users SET temporary=1 WHERE admin=1")
        self.assertTrue(self.author('/api/state')['temporary'])
        self.author('/api/orders',expected=403)
        self.author('/api/password',dict(old=self.password,new='123456789'),400)
        new = secrets.token_hex(5)
        self.author('/api/password',dict(old=self.password,new=new))
        self.assertIsNone(self.author('/api/state')['user'])
        self.author('/api/login',dict(email=server.ADMIN,password=self.password),401)
        self.author('/api/login',dict(email=server.ADMIN,password=new))
        self.assertTrue(self.author('/api/state')['admin'])

    def test_two_free_chapters(self):
        self.author('/api/store-book',dict(self.data,free=99))
        self.assertEqual(self.guest('/api/state')['books']['meteorite']['free'],2)
        self.guest(self.url+'0')
        self.assertEqual(self.guest(self.url+'1')['body'],'Второй текст')
        self.guest(self.url+'2',expected=403)
        self.author(self.url+'2')

    def test_announcement(self):
        self.author('/api/store-book',dict(self.data,chapters=[],intro='Текст'*900))
        card = self.guest('/api/state')['books']['meteorite']
        self.assertEqual(len(card['intro']),4500)
        self.assertFalse(card['available'])

    def test_special_offers(self):
        self.register()
        a,r,g = self.author,self.reader,self.guest
        data = dict(self.data,mode='discount',discount=10,price=199,start='2026-12-22',end='2026-12-23')
        a('/api/store-book',dict(data,discount=100),400)
        a('/api/store-book',dict(data,end='2025-01-01'),400)
        a('/api/store-book',data)
        with patch.object(server,'today_moscow',return_value='2026-12-22'):
            self.assertEqual(g('/api/state')['books']['meteorite']['price'],179.1)
            req = dict(book='meteorite',accepted=True,price=199)
            r('/api/order',req,409)
            r('/api/order',dict(req,price=179.1))
            self.assertEqual(r('/api/state')['orders'][0]['price'],179.1)
            a('/api/store-book',dict(data,mode='temporary',revision=1))
            self.assertNotIn('meteorite',g('/api/state')['books'])
            g(self.url+'0',expected=404)
            r(self.url+'2')
            r('/api/order',dict(req,price=0),409)
        with patch.object(server,'today_moscow',return_value='2026-12-24'):
            r(self.url+'2',expected=403)
            self.assertEqual(g('/api/state')['books']['meteorite']['price'],199)
            a('/api/approve',a('/api/orders')['orders'][0])
            r(self.url+'2')
        a('/api/store-book',dict(data,mode='free',price=0,revision=2))
        self.assertNotIn('meteorite',g('/api/state')['books'])
        self.assertTrue(r('/api/state')['books']['meteorite']['fullFree'])

    def test_serial(self):
        self.register()
        a,r,g = self.author,self.reader,self.guest
        data = dict(self.data,status='В процессе')
        a('/api/store-book',data)
        g(self.url+'1')
        g(self.url+'2',expected=403)
        r('/api/order',dict(book='meteorite',price=230,accepted=True))
        a('/api/approve',a('/api/orders')['orders'][0])
        r(self.url+'2')
        done = dict(data,status='Завершена',revision=1)
        a('/api/store-book',done,400)
        done['chapters'].append(dict(title='Финал',body='Конец',draft=False))
        a('/api/store-book',dict(done,price=350))
        self.assertEqual(r(self.url+'3')['body'],'Конец')
        self.assertEqual(r('/api/state')['orders'][0]['price'],230)
        self.assertEqual(g('/api/state')['books']['meteorite']['price'],350)
        g(self.url+'1')
        g(self.url+'2',expected=403)

    def test_gift(self):
        from unittest.mock import patch
        self.author('/api/store-book',self.data)
        with patch.object(server,'GIFT_INSTRUCTIONS','Тест'):
            for n in (149,0,150.5):
                self.guest('/api/gift',dict(book='meteorite',amount=n),400)
            for n in (150,275):
                self.assertEqual(self.guest('/api/gift',dict(book='meteorite',amount=n))['amount'],n)
            self.guest(self.url+'2',expected=403)

    def test_orders(self):
        self.register()
        a,r,g = self.author,self.reader,self.guest
        a('/api/store-book', self.data)
        req = dict(book='meteorite',price=230,accepted=True)
        g('/api/order',req,401)
        r('/api/store-book',self.data,403)
        r('/api/order',dict(req,price=1),409)
        r('/api/order',dict(req,accepted=False),409)
        r('/api/order',req)
        a('/api/failed',dict(id=1))
        r(self.url+'2',expected=403)
        for _ in range(2):
            r('/api/order',req)
        orders = a('/api/orders')['orders']
        self.assertEqual(len(orders),1)
        self.assertEqual(orders[0]['id'],2)
        r(self.url+'2',expected=403)
        r('/api/approve',orders[0],403)
        r('/api/edit?book=meteorite',expected=403)
        self.assertNotIn('Секрет',str(r('/api/state')))
        a('/api/approve',dict(id=1),404)
        for _ in range(2):
            a('/api/approve',orders[0])
        self.assertEqual(r(self.url+'2')['body'],'Секрет')
        r(self.url+'3',expected=404)
        g(self.url+'2',expected=403)
        r('/api/logout',{})
        r(self.url+'2',expected=403)
        r('/api/login',self.creds)
        self.assertEqual(r('/api/state')['orders'][0]['status'],'paid')
        a('/api/delete',dict(book='meteorite',revision=1),400)
        a('/api/refunded',orders[0])
        r(self.url+'2',expected=403)
        with server.closing(server.connect()) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM history").fetchone()[0],5)

if __name__ == '__main__':
    unittest.main()
