// Files, the whole-desktop edition's own file window: everything Explorer's windows did, in the desktop's glass. It opens when something
// asks Windows to open a folder (the shell core sends files.open), with Win+E, or from the Files screen's "Browse this PC". The shell core
// does the Windows work (src/shell/FilesPart.cs): this page only shows and asks.
//   Browse: Home (your folders, Quick access, recent files), This PC (drives with their space), any folder, inside zips, the Recycle Bin,
//           the network. Address steps you can click, or type a path or a shell: name. Back, forward, up. List or icons, with real
//           thumbnails. Sort by name, date, kind or size. Type to filter. Hidden files on or off.
//   Do:     open with the file's own app, copy, cut, paste (the same clipboard as every other app), rename in place (F2), new folder,
//           delete to the Recycle Bin (Shift+Delete asks first, then deletes for good), undo (Ctrl+Z), zip and unzip, Properties, and
//           Windows' own right-click menu with every add-on's entries, shown in the desktop's glass.
//   Search: as you type, this folder and everything in it (the whole PC from Home and This PC), from the shell core's own index of every
//           name (FilesSearch.cs: a few ms, never Windows Search); chips for kind, date, everywhere and inside files; a sentence ("the pdf I
//           downloaded last week") read as filters, each shown as a chip to take away. The launcher and Tiffany search the same way.
//   See:    the preview pane (Alt+P): pictures, a video's first frame, text and code with line numbers, details (FilesPreview.cs).
//   Weight: rows lift under the hand, results arrive with a stagger, places slide in from the side they lie on; dragged files are a stack
//           of cards on springs, the folder under them makes room, catches them and dips, and the rows round it feel the impact; out of
//           the window the drag becomes Windows' own (FilesDrag.cs), into any app. Less motion turns all of it into plain fades.
//   Phones and cameras show under This PC and down the side the moment they are plugged in (Phones.cs watches for them), and go when
//           they are unplugged. Browse them like folders, copy files off (Copy, then Paste anywhere: Windows' own copy, with its progress),
//           or Import photos: every photo and video on it (or in the folder, or those picked) into Pictures\From <name>\<day taken>, with
//           its own progress line at the bottom; only what is new comes in, nothing is written over.
// It only exists in the whole-desktop edition: in the Alongside edition Explorer is still there, and nothing here starts.
// Where it shows: in a window of its own (src/AppWindow.cs, apppage.js: filesApp below), in front, with a key on the bar, as Explorer's were;
// every open (a folder, Win+E, the launcher, AutoPlay, the Run box, the home screen) is a new window, as in Explorer. A page told there are
// no app windows (Workstation.exe with --apps-on-desk, or an older one) shows it on the desktop's page as before; the bar's own window
// (barwin.js) then passes its opens to the desktop's page, as Files is never drawn on the bar's see-through page.
import { el, host, on as hear, emit, size, ico } from './link.js'
import { sure } from './dialog.js'
import { openApp, appWindows } from './appwin.js'
import { openOwn } from './own.js'
import { feel } from './motion.js'
import { kindOf, kindColor, kindName, wantsPic, takesIcon, fileIcon, fileIconClass, badgeOf, folderKind, folderColor, folderVars, marbleHues, paintMarble, swirl } from './filesart.js'

const ROW = 36, ROWD = 60, TW = 150, TH = 180 /* a row in the list; a row in details (a bigger picture, its kind under its name); a tile in icons */
const I = { /* line drawings on a 16 by 16 grid */
  back: ['M10 3L5 8l5 5'], fwd: ['M6 3l5 5-5 5'], up: ['M8 13V3M3.5 7.5L8 3l4.5 4.5'], again: ['M13 8a5 5 0 1 1-1.5-3.6', 'M13 2.5V5h-2.5'],
  close: ['M4 4l8 8M12 4l-8 8'], list: ['M3 4h10M3 8h10M3 12h10'], tiles: ['M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z'],
  newdir: ['M2 4.5h4l1.2 1.5H14v6.5H2z', 'M10 8v3M8.5 9.5h3'], cut: ['M5 13a2 2 0 1 0 0-.01M11 13a2 2 0 1 0 0-.01', 'M6.3 11.6L11 3M9.7 11.6L5 3'],
  copy: ['M6 5.5h6.5V14H6z', 'M3.5 11V2.5H10'], paste: ['M5 3H3.5v11h9V3H11', 'M6 2h4v2.5H6z'], rename: ['M2.5 13.5l1-3.5 7.5-7.5 2.5 2.5-7.5 7.5z'],
  bin: ['M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9'], undo: ['M5.5 4L2.5 7l3 3', 'M2.5 7H10a3.5 3.5 0 0 1 0 7H7'], eye: ['M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z', 'M8 6.3a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4z'],
  restore: ['M4 6.5L8 2.5l4 4', 'M8 2.5V10', 'M3 13.5h10'], zip: ['M4 2h6l3 3v9H4z', 'M7.5 4v1M7.5 6v1M7.5 8v1M6.8 10h1.4v2H6.8z'], more: ['M3 8h.01M8 8h.01M13 8h.01'],
  home: ['M2.5 7.5L8 3l5.5 4.5V13.5h-11z'], pc: ['M2 3h12v8H2zM6 14h4M8 11v3'], drive: ['M2 9.5h12v3.5H2zM3.5 9.5l1.5-5.5h6l1.5 5.5', 'M11.5 11.2h.01'],
  net: ['M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zM2 8h12M8 2c2 2.2 2 9.8 0 12M8 2c-2 2.2-2 9.8 0 12'], folder: ['M1.5 4h4.5l1.5 1.5h7v7.5h-13z'], file: ['M4 1.5h5.5L12.5 4.5V14.5H4z', 'M9.5 1.5V4.5h3'],
  search: ['M7 2.6a4.4 4.4 0 1 1 0 8.8 4.4 4.4 0 0 1 0-8.8z', 'M10.3 10.3L13.6 13.6'], pane: ['M2 3h12v10H2z', 'M10 3v10'], phone: ['M5 1.5h6v13H5z', 'M7.3 12.6h1.4'], camera: ['M2 5h3l1.2-1.6h3.6L11 5h3v8H2z', 'M8 6.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8z'],
  rows: ['M2 2.5h3.5V6H2zM2 10h3.5v3.5H2z', 'M7.5 3.5h6.5M7.5 5.2h4M7.5 11h6.5M7.5 12.7h4'], asc: ['M8 13V3.5M4.5 7L8 3.5 11.5 7'], desc: ['M8 3v9.5M4.5 9L8 12.5 11.5 9'], check: ['M3.5 8.5l3 3 6-7'],
  inside: ['M4 1.5h5.5L12.5 4.5V14.5H4z', 'M6 7.5h4.5M6 10h4.5M6 12.5h2.5'], wide: ['M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2z', 'M5 8h6M8 5v6'], locate: ['M2 4.5h4l1.2 1.5H14v6.5H2z', 'M9 9.5l2 0'],
}
const KINDS = [['pictures', 'Pictures'], ['docs', 'Documents'], ['music', 'Music'], ['videos', 'Videos'], ['folders', 'Folders']]
const WHEN = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['year', 'This year']]
/* motion: Less motion (the desktop's setting, or Windows') turns every spring into a plain fade */
const calm = () => document.body.classList.contains('still') || matchMedia('(prefers-reduced-motion: reduce)').matches

// A small spring simulator for the window's weight: each element can have a few springs (x and y offset, scale, squash, tilt), each with its
// stiffness and damping, pushed by impulses (a drop, a ripple) or pulled to a new rest. It runs one frame loop only while something moves,
// writes only the CSS properties translate, scale and rotate (rows keep their own transform for where they sit), and clears them at rest.
// Squash (q) stretches one way and flattens the other (scale 1+q by 1-q): a thing hit from above. A push can wait (a wave reaching it later),
// and after(s, fn) runs fn that many seconds on, on the same clock (so a slowed clock for frame-by-frame pictures slows all of it).
const phys = (() => {
  const live = new Set(), later = []; let raf = 0, last = 0, clock = 0
  const C = (x = 0) => ({ v: 0, x, to: x })
  const S = e => e.__sp ??= { x: C(), y: C(), s: C(1), r: C(), q: C(), k: 360, d: 22 }
  function apply(e) { const s = e.__sp, q = s.q.x; e.style.translate = s.x.x || s.y.x ? `${s.x.x.toFixed(2)}px ${s.y.x.toFixed(2)}px` : ''; e.style.scale = q ? `${(s.s.x * (1 + q)).toFixed(4)} ${(s.s.x * (1 - q)).toFixed(4)}` : s.s.x !== 1 ? s.s.x.toFixed(4) : ''; e.style.rotate = s.r.x ? s.r.x.toFixed(2) + 'deg' : '' }
  function tick(t) {
    const dt = Math.min(1 / 30, Math.max(1 / 2000, (t - (last || t)) / 1000)) || 1 / 60; last = t; clock += dt
    for (let i = later.length - 1; i >= 0; i--) if (later[i].at <= clock) { const l = later.splice(i, 1)[0]; if (l.f) l.f(); else push(l.e, l.o) }
    for (const e of live) {
      const s = e.__sp; let moving = false
      for (const c of [s.x, s.y, s.s, s.r, s.q]) { const k = c.k ?? s.k, d = c.d ?? s.d; for (let i = 0; i < 2; i++) { const a = -k * (c.x - c.to) - d * c.v; c.v += a * dt / 2; c.x += c.v * dt / 2 } if (Math.abs(c.x - c.to) > .002 || Math.abs(c.v) > .02) moving = true; else { c.x = c.to; c.v = 0 } }
      apply(e); if (!moving || !e.isConnected) { live.delete(e); if (s.x.to === 0 && s.y.to === 0 && s.s.to === 1 && s.r.to === 0 && s.q.to === 0) { e.style.translate = e.style.scale = e.style.rotate = '' } }
    }
    raf = live.size || later.length ? requestAnimationFrame(tick) : 0; if (!raf) last = 0
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick) }
  /* o: { x, y, s, r, q } new rests; { vx, vy, vs, vr, vq } impulses; { k, d } stiffness and damping for this push; wait: seconds before it lands */
  function push(e, o = {}) {
    if (!e) return; if (o.wait > 0 && !calm()) { later.push({ at: clock + o.wait, e, o: { ...o, wait: 0 } }); return wake() }
    const s = S(e), all = [s.x, s.y, s.s, s.r, s.q]
    if (calm()) { s.x.x = s.x.to = o.x ?? s.x.to; s.y.x = s.y.to = o.y ?? s.y.to; s.s.x = s.s.to = o.s ?? s.s.to; s.r.x = s.r.to = o.r ?? s.r.to; s.q.x = s.q.to = o.q ?? s.q.to; for (const c of all) c.v = 0; apply(e); return }
    if (o.k) s.k = o.k; if (o.d) s.d = o.d
    if (o.x !== undefined) s.x.to = o.x; if (o.y !== undefined) s.y.to = o.y; if (o.s !== undefined) s.s.to = o.s; if (o.r !== undefined) s.r.to = o.r; if (o.q !== undefined) s.q.to = o.q
    if (o.vx) s.x.v += o.vx; if (o.vy) s.y.v += o.vy; if (o.vs) s.s.v += o.vs; if (o.vr) s.r.v += o.vr; if (o.vq) s.q.v += o.vq
    if (o.at) { s.x.x = o.at[0]; s.y.x = o.at[1] } if (o.from !== undefined) s.s.x = o.from
    live.add(e); wake()
  }
  /* a row drawn again for the same file (the folder read again) carries on with the motion the old one was in */
  function adopt(a, b) { for (const [x, y] of [[a, b], [a.firstChild, b.firstChild]]) { if (!x?.__sp || !y) continue; y.__sp = x.__sp; y.style.translate = x.style.translate; y.style.scale = x.style.scale; y.style.rotate = x.style.rotate; if (live.delete(x)) live.add(y); for (const l of later) if (l.e === x) l.e = y } }
  const after = (sec, f) => { if (calm()) return f(); later.push({ at: clock + sec, f }); wake() }
  return { push, after, adopt, rest: e => push(e, { x: 0, y: 0, s: 1, r: 0, q: 0 }), moving: () => live.size + later.length, near: () => live.size }
})()
const PLACE_NAME = { 'this-pc': 'This PC', home: 'Home', 'recycle-bin': 'Recycle Bin', network: 'Network' }
const PLACE_ICON = { 'this-pc': 'pc', home: 'home', 'recycle-bin': 'bin', network: 'net' }
const BADNAME = n => !n.trim() ? 'Give it a name.' : /[\\/]/.test(n) ? 'A name cannot have \\ or / in it.' : n.length > 255 ? 'That name is too long.' : /[<>:"|?*\x00-\x1f]|\.$|^\.\.?$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n) ? 'Windows does not allow that name.' : null
const sorter = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const stamp = new Intl.DateTimeFormat([], { dateStyle: 'short', timeStyle: 'short' })
const UNDO = { copy: 'Undo copy', move: 'Undo move', delete: 'Undo delete', rename: 'Undo rename', new: 'Undo new folder', restore: 'Undo restore', zip: 'Undo zip', unzip: 'Undo extract' }
const DOING = { copy: 'Copying', move: 'Moving', delete: 'Deleting', rename: 'Renaming', new: 'Making', restore: 'Restoring', zip: 'Zipping', unzip: 'Extracting', undo: 'Undoing', 'empty-bin': 'Emptying the Recycle Bin', import: 'Importing' }

// frame: Files in a window of its own ({ root, title(text), close() }, from filesApp); without it, on the desktop's page.
export function filesWin({ S, frame = null }) {
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./fileswin.css', import.meta.url).href }))
  const keep = (() => { try { return JSON.parse(localStorage.fileswin || '{}') } catch { return {} } })()
  const F = { open: false, linked: false, cur: null, items: [], shown: [], back: [], fwd: [], sel: new Set(), anchor: -1, at: -1, view: ['icons', 'details'].includes(keep.view) ? keep.view : 'list', by: keep.by || 'name', down: !!keep.down, hidden: !!keep.hidden, filter: '', clip: { count: 0, cut: false, items: [] }, undo: 0, jobs: new Map(), pics: new Map(), want: new Set(), seq: 0, waiting: new Map(), menu: null, renaming: null, places: null, loading: false, asked: 0, search: null, sk: '', sd: '', inside: false, wide: false, pv: !!keep.pv, pvFor: '', pvSeq: 0, arrive: new Set(), peekd: new Map(), selShown: false, dir: 'in', win: 'w' + Math.random().toString(36).slice(2, 7) }
  const save = () => { try { localStorage.fileswin = JSON.stringify({ view: F.view, by: F.by, down: F.down, hidden: F.hidden, pv: F.pv }) } catch { } }
  const onPhone = o => /\\\\\?\\/.test(o?.path ?? '') /* a phone's folders can take a while: a big Camera folder is read one item at a time over USB */
  const ask = (what, o = {}) => new Promise(ok => { const id = 'f' + F.win + '-' + ++F.seq; F.waiting.set(id, ok); host({ t: 'shell.do', id, do: what, ...o }); setTimeout(() => { if (F.waiting.delete(id)) ok({ ok: false, error: onPhone(o) ? 'The phone did not answer in time. Is it unlocked, and set to File transfer?' : 'Windows did not answer in time.' }) }, what === 'files.list' && onPhone(o) ? 65000 : 15000) })
  const say = t => emit({ t: 'toast', text: t })
  const put = (node, ...kids) => node.replaceChildren(...kids.flat().filter(k => k != null && k !== false)) /* the DOM would write a left-out piece as the word "null" */
  const btn = (name, icon, fn, o = {}) => el('button', { class: 'fw-b' + (o.cls ? ' ' + o.cls : ''), type: 'button', title: name + (o.keys ? ' (' + o.keys + ')' : ''), 'aria-label': name, onclick: e => { e.stopPropagation(); fn(e) } }, ico(...I[icon]), o.text ? el('span', {}, name) : null)

  // ---- the window
  const backB = btn('Back', 'back', () => step(-1), { keys: 'Alt+Left' }), fwdB = btn('Forward', 'fwd', () => step(1), { keys: 'Alt+Right' }), upB = btn('Up', 'up', () => goUp(), { keys: 'Alt+Up' }), againB = btn('Refresh', 'again', () => refresh(), { keys: 'F5' })
  const crumbs = el('div', { class: 'fw-crumbs', role: 'navigation', 'aria-label': 'Where you are' }), typed = el('input', { class: 'fw-typed', spellcheck: false, 'aria-label': 'Type a folder, a path or a shell: name, then Enter', hidden: true })
  const where = el('div', { class: 'fw-where', onclick: e => { if (e.target === where || e.target === crumbs) editAddress() } }, crumbs, typed)
  const find = el('input', { class: 'fw-find', type: 'search', spellcheck: false, autocomplete: 'off', placeholder: 'Search', 'aria-label': 'Search this folder and everything in it' })
  const findX = el('button', { type: 'button', class: 'fw-fx', title: 'Clear the search (Esc)', 'aria-label': 'Clear the search', hidden: true, onclick: e => { e.stopPropagation(); clearFind(); find.focus() } }, ico(...I.close))
  const findBox = el('label', { class: 'fw-findw' }, el('span', { class: 'fw-fi', 'aria-hidden': 'true' }, ico(...I.search)), find, findX, el('i', { class: 'fw-fbusy', 'aria-hidden': 'true' }))
  const pvB = btn('Preview', 'pane', () => togglePv(), { keys: 'Alt+P', cls: 'fw-pvb' })
  const shut = btn('Close Files', 'close', () => close(), { cls: 'fw-x', keys: 'Ctrl+W' })
  const tools = el('div', { class: 'fw-tools', role: 'toolbar', 'aria-label': 'What to do' })
  const filters = el('div', { class: 'fw-filters', role: 'toolbar', 'aria-label': 'Narrow the search', hidden: true })
  const side = el('nav', { class: 'fw-side', 'aria-label': 'Places' })
  const head = el('div', { class: 'fw-head', role: 'row' }), inner = el('div', { class: 'fw-inner' }), say0 = el('div', { class: 'fw-say', hidden: true })
  const scroller = el('div', { class: 'fw-list', tabindex: '0', role: 'listbox', 'aria-multiselectable': 'true', 'aria-label': 'Files and folders' }, inner)
  const view = el('section', { class: 'fw-view' }, head, scroller, say0)
  const pv = el('aside', { class: 'fw-pv', 'aria-label': 'Preview', 'aria-live': 'polite' }), pvIn = el('div', { class: 'fw-pvin' }); pv.append(pvIn)
  const count = el('span', { class: 'fw-count' }), jobsBox = el('div', { class: 'fw-jobs', 'aria-live': 'polite' })
  const swirlEl = el('canvas', { class: 'fw-swirl' }), sheen = el('i', { class: 'fw-sheen' }), glass = el('div', { class: 'fw-glass', 'aria-hidden': 'true' }, swirlEl, sheen) /* the glass's insides: the marble's ribbons and the light on it */
  const win = el('div', { id: 'fileswin', class: 'fw' + (frame ? ' fw-alone' : ''), role: frame ? 'main' : 'dialog', 'aria-label': 'Files', hidden: true, style: folderVars('plain') },
    glass, el('div', { class: 'fw-top' }, el('div', { class: 'fw-navs', role: 'group', 'aria-label': 'Go' }, backB, fwdB, upB, againB), where, findBox, pvB, shut), tools, filters, el('div', { class: 'fw-main' }, side, view, pv), el('div', { class: 'fw-foot' }, count, jobsBox))
  const scrim = el('div', { class: 'fw-scrim', hidden: true, onpointerdown: () => close() }) /* everything behind Files steps back (the bar stays clear); a click there puts Files away */
  if (frame) frame.root.append(win); else document.body.append(scrim, win)

  // ---- where the window sits: above the bar, never under it
  function place() {
    if (frame) return /* its own window: it fills it */
    const tops = ['#bar', '#shelf3d', '#shelf3d .k3'].flatMap(q => [...document.querySelectorAll(q)]).filter(e => e.offsetParent || e.id === 'bar').map(e => e.getBoundingClientRect().top - (e.matches('.k3') ? 26 : 0)).filter(t => t > innerHeight / 2) /* the bar, and its keys standing up on it (with room for one lifting) */
    const top = tops.length ? Math.min(...tops) : innerHeight
    document.body.style.setProperty('--fwb', Math.max(20, Math.round(innerHeight - Math.min(top, innerHeight) + 18)) + 'px')
  }
  addEventListener('resize', () => { if (F.open) { place(); paint(); clearTimeout(F.mt); F.mt = setTimeout(marbleUp, 160) } })

  // ---- the glass: a marble's twisted ribbons of colour inside it, drawn once for the window's size and the look's accent (filesart.js),
  // and kept on a layer of their own. Turned in the light by the hand: while the pointer moves over the window, the ribbons shift and
  // turn a little on a spring, then stop; never while a button is held (a drag, a selection). Nothing moves while you are not moving it,
  // and never with Less motion.
  const accentHex = () => { const p = el('i', { style: 'position:absolute;color:var(--e3,var(--ga,#609cff))' }); win.append(p); const c = getComputedStyle(p).color; p.remove(); const m = c.match(/\d+(\.\d+)?/g); return m ? '#' + m.slice(0, 3).map(x => Math.round(+x).toString(16).padStart(2, '0')).join('') : '#609cff' }
  function marbleUp() {
    if (win.hidden) return; const r = F.wr = win.getBoundingClientRect(); if (!r.width) return /* kept for the hand's tilt: never read on a pointer move */
    F.hues = marbleHues(accentHex()); const w = win.offsetWidth, h = win.offsetHeight, url = w + 'x' + h + '|' + F.hues.flat().join(); if (F.marbleUrl === url) return; F.marbleUrl = url
    /* the window's ribbons painted straight onto its canvas (a few ms, filesart.js paintMarble); a thread of them for a picked row and one for
       each folder card painted as small bitmaps (swirl), so nothing ever draws their glow again */
    F.marbleMs = paintMarble(swirlEl, w, h, F.hues, { top: frame ? 100 : 40 })
    const hues = F.hues, later = f => (window.requestIdleCallback ?? (g => setTimeout(g, 50)))(f, { timeout: 800 }) /* the small swirls when the page has a moment (each a few ms) */
    later(() => { if (F.marbleUrl === url) win.style.setProperty('--selsw', `url("${swirl(hues, 9, 420, 60, 'left')}")`) })
    later(() => { if (F.marbleUrl === url) win.style.setProperty('--selsw2', `url("${swirl(hues, 10, 140, 110, 'top')}")`) })
    later(() => { if (F.marbleUrl !== url) return; F.sw = [1, 2, 3, 4, 5, 6].map(n => swirl(hues, n)); for (const e of inner.querySelectorAll('.fw-card-folders')) e.style.setProperty('--sw', `url("${F.sw[(+e.dataset.n || 0) % 6]}")`) })
  }
  const tilt = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, raf: 0, last: 0 }
  function tiltTick(t) {
    const dt = Math.min(1 / 30, Math.max(1 / 1000, (t - (tilt.last || t)) / 1000)); tilt.last = t
    for (const a of ['x', 'y']) { const k = 60, d = 13, f = -k * (tilt[a] - tilt['t' + a]) - d * tilt['v' + a]; tilt['v' + a] += f * dt; tilt[a] += tilt['v' + a] * dt }
    swirlEl.style.transform = `translate3d(${(tilt.x * 14).toFixed(2)}px,${(tilt.y * 9).toFixed(2)}px,0) rotate(${(tilt.x * 1.4).toFixed(3)}deg)` /* only the marble's own layer moves: the light on the glass stays, so nothing is painted again */
    const moving = Math.abs(tilt.x - tilt.tx) + Math.abs(tilt.y - tilt.ty) > .002 || Math.abs(tilt.vx) + Math.abs(tilt.vy) > .01
    tilt.raf = moving ? requestAnimationFrame(tiltTick) : 0; if (!tilt.raf) tilt.last = 0
  }
  const tiltTo = (x, y) => { if (calm() || win.classList.contains('fw-nomarble')) return; tilt.tx = x; tilt.ty = y; if (!tilt.raf) tilt.raf = requestAnimationFrame(tiltTick) }
  win.addEventListener('pointermove', e => { if (e.buttons || drag?.on || calm()) return; /* never while pressing: a drag has the frames */ const r = F.wr; if (!r) return; tiltTo(Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width * 2 - 1)), Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height * 2 - 1))) }, { passive: true })
  win.addEventListener('pointerleave', () => tiltTo(0, 0))

  // ---- opening and closing
  function open(target, select) {
    if (!frame && appWindows()) { openApp('files', { target: target ?? null, select: select ?? null }); return } /* a window of its own: every open is a new one, as in Explorer */
    if (!frame && S.barwin) return toDesk(target, select) /* no app windows, and this is the bar's see-through page: the desktop's page shows it */
    if (!F.open) { F.open = true; win.hidden = false; scrim.hidden = !!frame; document.body.classList.add('fw-on'); place(); marbleUp(); requestAnimationFrame(() => win.classList.add('on')); sides(); peek(); undoCount(); pvShow() }
    if (target?.search != null) { const q = String(target.search); go(target.in ? { path: target.in } : { place: 'this-pc' }, { push: !!F.cur }).then(() => { find.value = q; F.filter = ''; findX.hidden = !q; runSearch(true); find.focus() }); return } /* "See all in Files" from the launcher, or Tiffany: a search, ready to read */
    if (target?.missing) { F.asked++; show({ kind: 'missing', path: target.missing.path, name: target.missing.name, near: target.missing.near ?? null }, !!F.cur) }
    else go(target ?? (F.cur ? null : { place: 'home' }), { push: !!F.cur, select })
    if (!target && F.cur) refresh()
    setTimeout(() => scroller.focus({ preventScroll: true }), 30)
  }
  /* the bar's page asks the desktop's page, in the words the shell core uses (barwin.js passes them on) */
  const toDesk = (t, select) => S.desk?.('emit', !t ? { t: 'shell.key', action: 'files' } : t.search != null ? { t: 'files.open', kind: 'search', search: t.search } : t.missing ? { ...t.missing, t: 'files.open', kind: 'missing' } : t.place ? { t: 'files.open', kind: 'place', place: t.place, select } : { t: 'files.open', path: t.path, select })
  function close() { if (frame) { endRename(false); menuShut(); return frame.close() } if (!F.open) return; endRename(false); menuShut(); F.open = false; win.classList.remove('on'); document.body.classList.remove('fw-on'); setTimeout(() => { if (!F.open) win.hidden = scrim.hidden = true }, 200); ask('files.watch', { path: '' }) }

  // ---- going places
  const keyOf = c => String((c ? (c.place && c.kind === 'place' ? c.place : c.path) : '') ?? '')
  const asTarget = k => PLACE_NAME[k] ? { place: k } : { path: k }
  async function go(target, { push = true, select = null, quiet = false } = {}) {
    if (!target) return
    const n = ++F.asked; if (!quiet) { F.loading = true; setTimeout(() => { if (F.loading && n === F.asked) { say0.hidden = false; say0.className = 'fw-say wait'; say0.replaceChildren(el('i', { class: 'fw-spin', 'aria-hidden': 'true' }), el('b', {}, 'Opening…')) } /* a ring of light turning while a slow folder (a phone's, the network) is read; nothing turns once it is there */ }, 300) }
    const r = await ask('files.list', target); if (n !== F.asked) return; F.loading = false
    if (!r.ok) return show({ kind: 'error', path: target.path ?? target.place, name: target.path ?? target.place, error: r.error }, push)
    const d = r.data; if (!d || typeof d !== 'object' || !d.kind) return show({ kind: 'error', path: target.path ?? target.place, name: target.path ?? target.place, error: 'Files got an answer it does not understand.' }, push) /* never a broken window, whatever comes back */
    if (push && F.cur && keyOf(F.cur) !== keyOf(d)) { F.back.push(keyOf(F.cur)); F.fwd = [] }
    show(d, false, select ?? d.select, quiet)
  }
  function show(d, push, select, quiet) {
    if (push && F.cur) { F.back.push(keyOf(F.cur)); F.fwd = [] }
    const same = F.cur && keyOf(F.cur) === keyOf(d), was = F.cur, before = same ? new Set(F.items.map(i => i.path)) : null; F.cur = d; F.items = d.items ?? []
    if (!same && d.place === 'home') F.peekd.clear() /* Home again: its folders counted afresh */
    if (!same) { F.sel.clear(); F.anchor = F.at = -1; F.filter = ''; find.value = ''; findX.hidden = true; endSearch(true); scroller.scrollTop = 0; turn(was, d) } else { const have = new Set(F.items.map(i => i.path)); for (const p of [...F.sel]) if (!have.has(p)) F.sel.delete(p) }
    if (before && before.size) { F.arrive = new Set(F.items.filter(i => !before.has(i.path)).map(i => i.path)); if (F.arrive.size > 40) F.arrive.clear() } /* new in a folder you are looking at (a copy done, another app saving): they drop in */
    if (select) { const s = [].concat(select).map(x => x.toLowerCase()); F.sel = new Set(F.items.filter(i => s.includes(i.path.toLowerCase())).map(i => i.path)) }
    if (!quiet || !same) ask('files.watch', { path: d.kind === 'folder' ? d.path : '' })
    arrange(); address(); toolbar(); paint(true); status(); sideMark()
    if (F.open && (document.activeElement === document.body || !document.activeElement)) scroller.focus({ preventScroll: true })
    if (select) { const i = F.shown.findIndex(x => F.sel.has(x.path)); if (i >= 0) { F.at = F.anchor = i; reveal(i) } }
    pvShow()
  }
  /* a new place comes in from the side it lies on: deeper from the right, back and up from the left, a jump with a soft rise */
  function turn(was, d) {
    const dir = F.dir; F.dir = 'jump'; if (!was || calm()) return
    const dx = dir === 'back' || dir === 'up' ? -46 : dir === 'jump' ? 0 : 46, dy = dir === 'jump' ? 9 : 0, sp = feel('pane', dir === 'jump' ? 0 : 1.2) /* thrown in: it arrives moving and settles past its place */
    for (const a of inner.getAnimations()) a.cancel()
    inner.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: sp.duration, easing: sp.easing }) /* a jump (the address, a place down the side) just rises softly */
    inner.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 190, easing: 'cubic-bezier(.3,.7,.4,1)' })
    F.crumbIn = Math.sign(dx || 1) * 14 /* the address's last step slides in the same way (address() draws it next) */
  }
  const step = d => { const from = d < 0 ? F.back : F.fwd, to = d < 0 ? F.fwd : F.back; if (!from.length) return; to.push(keyOf(F.cur)); F.dir = d < 0 ? 'back' : 'in'; go(asTarget(from.pop()), { push: false }) }
  const goUp = () => { const u = F.cur?.up; if (u) { F.dir = 'up'; go(asTarget(u), { select: F.cur.kind !== 'place' ? F.cur.path : null }) } }
  const refresh = () => { if (F.cur) go(asTarget(keyOf(F.cur)), { push: false, quiet: true }) }

  // ---- the address: steps to click, or a box to type in
  function address() {
    const c = F.cur, steps = c?.crumbs ?? (c ? [{ name: c.kind === 'missing' || c.kind === 'error' ? c.path : c.name ?? c.path, path: keyOf(c) }] : []) /* a place that is not there: its whole path, as typed */
    /* each step a chip; a long path folds its middle steps into one "…" chip (a list of them, to jump to any), keeping where it starts
       (This PC, the drive) and the last steps; folded further while it still does not fit */
    const chip = (s, i) => el('button', { type: 'button', class: 'fw-crumb' + (i === steps.length - 1 ? ' here' : ''), title: s.path === 'this-pc' ? 'This PC' : s.path, onclick: e => { e.stopPropagation(); go(asTarget(s.path)) } }, s.name)
    const sep = () => el('i', { class: 'fw-sep', 'aria-hidden': 'true' }, ico('M6 3.5l4.5 4.5L6 12.5'))
    const draw = (keepA, keepB) => {
      const fold = steps.length > keepA + keepB + 1 ? steps.slice(keepA, steps.length - keepB) : []
      const more = fold.length ? el('button', { type: 'button', class: 'fw-cmore', title: fold.map(f => f.name).join(' › '), 'aria-label': 'More of the path: ' + fold.map(f => f.name).join(', '), onclick: e => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); menuShow(fold.map(f => ({ text: f.name, own: 'go', path: f.path, icon: null }) ).reverse(), r.left, r.bottom + 6, 0, []) } }, '…') : null
      const list = fold.length ? [...steps.slice(0, keepA).map((s, i) => [i ? sep() : null, chip(s, i)]), [sep(), more], ...steps.slice(steps.length - keepB).map((s, j) => [sep(), chip(s, steps.length - keepB + j)])] : steps.map((s, i) => [i ? sep() : null, chip(s, i)])
      put(crumbs, ...list.flat())
    }
    draw(steps.length, 0)
    if (steps.length > 4) requestAnimationFrame(() => { if (crumbs.scrollWidth > crumbs.clientWidth + 1) { draw(2, 2); if (crumbs.scrollWidth > crumbs.clientWidth + 1) draw(1, 1) } crumbs.scrollLeft = crumbs.scrollWidth }); else requestAnimationFrame(() => { crumbs.scrollLeft = crumbs.scrollWidth })
    if (F.crumbIn && !calm()) { const sp = feel('pane', 1); crumbs.lastElementChild?.animate([{ opacity: 0, translate: F.crumbIn + 'px 0' }, { opacity: 1, translate: '0 0' }], { duration: sp.duration, easing: sp.easing, delay: 30, fill: 'backwards' }) } F.crumbIn = 0
    backB.disabled = !F.back.length; fwdB.disabled = !F.fwd.length; upB.disabled = !c?.up
    frame?.title(steps.at(-1)?.name ?? '') /* its window's title: the place it shows, as Explorer's */
    find.placeholder = !c ? 'Search' : searchable() ? (scopeIn() ? 'Search ' + (steps.at(-1)?.name ?? 'here') : 'Search this PC') : 'Filter ' + (steps.at(-1)?.name ?? 'here')
    find.setAttribute('aria-label', find.placeholder)
  }
  /* the address folds again when its box changes size (a window made narrower or wider, the search box growing) */
  let foldW = 0; new ResizeObserver(() => { const w = Math.round(where.clientWidth); if (w && Math.abs(w - foldW) > 8 && F.cur && !typed.matches(':focus')) { foldW = w; requestAnimationFrame(() => { F.crumbIn = 0; address() }) } }).observe(where)
  function editAddress() { const c = F.cur; typed.value = !c ? '' : c.kind === 'place' ? PLACE_NAME[c.place] ?? c.path : c.path; crumbs.hidden = true; typed.hidden = false; typed.focus(); typed.select() }
  const endAddress = () => { typed.hidden = true; crumbs.hidden = false }
  typed.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); const v = typed.value.trim(), p = Object.entries(PLACE_NAME).find(([, n]) => n.toLowerCase() === v.toLowerCase()); endAddress(); if (v) go(p ? { place: p[0] } : { path: v }); scroller.focus() }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endAddress(); scroller.focus() }
  })
  typed.addEventListener('blur', () => setTimeout(() => { if (document.hasFocus() && document.activeElement !== typed) endAddress() }, 120)) /* switching to another app and back keeps what you typed */

  // ---- what is shown: filtered, sorted, hidden files on or off; Home and This PC keep their groups
  const grouped = () => !F.search && F.cur?.kind === 'place' && (F.cur.place === 'home' || F.cur.place === 'this-pc')
  const GROUPS = { folders: 'Your folders', quick: 'Quick access', recent: 'Recent files', drives: 'Drives and devices' }
  function arrange() {
    if (F.search) { let l = F.search.items.filter(i => F.hidden || !i.hidden); if (F.search.sorted) { const by = F.by, k = by === 'at' ? (a, b) => a.at - b.at : by === 'size' ? (a, b) => a.size - b.size : by === 'where' ? (a, b) => sorter.compare(a.where ?? '', b.where ?? '') : () => 0; l = [...l].sort((a, b) => (F.down ? -1 : 1) * (k(a, b) || sorter.compare(a.name, b.name))) } F.shown = l; return } /* results stay in the order of how well they match, unless a column is clicked */
    const q = F.filter.trim().toLowerCase(); let l = F.items.filter(i => (F.hidden || !i.hidden) && (!q || i.name.toLowerCase().includes(q)))
    if (grouped() && F.cur.place === 'home' && F.places?.drives?.length && !q) { const have = new Set(l.map(i => i.path.toLowerCase())); l = l.concat(F.places.drives.filter(x => !have.has(String(x.path).toLowerCase())).map(x => ({ ...x, dir: true, group: 'drives', type: x.type ?? 'Drive' }))) } /* Home ends with the drives and how full each is */
    if (!grouped()) {
      const by = F.by, k = by === 'at' ? (a, b) => a.at - b.at : by === 'size' ? (a, b) => a.size - b.size : by === 'type' ? (a, b) => sorter.compare(a.type ?? '', b.type ?? '') : by === 'from' ? (a, b) => sorter.compare(a.from ?? '', b.from ?? '') : () => 0
      l.sort((a, b) => (b.dir - a.dir) || (F.down ? -1 : 1) * (k(a, b) || sorter.compare(a.name, b.name)))
    }
    F.shown = l
  }
  const groupOf = i => F.cur?.place === 'this-pc' ? (i.drive || i.device ? 'drives' : 'folders') : i.group ?? (i.drive ? 'drives' : 'folders')

  // ---- drawing: only the rows on screen exist (a folder of 2,000 files scrolls as lightly as one of 20)
  const drawn = new Map(), DATES = it => it.at ? stamp.format(new Date(it.at)) : ''
  const RH = () => F.view === 'icons' ? TH : F.view === 'details' ? ROWD : ROW /* a row's height (a tile's, in icons) */
  const PER = () => F.view === 'icons' && !grouped() ? Math.max(1, Math.floor(((scroller.clientWidth || 800) - 12) / TW)) : 1 /* tiles to a row */
  /* when, said the short way: "Just now", "12 min ago", "3 h ago", "Yesterday", "Tue", then the date */
  const ago = at => { if (!at) return ''; const d = Date.now() - at, m = 60000, h = 60 * m; if (d < m) return 'Just now'; if (d < h) return Math.round(d / m) + ' min ago'; if (d < 20 * h) return Math.round(d / h) + ' h ago'; const a = new Date(at), y = new Date(); y.setHours(0, 0, 0, 0); if (at >= y - 864e5) return 'Yesterday'; if (d < 6 * 864e5) return a.toLocaleDateString([], { weekday: 'long' }); return a.toLocaleDateString([], { day: 'numeric', month: 'short', ...(a.getFullYear() !== y.getFullYear() ? { year: 'numeric' } : {}) }) }
  /* where a file is, said the short way: from your own folder ("Downloads", "Pictures › Screenshots"), else its folder and drive */
  const shortWhere = w => { if (!w) return ''; const home = F.places?.home ?? ''; if (home && w.toLowerCase().startsWith(home.toLowerCase() + '\\')) { const p = w.slice(home.length + 1).split('\\'); return p.length > 2 ? p[0] + ' › … › ' + p.at(-1) : p.join(' › ') } if (home && w.toLowerCase() === home.toLowerCase()) return 'Your folder'; const p = w.split('\\').filter(Boolean); return p.length > 1 ? p.at(-1) + ' · ' + p[0] : p[0] ?? w }
  const sig = it => [it.name, it.size, it.at, it.dir, it.hidden, it.system, it.type, it.where, it.line, it.from].join('\u0001') /* a file as a row shows it */
  function cols() {
    const c = F.cur, bin = c?.place === 'recycle-bin'
    if (F.search) return [['name', 'Name'], ['where', F.search.inside ? 'Where, and the line' : 'Where'], ['at', 'Changed'], ['size', 'Size']]
    return bin ? [['name', 'Name'], ['from', 'Where it was'], ['at', 'Deleted'], ['size', 'Size']] : c?.place === 'this-pc' ? [['name', 'Name'], ['type', 'Kind'], ['size', 'Space']] : [['name', 'Name'], ['at', 'Changed'], ['type', 'Kind'], ['size', 'Size']]
  }
  function header() {
    const c = F.cur; win.dataset.cols = F.search ? 'search' : c?.place === 'recycle-bin' ? 'bin' : 'plain'; head.hidden = F.view === 'icons' || grouped() || !F.search && (c?.kind === 'missing' || c?.kind === 'error' || (c?.kind === 'place' && c.files === false) || !!c?.error) || F.search && !F.shown.length; if (head.hidden) return
    head.className = 'fw-head c' + cols().length
    head.replaceChildren(...cols().map(([k, n]) => el('button', { type: 'button', class: 'fw-h' + (F.by === k ? ' on' : ''), 'aria-sort': F.by === k ? (F.down ? 'descending' : 'ascending') : 'none', onclick: () => sortBy(k) }, n, F.by === k ? el('i', { 'aria-hidden': 'true' }, F.down ? '▾' : '▴') : null)))
  }
  function sortBy(k) { if (F.search) F.search.sorted = true; if (F.by === k) F.down = !F.down; else { F.by = k; F.down = k === 'at' || k === 'size' } save(); arrange(); paint(true); toolbar() }
  function paint(all) {
    if (!F.open || !F.cur) return
    win.classList.toggle('fw-icons', F.view === 'icons'); win.classList.toggle('fw-grouped', grouped()); header()
    const c = F.cur, empty = !F.shown.length; win.classList.toggle('fw-searching', !!F.search)
    say0.hidden = F.search ? !empty || F.search.streaming && !F.search.done && !F.search.long : !(c.kind === 'missing' || c.kind === 'error' || c.kind === 'place' && c.files === false || c.error || empty)
    if (!say0.hidden) sayWhy(); scroller.hidden = !F.search && (c.kind === 'missing' || c.kind === 'error' || (c.kind === 'place' && c.files === false))
    if (grouped()) return paintGroups(all)
    F.groupsIn = ''; if (inner.classList.contains('groups')) { inner.classList.remove('groups'); inner.replaceChildren(); drawn.clear() } /* from Home or This PC's groups to a plain list */
    win.dataset.view = F.view; const n = F.shown.length, per = PER(), rh = RH()
    inner.style.height = Math.ceil(n / per) * rh + 8 + 'px'
    const top = scroller.scrollTop, hgt = scroller.clientHeight || 600, a = Math.max(0, Math.floor(top / rh) - 4) * per, b = Math.min(n, (Math.ceil((top + hgt) / rh) + 4) * per)
    const keepSet = new Set()
    const fresh = []
    const vk = [F.view, F.search?.q ?? '', !!F.search?.inside, keyOf(c)].join('|') /* what a row's insides depend on, besides its file */
    for (let i = a; i < b; i++) {
      const it = F.shown[i]; keepSet.add(it.path); let e = drawn.get(it.path); const was = e ? +e.dataset.i : -1
      if (!e || e.it !== it && sig(e.it) !== sig(it) || all && e.vk !== vk || e.classList.contains('renaming') && F.renaming?.it.path !== it.path) { const old = e; e = item(it); e.vk = vk; drawn.set(it.path, e); if (old) { phys.adopt(old, e); old.replaceWith(e) } else inner.append(e); fresh.push([e, i]) } else e.it = it /* the same file, unchanged: the row stays (and keeps whatever motion it is in) */
      dress(e, i); e.style.transform = F.view === 'icons' ? `translate(${(i % per) * TW + 6}px,${Math.floor(i / per) * TH + 4}px)` : `translateY(${i * rh + 2}px)`
      if (was >= 0 && was !== i && Math.abs(was - i) <= 6 * per && !calm()) { const s = e.__sp, dx = per > 1 ? ((was % per) - (i % per)) * TW : 0, dy = (Math.floor(was / per) - Math.floor(i / per)) * rh; phys.push(e, { at: [(s?.x.x ?? 0) + dx, (s?.y.x ?? 0) + dy], x: 0, y: 0, k: 330, d: 25 }) } /* moved up or down the list (one before it left, a sort, a filter): it glides there */
    }
    for (const [p, e] of drawn) if (!keepSet.has(p)) { e.remove(); drawn.delete(p) }
    if (F.stagger) { F.stagger = false; let n = 0; for (const [e] of fresh.sort((x, y) => x[1] - y[1])) { e.style.setProperty('--i', Math.min(16, n++)); e.classList.add('arrive') } } /* results come in with a soft stagger, top to bottom */
    if (F.arrive.size) { const l = [...F.arrive]; F.arrive.clear(); l.forEach((p, n) => p.toLowerCase() === F.renamed?.toLowerCase() ? renamedIn(drawn.get(p)) : landIn(drawn.get(p), .55, n)); F.renamed = null } /* new here: they drop in, gently */
    pics()
  }
  function paintGroups() {
    for (const [, e] of drawn) e.remove(); drawn.clear(); inner.classList.add('groups'); inner.style.height = ''
    const home = F.cur.place === 'home', order = home ? ['folders', 'quick', 'recent', 'drives'] : ['folders', 'drives']
    const heads = { ...GROUPS, drives: home ? 'Drives' : GROUPS.drives }, more = { recent: 'Opened lately, newest first' }
    let n = 0
    put(inner, ...order.map(g => {
      const l = F.shown.filter(i => groupOf(i) === g); if (!l.length) return null
      return el('div', { class: 'fw-group ' + g + (g === 'drives' ? ' drives' : '') }, el('h3', {}, heads[g]), more[g] ? el('small', { class: 'fw-gh' }, more[g]) : null, el('div', { class: 'fw-gl' }, ...l.map(it => { const e = item(it); drawn.set(it.path, e); dress(e, F.shown.indexOf(it)); e.style.setProperty('--i', Math.min(18, n++)); return e })))
    }).filter(Boolean))
    if (!calm() && F.groupsIn !== keyOf(F.cur)) { for (const e of inner.querySelectorAll('.fw-it')) e.classList.add('arrive') } F.groupsIn = keyOf(F.cur) /* coming to Home or This PC: its cards rise in, one after another */
    pics(); if (home || F.cur.place === 'this-pc') peekFolders()
  }
  /* a file's or folder's picture until (and unless) Windows has a better one: our own drawing for its kind; a folder our glass folder in
     its colour (your own folders each in theirs, with a glyph) */
  function icon(it, cls = '') {
    const small = F.view === 'list' && !grouped() && !cls, fil = !it.dir
    const ic = el('span', { class: 'fw-ic' + (fil ? ' ' + fileIconClass(it, small) : ' dir') + (it.drive ? ' drv' : '') + (it.device ? ' dev ' + (it.device.kind ?? '') : '') + (cls ? ' ' + cls : ''), 'data-k': fil ? kindOf(it) : null, 'data-x': fil && !small ? badgeOf(it) || null : null })
    if (it.dir && !it.drive && !it.device) { const k = folderKind(it); if (k !== 'plain') ic.style.cssText = folderVars(k) }
    return ic
  }
  function item(it) {
    const ic = icon(it), name = el('b', { class: 'fw-n', title: it.name }, F.search ? marked(it.name) : it.name), k = kindOf(it)
    const kids = [ic, name], kind = () => el('span', { class: 'fw-c fw-kind', title: it.type ?? '' }, it.type ?? '') /* its dot takes its kind's colour from the row's data-k (filesart.js rules) */
    if (it.device) kids.push(el('small', { class: 'fw-free' }, it.type ?? 'Phone or camera'), el('small', { class: 'fw-sub' }, 'Open it to copy photos and videos off'))
    else if (F.search && F.view !== 'icons') { const w = near(it.where); kids.push(el('span', { class: 'fw-c fw-wh', title: it.line ? it.line : it.where ?? '' }, it.line ? el('q', {}, it.line) : w), el('span', { class: 'fw-c' }, DATES(it)), el('span', { class: 'fw-c r' }, it.dir ? '' : size(it.size))) }
    else if (F.search) kids.push(el('small', { class: 'fw-sub', title: it.where ?? '' }, near(it.where)))
    else if (it.drive) { const d = it.drive, used = d.total ? 1 - d.free / d.total : 0; kids.push(el('span', { class: 'fw-space' + (used > .9 ? ' full' : used > .75 ? ' warm' : ''), style: `--u:${used.toFixed(3)}` }, el('i', { style: `width:${Math.round(used * 100)}%` })), el('small', { class: 'fw-free' }, d.ready ? size(d.free) + ' free of ' + size(d.total) : 'Not ready'), d.ready && d.total ? el('small', { class: 'fw-pct' }, Math.round(used * 100) + '%') : null) }
    else if (grouped()) return card(it, kids)
    else if (F.view !== 'icons') {
      if (F.cur?.place === 'recycle-bin') kids.push(el('span', { class: 'fw-c', title: it.from ?? '' }, it.from ?? ''), el('span', { class: 'fw-c' }, DATES(it)), el('span', { class: 'fw-c r' }, it.dir ? '' : size(it.size)))
      else kids.push(el('span', { class: 'fw-c' }, DATES(it)), kind(), el('span', { class: 'fw-c r' }, it.dir ? '' : size(it.size)))
    } else kids.push(el('small', { class: 'fw-sub' }, it.dir ? (it.type === 'File folder' ? 'Folder' : it.type ?? '') : size(it.size)))
    const e = el('div', { class: 'fw-it', role: 'option', 'data-path': it.path, 'data-k': k }, ...kids); e.it = it; if (it.dir && !it.drive && !it.device && folderKind(it) !== 'plain') e.style.setProperty('--tc', folderColor(folderKind(it)))
    return e
  }
  /* Home and This PC: each thing a card. Your folders: rich cards (their colour, a swirl of their own, how many things are in them and
     the size of their files, a peek of their newest pictures: files.peek, after the cards are drawn); Quick access: smaller pins; a recent
     file: its picture, its name, where it is said shortly, when, and its kind's colour; drives: a usage bar */
  function card(it, kids) {
    const g = groupOf(it), e = el('div', { class: 'fw-it fw-card-' + g, role: 'option', 'data-path': it.path, 'data-k': kindOf(it) }); e.it = it
    if (g === 'recent') { e.style.setProperty('--tc', kindColor(kindOf(it))); e.append(...kids, el('small', { class: 'fw-sub', title: it.where ?? '' }, shortWhere(it.where)), el('small', { class: 'fw-when' }, ago(it.at)), el('i', { class: 'fw-tag' }, kindName(kindOf(it)))); return e }
    if (g === 'quick') { e.append(...kids, el('small', { class: 'fw-sub', title: it.path }, shortWhere(it.path.replace(/\\[^\\]+\\?$/, '')) || it.type || '')); return e }
    const fk = folderKind(it), i = F.shown.indexOf(it); e.style.setProperty('--tc', folderColor(fk))
    e.dataset.n = i; if (F.sw) e.style.setProperty('--sw', `url("${F.sw[i % 6]}")`) /* its own swirl (painted in marbleUp) */
    const pk = F.peekd.get(it.path.toLowerCase())
    e.append(...kids, el('small', { class: 'fw-sub' }, peekWords(pk) || (F.cur?.place === 'this-pc' ? 'Folder' : 'Your folder')), el('span', { class: 'fw-peek', 'aria-hidden': 'true' }, ...peekPics(pk)))
    return e
  }
  const peekWords = pk => !pk || pk.error || pk.missing ? '' : (pk.count === 0 ? 'Empty' : (pk.more ? 'Over ' : '') + pk.count.toLocaleString() + (pk.count === 1 ? ' item' : ' items') + (pk.bytes ? ' · ' + size(pk.bytes) : ''))
  /* its newest files, as small tiles: their pictures where Windows has them, else our drawing for their kind */
  function peekPics(pk) {
    return (pk?.newest ?? []).slice(0, 3).map(f => { const img = F.pics.get('96|' + f.path), t = el('i', { class: 'fw-pk' + (img ? ' pic' : ''), title: f.name, 'data-path': f.path, style: `background-image:url("${img || fileIcon(f)}")` }); return t })
  }
  async function peekFolders() {
    const want = F.shown.filter(i => groupOf(i) === 'folders' && i.dir && !i.drive && !i.device && !F.peekd.has(i.path.toLowerCase())).map(i => i.path); if (!want.length) return
    const r = await ask('files.peek', { paths: want }); if (!r.ok || !Array.isArray(r.data)) { for (const p of want) F.peekd.set(p.toLowerCase(), { error: true }); return }
    const thumbs = []
    for (const pk of r.data) {
      F.peekd.set(String(pk.path).toLowerCase(), pk); const e = drawn.get(pk.path); if (!e?.isConnected) continue
      const sub = e.querySelector('.fw-sub'), w = peekWords(pk); if (sub && w) sub.textContent = w
      const box = e.querySelector('.fw-peek'); if (box) { box.replaceChildren(...peekPics(pk)); if (!calm()) [...box.children].forEach((t, n) => t.animate([{ opacity: 0, translate: '0 6px', scale: '.9' }, { opacity: 1, translate: '0 0', scale: '1' }], { duration: 420, delay: 60 + n * 50, easing: feel('key').easing, fill: 'backwards' })) }
      for (const f of pk.newest ?? []) if (wantsPic(f) && !F.pics.has('96|' + f.path) && !F.want.has('96|' + f.path)) { F.want.add('96|' + f.path); thumbs.push(f.path) }
    }
    if (thumbs.length) ask('files.thumbs', { paths: thumbs, size: 96 })
  }
  function dress(e, i) {
    const it = e.it; e.dataset.i = i; const on = F.sel.has(it.path); e.classList.toggle('sel', on); e.setAttribute('aria-selected', on ? 'true' : 'false'); e.classList.toggle('at', i === F.at)
    e.classList.toggle('ghost', !!it.hidden); e.classList.toggle('sysf', !!it.system); /* found in Windows' or an app's own folders: shown last, quieter */ e.classList.toggle('cut', F.clip.cut && F.clip.items.some(p => p.toLowerCase() === it.path.toLowerCase()))
    const ic = e.firstChild, img = it.dir && !it.drive && !it.device ? null : F.pics.get(picKey(it)); if (img && ic.dataset.img !== img) { ic.dataset.img = img; ic.style.backgroundImage = `url("${img}")`; ic.classList.add('pic') } else if (it.dir && ic.dataset.img) { delete ic.dataset.img; ic.style.backgroundImage = ''; ic.classList.remove('pic') } /* a folder is always our own glass (fileswin.css), never Windows' picture */
  }

  // ---- pictures: asked for as rows come on screen, a few at a time
  const picSize = () => F.view === 'icons' || grouped() ? 96 : F.view === 'details' ? 64 : 32, picKey = it => picSize() + '|' + it.path
  let picT = 0
  function pics() {
    const want = []; for (const [, e] of drawn) { const it = e.it; if (it.dir ? !it.drive && !it.device : !wantsPic(it)) continue; const k = picKey(it); if (!F.pics.has(k) && !F.want.has(k)) { F.want.add(k); want.push(it.path) } } /* folders draw themselves, and so do text, code, archives and the like (filesart.js): only pictures, videos, pages, apps and drives are asked for */
    if (!want.length) return; clearTimeout(picT); const s = picSize(); picT = setTimeout(() => ask('files.thumbs', { paths: want, size: s }), 40)
  }

  // ---- the plain words for an empty, missing or refused place
  function sayWhy() {
    const c = F.cur, b = (t, f, main) => el('button', { type: 'button', class: 'btn' + (main ? ' main' : ''), onclick: f }, t)
    /* each state has its picture: a glass disc with the marble's light in it, and in it a folder (empty), a folder with a question (not
       there), a magnifier (nothing found), a lock (refused), Windows' own (a place only it shows) */
    const art = (what, pic) => el('span', { class: 'fw-sayart sa-' + what, 'aria-hidden': 'true' }, pic ?? ico(...I[what === 'find' ? 'search' : what === 'lock' ? 'eye' : 'folder']))
    if (F.search) {
      const s = F.search, q = find.value.trim()
      if (s.waiting) { say0.className = 'fw-say wait'; return say0.replaceChildren(art('find'), el('b', {}, 'Files is still reading your drives'), el('p', {}, (s.index?.count ? s.index.count.toLocaleString() + ' found so far. ' : '') + 'The results come in as soon as it has them, in a minute or two the first time, and at once after that.')) }
      if (s.error) { say0.className = 'fw-say bad'; return say0.replaceChildren(art('find'), el('b', {}, 'The search did not work'), el('p', {}, String(s.error)), el('div', { class: 'btns' }, b('Try again', () => runSearch(true), true))) }
      say0.className = 'fw-say'
      return say0.replaceChildren(art('find'), el('b', {}, 'Nothing found for \u201c' + q + '\u201d'), el('p', {}, scopeIn() ? 'Not in ' + (c.name ?? 'this folder') + ' or anything in it.' : s.inside ? 'No text file has those words in it.' : 'Not anywhere on this PC.'),
        el('div', { class: 'btns' }, scopeIn() ? b('Search everywhere', () => { F.wide = true; runSearch(true) }, true) : null, !s.inside ? b('Look inside files', () => { F.inside = true; runSearch(true) }, !scopeIn()) : null, F.sk || F.sd ? b('Without the filters', () => { F.sk = F.sd = ''; runSearch(true) }) : null, b('Clear the search', () => { clearFind(); scroller.focus() })))
    }
    if (c.kind === 'missing') { say0.className = 'fw-say bad'; return say0.replaceChildren(art('gone', icon({ dir: true, name: '' }, 'big')), el('b', {}, 'That folder is not there'), el('p', {}, c.path + ' may have been moved, renamed or deleted.'), el('div', { class: 'btns' }, c.near ? b('Go to ' + c.near, () => go({ path: c.near }), true) : null, b('This PC', () => go({ place: 'this-pc' }), !c.near), b('Try again', () => go({ path: c.path }, { push: false })))) }
    if (c.kind === 'error') { say0.className = 'fw-say bad'; return say0.replaceChildren(art('gone', icon({ dir: true, name: '' }, 'big')), el('b', {}, 'Files could not open that'), el('p', {}, String(c.error ?? '')), el('div', { class: 'btns' }, b('Try again', () => go(asTarget(c.path), { push: false }), true), b('Home', () => go({ place: 'home' })))) }
    if (c.kind === 'place' && c.files === false) { say0.className = 'fw-say'; return say0.replaceChildren(art('pc', ico(...I.pc)), el('b', {}, c.name || 'One of Windows\' own places'), el('p', {}, 'This is one of Windows\' own windows, so Windows shows it.'), el('div', { class: 'btns' }, b('Open it', () => ask('files.open', { path: c.path, from: 'files' }), true))) }
    if (c.error) { say0.className = 'fw-say bad'; return say0.replaceChildren(art('lock', ico('M4.5 7.5h7v6h-7z', 'M6 7.5V5.5a2 2 0 0 1 4 0v2')), el('b', {}, 'You cannot look in here'), el('p', {}, c.error)) }
    say0.className = 'fw-say'
    const none = !F.filter && c.place !== 'recycle-bin' && !F.items.length && real()
    say0.replaceChildren(art(F.filter ? 'find' : 'empty', F.filter ? null : c.place === 'recycle-bin' ? ico(...I.bin) : icon({ dir: true, name: c.name ?? '' }, 'big')), el('b', {}, F.filter ? 'Nothing here matches "' + F.filter + '"' : c.place === 'recycle-bin' ? 'The Recycle Bin is empty' : 'This folder is empty'), el('p', {}, F.filter ? 'Clear the filter to see everything.' : c.place === 'recycle-bin' ? 'Things you delete wait here until you empty it.' : F.items.length ? 'Everything here is hidden. Show hidden files to see it.' : 'Paste here, or make a new folder.'), none ? el('div', { class: 'btns' }, b('New folder', () => newFolder(), true), F.clip.count ? b('Paste', () => paste()) : null) : null)
  }

  // ---- the line at the bottom
  function status() {
    const c = F.cur; if (!c) return; const n = F.shown.length, s = picked(), bytes = s.reduce((a, i) => a + (i.dir ? 0 : i.size || 0), 0)
    if (F.search) { const r = F.search, tot = Math.max(r.total ?? 0, n); count.textContent = (r.streaming && !r.done ? 'Looking' + (r.inside ? ' inside files' : '') + '… ' + n.toLocaleString() + ' found' + (r.scanned ? ' in ' + r.scanned.toLocaleString() + ' checked' : '') : (tot === 1 ? '1 found' : tot.toLocaleString() + ' found') + (tot > n ? ', the best ' + n.toLocaleString() + ' shown' : '') + (r.ms != null ? ' in ' + (r.ms < 1 ? 'under 1' : r.ms.toLocaleString()) + ' ms' : '')) + (scopeIn() ? ' · in ' + (c.name ?? 'this folder') : ' · this PC') + (s.length ? ' · ' + s.length.toLocaleString() + ' picked' + (bytes ? ' · ' + size(bytes) : '') : ''); pvShow(); return }
    count.textContent = (n === 1 ? '1 item' : n.toLocaleString() + ' items') + (s.length ? ' · ' + s.length.toLocaleString() + ' picked' + (bytes ? ' · ' + size(bytes) : '') : '') + (c.place === 'recycle-bin' && c.total ? ' · ' + size(c.total) + ' in all' : '') + (c.cut ? ' · only the first 50,000 are shown' : ''); pvShow()
  }

  // ---- the tools along the top: what makes sense here
  const picked = () => F.shown.filter(i => F.sel.has(i.path)), real = () => F.cur?.kind === 'folder', inBin = () => F.cur?.place === 'recycle-bin'
  /* the tools say what can be done here: the place's own (New folder, Paste; Restore all; Import photos) always; what acts on the picked
     ones (Cut, Copy, Rename, Delete...) only while something is picked, gathered behind a chip that says how many, and springing in when
     the first is picked; Undo and More; then sorting and the view as two small segmented switches, and hidden files */
  const SORTN = { name: 'Name', at: 'Date', type: 'Kind', size: 'Size', where: 'Where', from: 'From' }
  function toolbar() {
    const s = picked(), one = s.length === 1 ? s[0] : null, t = (n, i, f, o = {}) => { const b = btn(n, i, f, { text: true, ...o }); b.disabled = !!o.off; return b }
    const gap = () => el('i', { class: 'fw-gap' }), grow = () => el('i', { class: 'fw-grow' })
    const seg = (label, opts, cls) => el('div', { class: 'fw-seg ' + cls, role: 'group', 'aria-label': label }, ...opts)
    const sortB = seg('Sort by', cols().map(([k, n]) => { const on = F.by === k, b = el('button', { type: 'button', class: 'fw-b fw-sg' + (on ? ' on' : ''), title: 'Sort by ' + n.toLowerCase() + (on ? (F.down ? ', highest first' : ', lowest first') + ' (again to turn it round)' : ''), 'aria-label': 'Sort by ' + n, 'aria-pressed': String(on), onclick: e => { e.stopPropagation(); sortBy(k) } }, el('span', {}, SORTN[k] ?? n), on ? ico(...I[F.down ? 'desc' : 'asc']) : null); return b }), 'fw-sorts')
    const vb = (v, n, i, tip) => el('button', { type: 'button', class: 'fw-b fw-sg' + (F.view === v ? ' on' : ''), title: tip, 'aria-label': n, 'aria-pressed': String(F.view === v), onclick: e => { e.stopPropagation(); setView(v) } }, ico(...I[i]), el('span', { class: 'fw-sr' }, n))
    const viewB = grouped() ? null : seg('View', [vb('icons', 'Icons', 'tiles', 'Icons: big pictures'), vb('list', 'List', 'list', 'List: name, date, kind and size'), vb('details', 'Details', 'rows', 'Details: bigger pictures, the kind under each name')], 'fw-views')
    const hidB = el('button', { type: 'button', class: 'fw-b fw-hid' + (F.hidden ? ' on' : ''), title: F.hidden ? 'Hide hidden files' : 'Show hidden files', 'aria-label': F.hidden ? 'Hide hidden' : 'Show hidden', 'aria-pressed': String(F.hidden), onclick: e => { e.stopPropagation(); F.hidden = !F.hidden; save(); arrange(); paint(true); status(); toolbar() } }, ico(...I.eye), el('span', {}, 'Hidden'))
    pvB.classList.toggle('on', F.pv); pvB.setAttribute('aria-pressed', String(F.pv))
    const selc = () => el('span', { class: 'fw-selc' }, el('b', {}, s.length.toLocaleString()), el('span', {}, ' picked'), el('button', { type: 'button', class: 'fw-selx', title: 'Pick none (Esc)', 'aria-label': 'Pick none', onclick: e => { e.stopPropagation(); F.sel.clear(); F.at = -1; for (const [, x] of drawn) dress(x, +x.dataset.i); status(); toolbar() } }, ico(...I.close)))
    const selg = (...kids) => s.length ? el('div', { class: 'fw-selg' }, selc(), ...kids) : null
    const undoB = () => t(UNDO[F.undoWhat] ?? 'Undo', 'undo', () => undo(), { off: !F.undo, keys: 'Ctrl+Z' }), moreB = () => t('More', 'more', e => menuFor(s, e))
    let row
    if (F.search) row = [selg(t('Open', 'fwd', () => openIt(one), { off: !one }), t('Open file location', 'locate', () => locate(one), { off: !one }), gap(), t('Cut', 'cut', () => clip('cut'), { keys: 'Ctrl+X' }), t('Copy', 'copy', () => clip('copy'), { keys: 'Ctrl+C' }), t('Rename', 'rename', () => rename(one), { off: !one, keys: 'F2' }), t('Delete', 'bin', () => remove(s, false), { keys: 'Delete', cls: 'danger' })),
      grow(), undoB(), moreB(), gap(), sortB, viewB, hidB]
    else if (F.cur?.kind === 'device' || F.cur?.place === 'this-pc' && one?.device) row = [t('Open', 'fwd', () => openIt(one), { off: !one }), t('Copy', 'copy', () => clip('copy'), { off: !s.length || !!one?.device, keys: 'Ctrl+C' }), t(s.length && F.cur?.kind === 'device' ? 'Import picked' : 'Import photos', 'camera', () => importPhotos(s), { off: F.cur?.kind !== 'device' && !one?.device || importing(), cls: 'main' }), grow(), F.cur?.kind === 'device' ? sortB : null, viewB]
    else if (inBin()) row = [t('Restore', 'restore', () => restore(s), { off: !s.length }), t('Restore all', 'restore', () => restore(F.shown), { off: !F.shown.length }), t('Delete for good', 'bin', () => remove(s, true), { off: !s.length }), gap(), t('Empty Recycle Bin', 'bin', () => emptyBin(), { off: !F.items.length, cls: 'danger' }), grow(), sortB, viewB]
    else if (!real() && F.cur?.kind !== 'zip') row = [selg(t('Open', 'fwd', () => openIt(one), { off: !one }), t('Copy', 'copy', () => clip('copy'), { off: s.some(i => i.drive) })), grow(), viewB, hidB]
    else if (F.cur?.kind === 'zip') row = [t('Extract all', 'zip', () => job({ op: 'unzip', path: zipOf(F.cur.path) }), { cls: 'main' }), selg(t('Copy', 'copy', () => clip('copy'))), grow(), sortB, viewB]
    else row = [t('New folder', 'newdir', () => newFolder(), { keys: 'Ctrl+Shift+N', cls: 'main' }), t('Paste', 'paste', () => paste(), { off: !F.clip.count, keys: 'Ctrl+V' }),
      selg(t('Cut', 'cut', () => clip('cut'), { keys: 'Ctrl+X' }), t('Copy', 'copy', () => clip('copy'), { keys: 'Ctrl+C' }), t('Rename', 'rename', () => rename(one), { off: !one, keys: 'F2' }), t('Delete', 'bin', () => remove(s, false), { keys: 'Delete', cls: 'danger' }), gap(), t('Zip', 'zip', () => job({ op: 'zip', items: s.map(i => i.path) })), one?.zip ? t('Extract', 'zip', () => job({ op: 'unzip', path: one.path })) : null),
      grow(), undoB(), moreB(), gap(), sortB, viewB, hidB]
    put(tools, ...row)
    const g = tools.querySelector('.fw-selg'), had = F.selShown; F.selShown = !!g
    if (g && !had && !calm()) { const sp = feel('key'); g.animate([{ opacity: 0, translate: '-10px 0', scale: '.96' }, { opacity: 1, translate: '0 0', scale: '1' }], { duration: sp.duration, easing: sp.easing }); [...g.children].forEach((k, i) => k.animate([{ opacity: 0, translate: '0 5px' }, { opacity: 1, translate: '0 0' }], { duration: 300, delay: 30 + i * 22, easing: 'cubic-bezier(.2,.8,.3,1.15)', fill: 'backwards' })) } /* the first pick: the picked ones' tools spring in, one after another */
  }
  function setView(v) { if (F.view === v) return; F.view = v; save(); F.want.clear(); paint(true); toolbar() }
  const zipOf = p => p.slice(0, p.toLowerCase().indexOf('.zip') + 4)

  // ---- the places down the side
  async function sides() { const r = await ask('files.places'); if (r.ok) { const first = !F.places; paintSides(F.places = r.data); if (first && F.cur?.place === 'home' && grouped()) { arrange(); paint(true) } } } /* Home's drives come with the side's list */
  /* the side drawn again with something new or gone (a phone plugged in or out, a drive): what stays glides to its new place on a spring,
     a new heading fades in, and a new place drops in from a little above and lands with a soft thump that nudges its neighbours
     (refinement pass 4). The first drawing, and Less motion: it is simply there */
  function paintSides(d) {
    const had = !calm() && side.querySelector('.fw-p') ? new Map([...side.querySelectorAll('.fw-p,h4')].map(n => [n.dataset.key?.toLowerCase() ?? 'h:' + n.textContent, n.offsetTop])) : null
    paintSide(d); if (!had) return
    let landed = null
    for (const n of side.querySelectorAll('.fw-p,h4')) {
      const k = n.dataset.key?.toLowerCase() ?? 'h:' + n.textContent, o = had.get(k)
      if (o == null) { if (n.tagName === 'H4') n.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { ...feel('pane'), delay: 40, fill: 'backwards' }); else { n.animate([{ opacity: 0, transform: 'translateY(-18px) scale(1.03)' }, { opacity: 1, transform: 'none', offset: .5 }, { transform: 'none' }], { ...feel('drop'), delay: 60, fill: 'backwards' }); landed ??= n } continue }
      const dy = o - n.offsetTop; if (Math.abs(dy) > .5) n.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], feel('land'))
    }
    if (landed) phys.after(.16, () => { if (!landed.isConnected) return; const r = landed.getBoundingClientRect(); impact(r.left + 20, r.top + r.height / 2, .4, landed) }) /* it takes its own weight (dips, rebounds, lights) and the places round it are nudged */
  }
  function paintSide(d) {
    const p = (name, icon, target, extra, tint) => el('button', { type: 'button', class: 'fw-p', 'data-key': target.place ?? target.path, style: tint ? '--pc:' + tint : null, onclick: () => go(target) }, el('span', { class: 'fw-pi' }, ico(...I[icon])), el('span', { class: 'fw-pn' }, name), extra ?? null)
    const bar = x => { const u = 1 - x.drive.free / x.drive.total; return [el('small', { class: 'fw-pfree' }, size(x.drive.free) + ' free'), el('i', { class: 'fw-pbar' + (u > .9 ? ' full' : u > .75 ? ' warm' : '') }, el('i', { style: `width:${Math.round(u * 100)}%` }))] }
    put(side, p('Home', 'home', { place: 'home' }), p('This PC', 'pc', { place: 'this-pc' }), el('h4', {}, 'Your folders'), ...(d.mine ?? []).map(m => p(m.name, 'folder', { path: m.path }, null, folderColor(folderKind(m)))), el('h4', {}, 'Drives'),
      ...(d.drives ?? []).map(x => p(x.name, 'drive', { path: x.path }, x.drive?.total ? bar(x) : null)),
      (d.devices ?? []).length ? [el('h4', {}, 'Phones and cameras'), ...d.devices.map(x => p(x.name, x.device?.kind === 'camera' ? 'camera' : 'phone', { path: x.path }))] : null,
      el('h4', {}, 'More'), p('Recycle Bin', 'bin', { place: 'recycle-bin' }, d.bin?.items ? el('small', { class: 'fw-count-b', title: d.bin.items.toLocaleString() + (d.bin.items === 1 ? ' item' : ' items') + (d.bin.size ? ', ' + size(d.bin.size) : '') }, d.bin.items > 999 ? '999+' : d.bin.items.toLocaleString()) : null), p('Network', 'net', { place: 'network' }))
    sideMark()
  }
  /* the place you are in is lit by one glass light that glides from place to place down the side */
  const plight = el('i', { class: 'fw-plight', 'aria-hidden': 'true', hidden: true })
  function sideMark() {
    const k = keyOf(F.cur).toLowerCase(); for (const b of side.querySelectorAll('.fw-p')) b.classList.toggle('here', b.dataset.key.toLowerCase() === k)
    const h = side.querySelector('.fw-p.here'), fresh = plight.parentNode !== side; if (!h) { plight.hidden = true; return } if (fresh) side.prepend(plight)
    const from = fresh || plight.hidden ? null : plight.offsetTop, to = h.offsetTop; plight.hidden = false
    Object.assign(plight.style, { top: to + 'px', left: h.offsetLeft + 'px', width: h.offsetWidth + 'px', height: h.offsetHeight + 'px' })
    if (from != null && from !== to && !calm()) { const g = feel('glide', 0), far = Math.abs(from - to); plight.animate([{ translate: `0 ${from - to}px`, scale: `1 ${1 + Math.min(.5, far / 400)}` }, { translate: '0 0', scale: '1 1' }], { duration: g.duration + 60, easing: g.easing }) } /* stretched a little by the speed of a long glide */
  }

  // ---- picking: click, Ctrl+click, Shift+click, the keyboard
  function pick(i, how) {
    const it = F.shown[i]; if (!it) return
    if (how === 'add') { if (F.sel.has(it.path)) F.sel.delete(it.path); else F.sel.add(it.path); F.anchor = i }
    else if (how === 'focus') { F.at = i; for (const [, e] of drawn) dress(e, +e.dataset.i); return }
    else if (how === 'range') { const a = Math.max(0, F.anchor), [x, y] = a < i ? [a, i] : [i, a]; F.sel = new Set(F.shown.slice(x, y + 1).map(s => s.path)) }
    else { F.sel = new Set([it.path]); F.anchor = i }
    const had = new Set([...drawn].filter(([, e]) => e.classList.contains('sel')).map(([p]) => p))
    F.at = i; for (const [, e] of drawn) dress(e, +e.dataset.i); status(); toolbar()
    if (!calm()) for (const [p, e] of drawn) if (F.sel.has(p) && !had.has(p)) { const k = Math.min(12, Math.abs(+e.dataset.i - i)); e.animate([{ backgroundColor: 'rgba(130,180,255,.5)' }, {}], { duration: 420, delay: k * 16, easing: 'cubic-bezier(.2,.7,.3,1)' }); if (!k) phys.push(e.firstChild, { s: 1, vs: 2.2, k: 700, d: 17 }) } /* picked: it lights up and its icon pops; a range lights up from the one clicked outward */
  }
  function reveal(i) {
    if (grouped()) return drawn.get(F.shown[i]?.path)?.scrollIntoView({ block: 'nearest' })
    const per = PER(), rh = RH(), y = Math.floor(i / per) * rh
    if (y < scroller.scrollTop) scroller.scrollTop = y; else if (y + rh > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = y + rh - scroller.clientHeight + 6
    paint()
  }
  const hitOf = e => e.target.closest?.('.fw-it')
  scroller.addEventListener('scroll', () => { if (!grouped()) paint() }, { passive: true })
  scroller.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.button !== 2) return; const h = hitOf(e); if (F.renaming && !e.target.closest('.fw-ren')) endRename(true)
    if (!h) { if (!e.ctrlKey && !e.shiftKey) { F.sel.clear(); F.at = -1; for (const [, x] of drawn) dress(x, +x.dataset.i); status(); toolbar() } return }
    const i = +h.dataset.i; if (e.button === 2 && F.sel.has(F.shown[i].path)) return
    pick(i, e.ctrlKey ? 'add' : e.shiftKey ? 'range' : 'one')
  })
  // ---- drag to pick: pressed on the empty part of the files and dragged, a rectangle of glass follows the hand and picks everything it
  // touches, live; Ctrl turns what it sweeps over on or off, Shift adds to what was picked. At the top or bottom edge the list scrolls by
  // itself, faster the further past it, and the picking follows. What it touches is worked out from where each row or tile stands
  // (the list's own layout: nothing measured each frame), so a folder of 2,000 sweeps as lightly as one of 20. Pressed on a file, it is a
  // file drag as before; a right-click is left alone.
  let mq = null
  /* where every item stands in the list (x, y, w, h from the top left of its insides), for the items a box from y0 to y1 can touch */
  function mqHits(x0, y0, x1, y1) {
    const out = [], n = F.shown.length; if (!n) return out
    if (grouped()) { for (const r of mq.rects) if (r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0) out.push(r.i); return out }
    const per = PER(), rh = RH(), W = inner.clientWidth
    if (F.view === 'icons') {
      const rA = Math.max(0, Math.floor((y0 - 4) / TH)), rB = Math.min(Math.ceil(n / per) - 1, Math.floor((y1 - 4) / TH)), cA = Math.max(0, Math.floor((x0 - 6) / TW)), cB = Math.min(per - 1, Math.floor((x1 - 6) / TW))
      for (let r = rA; r <= rB; r++) for (let c = cA; c <= cB; c++) { const i = r * per + c, x = c * TW + 6, y = r * TH + 4; if (i < n && x < x1 && x + 138 > x0 && y < y1 && y + 168 > y0) out.push(i) }
      return out
    }
    if (x1 <= 8 || x0 >= W - 8) return out; const h = rh === ROWD ? 56 : rh - 2
    for (let i = Math.max(0, Math.floor((y0 - 2) / rh)); i <= Math.min(n - 1, Math.floor((y1 - 2) / rh)); i++) { const y = i * rh + 2; if (y < y1 && y + h > y0) out.push(i) }
    return out
  }
  function mqStep(now) {
    if (!mq?.on) return; const dt = Math.min(1 / 30, Math.max(0, (now - (mq.t || now)) / 1000)); mq.t = now
    const sr = scroller.getBoundingClientRect(), edge = 28, past = mq.cy < sr.top + edge ? mq.cy - (sr.top + edge) : mq.cy > sr.bottom - edge ? mq.cy - (sr.bottom - edge) : 0
    if (past) { const v = Math.sign(past) * Math.min(3200, 120 + Math.abs(past) * 22); scroller.scrollTop = Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, scroller.scrollTop + v * dt)) } /* the further past the edge, the faster */
    const top = scroller.scrollTop, cx = Math.max(0, Math.min(scroller.clientWidth, mq.cx - sr.left)), cy = Math.max(0, Math.min(scroller.scrollHeight, mq.cy - sr.top + top))
    const x0 = Math.min(mq.x0, cx), x1 = Math.max(mq.x0, cx), y0 = Math.min(mq.y0, cy), y1 = Math.max(mq.y0, cy)
    /* the box on the screen: the part of it in the list's window, placed in the view (so it is never drawn over the column heads) */
    const vr = view.getBoundingClientRect(), vt = Math.max(y0 - top, 0), vb = Math.min(y1 - top, scroller.clientHeight), ox = sr.left - vr.left, oy = sr.top - vr.top
    mq.box.style.transform = `translate(${(ox + x0).toFixed(1)}px,${(oy + vt).toFixed(1)}px)`; mq.box.style.width = Math.max(0, x1 - x0).toFixed(1) + 'px'; mq.box.style.height = Math.max(0, vb - vt).toFixed(1) + 'px'; mq.box.hidden = vb <= vt
    const hits = mqHits(x0, y0, x1, y1), key = hits.join(',')
    if (key !== mq.key) {
      mq.key = key; const sel = new Set(mq.base)
      for (const i of hits) { const p = F.shown[i].path; if (mq.how === 'toggle' && mq.base.has(p)) sel.delete(p); else sel.add(p) }
      const was = F.sel; F.sel = sel; if (hits.length && F.anchor < 0 || mq.how === 'one') F.anchor = hits[0] ?? -1
      for (const [p, e] of drawn) { dress(e, +e.dataset.i); if (!calm() && sel.has(p) && !was.has(p)) phys.push(e.firstChild, { s: 1, vs: 1.8, k: 700, d: 17 }) } /* joining: its icon pops a little */
      status(); if (!sel.size !== !was.size) toolbar() /* the tools change only when picking starts or ends; the rest when it is let go */
    }
    requestAnimationFrame(mqStep)
  }
  scroller.addEventListener('pointerdown', e => {
    if (e.button !== 0 || hitOf(e) || F.renaming || e.offsetX >= scroller.clientWidth && e.target === scroller || !F.shown.length) return /* on a file: its drag; on the scrollbar: the scrollbar's */
    const sr = scroller.getBoundingClientRect()
    mq = { id: e.pointerId, sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY, x0: e.clientX - sr.left, y0: e.clientY - sr.top + scroller.scrollTop, how: e.ctrlKey ? 'toggle' : e.shiftKey ? 'add' : 'one', base: e.ctrlKey || e.shiftKey ? new Set(F.sel) : new Set(), on: false, key: null, t: 0 }
  })
  addEventListener('pointermove', e => {
    if (!mq || e.pointerId !== mq.id) return; mq.cx = e.clientX; mq.cy = e.clientY
    if (mq.on || Math.hypot(e.clientX - mq.sx, e.clientY - mq.sy) < 5) return
    mq.on = true; try { scroller.setPointerCapture(mq.id) } catch { } /* the rest of the sweep is the list's, even past its edges */
    if (grouped()) { const sr = scroller.getBoundingClientRect(), top = scroller.scrollTop; mq.rects = [...drawn.values()].map(x => { const r = x.getBoundingClientRect(); return { i: +x.dataset.i, x: r.left - sr.left, y: r.top - sr.top + top, w: r.width, h: r.height } }) } /* Home and This PC: a few cards, measured once */
    mq.box = el('i', { class: 'fw-marq', 'aria-hidden': 'true' }); view.append(mq.box); win.classList.add('fw-marqing'); requestAnimationFrame(mqStep)
  })
  const mqEnd = e => {
    if (!mq || e && e.pointerId !== mq.id) return; const m = mq; mq = null; if (!m.on) return
    m.box.remove(); win.classList.remove('fw-marqing'); try { scroller.releasePointerCapture(m.id) } catch { } toolbar(); status()
  }
  addEventListener('pointerup', mqEnd); addEventListener('pointercancel', mqEnd); addEventListener('blur', () => mqEnd())
  // ---- weight: an impact (a slam, a drop, something arriving) hits what it lands on and shoves what is near (phys above). Less motion: none of it
  /* the hit, at x, y on screen, with strength s (about .3 for a soft arrival, 1.6 for a hard slam). What it lands on (hit) dips and rebounds,
     its icon squashed flat; everything near is shoved away from the spot, harder the closer it is and the harder the hit, in a wave that runs
     outward (each one a little later, by its distance), overshoots and springs back. A flash of light, a ring and a soft shadow thump where it
     struck. Only what is near the spot moves, so a folder of 2,000 costs what a folder of 20 does */
  function impact(x, y, s, hit, { glow = true } = {}) {
    if (calm()) return
    const inSide = !!hit?.classList.contains('fw-p'), tiles = !inSide && (F.view === 'icons' || grouped()), R = (tiles ? 400 : 270) * (.7 + .3 * Math.min(1.6, s)), WAVE = 1500 /* px a second */
    if (hit) {
      const wide = hit.offsetWidth > 420, ic = hit.querySelector(':scope > .fw-ic, :scope > .fw-pi')
      phys.push(hit, { x: 0, y: 0, s: 1, vy: (wide ? 210 : 280) * s, vs: wide ? 0 : -1.9 * s, k: 560, d: 16 }) /* it takes the weight: down, and back up past its place */
      if (ic) phys.push(ic, { q: 0, vq: 7.5 * Math.min(1.5, s), vy: 50 * s, k: 760, d: 15 }) /* the folder's icon is squashed flat by it */
      if (!wide) hit.animate([{ backgroundColor: 'rgba(150,195,255,.42)', boxShadow: 'inset 0 0 0 1px rgba(185,215,255,.95), 0 0 26px rgba(91,155,255,.5)' }, {}], { duration: 700, easing: 'cubic-bezier(.2,.7,.3,1)' })
      else (ic ?? hit.querySelector(':scope > .fw-n'))?.animate([{ filter: 'brightness(1.5) drop-shadow(0 0 9px rgba(120,175,255,.95))' }, {}], { duration: 700, easing: 'cubic-bezier(.2,.7,.3,1)' }) /* a long list row: the light is on the folder itself, never a box the width of the window */
    }
    const pool = inSide ? side.querySelectorAll('.fw-p') : grouped() ? inner.querySelectorAll('.fw-it') : drawn.values()
    for (const e of pool) {
      if (e === hit || !e.isConnected) continue; const r = e.getBoundingClientRect(); if (!r.height) continue
      const wide = r.width > 420, dx = wide ? 0 : r.left + r.width / 2 - x, dy = r.top + r.height / 2 - y, dist = Math.hypot(dx, dy); if (dist > R || dist < 1) continue
      const f = (1 - dist / R) ** 2.2 * s, ux = dx / dist, uy = dy / dist /* f: how hard this one is hit */
      phys.push(e, { vx: ux * f * 520, vy: uy * f * (tiles ? 520 : 470), vs: wide ? 0 : -.7 * f, vr: tiles ? ux * f * 70 : 0, k: 390, d: 13, wait: dist / WAVE })
    }
    if (!glow) return
    const k = Math.min(1.5, s), at = `left:${x}px;top:${y}px`, mk = (cls, frames, o) => { const n = el('i', { class: cls, style: at, 'aria-hidden': 'true' }); document.body.append(n); n.animate(frames, { fill: 'both', ...o }).onfinish = () => n.remove() }
    mk('fw-thump' + (tiles ? ' round' : ''), [{ opacity: Math.min(1, .55 + .3 * k), transform: 'translate(-50%,-50%) scale(.5)' }, { opacity: 0, transform: `translate(-50%,-50%) scale(${(1.1 + .45 * k).toFixed(2)})` }], { duration: 520, easing: 'cubic-bezier(.12,.7,.3,1)' }) /* the air pushed out from under it */
    mk('fw-flash', [{ opacity: 1, transform: 'translate(-50%,-50%) scale(.2)' }, { opacity: .75, offset: .22 }, { opacity: 0, transform: `translate(-50%,-50%) scale(${(.9 + .55 * k).toFixed(2)})` }], { duration: 320, easing: 'cubic-bezier(.2,.8,.3,1)' })
    mk('fw-ring' + (tiles ? ' round' : ''), [{ opacity: .95, transform: 'translate(-50%,-50%) scale(.25)' }, { opacity: 0, transform: `translate(-50%,-50%) scale(${(2.4 + 1.8 * k).toFixed(2)})` }], { duration: 600, easing: 'cubic-bezier(.08,.75,.25,1)' }) /* the shock running out */
  }
  /* something new in the folder you are looking at (a move or copy done, another app saving): it drops in from a little above and lands
     with a smaller thump of its own; several land one after another */
  function landIn(e, s = .55, n = 0) {
    if (!e) return; if (calm()) { e.classList.remove('fadein'); void e.offsetWidth; e.classList.add('fadein'); return }
    if (n > 8) { e.classList.remove('arrive'); void e.offsetWidth; e.classList.add('arrive'); return } /* a crowd: the rest just rise in */
    const go = () => {
      e.style.opacity = ''; phys.push(e, { at: [0, -20 * s], from: 1.03, x: 0, y: 0, s: 1, vy: 520 * s, k: 640, d: 21 })
      phys.after(.045, () => { if (!e.isConnected) return; const r = e.getBoundingClientRect(), ic = e.querySelector('.fw-ic')?.getBoundingClientRect() ?? r; impact(ic.left + ic.width / 2, r.top + r.height / 2, s * .75, null); phys.push(e.firstChild, { q: 0, vq: 5 * s, k: 760, d: 15 }) })
      e.classList.remove('landed'); void e.offsetWidth; e.classList.add('landed')
    }
    if (n) { e.style.opacity = '0'; phys.after(n * .07, go) } else go()
  }

  /* renamed: the row glows once and its name settles in */
  function renamedIn(e) { if (!e) return; e.classList.remove('landed'); void e.offsetWidth; e.classList.add('landed'); if (!calm()) { e.querySelector('.fw-n')?.animate([{ opacity: .3, translate: '6px 0' }, { opacity: 1, translate: '0 0' }], { duration: 360, easing: 'cubic-bezier(.2,.8,.3,1.15)' }); phys.push(e.firstChild, { s: 1, vs: 2, k: 700, d: 17 }) } }

  // ---- dragging: picked items onto a folder (in the list or down the side) move there, or are copied to another drive; Ctrl copies,
  // Shift moves, as in Explorer. Files dragged in from another app are copied in (Shift moves them). The dragged items are a small stack
  // of cards with weight: they peel up off their rows, trail the pointer on springs and lean with its speed; the folder under them makes room.
  // Let go, and the stack slams down: it keeps the speed it had, falls the last of its height onto the folder faster and faster, hits it hard
  // (it squashes flat, a flash and a thump, the rows round it shoved and springing back), and the folder dips and swallows it. Let go over
  // nothing, and the cards fly back to their rows. Dragged out of the window, it becomes Windows' own drag (the shell core's files.dragout),
  // so it can be dropped into any other app or folder window.
  let drag = null
  const CARD = { ox: 57, oy: 17.6 } /* where a card touches down: its centre of turning (30% 40% of 190 by 44) */
  /* cards for the stack: [{ name, dir, img, at: [x, y] where its icon is now (the row it peels off), or none }] */
  function stackOf(list, x, y) {
    const top = list.slice(0, 3).reverse(), cards = top.map((it, i) => el('div', { class: 'fw-card' + (i === top.length - 1 ? ' top' : '') }, el('span', { class: 'fw-ic' + (it.dir ? ' dir' : ' ' + fileIconClass({ name: it.name ?? '' }, true)) + (it.img ? ' pic' : ''), 'data-k': it.dir ? null : kindOf({ name: it.name ?? '' }), style: it.img ? `background-image:url("${it.img}")` : null }), i === top.length - 1 ? el('b', {}, it.name ?? '') : null))
    if (list.length > 1) cards.at(-1).append(el('i', { class: 'fw-badge' }, String(list.length))) /* the count rides on the top card */
    const box = el('div', { class: 'fw-stack', 'aria-hidden': 'true', style: folderVars('plain') }, ...cards) /* out on the page, it carries the folder drawing's layers with it */; document.body.append(box)
    return { box, cards: cards.reverse().map((c, i) => { const a = list[i].at, cx = a ? a[0] - 23 : x, cy = a ? a[1] - 22 : y; return { c, x: cx, y: cy, hx: cx, hy: cy, vx: 0, vy: 0, rot: 0 } }) }
  }
  const stackFor = items => stackOf(items.map(p => { const it = F.items.find(x => x.path === p) ?? F.shown.find(x => x.path === p), ic = drawn.get(p)?.querySelector('.fw-ic')?.getBoundingClientRect(); return { name: it?.name, dir: it?.dir, img: it?.dir ? null : F.pics.get('96|' + p) || F.pics.get('32|' + p), at: ic?.width ? [ic.left + ic.width / 2, ic.top + ic.height / 2] : null } }), drag.px + 16, drag.py + 14)
  const cardAt = (s, x, y, rot, sx, sy, op, lift) => { s.c.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${rot.toFixed(2)}deg) scale(${sx.toFixed(3)},${sy.toFixed(3)})`; s.c.style.opacity = op < 1 ? Math.max(0, op).toFixed(3) : ''; s.c.style.setProperty('--lift', lift.toFixed(3)) }
  function dragLoop(t) {
    const d = drag; if (!d?.on || d.out) return; const dt = Math.min(1 / 30, Math.max(1 / 2000, (t - (d.t || t)) / 1000)); d.t = t
    const still = calm(), L = d.lift
    if (still) L.x = 1; else { L.v += (330 * (1 - L.x) - 19 * L.v) * dt; L.x += L.v * dt } /* the peel: up off the rows, a little past, and settle */
    d.cards.forEach((s, i) => {
      const tx = i ? d.cards[i - 1].x : d.px + 16, ty = i ? d.cards[i - 1].y : d.py + 14
      if (still || !i) { if (!i && !still) { s.vx = d.vx; s.vy = d.vy } s.x = tx; s.y = ty } /* the top card is held: exactly under the hand, never behind it (its lean comes from the hand's own speed) */ else { const k = 520 - i * 140, c = 2 * Math.sqrt(k) * .62; s.vx += (-k * (s.x - tx) - c * s.vx) * dt; s.vy += (-k * (s.y - ty) - c * s.vy) * dt; s.x += s.vx * dt; s.y += s.vy * dt }
      s.rot = still ? 0 : Math.max(-14, Math.min(14, s.vx * .012)) + (i ? (i % 2 ? 3 : -3) : 0) - (1 - Math.min(1, L.x)) * 8 /* leans with its speed; peeling, it tips up from one corner */
      const sc = .95 + .095 * L.x; cardAt(s, s.x, s.y, s.rot, sc, sc, Math.min(1, .25 + L.x * 1.5), L.x)
    })
    requestAnimationFrame(dragLoop)
  }
  /* the folder under the stack makes room: it swells a little and its neighbours slide away from it */
  function room(target, d = drag) {
    const was = d.room; if (was === target) return; d.room = target
    for (const e of d.moved ?? []) phys.rest(e); d.moved = []
    if (!target?.el || calm()) return; const t = target.el, wide = t.offsetWidth > 420; phys.push(t, { s: wide ? 1.012 : 1.06, k: 520, d: 26 }); d.moved.push(t) /* a long list row swells less than a tile, so it never spills past the list */
    if (!t.classList.contains('fw-it') || grouped()) return; const ti = +t.dataset.i, per = PER()
    for (const [, e] of drawn) { const i = +e.dataset.i; if (e === t) continue; const dr = Math.floor(i / per) - Math.floor(ti / per), dc = (i % per) - (ti % per); const dist = Math.hypot(dr, dc); if (dist > 3) continue; const push = 9 / dist; phys.push(e, { x: per > 1 ? Math.sign(dc) * push * (dr ? .5 : 1) : 0, y: Math.sign(dr) * push * (per > 1 ? .6 : 1), k: 420, d: 24 }); d.moved.push(e) }
  }
  /* the rows the cards came from: dimmed while their files are away (and their icons pressed down a moment as the card peels off) */
  function lift(d, on) { for (const p of d.items) { const e = drawn.get(p); if (!e) continue; e.classList.toggle('lifted', on); if (on && !calm()) phys.push(e.firstChild, { vy: 3, y: 0, q: 0, vq: -2.5, k: 600, d: 17 }) } }
  /* where a stack lands on a folder: on a long list row, along the row where it was heading (it keeps its momentum); on a tile or a place
     down the side, on its icon. ic: the icon's middle, where the folder swallows it */
  function landing(t, top) {
    const r = t.getBoundingClientRect(), b = (t.querySelector(':scope > .fw-ic, :scope > .fw-pi') ?? t).getBoundingClientRect(), ic = [b.left + b.width / 2, b.top + b.height / 2]
    const ahead = top.x + CARD.ox + top.vx * .06
    return { p: r.width > 300 ? [Math.max(ic[0] + 26, Math.min(ic[0] + 360, r.right - 150, ahead)), r.top + r.height / 2] : ic, ic }
  }
  // the falling stacks (each runs on its own after letting go, so the next drag can start at once)
  const slams = new Set(); let slamRaf = 0, slamLast = 0
  /* o: { box, cards, p: where it lands, ic: the folder icon that swallows it (none: it melts into the open folder), s: strength, el: the
     folder hit, home: fly back to the rows instead, done() } */
  function slamDown(o) {
    const top = o.cards[0], dist = o.p ? Math.hypot(o.p[0] - top.x - CARD.ox, o.p[1] - top.y - CARD.oy) : 0
    const S = { ...o, t: 0, T: .1 + Math.min(.08, dist / 4200) - .015 * Math.min(1, Math.max(0, o.s - .6)) } /* a fall of about a tenth of a second, a little longer to travel further, shorter thrown harder */
    for (const c of o.cards) { c.x0 = c.x; c.y0 = c.y; c.vx0 = Math.max(-2600, Math.min(2600, c.vx)); c.vy0 = Math.max(-2600, Math.min(2600, c.vy)); c.rot0 = c.rot ?? 0; c.q = c.qv = 0; c.hit = false; c.l = 1; c.lv = 0 }
    slams.add(S); if (!slamRaf) slamRaf = requestAnimationFrame(slamTick)
  }
  function slamTick(now) {
    const dt = Math.min(1 / 30, Math.max(1 / 2000, (now - (slamLast || now)) / 1000)); slamLast = now
    for (const S of slams) if (!(S.home ? flyHome(S, dt) : fall(S, dt))) { S.box.remove(); slams.delete(S); S.done?.() }
    slamRaf = slams.size ? requestAnimationFrame(slamTick) : 0; if (!slamRaf) slamLast = 0
  }
  function fall(S, dt) {
    S.t += dt; let busy = false
    S.cards.forEach((s, i) => {
      const T = S.T + i * .026, spread = Math.max(0, 1 - S.t / T), ax = S.p[0] - CARD.ox + i * 4 * spread, ay = S.p[1] - CARD.oy - i * 3 * spread
      let x = ax, y = ay, z = 0, rot = 0, sc = 1, op = 1
      if (S.t < T) { /* falling: from where it was, with the speed it had, onto the spot (a cubic path that starts at its speed); its height drops faster and faster */
        const u = S.t / T, u2 = u * u, u3 = u2 * u, h1 = 2 * u3 - 3 * u2 + 1, h2 = u3 - 2 * u2 + u, h3 = 3 * u2 - 2 * u3, h4 = u3 - u2
        x = h1 * s.x0 + h2 * s.vx0 * T + h3 * ax + h4 * (ax - s.x0) * 1.4; y = h1 * s.y0 + h2 * s.vy0 * T + h3 * ay + h4 * (ay - s.y0) * 1.4
        z = 1 - (.28 * u + .72 * u2); rot = s.rot0 * (1 - u) ** 2; busy = true
      } else {
        if (!s.hit) { s.hit = true; s.qv = (i ? 26 : 46) * Math.min(1.4, S.s); if (!i) impact(S.p[0], S.p[1], S.s, S.el); else if (S.el) phys.push(S.el, { vy: 60 * S.s }) } /* the top card brings the big hit; the ones under it land a moment later, smaller */
        s.qv += (-1150 * s.q - 26 * s.qv) * dt; s.q += s.qv * dt /* squashed flat by the hit, then a stretch back, and settle */
        const w = S.t - T - .07 /* it sits a moment where it hit */
        if (w > 0) {
          const u = Math.min(1, w / (S.ic ? .17 : .2)), e = u * u
          if (S.ic) { x = ax + (S.ic[0] - CARD.ox - ax) * e; y = ay + (S.ic[1] - CARD.oy - ay) * e; sc = 1 - .84 * e; op = 1 - u ** 1.7 } /* swallowed: pulled into the folder's icon, faster and faster */
          else { sc = 1 - .1 * e; op = 1 - u } /* into the open folder: it melts into the list */
          if (!i && S.ic && S.el && !S.gulp && u > .5) { S.gulp = true; const ic = S.el.querySelector(':scope > .fw-ic, :scope > .fw-pi'); if (ic) phys.push(ic, { s: 1, vs: 3.2, q: 0, vq: -5, k: 640, d: 13 }) } /* the gulp: the icon swells round it and stretches */
          if (u < 1 || Math.abs(s.q) > .01) busy = true
        } else busy = true
      }
      const up = 1 + .055 * z; cardAt(s, x, y, rot, sc * up * (1 + .22 * s.q), sc * up * (1 - .34 * s.q), op, z)
    })
    return busy
  }
  /* let go over nothing: the cards fly back to the rows they came from, settle down on them and are gone */
  function flyHome(S, dt) {
    let busy = false
    for (const s of S.cards) {
      const k = 300, c = 2 * Math.sqrt(k) * .8; s.vx += (-k * (s.x - s.hx) - c * s.vx) * dt; s.vy += (-k * (s.y - s.hy) - c * s.vy) * dt; s.x += s.vx * dt; s.y += s.vy * dt
      s.lv += (-260 * s.l - 30 * s.lv) * dt; s.l += s.lv * dt; s.rot *= Math.exp(-dt * 9)
      const far = Math.hypot(s.x - s.hx, s.y - s.hy); if (far > .6 || Math.hypot(s.vx, s.vy) > 15) busy = true
      const sc = .95 + .095 * Math.max(0, s.l); cardAt(s, s.x, s.y, s.rot, sc, sc, Math.min(1, far / 26 + .05), Math.max(0, s.l))
    }
    return busy
  }
  function leave() { /* out of the window: Windows' own drag takes over, into any app */
    const d = drag; d.out = true; d.stack?.box.remove(); d.ghost?.remove(); win.classList.remove('fw-dragging'); room(null); lift(d, false); for (const x of win.querySelectorAll('.fw-drop')) x.classList.remove('fw-drop')
    ask('files.dragout', { items: d.items }).then(r => {
      if (drag === d) drag = null
      if (!r.ok) return say(r.error); if (r.data?.would) return say('Test copy: Windows would carry ' + (d.items.length === 1 ? '1 item' : d.items.length + ' items') + ' to the app you drop ' + (d.items.length === 1 ? 'it' : 'them') + ' on.')
      if (r.data?.effect === 'move' || r.data?.moved) refresh()
    })
  }
  const dropAt = e => { const h = document.elementFromPoint(e.clientX, e.clientY), it = h?.closest?.('.fw-it'), p = h?.closest?.('.fw-p'); if (p && !PLACE_NAME[p.dataset.key]) return { path: p.dataset.key, el: p }; if (it?.it?.dir && !it.it.drive || it?.it?.drive) return { path: it.it.path, el: it }; if (h?.closest?.('.fw-list') && real()) return { path: F.cur.path, el: null, here: true }; return null }
  const rootOf = p => (p.match(/^[a-z]:\\/i)?.[0] ?? p.split('\\').slice(0, 4).join('\\')).toLowerCase()
  const howTo = (e, from, to) => e.ctrlKey ? 'copy' : e.shiftKey ? 'move' : from.every(f => rootOf(f) === rootOf(to)) ? 'move' : 'copy'
  scroller.addEventListener('pointerdown', e => { const h = hitOf(e); if (e.button === 0 && h && F.sel.has(h.it.path) && (real() || F.search) && !F.renaming) drag = { x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, vx: 0, vy: 0, at: performance.now(), items: picked().map(i => i.path), on: false, lift: { x: 0, v: 0 } } })
  addEventListener('pointermove', e => {
    if (!drag || drag.out) return; if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return
    const now = performance.now(), dt = Math.max(1, now - drag.at) / 1000; drag.vx = drag.vx * .6 + (e.clientX - drag.px) / dt * .4; drag.vy = drag.vy * .6 + (e.clientY - drag.py) / dt * .4; drag.px = e.clientX; drag.py = e.clientY; drag.at = now
    if (!drag.on) { drag.on = true; drag.ghost = el('div', { class: 'fw-ghost' }); document.body.append(drag.ghost); win.classList.add('fw-dragging'); drag.stack = stackFor(drag.items); drag.cards = drag.stack.cards; lift(drag, true); requestAnimationFrame(dragLoop) }
    if (e.clientX < 2 || e.clientY < 2 || e.clientX > innerWidth - 3 || e.clientY > innerHeight - 3) return leave()
    const t = dropAt(e), bad = !t || t.here || drag.items.some(p => t.path.toLowerCase() === p.toLowerCase() || t.path.toLowerCase().startsWith(p.toLowerCase() + '\\'))
    for (const x of win.querySelectorAll('.fw-drop')) if (x !== t?.el) x.classList.remove('fw-drop'); if (t?.el && !bad) t.el.classList.add('fw-drop')
    room(bad ? null : t)
    const n = drag.items.length, what = n === 1 ? '' : n + ' items ', how = !bad && howTo(e, drag.items, t.path) /* one file: no count, the card in the hand says it */
    drag.ghost.textContent = bad ? '' : (how === 'copy' ? 'Copy ' : 'Move ') + what + 'to ' + (t.el?.querySelector('.fw-n,.fw-pn')?.textContent ?? 'here'); drag.ghost.classList.toggle('no', bad); drag.ghost.hidden = bad /* nowhere to drop: no tag at all */
    drag.ghost.style.transform = `translate(${e.clientX + 18}px,${e.clientY + 66}px)`; drag.to = bad ? null : t; drag.how = how
  })
  addEventListener('pointerup', () => {
    if (!drag || drag.out) return; const d = drag; drag = null; if (!d.on) return
    d.ghost.remove(); win.classList.remove('fw-dragging'); for (const x of win.querySelectorAll('.fw-drop')) x.classList.remove('fw-drop')
    const top = d.cards[0], speed = Math.max(Math.hypot(d.vx, d.vy), Math.hypot(top.vx, top.vy)), s = Math.max(.6, Math.min(1.6, .6 + speed / 1500)) /* harder the faster it was moving */
    for (const e of d.moved ?? []) if (e !== d.to?.el) phys.rest(e)
    if (d.to?.el) {
      job({ op: d.how, items: d.items, to: d.to.path }); if (d.how === 'copy') lift(d, false) /* moved: the rows stay dim until they go */
      if (calm()) return d.stack.box.remove()
      return slamDown({ box: d.stack.box, cards: d.cards, ...landing(d.to.el, top), s, el: d.to.el })
    }
    room(null, d); if (calm()) { lift(d, false); return d.stack.box.remove() }
    slamDown({ box: d.stack.box, cards: d.cards, home: true, done: () => lift(d, false) }) /* nowhere to go: back to their rows */
  }, true)
  let over = null /* a drag from another app: where it is and how fast it moves, for the landing */
  win.addEventListener('dragover', e => { if (!e.dataTransfer?.types?.includes('Files')) return; e.preventDefault(); e.stopPropagation(); const now = performance.now(); if (over && now - over.t < 200) { const dt = Math.max(1, now - over.t) / 1000; over.vx = over.vx * .6 + (e.clientX - over.x) / dt * .4; over.vy = over.vy * .6 + (e.clientY - over.y) / dt * .4 } over = { x: e.clientX, y: e.clientY, t: now, vx: over?.vx ?? 0, vy: over?.vy ?? 0 }; const t = dropAt(e); for (const x of win.querySelectorAll('.fw-drop')) if (x !== t?.el) x.classList.remove('fw-drop'); t?.el?.classList.add('fw-drop'); win.classList.toggle('fw-dropin', !!t && !t.el); e.dataTransfer.dropEffect = t ? (e.shiftKey ? 'move' : 'copy') : 'none' })
  /* files from another app slam down where they are let go, the same way: a stack held just above the pointer falls with the speed the
     drag had, hits (on a folder: the folder takes it and swallows it; in the open folder: the rows round it are shoved, and it melts in) */
  function slam(x, y, names, s, t, v) {
    if (calm()) return
    const { box, cards } = stackOf(names.map(n => ({ name: n })), x - CARD.ox, y - CARD.oy - 10); for (const c of cards) { c.vx = v[0]; c.vy = v[1] }
    slamDown({ box, cards, ...(t?.el ? landing(t.el, cards[0]) : { p: [x, y], ic: null }), s, el: t?.el ?? null })
  }
  win.addEventListener('dragleave', e => { if (!win.contains(e.relatedTarget)) { win.classList.remove('fw-dropin'); for (const x of win.querySelectorAll('.fw-drop')) x.classList.remove('fw-drop') } })
  win.addEventListener('drop', e => {
    const files = e.dataTransfer?.files; if (!files?.length) return; e.preventDefault(); e.stopPropagation(); win.classList.remove('fw-dropin'); for (const x of win.querySelectorAll('.fw-drop')) x.classList.remove('fw-drop')
    const t = dropAt(e); if (!t) return say('Drop them on a folder, or in an open folder.')
    const v = [over?.vx ?? 0, over?.vy ?? 0], strength = Math.max(.6, Math.min(1.6, .6 + Math.hypot(...v) / 1500)); over = null
    slam(e.clientX, e.clientY, [...files].map(f => f.name), strength, t, v)
    const wv = (() => { let w = window; try { while (w !== w.top) w = w.parent } catch {} return w.chrome?.webview })(); if (!wv?.postMessageWithAdditionalObjects) return say('This version of Windows\' web view cannot pass dropped files on. Copy and paste them instead.')
    const id = 'f' + F.win + '-' + ++F.seq, op = e.shiftKey ? 'move' : 'copy'
    F.waiting.set(id, r => { if (!r.ok) return say(r.error); F.jobs.set(r.data.job, { op, pct: 0, item: '', state: 'start', at: Date.now() }); jobs() })
    wv.postMessageWithAdditionalObjects('H' + JSON.stringify({ t: 'shell.do', id, do: 'files.op', op, to: t.path }), files) /* Workstation.exe reads the files' real paths and adds them as items */
  })
  scroller.addEventListener('dblclick', e => { const h = hitOf(e); if (h) openIt(F.shown[+h.dataset.i]) })
  scroller.addEventListener('contextmenu', e => { e.preventDefault(); const h = hitOf(e); menuFor(h ? picked() : [], e) })
  find.addEventListener('input', () => {
    findX.hidden = !find.value; F.filter = find.value
    if (!searchable() || !find.value.trim()) { if (F.search) endSearch(); arrange(); scroller.scrollTop = 0; paint(true); status(); return } /* the Recycle Bin, a zip, the network: the box filters what is here */
    if (!F.search) { arrange(); scroller.scrollTop = 0; paint(true); status() } /* while the index answers: what is in this folder already, so the list never stands empty for a moment */
    clearTimeout(F.st); F.st = setTimeout(() => runSearch(), 70)
  })
  find.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); clearFind(); scroller.focus() } else if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); if (e.key === 'Enter') { clearTimeout(F.st); if (F.search?.q !== find.value.trim()) runSearch(true) } scroller.focus(); if (F.shown.length) pick(0, 'one') } })

  // ---- search: this folder and everything in it (or the whole PC from Home and This PC), from the shell core's own index (FilesSearch.cs),
  // as you type. What is in this folder shows at once while the index answers (in a few ms); a folder the index does not reach (a USB
  // stick, the network) and a look inside files come as they are found. The chips narrow it; what Files understood from a sentence shows
  // as chips too, each one taken away with a tap.
  const searchable = () => { const c = F.cur; return !!c && (c.kind === 'folder' || c.kind === 'place' && (c.place === 'home' || c.place === 'this-pc')) }
  const scopeIn = () => F.cur?.kind === 'folder' && !F.wide
  async function runSearch() {
    const q = find.value.trim(); if (!q) return endSearch()
    const n = ++F.searchN, inPath = scopeIn() ? F.cur.path : ''
    win.classList.add('fw-busy')
    const r = await ask('files.search', { q, in: inPath, kind: F.sk, date: F.sd, inside: F.inside, max: 500, who: 'files-' + F.win })
    if (n !== F.searchN || find.value.trim() !== q) return
    win.classList.remove('fw-busy')
    const d = r.data ?? {}, was = F.search
    F.search = { q, id: d.id, items: r.ok ? d.items ?? [] : [], total: d.total ?? 0, ms: d.ms, parsed: d.parsed, streaming: !!d.streaming, done: !d.streaming, inside: !!d.inside, waiting: !!d.waiting, index: d.index, error: r.ok ? null : r.error, deep: d.deep, system: d.system, smartTried: d.smartTried, sorted: was?.sorted && was.q === q }
    if (d.streaming) { win.classList.add('fw-busy'); setTimeout(() => { if (F.search?.id === d.id && !F.search.done) { F.search.long = true; paint() } }, 600) }
    F.sel = new Set([...F.sel].filter(p => F.search.items.some(i => i.path === p))); F.at = -1
    if (!was || was.q !== q) { F.stagger = true; scroller.scrollTop = 0 }
    arrange(); chips(); paint(true); status(); toolbar(); pvShow()
  }
  F.searchN = 0
  function found(d) { /* a streamed search's news: more found, or the end with them all ranked */
    const s = F.search; if (!s || s.id !== d.id) return
    if (d.done) { s.items = d.items ?? []; s.done = true; s.total = d.total ?? s.items.length; s.ms = d.ms; s.scanned = d.scanned; win.classList.remove('fw-busy'); arrange(); paint(true) }
    else { const have = new Set(s.items.map(i => i.path)); const add = (d.items ?? []).filter(i => !have.has(i.path)); if (!add.length) return; s.items = s.items.concat(add); s.scanned = d.scanned; if (s.items.length === add.length) F.stagger = true; arrange(); paint() }
    status(); toolbar()
  }
  function endSearch(quiet) {
    clearTimeout(F.st); F.searchN++; win.classList.remove('fw-busy', 'fw-searching'); if (F.search?.streaming && !F.search.done) ask('files.search.stop', { search: F.search.id })
    const had = !!F.search; F.search = null; F.inside = false; F.wide = false; filters.hidden = true
    if (had && !quiet) { arrange(); paint(true); status(); toolbar(); address() }
  }
  function clearFind() { find.value = ''; findX.hidden = true; F.filter = ''; F.sk = F.sd = ''; endSearch(); arrange(); paint(true); status() }
  /* the chips: where (here or everywhere), what kind, when, inside files; and what Files understood from a sentence */
  function chips() {
    const s = F.search; filters.hidden = !s; if (!s) return
    const chip = (text, on, fn, o = {}) => el('button', { type: 'button', class: 'fw-chip' + (on ? ' on' : '') + (o.cls ? ' ' + o.cls : ''), 'aria-pressed': String(!!on), title: o.title ?? text, onclick: () => fn() }, o.icon ? ico(...I[o.icon]) : null, el('span', {}, text), o.x ? el('i', { class: 'fw-cx', 'aria-hidden': 'true' }, '×') : null)
    const p = s.parsed ?? {}, smart = (p.chips ?? []).filter(c => p.smart)
    put(filters,
      F.cur?.kind === 'folder' ? chip(F.wide ? 'Everywhere' : 'In ' + (F.cur.name ?? 'this folder'), true, () => { F.wide = !F.wide; address(); runSearch(true) }, { icon: F.wide ? 'wide' : 'folder', title: F.wide ? 'Searching the whole PC: tap for only this folder' : 'Searching this folder and everything in it: tap for the whole PC' }) : chip('This PC', true, () => { }, { icon: 'pc' }),
      el('i', { class: 'fw-gap' }), ...KINDS.map(([k, n]) => chip(n, F.sk === k, () => { F.sk = F.sk === k ? '' : k; runSearch(true) })),
      el('i', { class: 'fw-gap' }), ...WHEN.map(([k, n]) => chip(n, F.sd === k, () => { F.sd = F.sd === k ? '' : k; runSearch(true) })),
      el('i', { class: 'fw-gap' }), chip('Look inside files', F.inside, () => { F.inside = !F.inside; runSearch(true) }, { icon: 'inside', title: 'Find the words inside text and code files too (slower: it reads them)' }),
      smart.length ? el('span', { class: 'fw-got' }, el('small', {}, 'Understood'), ...smart.map(c => chip(c.label, true, () => dropChip(c), { cls: 'smart', x: true, title: 'Tap to leave this out' }))) : null,
      s.smartTried ? el('span', { class: 'fw-got' }, el('small', {}, 'Nothing matched all of that, so these are the plain words')) : null)
  }
  /* a chip Files read from a sentence, taken away: the search again in filter words, without it */
  function dropChip(c) { const p = F.search?.parsed; if (!p) return; const rest = (p.chips ?? []).filter(x => x !== c && x.token !== c.token).map(x => x.token), words = (p.words ?? []).map(w => /\s/.test(w) ? '"' + w + '"' : w); find.value = [...words, ...rest].join(' ').trim(); findX.hidden = !find.value; runSearch(true) }
  /* the words you typed, lit in each name */
  function marked(name) {
    const w = (F.search?.parsed?.words ?? []).map(x => x.toLowerCase()).filter(Boolean); if (!w.length) return name
    const low = name.toLowerCase(), spans = []; for (const x of w) { let i = low.indexOf(x); while (i >= 0) { spans.push([i, i + x.length]); i = low.indexOf(x, i + x.length) } }
    if (!spans.length) return name; spans.sort((a, b) => a[0] - b[0]); const out = []; let at = 0
    for (const [a, b] of spans) { if (a < at) continue; if (a > at) out.push(name.slice(at, a)); out.push(el('mark', {}, name.slice(a, b))); at = b }
    if (at < name.length) out.push(name.slice(at)); return out
  }
  /* where a result is, said shortly: from the folder you search in, or from your own folder */
  function near(w) {
    if (!w) return ''; const base = scopeIn() ? F.cur.path : F.places?.home ?? ''
    if (base && w.toLowerCase() === base.toLowerCase()) return scopeIn() ? 'Here' : 'Your folder'
    if (base && w.toLowerCase().startsWith(base.toLowerCase() + '\\')) return w.slice(base.length + 1).split('\\').join(' › ')
    return w.split('\\').join(' › ')
  }
  function locate(it) { if (!it) return; const at = it.where ?? it.path.replace(/\\[^\\]+$/, ''); clearFind(); go({ path: at }, { select: it.path }) }

  // ---- the preview pane (Alt+P): what is picked, big: a picture or a video's first frame, the start of a text or code file with its line
  // numbers, a PDF's or document's first page where Windows has a picture of it, and its details (size, dates, dimensions, length). The
  // shell core makes them (FilesPreview.cs). It slides in on a spring; a new pick cross-fades in place.
  const pvCache = new Map()
  function togglePv() { F.pv = !F.pv; save(); win.classList.toggle('fw-pvon', F.pv); toolbar(); F.pvFor = ''; if (F.pv) pvShow(); setTimeout(() => paint(), 380) }
  function pvShow() { win.classList.toggle('fw-pvon', F.pv); if (!F.pv || !F.open || !F.cur) return; clearTimeout(F.pvT); F.pvT = setTimeout(pvNow, 80) }
  async function pvNow() {
    const s = picked(), one = s.length === 1 ? s[0] : null, key = one ? one.path + '|' + one.at + '|' + one.size : s.length ? 'many|' + s.length + '|' + s.slice(0, 3).map(i => i.path).join('|') : 'here|' + keyOf(F.cur) + '|' + (F.search ? 's' : '')
    if (key === F.pvFor) return; F.pvFor = key; const n = ++F.pvSeq
    if (!one) return pvPaint(s.length ? pvMany(s) : pvHere())
    if (one.drive || one.device) return pvPaint(pvCard(one, { kind: 'folder', details: one.drive?.total ? [{ label: 'Free', value: size(one.drive.free) + ' of ' + size(one.drive.total) }] : [{ label: 'Kind', value: one.type ?? 'Drive' }] }))
    let d = pvCache.get(key); if (!d) pvPaint(pvCard(one, null))
    if (!d) { const r = await ask('files.preview', { path: one.path, size: 720 }); if (n !== F.pvSeq) return; d = r.ok && r.data ? r.data : { error: r.error ?? 'No preview' }; if (r.ok) { pvCache.set(key, d); if (pvCache.size > 50) pvCache.delete(pvCache.keys().next().value) } }
    if (n === F.pvSeq) pvPaint(pvCard(one, d))
  }
  function pvPaint(node) {
    const old = [...pvIn.children]; node.classList.add('fw-pvc'); if (old.length && old.at(-1).dataset.k === node.dataset.k) { old.at(-1).replaceWith(node); return } /* the same item, now with its picture: no second fade */
    pvIn.append(node); for (const o of old) { o.classList.add('out'); setTimeout(() => o.remove(), calm() ? 0 : 240) }
  }
  const pvIcon = it => { const img = it.dir && !it.drive ? null : F.pics.get('96|' + it.path) || F.pics.get('64|' + it.path) || F.pics.get('32|' + it.path); if (img) return el('span', { class: 'fw-ic big pic', style: `background-image:url("${img}")` }); return icon(it, 'big') }
  function pvCard(it, d) {
    const busy = !d, kind = d?.kind ?? (it.dir ? 'folder' : 'other'), media = el('div', { class: 'fw-pvm k-' + kind + (busy ? ' busy' : '') })
    if (d?.text != null) { const lines = String(d.text).split(/\r?\n/), pre = el('pre', { class: 'fw-pvt', tabindex: '0', 'aria-label': 'The start of ' + it.name }); for (const l of lines.slice(0, 400)) pre.append(el('span', {}, l || ' ')); media.append(pre); if (d.cut) media.append(el('small', { class: 'fw-pvcut' }, 'The first ' + lines.length.toLocaleString() + ' lines' + (d.lines > lines.length ? ' of ' + d.lines.toLocaleString() : ''))) }
    else if (d?.img && d.imgIs !== 'icon') { const im = el('img', { src: d.img, alt: '', draggable: 'false', onload: () => im.classList.add('in') }); media.append(im); if (kind === 'video') media.append(el('i', { class: 'fw-play', 'aria-hidden': 'true' })) }
    else media.append(d?.img && takesIcon(it) ? el('span', { class: 'fw-ic big pic', style: `background-image:url("${d.img}")` }) : pvIcon(it)) /* Windows' icon only for an app, a shortcut, a kind we have no drawing for; else ours */
    media.style.setProperty('--tc', it.dir ? folderColor(folderKind(it)) : kindColor(kindOf(it)))
    const facts = el('dl', { class: 'fw-pvd' }, ...(d?.details ?? [{ label: 'Kind', value: it.type ?? '' }, it.dir ? null : { label: 'Size', value: size(it.size) }, it.at ? { label: 'Changed', value: DATES(it) } : null].filter(Boolean)).flatMap(x => [el('dt', {}, x.label), el('dd', { title: String(x.value) }, String(x.value))]))
    const acts = el('div', { class: 'fw-pva' }, el('button', { type: 'button', class: 'btn main', onclick: () => openIt(it) }, kind === 'video' || kind === 'music' ? 'Play' : 'Open'), F.search ? el('button', { type: 'button', class: 'btn', onclick: () => locate(it) }, 'Open file location') : null)
    const card = el('div', { 'data-k': it.path }, media, el('h3', { title: it.name }, it.name), el('p', { class: 'fw-pvk', style: '--tc:' + (it.dir ? folderColor(folderKind(it)) : kindColor(kindOf(it))) }, d?.error ? String(d.error) : it.type ?? ''), facts, acts)
    return card
  }
  function pvMany(s) {
    const bytes = s.reduce((a, i) => a + (i.dir ? 0 : i.size || 0), 0), kinds = [...new Set(s.map(i => i.type).filter(Boolean))]
    return el('div', { 'data-k': 'many' }, el('div', { class: 'fw-pvm fan' }, ...s.slice(0, 3).map((it, i) => el('span', { class: 'fw-fan', style: `--n:${i}` }, pvIcon(it)))),
      el('h3', {}, s.length.toLocaleString() + ' picked'), el('p', { class: 'fw-pvk' }, (bytes ? size(bytes) + ' · ' : '') + (kinds.length > 2 ? kinds.length + ' kinds' : kinds.join(', '))))
  }
  /* nothing picked: the place itself, at a glance: how many, how big, and what it is made of (a bar of its kinds, in their colours) */
  function pvHere() {
    const c = F.cur, l = F.shown, n = l.length, files = l.filter(i => !i.dir), bytes = files.reduce((a, i) => a + (i.size || 0), 0), by = new Map()
    for (const i of l) { const k = kindOf(i); by.set(k, (by.get(k) ?? 0) + 1) }
    const top = [...by].sort((a, b) => b[1] - a[1]), shown = top.slice(0, 5), rest = top.slice(5).reduce((a, [, v]) => a + v, 0)
    const parts = [...shown, ...(rest ? [['other', rest]] : [])], col = k => k === 'folder' ? folderColor('plain') : kindColor(k)
    const mix = n ? el('div', { class: 'fw-mix' }, el('div', { class: 'fw-mixbar' }, ...parts.map(([k, v]) => el('i', { style: `flex:${v};--tc:${col(k)}`, title: kindName(k) + ': ' + v.toLocaleString() }))),
      el('ul', { class: 'fw-mixl' }, ...parts.map(([k, v]) => el('li', { style: '--tc:' + col(k) }, el('span', {}, kindName(k) + (k === 'folder' ? 's' : '')), el('b', {}, v.toLocaleString()))))) : null
    const fk = c?.kind === 'place' ? 'plain' : folderKind(c ?? {}), media = el('div', { class: 'fw-pvm k-folder here' }, icon({ dir: true, name: c?.name ?? '' }, 'big')); media.style.setProperty('--tc', folderColor(fk))
    return el('div', { 'data-k': 'here' }, media, el('h3', {}, F.search ? 'Search results' : c?.name ?? ''),
      el('p', { class: 'fw-pvk' }, (n === 1 ? '1 item' : n.toLocaleString() + ' items') + (bytes ? ' · ' + size(bytes) : '') + ' · pick one to see it here'), mix)
  }

  // ---- phones and cameras: Import photos copies every photo and video on it (the phone, the folder you are in, or what you picked) into
  // Pictures\From <name>\<the day each was taken> (Phones.cs): only what is new, never over anything. Its own line at the bottom, like a job
  const importing = () => [...F.jobs.values()].some(j => j.op === 'import' && j.state !== 'done')
  const phoneName = () => (F.cur?.crumbs?.[1]?.name ?? F.cur?.name ?? 'phone')
  async function importPhotos(s) {
    const one = s.length === 1 ? s[0] : null, whole = F.cur?.kind !== 'device' ? one : null /* on This PC: the phone picked, all of it */
    const name = whole ? whole.name : phoneName(), q = whole ? { path: whole.path } : s.length ? { items: s.map(i => i.path) } : { path: F.cur.path }
    const r = await ask('phones.import', { ...q, name }); if (!r.ok) return say(r.error)
    F.jobs.set('p' + r.data.job, { op: 'import', pct: 0, item: '', state: 'start', at: Date.now(), name, to: r.data.to }); jobs(); toolbar()
  }
  function importEvent(d) {
    const k = 'p' + d.job, j = F.jobs.get(k); if (!j) return
    if (d.state === 'finding') Object.assign(j, { state: 'run', pct: 0, item: d.found ? '(' + d.found.toLocaleString() + ' found)' : '' })
    else if (d.state === 'copying') Object.assign(j, { state: 'run', pct: Math.max(2, d.pct ?? 0), item: d.total ? d.done.toLocaleString() + ' of ' + d.total.toLocaleString() : '' })
    else {
      const got = d.copied ?? 0, days = d.days?.length ?? 0
      Object.assign(j, { state: 'done', ok: d.state === 'done' && !d.stopped, stopped: !!d.stopped, pct: 100, error: d.state === 'failed' ? d.why : null,
        words: d.state !== 'done' ? null : got ? 'Imported ' + got.toLocaleString() + ' into Pictures › ' + String(d.to ?? '').split('\\').pop() + (days > 1 ? ' (' + days + ' days)' : '') + (d.skipped ? ', ' + d.skipped.toLocaleString() + ' there already' : '') : d.total ? 'All ' + d.total.toLocaleString() + ' were already in Pictures' : d.stopped ? null : 'No photos or videos here' })
      if (got && d.to) say('Imported ' + got.toLocaleString() + (got === 1 ? ' photo or video' : ' photos and videos') + ' from ' + j.name + ' into Pictures › ' + d.to.split('\\').pop() + (days > 1 ? ', in ' + days + ' day folders' : '') + '.')
      setTimeout(() => { F.jobs.delete(k); jobs(); toolbar() }, j.ok ? 4200 : 8000)
    }
    jobs(); if (d.state !== 'copying' && d.state !== 'finding') toolbar()
  }
  /* a phone plugged in or out: This PC and the side show it at once (it drops in with the rest of This PC making room); a phone you were
     looking through that is unplugged takes you back to This PC, saying so */
  function phoneEvent(ev, d) {
    if (!F.open && !frame) return
    const mine = i => i.device && (i.path.toLowerCase() === String(d.path).toLowerCase() || i.path.toLowerCase().includes(String(d.id).toLowerCase()))
    if (F.places) { /* the side at once, from the news itself; Windows' own list follows with This PC */
      const devs = (F.places.devices ?? []).filter(i => !mine(i)); if (ev === 'phone.added') devs.push({ name: d.name, path: d.path, dir: true, device: { kind: d.kind } })
      F.places = { ...F.places, devices: devs }; paintSides(F.places)
    }
    if (F.cur?.place === 'this-pc' && F.cur.kind === 'place') {
      if (ev === 'phone.added' && !F.items.some(mine)) show({ ...F.cur, items: [...F.items, { name: d.name, path: d.path, dir: true, device: { kind: d.kind }, type: d.kind === 'camera' ? 'Camera' : d.kind === 'phone' ? 'Phone' : 'Portable device', virtual: true, size: 0, at: 0 }] }, false, null, true)
      else if (ev === 'phone.removed') { const was = F.items.filter(mine); if (was.length) fadeAway(was.map(i => i.path), () => { if (F.cur?.place === 'this-pc') show({ ...F.cur, items: F.items.filter(i => !was.includes(i)) }, false, null, true) }) }
    }
    clearTimeout(phoneEvent.t); phoneEvent.t = setTimeout(() => { sides(); if (F.cur?.place === 'this-pc') go({ place: 'this-pc' }, { push: false, quiet: true }) }, 1800) /* then This PC and the side as Windows has them now */
    if (ev === 'phone.removed' && F.cur && F.cur.place !== 'this-pc' && String(F.cur.path ?? '').toLowerCase().includes(String(d.id).toLowerCase())) { say((d.name || 'The phone') + ' was unplugged.'); F.dir = 'jump'; go({ place: 'this-pc' }, { push: false }) }
  }
  /* what goes away sinks and fades where it stood, then the rest close up (Less motion: it just goes) */
  function fadeAway(paths, then) { /* (not leave: that is the drag's way out of the window) */
    const els = paths.map(p => drawn.get(p)).filter(Boolean); if (calm() || !els.length) return then()
    let left = els.length; const one = () => { if (--left === 0) then() }
    for (const e of els) { e.style.pointerEvents = 'none'; e.animate([{ opacity: 1, translate: '0 0', scale: '1' }, { opacity: 0, translate: '0 16px', scale: '.95' }], { duration: 320, easing: 'cubic-bezier(.55,0,.9,.45)', fill: 'forwards' }).finished.then(one, one) } /* speeding up as it drops, as a thing let go does */
  }

  // Files has the keyboard while it is open and nothing else has it (a button that went away leaves it on the page itself)
  addEventListener('keydown', e => {
    if (F.menu) return menuKey(e)
    const t = e.target; if (!F.open || t.closest?.('.dlg-wrap') || (t !== document.body && t !== document.documentElement && !win.contains(t))) return
    const inBox = t === typed || t === find || t.classList?.contains('fw-ren-in')
    if (!inBox) e.stopPropagation() /* the home screen's own shortcuts wait while Files is in front */
    keys(e, inBox)
  }, true)
  function keys(e, inBox) {
    const k = e.key, ctrl = e.ctrlKey || e.metaKey
    if (ctrl && k.toLowerCase() === 'w') { e.preventDefault(); return close() }
    if ((ctrl && k.toLowerCase() === 'l') || (e.altKey && k.toLowerCase() === 'd')) { e.preventDefault(); return editAddress() }
    if (ctrl && k.toLowerCase() === 'f') { e.preventDefault(); return find.focus() }
    if (e.altKey && k === 'ArrowLeft') { e.preventDefault(); return step(-1) }
    if (e.altKey && k === 'ArrowRight') { e.preventDefault(); return step(1) }
    if (e.altKey && k === 'ArrowUp') { e.preventDefault(); return goUp() }
    if (e.altKey && k.toLowerCase() === 'p') { e.preventDefault(); return togglePv() }
    if (k === 'F5') { e.preventDefault(); return refresh() }
    if (inBox) return
    const s = picked(), n = F.shown.length, per = PER()
    const move = to => { e.preventDefault(); if (!n) return; to = Math.max(0, Math.min(n - 1, to)); pick(to, e.shiftKey ? 'range' : ctrl ? 'focus' : 'one'); reveal(to) }
    const at = F.at < 0 ? -1 : F.at
    if (k === 'ArrowDown') return move(at < 0 ? 0 : at + per)
    if (k === 'ArrowUp') return move(at < 0 ? 0 : at - per)
    if (k === 'ArrowRight' && per > 1) return move(at + 1)
    if (k === 'ArrowLeft' && per > 1) return move(at - 1)
    if (k === 'Home') return move(0)
    if (k === 'End') return move(n - 1)
    if (k === 'PageDown') return move(at + Math.max(1, Math.floor(scroller.clientHeight / RH())) * per)
    if (k === 'PageUp') return move(at - Math.max(1, Math.floor(scroller.clientHeight / RH())) * per)
    if (ctrl && k.toLowerCase() === 'a') { e.preventDefault(); F.sel = new Set(F.shown.map(i => i.path)); for (const [, x] of drawn) dress(x, +x.dataset.i); status(); return toolbar() }
    if (k === ' ' && ctrl && at >= 0) { e.preventDefault(); return pick(at, 'add') }
    if (k === 'Enter') { e.preventDefault(); if (s.length === 1) openIt(s[0]); return }
    if (k === 'Backspace') { e.preventDefault(); return step(-1) }
    if (k === 'F2') { e.preventDefault(); return rename(s.length === 1 ? s[0] : null) }
    if (k === 'Delete') { e.preventDefault(); return remove(s, e.shiftKey || inBin()) }
    if (ctrl && k.toLowerCase() === 'c') { e.preventDefault(); return clip('copy') }
    if (ctrl && k.toLowerCase() === 'x') { e.preventDefault(); return clip('cut') }
    if (ctrl && k.toLowerCase() === 'v') { e.preventDefault(); return paste() }
    if (ctrl && k.toLowerCase() === 'z') { e.preventDefault(); return undo() }
    if (ctrl && e.shiftKey && k.toLowerCase() === 'n') { e.preventDefault(); return newFolder() }
    if (e.shiftKey && k === 'F10' || k === 'ContextMenu') { e.preventDefault(); const r = (drawn.get(s[0]?.path) ?? scroller).getBoundingClientRect(); return menuFor(s, { clientX: r.left + 40, clientY: r.top + 20 }) }
    if (k === 'Escape') { e.preventDefault(); if (F.filter || F.search) clearFind(); else if (F.sel.size) { F.sel.clear(); for (const [, x] of drawn) dress(x, +x.dataset.i); status(); toolbar() } else if (!frame) close(); return } /* in a window of its own Escape never closes it (Explorer's windows stay too) */
    if (k.length === 1 && !ctrl && !e.altKey && /\S/.test(k)) { e.preventDefault(); find.focus(); find.value += k; find.dispatchEvent(new Event('input')) } /* typing filters the folder */
  }

  // ---- doing things
  async function openIt(it) {
    if (!it) return
    if (inBin()) return ask('files.props', { items: [it.path] })
    if (F.search && (it.dir || it.zip)) ask('files.used', { path: it.path }) /* found and opened: it comes first next time */
    if (it.dir || it.zip || it.drive || it.device) { F.dir = 'in'; return go({ path: it.path }) }
    if (!inBin() && await openOwn(it.path, ask, openApp)) return /* pictures, songs and videos: Workstation's own Photos, Music, Videos, where Windows' choice needs Explorer (own.js) */
    const r = await ask('files.run', { path: it.path }); if (r.ok && r.data?.folder) return go({ path: r.data.folder }); if (!r.ok) say(r.error); else if (r.data?.would) say('Test copy: Windows would open ' + it.name + ' with its app.')
  }
  async function job(q) {
    const r = await ask('files.op', q); if (!r.ok) { say(r.error); return null }
    if (r.data?.refused) { say('Test copy: ' + r.data.refused); return null }
    F.jobs.set(r.data.job, { op: r.data.op ?? q.op, pct: 0, item: '', state: 'start', q, at: Date.now() }); jobs(); return r.data.job
  }
  async function clip(how) {
    const s = picked().filter(i => !i.drive); if (!s.length) return
    const r = await ask('files.clip', { how, items: s.map(i => i.path) }); if (!r.ok) return say(r.error)
    F.clip = { count: s.length, cut: how === 'cut', items: s.map(i => i.path) }; for (const [, e] of drawn) dress(e, +e.dataset.i); toolbar()
    say((s.length === 1 ? s[0].name : s.length + ' items') + (how === 'cut' ? ' will move when you paste.' : ' copied. Paste them anywhere, in Files or another app.'))
  }
  async function peek() { const r = await ask('files.clip', { how: 'peek' }); if (r.ok) { F.clip = { count: r.data.count ?? 0, cut: !!r.data.cut, items: r.data.items ?? [] }; for (const [, e] of drawn) dress(e, +e.dataset.i); toolbar() } }
  async function paste() {
    if (!real()) return; const r = await ask('files.clip', { how: 'paste', to: F.cur.path }); if (!r.ok) return say(r.error); if (r.data?.nothing) return say('There is nothing to paste.')
    F.jobs.set(r.data.job, { op: r.data.op, pct: 0, item: '', state: 'start', at: Date.now() }); jobs(); if (F.clip.cut) F.clip = { count: 0, cut: false, items: [] }; toolbar()
  }
  async function newFolder() { if (!real()) return; const n = await job({ op: 'new', to: F.cur.path }); if (n) F.jobs.get(n).then = d => { if (d.ok && d.made?.[0]) afterList(() => { select([d.made[0]]); rename(F.items.find(i => i.path === d.made[0])) }) } }
  async function remove(s, forever) {
    s = s.filter(i => !i.drive); if (!s.length) return
    const what = s.length === 1 ? '"' + s[0].name + '"' : s.length.toLocaleString() + ' items'
    if (forever && !await sure({ title: 'Delete for good?', text: what + (inBin() ? ' will be gone for good.' : ' will be gone for good. It will not go to the Recycle Bin.'), ok: 'Delete for good', no: 'Keep it', danger: true })) return
    job({ op: 'delete', items: s.map(i => i.path), forever: !!forever && !inBin() })
  }
  const restore = s => { if (s.length) job({ op: 'restore', items: s.map(i => i.path) }) }
  async function emptyBin() { const n = F.items.length; if (await sure({ title: 'Empty the Recycle Bin?', text: (n === 1 ? 'The 1 item' : 'All ' + n.toLocaleString() + ' items') + ' in it will be gone for good.', ok: 'Empty it', no: 'Keep them', danger: true })) job({ op: 'empty-bin' }) }
  async function undoCount() { const r = await ask('files.undo?'); if (r.ok) { F.undo = r.data.count ?? 0; F.undoWhat = r.data.what; toolbar() } }
  async function undo() { const r = await ask('files.undo'); if (!r.ok) return say(r.error); if (r.data?.nothing) return say('There is nothing to undo.'); F.jobs.set(r.data.job, { op: 'undo', pct: 0, item: '', state: 'start', at: Date.now() }); jobs() }
  const select = paths => { F.sel = new Set(paths); const i = F.shown.findIndex(x => F.sel.has(x.path)); if (i >= 0) { F.at = F.anchor = i; reveal(i) } paint(true); status(); toolbar() }
  let listed = []; const afterList = f => listed.push(f)

  // ---- rename in place
  function rename(it) {
    if (!it || !(real() || F.search) || it.drive || it.device) return; endRename(false)
    const i = F.shown.indexOf(it); if (i < 0) return; reveal(i); const e = drawn.get(it.path); if (!e) return
    const box = el('input', { class: 'fw-ren-in', value: it.name, spellcheck: false, 'aria-label': 'New name for ' + it.name }), why = el('small', { class: 'fw-ren-why', hidden: true })
    const wrap = el('span', { class: 'fw-ren' }, box, why); e.querySelector('.fw-n').replaceWith(wrap); e.classList.add('renaming'); F.renaming = { it, box, wrap }
    const shake = () => { if (!calm()) phys.push(wrap, { x: 0, vx: 420, k: 1100, d: 16 }) } /* no: a quick shake that dies away */
    box.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); if (BADNAME(box.value.trim()) && box.value.trim() !== it.name) return shake(); endRename(true) } else if (ev.key === 'Escape') { ev.preventDefault(); endRename(false) } })
    box.addEventListener('input', () => { const w = BADNAME(box.value), was = !why.hidden; why.hidden = !w; why.textContent = w ?? ''; if (w && !was) { shake(); if (!calm()) why.animate([{ opacity: 0, translate: '0 -5px' }, { opacity: 1, translate: '0 0' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.3,1.2)' }) } })
    box.addEventListener('blur', () => setTimeout(() => { if (F.renaming?.box === box) endRename(true) }, 80))
    box.focus(); const dot = it.dir ? -1 : it.name.lastIndexOf('.'); box.setSelectionRange(0, dot > 0 ? dot : it.name.length) /* the name, not its extension */
    if (!calm()) { const sp = feel('key'); box.animate([{ scale: '.96 .9', boxShadow: '0 0 0 0 rgba(91,155,255,0)' }, { scale: '1 1', boxShadow: '0 0 0 3px rgba(91,155,255,.2)' }], { duration: sp.duration, easing: sp.easing }) } /* the box pops open round the name */
  }
  function endRename(keepIt) {
    const r = F.renaming; if (!r) return; F.renaming = null; const v = r.box.value.trim(), bad = BADNAME(v)
    if (keepIt && v !== r.it.name && bad) say(bad); else if (keepIt && v !== r.it.name) { F.renamed = r.it.path.slice(0, r.it.path.lastIndexOf('\\') + 1) + v; job({ op: 'rename', path: r.it.path, name: v }) } /* the new name settles in with a glow, not a drop */
    paint(true); scroller.focus({ preventScroll: true })
  }

  // ---- jobs: a line at the bottom for each, and the folder shown again when one ends
  /* each job keeps its pill while it runs (so its bar fills smoothly); a new one rises in, a finished one pops once */
  function jobs() {
    const now = [...F.jobs], had = new Map([...jobsBox.children].map(e => [e.dataset.job, e]))
    put(jobsBox, ...now.map(([n, j]) => {
      const doneBad = j.state === 'done' && !j.ok && !j.stopped, words = j.state === 'done' ? (j.ok ? j.words ?? 'Done' : j.stopped ? j.words ?? 'Stopped' : j.error || (j.errors?.[0] ?? 'Something went wrong')) : (DOING[j.op] ?? 'Working') + (j.item ? ' ' + j.item : '…')
      let e = had.get(String(n)); const fresh = !e, ended = j.state === 'done' && !e?.classList.contains('end')
      if (fresh || ended) e = el('div', { 'data-job': n }, el('span', { class: 'fw-jw' }), j.state !== 'done' ? el('span', { class: 'fw-jbar' }, el('i', { style: 'width:3%' })) : null, j.state !== 'done' ? el('button', { type: 'button', class: 'fw-jstop', onclick: () => typeof n === 'string' && n[0] === 'p' ? ask('phones.stop', { job: +n.slice(1) }) : ask('files.stop', { job: n }) }, 'Stop') : null)
      e.className = 'fw-job' + (j.state === 'done' ? ' end' : '') + (doneBad ? ' bad' : ''); const w = e.querySelector('.fw-jw'); w.textContent = words; w.title = words; const bar = e.querySelector('.fw-jbar i'); if (bar) bar.style.width = (j.pct || 3) + '%'
      if (!calm() && fresh) e.animate([{ opacity: 0, translate: '0 10px', scale: '.94' }, { opacity: 1, translate: '0 0', scale: '1' }], { duration: 420, easing: feel('key').easing })
      else if (!calm() && ended) e.animate([{ scale: '1.08' }, { scale: '1' }], { duration: 420, easing: feel('key').easing })
      return e
    }))
  }
  function jobEvent(d) {
    const j = F.jobs.get(d.job) ?? { op: d.op, at: Date.now() }; F.jobs.set(d.job, j); Object.assign(j, { state: d.state, pct: d.pct ?? j.pct, item: d.item ?? j.item })
    if (d.state === 'done') {
      Object.assign(j, { ok: d.ok, error: d.error, errors: d.errors, stopped: d.stopped })
      if (d.ok && j.op === 'delete' && j.q && !j.q.forever && d.binned === 0 && F.cur?.place !== 'recycle-bin') say('Deleted for good: that drive\'s Recycle Bin is switched off.')
      undoCount()
      if (j.op === 'move' || j.op === 'delete') peek()
      const here = keyOf(F.cur).toLowerCase(), touched = (d.folders ?? []).some(f => f.toLowerCase() === here)
      if (touched || j.op === 'undo') { const then = j.then; go(asTarget(keyOf(F.cur)), { push: false, quiet: true }).then(() => { then?.(d); listed.splice(0).forEach(f => f()) }) } else j.then?.(d)
      if (d.folders?.includes('recycle-bin')) sides()
      setTimeout(() => { F.jobs.delete(d.job); jobs() }, d.ok ? 2200 : 7000)
    }
    jobs(); toolbar()
  }

  // ---- Windows' own right-click menu, in the desktop's glass
  async function menuFor(s, e) {
    menuShut(); const x = e?.clientX ?? 200, y = e?.clientY ?? 200, items = s.map(i => i.path)
    if (!items.length && (!real() || F.search)) return ownMenu(x, y)
    const r = await ask('files.menu', items.length ? { items } : { folder: F.cur.path, extended: !!e?.shiftKey }); if (!r.ok) return say(r.error)
    const ej = s.length === 1 && ['removable', 'cd'].includes(s[0].drive?.kind) ? [{ text: 'Safely remove', own: 'eject', main: true }, { sep: true }] : [] /* a USB drive, card or disc: taken out the way the tray icon did (src/shell/Eject.cs) */
    const extra = items.length ? (F.search && s.length === 1 ? [{ text: 'Open file location', own: 'locate' }, { sep: true }] : ej) : [{ text: 'Refresh', own: 'refresh', keys: 'F5' }, { text: F.view === 'icons' ? 'Show as a list' : 'Show as icons', own: 'view' }, { text: F.hidden ? 'Hide hidden files' : 'Show hidden files', own: 'hidden' }, { text: 'Paste', own: 'paste', keys: 'Ctrl+V', off: !F.clip.count }, { text: 'New folder', own: 'newfolder', keys: 'Ctrl+Shift+N' }, { sep: true }]
    menuShow([...extra, ...r.data.items], x, y, r.data.menu, s)
  }
  function ownMenu(x, y) { menuShow([{ text: 'Refresh', own: 'refresh', keys: 'F5' }, { text: F.view === 'icons' ? 'Show as a list' : 'Show as icons', own: 'view' }, { text: F.hidden ? 'Hide hidden files' : 'Show hidden files', own: 'hidden' }], x, y, 0, []) }
  function menuShow(list, x, y, token, s) {
    let shutT = 0 /* a list beside it waits a moment before closing: the hand crossing the row on its way to it does not close it */
    const boxes = [], open = (l, px, py, level, owner = null, keys = true) => {
      while (boxes.length > level) boxes.pop().remove()
      const box = el('div', { class: 'fw-menu', role: 'menu' }, ...l.map(m => m.sep ? el('i', { class: 'fw-msep', role: 'separator' }) : el('button', { type: 'button', role: 'menuitem', class: 'fw-mi' + (m.main ? ' main' : '') + (m.sub ? ' has' : ''), disabled: !!m.off, 'aria-haspopup': m.sub ? 'menu' : null,
        onpointerenter: ev => { clearTimeout(shutT); const b = ev.currentTarget; if (m.sub) { if (boxes[level + 1]?.owner === b) return; /* its list is already out: not opened again */ shutT = setTimeout(() => { if (!b.isConnected) return; const [sx, sy] = beside(b); open(m.sub, sx, sy, level + 1, b, false) }, boxes.length > level + 1 ? 180 : 60) } else if (boxes.length > level + 1) shutT = setTimeout(() => { while (boxes.length > level + 1) boxes.pop().remove(); for (const x of box.querySelectorAll('.fw-mi.open')) x.classList.remove('open') }, 260) },
        onclick: ev => { ev.stopPropagation(); clearTimeout(shutT); if (m.sub) { const b = ev.currentTarget; if (boxes[level + 1]?.owner === b) { boxes[level + 1].querySelector('.fw-mi:not(:disabled)')?.focus({ preventScroll: true }); return } const [sx, sy] = beside(b); return open(m.sub, sx, sy, level + 1, b) } menuShut(); run(m, token, s, x, y) } },
        el('span', { class: 'fw-mic' + (m.icon ? ' pic' : ''), style: m.icon ? `background-image:url("${m.icon}")` : null }), el('span', { class: 'fw-mt' }, m.text), m.keys ? el('small', {}, m.keys) : null, m.sub ? el('i', { class: 'fw-marrow', 'aria-hidden': 'true' }, '›') : null)))
      document.body.append(box); boxes.push(box); box.level = level; box.owner = owner; box.addEventListener('pointerenter', () => clearTimeout(shutT)) /* reached the list: it stays */; if (owner) { for (const x of owner.parentNode.querySelectorAll('.fw-mi.open')) x.classList.remove('open'); owner.classList.add('open') } /* the row it came from stays lit while its list is out */
      const w = box.offsetWidth, h = box.offsetHeight; let L = px, T = py
      if (L + w > innerWidth - 8) L = level ? Math.max(8, boxes[level - 1].offsetLeft - w - 4) : Math.max(8, innerWidth - w - 8) /* no room on the right: the other side of the menu it came from */
      if (T + h > innerHeight - 8) T = Math.max(8, innerHeight - h - 8)
      box.style.left = L + 'px'; box.style.top = T + 'px'; if (keys) box.querySelector('.fw-mi:not(:disabled)')?.focus({ preventScroll: true }) /* opened by the hand passing over: the keyboard stays where it was */
      if (!calm()) { /* it opens from the corner nearest where you clicked, on a spring, its lines arriving one after another */
        const sp = feel('pane', .6); box.style.transformOrigin = `${px <= L + 4 ? 0 : 100}% ${py <= T + 4 ? 0 : 100}%`
        box.animate(level ? [{ translate: `${L >= px - 4 ? -10 : 10}px 0` }, { translate: '0 0' }] : [{ scale: '.9', translate: `0 ${py <= T + 4 ? -6 : 6}px` }, { scale: '1', translate: '0 0' }], { duration: sp.duration, easing: sp.easing }); box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 130, easing: 'ease-out' }) /* a list beside it slides out from it */
        ;[...box.children].slice(0, 16).forEach((m, i) => m.animate([{ opacity: 0, translate: `${level ? -8 : 0}px ${level ? 0 : -4}px` }, { opacity: 1, translate: '0 0' }], { duration: 240, delay: 20 + i * 13, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' }))
      }
    }
    /* where a list opens beside its line: from where the menu stands (not where it is drawn while it springs open) */
    const beside = item => { const b = item.parentNode; return [b.offsetLeft + b.offsetWidth + 2, b.offsetTop + item.offsetTop - b.scrollTop - 6] }
    F.menu = { boxes, open }; open(list, x, y, 0)
  }
  function menuShut() { if (!F.menu) return; for (const b of F.menu.boxes) b.remove(); F.menu = null }
  function menuKey(e) {
    const b = F.menu.boxes.at(-1), l = [...b.querySelectorAll('.fw-mi:not(:disabled)')], i = l.indexOf(document.activeElement)
    e.stopPropagation()
    if (e.key === 'Escape' || e.key === 'ArrowLeft' && F.menu.boxes.length > 1) { e.preventDefault(); e.stopPropagation(); if (F.menu.boxes.length > 1) { F.menu.boxes.pop().remove(); F.menu.boxes.at(-1).querySelector('.fw-mi')?.focus() } else { menuShut(); scroller.focus() } return }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length]?.focus() }
    else if (e.key === 'ArrowRight' && document.activeElement?.classList.contains('has')) { e.preventDefault(); document.activeElement.click() }
    else if (e.key === 'Tab') e.preventDefault()
  }
  addEventListener('pointerdown', e => { if (F.menu && !e.target.closest('.fw-menu')) menuShut() }, true)
  addEventListener('blur', () => menuShut())
  async function run(m, token, s, x, y) {
    if (m.own) return own(m.own, s, m)
    const r = await ask('files.menu.do', { menu: token, cmd: m.id, at: [Math.round(x), Math.round(y)] }); if (!r.ok) return say(r.error)
    if (r.data?.own) return own(r.data.own, s)
    if (r.data?.would) return say('Test copy: Windows would run "' + m.text + '" here.')
    setTimeout(refresh, 900) /* an add-on's command (7-Zip, New > Text Document...) may have changed the folder; following it shows that too */
  }
  function own(v, s, m) {
    switch (v) {
      case 'refresh': return refresh()
      case 'go': return m?.path ? go(asTarget(m.path)) : null
      case 'view': return setView(F.view === 'icons' ? 'list' : 'icons')
      case 'hidden': F.hidden = !F.hidden; save(); arrange(); paint(true); status(); return toolbar()
      case 'rename': return rename(s[0])
      case 'delete': return remove(s, inBin())
      case 'cut': case 'copy': return clip(v)
      case 'paste': return paste()
      case 'newfolder': return newFolder()
      case 'undelete': return restore(s)
      case 'open': return openIt(s[0] ?? null)
      case 'locate': return locate(s[0] ?? null)
      case 'eject': return ejectDrive(s[0])
    }
  }

  /* Safely remove: Windows asks every program first; the answer says plainly if one still uses the drive, and which */
  async function ejectDrive(it) {
    const letter = it?.path?.[0]; if (!letter) return
    const r = await ask('drive.eject', { letter }); if (!r.ok) return say(r.error)
    if (r.data?.dry) return say('Test copy: ' + it.name + ' was not really taken out.')
    say(r.data?.done ? 'Safe to remove ' + it.name + '.' : it.name + ': ' + (r.data?.why || 'in use.'))
    if (r.data?.done) setTimeout(refresh, 600)
  }

  // ---- the shell core's news
  hear('shell', m => { if (S.screen) return; F.linked = !!m.on; if (F.linked && F.open) { sides(); refresh() } })
  hear('shell.re', m => { const f = typeof m.id === 'string' && F.waiting.get(m.id); if (f) { F.waiting.delete(m.id); f(m) } })
  hear('shell.ev', m => {
    const d = m.data ?? {}
    if (m.ev === 'files.thumb') {
      const k = d.size + '|' + d.path, img = d.img && (d.thumb !== false || takesIcon({ name: d.path, drive: /^[a-z]:\\?$/i.test(d.path), device: /\\\\\?\\/.test(d.path) })) ? d.img : '' /* Windows' icon only where it says more than our drawing (an app's, a drive's...): never its old icons for common kinds */
      F.want.delete(k); F.pics.set(k, img); if (F.pics.size > 6000) F.pics.delete(F.pics.keys().next().value); const e = drawn.get(d.path); if (e && img) dress(e, +e.dataset.i)
      if (img && d.size === 96) for (const t of inner.querySelectorAll('.fw-pk')) if (t.dataset.path === d.path) { t.style.backgroundImage = `url("${img}")`; t.classList.add('pic') } /* a peek on a folder card */
    }
    else if (m.ev === 'files.job') { jobEvent(d); if (d.state === 'done' && F.search && F.open) setTimeout(() => F.search && runSearch(), 350) } /* renamed, deleted or moved from the results: they show as they are now */
    else if (m.ev === 'files.found') found(d)
    else if (m.ev === 'files.index' && F.search?.waiting && d.ready) runSearch()
    else if (m.ev === 'files.changed' && F.open && F.cur?.kind === 'folder' && d.path?.toLowerCase() === F.cur.path.toLowerCase()) refresh()
    else if (m.ev === 'phone.added' || m.ev === 'phone.removed') phoneEvent(m.ev, d)
    else if (m.ev === 'phones.import') importEvent(d)
  })
  const byName = n => Object.entries(PLACE_NAME).find(([, x]) => x.toLowerCase() === String(n ?? '').trim().toLowerCase())?.[0]
  hear('files.open', d => { /* a folder, a file to pick in its folder, a named place, a shell place from the launcher (kind 'shell': a ::{CLSID} or shell: name, or only its name), or one that is not there */
    if (S.screen || frame) return
    const named = d.kind === 'shell' && (byName(d.path) ?? byName(d.name))
    open(d.kind === 'search' ? { search: d.search ?? '' } : d.kind === 'missing' ? { missing: d } : d.kind === 'place' && d.place ? { place: d.place } : named ? { place: named } : { path: d.path }, d.select ?? null)
  }) /* a folder, a file to pick in its folder, a named place, or one that is not there */
  hear('files.find', d => { if (!S.screen && !frame && d.text) open({ search: String(d.text) }) }) /* Tiffany, asked to find a file by voice (voice.mjs) */
  hear('shell.key', d => { if (!S.screen && !frame && d.action === 'files') F.open && !win.contains(document.activeElement) ? scroller.focus() : open(null) })
  addEventListener('focus', () => { if (F.open) peek() }) /* back from another app, which may have copied files */

  const api = { open: t => open(typeof t === 'string' ? (PLACE_NAME[t] ? { place: t } : { path: t }) : t), close, get state() { return { open: F.open, cur: F.cur && { kind: F.cur.kind, path: F.cur.path, place: F.cur.place, n: F.items.length }, shown: F.shown.length, drawn: drawn.size, sel: [...F.sel], view: F.view, by: F.by, down: F.down, hidden: F.hidden, filter: F.filter, back: F.back.length, fwd: F.fwd.length, jobs: [...F.jobs].map(([n, j]) => ({ n, ...j, q: undefined, then: undefined })), clip: F.clip, undo: F.undo, menu: !!F.menu, renaming: !!F.renaming, pics: F.pics.size, search: F.search && { q: F.search.q, n: F.search.items.length, total: F.search.total, ms: F.search.ms, streaming: F.search.streaming, done: F.search.done, waiting: F.search.waiting, inside: F.search.inside, parsed: F.search.parsed, top: F.search.items.slice(0, 5).map(i => i.name) }, kind: F.sk, date: F.sd, wide: F.wide, pv: F.pv, pvFor: F.pvFor, moving: phys.moving() + slams.size, marbleMs: F.marbleMs, dragging: !!drag?.on, marquee: !!mq?.on } }, go: t => go(t), select, at: (t, sel) => open(t, sel), search: q => { find.value = q; F.filter = q; findX.hidden = !q; return runSearch() } }
  window.__files = api; return api
}

// Files in a window of its own (apppage.js, appwin.js): args { target, select } as the desktop's page gave them (no target: Home, as Win+E).
export function filesApp({ root, args, S, title, close }) {
  const f = filesWin({ S, frame: { root, title, close } }), go = a => f.at(a?.target ?? null, a?.select ?? null)
  go(args); return { again: go }
}
