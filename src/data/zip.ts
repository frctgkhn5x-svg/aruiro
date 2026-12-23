/** 無圧縮ZIPの読み書き。写真や動画をメモリに全部載せずに、1つのファイルへまとめる */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
async function crc32(b: Blob): Promise<number> {
  let c = 0xffffffff;
  for (let o = 0; o < b.size; o += 4 << 20) {
    const a = new Uint8Array(await b.slice(o, o + (4 << 20)).arrayBuffer());
    for (let i = 0; i < a.length; i++) c = TABLE[(c ^ a[i]) & 255] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
export async function makeZip(files: { name: string; data: Blob }[]): Promise<Blob> {
  const parts: BlobPart[] = [], central: BlobPart[] = [], enc = new TextEncoder();
  let off = 0, cs = 0;
  for (const f of files) {
    const n = enc.encode(f.name), crc = await crc32(f.data), size = f.data.size;
    if (off + size > 0xfffffff0) throw new Error('写真と動画が4GBを超えるため、1つのファイルにまとめられません。大きな動画を減らしてください。');
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 0x21, true);
    h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true); h.setUint16(26, n.length, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    parts.push(h.buffer, n, f.data); central.push(c.buffer, n);
    off += 30 + n.length + size; cs += 46 + n.length;
  }
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
}
export async function readZip(b: Blob): Promise<Map<string, () => Promise<Blob>>> {
  const bad = () => new Error('ZIPファイルを読み取れませんでした。バックアップのファイルを選んでください。');
  const from = Math.max(0, b.size - 65_557), tail = new DataView(await b.slice(from).arrayBuffer());
  let i = tail.byteLength - 22;
  while (i >= 0 && tail.getUint32(i, true) !== 0x06054b50) i--;
  if (i < 0) throw bad();
  const cs = tail.getUint32(i + 12, true), co = tail.getUint32(i + 16, true), d = new DataView(await b.slice(co, co + cs).arrayBuffer());
  const out = new Map<string, () => Promise<Blob>>(), dec = new TextDecoder();
  for (let p = 0; p + 46 <= d.byteLength;) {
    if (d.getUint32(p, true) !== 0x02014b50) throw bad();
    const method = d.getUint16(p + 10, true), size = d.getUint32(p + 20, true), nl = d.getUint16(p + 28, true), xl = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true), lo = d.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(d.buffer, p + 46, nl));
    out.set(name, async () => {
      const h = new DataView(await b.slice(lo, lo + 30).arrayBuffer()), s = lo + 30 + h.getUint16(26, true) + h.getUint16(28, true), raw = b.slice(s, s + size);
      if (method === 0) return raw;
      // 別のアプリで圧縮し直されたファイルも読めるようにする
      if (method === 8 && typeof DecompressionStream !== 'undefined') return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
      throw bad();
    });
    p += 46 + nl + xl + cl;
  }
  return out;
}
