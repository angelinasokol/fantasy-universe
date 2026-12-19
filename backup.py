"""Create a private SQLite snapshot and verify a trial restore."""
import datetime
import os
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path
from server import DATA, ROOT


def backup(source, folder):
    if folder.resolve().is_relative_to(ROOT) or not source.is_file():
        raise ValueError('Проверьте источник и выберите каталог вне сайта.')
    folder.mkdir(mode=0o700,parents=True,exist_ok=True)
    name = datetime.datetime.now(datetime.timezone.utc).strftime('store-%Y%m%d-%H%M%S-%f.sqlite3')
    path = folder / name
    path.touch(mode=0o600,exist_ok=False)
    with closing(sqlite3.connect(source)) as live, closing(sqlite3.connect(path)) as copy:
        live.backup(copy)
    with tempfile.TemporaryDirectory() as work, closing(sqlite3.connect(path)) as saved, \
            closing(sqlite3.connect(Path(work)/'restore.sqlite3')) as restored:
        saved.backup(restored)
        if restored.execute("pragma integrity_check").fetchall()!=[('ok',)] or restored.execute('pragma foreign_key_check').fetchall():
            raise ValueError('Ошибка проверки базы.')
        for table in ('books','users','orders','consents','history'):
            query='SELECT count(*) FROM '+table
            if saved.execute(query).fetchone()!=restored.execute(query).fetchone():
                raise ValueError('Ошибка пробного восстановления.')
    return path


if __name__=='__main__':
    os.umask(0o077)
    print(backup(DATA / 'store.sqlite3',Path(os.getenv('BACKUP_DIR',DATA / 'backups'))))
