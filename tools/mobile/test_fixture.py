"""Generate tiny original test images, never game assets, under releases."""
import argparse
import io
import json
import zipfile
from pathlib import Path
from PIL import Image

releases = Path(__file__).resolve().parents[2] / 'releases'
parser = argparse.ArgumentParser()
parser.add_argument('--out', type=Path, default=releases / 'mobile-pwa-test')
root = parser.parse_args().out.resolve()
if not root.is_relative_to(releases) or root == releases:
    parser.error('Test data must be in its own directory under releases/')
root.mkdir(parents=True, exist_ok=True)
frames = {}
for i in range(2):
    image = Image.new('RGBA', (9, 7), (255, 50 * i, 0, 0))
    image.putpixel((i, 1), (0, 255, 0, 255))
    buffer = io.BytesIO()
    image.save(buffer, format='PNG')
    frames[f'images/frame{i}.png'] = buffer.getvalue()
meta = dict(format='UTdrSpriteLibrary', schema=1, game='DR', name='测试素材包', version='1', language='测试', sources=[])
variant = dict(id='a' * 64, name='sample', chapters=[2, 5], width=9, height=7,
               frames=[dict(image=p, width=9, height=7) for p in frames])
files = {'manifest.json': json.dumps(meta).encode(),
         'catalog.json': json.dumps({'items': [dict(kind='sprite', variants=[variant])]}).encode(), **frames}
for name, compression in [('sample', zipfile.ZIP_DEFLATED), ('stored', zipfile.ZIP_STORED), ('bad', zipfile.ZIP_DEFLATED)]:
    with zipfile.ZipFile(root / (name + '.zip'), 'w', compression=compression) as archive:
        for path, data in files.items():
            archive.writestr(path, data)
        if name == 'bad':
            archive.writestr('../evil.png', b'bad')

with zipfile.ZipFile(root / 'gm.zip', 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    archive.writestr('manifest.json', json.dumps(meta | {'game': 'GM', 'name': 'GM 测试包'}))
    archive.writestr('catalog.json', json.dumps({'items': [dict(kind='sprite', variants=[variant | {'chapters': []}])]}))
    for path, data in frames.items():
        archive.writestr(path, data)

with zipfile.ZipFile(root / 'incomplete.zip', 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    archive.writestr('manifest.json', json.dumps(meta | {'name': 'Incomplete'}))
    first = variant['frames'][0]
    missing = {'missing': True}
    sprites = [variant | {'id': str(i) * 64, 'frames': refs}
               for i, refs in enumerate(([missing, first], [missing], []))]
    items = [dict(kind='sprite', variants=sprites), dict(kind='background', variants=[variant])]
    archive.writestr('catalog.json', json.dumps({'items': items}))
    archive.writestr(first['image'], frames[first['image']])

with zipfile.ZipFile(root / 'static.zip', 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    archive.writestr('manifest.json', json.dumps(meta | {'game': 'GM', 'name': 'Static'}))
    sprites = []
    for i, (name, width, height) in enumerate([('spr_Cat_Idle', 9, 7), ('Spr_cat-run', 8, 10), ('empty', 2, 2)]):
        refs = []
        if name != 'empty':
            path = f'images/test{i}.png'
            buffer = io.BytesIO()
            Image.new('RGBA', (width, height), (0, 255, 127, 255)).save(buffer, format='PNG')
            archive.writestr(path, buffer.getvalue())
            refs.append(dict(image=path, width=width, height=height))
        sprites.append(dict(id=str(i) * 64, name=name, width=width, height=height, chapters=[], frames=refs))
    archive.writestr('catalog.json', json.dumps({'items': [dict(kind='sprite', variants=sprites)]}))

with zipfile.ZipFile(root / 'long.zip', 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    archive.writestr('manifest.json', json.dumps(meta | {'game': 'GM', 'name': 'Long'}))
    long_sprite = variant | {'chapters': [], 'frames': variant['frames'] * 64}
    archive.writestr('catalog.json', json.dumps({'items': [dict(kind='sprite', variants=[long_sprite])]}))
    for path, data in frames.items():
        archive.writestr(path, data)
