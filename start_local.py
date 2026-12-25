"""Start the real store on loopback with persistent data outside the repository."""
import getpass
import os
import webbrowser
from pathlib import Path
from threading import Timer


def main():
    os.environ.update(SECURE_COOKIE='0',AUTHOR_EMAIL='',AUTHOR_PASSWORD='',
                      ORDER_INSTRUCTIONS='',GIFT_INSTRUCTIONS='')
    os.environ.setdefault('FANTASY_DATA',str(Path.home()/'.fantasy-universe-local'))
    import server
    server.initialize()
    with server.closing(server.connect()) as db:
        owner=db.execute("SELECT id FROM users WHERE admin=1").fetchone()
    if not owner:
        server.ADMIN=input('Почта владельца сайта: ').strip().lower()
        if not server.ADMIN:
            raise SystemExit('Запустите сайт снова, когда будет известна почта автора.')
        password=getpass.getpass('Пароль автора (от 10 символов): ')
        if password!=getpass.getpass('Повторите пароль: '):
            raise SystemExit('Пароли не совпали.')
        os.environ['AUTHOR_PASSWORD']=password
        try:
            server.initialize()
        finally:
            os.environ.pop('AUTHOR_PASSWORD',None)
            del password
    docs=server.documents
    def local_documents():
        data=docs()
        data.setdefault('privacy','Данные сохраняются на этом компьютере в SQLite. Владелец компьютера управляет базой. Ссылки подтверждения выводятся в терминал.')
        data.setdefault('consent','Я согласен на сохранение адреса почты и профиля в локальной базе на этом компьютере.')
        return data
    server.documents=local_documents
    http=server.ThreadingHTTPServer(('127.0.0.1',8769),server.Handler)
    http.local_instance=True
    url='http://127.0.0.1:8769'
    def local_letter(email,kind,token):
        page='verify' if kind=='verify' else 'recover'
        print(f'Ссылка для {email}\n{url}/{page}.html?token={token}',flush=True)
    server.send_link=local_letter
    print(f'Автор — {url}/writer.html\nЧитатели — {url}/account.html\nДанные — {server.DATA}\nОстановка — Ctrl+C',flush=True)
    Timer(.6,webbrowser.open,args=[url+'/writer.html']).start()
    try:
        http.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        http.server_close()


if __name__=='__main__':
    main()
