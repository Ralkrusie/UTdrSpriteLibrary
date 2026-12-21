"""Refresh the offline table from an existing v2 index and two reviewed DR catalogs."""
import argparse
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZipFile


def catalog(path):
    with ZipFile(path) as archive:
        meta = json.loads(archive.read('manifest.json'))
        items = json.loads(archive.read('catalog.json'))['items']
    assert meta['format'] == 'UTdrSpriteLibrary' and meta['schema'] == 1 and meta['game'] == 'DR'
    sources = {}
    for source in meta['sources']:
        match = re.fullmatch(r'chapter([1-9]\d*)_windows[\\/]data\.win', source['file'], re.I)
        assert match and match[1] not in sources and re.fullmatch('[0-9a-f]{64}', source['sha256'])
        sources[match[1]] = source['sha256']
    sprites = {}
    for group in items:
        if group['kind'] == 'sprite':
            for v in group['variants']:
                if len(v['frames']) > 1:
                    assert v['id'] not in sprites
                    sprites[v['id']] = v
    return sources, sprites


def prepare(index, original, zh):
    data = json.loads(index)
    assert data['schema'] == 2 and data['game_steps_per_second'] == 30
    sources, sprites = catalog(original)
    zh_sources, zh_sprites = catalog(zh)
    # "matched" in v2 refers to an older ZIP. Recheck the supplied package instead.
    assert sources == {ch: s['original'] for ch, s in data['sources'].items()}
    assert sources.keys() == zh_sources.keys()
    assert len(data['rows']) == len(sprites) == len({r['id'] for r in data['rows']})
    chapters = {ch: {'sha256': sha, 'zhSha256': zh_sources[ch], 'byVariant': {}}
                for ch, sha in sorted(sources.items())}
    for row in sorted(data['rows'], key=lambda r: r['id']):
        vid = row['id']
        assert re.fullmatch('[0-9a-f]{64}', vid)
        v = sprites[vid]
        assert v['name'] == row['name'] and len(v['frames']) == row['frames']
        assert sorted(v['chapters']) == sorted(c['ch'] for c in row['chapters'])
        assert v['resource_indices'] == {str(c['ch']): c['id'] for c in row['chapters']}
        shared = zh_sprites.get(vid)
        if shared:
            assert shared['name'] == v['name'] and len(shared['frames']) == len(v['frames'])
        merged = set()
        for c in row['chapters']:
            rates = c['rates']
            if not rates:
                continue
            assert rates == sorted({h['fps'] for h in c['hits']})
            assert all(0.1 <= f <= 30 and round(f, 6) == f for f in rates)
            entry = {'fps': rates}
            for flag in ('segment', 'irregular'):
                if c[flag]:
                    entry[flag] = True
            if not shared or c['ch'] not in shared['chapters']:
                entry['originalOnly'] = True
            chapters[str(c['ch'])]['byVariant'][vid] = entry
            merged.update(rates)
        assert sorted(merged) == row['original_rates']
    return {'schema': 1, 'game': 'DR', 'snapshot': data['version'],
            'indexSha256': hashlib.sha256(index).hexdigest(), 'chapters': chapters}


if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Run with assertions enabled for catalog validation')
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('index', 'original', 'zh', 'out'):
        parser.add_argument('--' + name, type=Path, required=True)
    args = parser.parse_args()
    table = prepare(args.index.read_bytes(), args.original, args.zh)
    with args.out.open('x', encoding='utf-8', newline='\n') as output:
        json.dump(table, output, separators=(',', ':'), allow_nan=False)
        output.write('\n')
