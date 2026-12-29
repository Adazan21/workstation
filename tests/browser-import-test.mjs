// The browser importer (app/studio/browser/import.mjs) and its small SQLite reader (sqlite.mjs), against a fake Brave and Chrome made in a temp
// folder: never a real browser profile. The reader is checked against tests/browser-mock/history.sqlite (made once by make-history.py, so no
// Python is needed here). The hard rule is proved two ways at once: a child process holds every forbidden file (Login Data, Cookies, Local
// State and the rest) locked for the whole import, and every fs call the importer makes is written down and checked.
// node tests/browser-import-test.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { syncBuiltinESMExports } from 'node:module'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), url = f => 'file:///' + f.replace(/\\/g, '/')
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + x)) }

/* watch every fs function before the importer loads: while watching is on, each path given to one is written down (the first argument,
   and the second for the ones that take two paths, like copyFile; a number is an open file, already written down when it was opened) */
const seen = []; let watching = false
const jot = (k, a) => { if (watching) for (const x of /copyFile|cp|rename|link/.test(k) ? a.slice(0, 2) : a.slice(0, 1)) if (typeof x === 'string' || Buffer.isBuffer(x) || x instanceof URL) seen.push([k, (x instanceof URL ? fileURLToPath(x) : String(x)).replace(/^\\\\\?\\/, '')]) } /* \\?\C:\... is C:\... */
const tap = (o, pre) => { for (const k of Object.keys(o)) { const f = o[k]; if (typeof f !== 'function' || !/^[a-z]/.test(k)) continue
  o[k] = Object.assign(function (...a) { jot(pre + k, a); return f.apply(this, a) }, f.native ? { native: (...a) => (jot(pre + k + '.native', a), f.native(...a)) } : {}) } }
tap(fs, 'fs.'); tap(fs.promises, 'fsp.'); syncBuiltinESMExports()
const { sqlite } = await import(url(path.join(APP, 'studio', 'browser', 'sqlite.mjs'))), B = await import(url(path.join(APP, 'studio', 'browser', 'import.mjs')))

/* the reader against the fixture; the numbers are the ones make-history.py printed */
const FIX = fs.readFileSync(path.join(HERE, 'browser-mock', 'history.sqlite')), db = sqlite(FIX)
const COUNT = { meta: 4, urls: 336, sqlite_sequence: 2, visits: 654 }, WEB = 300, CAFE = [101, 13440196760000000], MOST = ['https://www.youtube.com/page/0', 401]
check('sqlite: 1 KB pages', db.pageSize === 1024)
check('sqlite: the tables, without the indexes', db.tables().map(t => t.name).join() === 'meta,urls,sqlite_sequence,visits' && db.tables().every(t => t.root > 1 && /^CREATE TABLE/.test(t.sql)), JSON.stringify(db.tables().map(t => t.name)))
check('sqlite: the urls columns, in order', db.columns('urls').join() === 'id,url,title,visit_count,typed_count,last_visit_time,hidden', db.columns('urls').join())
check('sqlite: the visits columns, all 18', db.columns('visits').length === 18 && db.columns('visits')[0] === 'id' && db.columns('visits').at(-1) === 'app_id', db.columns('visits').join())
check('sqlite: meta, with its constraints left out', db.columns('meta').join() === 'key,value' && [...db.rows('meta')].some(r => r[0] === 'version' && r[1] === '70'))
for (const [t, n] of Object.entries(COUNT)) { const got = [...db.rows(t)].length; check(`sqlite: ${t} has all ${n} rows`, got === n, got) }
check('sqlite: the urls and visits tables really have interior pages', ['urls', 'visits'].every(n => FIX[(db.tables().find(t => t.name === n).root - 1) * 1024] === 5))
check('sqlite: the free pages are still there (no VACUUM)', FIX.readUInt32BE(36) > 0, FIX.readUInt32BE(36))
const U = [...db.rows('urls')], ids = U.map(r => r[0]), cafe = U.find(r => r[1] === 'https://cafe.example/menu'), long = U.find(r => /^https:\/\/long\.example\//.test(r[1]))
check('sqlite: the rowid fills the id column', ids.every((x, i) => Number.isInteger(x) && x > 0 && (!i || x > ids[i - 1])) && cafe?.[0] === CAFE[0] && !ids.includes(97) && !ids.includes(330), ids.slice(0, 5).join())
check('sqlite: a unicode title', cafe?.[2] === 'Café — menu', cafe?.[2])
check('sqlite: emoji survive too', U.find(r => r[1] === 'https://emoji.example/')?.[2] === 'Ünïcödé ☕ 😀 test')
check('sqlite: the 5000-character URL comes back whole, across overflow pages', long?.[1].length === 5000 && /^https:\/\/long\.example\/search\?q=x+$/.test(long[1]), long?.[1].length)
check("sqlite: Chrome's big timestamps come back exact", cafe?.[5] === CAFE[1], cafe?.[5])
check('sqlite: sqlite_sequence', JSON.stringify([...db.rows('sqlite_sequence')]) === '[["urls",400],["visits",771]]')
check('sqlite: an unknown table throws', (() => { try { [...db.rows('nope')]; return false } catch (e) { return /no table called nope/.test(e.message) } })())
const throws = (f, re = /damaged or cut short/) => { const t = Date.now(); try { f() } catch (e) { return e instanceof Error && re.test(e.message) && Date.now() - t < 3000 } return false }
const every = b => { const d = sqlite(b); for (const t of d.tables()) for (const r of d.rows(t.name)); }
check('sqlite: a cut-short copy throws instead of hanging', throws(() => every(FIX.subarray(0, FIX.length * 0.6 | 0))))
const cut = Buffer.from(FIX.subarray(0, FIX.length * 0.6 | 0)); cut.writeUInt32BE(0, 28)
check('sqlite: ...even when its header has no page count, page by page', throws(() => every(cut)))
const ring = Buffer.from(FIX), root = db.tables().find(t => t.name === 'urls').root; ring.writeUInt32BE(root, (root - 1) * 1024 + 8)
check('sqlite: a page that points back at itself throws instead of looping', throws(() => every(ring)))
const chain = Buffer.from(FIX); let links = 0
for (let o = 1024; o < chain.length; o += 1024) if (chain.readUInt32BE(o) && chain.toString('latin1', o + 4, o + 1024) === 'x'.repeat(1020)) { chain.writeUInt32BE(o / 1024 + 1, o); links++ }
check('sqlite: an overflow chain that goes round in a loop throws', links > 0 && throws(() => every(chain), /goes round in a loop/), links)
check('sqlite: not an SQLite file', throws(() => sqlite(Buffer.from('hello, this is not a database')), /not an SQLite file/) && throws(() => sqlite(FIX.subarray(0, 50)), /not an SQLite file/))
const wal = Buffer.from(FIX); wal[18] = wal[19] = 2
check('sqlite: a file in WAL mode is still read, from the main file', [...sqlite(wal).rows('urls')].length === COUNT.urls)

/* a fake User Data for Brave and Chrome, with every forbidden file there, filled with dummy bytes */
const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ws-browser-import-'))), LA = path.join(TMP, 'Local'), SCRATCH = path.join(TMP, 'scratch')
const BRAVE = path.join(LA, 'BraveSoftware', 'Brave-Browser', 'User Data'), CHROME = path.join(LA, 'Google', 'Chrome', 'User Data')
const P = path.join(BRAVE, 'Default'), Q = path.join(CHROME, 'Profile 1'), EMPTY = path.join(CHROME, 'Profile 2')
const put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof d === 'string' || Buffer.isBuffer(d) ? d : JSON.stringify(d, null, 3)) }
const T = ms => String((ms + 11644473600000) * 1000), UBO = 'cjpalhdlnbpafiamejdnhcphjbkeiagm', DARK = 'bkdgflcldnnnapblkhphbgpggdiikppg'
const SECRET = ['Login Data', 'Login Data For Account', 'Cookies', 'Network/Cookies', 'Web Data', 'Account Web Data', 'Secure Preferences', 'Extension Cookies']
const LOCKED = [...SECRET.map(f => path.join(P, f)), path.join(BRAVE, 'Local State'), path.join(CHROME, 'Local State'), path.join(Q, 'Login Data'), path.join(Q, 'Cookies')]
const secret = p => [...SECRET, 'Local State'].some(n => path.basename(n).toLowerCase() === path.basename(p).toLowerCase().replace(/-(journal|wal|shm)$/, ''))
let r, r10, rq, re, gone, rl, found
try {
  fs.mkdirSync(SCRATCH)
  for (const f of LOCKED) put(f, Buffer.from(`WS-DUMMY-SECRET ${path.relative(TMP, f)} `.repeat(40)))
  put(path.join(P, 'Bookmarks'), { checksum: '0', version: 1, roots: {
    bookmark_bar: { type: 'folder', name: 'Bookmarks', children: [
      { type: 'url', name: 'BBC News', url: 'https://www.bbc.co.uk/news', date_added: T(Date.UTC(2025, 0, 2, 9, 30)) },
      { type: 'folder', name: 'Recipes', children: [{ type: 'url', name: 'Leek soup', url: 'https://soup.example/leek' }, { type: 'folder', name: 'Baking', children: [{ type: 'url', name: 'Bread', url: 'https://bread.example/' }] }] },
      { type: 'url', name: 'Dark mode bookmarklet', url: 'javascript:void(document.body.style.filter="invert(1)")' },
      { type: 'url', name: 'Settings', url: 'chrome://settings/' }] },
    other: { type: 'folder', name: 'Other', children: [{ type: 'url', name: 'BBC again', url: 'https://www.bbc.co.uk/news' }, { type: 'url', name: 'Maps', url: 'http://maps.example/' }] },
    synced: { type: 'folder', name: 'Mobile', children: [{ type: 'url', name: 'Find my phone', url: 'https://phone.example/' }] } } })
  put(path.join(P, 'History'), FIX)
  put(path.join(P, 'Preferences'), { profile: { name: 'Addison' }, homepage: 'https://start.example/', homepage_is_newtabpage: false, session: { restore_on_startup: 4, startup_urls: ['https://mail.example/', 'chrome://newtab/', 'https://cal.example/'] },
    default_search_provider_data: { template_url_data: { short_name: 'Brave Search', keyword: ':br', url: 'https://search.brave.com/search?q={searchTerms}' } } })
  put(path.join(P, 'Extensions', UBO, '1.58.0_0', 'manifest.json'), { name: 'uBlock (old)', version: '1.58.0', manifest_version: 2 })
  put(path.join(P, 'Extensions', UBO, '1.60.0_0', 'manifest.json'), { name: '__MSG_appName__', version: '1.60.0', default_locale: 'en', manifest_version: 2 })
  put(path.join(P, 'Extensions', UBO, '1.60.0_0', '_locales', 'en', 'messages.json'), '\uFEFF' + JSON.stringify({ appname: { message: 'uBlock Origin', description: 'name' } }))
  put(path.join(P, 'Extensions', UBO, '1.60.0_0', '_locales', 'fr', 'messages.json'), JSON.stringify({ appName: { message: 'uBlock Origine' } }))
  put(path.join(P, 'Extensions', DARK, '3_0', 'manifest.json'), '{ // a theme\n "name": "Just Black", "version": "3", "theme": { "colors": { "frame": [0, 0, 0] } }, }')
  put(path.join(P, 'Extensions', 'Temp', 'x', 'manifest.json'), { name: 'Not an extension' })
  put(path.join(P, 'Extensions', 'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz', '1_0', 'manifest.json'), { name: 'Bad id' })
  put(path.join(Q, 'Bookmarks'), { roots: { bookmark_bar: { type: 'folder', children: [{ type: 'url', name: 'Work mail', url: 'https://work.example/' }] } } })
  fs.mkdirSync(EMPTY); put(path.join(CHROME, 'System Profile', 'Preferences'), { profile: { name: 'System' } }); put(path.join(CHROME, 'Guest Profile', 'Bookmarks'), { roots: {} })
  check('the fake profile is set up: ids are 32 letters a to p', [UBO, DARK].every(i => /^[a-p]{32}$/.test(i)))
  check('FORBIDDEN names every file the hard rule lists', [...SECRET.map(s => path.basename(s)), 'Local State'].every(n => B.FORBIDDEN.some(f => f.toLowerCase() === n.toLowerCase())))
  const before = new Map(LOCKED.map(f => [f, [fs.readFileSync(f), fs.statSync(f).mtimeMs]]))

  /* a child process holds files with no sharing at all (FileShare None) until its stdin closes; stopped by its PID if it does not quit */
  const PS = "$h = @(foreach ($f in $env:WS_LOCK -split '\\|') { [System.IO.File]::Open($f, 'Open', 'ReadWrite', 'None') }); [Console]::Out.WriteLine('held ' + $h.Count); [Console]::Out.Flush(); [void][Console]::In.ReadToEnd(); foreach ($x in $h) { $x.Close() }"
  const lock = files => new Promise((ok, no) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS], { env: { ...process.env, WS_LOCK: files.join('|') }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    let out = ''; const t = setTimeout(() => { try { process.kill(p.pid) } catch {} no(Error('the lock helper did not start: ' + out)) }, 30000)
    p.stdout.on('data', d => { out += d; const m = /held (\d+)/.exec(out); if (m) { clearTimeout(t); p.n = +m[1]; ok(p) } }); p.stderr.on('data', d => { out += d })
    p.on('exit', c => { clearTimeout(t); no(Error(`the lock helper quit (${c}): ${out}`)) })
  })
  const unlock = p => new Promise(ok => { if (p.exitCode !== null) return ok(); const t = setTimeout(() => { try { process.kill(p.pid) } catch {} }, 5000); p.once('exit', () => { clearTimeout(t); ok() }); p.stdin.end() })
  const busy = f => { try { fs.readFileSync(f); return false } catch (e) { return e.code === 'EBUSY' || e.code === 'EPERM' } }

  const held = await lock(LOCKED)
  check('the lock helper holds every forbidden file', held.n === LOCKED.length, held.n)
  check('the locks are real: the test itself cannot read Login Data or Local State now', busy(path.join(P, 'Login Data')) && busy(path.join(BRAVE, 'Local State')))
  watching = true
  try {
    found = B.findProfiles({ env: { LOCALAPPDATA: LA } })
    r = await B.importProfile(P, { tmp: SCRATCH }); r10 = await B.importProfile(P, { tmp: SCRATCH, maxHistory: 10 })
    rq = await B.importProfile(Q, { tmp: SCRATCH }); re = await B.importProfile(EMPTY, { tmp: SCRATCH }); gone = await B.importProfile(path.join(CHROME, 'Profile 9'), { tmp: SCRATCH })
  } finally { watching = false; await unlock(held) }
  const held2 = await lock([...LOCKED, path.join(P, 'History')])
  check('second lock: History is held too', held2.n === LOCKED.length + 1 && busy(path.join(P, 'History')))
  watching = true; try { rl = await B.importProfile(P, { tmp: SCRATCH }) } finally { watching = false; await unlock(held2) }

  /* what came over */
  check('import: ok, from the folder it was given, no notes', r.ok === true && r.from === P && r.notes.length === 0, JSON.stringify(r.notes))
  const bm = r.bookmarks
  check('bookmarks: five; the bookmarklet and the chrome:// one left out; the duplicate merged', bm.length === 5 && !bm.some(b => !/^https?:/.test(b.url)) && bm.filter(b => b.url === 'https://www.bbc.co.uk/news').length === 1, JSON.stringify(bm))
  check('bookmarks: folder paths', JSON.stringify(bm.map(b => b.folder)) === JSON.stringify(['Bookmarks bar', 'Bookmarks bar / Recipes', 'Bookmarks bar / Recipes / Baking', 'Other bookmarks', 'Mobile bookmarks']), JSON.stringify(bm.map(b => b.folder)))
  check('bookmarks: the first copy wins, with its date', bm[0].title === 'BBC News' && bm[0].at === Date.UTC(2025, 0, 2, 9, 30) && bm[1].at === null, JSON.stringify(bm[0]))
  check('bookmarks: http is kept as well as https', bm.some(b => b.url === 'http://maps.example/' && b.title === 'Maps'))
  const h = r.history, hc = h.find(x => x.url === 'https://cafe.example/menu')
  check(`history: all ${WEB} web pages from the file, and nothing else`, h.length === WEB && h.every(x => /^https?:\/\//.test(x.url)), h.length)
  check('history: no hidden rows, no unvisited ones', !h.some(x => /\/hidden\//.test(x.url)) && h.every(x => x.visits > 0))
  check('history: most visited first, then the newest', h[0].url === MOST[0] && h[0].visits === MOST[1] && h.every((x, i) => !i || h[i - 1].visits > x.visits || (h[i - 1].visits === x.visits && h[i - 1].at >= x.at)))
  check('history: dates in ms since 1970, a unicode title', hc?.at === Math.round(CAFE[1] / 1000 - 11644473600000) && hc.at === Date.UTC(2026, 10, 26, 19, 59, 20) && hc.title === 'Café — menu', JSON.stringify(hc))
  check('history: the long URL and the typed counts', h.some(x => x.url.length === 5000) && h.some(x => x.typed > 0) && h.every(x => Number.isInteger(x.typed)))
  check('history: maxHistory keeps the most visited', r10.history.length === 10 && JSON.stringify(r10.history) === JSON.stringify(h.slice(0, 10)) && JSON.stringify(r10.top) === JSON.stringify(r.top))
  const site = u => new URL(u).hostname.replace(/^www\./, ''), tp = r.top
  check('top: twelve, one per site, www. dropped', tp.length === 12 && new Set(tp.map(x => site(x.url))).size === 12 && tp.filter(x => site(x.url) === 'youtube.com').length === 1, JSON.stringify(tp.map(x => x.url)))
  check('top: the most visited first, with titles', tp[0].url === MOST[0] && tp.every((x, i) => typeof x.title === 'string' && (!i || tp[i - 1].visits >= x.visits)) && Object.keys(tp[0]).join() === 'url,title,visits')
  check('search: Brave Search', JSON.stringify(r.search) === JSON.stringify({ name: 'Brave Search', keyword: ':br', url: 'https://search.brave.com/search?q={searchTerms}' }), JSON.stringify(r.search))
  check('home: the home page, not the new tab page, and the web startup pages', JSON.stringify(r.home) === JSON.stringify({ url: 'https://start.example/', newTab: false, startup: ['https://mail.example/', 'https://cal.example/'] }), JSON.stringify(r.home))
  const [jb, ub] = r.extensions
  check('extensions: two, sorted by name, the __MSG_ name looked up (any case, past a BOM)', r.extensions.map(e => e.name).join() === 'Just Black,uBlock Origin', JSON.stringify(r.extensions))
  check('extensions: the newest version, ids kept', ub?.version === '1.60.0' && ub.id === UBO && jb?.id === DARK)
  check('extensions: the theme is marked, the other is not', jb?.theme === true && !('theme' in ub))
  check('extensions: Chrome Web Store links', r.extensions.every(e => e.store === 'https://chromewebstore.google.com/detail/' + e.id))
  check('history: the temp copies are gone', fs.readdirSync(SCRATCH).length === 0, fs.readdirSync(SCRATCH).join())
  check('locked History: the bookmarks still come over', rl.ok === true && rl.bookmarks.length === 5 && rl.extensions.length === 2 && rl.search?.name === 'Brave Search')
  check('locked History: no history, and a friendly note', rl.history.length === 0 && rl.top.length === 0 && rl.notes.join('|') === 'History could not be read: close Brave and try again.', JSON.stringify(rl.notes))
  check('Chrome profile: its bookmarks, nothing else, no notes', rq.ok && rq.bookmarks.length === 1 && rq.bookmarks[0].folder === 'Bookmarks bar' && !rq.history.length && !rq.top.length && rq.search === null && rq.home === null && !rq.extensions.length && !rq.notes.length, JSON.stringify(rq))
  check('an empty profile: a note', re.ok === true && re.notes.join() === 'Nothing to bring over was found in that profile.', JSON.stringify(re.notes))
  check('a missing folder: ok false and a note, no throw', gone.ok === false && gone.notes.length === 1, JSON.stringify(gone))
  check('findProfiles: Brave Default (Addison), then Chrome Profile 1', JSON.stringify(found) === JSON.stringify([{ browser: 'Brave', profile: 'Default', name: 'Addison', dir: P }, { browser: 'Chrome', profile: 'Profile 1', name: 'Profile 1', dir: Q }]), JSON.stringify(found))
  check('findProfiles: no LOCALAPPDATA, no profiles', B.findProfiles({ env: {} }).length === 0)

  /* what the importer touched */
  check('the watch saw the importer at work', seen.some(([k, p]) => /copyFile/.test(k) && p === path.join(P, 'History')) && seen.some(([, p]) => p === path.join(P, 'Bookmarks')) && seen.some(([, p]) => p === BRAVE) && seen.some(([, p]) => p === path.join(P, 'Extensions')), seen.length)
  check('Local State was never opened, read or checked', !seen.some(([, p]) => /local state/i.test(p)))
  check('no forbidden file was opened, read, copied, checked or listed', !seen.some(([, p]) => secret(p)), JSON.stringify(seen.filter(([, p]) => secret(p))))
  const fine = p => p.startsWith(SCRATCH + path.sep) || [BRAVE, CHROME].includes(p) || /[\\/](Default|Profile \d+)([\\/](Bookmarks|Preferences|History|Extensions([\\/][^\\/]+)*))?$/.test(p)
  check('every path it touched is one it may: a User Data folder, a profile, Bookmarks, Preferences, History, Extensions, or its own temp copy', seen.every(([, p]) => fine(p)), JSON.stringify(seen.filter(([, p]) => !fine(p)).slice(0, 5)))
  check('History is read only from its temp copy', seen.filter(([k, p]) => p === path.join(P, 'History')).every(([k]) => /copyFile|stat/.test(k)), JSON.stringify(seen.filter(([, p]) => p === path.join(P, 'History'))))
  check('the forbidden files are just as they were: same bytes, same dates', [...before].every(([f, [b, m]]) => fs.readFileSync(f).equals(b) && fs.statSync(f).mtimeMs === m))

  /* the door itself refuses, however a forbidden file is asked for, and a refusal touches nothing */
  const no = (...a) => { try { const x = B.door(...a); x?.catch?.(() => {}); return false } catch (e) { return e.code === 'FORBIDDEN' } }
  const mark = seen.length; watching = true
  const asks = [...SECRET.map(f => [P, f]), [P, 'login data'], [P, 'LOGIN DATA-journal'], [P, 'Cookies-wal'], [P, 'Cookies:stream'], [P, 'Web Data.'], [P, 'Secure Preferences '], [BRAVE, 'Local State'], [path.join(P, 'Network'), 'Cookies'], [P, '../Local State'], [P, 'Extensions/../../Local State'], [path.join(P, 'Login Data'), '']]
  check('door: every forbidden file is refused, however it is spelt, to read, check, copy or list', asks.every(([b, f]) => ['read', 'stat', 'copy', 'list', 'root'].every(how => no(b, f, how))), JSON.stringify(asks.filter(([b, f]) => !['read', 'stat', 'copy', 'list', 'root'].every(how => no(b, f, how)))))
  check('door: History is never read straight, only copied', no(P, 'History') && no(P, 'History', 'list'))
  check('door: only a User Data folder and Extensions are listed', no(P, '', 'list') && no(P, 'Network', 'list') && no(P, '', 'root') && no(BRAVE, 'Default', 'root') && no(P, 'Extensions/../Network', 'list'))
  check('door: other profile files are refused too', ['Current Session', 'Sessions/Session_1', 'Top Sites', 'Favicons', `Extensions/${UBO}/1.60.0_0/background.js`, 'Bookmarks.bak'].every(f => no(P, f) && no(P, f, 'stat')) && no(P, 'Bookmarks', 'copy') && no(P, 'Bookmarks', 'delete'))
  watching = false
  check('door: and a refusal touches no file at all', seen.length === mark, JSON.stringify(seen.slice(mark, mark + 3)))
} catch (e) { check('ran', false, e.stack) }
finally { watching = false; try { fs.rmSync(TMP, { recursive: true, force: true }) } catch {} check('the temp folder is cleaned up', !fs.existsSync(TMP)) }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
