// The desktop browser's own places (src/Browser.cs tells the engine each page you visit): your history, for the address bar's suggestions and the
// start view's top sites, and your bookmarks. Kept on this PC only, in data/browsing/places.json, written a second after a change. What import.mjs
// brings over from Brave or Chrome merges in here (merge), and the last import's summary is kept so Settings can show it again.
import fs from 'node:fs'
import path from 'node:path'

const MOST = 20000, KEEP = 15000
export function places({ data, now = Date.now }) {
  const DIR = path.join(data, 'browsing'), FILE = path.join(DIR, 'places.json')
  let P = { marks: [], seen: {}, last: null }, due = null
  try { const o = JSON.parse(fs.readFileSync(FILE, 'utf8')); if (o && typeof o === 'object') P = { marks: Array.isArray(o.marks) ? o.marks.filter(m => web(m?.url)) : [], seen: o.seen && typeof o.seen === 'object' ? o.seen : {}, last: o.last ?? null } } catch {}
  function save() { clearTimeout(due); due = null; try { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify(P)); fs.renameSync(FILE + '.tmp', FILE) } catch (e) { console.error('places', e.message) } }
  const keep = () => { clearTimeout(due); due = setTimeout(save, 1000); due.unref?.() }
  const prune = () => { const k = Object.keys(P.seen); if (k.length <= MOST) return; const s = Object.fromEntries(Object.entries(P.seen).sort((a, b) => (b[1].at ?? 0) - (a[1].at ?? 0)).slice(0, KEEP)); P.seen = s }

  /* a page loaded (again: only its title changed, so it is not counted twice) */
  function visit({ url, title, again } = {}) { if (!web(url)) return; const s = P.seen[url] ??= { t: '', n: 0, at: 0 }; if (title) s.t = String(title).slice(0, 300); if (!again) { s.n++; s.at = now() } prune(); keep() }
  /* what you typed so far: up to seven places, best first, and fill: the address the bar can finish for you (a site you go to often) */
  function suggest(q) {
    q = String(q ?? '').trim().toLowerCase(); if (!q || q.length > 300) return { list: [], fill: '' }
    const words = q.split(/\s+/).filter(Boolean), out = new Map(), t0 = now()
    const score = (url, title, n, at, mark) => {
      const b = bare(url).toLowerCase(), t = String(title ?? '').toLowerCase(), h = host(url)
      let s = b.startsWith(q) ? 100 : h.startsWith(q) || h.split('.').some(p => p.startsWith(q)) && !q.includes(' ') ? 80 : words.every(w => t.includes(w) || b.includes(w)) ? (words.every(w => new RegExp('(^|[^\\p{L}\\p{N}])' + esc(w), 'u').test(t)) ? 55 : 35) : 0
      if (!s) return 0; return s + Math.min(30, Math.log2(1 + (n || 0)) * 6) + (mark ? 18 : 0) + (at && t0 - at < 7 * 864e5 ? 6 : 0) - Math.min(10, b.length / 40)
    }
    for (const m of P.marks) { const s = score(m.url, m.title, P.seen[m.url]?.n, P.seen[m.url]?.at, true); if (s) out.set(m.url, { url: m.url, title: m.title || P.seen[m.url]?.t || '', kind: 'mark', s }) }
    for (const [url, v] of Object.entries(P.seen)) { if (out.has(url)) continue; const s = score(url, v.t, v.n, v.at, false); if (s) out.set(url, { url, title: v.t, kind: 'seen', s }) }
    const list = [...out.values()].sort((a, b) => b.s - a.s).slice(0, 7)
    /* fill: only a site's own address, and only one you went to more than once or bookmarked, so it never guesses wildly */
    let fill = ''; if (!/\s/.test(q)) { const hosts = new Map(); for (const [url, v] of Object.entries(P.seen)) { const h = bare(url).split('/')[0].toLowerCase(); if (h.startsWith(q)) hosts.set(h, (hosts.get(h) ?? 0) + (v.n || 0)) } for (const m of P.marks) { const h = bare(m.url).split('/')[0].toLowerCase(); if (h.startsWith(q)) hosts.set(h, (hosts.get(h) ?? 0) + 3) }
      const best = [...hosts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]; if (best) fill = best[0] }
    return { list: list.map(({ s, ...x }) => x), fill }
  }
  /* the start view: the sites you go to most (one tile each) and your bookmarks */
  function home() {
    const top = [], seenHost = new Set(); for (const [url, v] of Object.entries(P.seen).sort((a, b) => (b[1].n ?? 0) - (a[1].n ?? 0) || (b[1].at ?? 0) - (a[1].at ?? 0))) { const h = host(url); if (!h || seenHost.has(h)) continue; seenHost.add(h); top.push({ url, title: v.t || h, host: h, n: v.n }); if (top.length >= 12) break }
    return { top, marks: P.marks.slice(0, 48).map(m => ({ url: m.url, title: m.title || host(m.url), host: host(m.url), folder: m.folder ?? '' })), count: P.marks.length, imported: !!P.last }
  }
  function mark(url, title, on = true) { if (!web(url)) return false; const i = P.marks.findIndex(m => m.url === url); if (on && i < 0) P.marks.unshift({ url, title: String(title ?? '').slice(0, 300), folder: '', at: now() }); if (!on && i >= 0) P.marks.splice(i, 1); keep(); return on }
  const marked = url => P.marks.some(m => m.url === url)
  /* what came over from Brave or Chrome: bookmarks you do not have yet, and its history laid into yours; the summary is kept for Settings */
  function merge(r, from) {
    const had = new Set(P.marks.map(m => m.url)); let added = 0
    for (const b of r.bookmarks ?? []) { if (!web(b?.url) || had.has(b.url)) continue; had.add(b.url); P.marks.push({ url: b.url, title: String(b.title ?? '').slice(0, 300), folder: String(b.folder ?? '').slice(0, 200), at: b.at || now() }); added++ }
    for (const h of r.history ?? []) { if (!web(h?.url)) continue; const s = P.seen[h.url] ??= { t: '', n: 0, at: 0 }; if (!s.t && h.title) s.t = String(h.title).slice(0, 300); s.n = Math.max(s.n || 0, h.visits || 0); s.at = Math.max(s.at || 0, h.at || 0) }
    prune()
    P.last = { at: now(), from, counts: { bookmarks: (r.bookmarks ?? []).length, added, history: (r.history ?? []).length, top: (r.top ?? []).length }, search: r.search ?? null, home: r.home ?? null, extensions: (r.extensions ?? []).slice(0, 200), notes: (r.notes ?? []).slice(0, 8) }
    save(); return { ok: true, ...P.last }
  }
  const last = () => P.last ? { ok: true, ...P.last } : null
  function forget() { P.seen = {}; save() }
  return { visit, suggest, home, mark, marked, merge, last, forget, save }
}
const web = u => typeof u === 'string' && u.length <= 2000 && /^https?:\/\/[^\s]+$/i.test(u)
const bare = u => String(u).replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
const host = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
