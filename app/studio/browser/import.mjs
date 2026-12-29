// Brings a person's own things over from Brave or Chrome into Workstation's browser: bookmarks, history, the search engine, the home page and
// the list of extensions (each as a Chrome Web Store link, to add again). findProfiles() finds the profiles, importProfile(dir) reads one.
// It only reads: nothing in the browser's folder is ever changed.
// HARD RULE: passwords, sign-ins and cookies never come over. This file never reads, opens, copies, lists the contents of or decrypts
// Login Data, Login Data For Account, Cookies (also Network/Cookies), Web Data, Account Web Data, Local State (it holds the key that unlocks
// the rest), Secure Preferences, Extension Cookies, or anything else locked with Windows' DPAPI. It is kept in code: every file goes through
// door(), which lets through only Bookmarks, History (always copied to a temp file first, and the copy deleted), Preferences, and an
// extension's manifest.json and _locales/<lang>/messages.json. It throws for any name in FORBIDDEN, and the only folders it lists are a
// browser's User Data folder (to find profiles by name, without opening Local State) and a profile's Extensions folder.
// tests/browser-import-test.mjs keeps those files locked and watches every fs call while it imports, to prove it.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { randomUUID } from 'node:crypto'
import { sqlite } from './sqlite.mjs'

export const FORBIDDEN = ['Login Data', 'Login Data For Account', 'Cookies', 'Web Data', 'Account Web Data', 'Local State', 'Secure Preferences', 'Extension Cookies']
const DENY = new Set(FORBIDDEN.map(f => f.toLowerCase()))
/* a forbidden name in any case, with its -journal, -wal and -shm files, and the spellings Windows opens as the same file (a :stream, a trailing dot or space) */
export const banned = p => DENY.has(path.basename(String(p)).toLowerCase().replace(/:.*$/, '').replace(/[. ]+$/, '').replace(/-(journal|wal|shm)$/, ''))
const SAFE = /^(Bookmarks|Preferences|Extensions\/[a-p]{32}\/[^/]+\/(manifest\.json|_locales\/[^/]+\/messages\.json))$/
const odd = s => !s || s === '.' || s === '..' || /[:*?"<>|\0]|[. ]$/.test(s)

/* The one door to a browser's folder. how: 'read' gives the bytes of Bookmarks, Preferences or an extension's manifest.json or messages.json;
   'copy' (History only) copies it into tmp, reads the copy and deletes it, as a promise; 'stat' checks one of those, or the profile folder;
   'list' gives the names in a profile's Extensions folder or below it; 'root' the names in a browser's User Data folder. Anything else throws. */
export function door(base, rel = '', how = 'read', tmp = os.tmpdir()) {
  rel = String(rel ?? '').replace(/\\/g, '/'); const parts = rel ? rel.split('/') : [], full = path.join(String(base), ...parts)
  const no = why => { throw Object.assign(Error(`Not allowed: ${why} (${rel || base}).`), { code: 'FORBIDDEN' }) }
  if ([...path.resolve(String(base)).split(/[\\/]/), ...parts].some(banned)) no('that file holds passwords, cookies or keys')
  if (parts.some(odd)) no('that is not a plain path inside the profile')
  if (how === 'root') return rel || !/^user data$/i.test(path.basename(full)) ? no("only a browser's User Data folder is listed") : fs.readdirSync(full)
  if (how === 'list') return /^Extensions(\/|$)/.test(rel) ? fs.readdirSync(full) : no('only the Extensions folder is listed')
  if (how === 'stat') return rel === '' || rel === 'History' || SAFE.test(rel) ? fs.statSync(full, { throwIfNoEntry: false }) ?? null : no('that file is not on the list')
  if (how === 'read') return SAFE.test(rel) ? fs.readFileSync(full) : no(rel === 'History' ? 'History is only read from a copy' : 'that file is not on the list')
  if (how !== 'copy') no('there is no such use')
  if (rel !== 'History') no('only History is copied')
  const to = path.join(String(tmp), `ws-history-${randomUUID()}.tmp`)
  return (async () => { try { await fs.promises.copyFile(full, to, fs.constants.COPYFILE_EXCL); return await fs.promises.readFile(to) } finally { await fs.promises.rm(to, { force: true }).catch(() => {}) } })()
}

const str = s => typeof s === 'string' ? s : ''
const web = (u, https) => { if (typeof u !== 'string' || !/^https?:\/\//i.test(u)) return false; try { return (https ? /^https:$/ : /^https?:$/).test(new URL(u).protocol) } catch { return false } }
const when = t => { t = Number(t); return t > 0 ? Math.round(t / 1000 - 11644473600000) : null } /* Chrome time: microseconds since 1601-01-01 UTC */
const site = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }
const who = d => /BraveSoftware/i.test(d) ? 'Brave' : /Google[\\/]Chrome/i.test(d) ? 'Chrome' : 'the browser'
/* a missing or unreadable file is simply skipped; a refusal from the door is never swallowed */
const soft = f => { try { return f() } catch (e) { if (e.code === 'FORBIDDEN') throw e; return null } }
/* JSON as Chrome writes it, and as extensions sometimes do: a BOM, comments, trailing commas */
const parse = b => { const s = b.toString('utf8').replace(/^\uFEFF/, ''); try { return JSON.parse(s) } catch { return JSON.parse(s.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\/|,(?=\s*[}\]])/g, (m, q) => q ?? '')) } }
const json = (dir, rel) => { const b = soft(() => door(dir, rel)); if (!b) return null; try { return parse(b) } catch { return null } }

const BROWSERS = [['Brave', 'BraveSoftware', 'Brave-Browser'], ['Chrome', 'Google', 'Chrome']]
/* Brave's and Chrome's profiles on this PC, Brave first, Default first. name: the one the person gave it, from its own Preferences */
export function findProfiles({ env = process.env } = {}) {
  const out = [], base = env?.LOCALAPPDATA; if (!base) return out
  for (const [browser, ...at] of BROWSERS) {
    const root = path.join(base, ...at, 'User Data'), n = p => p === 'Default' ? 0 : +p.slice(8)
    for (const profile of (soft(() => door(root, '', 'root')) ?? []).filter(p => /^(Default|Profile \d+)$/.test(p)).sort((a, b) => n(a) - n(b))) {
      const dir = path.join(root, profile); if (!['Bookmarks', 'Preferences'].some(f => soft(() => door(dir, f, 'stat'))?.isFile())) continue
      out.push({ browser, profile, name: str(json(dir, 'Preferences')?.profile?.name).trim() || profile, dir })
    }
  }
  return out
}

const ROOTS = [['bookmark_bar', 'Bookmarks bar'], ['other', 'Other bookmarks'], ['synced', 'Mobile bookmarks']]
function bookmarks(j) {
  const out = [], seen = new Set()
  const walk = (n, folder, d) => {
    if (!n || typeof n !== 'object' || d > 100 || out.length >= 20000) return
    if (n.type === 'url') { if (web(n.url) && !seen.has(n.url)) { seen.add(n.url); out.push({ title: str(n.name), url: n.url, folder, at: when(n.date_added) }) } return }
    for (const k of Array.isArray(n.children) ? n.children : []) walk(k, k?.type === 'folder' ? `${folder} / ${str(k.name).trim() || 'Folder'}` : folder, d + 1)
  }
  for (const [k, name] of ROOTS) walk(j?.roots?.[k], name, 0)
  return out
}

/* the urls table from a copy of History: web pages only, not hidden, visited; most visited first, then the newest. top: one per site */
function history(buf, max) {
  const db = sqlite(buf), c = db.columns('urls'), [U, T, V, Y, L, H] = ['url', 'title', 'visit_count', 'typed_count', 'last_visit_time', 'hidden'].map(n => c.indexOf(n)), all = []
  if (U < 0 || V < 0) throw Error('History has no urls table.')
  for (const r of db.rows('urls')) if (web(r[U]) && !r[H] && r[V] > 0) all.push({ url: r[U], title: str(r[T]), visits: r[V], typed: +r[Y] || 0, at: when(r[L]) })
  all.sort((a, b) => b.visits - a.visits || (b.at ?? 0) - (a.at ?? 0))
  const top = [], hosts = new Set()
  for (const x of all) { if (top.length >= 12) break; const h = site(x.url); if (!hosts.has(h)) { hosts.add(h); top.push({ url: x.url, title: x.title, visits: x.visits }) } }
  return { list: all.slice(0, Math.max(0, Math.floor(+max) || 0)), top }
}

const search = p => {
  const t = p?.default_search_provider_data?.template_url_data; if (!t || typeof t !== 'object') return null
  return { name: str(t.short_name), keyword: str(t.keyword), url: str(t.url).includes('{searchTerms}') && web(t.url.replace(/\{searchTerms\}/g, 'x'), true) ? t.url : null }
}
const home = p => {
  const h = p?.homepage, n = p?.homepage_is_newtabpage, s = p?.session?.startup_urls
  return h === undefined && n === undefined && s === undefined ? null : { url: web(h) ? h : null, newTab: n !== false, startup: Array.isArray(s) ? s.filter(u => web(u)) : [] }
}

/* newest version folder first: 1.60.0_0 before 1.58.2_0 */
const newer = (a, b) => { const x = a.split(/[._]/), y = b.split(/[._]/); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (parseInt(y[i]) || 0) - (parseInt(x[i]) || 0); if (d) return d } return b.localeCompare(a) }
/* an extension's name from its own words: _locales/<default_locale>/messages.json, then en, then any; the key matches in any case */
function say(dir, at, def, key) {
  const look = l => { if (typeof l !== 'string' || odd(l) || banned(l)) return ''; const j = json(dir, `${at}/_locales/${l}/messages.json`), k = j && typeof j === 'object' ? Object.keys(j).find(x => x.toLowerCase() === key.toLowerCase()) : undefined; return k === undefined ? '' : str(j[k]?.message).trim() }
  const first = look(def) || look('en'); if (first) return first
  for (const l of (soft(() => door(dir, `${at}/_locales`, 'list')) ?? []).sort()) { const s = look(l); if (s) return s }
  return ''
}
function extensions(dir) {
  const out = [], list = rel => soft(() => door(dir, rel, 'list')) ?? []
  for (const id of list('Extensions').filter(n => /^[a-p]{32}$/.test(n))) {
    for (const v of list(`Extensions/${id}`).filter(n => !odd(n) && !banned(n)).sort(newer)) {
      const at = `Extensions/${id}/${v}`, m = json(dir, `${at}/manifest.json`); if (!m || typeof m !== 'object') continue
      const k = /^__MSG_([\w@]+)__$/.exec(str(m.name).trim()), name = (k ? say(dir, at, m.default_locale, k[1]) : str(m.name).trim()) || id
      out.push({ id, name, version: str(m.version) || v, ...(m.theme && typeof m.theme === 'object' ? { theme: true } : {}), store: 'https://chromewebstore.google.com/detail/' + id })
      break
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id))
}

/* One profile folder (from findProfiles, or one the person picked). Never throws: a missing folder gives { ok: false, notes } */
export async function importProfile(dir, { tmp = os.tmpdir(), maxHistory = 5000 } = {}) {
  const notes = []
  try {
    if (!soft(() => door(dir, '', 'stat'))?.isDirectory()) return { ok: false, from: dir, notes: ['That profile folder was not found.'] }
    const there = rel => { try { return !!door(dir, rel, 'stat') } catch (e) { if (e.code === 'FORBIDDEN') throw e; return e.code !== 'ENOENT' } }
    const raw = soft(() => door(dir, 'Bookmarks')), prefs = json(dir, 'Preferences'), hasHistory = there('History')
    let marks = [], hist = null
    if (raw) try { marks = bookmarks(parse(raw)) } catch { notes.push('The bookmarks could not be read.') }
    if (hasHistory) try { hist = history(await door(dir, 'History', 'copy', tmp), maxHistory) } catch (e) { if (e.code === 'FORBIDDEN') throw e; notes.push(`History could not be read: close ${who(dir)} and try again.`) }
    if (!raw && !hasHistory) notes.push('Nothing to bring over was found in that profile.')
    return { ok: true, from: dir, bookmarks: marks, history: hist?.list ?? [], top: hist?.top ?? [], search: search(prefs), home: home(prefs), extensions: extensions(dir), notes }
  } catch { return { ok: false, from: dir, notes: ['That profile could not be read.'] } }
}
