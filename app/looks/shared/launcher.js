// The launcher, the Run box and the power menu: Start for the whole-desktop edition (Workstation started by the shell core, so Explorer and
// its Start menu are not there). Nothing here shows in the Alongside edition: it all waits for the host's {t:'shell'} message, which only the
// whole-desktop edition sends, and only the main screen (the one with the taskbar) answers it.
//   The launcher (the Win key, or the Apps key on the 3D bar): type to search every app Start would show (their names, the Start folders
//   they sit in, Store apps), each with its own picture from the shell core. Enter starts the top one, the arrow keys move, Escape closes.
//   Pinned apps are the very same pins as "Desktop and apps" on the home screen (prefs.pins); recent ones are the last you started from here
//   (prefs.recentApps). Both are kept in the data folder with the other settings.
//   Right-click an app for "Pin to bar" too: a key for it on the 3D bar, open or not (bar3d.js, prefs.barPins).
//   The Run box (Win+R): one line; while you type it says in plain words what will happen (run.resolve), and Enter does it (run.go).
//   The power menu (Win+X, or Power in the launcher): what Windows allows here now, "Update and restart" too when updates wait. Every choice
//   asks once, with buttons to tap, before anything happens.
// Folders, File Explorer and This PC open in Workstation's Files, never Explorer: apps.launch answers {handled:'files'} or {handled:'run'}
// for the special ones, run.go answers {open:'files'} for folders.
// Requests go as {t:'shell.do', id, do, ...} with ids of our own ("launcher:N"), so the bar's requests and ours never take each other's
// answers. An app opened elsewhere on the page (Desktop and apps, the ask bar) comes back as the answer "app.open" (Workstation.cs sends it
// to the core instead of Explorer); one Tiffany opens by voice arrives as {t:'shell.launch', app} (voice.mjs).
import { el, host, on, emit, ico, away, rest } from './link.js' /* rest: where the bar stands in its place, even while it is hidden (bar3d.js) */
import { sure } from './dialog.js'
import { openApp } from './appwin.js'
import { HANDLED } from './own.js'
import { calm, feel, flip, places, Spring, loop } from './motion.js'
import { glassLayer } from './glassart.js' /* the aurora inside the launcher's clear glass */

const G = { /* line drawings on a 16 by 16 grid */
  find: ['M7 2.6a4.4 4.4 0 1 1 0 8.8 4.4 4.4 0 0 1 0-8.8z', 'M10.3 10.3L13.6 13.6'],
  files: ['M2 4.6c0-.6.4-1 1-1h3.2l1.5 1.6H13c.6 0 1 .4 1 1v5.9c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1z'],
  run: ['M3 4.2l3.6 3.8L3 11.8', 'M8.4 11.8H13'],
  power: ['M8 2.2v5.6', 'M4.7 4.4a5 5 0 1 0 6.6 0'],
}
// what each power choice is called and does, said plainly, and the one question each asks before it happens
const POWER = {
  sleep: ['Your PC rests. Your apps stay open and wake with it.', 'Put the PC to sleep?', 'Your apps stay open and come back when it wakes.', 'Sleep'],
  hibernate: ['Saves what is open to the disk, then turns off.', 'Hibernate the PC?', 'What is open is saved to the disk, and comes back when you turn the PC on.', 'Hibernate'],
  'update-shutdown': ['Installs the waiting updates, then turns off.', 'Update and shut down?', 'Windows installs the waiting updates, then turns the PC off. Open apps can still ask to save first.', 'Update and shut down'],
  shutdown: ['Turns the PC off.', 'Shut down the PC?', 'Open apps can still ask to save first.', 'Shut down'],
  'update-restart': ['Installs the waiting updates, then starts again.', 'Update and restart?', 'Windows installs the waiting updates, then starts again. Open apps can still ask to save first.', 'Update and restart'],
  restart: ['Turns the PC off and on again.', 'Restart the PC?', 'Open apps can still ask to save first.', 'Restart'],
  lock: ['Locks the screen. Your apps stay open.', 'Lock the PC?', 'Your apps stay open. You sign in again to come back.', 'Lock'],
  signout: ['Closes your apps and signs you out.', 'Sign out?', 'Your apps close. Open apps can still ask to save first.', 'Sign out'],
  switchuser: ['Someone else can sign in. Your apps stay open.', 'Switch user?', 'Your apps stay open while someone else signs in.', 'Switch user'],
}
const SAFE = new Set(['sleep', 'lock', 'switchuser']) /* the rest end what you are doing: their question starts on "Not now" */
const FOLDER = /^([a-z]:[\\/]|\\\\|%|~[\\/]|shell:|ms-settings:|https?:\/\/|www\.)/i /* typed into the launcher, these go to the Run box's way of opening things */
const words = n => n.toLowerCase().split(/[\s\-_.()[\]&+,:;/\\|]+/).filter(Boolean)

// S: the page's state. engine: to the engine (prefs). toast: a short note. files(path): opens a folder in Files ("" for home).
// pinned(): the pins changed (the home screen's Desktop and apps redraws). tiffany(text): puts words in the ask bar for Tiffany.
export function launcher({ S, engine, toast, files, pinned = () => {}, tiffany = () => {} }) {
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./launcher.css', import.meta.url).href }))
  let listSeen = '', listV = 0, shell = false, linked = false, list = [], byId = new Map(), got = false, fetching = null, open = null, back = null, sel = -1, items = [], seq = 0, rseq = 0, rwait = 0, inflight = 0, menu = null, later = 0
  const waiting = new Map(), icons = new Map(), queue = []

  // ---- talking to the shell core (through Workstation.exe)
  const ask = (what, o = {}) => new Promise(ok => { const id = 'launcher:' + ++seq; waiting.set(id, ok); host({ t: 'shell.do', id, do: what, ...o }); setTimeout(() => { if (waiting.delete(id)) ok({ ok: false, error: 'The desktop\'s shell did not answer.' }) }, 10000) })
  on('shell.re', m => { const f = waiting.get(m.id); if (f) { waiting.delete(m.id); f(m) } else if (m.id === 'app.open') landed(m, null) })
  on('shell', m => { if (S.screen || m.barwin && !S.barwin) return; /* with the bar on its own window, that page shows the launcher (barwin.js) */ shell = true; linked = !!m.on; if (linked) fetchList().then(() => parkSoon(900)); else if (twin) unpark() })
  on('shell.ev', m => { if (!shell || S.screen || m.ev !== 'apps.changed') return; if (m.data?.why === 'icons') for (const [k, v] of icons) if (v === '') icons.delete(k); clearTimeout(later); later = setTimeout(fetchList, 300) }) /* apps installed or removed, or new pictures ready */
  on('shell.ev', m => { /* a start that was still under way when it was answered (or a key's, which nobody waits for) and then failed: Launcher.cs */
    const d = m.data; if (!shell || S.screen || m.ev !== 'apps.launched' || !d || d.ok !== false || !d.late) return
    toast(`${byId.get(d.app)?.name ?? (/^ms-settings:/i.test(d.app ?? '') ? 'Settings' : d.app || 'That app')} would not open: ${d.error ?? 'no answer'}`)
  })
  on('shell.ev', m => { if (shell && !S.screen && m.ev === 'apps.handled' && m.data?.handled) landed({ ok: true, data: m.data }, null, true) }) /* a link Windows can't show without Explorer (ms-settings:, ms-windows-store:...), from the Run box, quick settings or a notification: ours opens (Activate.cs) */
  on('shell.key', m => { if (!shell || S.screen) return; if (m.action === 'settings') return void window.__winset?.open?.(); const w = { launcher: 'launcher', search: 'launcher', run: 'run', power: 'power' }[m.action]; if (!w) return; const k = window.__keysIn, t0 = stamp(), had = twin ? (window.__barwin?.parked?.('launcher')?.state ?? 'not told') : null; show(w); if (w === 'launcher' && !m.from) markKey(k, t0, had) }) /* Win, Win+S, Win+R, Win+X (Keys.cs) and the bar's Apps key; Win+I: our own Windows settings window (winset.js), as Windows' Settings can't show without Explorer */
  // each Win key timed on one clock (ms since 1970), as quick settings' are (quick.js): the key let go in the core (at), the line reaching this
  // page (page), this code (js, done), the next two frames' starts, and the host's hops ({t:'bar.trace', key:'launcher'}). Read by tests\bench
  const T = window.__lnTrace = [], stamp = () => performance.timeOrigin + performance.now()
  function markKey(k, js, had) {
    const e = { at: k?.action === 'launcher' || k?.action === 'search' ? k.at : null, page: k?.page, js, done: stamp(), how: had ? 'twin ' + had : 'drawn', open }
    T.push(e); if (T.length > 40) T.shift(); requestAnimationFrame(a => { e.raf1 = performance.timeOrigin + a; requestAnimationFrame(b => { e.raf2 = performance.timeOrigin + b }) })
  }
  on('bar.trace', m => { if (m.key !== 'launcher') return; const e = T.findLast(x => !x.host); if (e) e.host = { recv: m.recv, ui: m.ui, grown: m.grown, posted: m.posted, how: m.how } })
  on('shell.launch', m => { if (shell && !S.screen && m.app) start(byId.get(m.app) ?? { id: m.app, name: m.name || 'the app' }, true) }) /* Tiffany opens an app by voice */

  async function fetchList() {
    if (fetching) return fetching
    fetching = (async () => { const r = await ask('apps.list'); if (r.ok && Array.isArray(r.data?.apps)) { take(r.data.apps); got = r.data.ready !== false; if (!got) setTimeout(fetchList, 2000) /* the core is still reading the list (just after sign-in) */; if (open === 'launcher') paint(true); else if (!twin || !fresh()) retwin() } })()
    try { await fetching } finally { fetching = null }
  }
  function take(l) {
    list = l.filter(a => a && a.id && a.name).map(a => { const w = words(a.name), f = a.folder ? String(a.folder) : ''; return { id: a.id, name: a.name, kind: a.kind, folder: f, special: a.special ?? null, minor: !!a.minor, low: a.name.toLowerCase(), w, ini: w.map(x => x[0]).join(''), fw: words(f) } })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    byId = new Map(list.map(a => [a.id, a])); rows.clear(); const v = list.map(a => a.id + '\t' + a.name + '\t' + a.folder).join('\n'); if (v !== listSeen) { listSeen = v; listV++ } /* what the parked copy shows changed (what) */
  }

  // ---- pins and recent apps (kept with the settings)
  const pinOf = a => 'shell:AppsFolder\\' + a.id /* the same address Desktop and apps keeps for each app */
  const isPinned = a => (S.pins ?? []).includes(pinOf(a))
  const pinnedApps = () => (S.pins ?? []).map(p => p.startsWith('shell:AppsFolder\\') ? byId.get(p.slice(17)) : null).filter(Boolean)
  const recentIds = () => Array.isArray(S.prefs?.recentApps) ? S.prefs.recentApps : []
  function pin(a) {
    const p = pinOf(a); S.pins = isPinned(a) ? S.pins.filter(x => x !== p) : [...(S.pins ?? []), p]; engine({ t: 'prefs', prefs: { pins: S.pins } }); pinned()
    if (open === 'launcher') { paint(true); find.focus({ preventScroll: true }) } else retwin()
  }
  function used(a) { if (!byId.has(a.id)) return; const r = [a.id, ...recentIds().filter(x => x !== a.id)].slice(0, 12); S.prefs = { ...S.prefs, recentApps: r }; engine({ t: 'prefs', prefs: { recentApps: r } }) }

  // ---- starting an app, and where the special ones go
  async function start(a, quiet) { fly(a); close(); used(a); landed(await ask('apps.launch', { app: a.id }), a, quiet) }
  // launching: the app's picture lifts off its row and is thrown down to the bar (its pinned key if it has one, else the Apps key), arcing and
  // shrinking as it falls, so you see where it went. Less motion: nothing flies
  function fly(a) {
    const from = open === 'launcher' && [...body.querySelectorAll('.lico[data-app]')].find(i => i.dataset.app === a.id && i.offsetParent); if (!from || calm()) return
    const to = document.querySelector(`#shelf3d [data-pin="app:${CSS.escape(a.id)}"]`) ?? document.getElementById('start3dkey'), r = from.getBoundingClientRect(), k = to?.getBoundingClientRect()
    const tx = k && k.width ? k.left + k.width / 2 : innerWidth / 2, ty = k && k.height ? k.bottom - 30 : innerHeight - 40, dx = tx - (r.left + r.width / 2), dy = ty - (r.top + r.height / 2)
    const n = el('i', { class: 'lico lfly' + (from.classList.contains('noimg') ? ' noimg' : ''), 'aria-hidden': 'true', style: `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;${from.style.cssText}` }, from.textContent); document.body.append(n)
    n.animate([{ translate: '0 0', scale: '1', opacity: 1, offset: 0 }, { translate: `${(dx * .18).toFixed(1)}px ${(Math.min(-24, dy * .05 - 30)).toFixed(1)}px`, scale: '1.35', opacity: 1, offset: .28, easing: 'cubic-bezier(.5,0,.9,.5)' }, { translate: `${dx.toFixed(1)}px ${dy.toFixed(1)}px`, scale: '.55', opacity: .2, offset: 1 }], { duration: 560, easing: 'cubic-bezier(.2,.7,.3,1)' }).finished.then(() => n.remove(), () => n.remove())
  }
  function landed(r, a, quiet) {
    if (!r.ok) return toast(`${a?.name ?? 'That app'} would not open: ${r.error ?? 'no answer'}`)
    const d = r.data ?? {}
    if (d.handled === 'files') files(d.path ?? '') /* File Explorer, This PC, a folder: Workstation's Files */
    else if (d.handled === 'run') show('run')
    else if (d.handled === 'calc' || d.handled === 'clock' || d.handled === 'snip') { if (d.handled === 'snip' || !openApp(d.handled)) emit({ t: 'tool.open', tool: d.handled }) } /* Workstation's own Calculator, Clock (in windows of their own where the host has them: appwin.js) and Screen snip (tools.js) */
    else if (Object.hasOwn(HANDLED, d.handled ?? '')) { if (!openApp(HANDLED[d.handled])) toast(`${a?.name ?? 'That app'} opens in a window of its own, which this Workstation does not have yet: update it.`) } /* Sticky notes, Sound recorder, Camera, Photos, Music, Videos: our own (own.js) */
    else if (d.handled === 'store' || d.handled === 'security' || d.handled === 'backup') window.__winset?.open({ store: 'getapps', security: 'security', backup: 'backup' }[d.handled]) /* the Microsoft Store, Windows Security, Windows Backup: our own pages (winset-sys.js) */
    else if (d.handled === 'winsettings') window.__winset?.open(d.page || 'display') /* Windows' Settings and its ms-settings: links: our own Windows settings (Activate.cs) */
    else if (d.handled === 'quick' || d.handled === 'notifications') emit({ t: 'shell.key', action: d.handled }) /* Wi-Fi, Bluetooth, battery links: quick settings; ms-actioncenter: the notifications list (quick.js) */
    else if (a && !quiet) toast('Opening ' + a.name)
  }

  // ---- the pictures: asked for only as they scroll into view, a few at a time, and kept
  const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); want(e.target.dataset.app) } }, { rootMargin: '160px' })
  function want(id) { if (!id || icons.has(id)) return; icons.set(id, null); queue.push(id); pump() }
  function pump() {
    while (inflight < 6 && queue.length) {
      const id = queue.shift(); inflight++
      ask('apps.icon', { app: id }).then(r => { inflight--; if (r.ok) icons.set(id, r.data?.png || ''); else icons.delete(id) /* asked again next time it shows */; for (const i of document.querySelectorAll('.lico[data-app]')) if (i.dataset.app === id) dress(i); pump() })
    }
  }
  function dress(i) { const p = icons.get(i.dataset.app); if (p) { i.style.setProperty('--img', `url("${p}")`); i.classList.remove('noimg'); i.textContent = '' } else i.classList.add('noimg') }
  const pic = a => { const i = el('i', { class: 'lico noimg', 'data-app': a.id, 'aria-hidden': 'true' }, (a.name.match(/[\p{L}\p{N}]/u)?.[0] ?? '·').toUpperCase()); dress(i); if (!icons.has(a.id)) io.observe(i); return i }

  // ---- the launcher
  const find = el('input', { id: 'lfind', type: 'text', spellcheck: false, autocomplete: 'off', placeholder: 'Search your apps and files', 'aria-label': 'Search your apps and files', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'lbody', 'aria-autocomplete': 'list' })
  const body = el('div', { id: 'lbody', class: 'lbody', role: 'listbox', 'aria-label': 'Apps' })
  const foot = (...k) => el('div', { class: 'lfoot' }, ...k)
  const fbtn = (t, g, go, id) => el('button', { class: 'lbtn', type: 'button', id, onclick: go }, ico(...G[g]), el('span', {}, t))
  const pane = el('div', { id: 'launcher', class: 'lpane', role: 'dialog', 'aria-label': 'Apps', hidden: true },
    el('label', { class: 'lsearch' }, ico(...G.find), find), body,
    foot(fbtn('Files', 'files', () => { close(); files('') }, 'lfiles'), fbtn('Run…', 'run', () => show('run'), 'lrun'), el('span', { class: 'lgap' }), fbtn('Power', 'power', () => show('power'), 'lpower')))
  const head = t => el('h4', { class: 'lhead' }, t)
  const note = t => el('p', { class: 'lnote' }, t)
  const sub = a => a.special === 'files' ? 'Opens in Files' : a.special === 'run' ? 'Opens the Run box' : a.folder || (a.kind === 'store' ? 'Store app' : 'App')
  function item(n, go, a) { const i = items.length; n.id = 'lopt' + i; n.setAttribute('role', 'option'); n.dataset.i = i; items.push({ n, go, a }); return n }
  const tile = a => item(el('button', { class: 'ltile', type: 'button', tabindex: -1, title: a.name, onclick: () => start(a), oncontextmenu: e => more(e, a) }, pic(a), el('span', {}, a.name)), () => start(a), a)
  const rows = new Map() /* each app's row, made once and kept (until the list is read again), so a row that stays in the results is the same row and can glide to its new place */
  const row = a => { let n = rows.get(a.id); if (n) { n.classList.remove('on'); n.lastChild.textContent = isPinned(a) ? 'Unpin' : 'Pin'; const i = n.querySelector('.lico'); dress(i); if (!icons.has(a.id)) io.observe(i) } else rows.set(a.id, n = el('div', { class: 'lrow', onclick: () => start(a), oncontextmenu: e => more(e, a) }, pic(a), el('b', {}, a.name), el('small', {}, sub(a)),
    el('button', { class: 'lpin', type: 'button', tabindex: -1, onclick: e => { e.stopPropagation(); pin(a) } }, isPinned(a) ? 'Unpin' : 'Pin'))); return item(n, () => start(a), a) }
  function score(a, l, parts) {
    if (a.low === l) return 0
    if (a.low.startsWith(l)) return 1
    if (a.w.some(w => w.startsWith(l))) return 2
    if (parts.length > 1 && parts.every(p => a.w.some(w => w.startsWith(p)))) return 2.5
    if (l.length > 1 && !l.includes(' ') && a.ini.startsWith(l)) return 3 /* "vsc" is Visual Studio Code */
    if (a.low.includes(l)) return 4
    if (a.fw.some(w => w.startsWith(l)) || parts.length > 1 && parts.every(p => a.fw.some(w => w.startsWith(p)) || a.w.some(w => w.startsWith(p)))) return 5 /* the Start folder it sits in */
    return 9
  }
  function search(q) {
    const l = q.toLowerCase(), parts = words(q), rec = recentIds(), pins = new Set(S.pins ?? [])
    const boost = a => { const i = rec.indexOf(a.id); return (i < 0 ? 0 : 2 - i / 10) + (pins.has(pinOf(a)) ? 1 : 0) } /* among equally good matches, the ones you use come first */
    return list.map(a => [score(a, l, parts), a]).filter(x => x[0] < 9).sort((x, y) => x[1].minor - y[1].minor || x[0] - y[0] || boost(y[1]) - boost(x[1]) || x[1].name.length - y[1].name.length || x[1].name.localeCompare(y[1].name)).map(x => x[1])
  }
  // ---- files under the apps: the best few from Files' own index as you type (a few ms for the whole PC); Enter or a click opens one,
  // a folder opens in Files, and "See all" opens Files with the search ready
  const fileBox = el('div', { class: 'lfilebox' }); let fseq = 0
  const FILE = ['M4 1.5h5.5L12.5 4.5V14.5H4z', 'M9.5 1.5V4.5h3']
  function findFiles(q, apps) {
    const n = ++fseq; if (q.length < 2 || FOLDER.test(q)) return
    setTimeout(async () => {
      if (n !== fseq) return; const r = await ask('files.search', { q, max: 6, who: 'launcher' }); if (n !== fseq || open !== 'launcher' || find.value.trim() !== q) return
      const l = r.ok ? r.data?.items ?? [] : []; if (!l.length) return
      const open1 = f => { close(); if (f.dir) return files(f.path); ask('files.run', { path: f.path }).then(x => { if (x.ok && x.data?.folder) files(x.data.folder); else if (!x.ok) toast(`${f.name} would not open: ${x.error ?? 'no answer'}`) }) }
      const rows = l.map(f => item(el('div', { class: 'lrow lfile', title: f.path, onclick: () => open1(f) }, el('i', { class: 'lico lglyph', 'aria-hidden': 'true' }, ico(...(f.dir ? G.files : FILE))), el('b', {}, f.name), el('small', {}, f.where ?? '')), () => open1(f)))
      const all = () => { close(); files({ search: q }) }
      fileBox.replaceChildren(head('Files' + (r.data.total > l.length ? ' · ' + r.data.total.toLocaleString() : '')), ...rows, item(el('div', { class: 'lrow lfile lmore', onclick: all }, el('i', { class: 'lico lglyph', 'aria-hidden': 'true' }, ico(...G.find)), el('b', {}, 'See all in Files'), el('small', {}, r.data.ms != null ? 'Found in ' + Math.max(1, r.data.ms) + ' ms' : '')), all))
      if (!apps) { body.querySelector('.lnone')?.remove(); items = items.filter(x => x.n.isConnected || x.n.closest?.('.lfilebox')); sel = Math.max(0, items.findIndex(x => x.n === rows[0])); mark() } /* no app by that name: the files take its place, the first one ready for Enter */
    }, 60)
  }
  // what shows: with nothing typed, pinned, recent and every app; typed, the best matches. The first screenful is drawn at once (so the
  // launcher is on screen the very frame after the Win key) and the rest of the long list straight after. Rows that were there before glide
  // to their new places as you type (motion.js flip); new ones rise in one after another
  let restRaf = 0, restT = 0
  function paint(keep, opening) {
    const q = find.value.trim(), top = body.scrollTop, was = !opening && !pane.hidden ? places(body.querySelectorAll('.lrow, .ltile, .lhead, .lletter')) : new Map(); items = []; io.disconnect(); shut(); cancelAnimationFrame(restRaf); clearTimeout(restT); restRaf = restT = 0
    const out = [], later = []
    if (!list.length) out.push(note(got ? 'No apps were found on this PC.' : linked ? 'Finding your apps…' : 'Waiting for the desktop\'s shell…'))
    else if (!q) {
      const pins = pinnedApps(), rec = recentIds().map(id => byId.get(id)).filter(a => a && !pins.includes(a)).slice(0, 6)
      out.push(head('Pinned'), pins.length ? el('div', { class: 'lgrid' }, pins.slice(0, 18).map(tile)) : note('Nothing pinned yet. Point at an app below and press Pin.'))
      if (rec.length) out.push(head('Recent'), el('div', { class: 'lgrid' }, rec.map(tile)))
      const all = list.filter(a => !a.minor); out.push(head('All apps · ' + all.length)); let L = ''
      let k = 0; for (const a of all) { const c = /^\p{L}/u.test(a.name) ? a.name[0].toLocaleUpperCase() : '#', to = k++ < 40 || keep ? out : later; if (c !== L) { L = c; to.push(el('div', { class: 'lletter', 'aria-hidden': 'true' }, c)) } to.push(to === out ? row(a) : a) } /* every app as a row with its name, what it is and Pin, A to Z under letters; the first screenful now, the rest just after */
    } else {
      const hits = search(q).slice(0, 80)
      if (FOLDER.test(q)) out.push(item(el('div', { class: 'lrow lrunrow' }, el('i', { class: 'lico lglyph', 'aria-hidden': 'true' }, ico(...G.run)), el('b', {}, q), el('small', {}, 'Open it, as the Run box does')), () => { close(); runGo(q) }))
      out.push(...hits.map(row))
      out.push(fileBox); fileBox.replaceChildren(); findFiles(q, hits.length) /* your files too, from Files' own index (FilesSearch.cs), under the apps */
      if (!items.length) out.push(el('div', { class: 'lnone' }, el('b', {}, `No app called “${q}”`), el('p', {}, 'You could:'),
        el('div', { class: 'lchoices' }, item(el('button', { class: 'btn main', type: 'button', onclick: () => show('run', { text: q }) }, 'Try it in the Run box'), () => show('run', { text: q })),
          item(el('button', { class: 'btn', type: 'button', onclick: () => { close(); askHer(q) } }, 'Ask Tiffany'), () => { close(); askHer(q) }))))
    }
    body.replaceChildren(lsel, ...out); sel = q && items.length ? 0 : -1; mark(true); body.scrollTop = keep && !q ? top : 0
    if (later.length) restRaf = requestAnimationFrame(() => { restRaf = 0; restT = setTimeout(() => { restT = 0; body.append(...later.map(x => x instanceof Element ? x : row(x))) }) }) /* the rest of every app, once the first screenful is on screen */
    flip(was, body.querySelectorAll('.lrow, .ltile, .lhead, .lletter'), { limit: body.getBoundingClientRect().bottom, stagger: opening ? 16 : 10, rise: opening ? 14 : 8 })
  }
  // the selection: one piece of lit glass (lsel) behind the rows that glides to the chosen one on a firm spring, stretching to its size (a
  // row or a tile), instead of the light jumping. jump: put it there at once (a new list). Less motion: always at once
  const lsel = el('i', { class: 'lsel', 'aria-hidden': 'true' }), glide = new Spring([0, 0, 0, 0], 620, 44); let selOn = false
  const glider = loop(dt => { const busy = glide.step(dt); paintSel(); return busy })
  const paintSel = () => { const [x, y, w, h] = glide.x; lsel.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; lsel.style.width = w.toFixed(1) + 'px'; lsel.style.height = h.toFixed(1) + 'px' }
  function mark(jump) {
    for (const x of body.querySelectorAll('.on')) x.classList.remove('on')
    const it = items[sel]; if (it) { it.n.classList.add('on'); find.setAttribute('aria-activedescendant', it.n.id); it.n.scrollIntoView?.({ block: 'nearest' }) } else find.removeAttribute('aria-activedescendant')
    body.classList.add('glide'); lsel.classList.toggle('on', !!it); if (!it) { selOn = false; glider.stop(); glide.set([0, 0, 0, 0], true); paintSel(); return } /* nothing chosen: it folds away, so it never holds the list wider than it is */
    const to = [it.n.offsetLeft, it.n.offsetTop, it.n.offsetWidth, it.n.offsetHeight], at = jump || !selOn || calm() || pane.hidden; selOn = true
    glide.set(to, at); if (at) { glider.stop(); paintSel() } else glider.go()
  }
  find.addEventListener('input', () => paint())
  find.addEventListener('keydown', e => {
    const q = find.value.trim(), d = e.key === 'ArrowDown' || (!q && e.key === 'ArrowRight') ? 1 : e.key === 'ArrowUp' || (!q && e.key === 'ArrowLeft') ? -1 : 0
    if (d) { e.preventDefault(); if (items.length) { sel = sel < 0 ? (d > 0 ? 0 : items.length - 1) : Math.max(0, Math.min(items.length - 1, sel + d)); mark() } return }
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const it = items[sel]; if (it) it.go() }
  })
  pane.addEventListener('mousedown', e => { if (e.target !== find && e.target !== body && e.button === 0) e.preventDefault() }) /* a click on an app or a button leaves the typing in the search line */
  pane.addEventListener('keydown', e => { if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && e.target !== find) find.focus() }) /* typing on a button goes on in the search, not the ask bar */

  // right-click on an app: open it, pin or unpin it. Every choice is a button to tap
  function more(e, a) {
    e.preventDefault(); e.stopPropagation(); shut()
    const pick = (t, s, go) => el('button', { class: 'pick1', type: 'button', role: 'menuitem', onclick: () => { shut(); go() } }, el('b', {}, t), s && el('small', {}, s))
    menu = el('div', { class: 'pop menu3d lmenu', role: 'menu', 'aria-label': a.name }, el('div', { class: 'mhead3d' }, el('span', {}, el('b', {}, a.name), el('small', {}, sub(a)))),
      pick('Open', '', () => start(a)), pick(isPinned(a) ? 'Unpin' : 'Pin', isPinned(a) ? 'Off the launcher and the home screen' : 'To the launcher and the home screen', () => pin(a)), barPick(a), pick('Cancel', '', () => find.focus()))
    document.body.append(menu); const mw = menu.offsetWidth, mh = menu.offsetHeight
    menu.style.left = Math.round(Math.max(10, Math.min(innerWidth - mw - 10, e.clientX))) + 'px'; menu.style.top = Math.round(Math.max(10, Math.min(innerHeight - mh - 10, e.clientY))) + 'px'
    menu.querySelector('.pick1')?.focus({ preventScroll: true })
  }
  const shut = () => { menu?.remove(); menu = null }
  // "Pin to bar": a key for it on the 3D bar, open or not (bar3d.js "pinned apps"; kept as prefs.barPins)
  function barPick(a) {
    const B = window.__bar3d, o = { app: a.id, name: a.name, special: a.special ?? undefined }; if (!B?.pin || !B.apps?.().shell) return null
    const pick = (t, s, go) => el('button', { class: 'pick1', type: 'button', role: 'menuitem', onclick: () => { shut(); go(); find.focus() } }, el('b', {}, t), el('small', {}, s))
    return B.pinned(o) ? pick('Unpin from bar', 'Its key goes from the 3D bar', () => B.unpin(o)) : pick('Pin to bar', 'A key on the 3D bar, open or not', () => B.pin(o))
  }

  // ---- the Run box
  const runIn = el('input', { id: 'runin', class: 'dlg-in', type: 'text', spellcheck: false, autocomplete: 'off', placeholder: 'A program, folder, document or website', 'aria-label': 'Type the name of a program, folder, document or website', 'aria-describedby': 'runsays' })
  const runSays = el('div', { id: 'runsays', class: 'rsays', role: 'status', 'aria-live': 'polite' })
  const runBox = el('form', { id: 'runbox', class: 'lpane lrunbox', role: 'dialog', 'aria-label': 'Run', hidden: true, onsubmit: e => { e.preventDefault(); runGo(runIn.value, false) } },
    el('h3', {}, 'Run'), el('p', { class: 'lsub' }, 'Windows opens a program, folder, document or website for you. Folders open in Files.'), runIn, runSays,
    el('div', { class: 'btns' }, el('small', { class: 'lkeys' }, 'Ctrl+Shift+Enter: as administrator'), el('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), el('button', { class: 'btn main', type: 'submit' }, 'Run')))
  runIn.addEventListener('input', () => { clearTimeout(rwait); rwait = setTimeout(resolve, 120) })
  runIn.addEventListener('keydown', e => { if (e.key === 'Enter' && e.ctrlKey && e.shiftKey) { e.preventDefault(); runGo(runIn.value, true) } })
  const base = p => String(p ?? '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p
  // what run.resolve's answer means, in plain words, and whether it is good to go
  function plain(d) {
    if (!d) return ['', '']
    switch (d.kind) {
      case 'empty': return ['Type the name of a program, folder, document or website.', '']
      case 'folder': return [`Opens the folder ${d.path} in Files.`, 'go']
      case 'shell': return [`Opens ${d.label || d.name} in Files.`, 'go']
      case 'program': return [`Starts ${base(d.exe)}${d.args ? ' with “' + d.args + '”' : ''}${d.found === 'search' || d.found === 'apppaths' ? ` (${d.exe})` : ''}.`, 'go']
      case 'file': return [`Opens ${base(d.path)} with ${d.opensWith || 'its app'}.`, 'go']
      case 'url': return [`Opens ${d.url} in your web browser.`, 'go']
      case 'protocol': return [d.own ? ownSays(d) : /^ms-settings$/i.test(d.scheme) ? 'Opens Windows Settings.' : `Opens the ${d.scheme}: link with ${d.opensWith || 'its app'}.`, 'go']
      case 'app': return [`Starts ${byId.get(d.id)?.name ?? 'the app ' + d.id}.`, 'go']
      case 'unknown': return [d.error || 'Windows can\'t find that.', 'bad']
      default: return [d.error || '', d.error ? 'bad' : '']
    }
  }
  /* a link Windows can't show without Explorer: what of ours opens instead (Activate.cs) */
  const ownSays = d => d.handled === 'winsettings' ? (d.own === 'Windows settings' ? 'Opens Workstation\'s Windows settings.' : `Opens ${d.own} in Workstation's Windows settings.`) : d.handled === 'quick' ? 'Opens quick settings.' : d.handled === 'sound' ? 'Opens Windows\' Sound window.' : `Opens Workstation's ${d.own}.`
  const tell = ([t, k]) => { runSays.textContent = t; runSays.className = 'rsays' + (k ? ' ' + k : '') }
  async function resolve() {
    const text = runIn.value, n = ++rseq; if (!text.trim()) return tell(plain({ kind: 'empty' }))
    const r = await ask('run.resolve', { text }); if (n !== rseq || open !== 'run') return
    tell(r.ok ? plain(r.data) : [r.error || 'The desktop\'s shell did not answer.', 'bad'])
  }
  async function runGo(text, admin) {
    if (!String(text ?? '').trim()) return tell(plain({ kind: 'empty' }))
    rseq++; const r = await ask('run.go', { text, admin: !!admin }), d = r.data ?? {}
    if (!r.ok || d.done === false) { if (open !== 'run') show('run', { text }); return tell([(r.ok ? d.error : r.error) || 'That did not open.', 'bad']) }
    S.prefs = { ...S.prefs, runLast: text }; engine({ t: 'prefs', prefs: { runLast: text } }); if (open === 'run') close()
    if (d.open === 'files') { if (d.kind === 'folder') files(d.path ?? ''); else emitFiles(d) }
    else if (d.launch) landed({ ok: true, data: d.launch }, byId.get(d.id) ?? null)
  }
  const emitFiles = d => emit({ t: 'files.open', path: d.parsing || d.name, kind: 'shell', name: d.label || d.name, from: 'run' }) /* a shell place with no folder (Recycle Bin, Control Panel...): told to Files the way the core tells it a folder */

  // ---- the power menu
  const powerPane = el('div', { id: 'power', class: 'lpane lpowerpane', role: 'menu', 'aria-label': 'Power', hidden: true })
  async function power() {
    powerPane.replaceChildren(powerArt.el, el('h3', {}, 'Power'), note('Checking what this PC allows…'))
    const r = await ask('power.options'); if (open !== 'power') return
    if (!r.ok) return powerPane.replaceChildren(powerArt.el, el('h3', {}, 'Power'), note('The power choices could not be read: ' + (r.error ?? 'no answer')), el('div', { class: 'btns' }, el('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Close')))
    const d = r.data ?? {}, pick = o => el('button', { class: 'pick1 lpick', type: 'button', role: 'menuitem', 'data-action': o.action, onclick: () => confirm(o) }, el('b', {}, o.label), el('small', {}, POWER[o.action]?.[0] ?? ''))
    powerPane.replaceChildren(...[powerArt.el, el('h3', {}, 'Power'), d.update?.pending && el('p', { class: 'lupd' }, 'Updates are waiting. They install when you choose Update and restart or Update and shut down.'),
      ...(d.menu ?? []).map(pick), (d.account ?? []).length > 0 && head('Your account'), ...(d.account ?? []).map(pick)].filter(Boolean))
    powerPane.querySelector('.pick1')?.focus({ preventScroll: true }); place(powerPane)
  }
  async function confirm(o) {
    const w = POWER[o.action] ?? ['', o.label + '?', '', o.label]; close()
    const yes = await sure({ title: w[1], text: w[2], ok: w[3], no: 'Not now', danger: !SAFE.has(o.action) })
    if (!yes) return
    const r = await ask('power.do', { action: o.action }); if (!r.ok) toast(`${o.label} did not happen: ${r.error ?? 'no answer'}`)
  }

  // ---- opening and closing: one at a time, just above the 3D bar and in line with it, as Start stood above the taskbar (below it, in a look
  // that puts the bar at the top of the screen)
  const PANES = { launcher: pane, run: runBox, power: powerPane }
  document.body.append(pane, runBox, powerPane)
  // the glass: clear, with an aurora's curtains inside it (glassart.js), painted before the first Win key at the size it opens at, and copied
  // into its parked twin (a canvas cloned is blank). The Run box and the power menu carry smaller curtains of their own
  const art = glassLayer(pane, 'aurora', { radius: 36, size: () => [Math.min(720, innerWidth - 32), Math.min(620, innerHeight - 140)] })
  glassLayer(runBox, 'aurora', { radius: 32, seed: 11 }); const powerArt = glassLayer(powerPane, 'aurora', { radius: 32, seed: 5 })
  function place(p) {
    const A = rest(document.getElementById('ask')), K = rest(document.querySelector('#shelf3d')), B = A?.height ? A : K?.height ? K : null /* the typing bar put away leaves the ask bar no height: the keys say where the bar is */, high = B && B.top + B.height / 2 < innerHeight / 2
    if (high) { const t = Math.round(Math.max(A?.height ? A.bottom : 0, K?.height ? K.bottom : 0) + 14); p.classList.add('ldown'); p.style.top = t + 'px'; p.style.bottom = ''; p.style.setProperty('--lmax', Math.max(160, innerHeight - t - 24) + 'px') }
    else { const top = Math.max(120, Math.min(A?.top ?? innerHeight - 90, K && K.height ? K.top - 30 /* above the keys as they lift */ : Infinity) - 12); p.classList.remove('ldown'); p.style.top = ''; p.style.bottom = Math.round(innerHeight - top) + 'px'; p.style.setProperty('--lmax', Math.round(top - 24) + 'px') }
    const w = p.offsetWidth, key = document.getElementById('start3dkey')?.getBoundingClientRect(), mid = key && key.width ? key.left + key.width / 2 : A && A.width ? A.left + A.width / 2 : innerWidth / 2; p.style.left = Math.round(Math.max(12, Math.min(innerWidth - w - 12, mid - w / 2))) + 'px'
  }
  function show(which, o = {}) {
    if (!shell) return
    if (open === which && o.text == null) return close() /* the key again closes it, as Start does */
    const was = open; close(true); if (!was) back = document.activeElement
    const ready = which === 'launcher' && !!twin && fresh(), on = which === 'launcher' ? unpark(true) : (twin && unpark(), false) /* parked: its copy was drawn where it opens, as it opens now (it is on the screen already if the host revealed it) */
    open = which; const p = PANES[which]; p.hidden = false; document.getElementById('start3dkey')?.setAttribute('aria-expanded', String(which === 'launcher'))
    if (which === 'launcher') { find.value = ''; if (!got) fetchList(); place(p); paint(false, true); find.focus({ preventScroll: true }) }
    else if (which === 'run') { runIn.value = o.text ?? S.prefs?.runLast ?? ''; tell(['', '']); place(p); runIn.focus({ preventScroll: true }); runIn.select(); if (runIn.value) resolve() }
    else { place(p); power() }
    window.__barwin?.now?.(); if (which === 'launcher') window.__barwin?.remember?.('launcher', p) /* the bar's window takes its shape now, measured in place (not a frame later), and keeps where it stands for the next Win key (BarWindow.Pregrow) */
    rise(p); if (ready && on) unclip(p)
  }
  /* Ask Tiffany: the typing bar opens first if it was put away (bar3d.js), then her words go in it */
  const askHer = q => { try { window.__askOpen?.(true) } catch {} tiffany(q) }
  // a panel opening: it rises from just above the bar on a spring with a little weight (a hint of overshoot, then still), growing from its foot
  const rise = p => { if (calm()) return; const f = feel('pane'), dn = p.classList.contains('ldown'), key = document.getElementById('start3dkey')?.getBoundingClientRect(), r = p.getBoundingClientRect(); if (key?.width && r.width) { const ox = Math.round(Math.max(18, Math.min(r.width - 18, key.left + key.width / 2 - r.left))); p.style.transformOrigin = ox + 'px ' + (dn ? '0%' : '100%'); const sx = Math.max(.16, key.width / r.width), sy = Math.max(.1, key.height / r.height); p.animate([{ transform: `scale(${sx.toFixed(3)}, ${sy.toFixed(3)})` }, { transform: 'none' }], { duration: f.duration, easing: f.easing }) } else p.animate([{ transform: `translateY(${dn ? -16 : 18}px) scale(.965)` }, { transform: 'none' }], { duration: f.duration, easing: f.easing }); p.animate([{ opacity: .2 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' }) } /* from faint, as its parked copy waits (below) */
  function close(swap) {
    if (!open) return; const was = open; shut(); for (const p of Object.values(PANES)) p.hidden = true; io.disconnect(); open = null; rseq++
    if (was === 'launcher') window.__barwin?.used?.('launcher') /* put away last: kept ready where its place and quick settings' overlap (barwin.js) */; parkSoon(400)
    cancelAnimationFrame(restRaf); clearTimeout(restT); restRaf = restT = 0; glider.stop(); selOn = false; for (const x of body.getAnimations({ subtree: true })) x.cancel(); body.replaceChildren(); items = [] /* the long list goes (its rows are kept to use again), so the next opening lays out one screenful, not every app */
    document.getElementById('start3dkey')?.setAttribute('aria-expanded', 'false')
    if (!swap) { const b = back; back = null; if (b && b.isConnected && b !== document.body) b.focus?.({ preventScroll: true }); else document.activeElement?.blur?.() }
  }
  addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target)) shut(); if (open && !PANES[open].contains(e.target) && !e.target.closest?.('#start3dkey,.dlg-wrap,.lmenu')) close() }, true)
  addEventListener('keydown', e => { if (e.key !== 'Escape' || !open || document.querySelector('.dlg-wrap')) return; e.preventDefault(); e.stopImmediatePropagation(); if (menu) { shut(); find.focus() } else close() }, true)
  away(() => { if (open && !document.querySelector('.dlg-wrap')) close(true) }) /* an app came forward */
  addEventListener('resize', () => { if (open) place(PANES[open]) })
  // ---- parked: while the launcher is closed, a copy of it (the twin, nothing in it to press) stays drawn where it opens, on the bar's page,
  // out of sight: the bar's window leaves that place out of its shape (barwin.js park, BarWindow.Park), as quick settings does (quick.js). The
  // Win key then only has to put the place into the window's shape (the host does it the moment the key comes, BarWindow.Pregrow) and the
  // launcher is on the screen at once, drawn already: no frame of the page to wait for. In the same moment the page swaps in the real launcher,
  // drawn the same (pinned, recent and the first screenful of every app, nothing typed). With motion, the copy waits in the rise's first pose
  // (small at the Apps key, faint, its rows not yet in), so the springs carry on from the very frame that showed; with Less motion, as it will
  // stand. It steps aside whenever anything else needs its place (quick settings put away last, a label over the keys, the pointer on the
  // keys under it, the bar moving, the screen changing) and comes back once the place is free.
  let twin = null, parkT = 0, parkAt = null, noPark = false
  const ROOMP = [64, 56, 64, 96] /* barwin.js ROOM: round the panel for its shadow */
  const parkSoon = (ms = 1500) => { clearTimeout(parkT); parkT = 0; if (S.barwin && linked) parkT = setTimeout(tryPark, ms) }
  const where = () => { const A = rest(document.getElementById('ask')), K = rest(document.querySelector('#shelf3d')), k = document.getElementById('start3dkey')?.getBoundingClientRect(); return [A?.top, A?.height, K?.top, K?.height, k?.left, k?.width, innerWidth, innerHeight].map(x => Math.round(x ?? -1)).join() } /* what place() goes by */
  const what = () => [(S.pins ?? []).join('|'), recentIds().join('|'), listV, got, linked, calm(), document.body.classList.contains('oled'), document.body.classList.contains('lite')].join('/') /* what the copy shows, and how */
  const fresh = () => !!twin && !!parkAt && parkAt.what === what() && parkAt.where === where()
  function tryPark() {
    parkT = 0; const B = window.__barwin, C = document.body.classList
    if (twin || noPark || !B?.park || !shell || !linked || !S.barwin || S.screen || open || document.hidden || !list.length) return
    if (B.parked?.('launcher') || performance.now() - (B.near?.() ?? 0) < 1500) return parkSoon(1500) /* the pointer is at the keys below, or the last one is still going */
    if (!(B.free?.('launcher', parkAt?.rect) ?? true)) return parkSoon(3000) /* quick settings is kept ready where this would stand (put away last): wait for the place */
    if (C.contains('barhid') || C.contains('barslide') || C.contains('barfade') || C.contains('full3d') || document.querySelector('.dlg-wrap')) return parkSoon(2500)
    for (const x of stale) x.remove(); stale = []
    const t = twinOf(); document.body.append(t); place(t)
    const r = t.getBoundingClientRect(), dn = t.classList.contains('ldown'), W = innerWidth, H = innerHeight
    const rect = [Math.max(0, Math.floor(r.left - ROOMP[0])), Math.max(0, Math.floor(dn ? r.top : r.top - ROOMP[1])), Math.min(W, Math.ceil(r.right + ROOMP[2])), Math.min(H, Math.ceil(dn ? r.bottom + ROOMP[3] : r.bottom))]
    t.style.clipPath = dn ? `inset(0 -${ROOMP[2]}px -${ROOMP[3]}px -${ROOMP[0]}px)` : `inset(-${ROOMP[1]}px -${ROOMP[2]}px 0 -${ROOMP[0]}px)` /* its shadow toward the bar is cut: that side of its place stays the bar's */
    const still = calm(), s = still ? null : pose(t)
    if (s) { t.style.transformOrigin = s.origin; t.style.transform = s.from; t.style.opacity = '.2'; t.classList.add('lrise') } /* the rise's first frame: small at the key, faint, its rows not yet in */
    twin = t; parkAt = { what: what(), where: where(), rect, w: r.width, h: r.height }
    for (const i of t.querySelectorAll('.lico[data-app]')) want(i.dataset.app) /* its pictures (they come into the copy as they come: pump) */
    const check = () => twin === t && fresh()
    if (!B.park('launcher', rect, () => { if (twin === t) t.style.visibility = '' }, () => { gone(t); if (twin === t) { twin = null; if (!open) parkSoon(1500) } }, check, (x, y) => x >= rect[0] - 24 && x <= rect[2] + 24 && (dn ? y <= rect[1] + 24 : y >= rect[3] - 24))) { t.remove(); twin = null; parkSoon(B.last?.() === 'launcher' ? 300 : 1500) /* put away last: the other is stepping aside, so again soon */ } /* the pointer only sends it away at the keys beside its foot (they lift with their glow); over the app where it waits, clicks go to the app (it is out of the window's shape) */
  }
  /* sent away: out of sight at once (only painted away: nothing to lay out); the copy itself (a few hundred nodes) is removed only when the
     next one is drawn, at a quiet moment, never in the frames of whatever sent it away (a slide of the bar, a panel opening) */
  let stale = []
  const gone = t => { t.style.visibility = 'hidden'; t.dataset.gone = '1'; stale.push(t) }
  /* a copy of the launcher as it opens: its insides painted once (the launcher itself stays closed and empty), with no ids and nothing to press */
  function twinOf() {
    find.value = ''; paint(false, true); cancelAnimationFrame(restRaf); clearTimeout(restT); restRaf = restT = 0
    const t = pane.cloneNode(true); io.disconnect(); body.replaceChildren(); items = []; sel = -1
    for (const n of t.querySelectorAll('[id]')) n.removeAttribute('id'); t.querySelector('input')?.classList.add('lfindpk')
    t.id = 'launcherpk'; t.className = t.className.replace(/\blpane\b/, 'lpk'); t.hidden = false; t.inert = true; t.setAttribute('aria-hidden', 'true'); t.removeAttribute('role'); t.removeAttribute('aria-label'); t.style.visibility = 'hidden'
    art.clone(t) /* its aurora, as painted */
    return t
  }
  /* where the rise starts (rise, above): small and pinned at the Apps key, measured untransformed */
  function pose(p) {
    const dn = p.classList.contains('ldown'), key = document.getElementById('start3dkey')?.getBoundingClientRect(), r = p.getBoundingClientRect(); if (!key?.width || !r.width) return null
    const ox = Math.round(Math.max(18, Math.min(r.width - 18, key.left + key.width / 2 - r.left))), sx = Math.max(.16, key.width / r.width), sy = Math.max(.1, key.height / r.height)
    return { origin: ox + 'px ' + (dn ? '0%' : '100%'), from: `scale(${sx.toFixed(3)}, ${sy.toFixed(3)})` }
  }
  /* the hand-over, seamless: the real launcher starts with the copy's cut and lets its shadow down onto the bar over a moment */
  function unclip(p) { const dn = p.classList.contains('ldown'), from = dn ? `inset(0px -${ROOMP[2]}px -${ROOMP[3]}px -${ROOMP[0]}px)` : `inset(-${ROOMP[1]}px -${ROOMP[2]}px 0px -${ROOMP[0]}px)`, to = `inset(-${ROOMP[1]}px -${ROOMP[2]}px -${ROOMP[3]}px -${ROOMP[0]}px)`; p.animate([{ clipPath: from }, { clipPath: to }], { duration: calm() ? 160 : 220, easing: 'cubic-bezier(.3,.6,.3,1)', id: 'unclip' }) }
  /* what it shows changed while parked (the list, pins): parked again, drawn afresh */
  function retwin() { if (!twin) return parkSoon(900); window.__barwin?.leave?.('what it shows changed', 'launcher'); parkSoon(700) }
  function unpark(open) { const t = twin; if (!t) return false; const on = open ? !!window.__barwin?.opened?.('launcher') : (window.__barwin?.leave?.('asked', 'launcher'), false); if (twin === t) { gone(t); twin = null } return on }
  setInterval(() => { if (twin && !fresh()) retwin(); else if (!twin && !parkT && !open && S.barwin && linked && list.length) tryPark() }, 4000) /* something it shows changed unseen (pins from the home screen), or something kept it from parking earlier */
  addEventListener('resize', () => { if (twin) { window.__barwin?.leave?.('the screen changed', 'launcher'); parkSoon(1200) } })
  window.__launcher = { get open() { return open }, moving: () => glider.on, apps: () => list.length, pins: () => pinnedApps().length, items: () => items.map(x => ({ name: x.a?.name ?? x.n.textContent, on: x.n.classList.contains('on') })), show, close,
    parked: () => !!twin, park: on => { noPark = !on; if (noPark) unpark(); else parkSoon(50); return !!on } /* checks and the bench: parking off, to time the drawn way */ }
}
