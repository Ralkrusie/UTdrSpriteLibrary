"""Personal data is separate from immutable packages and exported files."""
import json
import os
import sqlite3
import threading
from pathlib import Path

class Preferences:
    def __init__(self, root):
        self.root = Path(root).resolve()
        personal = self.root / 'personal'
        personal.mkdir(parents=True, exist_ok=True)
        self.file = personal / 'settings.sqlite3'
        self.lock = threading.RLock()
        with self.connect() as db:
            db.execute('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)')

    def connect(self):
        return sqlite3.connect(self.file, timeout=10)

    def get(self, key, default=None):
        with self.connect() as db:
            row = db.execute('SELECT value FROM settings WHERE key=?', (key,)).fetchone()
        return json.loads(row[0]) if row else default

    def set(self, key, value):
        with self.connect() as db:
            db.execute('INSERT OR REPLACE INTO settings VALUES (?,?)', (key, json.dumps(value, ensure_ascii=False)))
        return value

    def favorite(self, key, enabled):
        self.favorites([key], enabled)

    def favorites(self, keys, enabled):
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute("SELECT value FROM settings WHERE key='favorites'").fetchone()
            items = set(json.loads(row[0]) if row else [])
            items.update(keys) if enabled else items.difference_update(keys)
            db.execute("INSERT OR REPLACE INTO settings VALUES ('favorites',?)", (json.dumps(sorted(items)),))

    @property
    def output_dir(self):
        return self.get('output_dir', str(self.root / 'exports'))

    @property
    def output_locations(self):
        return self.get('output_locations', [])

    def edit_location(self, change):
        if not isinstance(change, dict) or change.get('action') not in ('save', 'remove'):
            raise ValueError('无效的常用目录操作')
        value = change.get('path')
        if not isinstance(value, str) or not Path(value).is_absolute():
            raise ValueError('请输入完整的文件夹路径')
        locations = self.output_locations
        if change['action'] == 'remove':
            # A disconnected drive must also be removable without touching the filesystem.
            return [item for item in locations if Path(item['path']) != Path(value)]
        name = change.get('name', '')
        if not isinstance(name, str) or len(name.strip()) > 80 or any(c in name for c in '\r\n\0'):
            raise ValueError('请输入不超过 80 个字的目录名称')
        path = Path(self.set_output(value, remember=False))
        entry = {'name': name.strip() or path.name[:80] or str(path), 'path': str(path)}
        for index, item in enumerate(locations):
            if Path(item['path']) == path:
                locations[index] = entry
                break
        else:
            locations.append(entry)
        return locations

    def output_path(self, value, *, saved=False):
        if not isinstance(value, (str, Path)) or not str(value).strip():
            raise ValueError('请输入完整的文件夹路径')
        path = Path(value).expanduser()
        if not path.is_absolute():
            raise ValueError('请输入完整的文件夹路径')
        if saved:
            entry = next((item for item in self.output_locations if Path(item['path']) == path), None)
            if not entry:
                raise ValueError('此目录已从常用目录中移除')
            path = Path(entry['path'])
            if not path.is_dir() or not os.access(path, os.W_OK):
                raise ValueError('常用目录不可用，请检查路径或写入权限')
        path = path.resolve()
        if any(path.is_relative_to(self.root / name) for name in ('packages', 'personal', 'cache', 'library')):
            raise ValueError('请选择素材、缓存与个人设置以外的导出位置')
        return path

    def set_output(self, value, remember=True, *, saved=False):
        path = self.output_path(value, saved=saved)
        if not saved:
            path.mkdir(parents=True, exist_ok=True)
        if remember:
            self.set('output_dir', str(path))
        return str(path)
