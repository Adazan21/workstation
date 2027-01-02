// Workstation's own small apps for the whole-desktop edition, standing in for Windows apps that can't show without Explorer:
//   Calculator (calc.js) and Clock (clock.js), each in a window of the desktop's glass that you can move, opened from the launcher like
//   any app (searching "calculator" finds it: the shell core lists them, src/shell/OwnApps.cs) or by asking Tiffany;
//   the screen snip's note: after a snip (Win+Shift+S, Print Screen, or Screen snip in the launcher; the overlay itself is the shell
//   core's, src/shell/Snip.cs) a small card shows the picture with Open, Show in Files and Mark up. Open shows it big here; Mark up
//   draws on it with a pen or a highlighter and saves a copy beside it (never over it). With the bar on a window of its own (barwin.js)
//   the note shows there, in front of your apps; Open and Mark up are passed to the desktop's page, which opens the picture's window.
// The clock key on the 3D bar (quick.js) shows the next alarm in its calendar, a button to the Clock, and glows while something rings.
// Nothing here shows in the Alongside edition (Windows' own apps work there): it all waits for the host's {t:'shell'} message, and only
// the main screen (the one with the bar) answers it. Each app is a page module that fills whatever box it is given, so it can also open
// in a window of its own (mountTool, for the page loaded with &app=calc or &app=clock). Where the host has app windows (appwin.js), Calculator,
// Clock and the snip's picture open in normal windows of their own, in front of your apps (openTool and view ask for one first).
//   listens:  {t:'tool.open', tool: calc|clock|snip, tab?}   (the launcher, when the core answers apps.launch with handled: calc/clock/snip)
//             {t:'shell.ev', ev: snip.done|snip.failed|clock.changed|clock.ringing|clock.done}
//   asks the core (as {t:'shell.do', id:'tools:N'}): snip.start, snip.picture, snip.save, clock.* (clock.js)
import { el, host, on, emit, copyText, rest } from './link.js' /* rest: where the bar stands in its place, even while it is hidden (bar3d.js) */
import { openApp } from './appwin.js'
import { calm, go, press } from './motion.js' /* the snip's note moves with weight (refinement pass 4) */

/* Calculator's own look (calc.js draws it; calc.css styles it), loaded once wherever it opens */
const calcCss = () => { if (!document.querySelector('link[data-calc]')) document.head.append(el('link', { rel: 'stylesheet', 'data-calc': '', href: new URL('./calc.css', import.meta.url).href })) }

export function tools({ S, engine, toast, browse }) {
  let shell = false, linked = false, seq = 0, z = 60, made = false, clockState = null
  const waiting = new Map(), wins = new Map(), ears = new Set()
  const ask = (what, o = {}) => new Promise(ok => { const id = 'tools:' + ++seq; waiting.set(id, ok); host({ t: 'shell.do', id, do: what, ...o }); setTimeout(() => { if (waiting.delete(id)) ok({ ok: false, error: 'The desktop\'s shell did not answer.' }) }, 15000) })
  on('shell.re', m => { const f = waiting.get(m.id); if (f) { waiting.delete(m.id); f(m) } })
  let onBar = false /* the bar's own window, in front of apps (barwin.js): the snip's note shows there, as the desktop is under your apps */
  on('shell', m => { if (S.screen) return; if (S.barwin) { onBar = true; make(); return } /* Calculator and Clock live on the desktop's page (their windows are its) */ shell = true; linked = !!m.on; make(); if (linked) ask('clock.state').then(r => { if (r.ok) clocked(r.data) }) })
  on('shell.ev', m => {
    if (S.screen) return; const d = m.data ?? {}
    if (m.ev === 'snip.done' || m.ev === 'snip.failed') { if (onBar ? false : !shell || S.nobar) return; /* with a bar window, only its page shows the note */ if (m.ev === 'snip.done') snipped(d); else toast('The snip did not work: ' + (d.error ?? 'no answer')); return }
    if (!shell) return
    if (/^clock\./.test(m.ev)) { if (m.ev === 'clock.changed') clocked(d); else ask('clock.state').then(r => { if (r.ok) clocked(r.data) }); for (const f of ears) f(m.ev, d) }
  })
  on('tool.open', m => { if (!shell || S.screen) return; if (m.tool === 'snip') setTimeout(() => ask('snip.start', { from: 'apps' }).then(r => { if (!r.ok) toast('The snip could not start: ' + r.error) }), 220) /* the launcher has gone from the screen before the screens are frozen */; else openTool(m.tool, m) })
  function make() { if (made) return; made = true; document.head.append(el('link', { rel: 'stylesheet', href: new URL('./tools.css', import.meta.url).href })) }

  // ---- the apps' windows
  const MODS = {
    calc: () => import('./calc.js').then(m => { calcCss(); return m.calculator({ S, engine, copy: copyText }) }),
    clock: () => import('./clock.js').then(m => m.clockApp({ ask, hear: f => ears.add(f), toast })),
  }
  async function openTool(name, o = {}) {
    if (!MODS[name]) return
    if (openApp(name, o.tab ? { tab: o.tab } : {}, { reuse: true })) return /* a window of its own, in front of your apps (appwin.js) */
    let w = wins.get(name)
    if (!w) { let mod; try { mod = await MODS[name]() } catch (e) { return toast('That app could not open: ' + e.message) } w = frame(name, mod); wins.set(name, w) }
    if (o.tab) w.mod.show?.(o.tab)
    if (w.node.hidden) { w.node.hidden = false; w.node.classList.remove('in'); void w.node.offsetWidth; w.node.classList.add('in'); w.place(); w.mod.shown?.() }
    front(w); (w.node.querySelector('[autofocus]') ?? w.node.querySelector('.tbody button,.tbody input,.tbody [tabindex="0"]') ?? w.node).focus({ preventScroll: true })
  }
  function front(w) { w.node.style.zIndex = String(++z) }
  function frame(name, mod) {
    const close = () => { node.hidden = true; mod.hidden?.(); if (node.contains(document.activeElement)) document.activeElement.blur() }
    const head = el('header', { class: 'thead' }, el('b', { class: 'ttitle' }, mod.title), el('span', { class: 'tslot' }, ...(mod.head ?? [])), el('button', { class: 'tx', type: 'button', 'aria-label': 'Close ' + mod.title, title: 'Close', onclick: close }, '×'))
    const node = el('section', { id: name + '3d', class: 'twin', role: 'dialog', 'aria-label': mod.title, tabindex: -1, hidden: true }, head, el('div', { class: 'tbody' }, mod.node))
    let at = null /* where you moved it to */
    const place = () => {
      const s = mod.size?.() ?? { w: 400, h: 560 }, W = Math.min(s.w, innerWidth - 24), Hh = Math.min(s.h, innerHeight - 24); node.style.width = W + 'px'; node.style.height = Hh + 'px'
      const K = rest(document.querySelector('#shelf3d')), A = rest(document.getElementById('ask')), bottom = K && K.height ? K.top - 34 : A && A.height ? A.top - 14 : innerHeight - 24
      const x = at ? at.x : (innerWidth - W) / 2 + (name === 'clock' ? 260 : name === 'calc' ? -260 : 0), y = at ? at.y : Math.max(12, Math.min(innerHeight - Hh - 12, bottom - Hh))
      node.style.left = Math.round(Math.max(8, Math.min(innerWidth - W - 8, x))) + 'px'; node.style.top = Math.round(Math.max(8, Math.min(innerHeight - Hh - 8, y))) + 'px'
    }
    let drag = null
    head.addEventListener('pointerdown', e => { if (e.button !== 0 || e.target.closest('button,input,select')) return; const r = node.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; head.setPointerCapture(e.pointerId); e.preventDefault() })
    head.addEventListener('pointermove', e => { if (!drag) return; at = { x: e.clientX - drag.dx, y: e.clientY - drag.dy }; place() })
    head.addEventListener('pointerup', () => { drag = null })
    node.addEventListener('pointerdown', () => front(wins.get(name)), true)
    node.addEventListener('keydown', e => { if (mod.key?.(e)) { e.preventDefault(); e.stopPropagation(); return } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() } })
    new ResizeObserver(() => { if (!node.hidden) place() }).observe(mod.node)
    document.body.append(node); addEventListener('resize', () => { if (!node.hidden) place() })
    return { node, mod, place, close }
  }

  // ---- the clock key on the bar: the next alarm in its calendar, and a glow while something rings
  function clocked(d) {
    if (!d || !Array.isArray(d.alarms)) return; clockState = d
    const k = document.getElementById('clock3dkey'); if (k) k.toggleAttribute('data-ring', (d.ringing ?? []).some(r => !r.until))
  }
  S.clockLine = closeCal => {
    if (!shell || !linked) return null
    const d = clockState, skew = d ? d.now - Date.now() : 0, n = Date.now() + skew
    const next = (d?.alarms ?? []).filter(a => a.on && a.next > n).sort((a, b) => a.next - b.next)[0], ring = (d?.ringing ?? []).find(r => !r.until)
    const t = hhmm => { const [h, m] = String(hhmm).split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) }
    const words = ring ? (ring.kind === 'timer' ? 'A timer is ringing' : 'Alarm ringing · ' + t(ring.time)) : next ? 'Next alarm · ' + t(next.time) + (next.next - n < 864e5 ? '' : ', ' + new Date(next.next).toLocaleDateString([], { weekday: 'short' })) + (next.label ? ' · ' + next.label : '') : 'No alarms set'
    return el('div', { class: 'cclock' + (ring ? ' ring' : '') }, el('span', { class: 'qcut' }, words), el('button', { class: 'btn qchip', type: 'button', 'data-k': 'clock-app', onclick: () => { closeCal?.(); openTool('clock', { tab: ring || next ? 'alarms' : undefined }) } }, 'Alarms & timers'))
  }

  // ---- the snip's note, and its picture big with a pen to mark it up
  let card = null, cardT = 0
  function snipped(d) {
    if (d.kind === 'markup') return toast(d.path ? 'Saved a marked-up copy' + (d.clipboard ? ', and copied it' : '') + ': ' + d.name : 'The marked-up copy was made')
    card?.remove(); clearTimeout(cardT)
    const what = d.path && d.clipboard ? 'Copied and saved' : d.path ? 'Saved' : d.clipboard ? 'Copied' : 'Snipped'
    card = el('div', { class: 'snipcard', role: 'status', 'aria-label': 'Snip ' + what.toLowerCase() },
      d.thumb && el('button', { class: 'snipthumb', type: 'button', 'aria-label': 'Open the snip', onclick: () => view(d) }, el('img', { src: d.thumb, alt: '' })),
      el('div', { class: 'snipwords' }, el('b', {}, what), el('small', { title: d.path ?? '' }, d.name ? d.name : d.w + ' × ' + d.h + ' pixels'),
        el('div', { class: 'sniprow' }, d.path && el('button', { class: 'btn', type: 'button', 'data-k': 'open', onclick: () => view(d) }, 'Open'), d.path && el('button', { class: 'btn', type: 'button', 'data-k': 'files', onclick: () => { gone(); browse(d.folder) } }, 'Show in Files'), d.path && el('button', { class: 'btn', type: 'button', 'data-k': 'markup', onclick: () => view(d, true) }, 'Mark up'))),
      el('button', { class: 'tx', type: 'button', 'aria-label': 'Close', onclick: () => gone() }, '×'))
    const left = el('i', { class: 'snipleft', 'aria-hidden': 'true' }); card.append(left)
    for (const n of document.querySelectorAll('.snipcard.leaving')) n.remove()
    document.body.append(card); card.classList.add('in'); land(card)
    /* it goes by itself after 9 s: a thin line along its foot drains away meanwhile; the hand on it (or the keyboard in it) fills it again and holds it */
    let drain = null
    const later = () => { clearTimeout(cardT); cardT = setTimeout(() => gone(), 9000); drain?.cancel(); drain = calm() ? null : left.animate([{ scale: '1 1' }, { scale: '0 1' }], { duration: 9000, easing: 'linear', fill: 'forwards' }) }
    const hold = () => { clearTimeout(cardT); if (!drain) return; const s = getComputedStyle(left).scale; drain.cancel(); drain = null; go(left, [{ scale: s === 'none' ? '1 1' : s }, { scale: '1 1' }], 'glide') }
    card.addEventListener('pointerenter', hold); card.addEventListener('pointerleave', later); card.addEventListener('focusin', hold); later()
    press(card, '.btn,.tx,.snipthumb', .95)
  }
  /* the note arrives with weight: thrown in from the side, it lands a hair past its place and settles; the picture drops into its frame with
     a flash across it, as a camera's shutter; then the words and the buttons, one after another */
  function land(c) {
    if (calm()) return; const low = c.getBoundingClientRect().top > innerHeight / 2
    go(c, [{ opacity: 0, transform: `translate(64px,${low ? 10 : -10}px) scale(.94)` }, { opacity: 1, transform: 'none' }], 'land', { v0: 1.6 })
    const t = c.querySelector('.snipthumb')
    if (t) { go(t.firstChild, [{ transform: 'scale(1.18)' }, { transform: 'none' }], 'land', { delay: 70, fill: 'backwards' }); t.classList.add('flash') }
    ;[c.querySelector('.snipwords>b'), c.querySelector('.snipwords>small'), ...c.querySelectorAll('.sniprow .btn'), c.querySelector('.tx')].filter(Boolean).forEach((n, i) => go(n, [{ opacity: 0, transform: 'translateX(14px)' }, { opacity: 1, transform: 'none' }], 'pane', { delay: 90 + i * 32, fill: 'backwards' }))
  }
  /* it goes: slides off the way it came, speeding up (the page no longer has it; only its picture finishes leaving) */
  const gone = () => {
    clearTimeout(cardT); const c = card; card = null; if (!c) return
    if (calm() || !c.isConnected) return c.remove()
    c.classList.add('leaving'); c.style.pointerEvents = 'none'
    c.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(48px) scale(.96)' }], { duration: 200, easing: 'cubic-bezier(.55,0,.85,.4)', fill: 'forwards' }).finished.then(() => c.remove(), () => c.remove())
  }

  let viewer = null
  on('tool.view', m => { if (shell && !onBar) view(m.d, m.mark) }) /* Open or Mark up on the bar's note: the picture opens from here */
  async function view(d, mark) {
    if (onBar) { gone(); return S.desk?.('emit', { t: 'tool.view', d, mark: !!mark }) }
    gone(); if (d?.path && openApp('snip', { pic: { path: d.path, name: d.name, folder: d.folder }, mark: !!mark })) return /* a window of its own, in front of your apps (appwin.js) */
    viewer?.remove(); viewer = null
    viewer = await snipView(d, mark, { ask, toast, browse, done: () => { viewer = null } })
  }

  window.__tools = { open: openTool, wins: () => [...wins.entries()].filter(([, w]) => !w.node.hidden).map(([k]) => k), close: n => wins.get(n)?.close(), card: () => card, viewer: () => viewer, view, ask }
}

/// One app filling a window of its own (the page loaded with &app=calc or &app=clock): the same module, with no moving or closing of its own.
export async function mountTool(name, root, { S, engine, toast = () => {}, ask, hear }) {
  if (name === 'calc') calcCss()
  const mod = name === 'calc' ? (await import('./calc.js')).calculator({ S, engine, copy: copyText }) : (await import('./clock.js')).clockApp({ ask, hear, toast })
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./tools.css', import.meta.url).href }))
  const node = el('section', { class: 'twin solo', role: 'application', 'aria-label': mod.title }, el('header', { class: 'thead' }, el('b', { class: 'ttitle' }, mod.title), el('span', { class: 'tslot' }, ...(mod.head ?? []))), el('div', { class: 'tbody' }, mod.node))
  node.addEventListener('keydown', e => { if (mod.key?.(e)) { e.preventDefault(); e.stopPropagation() } })
  root.replaceChildren(node); mod.shown?.(); return mod
}

/// The snip's picture big, with a pen and a highlighter to mark it up (a copy is saved beside it, never over it). On the desktop's page
/// (view above), or filling a window of its own (appwin.js, root: its page). done: it was closed. Gives its element, or null if the picture can't be read.
export async function snipView(d, mark, { ask, toast, browse, root = document.body, done = () => {} }) {
  let viewer = null
  const r = await ask('snip.picture', { path: d.path }); if (!r.ok) { toast(r.error || 'The snip could not be shown.'); return null }
  const p = r.data, img = el('img', { class: 'snipimg', src: p.png, alt: 'Your snip, ' + p.w + ' by ' + p.h + ' pixels' })
  const canvas = el('canvas', { class: 'snipdraw', width: p.w, height: p.h, hidden: true }), g = canvas.getContext('2d')
  const strokes = []; let tool = 'pen', color = '#ff4d5e', drawing = null
  const COLORS = [['#ff4d5e', 'Red'], ['#ffd23f', 'Yellow'], ['#3fa7ff', 'Blue'], ['#ffffff', 'White'], ['#111111', 'Black']]
  const redraw = () => { g.clearRect(0, 0, p.w, p.h); for (const s of strokes) line(s) }
  const line = s => { if (s.pts.length < 1) return; g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = s.color; g.globalAlpha = s.tool === 'hi' ? .38 : 1; g.lineWidth = s.width; g.beginPath(); g.moveTo(s.pts[0][0], s.pts[0][1]); for (const q of s.pts.slice(1)) g.lineTo(q[0], q[1]); if (s.pts.length === 1) g.lineTo(s.pts[0][0] + .1, s.pts[0][1]); g.stroke(); g.restore() }
  const pos = e => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) * p.w / b.width, (e.clientY - b.top) * p.h / b.height] }
  const thick = () => Math.max(2, Math.round(Math.max(p.w, p.h) / (tool === 'hi' ? 60 : 280)))
  canvas.addEventListener('pointerdown', e => { if (e.button !== 0) return; canvas.setPointerCapture(e.pointerId); drawing = { tool, color: tool === 'hi' ? (color === '#111111' || color === '#ffffff' ? '#ffd23f' : color) : color, width: thick(), pts: [pos(e)] }; strokes.push(drawing); redraw(); paintBar() })
  canvas.addEventListener('pointermove', e => { if (!drawing) return; drawing.pts.push(pos(e)); redraw() })
  canvas.addEventListener('pointerup', () => { drawing = null })
  const bar = el('div', { class: 'snipbar' })
  const close = () => { viewer?.remove(); viewer = null; done() }
  function paintBar() {
    const b = (t, k, go, cls = 'btn', o = {}) => el('button', { class: cls, type: 'button', 'data-k': k, onclick: go, ...o }, t)
    if (canvas.hidden) bar.replaceChildren(el('b', { class: 'snipname', title: p.path }, d.name), el('span', { class: 'tgap' }),
      b('Mark up', 'markup', () => { canvas.hidden = false; viewer.classList.add('marking'); paintBar() }), b('Copy', 'copy', copyPic), b('Show in Files', 'files', () => { close(); browse(d.folder) }), b('×', 'close', close, 'tx', { 'aria-label': 'Close' }))
    else bar.replaceChildren(
      el('div', { class: 'sniptools', role: 'group', 'aria-label': 'Draw with' }, b('Pen', 'pen', () => { tool = 'pen'; paintBar() }, 'btn' + (tool === 'pen' ? ' on' : ''), { 'aria-pressed': String(tool === 'pen') }), b('Highlighter', 'hi', () => { tool = 'hi'; paintBar() }, 'btn' + (tool === 'hi' ? ' on' : ''), { 'aria-pressed': String(tool === 'hi') })),
      el('div', { class: 'snipcolors', role: 'group', 'aria-label': 'Colour' }, COLORS.map(([c, n]) => el('button', { class: 'snipcolor' + (c === color ? ' on' : ''), type: 'button', 'aria-label': n, 'aria-pressed': String(c === color), style: `--c:${c}`, onclick: () => { color = c; paintBar() } }))),
      b('Undo', 'undo', () => { strokes.pop(); redraw(); paintBar() }, 'btn', { disabled: !strokes.length }), b('Clear', 'clear', () => { strokes.length = 0; redraw(); paintBar() }, 'btn', { disabled: !strokes.length }), el('span', { class: 'tgap' }),
      b('Cancel', 'cancel', () => { strokes.length = 0; redraw(); canvas.hidden = true; viewer.classList.remove('marking'); paintBar() }), b('Save a copy', 'save', save, 'btn main', { disabled: !strokes.length }))
  }
  function flat() { const c = el('canvas', { width: p.w, height: p.h }), x = c.getContext('2d'); x.drawImage(img, 0, 0, p.w, p.h); x.drawImage(canvas, 0, 0); return c }
  async function save() { const r2 = await ask('snip.save', { png: flat().toDataURL('image/png'), near: p.path, from: 'markup' }); if (!r2.ok) return toast(r2.error || 'The copy could not be saved.'); close() }
  async function copyPic() { try { const blob = await new Promise(ok => (canvas.hidden ? (() => { const c = el('canvas', { width: p.w, height: p.h }); c.getContext('2d').drawImage(img, 0, 0); return c })() : flat()).toBlob(ok, 'image/png')); await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Copied the picture') } catch { toast('The picture could not be copied here: it was already copied when you snipped it.') } }
  viewer = el('div', { class: 'snipview', role: 'dialog', 'aria-label': 'Snip ' + d.name, tabindex: -1, onkeydown: e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!canvas.hidden) { canvas.hidden = true; viewer.classList.remove('marking'); strokes.length = 0; redraw(); paintBar() } else close() } else if (e.key === 'z' && e.ctrlKey && strokes.length) { strokes.pop(); redraw(); paintBar() } }, onclick: e => { if (e.target === viewer) close() } },
    el('div', { class: 'snippane' }, bar, el('div', { class: 'snipstage' }, el('div', { class: 'snipfit', style: `aspect-ratio:${p.w}/${p.h}` }, img, canvas))))
  root.append(viewer); paintBar(); viewer.focus({ preventScroll: true })
  if (mark) { canvas.hidden = false; viewer.classList.add('marking'); paintBar() }
  return viewer
}
