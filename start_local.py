"""Private desktop edition, bound to the local computer only."""
import os
from pathlib import Path
import webbrowser
from threading import Timer

def main():
    folder = Path(__file__).resolve().parent.parent/'data'
    if not (folder/'store.sqlite3').is_file():
        raise SystemExit('Распакуйте архив полностью. Нужен файл data/store.sqlite3.')
    os.environ.update(FANTASY_DATA=str(folder),SECURE_COOKIE='0',AUTHOR_EMAIL='',ORDER_INSTRUCTIONS='Это тестовый заказ. Деньги переводить не нужно. Подтвердите его в разделе заказов кабинета автора.')
    import server
    server.initialize()
    http = server.ThreadingHTTPServer(('127.0.0.1',8769),server.Handler)
    http.local_instance = True
    url = f'http://127.0.0.1:{http.server_port}'
    def local_letter(email,kind,token):
        if email=='admin@fantasy.test':
            raise server.Invalid('Для локального администратора используйте выданный пароль.')
        page = 'verify' if kind=='verify' else 'recover'
        print(f'Локальное письмо для {email}\n{url}/{page}.html?token={token}',flush=True)
    server.send_link = local_letter
    print(f'Откройте {url} в браузере. Для остановки нажмите Ctrl+C.',flush=True)
    Timer(.6,webbrowser.open,args=[url+'/login.html']).start()
    try:
        http.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        http.server_close()

if __name__=='__main__':
    main()
