export const km = (m: number, d?: number) => { const k = m / 1000; return k.toLocaleString('ja-JP', { minimumFractionDigits: d ?? (k >= 100 ? 1 : 2), maximumFractionDigits: d ?? (k >= 100 ? 1 : 2) }); };
export const int = (n: number) => Math.round(n).toLocaleString('ja-JP');
export const clock = (ms: number) => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), p = (n: number) => String(n).padStart(2, '0'); return h ? `${h}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`; };
export const dur = (ms: number) => { const m = Math.round(ms / 60000), h = Math.floor(m / 60); return h ? `${h.toLocaleString()}時間${m % 60}分` : `${m}分`; };
export const pace = (m: number, ms: number) => { if (m < 20 || ms <= 0) return '--'; const s = Math.round(ms / m); return s > 5999 ? '--' : `${Math.floor(s / 60)}分${String(s % 60).padStart(2, '0')}秒`; };
export const area = (a: number): [string, string] => a < 100_000 ? [int(a), 'm²'] : [(a / 1e6).toLocaleString('ja-JP', { maximumFractionDigits: a < 1e7 ? 2 : 1 }), 'km²'];
export const dateJa = (t: number | Date, year = false) => new Date(t).toLocaleDateString('ja-JP', { year: year ? 'numeric' : undefined, month: 'long', day: 'numeric', weekday: 'short' });
export const timeJa = (t: number) => new Date(t).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
