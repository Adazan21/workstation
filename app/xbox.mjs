// Xbox and Microsoft Store games, found with no Explorer and nothing asked online: Gaming Services' own list of installed games (the
// registry), Windows' list of your packages, and the Xbox app's own cache on this PC for their pictures, your minutes played and the
// PC Game Pass catalogue. Read only: nothing is written, bought, installed or removed.
import fs from 'node:fs'
import path from 'node:path'

/// The rows of one table in an SQLite file (its path, or its bytes), read straight from its pages (no SQLite library needed; the file is only read).
/// each(cols, all) sees every row: cols are its leading columns as far as the row's own page holds them (short ones, like a scope and
/// a key; a column that runs on past the page is undefined), all() reads the whole row, following its overflow pages. Keep all for later.
export function sqliteRows(file, table, each) {
  const b = Buffer.isBuffer(file) ? file : fs.readFileSync(file); /* a file, or its bytes already read */ if (b.length < 100 || b.toString('latin1', 0, 15) !== 'SQLite format 3') throw Error('not an SQLite file')
  let P = b.readUInt16BE(16); if (P === 1) P = 65536; const U = P - b[20], enc = b.readUInt32BE(56), pages = Math.floor(b.length / P)
  const text = (r, s, e) => enc === 2 ? r.toString('utf16le', s, e) : enc === 3 ? Buffer.from(r.subarray(s, e)).swap16().toString('utf16le') : r.toString('utf8', s, e)
  const vint = at => { let r = 0; for (let i = 0; i < 8; i++) { const c = b[at++]; r = r * 128 + (c & 127); if (!(c & 128)) return [r, at] } return [r * 256 + b[at++], at] }
  /* one cell of a table leaf: where its payload starts, how long it is, how much lies on this page and the first overflow page */
  const cell = at => { let n, rowid; [n, at] = vint(at); [rowid, at] = vint(at); const X = U - 35; let local = n; if (n > X) { const M = Math.floor((U - 12) * 32 / 255) - 23, K = M + (n - M) % (U - 4); local = K <= X ? K : M } return { at, n, local, next: local < n ? b.readUInt32BE(at + local) : 0, rowid } }
  const whole = c => { if (c.local >= c.n) return b.subarray(c.at, c.at + c.n); const out = Buffer.alloc(c.n); b.copy(out, 0, c.at, c.at + c.local); let got = c.local, pg = c.next, hops = 0; while (got < c.n && pg > 0 && pg <= pages && hops++ < pages) { const s = (pg - 1) * P; got += b.copy(out, got, s + 4, s + 4 + Math.min(U - 4, c.n - got)); pg = b.readUInt32BE(s) } return out }
  /* a row's record: its header (the size, then each column's type), then the columns. r may be only the row's first part (cols past it: undefined) */
  const rd = (x, p) => { let v = 0; for (let k = 0; k < 9; k++) { const c = x[p++]; if (c === undefined) return [NaN, p]; if (k === 8) return [v * 256 + c, p]; v = v * 128 + (c & 127); if (!(c & 128)) return [v, p] } return [v, p] }
  const record = r => { const cols = []; let [hs, at] = rd(r, 0), body = hs; while (at < hs) { let t; [t, at] = rd(r, at); if (!(t >= 0)) break; const len = t >= 12 ? (t - 12) >> 1 : [0, 1, 2, 3, 4, 6, 8, 8, 0, 0, 0, 0][t] ?? 0, s = body; body += len
    cols.push(s + len > r.length ? undefined : t === 0 ? null : t === 8 ? 0 : t === 9 ? 1 : t >= 13 && t % 2 ? text(r, s, s + len) : t >= 12 ? Buffer.from(r.subarray(s, s + len)) : t === 7 ? r.readDoubleBE(s) : t === 6 ? Number(r.readBigInt64BE(s)) : len ? r.readIntBE(s, len) : 0) }
    return cols }
  /* every row of the table whose b-tree starts at root: interior pages lead down, leaf pages hold the rows */
  const walk = (root, f) => { const todo = [root], seen = new Set(); while (todo.length) { const pg = todo.pop(); if (!(pg > 0 && pg <= pages) || seen.has(pg)) continue; seen.add(pg); const h = (pg - 1) * P + (pg === 1 ? 100 : 0), kind = b[h], n = b.readUInt16BE(h + 3)
    if (kind === 5) { todo.push(b.readUInt32BE(h + 8)); for (let i = n - 1; i >= 0; i--) todo.push(b.readUInt32BE((pg - 1) * P + b.readUInt16BE(h + 12 + 2 * i))) }
    else if (kind === 13) for (let i = 0; i < n; i++) { try { const c = cell((pg - 1) * P + b.readUInt16BE(h + 8 + 2 * i)); f(c) } catch { /* a row being written just now */ } } } }
  let root = 0; walk(1, c => { const r = record(whole(c)); if (r[0] === 'table' && r[2] === table) root = r[3] }); if (!root) throw Error('no table ' + table)
  walk(root, c => each(record(b.subarray(c.at, c.at + c.local)), () => record(whole(c))))
}

const json = s => { try { return JSON.parse(s) } catch { return null } }, arr = x => x == null ? [] : Array.isArray(x) ? x : [x]
/* PC Game Pass and Ultimate (which has PC Game Pass in it): Game Pass titles show only while one of these is active */
const PC_PASS = new Set(['CFQ7TTC0KGQ8', 'CFQ7TTC0KHS0'])
const SIZE = { cover: 'w=600&h=900', hero: 'w=1920&h=1080' }, web = u => /^https:\/\/store-images\.s-microsoft\.com\/image\/[\w.-]+$/.test(u ?? '')
/// A Store product's pictures from the Xbox app's cache: the tall poster on the card, the wide art without words behind it, each asked for at the size it shows at.
export function storeArt(artwork) {
  const k = arr(artwork).filter(a => web(a?.uri)), one = (...p) => p.map(x => k.find(a => a.purpose === x)).find(Boolean)?.uri, a = {}, cover = one('POSTER', 'BOXART'), hero = one('SUPERHEROART', 'TITLEDHEROART', 'HERO')
  if (cover) a.cover = cover + '?' + SIZE.cover; if (hero) a.hero = hero + '?' + SIZE.hero; return Object.keys(a).length ? a : null
}
/// The Xbox app's cache (LocalState\AsyncCache.db, in its own package folder): for the games asked for (their Store ids and package
/// families) their names and pictures, your minutes played in each (by Xbox title number), and, when your PC Game Pass is active, the
/// PC Game Pass games with theirs. folder: the Xbox app's data folder; bytes: its cache file, when already read. at: when the Xbox app last fetched the catalogue.
export function xboxCache(folder, { stores = [], families = [], now = Date.now(), bytes = null } = {}) {
  const file = path.join(folder, 'LocalState/AsyncCache.db'), want = new Set(arr(stores).filter(Boolean)), fams = new Set(arr(families).filter(Boolean)), sums = new Map(), pfn = new Map(), stats = new Map(); let subs = null, info = null
  const cfg = path.join(folder, 'LocalCache/AppConfig'); let me = null; try { me = fs.readdirSync(cfg).map(f => /^cache_XboxPcApp_(\d+)\.json$/.exec(f)?.[1]).filter(Boolean).sort((a, b) => fs.statSync(path.join(cfg, `cache_XboxPcApp_${b}.json`)).mtimeMs - fs.statSync(path.join(cfg, `cache_XboxPcApp_${a}.json`)).mtimeMs)[0] ?? null } catch {} /* the person signed in to the Xbox app, never the friends it also keeps */
  sqliteRows(bytes ?? file, 'AsyncCache', ([scope, , key], all) => {
    if (scope === 'product_summary') sums.set(key, all); else if (scope === 'product_altid_pfn' && fams.has(key)) pfn.set(key, all)
    else if (scope === 'game_subscriptions_info') info = all; else if (scope === 'user_subscriptions' && key === 'subscriptions') subs = all
    else if (scope === 'achievements' && me && typeof key === 'string' && key.startsWith(`userStats_${me}_`)) stats.set(key.slice(11 + me.length), all)
  })
  const val = all => all()?.[3], byPfn = {}; for (const [f, all] of pfn) { const id = json(val(all))?.data; if (typeof id === 'string') { byPfn[f] = id; want.add(id) } }
  /* PC Game Pass: active on an account signed in to the Xbox app, and the games in it today (not the add-ons, not ones that have left) */
  const mine = Object.values(json(subs ? val(subs) : '') ?? {}).flatMap(a => Object.values(a ?? {})), pass = mine.some(s => PC_PASS.has(s?.productId) && s.isActive && !(s.endDate < now)), gp = []; let at = 0
  if (pass && info) { const p = json(val(info))?.products; at = +p?.lastFetchedMS || 0; for (const [id, x] of Object.entries(p?.data ?? {})) { const s = x?.subscriptions?.GPPC; if (s?.included && !(s.exitDate < now) && !x.rootAncestors?.length) { gp.push(id); want.add(id) } } }
  const products = {}; for (const id of want) { const all = sums.get(id), d = all && json(val(all))?.data; if (!d || typeof d !== 'object') continue; const alt = k => arr(d.alternateIds).find(a => a?.idType === k)?.id
    products[id] = { name: String(d.title ?? ''), kind: d.productKind, pc: arr(d.availablePlatforms).includes('PC'), ...alt('PACKAGEFAMILYNAME') ? { family: alt('PACKAGEFAMILYNAME') } : {}, ...alt('XBOXTITLEID') ? { title: alt('XBOXTITLEID') } : {}, ...storeArt(d.artwork) ? { art: storeArt(d.artwork) } : {} } }
  const min = {}; for (const [t, all] of stats) { const m = +arr(json(val(all))).find(s => s?.name === 'MinutesPlayed')?.value; if (m > 0) min[t] = m }
  return { pass, at, products, byPfn, gp: gp.filter(id => products[id]?.kind === 'GAME' && products[id].pc), min }
}

const FILETIME = 11644473600000, when = ft => { const n = Number(ft); return n > 0 ? Math.round(n / 1e4 - FILETIME) : 0 }
/// Installed-for-you packages Windows can't start now: on a drive that isn't there, or still arriving.
const AWAY = /Offline|NotAvailable|DeploymentInProgress|PartiallyStaged/i
const NOT_GAME = /^Microsoft\.(GamingApp|XboxApp|GamingServices|XboxGamingOverlay|XboxGameOverlay|XboxIdentityProvider|XboxSpeechToTextOverlay|Xbox\.TCUI|XboxGameCallableUI|XboxDevices|WindowsStore|StorePurchaseApp|DigitalOwnership)_/i
/// The Xbox app's page for a Store product, where a game is installed (or installed again) from.
export const xboxPage = store => /^[0-9A-Z]{12}$/.test(store ?? '') ? 'msxbox://game/?productId=' + store : null
/// Xbox games from Gaming Services' list (reg: one per installed package, see games.mjs system), each started by its app id through
/// Windows' app activation (no Explorer needed: they are ordinary windowed apps). Packages with no app of their own (add-ons) are left out.
/// cache: xboxCache's answer, for names, pictures, minutes played and the Game Pass games not installed here.
export function xboxGames(reg = [], cache = null) {
  const out = [], have = new Set(), P = cache?.products ?? {}
  for (const x of arr(reg)) { if (!x?.family || NOT_GAME.test(x.family + '_') || have.has(x.family)) continue; const app = arr(x.apps).find(a => /^[\w.-]+$/.test(a ?? '')); if (!app) continue; have.add(x.family)
    const store = /^[0-9A-Z]{12}$/.test(x.store ?? '') ? x.store : cache?.byPfn?.[x.family], p = store ? P[store] : null, aumid = x.family + '!' + app, title = x.title ?? p?.title, away = AWAY.test(x.status ?? ''), page = xboxPage(store)
    const name = [x.name, p?.name].find(n => n && !/^ms-resource:/i.test(n)) ?? x.family.split('_')[0].split('.').pop(), dir = x.root ? String(x.root).replace(/^\\\\\?\\/, '').replace(/[\\/]+$/, '') : undefined
    out.push({ id: 'xbox:' + x.family, from: 'Xbox', name, family: x.family, aumid, installed: !away, ...away ? { away: true } : {}, ...dir ? { dir } : {}, icon: 'shell:AppsFolder\\' + aumid, run: 'shell:AppsFolder\\' + aumid, ...page ? { page } : {}, ...store ? { store } : {}, ...title ? { title: String(title) } : {}, ...when(x.last) ? { last: when(x.last) } : {}, ...title && cache?.min?.[title] ? { min: cache.min[title] } : {}, ...p?.art ? { art: p.art } : {}, .../Remediation|Modified|Tampered/i.test(x.status ?? '') ? { repair: true } : {} }) }
  /* PC Game Pass games that aren't installed here: a card each in the Game Pass tab, opening the Xbox app's page to install it */
  if (cache?.pass) for (const id of arr(cache.gp)) { const p = P[id]; if (!p?.name || p.family && have.has(p.family)) continue; if (p.family) have.add(p.family); out.push({ id: 'xbox:' + (p.family ?? id), from: 'Xbox', name: p.name, installed: false, pass: true, store: id, page: xboxPage(id), ...p.family ? { family: p.family } : {}, ...p.title ? { title: p.title } : {}, ...p.art ? { art: p.art } : {} }) }
  return out
}
