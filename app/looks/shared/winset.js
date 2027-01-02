// Windows settings, as Workstation's own pages. In the whole-desktop edition there is no Explorer, and without it Windows can't show
// its Settings app at all, so these pages do its job: Display, Night light, Network & internet, Wi-Fi, Bluetooth & devices, Power & battery
// (winset-net.js), Personalisation, Apps, Startup apps, Default apps, Windows Update,
// Storage, Time and language, Mouse and keyboard, Accounts, Privacy, and (winset-sys.js) Get apps, Windows Security and Backup,
// the Microsoft Store's, Windows Security's and Windows Backup's jobs. Every choice is a button or switch to tap, and anything
// that can't be undone (uninstalling, restarting) asks first.
//
// It is a page of its own: winSettings({ root, page, close }) draws the whole thing (its own list of pages on the left) into any
// element, so it can fill a window of its own as well as the desktop. On the desktop, winEntry() adds one row to Settings, System
// ("Windows settings"), opens the pages over the desktop, and lets quick settings' Display, Night light, Wi-Fi, Network, Bluetooth, Battery
// and Power buttons open them here
// instead of Windows' Settings. None of it shows in the Alongside edition: it waits for {t:'shell'}, which only the whole-desktop
// edition sends. Requests go to the shell core as {t:'shell.do', id, do, ...} and come back as {t:'shell.re', id} (Shell.cs); the
// requests and events are listed in src/shell/WinSettings.cs, WinSettingsMore.cs and WinMore.cs.
import { el, host, engine, on as hear, emit, size as bytes } from './link.js'
import { sure } from './dialog.js'
import { morePages } from './winset-more.js'
import { openApp } from './appwin.js'
import { sysPages, SYS_PAGES } from './winset-sys.js'
import { leftPages, LEFT_PAGES } from './winset-left.js' /* Night light and Keyboards */
import { islandSettings } from './island-settings.js' /* the island's own choices, on the Workstation page */
import { netPages, NET_PAGES } from './winset-net.js' /* Network & internet, Wi-Fi, Bluetooth & devices, Power & battery */
import { feel, Spring, loop } from './motion.js'
import { glassLayer } from './glassart.js' /* crystal facets inside its clear glass */
import { knob, carry, pop, rise, sliders, lightUnder, calm } from './own.js' /* the shared weight: switches' knobs, redraws that don't cut motion off */

const PAGES = [
  ['display', 'Display', 'Screens, size, scale, HDR'], LEFT_PAGES[0] /* Night light */, ...NET_PAGES /* Network & internet, Wi-Fi, Bluetooth & devices, Power & battery: winset-net.js */, ['look', 'Personalisation', 'Picture, light or dark, colour'],
  ['apps', 'Apps', 'Installed apps, uninstalling'], ['startup', 'Startup apps', 'What starts when you sign in'], ['defaults', 'Default apps', 'Which app opens what'],
  ['update', 'Windows Update', 'Updates, restarts, pausing'], ['storage', 'Storage', 'What fills your drives'], ['time', 'Time and language', 'Time zone, clock, keyboards'], LEFT_PAGES[1] /* Keyboards */,
  ['input', 'Mouse and keyboard', 'Pointer speed, scrolling, typing'], ['account', 'Accounts', 'Your account and password'], ['privacy', 'Privacy', 'Camera, microphone, location'],
  ...SYS_PAGES /* Get apps, Windows Security, Backup: winset-sys.js */,
  ['desk', 'Workstation', 'Look, chats, voice, this desktop'] /* Workstation's own, after all of Windows' pages */,
]
const TURN = [[0, 'Landscape'], [90, 'Portrait'], [180, 'Landscape (flipped)'], [270, 'Portrait (flipped)']]
const TOPO = [['extend', 'Extend', 'One big desktop across them'], ['clone', 'Duplicate', 'The same on every screen'], ['internal', 'Only screen 1', 'The others go dark'], ['external', 'Only screen 2', 'Screen 1 goes dark']]
const FIT = { fill: 'Fill', fit: 'Fit', stretch: 'Stretch', tile: 'Tile', center: 'Centre', span: 'Span across screens' }
const PAUSE = [[7, '1 week'], [14, '2 weeks'], [21, '3 weeks'], [28, '4 weeks'], [35, '5 weeks']]
let seq = 0
const waiting = new Map()
let heard = false
const listen = () => { if (heard) return; heard = true; hear('shell.re', m => { const f = waiting.get(m.id); if (f) { waiting.delete(m.id); f(m) } }) }
/* ids of their own ('w1'...), so answers never mix with the bar's or quick settings' */
export const ask = (what, o = {}, ms = 60000) => new Promise(ok => { listen(); const id = 'w' + ++seq; waiting.set(id, ok); host({ t: 'shell.do', id, do: what, ...o }); setTimeout(() => { if (waiting.delete(id)) ok({ ok: false, error: 'The shell did not answer.' }) }, ms) })
const toast = t => emit({ t: 'toast', text: t })
const day = iso => { if (!iso) return 'never'; const d = new Date(iso), n = new Date(), y = new Date(+n - 864e5), t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); return d.toDateString() === n.toDateString() ? 'today, ' + t : d.toDateString() === y.toDateString() ? 'yesterday, ' + t : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }) }
const untilDay = iso => new Date(iso).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many)

/** Draws the Windows settings pages into root. page: which one to show first. close: what the Close button does. */
export function winSettings({ root, page = 'display', close, extra = {} }) {
  const D = {} /* what each page last read: D.display, D.look... */
  let now = PAGES.some(p => p[0] === page) ? page : 'display', pick = null, appQ = '', appSort = 'name', picFor = 'all', keep = null, upd = null, sizes = {}
  root.classList.add('winset')
  const say = t => el('p', { class: 'muted ws-say' }, t)
  const btn = (label, fn, main, more = {}) => el('button', { class: 'btn' + (main ? ' main' : ''), type: 'button', onclick: fn, ...more }, label)
  const row = (title, note, ...right) => el('div', { class: 'set ws-row', style: 'cursor:default' }, el('span', {}, el('b', {}, title), note ? el('small', {}, note) : ''), right.length ? el('div', { class: 'ws-right' }, ...right.filter(Boolean)) : '')
  const flip = (title, note, on, fn, more = {}) => el('label', { class: 'set ws-row' }, el('span', {}, el('b', {}, title), note ? el('small', {}, note) : ''), el('input', { type: 'checkbox', role: 'switch', checked: !!on, 'aria-label': title, onchange: e => fn(e.target.checked), ...more }))
  const choose = (list, cur, fn) => el('div', { class: 'choose ws-choose' }, list.map(([id, name, note]) => el('button', { type: 'button', 'aria-pressed': id === cur, 'data-id': id, onclick: () => fn(id) }, el('b', {}, name), note ? el('small', {}, note) : '')))
  const select = (label, list, cur, fn, wide) => el('select', { class: 'ws-sel' + (wide ? ' wide' : ''), 'aria-label': label, onchange: e => fn(e.target.value) }, list.map(([v, t]) => el('option', { value: v, selected: String(v) === String(cur) }, t)))
  const wait = t => [say(t ?? 'Asking Windows…')]
  const test = d => d?.test ? el('p', { class: 'ws-test' }, 'Test copy of the shell: nothing is really changed.') : ''
  /* a change: asks the shell, then reads the page again; a refusal is said in plain words */
  const change = async (what, o, again = now) => { const r = await ask(what, o); if (!r.ok) toast(r.error || 'That did not work.'); else if (r.data?.dry) toast('Test copy: nothing was changed.'); await load(again); return r }

  const nav = el('nav', { class: 'ws-nav', 'aria-label': 'Windows settings' })
  const main = el('main', { class: 'ws-main', tabindex: '-1' })
  root.replaceChildren(el('div', { class: 'ws-frame' }, el('header', { class: 'ws-head' }, el('h2', {}, 'Windows settings'), close ? btn('Close', close) : ''), el('div', { class: 'ws-body' }, nav, main)))
  /* its glass (glassart.js): clear with a slight tint, crystal facets fanned out of its corners with fine refractions through them; over the
     desktop with its own rim of light, in a window of its own plain (the window is its frame) and clear under the title bar */
  { const alone = root.id !== 'winset'; const l = glassLayer(root, 'facets', { radius: alone ? 0 : 18, top: alone ? 30 : 0 }); if (alone) l.el.classList.add('gxa-flat') }
  /* weight: a switch's knob travels with mass (own.js), sliders hold and follow, a press lights the button under the finger */
  root.addEventListener('change', e => { const i = e.target; if (i.matches?.('input[role=switch]')) knob(i, i.checked) })
  sliders(root); lightUnder(root, '.btn,.ws-choose button,.ws-tab')
  /* a choice (a row of buttons with one picked: a power mode, how the screens are used...): tapped, the pick's ring glides over to it the
     way the page light does, its leading edge ahead of the trailing one, so it stretches on the way and gathers itself as it lands; the one
     tapped is picked at once (Windows' answer then draws it the same, or back if it said no). The ring is its own element in the page,
     there only while it moves (refinement pass 5) */
  let flying = null /* { ids, n: the ring, l: its loop } */
  const idsOf = c => [...c.querySelectorAll('button[data-id],button[data-k]')].map(b => b.dataset.id ?? b.dataset.k).join('|')
  const boxIn = b => { const r = b.getBoundingClientRect(), m = main.getBoundingClientRect(); return [r.left - m.left + main.scrollLeft, r.top - m.top + main.scrollTop, r.right - m.left + main.scrollLeft, r.bottom - m.top + main.scrollTop] }
  const going = on => { for (const c of main.querySelectorAll('.ws-choose')) if (flying && idsOf(c) === flying.ids) c.classList.toggle('ws-going', on) }
  function travel(from, to) {
    const c = to.closest('.ws-choose'); from.setAttribute('aria-pressed', 'false'); to.setAttribute('aria-pressed', 'true')
    if (calm()) return
    const a = boxIn(from), b = boxIn(to), n = flying?.n ?? el('i', { class: 'ws-travel', 'aria-hidden': 'true' })
    const E = flying?.e ?? a.map(x => new Spring(x)), right = b[0] > a[0] + 1, down = b[1] > a[1] + 1, S = [620, 44], W = [290, 27]
    /* the edge in front is the stiffer spring: it reaches the new choice first, the one behind catches up */
    ;[[E[0], !right], [E[1], !down], [E[2], right], [E[3], down]].forEach(([s, lead]) => { [s.k, s.c] = lead ? S : W })
    E.forEach((s, i) => s.set(b[i])); flying?.l.stop()
    const paint = () => { const [l, t, r, d] = E.map(s => s.x[0]); n.style.transform = `translate(${l.toFixed(1)}px,${t.toFixed(1)}px)`; n.style.width = Math.max(8, r - l).toFixed(1) + 'px'; n.style.height = Math.max(8, d - t).toFixed(1) + 'px' }
    const l = loop(dt => { const m = E.map(s => s.step(dt)).some(Boolean); paint(); if (!m) land(); return m })
    flying = { ids: idsOf(c), n, e: E, l }; going(true); if (!n.isConnected) main.append(n); paint(); n.classList.remove('off'); l.go()
    function land() { const f = flying, here = to.isConnected ? to : [...main.querySelectorAll('.ws-choose')].find(x => idsOf(x) === f.ids)?.querySelector('button[aria-pressed=true]'); going(false); pop(here, .97); n.classList.add('off'); setTimeout(() => { if (flying === f) { flying = null; n.remove() } }, 260) } /* it lands with a small squash, and its own ring takes over as this one fades */
  }
  root.addEventListener('click', e => { const b = e.target.closest?.('.ws-choose button'); if (!b || b.disabled || b.getAttribute('aria-pressed') === 'true' || b.closest('.dis')) return; const o = b.closest('.ws-choose').querySelector('button[aria-pressed=true]'); if (o && o !== b) travel(o, b) }, true)

  /* the light behind the page you are on glides between pages: its leading edge a little ahead of the trailing one, so it stretches
     on the way and gathers itself as it lands (two springs, stepped only while it moves) */
  const glide = el('i', { class: 'ws-glide', 'aria-hidden': 'true' })
  let tp = null, bt = null, side = null /* its top edge, its bottom edge, and [left, width] */
  const paintGlide = () => { const a = Math.min(tp.x[0], bt.x[0]), b = Math.max(tp.x[0], bt.x[0]), [x, w] = side.x; glide.style.transform = `translate(${x.toFixed(1)}px,${a.toFixed(1)}px)`; glide.style.width = w.toFixed(1) + 'px'; glide.style.height = (b - a).toFixed(1) + 'px' }
  const glider = loop(dt => { const m = [tp.step(dt), bt.step(dt), side.step(dt)].some(Boolean); paintGlide(); return m })
  function place(jump) {
    const b = nav.querySelector('.ws-tab[aria-current=page]'); if (!b || !b.offsetWidth) { glide.style.opacity = '0'; return }
    const hid = glide.style.opacity === '0'; glide.style.opacity = ''
    const top = b.offsetTop, bot = top + b.offsetHeight, sx = [b.offsetLeft, b.offsetWidth]
    if (!tp || jump || hid || calm()) { tp = new Spring(top); bt = new Spring(bot); side = new Spring(sx, 420, 34); glider.stop(); paintGlide(); return }
    /* the edge in front (the bottom one going down, the top one going up) is the stiffer spring; a move already on its way carries on */
    const down = top > tp.to[0], S = [620, 44], W = [290, 27]
    ;[tp.k, tp.c] = down ? W : S; [bt.k, bt.c] = down ? S : W
    tp.set(top); bt.set(bot); side.set(sx); glider.go()
  }
  { let w = -1; new ResizeObserver(() => { if (nav.clientWidth === w) return; w = nav.clientWidth; requestAnimationFrame(() => place(true)) }).observe(nav) } /* a new width (the narrow layout, a window resized): straight there */

  function drawNav() { nav.replaceChildren(glide, ...PAGES.map(([id, name, note]) => el('button', { type: 'button', class: 'ws-tab', 'data-page': id, 'aria-current': id === now ? 'page' : null, onclick: () => go(id) }, el('b', {}, name), el('small', {}, note)))); place() }
  /* a page comes in with momentum: one further down the list from the right, one further up from the left, on a spring with a hint
     of overshoot; its rows follow a moment after each other once Windows has answered */
  let entering = false, visits = 0 /* each time a page is gone to: its first reading then is its arrival (winset-net.js) */
  async function go(id) {
    const from = PAGES.findIndex(p => p[0] === now), to = PAGES.findIndex(p => p[0] === id)
    visits++; now = id; pick = null; drawNav(); entering = from !== to; draw(); main.scrollTop = 0
    if (from !== to && !calm()) { for (const a of main.getAnimations()) if (a.id === 'w:page') a.cancel(); main.animate([{ transform: `translateX(${to > from ? 46 : -46}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { ...feel('pane', 1.5), id: 'w:page' }) }
    await load(id)
  }
  const READ = {
    display: () => ask('win.display'), look: () => Promise.all([ask('win.look'), D.pictures ? null : ask('win.look.pictures')]).then(([a, b]) => { if (b?.ok) D.pictures = b.data.pictures; return a }),
    apps: () => ask('win.apps.list'), startup: () => ask('win.startup.list'), defaults: () => ask('win.defaults'), update: () => ask('win.update'),
    storage: () => ask('win.storage'), time: () => ask('win.time'), input: () => Promise.all([ask('win.input'), ask('switcher.get')]).then(([a, b]) => { if (a.ok && b?.ok) a.data.switcher = b.data; return a }) /* with Alt+Tab's choice (src/shell/Switcher.cs) */, account: () => ask('win.account'), privacy: () => ask('win.privacy'),
    getapps: () => sys.read.getapps(), security: () => sys.read.security(), backup: () => sys.read.backup(),
    nightlight: () => left.read.nightlight(), keyboards: () => left.read.keyboards(),
    network: () => net.read.network(), wifi: () => net.read.wifi(), bluetooth: () => net.read.bluetooth(), power: () => net.read.power(),
  }
  async function load(id = now) { if (!READ[id]) { D[id] = {}; if (id === now) draw(); return } const r = await READ[id]?.(); if (!r) return; D[id] = r.ok ? r.data : { error: r.error }; if (id === now) draw() }
  function draw() {
    const d = D[now], f = BODY[now]
    const keepScroll = main.scrollTop, had = document.activeElement?.closest?.('.winset [data-k]')?.dataset.k
    /* drawn again without cutting off what moves in it: a knob on its way, rows still rising (own.js carry) */
    carry(main, () => main.replaceChildren(el('h3', { class: 'ws-title' }, PAGES.find(p => p[0] === now)[1]), ...[].concat(!d ? wait() : d.error ? [say(d.error), btn('Try again', () => load())] : [test(d), ...[].concat(f(d))])))
    main.scrollTop = keepScroll; if (had) main.querySelector(`[data-k="${had}"]`)?.focus?.()
    if (flying) { main.append(flying.n); going(true) } /* a choice's ring on its way carries on over the page drawn again */
    if (entering && d) { entering = false; rise([...main.children].slice(1), { stagger: 14, by: 8 }) }
  }

  // ---- Display
  function display(d) {
    const S = d.screens ?? [], sel = S.find(s => s.id === pick) ?? S.find(s => s.main) ?? S[0]
    if (!sel) return [say('Windows says no screen is showing anything.')]
    pick = sel.id
    const set = o => change('win.display.set', { screen: sel.id, ...o }).then(r => { if (r.ok && r.data?.keep) askKeep(r.data.keep) })
    const out = []
    /* the screens as they stand, to tap one */
    const L = Math.min(...S.map(s => s.x)), T = Math.min(...S.map(s => s.y)), R = Math.max(...S.map(s => s.x + s.width)), B = Math.max(...S.map(s => s.y + s.height))
    const k = Math.min(520 / (R - L), 150 / (B - T))
    out.push(el('div', { class: 'ws-map', style: `height:${Math.round((B - T) * k) + 24}px` }, el('div', { class: 'ws-mapin', style: `width:${Math.round((R - L) * k)}px;height:${Math.round((B - T) * k)}px` },
      S.map(s => el('button', { type: 'button', class: 'ws-screen', 'data-k': 'screen:' + s.number, 'aria-pressed': s.id === sel.id, 'aria-label': 'Screen ' + s.number + ': ' + s.name, title: s.name, onclick: () => { pick = s.id; draw() },
        style: `left:${Math.round((s.x - L) * k)}px;top:${Math.round((s.y - T) * k)}px;width:${Math.max(28, Math.round(s.width * k) - 4)}px;height:${Math.max(22, Math.round(s.height * k) - 4)}px` },
        el('b', {}, String(s.number)), s.main ? el('small', {}, 'Main') : '')))))
    if (S.length > 1) out.push(el('h4', {}, 'How the screens are used'), choose(TOPO.map(([id, n, note]) => [id, id === 'internal' ? 'Only screen 1' : id === 'external' ? 'Only screen 2' : n, note]), d.topology, id => change('win.display.set', { topology: id }).then(r => { if (r.ok && r.data?.keep) askKeep(r.data.keep) })))
    out.push(el('h4', {}, 'Screen ' + sel.number + ': ' + sel.name + (sel.main ? ' (main)' : '')))
    const size = sel.sizes.find(z => z.width === sel.width && z.height === sel.height) ?? { hz: [sel.hz] }
    out.push(row('Size', 'How much fits on the screen (its resolution). The recommended size is the sharpest.',
      select('Size of screen ' + sel.number, sel.sizes.map(z => [z.width + 'x' + z.height, z.width + ' × ' + z.height + (z.native ? ' (recommended)' : '')]), sel.width + 'x' + sel.height, v => { const [w, h] = v.split('x').map(Number); set({ width: w, height: h }) })))
    out.push(row('Refresh rate', 'How many times a second the picture is redrawn. Higher looks smoother.',
      select('Refresh rate of screen ' + sel.number, size.hz.map(h => [h, h + ' Hz']), sel.hz, v => set({ hz: +v }))))
    out.push(row('Scale', 'How big words, apps and buttons are. Apps that are open may need a restart to look sharp.',
      select('Scale of screen ' + sel.number, sel.scales.map(p => [p, p + '%' + (p === sel.recommendedScale ? ' (recommended)' : '')]), sel.scale, v => set({ scale: +v }))))
    out.push(row('Which way up', 'Turn the picture for a screen standing on its side.', select('Which way up is screen ' + sel.number, TURN, sel.orientation, v => set({ orientation: +v }))))
    if (sel.hdr?.supported) out.push(flip('HDR', 'Brighter highlights and richer colour in games and videos made for it.', sel.hdr.on, on => set({ hdr: on })))
    if (S.length > 1) {
      if (!sel.main) out.push(row('Main screen', 'Where new apps open, and where the desktop\'s bar sits.', btn('Make this the main screen', () => set({ main: true }), false, { 'data-k': 'main' })))
      const others = S.filter(s => s.id !== sel.id)
      out.push(el('h4', {}, 'Where it stands'), say('Put screen ' + sel.number + ' beside another, the way they stand on your desk, so the mouse moves across in the right place.'))
      for (const o of others) out.push(row('Beside screen ' + o.number, o.name, ...[['left', 'Left of it'], ['right', 'Right of it'], ['above', 'Above'], ['below', 'Below']].map(([p, t]) => btn(t, () => set({ place: p, beside: o.id }), false, { 'data-k': 'place:' + p + ':' + o.number }))))
    }
    out.push(el('h4', {}, 'Night light'), row('Night light', d.nightLight?.on === true ? 'On: warmer colours to help you sleep.' : d.nightLight?.on === false ? 'Off.' : 'Windows didn\'t say.',
      btn('Night light settings', () => go('nightlight'), false, { 'data-k': 'night' })))
    return out
  }
  /* "Keep these display settings?": back by itself in 15 seconds, as Windows does. A ring drains smoothly round the seconds left
     (one animation for the whole time, on the graphics card); the number pops a little each second, and in the last five the ring
     and the number warm to amber and the pop grows, so it is clear time is short without anything flashing */
  function askKeep(k) {
    keep?.end(); const wrap = el('div', { class: 'dlg-wrap ws-keep' }), left = el('p', { 'aria-live': 'polite' })
    let n = k.seconds ?? 15, done = false; const all = Math.max(1, n), R = 21, C = 2 * Math.PI * R
    const num = el('b', { class: 'ws-kn' }, String(n))
    const ring = el('div', { class: 'ws-kring', 'aria-hidden': 'true' }, el('i', { innerHTML: `<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="${R}" class="ws-k0"/><circle cx="26" cy="26" r="${R}" class="ws-k1" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="0" transform="rotate(-90 26 26)"/></svg>` }), num)
    const arc = () => ring.querySelector('.ws-k1')
    const end = () => { if (done) return; done = true; clearInterval(t); wrap.classList.remove('on'); setTimeout(() => wrap.remove(), 240); if (keep?.token === k.token) keep = null }
    const answer = async yes => { end(); const r = await ask('win.display.keep', { token: k.token, keep: yes }); if (!r.ok) toast(r.error); load('display') }
    const tick = () => {
      const s = Math.max(0, n); left.textContent = 'If you don\'t answer, it goes back to how it was in ' + plural(s, 'second', 'seconds') + '.'
      num.textContent = String(s); wrap.classList.toggle('late', s <= 5)
      if (calm()) arc().setAttribute('stroke-dashoffset', (C * (1 - s / all)).toFixed(2)) /* Less motion: the ring steps once a second */
    }
    const t = setInterval(() => { n--; tick(); if (n >= 0) pop(num, n <= 5 ? 1.3 : 1.16) }, 1000); tick()
    wrap.append(el('div', { class: 'dlg', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': 'Keep these display settings?' }, el('h3', {}, 'Keep these display settings?'), el('div', { class: 'ws-krow' }, ring, left),
      el('div', { class: 'btns' }, el('button', { class: 'btn', type: 'button', 'data-k': 'undo', onclick: () => answer(false) }, 'Go back'), el('button', { class: 'btn main', type: 'button', 'data-k': 'keep', onclick: () => answer(true) }, 'Keep changes'))))
    document.body.append(wrap); requestAnimationFrame(() => { wrap.classList.add('on'); wrap.querySelector('.btn.main').focus() })
    if (!calm()) arc().animate([{ strokeDashoffset: 0 }, { strokeDashoffset: C }], { duration: all * 1000, easing: 'linear', fill: 'forwards', id: 'w:drain' })
    keep = { token: k.token, end }
  }

  // ---- Personalisation
  function look(d) {
    const W = d.wallpaper ?? {}, scr = W.screens ?? [], out = []
    const cur = scr.find(s => picFor === 'all' ? s.main : s.id === picFor) ?? scr[0], thumb = (D.pictures ?? []).find(p => p.path === cur?.picture)?.thumb
    out.push(el('div', { class: 'ws-preview' }, el('div', { class: 'ws-pic', style: thumb ? `background-image:url("${thumb}")` : '' }, thumb ? '' : el('small', {}, cur?.picture ? 'No small copy of this picture' : 'No picture')),
      el('div', {}, el('b', {}, 'Desktop picture'), el('small', {}, cur?.picture ? cur.picture.split(/[\\/]/).pop() : 'None'), say('Workstation\'s own scene is drawn in front of Windows\' picture; your Workstation backgrounds are in Settings, Look. This is the picture Windows and its apps use.'))))
    if (scr.length > 1) out.push(row('For which screen', 'One picture for all of them, or a different one on each.', ...[['all', 'All screens'], ...scr.map((s, i) => [s.id, 'Screen ' + (i + 1)])].map(([id, t]) => btn(t, () => { picFor = id; draw() }, picFor === id, { 'aria-pressed': picFor === id, 'data-k': 'for:' + id }))))
    out.push(el('div', { class: 'ws-pics' }, (D.pictures ?? []).map(p => el('button', { type: 'button', class: 'ws-thumb', title: p.name, 'aria-label': 'Use ' + p.name, 'aria-pressed': p.path === cur?.picture, 'data-k': 'pic:' + p.name, style: p.thumb ? `background-image:url("${p.thumb}")` : '', onclick: () => change('win.look.set', { picture: p.path, screen: picFor }) })),
      el('button', { type: 'button', class: 'ws-thumb ws-browse', 'data-k': 'browse', onclick: async () => { const r = await ask('win.look.browse', {}, 600000); if (r.ok && r.data?.path) { D.pictures = [{ path: r.data.path, name: r.data.path.split(/[\\/]/).pop(), thumb: r.data.thumb }, ...(D.pictures ?? [])]; change('win.look.set', { picture: r.data.path, screen: picFor }) } else if (r.data?.dry) toast('Test copy: nothing was changed.') } }, 'Browse…')))
    out.push(row('How it fits', 'Fill crops the edges; Fit shows all of it with bands; Span stretches one picture across every screen.', select('How the picture fits', (W.fits ?? Object.keys(FIT)).map(f => [f, FIT[f] ?? f]), W.fit, v => change('win.look.set', { fit: v }))))
    out.push(el('h4', {}, 'Light or dark'), row('Apps', 'How apps look.', ...[[false, 'Light'], [true, 'Dark']].map(([v, t]) => btn(t, () => change('win.look.set', { appsDark: v }), d.appsDark === v, { 'aria-pressed': d.appsDark === v, 'data-k': 'apps:' + t }))),
      row('Windows', 'Windows\' own menus and windows.', ...[[false, 'Light'], [true, 'Dark']].map(([v, t]) => btn(t, () => change('win.look.set', { windowsDark: v }), d.windowsDark === v, { 'aria-pressed': d.windowsDark === v, 'data-k': 'windows:' + t }))),
      flip('See-through effects', 'Windows and menus let a little of what is behind them show through.', d.transparency, on => change('win.look.set', { transparency: on }), { 'data-k': 'transparency' }))
    out.push(el('h4', {}, 'Accent colour'), flip('Pick it from my desktop picture', 'Windows chooses a colour that goes with the picture.', d.accentAuto, on => change('win.look.set', { accentAuto: on }), { 'data-k': 'auto' }),
      el('div', { class: 'ws-swatches', role: 'group', 'aria-label': 'Accent colours' }, (d.accents ?? []).map(c => el('button', { type: 'button', class: 'ws-swatch', title: c, 'aria-label': 'Accent ' + c, 'aria-pressed': c.toUpperCase() === (d.accent ?? '').toUpperCase(), 'data-k': 'accent:' + c, style: `--c:${c}`, onclick: () => change('win.look.set', { accent: c }) }))),
      flip('Accent colour on title bars', 'The top edge and border of every window take the colour.', d.accentOnBars, on => change('win.look.set', { accentOnBars: on }), { 'data-k': 'bars' }))
    return out
  }

  // ---- Apps
  function apps(d) {
    const all = (d.apps ?? []).map(a => ({ ...a, size: a.size ?? sizes[a.id] ?? null })), q = appQ.trim().toLowerCase()
    const shown = all.filter(a => !q || (a.name + ' ' + (a.publisher ?? '')).toLowerCase().includes(q)).sort(appSort === 'size' ? (a, b) => (b.size ?? -1) - (a.size ?? -1) : appSort === 'new' ? (a, b) => String(b.installed ?? '').localeCompare(String(a.installed ?? '')) : (a, b) => a.name.localeCompare(b.name))
    const total = all.reduce((n, a) => n + (a.size ?? 0), 0)
    const search = el('input', { class: 'dlg-in ws-search', type: 'search', value: appQ, placeholder: 'Find an app', 'aria-label': 'Find an app', 'data-k': 'find', oninput: e => { appQ = e.target.value; clearTimeout(search.t); search.t = setTimeout(draw, 120) } })
    return [say(plural(all.length, 'app', 'apps') + ' installed' + (total ? ', using ' + bytes(total) : '') + '.'),
      el('div', { class: 'ws-tools' }, search, select('Sort apps', [['name', 'By name'], ['size', 'Biggest first'], ['new', 'Newest first']], appSort, v => { appSort = v; draw() })),
      shown.length ? '' : say('No app matches "' + appQ + '".'),
      el('div', { class: 'ws-list' }, shown.map(a => el('div', { class: 'ws-app', 'data-app': a.id },
        el('span', { class: 'ws-name' }, el('b', { title: a.name }, a.name), el('small', { title: [a.publisher, a.version].filter(Boolean).join(' · ') }, [a.publisher, a.version ? 'version ' + a.version : null, a.kind === 'store' ? 'Store app' : null, a.installed ? 'installed ' + a.installed : null].filter(Boolean).join(' · ') || ' ')),
        el('span', { class: 'ws-size' }, a.size != null ? bytes(a.size) : ''),
        a.canRemove ? btn('Uninstall', () => uninstall(a), false, { 'data-k': 'un:' + a.id }) : el('small', { class: 'ws-size' }, 'Can\'t be removed'))))]
  }
  async function uninstall(a) {
    const yes = await sure({ title: 'Uninstall ' + a.name + '?', text: a.kind === 'store' ? 'It is removed for you, with its own saved data. You can get it again from the Microsoft Store.' : 'Its own uninstaller opens and does the rest. Windows may ask for your permission first.', ok: 'Uninstall', no: 'Keep it', danger: true })
    if (!yes) return
    const r = await ask('win.apps.uninstall', { app: a.id })
    toast(!r.ok ? r.error || 'It could not be uninstalled.' : r.data?.dry ? 'Test copy: nothing was uninstalled.' : a.kind === 'store' ? 'Removing ' + a.name + '…' : a.name + '\'s uninstaller is open.')
  }

  // ---- Startup apps
  function startup(d) {
    const l = d.apps ?? []
    if (!l.length) return [say('Nothing starts by itself when you sign in.')]
    return [say('These start by themselves when you sign in. Fewer means a quicker start. Switching one off only stops it starting; it stays installed.'),
      ...l.map(a => a.canSwitch ? flip(a.name, [a.publisher, a.where === 'you' ? 'for you' : 'for everyone on this PC'].filter(Boolean).join(' · '), a.on, on => change('win.startup.set', { app: a.id, on }), { 'data-k': 'st:' + a.id })
        : row(a.name, a.ours ? 'Workstation itself: switch it in Workstation\'s Settings, System.' : 'Runs once, at the next sign-in.', el('small', { class: 'ws-size' }, a.on ? 'On' : 'Off')))]
  }

  // ---- Default apps
  function defaults(d) {
    const kinds = d.kinds ?? []
    return [say('Which app opens each kind of file and link. Windows only lets its own chooser change these: Change opens it; tick "Always use this app" there.'),
      ...kinds.map(k => { const apps = [...new Set(k.types.map(t => t.app ?? 'Nothing yet'))], file = k.types.find(t => !t.link) ?? k.types[0]
        return row(k.label, (apps.length === 1 ? apps[0] : apps.join(', ')) + ' · ' + k.types.map(t => t.type).join(' '), btn('Change', async () => { const r = await ask('win.defaults.change', { type: file.type }, 600000); if (!r.ok) toast(r.error || 'Windows\' chooser could not open.'); else if (r.data?.dry) toast('Test copy: nothing was changed.'); load('defaults') }, false, { 'data-k': 'def:' + k.id })) }),
      say('A browser can also make itself the default for links from its own settings.')]
  }

  // ---- Windows Update
  function update(d) {
    const u = d.updates ?? [], need = u.filter(x => !x.optional), opt = u.filter(x => x.optional), going = upd ?? (d.status === 'installing' ? { step: 'install' } : null)
    const words = d.status === 'checking' ? ['Looking for updates…', 'This can take a few minutes.'] : going ? ['Installing updates…', going.title ? (going.step === 'download' ? 'Downloading ' : 'Installing ') + (going.n > 1 ? going.i + ' of ' + going.n + ': ' : '') + going.title : 'Windows Update is at work.']
      : d.restart ? ['Restart to finish installing', 'Windows has updates ready that need a restart.'] : d.paused ? ['Updates are paused', 'Until ' + untilDay(d.paused.until) + '.'] : need.length ? [plural(need.length, 'update is', 'updates are') + ' waiting', 'Install them when it suits you.'] : ['You\'re up to date', 'Windows will keep looking by itself.']
    const kind = d.restart ? 'need' : d.status === 'available' ? 'need' : d.paused ? 'off' : 'on'
    const out = [el('div', { class: 'ws-status ' + kind }, el('b', {}, words[0]), el('small', {}, words[1]), el('small', {}, 'Last looked ' + day(d.lastCheck) + (d.lastInstall ? ' · last installed ' + day(d.lastInstall) : '')),
      el('div', { class: 'btns' }, d.restart ? btn('Restart now', restart, true, { 'data-k': 'restart' }) : '', need.length && !going ? btn('Download and install', () => change('win.update.install', {}), !d.restart, { 'data-k': 'install' }) : '',
        d.status !== 'checking' && !going ? btn('Look for updates', () => change('win.update.check', {}), !need.length && !d.restart, { 'data-k': 'check' }) : ''))]
    if (need.length) out.push(el('h4', {}, 'Waiting'), ...need.map(x => row(x.title, [x.size ? bytes(x.size) : null, x.downloaded ? 'downloaded' : null, x.restart ? 'needs a restart' : null].filter(Boolean).join(' · '))))
    if (opt.length) out.push(el('h4', {}, 'Optional'), say('Only if something isn\'t working: drivers and extras Windows doesn\'t install by itself.'), ...opt.map(x => row(x.title, x.size ? bytes(x.size) : '', btn('Install', () => change('win.update.install', { ids: [x.id] }), false, { 'data-k': 'opt:' + x.id }))))
    out.push(el('h4', {}, 'Pause updates'), d.paused ? row('Paused until ' + untilDay(d.paused.until), 'Windows asks for your permission to change this.', btn('Start updates again', () => change('win.update.pause', { days: 0 }), true, { 'data-k': 'resume' }))
      : row('Pause for a while', 'Nothing installs until then. Windows asks for your permission first.', select('Pause updates for', [['', 'Choose…'], ...PAUSE.map(([v, t]) => [v, t])], '', v => { if (v) change('win.update.pause', { days: +v }) })))
    if (d.history?.length) out.push(el('h4', {}, 'Lately'), ...d.history.slice(0, 8).map(h => row(h.title, day(h.date) + ' · ' + h.result)))
    return out
  }
  async function restart() {
    if (!await sure({ title: 'Restart now to finish the updates?', text: 'Save your work first. Apps that are open get the chance to ask.', ok: 'Restart', no: 'Not now', danger: true })) return
    const r = await ask('power.do', { action: 'update-restart' }); if (!r.ok) toast(r.error || 'It could not restart.'); else if (r.data?.dry) toast('Test copy: nothing was restarted.')
  }

  // ---- the rest (Storage, Time and language, Mouse and keyboard, Accounts, Privacy): winset-more.js
  const BODY = { display, look, apps, startup, defaults, update, desk: () => { const S = window.__ws, set = S?.showSettings, shop = window.__widgets?.show /* only what this window can really open: Settings and the widgets live on the desktop's own page, not in a window of their own */
    return [say('Workstation’s own settings: its look, your chats, Tiffany’s voice, and this desktop.'), el('div', { class: 'ws-tools' }, set ? btn('Open Workstation settings', () => { close?.(); set() }, true) : null, shop ? btn('Widgets', () => { close?.(); window.__widgets.show(true) }) : null),
      ...islandSettings({ say, flip, choose, select, btn, row }, () => draw())] } }
  const more = morePages({ el, say, btn, row, flip, choose, select, change, ask, toast, plural, bytes, D, draw: () => draw(), load })
  for (const id of ['storage', 'time', 'input', 'account', 'privacy']) BODY[id] = more?.[id] ?? (() => [say('Coming soon.')])
  /* Get apps, Windows Security and Backup: winset-sys.js. findApp: the Apps page, searching for one app (to uninstall it) */
  const sys = sysPages({ el, say, btn, row, flip, choose, select, change, ask, toast, plural, bytes, D, draw: () => draw(), load, page: () => now, top: () => { main.scrollTop = 0 }, findApp: name => { appQ = name; go('apps') } })
  Object.assign(BODY, sys.body)
  /* Night light and Keyboards: winset-left.js */
  const left = leftPages({ el, say, btn, row, flip, choose, select, change, ask, toast, plural, bytes, D, draw: () => draw(), load, page: () => now })
  Object.assign(BODY, left.body)
  /* Network & internet, Wi-Fi, Bluetooth & devices, Power & battery: winset-net.js */
  const net = netPages({ el, say, btn, row, flip, choose, select, change, ask, toast, plural, bytes, D, draw: () => draw(), load, page: () => now, go: id => go(id), visit: () => visits })
  Object.assign(BODY, net.body)

  /* news from the shell core */
  hear('shell.ev', m => {
    const d = m.data ?? {}
    if (m.ev === 'win.display.keep' && !keep) askKeep(d)
    else if (m.ev === 'win.display.undone') { keep?.token === d.token && keep.end(); toast(d.error ? 'Your display settings could not go back: ' + d.error : 'Your display settings went back to how they were.'); load('display') }
    else if (m.ev === 'win.display.kept') { keep?.token === d.token && keep.end() }
    else if (m.ev === 'screens.changed') { if (now === 'display') load('display') }
    else if (m.ev === 'theme.changed') { if (now === 'look') load('look') }
    else if (m.ev === 'quick.changed' && d.what === 'nightLight' && D.display) { D.display.nightLight = d.nightLight; if (now === 'display') draw() }
    else if (m.ev === 'win.apps.sizes') { Object.assign(sizes, d.sizes); if (now === 'apps') draw() }
    else if (m.ev === 'win.apps.removed') { toast(d.ok ? d.name + ' was uninstalled.' : (d.error || d.name + ' is still installed.')); if (D.apps) load('apps') }
    else if (m.ev === 'win.update.progress') { upd = d.step === 'done' ? null : d; if (d.step === 'done') toast(d.error ? d.error : d.failed ? plural(d.failed, 'update', 'updates') + ' didn\'t install.' : 'Updates installed.' + (d.restart ? ' Restart to finish.' : '')); if (now === 'update') draw() }
    else if (m.ev === 'win.update.changed') { if (d.error) toast(d.error); if (D.update) D.update = d.status && d.updates ? d : { ...D.update, status: d.status ?? D.update.status }; if (d.status && !d.updates) load('update'); else if (now === 'update') draw() }
  })
  drawNav(); draw(); load(now)
  return { go, load, get page() { return now }, root }
}

/** The desktop's side: a row in Settings, System, and the pages over the desktop (whole-desktop edition only). */
export function winEntry({ S }) {
  let shell = false, made = null, wrap = null
  hear('shell', () => { if (!S?.screen) shell = true })
  /* Less motion reaches the shell core too, so its own Alt+Tab and Win+Tab move calmly (src/shell/Switcher.cs). The core keeps it (and starts
     without it), so it is only told when it changes from that; never from the bar's own page */
  { let told = false; setInterval(() => { if (!shell || S?.barwin || S?.screen) return; const calm = !!S?.prefs?.calm; if (calm !== told) { told = calm; ask('switcher.set', { calm }, 10000) } }, 2000) }
  const css = () => { if (!document.querySelector('link[data-winset]')) document.head.append(el('link', { rel: 'stylesheet', 'data-winset': '', href: new URL('./winset.css', import.meta.url).href })) }
  const closeIt = () => { if (!wrap) return; wrap.hidden = true; document.body.classList.remove('winset-open') }
  const open = page => {
    if (openApp('settings', { page: page || 'display' }, { reuse: true })) return true /* a window of its own, in front of your apps (appwin.js): the Settings row, quick settings' Display and Night light */
    if (!shell) return false
    css()
    if (!wrap) { wrap = el('div', { id: 'winset', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Windows settings' }); document.body.append(wrap); made = winSettings({ root: wrap, page, close: closeIt, extra: { quick: () => { closeIt(); emit({ t: 'shell.key', action: 'quick' }) } } }) }
    else { wrap.hidden = false; made.go(page && page !== made.page ? page : made.page) }
    document.body.classList.add('winset-open'); requestAnimationFrame(() => wrap.querySelector('.ws-tab[aria-current=page]')?.focus()); return true
  }
  addEventListener('keydown', e => { if (e.key === 'Escape' && wrap && !wrap.hidden && !document.querySelector('.dlg-wrap')) { e.stopImmediatePropagation(); closeIt() } }, true)
  /* quick settings' buttons for Windows' own pages come here first */
  const QUICK = { display: 'display', nightlight: 'nightlight', location: 'privacy', radios: 'privacy', network: 'network', airplane: 'network', wifi: 'wifi', bluetooth: 'bluetooth', battery: 'power', power: 'power' }
  window.__winset = { open, close: closeIt, quick: page => QUICK[page] ? open(QUICK[page]) : false, get shown() { return !!wrap && !wrap.hidden }, get made() { return made } }
  return {
    /* the row in Settings, System: nothing at all in the Alongside edition */
    row: (el2, closeSheet) => shell ? [el2('div', { class: 'set', style: 'cursor:default' }, el2('span', {}, el2('b', {}, 'Windows settings'), el2('small', {}, 'Display, desktop picture, apps, Windows Update and more. Windows\' own Settings app can\'t open without Explorer, so they are here.')), el2('button', { class: 'btn main', type: 'button', onclick: () => { closeSheet?.(); open('display') } }, 'Open'))] : [],
    open,
  }
}
