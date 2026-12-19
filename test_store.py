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

    def test_orders(self):
        author, reader, guest = client(),client(),client()
        self.assertIn(b'store-api', guest('/'))
        guest('/server.py',expected=404)
        guest('/store.sqlite3',expected=404)
        self.assertEqual(len(guest('/api/state')['books']),5)
        author('/api/login',dict(email=server.ADMIN,password=self.password))
        data = dict(book='meteorite',free='1',price='230',revision=0,intro='Проверка',
                    manuscript='# Начало\nПривет!\n# Продолжение\nСекрет')
        author('/api/save',data)
        uri = '/api/chapter?book=meteorite&index='
        guest(uri+'0',expected=404)
        data.update(revision=1,published='on')
        author('/api/save',data)
        author('/api/save',data,409)
        self.assertEqual(guest(uri+'0')['text'],'Привет!')
        guest(uri+'1',expected=403)
        guest('/api/order',dict(book='meteorite',price=230),401)
        credentials = dict(email='reader@example.test',password=self.password)
        reader('/api/register',credentials)
        reader('/api/save',data,403)
        reader('/api/order',dict(book='meteorite',price=1),409)
        for _ in range(2):
            reader('/api/order',dict(book='meteorite',price=230))
        orders = author('/api/pending')['orders']
        self.assertEqual(len(orders),1)
        reader(uri+'1',expected=403)
        reader('/api/approve',orders[0],403)
        reader('/api/edit?book=meteorite',expected=403)
        self.assertNotIn('Секрет',str(reader('/api/state')))
        author('/api/approve',orders[0])
        self.assertEqual(reader(uri+'1')['text'],'Секрет')
        reader('/api/logout',{})
        reader(uri+'1',expected=403)
        reader('/api/login',credentials)
        self.assertEqual(reader('/api/state')['orders'][0]['status'],'paid')
        guest(uri+'1',expected=403)
        self.assertFalse(author('/api/pending')['orders'])


if __name__ == '__main__':
    unittest.main()
