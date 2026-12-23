"""画面で使う文字だけを抜き出した丸ゴシックを作る。文言を変えたら実行し直す。
使い方: python3 tools/make-font.py <@fontsource/zen-maru-gothic の files フォルダ>"""
import glob, os, re, sys, subprocess, tempfile
from fontTools.ttLib import TTFont
from fontTools.subset import Subsetter, Options
from fontTools.merge import Merger
src = sys.argv[1]
text = ''.join(open(f, encoding='utf-8').read() for f in glob.glob('src/**/*.ts*', recursive=True))
want = {ord(c) for c in text if ord(c) >= 32} | set(range(32, 127)) | set(range(0x3040, 0x3100)) | {ord(c) for c in '年月日曜火水木金土時分秒〜、。・「」（）！？…'}
for w in (500, 900):
    parts, left = [], set(want)
    files = sorted(glob.glob(f'{src}/zen-maru-gothic-latin-{w}-normal.woff2')) + sorted(glob.glob(f'{src}/zen-maru-gothic-[0-9]*-{w}-normal.woff2'))
    for f in files:
        t = TTFont(f); hit = left & set(t.getBestCmap())
        if not hit: continue
        o = Options(); o.layout_features = []; o.hinting = False; o.drop_tables += ['GSUB', 'GPOS', 'GDEF', 'vhea', 'vmtx', 'VORG', 'BASE', 'DSIG', 'STAT']
        s = Subsetter(o); s.populate(unicodes=hit); s.subset(t); t.flavor = None
        p = tempfile.mktemp('.ttf'); t.save(p); parts.append(p); left -= hit
    m = Merger().merge(parts); m.flavor = 'woff2'; m.save(f'src/assets/maru-{w}.woff2')
    print(w, len(want - left), 'glyphs', os.path.getsize(f'src/assets/maru-{w}.woff2') // 1024, 'KB', '入らない文字:', ''.join(map(chr, sorted(left)))[:60])
