"""Run against a built PWA or APK assets/web folder using only synthetic sprites."""
import argparse
import io
import json
from pathlib import Path
import random
import subprocess
import tempfile
import zipfile

from PIL import Image, ImageChops, ImageDraw

WIDTH, HEIGHT, COUNT, FPS = 320, 240, 164, 30
SIZE = WIDTH * 5, HEIGHT * 5
HERE = Path(__file__).resolve().parent


def source(i):
    frame = Image.new('RGBA', (WIDTH, HEIGHT))
    if i in (0, 57, 58, 163):
        return frame
    if i == 110:
        # Exercise LZW dictionary growth and resets with 255 opaque colors.
        pixels = random.Random(111).choices(range(255), k=WIDTH * HEIGHT)
        noise = Image.frombytes('P', frame.size, bytes(pixels))
        noise.putpalette(bytes(c for n in range(255) for c in (n, 255-n, n*23 % 256)))
        return noise.convert('RGBA')
    draw = ImageDraw.Draw(frame)
    x, y = i * 7 % 208, i * 11 % 178
    draw.rectangle((x, y, x+111, y+62), (255, i, 42, 255))
    draw.rectangle((x+15, y+25, x+76, y+42), (0, 0, 0, 0))
    # Exactly representable even on premultiplied canvases, on both sides of GIF's cutoff.
    draw.rectangle((x+7, y+4, x+90, y+19), (30, 120, 240, 85))
    draw.rectangle((x+85, y+28, x+98, y+52), (240, 60, 30, 170))
    draw.point((i % 2 * (WIDTH-1), i // 2 % 2 * (HEIGHT-1)), (255, i, 3, 255))
    return frame


def make_pack(out):
    variant = dict(id='a'*64, name='synthetic', chapters=[], width=WIDTH, height=HEIGHT, frames=[])
    meta = dict(format='UTdrSpriteLibrary', schema=1, game='GM', name='Synthetic',
                version='1', language='', sources=[])
    with zipfile.ZipFile(out / 'input.zip', 'x', compression=zipfile.ZIP_DEFLATED) as pack:
        pack.writestr('manifest.json', json.dumps(meta))
        for i in range(COUNT):
            path = f'images/{i}.png'
            png = io.BytesIO()
            source(i).save(png, 'PNG')
            pack.writestr(path, png.getvalue())
            variant['frames'].append(dict(image=path, width=WIDTH, height=HEIGHT))
        pack.writestr('catalog.json', json.dumps(dict(items=[dict(kind='sprite', variants=[variant])])))


def check_pixels(label, i, image, expected):
    assert image.size == SIZE, (label, i, image.size)
    actual = image.convert('RGBA')
    if label == 'GIF':
        # Only visible RGB matters. Compare alpha separately as part of the RGBA diff.
        actual.paste((0, 0, 0, 0), mask=actual.getchannel('A').point(lambda a: 255 if a == 0 else 0))
    mismatch = ImageChops.difference(expected, actual).getbbox(alpha_only=False)
    assert mismatch is None, (label, i, mismatch)


def verify(out):
    with Image.open(out / 'animation.gif') as gif, Image.open(out / 'animation.png') as apng, \
            zipfile.ZipFile(out / 'frames.zip') as frames, Image.open(out / 'current.png') as current:
        assert gif.format == 'GIF' and apng.format == current.format == 'PNG'
        assert gif.n_frames == apng.n_frames == COUNT and current.n_frames == 1
        assert gif.info['loop'] == apng.info['loop'] == 0
        assert frames.namelist() == [f'synthetic_GM_5x_{i:04d}.png' for i in range(COUNT)]
        elapsed = 0
        for i, entry in enumerate(frames.infolist()):
            expected = source(i)
            scaled = expected.resize(SIZE, Image.Resampling.NEAREST)
            with Image.open(io.BytesIO(frames.read(entry))) as png:
                assert png.format == 'PNG' and png.n_frames == 1
                check_pixels('ZIP', i, png, scaled)
            if i == 111:
                check_pixels('Current', i, current, scaled)
            apng.seek(i)
            assert abs(apng.info['duration'] - 1000 / FPS) < 1e-6, (i, apng.info['duration'])
            check_pixels('APNG', i, apng, scaled)
            gif.seek(i)
            elapsed += gif.info['duration']
            assert elapsed == round((i+1) * 100 / FPS) * 10, (i, elapsed)
            expected.putalpha(expected.getchannel('A').point(lambda a: 255 if a >= 128 else 0))
            expected.paste((0, 0, 0, 0), mask=expected.getchannel('A').point(lambda a: 255-a))
            check_pixels('GIF', i, gif, expected.resize(SIZE, Image.Resampling.NEAREST))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('web', type=Path)
    args = parser.parse_args()
    web = args.web.resolve(strict=True)
    if not (web / 'index.html').is_file():
        parser.error('Expected a built mobile directory containing index.html')
    releases = HERE.parents[1] / 'releases'
    releases.mkdir(exist_ok=True)
    out = Path(tempfile.mkdtemp(prefix='mobile-long-export-', dir=releases))
    print('Test directory', out, flush=True)
    make_pack(out)
    subprocess.run(['node', HERE / 'test_long_export.cjs', web, out], check=True)
    verify(out)
    print('PASS: all 164 frames at 1600x1200, GIF/APNG timing, ordered PNGs and current frame')
