"""Build small, original sprite packages for the isolated desktop tests."""
import hashlib
import json
from pathlib import Path
import sys

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/animation'))
from library import make_package


def build(folder):
    releases = (ROOT / 'releases').resolve()
    if not folder.is_relative_to(releases) or folder == releases:
        raise ValueError('Choose a new test directory under releases')
    (folder / 'images').mkdir(parents=True)

    def sprite(name, width, height, count, chapters=()):
        frames = []
        for i in range(count):
            path = f'images/{width}x{height}-{i}.png'
            if not (folder / path).exists():
                with Image.new('RGBA', (width, height)) as image:
                    if name == 'spr_long':
                        x = 8 + i * 112 // count
                        draw = ImageDraw.Draw(image)
                        draw.line((8, 44, width - 8, 44), fill='#6d7691', width=2)
                        draw.polygon([(x, 12), (x + 7, 28), (x, 40), (x - 7, 28)], fill='#24c08c')
                    if name == 'spr_bounce':
                        # A short, easily distinguishable cycle for the full-grid fit check.
                        draw = ImageDraw.Draw(image)
                        x = 10 + i * 4
                        y = 9 + round(20 * ((i - 5.5) / 5.5) ** 2)
                        draw.line((6, 37, 58, 37), fill='#6d7691')
                        draw.ellipse((x - 6, 35, x + 6, 36), fill='#41495a')
                        draw.ellipse((x-7, y-7, x+7, y+7), fill='#15576b')
                        draw.ellipse((x-6, y-7, x+5, y+4), fill='#2fcee5')
                        draw.line((x-4, y-4, x-2, y-4), fill='#dafffa', width=2)
                    else:
                        image.putpixel((i, 2), (36, 192, 140, 255))
                    image.save(folder / path)
            frames.append({'image': path, 'width': width, 'height': height})
        return {'name': name, 'id': hashlib.sha256(name.encode()).hexdigest(), 'chapters': list(chapters),
                'width': width, 'height': height, 'speed': 1, 'speed_type': 'FramesPerGameFrame', 'frames': frames}

    def package(filename, game, sprites, sources=()):
        groups = [{'kind': 'sprite', 'name': v['name'], 'variants': [v]} for v in sprites]
        (folder / 'catalog.json').write_text(json.dumps({'schema': 1, 'items': groups}), encoding='utf-8')
        make_package(folder, folder / (filename + '.zip'), {
            'game': game, 'name': filename, 'version': '1', 'language': '', 'sources': sources,
        })

    # Chapter 5 crosses the 48-item page boundary. Chapter 2 provides ties in both area and frame count.
    mixed = [sprite(f'spr_lane_{i:02}', 10, 8, 2, [5]) for i in range(52)]
    mixed.extend([
        sprite('spr_probe_walk_z', 12, 8, 3, [2]),
        sprite('spr_probe_walk_a', 8, 12, 2, [2]),
        sprite('spr_probe_walk_left', 6, 8, 4, [2]),
        sprite('spr_probe_walk_b', 16, 8, 2, [2]),
        sprite('spr_probe_idle', 10, 10, 3, [2]),
        sprite('spr_still', 8, 8, 1, [2]),
    ])
    partial = sprite('spr_incomplete', 8, 8, 1, [2])
    partial['frames'].append({'missing': True})
    empty = sprite('spr_no_bitmap', 8, 8, 0, [2])
    package('mixed', 'DR', mixed + [partial, empty])
    package('static', 'GM', [sprite('spr_badge', 8, 8, 1), sprite('spr_marker', 12, 8, 1)])
    incomplete = [partial | {'chapters': []}, empty | {'chapters': []}]
    package('incomplete', 'GM', incomplete)
    # The pixel at (frame index, 2) identifies every frame in a rendered preview or export.
    uneven = sprite('spr_uneven', 12, 8, 1)
    uneven['frames'].extend(sprite('tall', 8, 12, 1)['frames'])
    package('preview', 'GM', [sprite('spr_long', 128, 56, 128), *incomplete, uneven,
                              sprite('spr_bounce', 64, 42, 12)])

    # Only the lookup keys are from the reference cases. Reuse the original bouncing-ball frames.
    ui = ROOT / 'tools/animation'
    cases = json.loads((ui / 'game-fps-cases.json').read_text(encoding='utf-8'))
    table = json.loads((ui / 'dr-game-fps.v1.json').read_text(encoding='utf-8'))

    def sources_for(digest):
        return [{'file': f'chapter{ch}_windows/data.win', 'sha256': entry[digest]}
                for ch, entry in table['chapters'].items()]

    rates = [sprite('spr_bounce', 64, 42, 12, cases[i]['chapters']) | {'id': cases[i]['id'], 'name': name}
             for i, name in [(13, 'spr_shared'), (9, 'spr_precise'), (1, 'spr_unrated'), (12, 'spr_fifth')]]
    package('rates', 'DR', rates, sources_for('sha256'))
    package('rates-zh', 'DR', rates, sources_for('zhSha256'))
    package('unverified', 'DR', rates)


if __name__ == '__main__':
    build(Path(sys.argv[1]).resolve())
