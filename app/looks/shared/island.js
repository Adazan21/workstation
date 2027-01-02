// The optional island, the Discord pill, and docking pills onto the app pill.
// The island stays off until Windows settings, Workstation, turns it on. Spotify and Discord can be dragged onto it and back: docked there,
// each lives inside the notch's own row (the song; Discord's badge and count), never as a pill beside it. Pulled out of the notch, an item
// tears away with weight (island-drag.js): dropped on the 3D bar or the app pill it docks there, anywhere else it is its own pill again.
// While it is on, Wi-Fi, volume and the clock move onto it, and anything there can be dragged back to the 3D bar.
// A click keeps an item open on the island. Discord's people, mute, deafen and leave stay in Discord: this desktop does not press Discord's buttons.
import { el, host, engine, on as hear, emit, clock, rest } from './link.js'
import { feel, calm } from './motion.js'
import { face as islandFace, glyph, G as GL } from './island-face.js' /* the notch hanging from the screen's top edge and the card it stretches into */
import { glance } from './island-glance.js' /* what it opens into: a song, a message, the volume, the Wi-Fi, the player under the pointer */
import { grab, squash, morph, carry, follow, settle, eatClick, docks } from './island-drag.js' /* pulling an item out of the notch, with weight */
import { call as discordCall, bringDiscord } from './island-call.js' /* the Discord call: faces, who talks, who is muted (the Discord app's own connection) */
import { tabs } from './island-tabs.js' /* the island opened: music, volume for each app, tasks, clipboard, shelf, apps */

export function island({ S }) {
  if (S.screen) return
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./island.css', import.meta.url).href }))
  const keep = p => { S.prefs = { ...S.prefs, ...p }; engine({ t: 'prefs', prefs: p }); draw() }
  const on = () => !!S.prefs?.island
  const docked = () => Array.isArray(S.prefs?.pillDock) ? S.prefs.pillDock : []
  const shown = () => Array.isArray(S.prefs?.islandShow) ? S.prefs.islandShow : ['spotify', 'discord', 'wifi', 'vol', 'time']
  const pinned = () => Array.isArray(S.prefs?.islandPin) ? S.prefs.islandPin : []

  const box = el('div', { id: 'island', role: 'region', 'aria-label': 'Island', hidden: true })
  const disc = el('button', { id: 'discordpill', class: 'ipill', type: 'button', 'aria-label': 'Discord pill' }, el('b', {}, 'Discord'), el('small', {}, 'Chat'))
  const call = el('div', { id: 'discall', role: 'dialog', 'aria-label': 'Discord', hidden: true })
  document.body.append(box, disc, call)
  /* the hidden line (islandHidden): the notch shrinks to a thin line at the top edge until the pointer comes, or a card opens */
  let peek = false, peekT = 0
  const thin = () => { const t = !!S.prefs?.islandHidden && !peek && !F?.kind() && !dragChip; if (box.classList.contains('thin') !== t) box.classList.toggle('thin', t) }
  box.addEventListener('pointerenter', () => { clearTimeout(peekT); if (!peek) { peek = true; thin() } })
  box.addEventListener('pointerleave', () => { clearTimeout(peekT); peekT = setTimeout(() => { peek = false; thin() }, 700) })
  const F = islandFace(box, { changed: () => thin() }), row = el('div', { class: 'irow' })
  box.append(F.bg, row, F.view)
  /* Discord present (its app open, or in a call): it is in the notch, unless it is docked on the bar or switched off in the island's settings */
  let discord = { on: false, count: 0, where: '' }, Cl = null
  const present = () => discord.on || !!Cl?.on()
  const here = id => !((id === 'spotify' || id === 'discord') && docked().includes(id)) && (shown().includes(id) || (id === 'discord' && present() && S.prefs?.islandDiscordOff !== true))
  let Tb = null
  const G = glance({ box, face: F, on, here, prefs: () => S.prefs, draw: () => draw(), hovered: () => !!Tb?.hovered(), panel: () => !!Tb?.open(), openTab: (t, k) => Tb?.show(t, k), after: () => Tb?.after(), media: () => Tb?.media() })
  const say = text => emit({ t: 'toast', text })
  Cl = discordCall({ box, face: F, on, say })
  Cl.listen(() => { paintDisc(); if (on()) draw(); if (!call.hidden) showCall(Cl.on(), true) }) /* the card open: its faces change in place, no second entrance */
  Tb = tabs({ box, face: F, glance: G, on, here, prefs: () => S.prefs, keep: p => keep(p), say: text => emit({ t: 'toast', text }), draw: () => draw(),
    drag: (id, e, node, o) => grab(e, { node, box, face: F, lift: l => { dragChip = l ? id : null; o.lift(l) }, spots: () => spotsOf(id, false), drop: (hit, ev, at) => { const ok = undock(id, hit, at); o.landed(); return ok } }) }) /* the opened island's Music tab and Discord button: handles for Spotify and Discord */

  /* Discord inside the notch: its badge, with the unread count on it */
  const dseg = el('button', { class: 'idisc', type: 'button', 'data-id': 'discord', 'aria-label': 'Discord' }, el('span', { class: 'idbadge', 'aria-hidden': 'true' }, glyph(GL.discord), el('i')), el('small'))
  dseg.addEventListener('pointerdown', e => grab(e, { node: dseg, box, face: F, lift: l => { dragChip = l ? 'discord' : null }, tap: () => tapDisc(), spots: () => spotsOf('discord', false), drop: (hit, ev, at) => undock('discord', hit, at) }))
  G.nowNode().addEventListener('pointerdown', e => grab(e, { node: G.nowNode(), box, face: F, lift: l => { dragChip = l ? 'spotify' : null }, tap: () => G.tapSong(), spots: () => spotsOf('spotify', false), drop: (hit, ev, at) => undock('spotify', hit, at) }))
  /* Spotify or Discord pulled out of the notch: on the bar or the app pill it docks there; anywhere else it is its own pill again */
  function undock(id, hit, at) {
    dragChip = null
    const bar = !!hit?.closest?.('#shelf3d, #ask, #bar'), spot = !bar && !!at && near(id, at)
    const next = new Set(docked()); if (bar) next.add(id); else next.delete(id)
    const free = { ...(S.prefs?.pillFree || {}) }; if (bar || spot || !at) delete free[id]; else free[id] = share(at)
    const real = pillOf(id); real?.classList.add('landing') /* it appears where it was let go at once: no fade in from somewhere else */
    keep({ pillDock: [...next], islandShow: shown().filter(x => x !== id), pillFree: free, ...(id === 'discord' ? { islandDiscordOff: true } : {}) }) /* off the island: a free pill where it was let go (or the bar, or its place beside it); Discord stays out of the notch until it is put back */
    placePills(); window.__pill?.place?.()
    requestAnimationFrame(() => requestAnimationFrame(() => real?.classList.remove('landing')))
    const to = id === 'spotify' ? real?.querySelector('.pcard') : real, seen = !!to && !real.hidden && !real.classList.contains('gone') && !!to.getBoundingClientRect().width
    return seen ? to : true /* the copy glides into the real one where it now is (beside the bar, on it, or where it was let go), with a squash */
  }
  /* the places a carried pill can go, lit while it is carried (island-drag.js docks): its slot in the notch, its place beside the bar, the bar */
  function spotsOf(id, isle) {
    const L = []
    if (isle && on() && !box.hidden) { const b = F.bg.getBoundingClientRect(); L.push({ l: b.left, t: b.top, w: b.width, h: b.height, r: Math.min(22, b.height / 2), kind: 'island' }) }
    const p = id === 'spotify' ? window.__pill?.spot?.() : discSpot(), w = id === 'spotify' ? 268 : (disc.offsetWidth || 118), h = id === 'spotify' ? 50 : 46
    if (p) L.push({ l: p.x - w / 2, t: p.y - h / 2, w, h, r: h / 2, kind: 'spot', x: p.x, y: p.y })
    const k = document.getElementById('shelf3d'), kb = k && !document.body.classList.contains('full3d') && getComputedStyle(k).visibility !== 'hidden' ? k.getBoundingClientRect() : null
    if (kb?.width) L.push({ l: kb.left, t: kb.top, w: kb.width, h: kb.height, r: parseFloat(getComputedStyle(k).borderTopLeftRadius) || 22, kind: 'bar' })
    return L
  }
  const pillOf = id => id === 'spotify' ? document.getElementById('pill') : disc
  const share = c => ({ x: +(c.x / innerWidth).toFixed(5), y: +(c.y / innerHeight).toFixed(5) }) /* a free pill's centre, as a share of the screen */
  /* let go this close to its place beside the bar, it snaps back to it */
  const near = (id, c) => { const p = id === 'spotify' ? window.__pill?.spot?.() : discSpot(); return !!p && Math.hypot(c.x - p.x, c.y - p.y) < 96 }
  /* Discord in the notch: in a call, the call card; otherwise the Discord app comes forward (or starts) */
  function tapDisc() {
    if (Cl.on()) { if (F.kind() === 'call') F.show(null); else { Tb?.shut(); Cl.open() } return }
    bringDiscord(say)
  }
  let quick = {}
  let dragChip = null
  hear('discord', m => { discord = { on: !!m.on, count: +m.count || 0, where: m.where || discord.where }; paintDisc(); if (on()) draw() })
  hear('discord.dock', m => { if (m?.name || m?.title) discord.where = m.name || m.title; paintDisc() })
  hear('shell.ev', m => { if (m.ev === 'quick.changed' && m.data) { quick = { ...quick, ...m.data }; if (on()) draw() } })
  hear('shell.re', m => { if (m.id === 'island-quick' && m.ok && m.data) { quick = { ...quick, ...m.data }; if (on()) draw() } })
  let asked = false, isTaskbar = false
  const askQuick = () => { if (asked || !isTaskbar || !on()) return; asked = true; host({ t: 'shell.do', id: 'island-quick', do: 'quick.state' }) } /* Wi-Fi and volume for the island's chips: asked once, by the taskbar's page, only while the island is on */
  hear('shell', m => { if (m.barwin && !S.barwin) return; isTaskbar = true; askQuick() })

  function paintDisc() {
    disc.querySelector('b').textContent = 'Discord'
    disc.querySelector('small').textContent = discord.count ? discord.count + (discord.count === 1 ? ' mention' : ' mentions') : discord.on ? (discord.where || 'Open') : 'Chat'
    disc.classList.toggle('on', discord.on)
    disc.classList.toggle('kept', pinned().includes('discord'))
    Cl.paintSeg(dseg)
    dseg.querySelector('small').textContent = discord.count ? String(discord.count > 99 ? '99+' : discord.count) : 'Discord'
    dseg.classList.toggle('on', discord.on); dseg.classList.toggle('new', discord.count > 0); dseg.classList.toggle('kept', pinned().includes('discord'))
    dseg.title = (discord.count ? discord.count + (discord.count === 1 ? ' mention' : ' mentions') : discord.on ? 'Discord is open' : 'Discord') + '. Click for Discord; drag it out of the island to make it a pill again.'
  }

  function draw() {
    if (dragChip || document.querySelector('#discordpill.dragging, #pill.dragging')) return
    box.hidden = !on()
    box.classList.toggle('nogame', S.prefs?.islandInGames === false) /* "Stay over full-screen games" off: it steps aside for a game (island.css) */
    document.body.classList.toggle('island-on', on())
    if (!on()) { G.close(); Tb?.shut(); restoreBar(); placePills(); return }
    askQuick()
    const now = G.now(), bits = []
    if (here('discord')) bits.push(dseg)
    for (const id of shown()) if (id !== 'spotify' && id !== 'discord') bits.push(chip(id))
    bits.push(el('button', { class: 'isw', type: 'button', title: 'Put the island away', 'aria-label': 'Put the island away', onclick: () => keep({ island: false }) }, '×'))
    for (const c of [...row.children]) if (c !== now && c !== dseg) c.remove() /* the song and Discord stay where they are (moving the song would start its little bars again) */
    if (!here('discord')) dseg.remove()
    if (now && now.parentNode !== row) row.prepend(now)
    row.append(...bits.filter(b => b.parentNode !== row || b !== dseg))
    if (here('discord') && dseg.parentNode === row && now) now.after(dseg); else if (here('discord') && !now) row.prepend(dseg)
    G.paint(); paintDisc(); thin()
    placeBarBits()
    placePills()
  }

  function words(id) {
    if (id === 'time') { const d = new Date(); return [clock(d), d.toLocaleDateString([], { weekday: 'short', day: 'numeric' })] }
    if (id === 'wifi') { const w = quick.wifi; return ['Wi-Fi', w?.state === 'connected' ? (w.ssid || 'Connected') : w?.on === false ? 'Off' : 'Network'] }
    if (id === 'vol') { const s = quick.sound?.output; return ['Volume', !s ? 'Sound' : s.muted ? 'Muted' : Math.round(s.volume ?? 0) + '%'] }
    return [id, '']
  }

  function chip(id) {
    const pin = pinned().includes(id)
    const [a, b] = words(id)
    const n = el('button', { class: 'ichip' + (pin ? ' kept' : ''), type: 'button', 'data-id': id }, el('b', {}, a), el('small', {}, b))
    n.style.position = ''
    n.style.left = ''
    n.style.top = ''
    n.title = [a, b].filter(Boolean).join(' · ') + '. ' + (pin ? 'Always open. Click to let it rest. Drag to the bar to put it back.' : 'Click to keep this open. Drag to the bar to put it back.')
    n.addEventListener('pointerdown', e => grab(e, { node: n, box, face: F, lift: l => { dragChip = l ? id : null }, tap: () => tapChip(id),
      drop: hit => { dragChip = null; if (!hit?.closest?.('#shelf3d, #ask, #bar')) return false; keep({ islandShow: shown().filter(x => x !== id) }); return true } })) /* to the bar: it goes back there; anywhere else it flies home */
    return n
  }

  function tapChip(id) {
    const cur = new Set(pinned())
    if (cur.has(id)) cur.delete(id); else cur.add(id)
    keep({ islandPin: [...cur] })
    if (id === 'wifi' || id === 'vol') Tb.show('quick', true) /* the island's own Quick settings tab (island-quick.js) */
    if (id === 'time') document.getElementById('clock3dkey')?.click()
  }

  function placeBarBits() {
    const show = new Set(on() ? shown() : [])
    const q = document.getElementById('quick3dkey'), c = document.getElementById('clock3dkey')
    const qh = show.has('wifi') || show.has('vol'), ch = show.has('time'), moved = (q && q.hidden !== qh) || (c && c.hidden !== ch)
    if (q) q.hidden = qh
    if (c) c.hidden = ch
    if (moved) window.__bar3d?.relay?.() /* keys came or went: the row lays out again; otherwise nothing runs */
  }
  function restoreBar() {
    const q = document.getElementById('quick3dkey'), c = document.getElementById('clock3dkey')
    const moved = (q && q.hidden) || (c && c.hidden)
    if (q) q.hidden = false
    if (c) c.hidden = false
    if (moved) window.__bar3d?.relay?.()
  }
  function showCall(open, again = false) {
    const was = !call.hidden
    call.hidden = !open
    if (!open) return
    placePills(); if (!calm() && !(again && was)) { const f = feel('pane'); call.animate([{ opacity: 0, transform: 'translateY(12px) scale(.965)' }, { opacity: 1, transform: 'none' }], { duration: f.duration, easing: f.easing }) }
    call.replaceChildren(
      el('div', { class: 'dhead' }, el('span', { class: 'dface' + (discord.on ? ' on' : ''), 'aria-hidden': 'true' }, glyph(GL.chat)),
        el('span', { class: 'dtx' }, el('b', {}, 'Discord'),
          el('small', {}, Cl.on() ? 'In a call' + (Cl.state().channel?.name ? ' · ' + Cl.state().channel.name : '') : discord.count ? discord.count + (discord.count === 1 ? ' mention' : ' mentions') : discord.on ? (discord.where || 'Discord is open') : 'Discord')),
        el('span', { class: 'dtime' }, clock(new Date()))),
      Cl.row(),
      el('div', { class: 'dacts' },
        el('button', { class: 'main', type: 'button', onclick: () => bringDiscord(say) }, 'Open Discord'),
        el('button', { type: 'button', onclick: () => showCall(false) }, 'Close')))
  }

  /* the Discord pill's fixed place beside the bar (its centre), as placePills puts it */
  function discSpot() {
    const b = document.getElementById('bar')?.getBoundingClientRect(), w = disc.offsetWidth || 118, line = innerHeight - 12 - 28 - 23
    if (!b?.width) return null
    return b.right + 12 + w <= innerWidth - 12 ? { x: b.right + 12 + w / 2, y: line + 23 } : { x: b.right - 4 - w / 2, y: line + 23 }
  }
  function placePills() {
    if (dragChip || document.querySelector('#discordpill.dragging, #pill.dragging') || performance.now() < (window.__askGlideTo || 0)) return /* mid-glide (bar3d.js askGlide) it is on its way already */
    const holdSpot = on() && shown().includes('spotify') && !docked().includes('spotify')
    const holdDisc = on() && here('discord')
    const was = window.__islandHold; window.__islandHold = { spotify: holdSpot, discord: holdDisc }
    if (was?.spotify !== holdSpot) window.__pill?.place?.() /* docked in the notch, the Spotify pill steps out of sight (pill.js); undocked it comes back */
    const K = document.getElementById('shelf3d'), shelf = K && rest(K)
    const shelfSeen = () => { if (!shelf?.width || document.body.classList.contains('full3d')) return false; const cs = getComputedStyle(K); return cs.visibility !== 'hidden' && +cs.opacity > .05 }
    const isle = box.hidden ? null : box.getBoundingClientRect()
    disc.style.width = 'max-content'
    disc.style.maxWidth = '200px'
    disc.style.right = 'auto'
    disc.style.height = '46px'
    const fd = !holdDisc && !docked().includes('discord') ? S.prefs?.pillFree?.discord : null
    disc.classList.toggle('free', !!fd)
    if (holdDisc) disc.hidden = true /* docked in the notch: it is the notch's Discord badge, not a pill */
    else if (fd) { /* a free pill: where it was let go, always whole on the screen; not over a full-screen game */
      disc.hidden = document.body.classList.contains('full3d')
      const w = disc.offsetWidth || 118, h = 46, cx = Math.max(w / 2 + 8, Math.min(innerWidth - w / 2 - 8, fd.x * innerWidth)), cy = Math.max(h / 2 + 8, Math.min(innerHeight - h / 2 - 8, fd.y * innerHeight))
      disc.style.left = Math.round(cx - w / 2) + 'px'; disc.style.top = Math.round(cy - h / 2) + 'px'
    }
    else if (shelfSeen()) {
      /* at the bar's bottom-right, still: the docked pill and the open typing bar share one box at home, so switching the typing bar never moves it.
         Where the bar runs to the screen's edge (beside an open part), just above its right end */
      const b = document.getElementById('bar')?.getBoundingClientRect(), w = disc.offsetWidth || 118, line = innerHeight - 12 - 28 - 23 /* the dock's middle line */
      if (b && b.right + 12 + w <= innerWidth - 12) { disc.style.left = Math.round(b.right + 12) + 'px'; disc.style.top = Math.round(line) + 'px' }
      else if (b) { disc.style.left = Math.round(b.right - w - 4) + 'px'; disc.style.top = Math.round(document.body.classList.contains('askopen') ? shelf.top + (shelf.height - 46) / 2 + 4 : line) + 'px' } /* on the keys' row, at the bar's right end, clear of the open part above */
      disc.hidden = false
    } else disc.hidden = true /* the app pill is out of sight (a list over the typing bar, the bar hidden, a full-screen game): so is this */
    if (isle?.width && (holdDisc || disc.hidden)) { call.style.top = Math.round(isle.bottom + 16) + 'px'; call.style.bottom = call.style.left = call.style.translate = '' } /* opened from the notch: just under it */
    else if (!disc.hidden) { const r = disc.getBoundingClientRect(); call.style.translate = '0 0'; call.style.left = Math.round(Math.max(12, Math.min(innerWidth - call.offsetWidth - 12, r.left))) + 'px'; call.style.top = 'auto'; call.style.bottom = Math.round(innerHeight - r.top + 14) + 'px' } /* its left edge on the pill's, over the open space beside the bar rather than over its keys */
  }


  disc.onclick = () => { if (Cl.on()) showCall(call.hidden); else bringDiscord(say) } /* the Discord app forward (or started); in a call, its card with the call row */
  dragPill(disc, 'discord')
  const watchPill = () => { const p = document.getElementById('pill'); if (p && !p.dataset.islandDrag) { p.dataset.islandDrag = '1'; dragPill(p, 'spotify') } }
  /* placed when something moves the app pill (a view, the typing bar, the window's size, the bar's slide), not on a timer: idle means nothing runs */
  let placeQ = 0, chaseTo = 0
  let lastAt = ''
  const placeSoon = () => { if (placeQ) return; const go = () => { placeQ = 0; watchPill(); watchBar(); placePills(); const r = document.getElementById('shelf3d')?.getBoundingClientRect(), at = r ? Math.round(r.left) + ',' + Math.round(r.top) : ''; const still = at === lastAt; lastAt = at; if (still) chaseTo = 0 /* the app pill is not moving: stop following */; if (performance.now() < chaseTo) placeQ = requestAnimationFrame(go) }; placeQ = performance.now() < chaseTo ? requestAnimationFrame(go) : setTimeout(go, 0) } /* frame by frame only while the bar glides; otherwise once, with no frame asked for (idle stays idle) */
  const chase = ms => { chaseTo = Math.max(chaseTo, performance.now() + ms); placeSoon() } /* frame by frame while the bar glides */
  const watchBar = () => { const b = document.getElementById('bar'), k = document.getElementById('shelf3d'); if (b && !b.__island) { b.__island = 1; b.addEventListener('transitionrun', () => chase(700)); new MutationObserver(placeSoon).observe(b, { attributes: true, attributeFilter: ['style'] }) } if (k && !k.__island) { k.__island = 1; new ResizeObserver(placeSoon).observe(k) } const bb = document.getElementById('barbox'); if (bb && !bb.__island) { bb.__island = 1; new MutationObserver(() => chase(700)).observe(bb, { childList: true, characterData: true, subtree: true }) } }
  new MutationObserver(placeSoon).observe(document.body, { attributes: true, attributeFilter: ['class'] })
  addEventListener('resize', placeSoon)
  setInterval(() => { if (!on()) return; const t = box.querySelector('[data-id=time] b'); if (t) t.textContent = clock(new Date()) }, 1000) /* the island's clock, only while the island is on */

  function dragPill(node, id) {
    node.addEventListener('pointerdown', e => {
      if (e.button === 0) settle() /* a drag whose release never came ends first, so this one starts from where the pill really is */
      const free = node.classList.contains('free')
      if (e.button !== 0 || !(on() || free) || e.target.closest?.('input,button:not(#discordpill),[role=slider],.seek') || node.classList.contains('s-large')) return /* with the island on (a drop there means something) or a free pill (it moves), and never from the player's own controls */
      const x0 = e.clientX, y0 = e.clientY, card = id === 'spotify' ? node.querySelector('.pcard') : node
      if (!card) return
      const m = new DOMMatrix(getComputedStyle(node).transform), bx = id === 'spotify' ? m.m41 : parseFloat(node.style.left) || 0, by = id === 'spotify' ? m.m42 : parseFloat(node.style.top) || 0
      for (const a of card.getAnimations()) if (!(a instanceof CSSTransition || a instanceof CSSAnimation)) a.cancel() /* taken again mid-landing: the squash or glide stops where it is, upright */
      let moved = false, C = null, D = null, dx = 0, dy = 0
      const still = calm(), r0 = card.getBoundingClientRect()
      /* its resting centre for a given offset: Spotify's resting shape (268 by 50, pill.js SMALL), from the corner it grows from, so whatever its size now it stays put */
      const mid = (x, y) => id === 'spotify' ? { x: bx + x - 134, y: by + y } : { x: r0.left + r0.width / 2 + x, y: r0.top + r0.height / 2 + y }
      /* exactly under the hand, held where it was grabbed, leaning with the hand's speed (island-drag.js carry) */
      const put = (x, y) => { dx = x; dy = y; if (id === 'spotify') node.style.transform = `translate3d(${bx + x}px,${by + y}px,0)`; else { node.style.left = bx + x + 'px'; node.style.top = by + y + 'px' } }
      const mv = ev => {
        if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return
        if (!moved) { moved = true; node.classList.add('dragging'); C = carry(card, x0, y0, put); D = docks(spotsOf(id, true)); window.__barwin?.now?.() } /* carried: the whole screen is the window's, so the hand is heard anywhere (barwin.js zone); where it can go lights up */
        /* near a place it can go, it is drawn a little towards it (not with Less motion) */
        const c = mid(ev.clientX - x0, ev.clientY - y0), h = D.near(c.x, c.y), f = still || !h || h.dist === 0 ? 0 : .35 * h.k * h.k
        C.to(ev.clientX + (h ? (h.nx - c.x) * f : 0), ev.clientY + (h ? (h.ny - c.y) * f : 0))
      }
      const up = ev => {
        if (!moved) return
        C.to(ev.clientX, ev.clientY); C.up(); D.off(); eatClick()
        const hit = document.elementsFromPoint(ev.clientX, ev.clientY).find(n => n !== node && !node.contains(n))
        const c = mid(dx, dy), was = card.getBoundingClientRect(), at = { x: was.left + was.width / 2, y: was.top + was.height / 2, w: was.width, h: was.height }
        const kb = document.getElementById('shelf3d')?.getBoundingClientRect(), by2 = (r, p) => !!r?.width && ev.clientX > r.left - p && ev.clientX < r.right + p && ev.clientY > r.top - p && ev.clientY < r.bottom + p
        const next = new Set(docked()), fr = { ...(S.prefs?.pillFree || {}) }; delete fr[id]
        node.classList.remove('dragging')
        const glide = () => { placePills(); window.__pill?.place?.(); morph(card, at) } /* into its place with a spring and a squash, from where it was let go */
        if (hit?.closest?.('#shelf3d, #ask, #bar') || (!hit?.closest?.('#island') && by2(kb, 28))) {
          next.add(id)
          node.classList.add('landing'); keep({ pillDock: [...next], islandShow: shown().filter(x => x !== id), pillFree: fr }); glide()
          requestAnimationFrame(() => requestAnimationFrame(() => node.classList.remove('landing')))
        } else if ((hit?.closest?.('#island') || by2(box.hidden ? null : F.bg.getBoundingClientRect(), 24)) && on()) {
          next.delete(id)
          const show = new Set(shown()); show.add(id)
          keep({ pillDock: [...next], islandShow: [...show], island: true, pillFree: fr, ...(id === 'discord' ? { islandDiscordOff: false } : {}) })
          squash(id === 'spotify' ? G.nowNode() : dseg) /* taken into the notch: it lands there with a squash */
        } else {
          next.delete(id)
          const snap = near(id, c); if (!snap) fr[id] = share(c) /* let go near its place beside the bar: it snaps back there; anywhere else it stays where it was let go */
          node.classList.add('landing')
          keep({ pillDock: [...next], pillFree: fr })
          requestAnimationFrame(() => requestAnimationFrame(() => node.classList.remove('landing')))
          if (snap) glide(); else squash(card)
        }
        placePills(); window.__pill?.place?.(); window.__barwin?.now?.()
      }
      follow(e, mv, up)
    })
  }

  box.addEventListener('dragover', e => e.preventDefault())
  const shelfDrop = () => {
    const shelf = document.getElementById('shelf3d')
    if (!shelf || shelf.dataset.islandDrop) return
    shelf.dataset.islandDrop = '1'
    shelf.addEventListener('dragover', e => e.preventDefault())
  }

  hear('prefs.sync', m => { if (m.prefs && Object.keys(m.prefs).some(k => k === 'pillDock' || k === 'pillFree' || k.startsWith('island'))) { S.prefs = { ...S.prefs, ...m.prefs }; draw() } })
  hear('shell', () => { shelfDrop(); draw(); paintDisc() })
  hear('engine', m => { if (m.prefs) { S.prefs = { ...S.prefs, ...m.prefs }; draw() } })
  shelfDrop(); paintDisc(); draw()
  window.__island = { why: () => ({ peek, kind: F.kind(), drag: dragChip, hovered: Tb.hovered(), open: Tb.open(), kept: Tb.kept(), thin: box.classList.contains('thin') }), call: Cl, tabs: Tb, takes: (n, d) => G.takes(n, d), draw, on, place: () => { watchBar(); placePills() }, reach: () => on() && !box.hidden ? F.reach() : null, face: F, glance: G }
}
