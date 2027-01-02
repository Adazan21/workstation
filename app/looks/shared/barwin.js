// The whole-desktop edition's split: the 3D bar and everything it opens live in a window of their own, in front of apps (src/BarWindow.cs),
// because the desktop there is the bottom window and anything drawn on it would hide behind apps. Both windows show this same look; the bar's
// has &bar=1 in its address (S.barwin). Nothing here runs in the Alongside edition, or before the host says {t:'shell', barwin:true}.
//   The bar's page (S.barwin): only the bar and its panels show (app.css, body.barwin); the rest is see-through. It tells its window what it
//   draws (its zone: a few rectangles in page pixels, which are screen pixels too, as the window covers the screen) and whether a panel that
//   takes the keyboard is open: {t:'bar.zone', rects:[[L,T,R,B]...], keys}. The window is shaped to the zone, so clicks anywhere else reach
//   the app below. A zone that grows is sent at once (a label rising, a panel opening); one that shrinks a moment later, so a panel's closing
//   fade is not cut off. A full-screen game on this screen (body.full3d, bar3d.js) leaves only open panels in the zone: the bar steps aside.
//   The desktop's page (S.nobar): the bar keeps its place there but is not drawn (no double bar); typing there goes to the bar's ask box.
// The two pages hear the same news (Workstation.exe passes the bar's page everything the main page hears) and keep a few things in step
// through it, as {t:'bar.relay', to:'desk'|'bar', fn, args}:
//   desk -> bar  state: what the ask box talks to (the part on screen, the open chat) and where the bar stands (it moves with the layout)
//                toast: a short note from the desktop's page, shown on the bar's window, in front of apps
//   bar -> desk  enter, pick, fresh, folder, mark, gaming, browse, emit: what you did on the bar that opens something on the desktop (a chat,
//                Files, game mode): done there, by the desktop's own code, with its own state. The desktop is under your apps, so when what
//                you did shows there (a chat picked or started, a message to a chat), the desktop's page asks its host to put what covers
//                it down to the bar ({t:'desk.front'}: as clicking a chat's note does); a message that only opens an app or a folder doesn't.
//                Files, Settings and the other apps open in windows of their own instead (appwin.js), so they need none of this.
// Settings changed on either page reach the other as {t:'prefs.sync', prefs} (the host sees every {t:'prefs'} going to the engine).
import { host, on, emit, rest } from './link.js'

const RISE = 18 + 40 * .32 /* bar3d.js: how far a key's top rises at full lift */, PAD = 32 /* room round the bar for its glow */, ROOM = [64, 56, 64, 96] /* round a panel for its shadow: left, top, right, below */
// the bar's panels that stand on their own on the page (each is a child of body)
const PANELS = '#toast,#heard,#settings,#restartwait,#pill,#team,.lpane,#qs3d,#cal3d,#vol3d,#ap3d,#note3d,.menu3d,.lmenu,.dlg-wrap,#type3d:not(.tywarm),#dict3d,.snipcard,#island,#wshop,#widgets,#discall' /* typing.js: emoji and clipboard, voice typing; tools.js: the snip's note */
const seen = n => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden'

// S: the page's state. run: what the desktop's page does for the bar (enter, pick, fresh, folder, mark, gaming, browse). state(): what the bar
// needs to know from the desktop (see above); apply(st): the bar takes it. toast(text): a note on this page. bar(): the ask box redraws.
export function barwin({ S, run = {}, state = () => ({}), apply = () => {}, toast = () => {} }) {
  const $ = id => document.getElementById(id)
  if (S.barwin) barPage(); else deskPage()

  // ---- the bar's page
  function barPage() {
    S.desk = (fn, ...args) => host({ t: 'bar.relay', to: 'desk', fn, args })
    on('bar.relay', m => { if (m.fn === 'state') { apply(m.args?.[0] ?? {}); place(m.args?.[0]?.box) } else if (m.fn === 'toast') toast(m.args?.[0] ?? '') })
    on('bar.type', m => { const s = $('say'); if (!s) return; window.__askOpen?.(true, { hand: true }); s.focus({ preventScroll: true }); if (m.text) { s.value += m.text; s.dispatchEvent(new Event('input')) } }) /* typed on the desktop: the ask box takes it, and opens if Tiffany had it put away */
    /* a folder to open (bar3d.js passes the shell core's) and Win+E: Files (fileswin.js) opens its own window, or asks the desktop's page */
    // where the bar stands: the desktop's layout puts it (beside an open part, in the middle at home); the same place here, so it never jumps
    const box = document.createElement('style'); box.id = 'barbox'; document.head.append(box)
    function place(b) { if (!b) return; document.body.classList.toggle('bartop', /px$/.test(b.top || '') && parseFloat(b.top) < innerHeight / 2) /* a look with the bar at the top (Day): the docked pill goes to the top edge (bar3d.css) */; const css = ['left', 'top', 'bottom', 'width', 'height'].filter(k => b[k]).map(k => `${k}:${b[k]}!important`).join(';'); const t = css ? `#bar{${css}}` : ''; if (box.textContent !== t) box.textContent = t }
    // the zone: the bar (its block with the top face and floor glow, the keys as high as they lift), the label over a key while it shows,
    // the rows, suggestions and pictures above the box, and every panel that is open. The bar hidden (bar3d.js, "hiding the bar"): only the
    // slim tab; while it slides away or back, all of the way between its place and the screen's edge, so it is never cut off on its way
    /* the limits pill's card (use.js): opened, as big as it is going to be (its card, and the details it grows over: they are laid out full
       size at once and only clipped while the glass springs open), so the window holds all of it from the first frame of the opening */
    function lims() {
      const c = document.querySelector('.quotaPill:not([hidden]) .quotaCard'); if (!seen(c)) return null; const r = c.getBoundingClientRect(), p = c.parentElement, d = p.getAttribute('aria-expanded') === 'true' ? p.querySelector('.quotaDetails')?.getBoundingClientRect() : null
      if (!d || !d.width || !d.height) return r.width > 0 && r.height > 0 ? r : null
      const L = Math.min(r.left, d.left), T = Math.min(r.top, d.top), R = Math.max(r.right, d.right), D = Math.max(r.bottom, d.bottom); return { left: L, top: T, right: R, bottom: D, width: R - L, height: D - T }
    }
    function zone() {
      const out = [], add = (r, pad = PAD, up = 0, down = 0) => { if (r && r.width > 0 && r.height > 0) out.push([r.left - pad, r.top - pad - up, r.right + pad, r.bottom + pad + down]) }, panel = r => { if (r && r.width > 0 && r.height > 0) out.push([r.left - ROOM[0], r.top - ROOM[1], r.right + ROOM[2], r.bottom + ROOM[3]]) }
      const B = document.body.classList, gone = B.contains('barhid'), moving = !gone && (B.contains('barslide') || B.contains('barfade'))
      if (!B.contains('full3d') && gone) { const t = $('bartab'); if (seen(t)) add(t.getBoundingClientRect(), 6) }
      else if (!B.contains('full3d') && moving) {
        const P = $('pill'), l = [[rest($('ask')), 50, 26], [rest($('shelf3d')), RISE + 8, 0], [P && !P.hidden && !P.classList.contains('gone') && !P.classList.contains('free') ? rest(P.querySelector('.pcard')) : null, 24, 48], [$('discordpill') && !$('discordpill').hidden && !$('discordpill').classList.contains('free') ? rest($('discordpill')) : null, 14, 14]].filter(([r]) => r && r.width > 0 && r.height > 0)
        { const c = lims(); if (c) { const q = document.querySelector('.quotaPill:not([hidden]) .quotaCard'), dy = rest(q).top - q.getBoundingClientRect().top; l.push([{ left: c.left, right: c.right, top: c.top + dy, bottom: c.bottom + dy, width: c.width, height: c.height }, 0, 0]) } } /* the limits pill, opened over the bar while it slides */
        if (l.length) { const up = parseFloat(document.body.style.getPropertyValue('--barhide')) < 0, L = Math.min(...l.map(([r]) => r.left)) - PAD, R = Math.max(...l.map(([r]) => r.right)) + PAD, T = Math.min(...l.map(([r, u]) => r.top - u)) - PAD, D = Math.max(...l.map(([r, , d]) => r.bottom + d)) + PAD; out.push(up ? [L, 0, R, D] : [L, T, R, innerHeight]) }
      }
      else if (!B.contains('full3d')) {
        const A = $('ask'), K = $('shelf3d'), T = $('tip3d'), lone = B.contains('barlone') /* hidden, the typing bar kept (bar3d.js slide): only it, its panels and the tab; not the keys or the pills */
        if (lone) { const t = $('bartab'); if (seen(t)) add(t.getBoundingClientRect(), 6) }
        if (!document.body.classList.contains('askshut')) add(lims(), 24) /* the limits pill, as big as it is going to be; with the typing bar alone too (it sits in it) */
        if (seen(A) && !document.body.classList.contains('askshut')) { if (lone) add(A.getBoundingClientRect(), 20, 0, 8); else add(A.getBoundingClientRect(), PAD, 50, 26) } /* alone, nothing rises over the typing bar: only its own glass and glow, not the keys' room above it */
        if (!lone && seen(K)) add(K.getBoundingClientRect(), PAD, RISE + 8)
        let big = false; { const P = $('pill'); if (!lone && P && !P.hidden && !P.classList.contains('gone')) { big = P.classList.contains('s-large') || P.classList.contains('s-medium') || !!window.__pill?.why?.().running?.morph; if (!big) add(P.querySelector('.pcard')?.getBoundingClientRect(), PAD, 24, 48) } } /* open or changing size, its player throws a wider shadow */ /* the Spotify pill beside the bar (its box has no size: its card does); it steps aside with the bar for a full-screen game */
        out.bar = out.length /* the bar's own block so far: a panel kept parked beside it is cut out of these (park, below); anything after them that reaches a parked panel's place sends it away */
        if (big) add($('pill').querySelector('.pcard')?.getBoundingClientRect(), 64, 56, 48) /* the pill open or changing size: its player throws a wider shadow, and it is no longer in the bar's block, so a panel parked where it grows (the launcher, quick settings) is sent away rather than cutting the opened player off */
        for (const n of document.querySelectorAll('#bar>#hints,#bar>#pics,#bar>#quickout,#convs,#shelf3d>.row3d,#lims .utip,#filedrag3d')) if (!n.hidden && seen(n)) panel(n.getBoundingClientRect())
        if (!lone && T && seen(T) && +getComputedStyle(T).opacity > .01 && T.textContent) { const t = T.getBoundingClientRect(), k = K?.getBoundingClientRect(), lane = k && [k.left - 160, k.top - RISE - 52, k.right + 160, k.top + 30]; if (lane) out.push(lane); if (!lane || t.left - 8 < lane[0] || t.top - 8 < lane[1] || t.right + 8 > lane[2] || t.bottom + 8 > lane[3]) add(t, 8) } /* the label's lane over the keys, so moving along them changes nothing; a label higher up (over the tray row) has its own */
      }
      const bar = out.bar ?? out.length
      const game = B.contains('full3d') /* a full-screen game: the island keeps only its own outline, so a click beside it reaches the game */
      for (const n of document.body.children) if (n.matches(PANELS) && !n.hidden && seen(n) && (n.id !== 'heard' || n.textContent.trim()) && n.id !== 'pill' && (n.id !== 'widgets' || n.children.length) && !(game && n.id === 'island')) panel(n.getBoundingClientRect())
      { const r = window.__island?.reach?.(); if (r && seen($('island'))) { if (game) add(r, 4); else panel(r) } } /* the island's card, as big as it is going to be (island-face.js), before its surface stretches into it */
      for (const n of document.querySelectorAll('#pill.free:not(.gone):not([hidden]) .pcard, #discordpill.free:not([hidden])')) if (!game && seen(n) && +getComputedStyle(n).opacity > .01) add(n.getBoundingClientRect(), n.id ? 14 : PAD, n.id ? 0 : 24, n.id ? 26 : 48) /* a free pill (dragged off the island onto the screen): its own place and glow, whatever the bar does (hidden, it stays) */
      if ($('island')?.classList.contains('tearing') || document.querySelector('#pill.dragging, #discordpill.dragging')) add({ left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight }, 0) /* an item pulled off the island: the whole screen is the window's while the hand carries it, so it stays drawn and the drop is heard anywhere */
      { const d = $('discordpill'); if (!B.contains('barlone') && d && !d.hidden && seen(d)) add(rest(d), 14, 0, 26) } /* the Discord pill beside the app pill (island.js): its own size and a little glow, as the Spotify pill */
      const W = innerWidth, H = innerHeight, fit = r => [Math.max(0, Math.floor(r[0])), Math.max(0, Math.floor(r[1])), Math.min(W, Math.ceil(r[2])), Math.min(H, Math.ceil(r[3]))], ok = r => r[2] > r[0] && r[3] > r[1]
      const l = out.map((r, i) => Object.assign(fit(r), { bar: i < bar })).filter(ok); l.bar = l.filter(r => r.bar).length; return l
    }
    // ---- a panel kept drawn in its place while it is closed (quick settings: quick.js park), so the moment its shortcut comes the window only
    // has to take it into its shape (BarWindow.Pregrow) and it is on the screen, drawn already, with no frame of the page to wait for. While it
    // is parked, its place is cut out of the window's shape (so it is never seen), and nothing else may be drawn there: anything else that comes
    // there (a label over a key, the calendar, a card, the pointer on the keys under it) sends it away first. A panel being parked is drawn only
    // once its place is out of the shape, and the host hears of it a couple of frames later; one sent away is hidden at once, the host hears at
    // once, and its place comes back into the shape a couple of frames later, when it is surely no longer on the screen. So the host never
    // shows a part of it by mistake, and never waits on the page to draw it.
    // More than one panel can be parked (quick settings, the launcher), each in its own place. Where two places would overlap, the one put
    // away last is kept ready (used, below): it sends the other away and parks once that is gone; the other waits until the place is free.
    const pks = new Map() /* key -> { key, rect: [L,T,R,B] page px, state: arming|on|leaving, show(), hide(), check() } */; let near = 0, last = null
    const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]
    const live = () => [...pks.values()].filter(p => p.state !== 'leaving'), cutAll = l => { for (const p of pks.values()) l = cut(l, p.rect); return l }
    const cut = (l, p) => { const o = []; for (const r of l) { if (!meets(r, p)) { o.push(r); continue } /* what is left of r round p: above, below, then beside it */
      if (r[1] < p[1]) o.push([r[0], r[1], r[2], p[1]]); if (r[3] > p[3]) o.push([r[0], p[3], r[2], r[3]]); const t = Math.max(r[1], p[1]), b = Math.min(r[3], p[3]); if (r[0] < p[0]) o.push([r[0], t, p[0], b]); if (r[2] > p[2]) o.push([p[2], t, r[2], b]) }
      return o.filter(r => r[2] > r[0] && r[3] > r[1]) }
    const frames = (n, f) => requestAnimationFrame(() => n > 1 ? frames(n - 1, f) : f())
    const clear = (r, p) => !r.some(x => !x.bar && meets(x, p.rect)) /* nothing but the bar itself reaches its place */
    function shape() { let z = zone(); for (const p of live()) if (!clear(z, p) || p.check?.() === false) leave(clear(z, p) ? 'it moved' : 'something else came to its place', p.key); return cutAll(z) }
    /* key: only that one (none: every one parked) */
    function leave(why, key) {
      for (const was of [...pks.values()]) {
        if (was.state === 'leaving' || key != null && was.key !== key) continue; was.state = 'leaving'; was.why = why
        if (was.told) host({ t: 'bar.park', key: was.key, rect: null }); was.hide()
        frames(3, () => { if (pks.get(was.key) === was) { pks.delete(was.key); soon() } })
      }
    }
    /* near(x, y): is the pointer where it would need this place back (default: anywhere from just above it down, as the keys under it lift
       with their glow, which its cut would clip) */
    function park(key, rect, show, hide, check, near) {
      if (pks.has(key)) return false; const z = zone(); if (z.some(x => !x.bar && meets(x, rect)) || performance.now() - near < 1500) return false
      const over = [...pks.values()].filter(p => meets(p.rect, rect)); if (over.length) { if (last === key) for (const p of over) leave('the one put away last takes its place', p.key); return false } /* its caller tries again soon */
      const me = { key, rect, state: 'arming', show, hide, check, near }; pks.set(key, me); clearTimeout(shrink); shrink = 0; send(cutAll(z), keys()) /* its place out of the shape first: the window takes it at once */
      setTimeout(() => { if (pks.get(key) !== me || me.state !== 'arming') return; me.show(); frames(2, () => { if (pks.get(key) !== me || me.state !== 'arming') return; me.state = 'on'; me.told = true; host({ t: 'bar.park', key, rect }) }) }, 60)
      return true
    }
    /* the parked panel opened (its shortcut, or its key): the real panel takes the place it was drawn in, in this same frame. Any other parked
       where it stands is sent away in the same moment (its place stays out of the shape until it is surely gone) */
    function opened(key, box) {
      const was = pks.get(key); if (box) for (const p of live()) if (p.key !== key && meets(p.rect, box)) leave('another panel opened over it', p.key)
      if (!was) return false; const on = was.state === 'on'; pks.delete(key); if (was.told) host({ t: 'bar.park', key, rect: null }); was.hide(); return on
    }
    const nearBy = e => { for (const p of live()) { const r = p.rect; if (p.near ? p.near(e.clientX, e.clientY) : e.clientX >= r[0] - 24 && e.clientX <= r[2] + 24 && e.clientY >= r[1] - 24) { near = performance.now(); leave('the pointer came near', p.key) } } } /* the keys under it lift with their glow, which its cut would clip */
    for (const t of ['pointermove', 'pointerdown']) addEventListener(t, nearBy, { passive: true, capture: true })
    // a panel that takes the keyboard: the launcher, Run box and power menu, quick settings, the calendar, Settings, your AIs, the chat box's
    // list, an app's menu, the tray or "more" row, a question, a notification's reply box being typed in (notes.js)
    const keys = () => !!(window.__launcher?.open || window.__quick?.shown || window.__typing?.keys?.() /* emoji and clipboard (typing.js); its voice typing pill never takes the keyboard */ || [$('settings'), $('team'), $('convs'), $('wshop')].some(n => n && !n.hidden && seen(n)) || document.querySelector('.menu3d,.lmenu,.dlg-wrap') || window.__bar3d?.apps?.().open || document.activeElement?.closest?.('#note3d,#island input') || document.querySelector('#pill.s-large')) /* the Spotify player open: the window takes the keyboard, so a click anywhere else closes it (pill.js) */
    const inside = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3]
    const tidy = l => l.filter((a, i) => !l.some((b, j) => j !== i && inside(a, b) && (!inside(b, a) || j < i)))
    let sent = [], sentKeys = false, shrink = 0, queued = 0
    const Z = window.__zoneLog = [] /* every shape sent, with when (ms since the page began) and what was parked: the bench reads it */
    const send = (rects, k) => { sent = rects; sentKeys = k; host({ t: 'bar.zone', rects, keys: k }); Z.push({ t: Math.round(performance.now() * 10) / 10, n: rects.length, k, pk: [...pks.values()].map(p => p.key + ':' + p.state).join(',') }); if (Z.length > 120) Z.shift() }
    function report() {
      queued = 0; const k = keys(); window.__bar3d?.peek?.(k) /* the bar hidden: it comes up under a panel that takes the keyboard while that is open */; const now = shape(), grows = now.some(a => !sent.some(b => inside(a, b)))
      if (grows || k !== sentKeys) { send(tidy(pks.size ? cutAll([...sent, ...now]) : [...sent, ...now]), k); clearTimeout(shrink); shrink = setTimeout(settle, 400); return }
      if (!shrink && JSON.stringify(now) !== JSON.stringify(sent)) shrink = setTimeout(settle, 400)
    }
    function settle() { shrink = 0; const now = shape(), k = keys(); if (JSON.stringify(now) !== JSON.stringify(sent) || k !== sentKeys) send(now, k) }
    const soon = () => { if (queued) return; queued = requestAnimationFrame(report); setTimeout(() => { if (queued) { cancelAnimationFrame(queued); report() } }, 60) }
    new MutationObserver(soon).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open', 'aria-expanded'] })
    for (const e of ['resize', 'focus', 'blur', 'pointerup', 'keyup']) addEventListener(e, soon)
    on('shell', soon); soon()
    /* now: a panel just put in place tells its window at once, so the window's shape grows while this frame is still being drawn, not a frame
       later (quick.js show). remember: where a panel stood, so the next Win+A or Win+N shapes the window the moment it comes (BarWindow.Pregrow).
       park, opened, leave: a panel kept drawn out of sight (above); used(key): it was just put away, so it is the one kept ready where two
       places overlap. parked(key): what is parked now (no key: quick settings, else any), parkedAll(): every one, for checks */
    const info = p => p && { key: p.key, rect: p.rect, state: p.state, why: p.why }
    window.__barwin = { zone, keys: () => keys(), sent: () => ({ rects: sent, keys: sentKeys }), now: () => report(), park, opened, leave: (why, key) => leave(why, key), used: key => { last = key }, last: () => last, free: (key, rect) => !rect || last === key || !live().some(p => p.key !== key && meets(p.rect, rect)) /* worth drawing a copy to park there now? */,
      parked: key => info(key != null ? pks.get(key) : pks.get('quick') ?? pks.values().next().value), parkedAll: () => [...pks.values()].map(info), near: () => near,
      remember: (key, n) => { const r = n?.getBoundingClientRect?.(); if (r && r.width > 0) host({ t: 'bar.prezone', key, rect: [Math.max(0, Math.floor(r.left - ROOM[0])), Math.max(0, Math.floor(r.top - ROOM[1])), Math.min(innerWidth, Math.ceil(r.right + ROOM[2])), Math.min(innerHeight, Math.ceil(r.bottom + ROOM[3]))] }) } }
  }

  // ---- the desktop's page
  function deskPage() {
    let said = '', watch = null
    const mirror = () => { if (!S.nobar) return; const b = $('bar')?.style, st = { ...state(), box: b ? { left: b.left, top: b.top, bottom: b.bottom, width: b.width, height: b.height } : null }, k = JSON.stringify(st); if (k !== said) { said = k; host({ t: 'bar.relay', to: 'bar', fn: 'state', args: [st] }) } }
    on('shell', m => {
      if (S.screen || !m.barwin) return
      if (!S.nobar) { S.nobar = true; document.body.classList.add('nobar'); S.mirror = mirror; if ($('bar') && !watch) { watch = new MutationObserver(mirror); watch.observe($('bar'), { attributes: true, attributeFilter: ['style'] }) } }
      said = ''; mirror() /* the bar's page may be new: everything again */
    })
    S.front = () => { if (S.nobar) host({ t: 'desk.front' }) } /* what you did on the bar shows on the desktop: it comes into view (see above) */
    on('bar.relay', m => { if (!S.nobar || !Object.hasOwn(run, m.fn)) return; run[m.fn](...(Array.isArray(m.args) ? m.args : [])); if (m.fn === 'pick' || m.fn === 'fresh') S.front() })
    run.emit ??= m => { if (m && typeof m.t === 'string') emit(m) }
    // typing on the desktop with nothing to type into: the letters go to the ask box, on the bar's window
    addEventListener('keydown', e => { if (!S.nobar || e.key.length !== 1 || e.ctrlKey || e.altKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return; e.preventDefault(); host({ t: 'bar.type', text: e.key }) })
    window.__barwin = { mirror: () => { said = ''; mirror() } }
  }
}
