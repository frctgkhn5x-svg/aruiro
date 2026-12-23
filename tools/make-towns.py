"""市区町村の境界を、アプリ用の軽いファイルに変換する。
元データ: 国土数値情報(行政区域データ・国土交通省)を簡素化した smartnews-smri/japan-topography の geojson/s0010
使い方: python3 tools/make-towns.py <geojson/s0010 フォルダ>"""
import glob, json, os, sys
os.makedirs('public/towns', exist_ok=True)
out = []
for f in sorted(glob.glob(sys.argv[1] + '/N03-21_??_210101.json')):
    j, m, pref = json.load(open(f)), {}, os.path.basename(f).split('_')[1]
    for x in j['features']:
        p, g = x['properties'], x['geometry']
        if not p.get('N03_007') or not g: continue
        city = p.get('N03_003') or ''
        name = city + p['N03_004'] if city.endswith('市') else p['N03_004']
        m.setdefault(p['N03_007'], [name, []])[1].extend([g['coordinates']] if g['type'] == 'Polygon' else g['coordinates'])
    towns, xs, ys = [], [], []
    for code, (name, polys) in m.items():
        rings = []
        for r in (r for poly in polys for r in poly):
            a = [round(v * 1e4) for pt in r for v in pt]
            xs += a[::2]; ys += a[1::2]
            rings.append(a[:2] + [a[i] - a[i - 2] for i in range(2, len(a))])
        towns.append([code, name, rings])
    out.append({'id': pref, 'box': [min(xs), min(ys), max(xs), max(ys)], 'p': j['features'][0]['properties']['N03_001'], 't': towns})
json.dump(out, open('public/towns/japan.json', 'w'), ensure_ascii=False, separators=(',', ':'))
