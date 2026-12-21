"""Build the asset-free mobile PWA from current sources."""
import argparse
import hashlib
import json
import shutil
from pathlib import Path

from android.app_version import APP_VERSION

HERE = Path(__file__).resolve().parent

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=False)
    names = ['index.html', 'app.js', 'browse.js', 'style.css', 'encode.js', 'export.js', 'gif.js',
             'archive.js', 'native.js', 'storage.js', 'bundled.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']
    shared = ['game-fps.js', 'game-fps.css', 'dr-game-fps.v1.json']
    names.extend(shared)
    for name in names:
        source = HERE.parent / 'animation' if name in shared else HERE
        shutil.copy2(source / name, args.out / name)
    page = args.out / 'index.html'
    page.write_text(page.read_text(encoding='utf-8').replace('__APP_VERSION__', APP_VERSION), encoding='utf-8')
    version = hashlib.sha256(b''.join((args.out / name).read_bytes() for name in names) + (HERE / 'sw.js').read_bytes()).hexdigest()[:16]
    worker = (HERE / 'sw.js').read_text(encoding='utf-8').replace('__VERSION__', version).replace('__FILES__', json.dumps(['./'] + ['./' + name for name in names]))
    (args.out / 'sw.js').write_text(worker, encoding='utf-8')
    (args.out / '.nojekyll').touch()
    print(f'PWA built: {args.out.resolve()} ({sum(p.stat().st_size for p in args.out.iterdir())} bytes)')

if __name__ == '__main__':
    main()
