"""Round-trip synthetic RGBA frames through the mobile GIF encoder with Node.js and Pillow."""
from pathlib import Path
from random import Random
import subprocess
import tempfile

from PIL import Image

MOBILE = Path(__file__).resolve().parent
ENCODE = """
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gifEncoder} from './gif.js';

const [width, height, repeat, fps] = process.argv.slice(1).map(Number);
const pixels = new Uint8ClampedArray(fs.readFileSync(0));
const stride = width * height * 4;
function encode(limit) {
  const encoder = gifEncoder(width * repeat, height * repeat, fps, limit);
  for (let offset = 0; offset < pixels.length; offset += stride) {
    const data = pixels.subarray(offset, offset + stride);
    encoder.add({width, height, data}, repeat);
  }
  return encoder.finish();
}
const result = encode(64000000);
assert.equal(result.type, 'image/gif');
const bytes = Buffer.from(await result.arrayBuffer());
assert.deepEqual(Buffer.from(await encode(result.size).arrayBuffer()), bytes);
assert.throws(() => encode(result.size - 1), /GIF 文件过大/);
if (result.size > 65536) assert.throws(() => encode(65536), /GIF 文件过大/);
process.stdout.write(bytes);
"""


def check(out, name, frames, *, repeat=1, fps=30, quantized=()):
    width, height = frames[0].size
    path = out / f"{name}.gif"
    command = ["node", "--input-type=module", "-e", ENCODE, str(width), str(height), str(repeat), str(fps)]
    pixels = b"".join(frame.tobytes() for frame in frames)
    path.write_bytes(subprocess.check_output(command, cwd=MOBILE, input=pixels))
    with Image.open(path) as gif:
        assert gif.size == (width * repeat, height * repeat), name
        assert gif.n_frames == len(frames) and gif.info["loop"] == 0, name
        for i, frame in enumerate(frames):
            gif.seek(i)
            rgb = frame.convert("RGB")
            if i in quantized:
                rgb = rgb.point(lambda c: round(c / 51) * 51)
            expected = Image.new("RGBA", frame.size)
            expected.paste(rgb, mask=frame.getchannel("A").point(lambda a: 255 if a >= 128 else 0))
            expected = expected.resize(gif.size, Image.Resampling.NEAREST)
            assert gif.convert("RGBA").tobytes() == expected.tobytes(), (name, i)
            delay = max(1, int((i + 1) * 100 / fps + .5) - int(i * 100 / fps + .5))
            assert gif.info["duration"] == delay * 10 and gif.disposal_method == 2, (name, i)
    return path.stat().st_size


def row(colors):
    image = Image.new("RGBA", (len(colors), 1))
    image.putdata(colors)
    return image


def main():
    releases = MOBILE.parents[1] / "releases"
    releases.mkdir(exist_ok=True)
    out = Path(tempfile.mkdtemp(prefix="mobile-gif-check-", dir=releases))
    print(out, flush=True)
    colors = [(i, 255 - i, i * 103 % 256, 255) for i in range(256)]

    # Distinct adjacent pairs force one literal per pixel. End just before, at
    # and after a 255-byte sub-block, each LZW width increase and a full table.
    literals = [colors[k] for i in range(64) for j in range(64) for k in (i, 64 + j)]
    for boundary in (224, 255, 767, 1791, 3839):
        for n in (boundary - 1, boundary, boundary + 1):
            check(out, f"literal-{n}", [row(literals[:n])])

    # 46,395 literals fill exactly 256 sub-blocks (64 KiB with length bytes).
    # One more literal forces a flush followed by a single-byte sub-block.
    for width, height in ((5155, 9), (6628, 7)):
        image = Image.new("RGBA", (width, height))
        image.putdata((literals * 6)[:width * height])
        check(out, f"buffer-{width * height}", [image])

    check(out, "single", [row([(5, 6, 7, 127)])], fps=0.1)
    check(out, "palette", [
        row(colors[:255] + [(0, 0, 0, 127)]), row(colors),
        row([(255, 43, 13, a) for a in range(256)]), row([(34, 8, 255, 0)] * 256),
    ], repeat=3, quantized=(1,))
    check(out, "timing", [row([colors[i]]) for i in range(53)], fps=12.626506, repeat=5)
    sparse = Image.new("RGBA", (320, 240))
    sparse.putpixel((101, 51), (5, 6, 7, 128))
    sparse_size = check(out, "sparse", [sparse], repeat=5, fps=120)
    assert sparse_size < 65536, "Sparse frame did not compress"

    rng = Random(27498)
    for width, height, count, repeat in ((513, 393, 3, 1), (239, 157, 2, 2)):
        noise = [Image.frombytes("RGBA", (width, height), rng.randbytes(width * height * 4))
                 for _ in range(count)]
        size = check(out, f"noise-{repeat}x", noise, repeat=repeat, quantized=range(count))
        assert size > 2 * 65536, "Expected multiple output chunks"
    print("Mobile GIF checks passed")


if __name__ == "__main__":
    main()
