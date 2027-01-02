// What the island opens into: a card that stretches out of the notch for a moment and settles back (island-face.js draws the surface).
//   track    a new song starts (Spotify on the island): its cover, the song and the artist, lit by the cover's colour
//   message  a notification lands (every one, from any app, chat or not, read by the shell core: notes.js); with the island on it shows only here:
//            the sender's picture with the app's badge, the name, the words, the app's name at the right, lit by the picture's colour.
//            Clicking it opens it, as the notification's own pop-up does.
//   vol      the volume changed: a level and the number
//   wifi     the Wi-Fi joined, changed or dropped a network
// The player, the mixer and the rest open in the island's panel (island-tabs.js), which these cards step aside for and come back to.
// A card goes by itself after a few seconds; not while the pointer is on it. A newer one takes the place of the one showing (messages wait
// their turn instead, one after another, so none is lost), the surface
// stretching straight from one size to the next. Nothing here runs while nothing happens: timers only while a card shows.
import { el, engine, host, on as hear, clock } from './link.js'
import { calm } from './motion.js'
import { glyph, G, appColour, tintFrom } from './island-face.js'

const STAY = { track: 4200, message: 6000, vol: 1800, wifi: 3200 }
const pic = s => typeof s === 'string' && /^data:image\/(png|jpeg|gif|webp|bmp|svg\+xml);base64,/.test(s) ? s : null
const mmss = s => !(s >= 0) ? '0:00' : Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')

// ctx: { box, face, on(), here(id): is this item on the island, draw() }
export function glance(ctx) {
  const { box, face } = ctx
  let timer = 0, held = false, leaveT = 0, wait = [], sticky = false /* an urgent note's card (an alarm, a call): it stays until one of its buttons is pressed */, showing = null /* messages waiting their turn while one shows */
  const hovered = () => !!ctx.hovered?.()
  const M = { on: false, playing: false, title: '', artist: '', pos: 0, dur: 0, at: 0, art: '', glow: null }
  const tints = new Map()
  const musicHere = () => ctx.on() && ctx.here('spotify') && M.on && !!M.title

  // ---- the notch's own song: a tiny cover, the song, little bars (built once, changed in place)
  const nowArt = el('img', { class: 'inart', alt: '', draggable: 'false' })
  const nowLine = el('span', { class: 'inline' })
  const nowIdle = el('span', { class: 'inidle', 'aria-hidden': 'true' }, glyph(G.note))
  const now = el('div', { class: 'inow', 'data-id': 'spotify', role: 'button', tabindex: '0' }, el('span', { class: 'inlogo', 'aria-hidden': 'true' }, glyph(G.spotify)), nowIdle, nowArt, nowLine, el('span', { class: 'ibars', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'), el('i')))
  function paintNow() {
    if (M.art) { if (nowArt.getAttribute('src') !== M.art) nowArt.src = M.art } else nowArt.removeAttribute('src')
    const song = M.on && !!M.title
    now.classList.toggle('noart', !M.art); now.classList.toggle('idle', !song)
    nowLine.textContent = song ? M.title + (M.artist ? ' · ' + M.artist : '') : 'Spotify'; now.title = nowLine.textContent /* the notch shows only the logo: the song is said on hover */
    now.title = (song ? M.title + (M.artist ? ', ' + M.artist : '') + '. Click for the player' : 'Spotify. Click to play') + '; drag it out of the island to make it a pill again.'
    box.classList.toggle('playing', musicHere() && M.playing)
    face.rest(musicHere() ? M.glow : null)
  }

  // ---- pieces
  const av = (src, letter, badge, rgb) => el('span', { class: 'gav st' },
    src ? el('img', { src, alt: '' }) : el('i', { class: 'gav0', style: rgb ? `--c:${rgb}` : '' }, (letter || '?').slice(0, 1).toUpperCase()),
    badge)
  const badgeFor = (app, icon) => { const c = appColour(app); if (c) return el('span', { class: 'gbadge', style: `--c:${c}` }, glyph(G.chat)); return pic(icon) ? el('span', { class: 'gbadge img' }, el('img', { src: icon, alt: '' })) : el('span', { class: 'gbadge', style: '--c:120,130,150' }, glyph(G.bell)) }

  // ---- showing one, and letting it go
  function open(v) {
    if (!ctx.on()) return
    if (sticky && face.kind() === 'message' && v.kind !== 'message') return /* a song or the volume never push an alarm off */
    clearTimeout(timer); timer = 0
    face.show(v)
    if (ctx.panel?.() && v.kind !== 'message') return /* the panel is open: it shows these itself */
    later(STAY[v.kind] ?? 4000)
  }
  function later(ms) { clearTimeout(timer); timer = setTimeout(() => { timer = 0; if (hovered() || held || sticky || box.querySelector('.gacts')?.contains(document.activeElement)) return; close() }, ms) } /* not while typing a reply */
  function close() { clearTimeout(timer); timer = 0; sticky = false; showing = null; if (!face.kind() || face.kind() === 'panel') return; if (wait.length && ctx.on()) return message(wait.shift(), true) /* the next waiting message takes its place */; face.show(null); ctx.after?.() } /* the panel it interrupted comes back while the pointer is still there */

  // ---- track: a new song
  function track() {
    const rgb = M.glow
    const node = el('div', { class: 'gcard gtrack' },
      el('span', { class: 'gart st' }, M.art ? el('img', { src: M.art, alt: '' }) : glyph(G.note)),
      el('span', { class: 'gtx' }, el('b', { class: 'st' }, M.title), el('span', { class: 'st' }, M.artist || 'Spotify')),
      el('span', { class: 'gend st' }, el('small', {}, 'Spotify'), el('span', { class: 'ibars' + (M.playing ? ' on' : ''), 'aria-hidden': 'true' }, el('i'), el('i'), el('i'), el('i'))))
    node.onclick = () => ctx.openTab?.('music')
    open({ kind: 'track', node, w: 440, h: 76, top: 0, glow: rgb })
  }

  const pos = () => Math.min(M.dur || Infinity, M.pos + (M.playing ? (performance.now() - M.at) / 1000 : 0))

  // ---- message: a chat app's notification
  function message(n, next = false) {
    if (!next && face.kind() === 'message') { wait = [...wait.filter(x => x.id !== n.id), n].slice(-6); return } /* one showing: this one waits its turn (each gets its moment, none is lost) */
    const rgbApp = appColour(n.app), avatar = pic(n.avatar), icon = pic(n.icon)
    const name = n.title || n.app || 'Notification', words = (n.lines ?? []).filter(Boolean).join(' ') || ''
    const parts = [av(avatar || (rgbApp ? null : icon), name, badgeFor(n.app, icon), rgbApp),
      el('span', { class: 'gtx' }, el('b', { class: 'st' }, name), words && el('span', { class: 'st' }, words)),
      el('span', { class: 'gend st' }, el('small', {}, n.app || ''))]
    const A = window.__notes?.actions?.(n, () => { if (showing === n.id && face.kind() === 'message') close() }) /* its own buttons (notes.js): pressed, the card goes */
    const row = A && el('div', { class: 'gmrow' }, ...parts)
    const node = A ? el('div', { class: 'gcard gmsg gact' + (A.urgent ? ' urgent' : ''), role: A.urgent ? 'alertdialog' : 'group', 'aria-label': (n.app || 'An app') + ': ' + name }, row, A.node) : el('div', { class: 'gcard gmsg', role: 'button', tabindex: '0', title: 'Open' }, ...parts)
    node.onclick = e => { if (e.target.closest?.('.gacts')) return; host({ t: 'shell.do', id: 'island-open', do: 'notes.open', note: n.id }); close() }
    const v = { kind: 'message', node, w: 470, h: 76, top: 0, glow: rgbApp }
    open(v); showing = n.id; sticky = !!A?.urgent
    if (A && face.kind() === 'message') { v.h = Math.ceil(row.offsetHeight + 12 + A.node.offsetHeight + 30); face.show(v); if (sticky) { clearTimeout(timer); timer = 0 } } /* as tall as its buttons need */
    const src = avatar || icon
    if (src) tintFrom(src, rgb => { if (rgb && face.kind() === 'message' && node.isConnected) face.glow(rgb) })
  }

  // ---- vol and wifi
  const vFill = el('i'), vNum = el('b'), vIcon = el('span', { class: 'gico st' })
  const vNode = el('div', { class: 'gcard gvol' }, vIcon, el('span', { class: 'gvtrack st' }, vFill), el('span', { class: 'gend st' }, vNum))
  function vol(s) {
    const v = Math.round(s.volume ?? 0), m = !!s.muted
    vIcon.replaceChildren(glyph(m || !v ? G.mute : G.vol)); vNum.textContent = m ? 'Muted' : v + '%'
    vNode.classList.toggle('muted', m)
    const f = m ? 0 : v / 100
    if (face.kind() === 'vol' && !calm()) { const from = getComputedStyle(vFill).transform; vFill.style.transform = `scaleX(${f})`; vFill.animate([{ transform: from === 'none' ? 'scaleX(0)' : from }, { transform: `scaleX(${f})` }], { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1.15)' }) } else vFill.style.transform = `scaleX(${f})`
    open({ kind: 'vol', node: vNode, w: 330, h: 50, top: 0, glow: '140,150,255' })
  }
  function wifi(w) {
    const up = w?.state === 'connected', off = w?.on === false
    const node = el('div', { class: 'gcard gwifi' },
      el('span', { class: 'gico ring st' + (up ? ' up' : '') }, glyph(up ? G.wifi : G.wifiOff)),
      el('span', { class: 'gtx' }, el('b', { class: 'st' }, up ? (w.ssid || 'Connected') : off ? 'Wi-Fi off' : 'Not connected'), el('span', { class: 'st' }, up ? 'Connected' : off ? 'Turned off' : 'No network')),
      el('span', { class: 'gend st' }, el('small', {}, 'Wi-Fi')))
    open({ kind: 'wifi', node, w: 360, h: 62, top: 0, glow: up ? '70,170,255' : '150,150,160' })
  }

  // ---- what happens
  /* every notification the island shows, and then only here (the bottom-right pop-up leaves it to the island; the list still keeps it):
     the island on, a pop-up moment (not quiet hours), and not over a full-screen game while "Quiet in games" is on */
  const takes = (n, d) => !!n && !!d?.pop && ctx.on() && !(document.body.classList.contains('full3d') && ctx.prefs?.()?.islandQuietGames !== false)
  let heardMedia = false
  hear('media', m => {
    const was = { ...M }
    if (m.art) M.art = m.art
    Object.assign(M, { on: !!m.on, playing: !!m.playing, title: m.title ?? '', artist: m.artist ?? '', pos: +m.pos || 0, dur: +m.dur || 0, at: performance.now() })
    if (!m.on) { M.art = ''; M.glow = null }
    const newArt = M.art && M.art !== was.art
    const changed = M.title !== was.title || M.artist !== was.artist
    if (newArt) { M.glow = tints.get(M.art) ?? M.glow; tintFrom(M.art, rgb => { if (!rgb) return; tints.set(M.art, rgb); if (tints.size > 60) tints.delete(tints.keys().next().value); M.glow = rgb; paintNow(); if (face.kind() === 'track') face.glow(rgb); ctx.media?.() }) }
    const nowHere = musicHere()
    paintNow()
    ctx.media?.()
    if (heardMedia && changed && nowHere && M.playing && was.on) track()
    heardMedia = true
  })
  const seen = { vol: null, wifi: null }
  hear('shell.ev', m => {
    const d = m.data ?? {}
    if (m.ev === 'note.added') { if (takes(d.note, d)) message(d.note); return }
    if (m.ev === 'note.removed') { wait = wait.filter(x => x.id !== d.note); return } /* read elsewhere: it no longer waits */
    if (m.ev !== 'quick.changed') return
    const s = d.sound?.output
    if (s) { const k = Math.round(s.volume ?? 0) + (s.muted ? 'm' : ''); if (seen.vol != null && k !== seen.vol && ctx.on() && ctx.here('vol')) vol(s); seen.vol = k }
    const w = d.wifi
    if (w) { const k = (w.on === false ? 'off' : w.state || '') + ':' + (w.ssid || ''); if (seen.wifi != null && k !== seen.wifi && ctx.on() && ctx.here('wifi')) wifi(w); seen.wifi = k }
  })
  hear('shell.re', m => { if (m.id !== 'island-quick' || !m.ok || !m.data) return; const s = m.data.sound?.output, w = m.data.wifi; if (s) seen.vol = Math.round(s.volume ?? 0) + (s.muted ? 'm' : ''); if (w) seen.wifi = (w.on === false ? 'off' : w.state || '') + ':' + (w.ssid || '') })

  /* the pointer on a card: it stays; gone from it, the card goes a moment later */
  box.addEventListener('pointerleave', () => { clearTimeout(leaveT); if (face.kind() && face.kind() !== 'panel' && !held) leaveT = setTimeout(() => { if (!hovered()) later(1400) }, 0) })

  /* hold(true): the card showing stays until hold(false) (another part keeping it open; the checks drawing it frame by frame) */
  const hold = on => { held = !!on; if (held) { clearTimeout(timer); timer = 0 } else if (face.kind() && face.kind() !== 'panel' && !hovered()) later(1400) }
  /* a click on the song in the notch: the player (or, with nothing playing, Spotify starts hidden, as the pill's own button does) */
  const tapSong = () => { if (musicHere()) ctx.openTab?.('music', true); else engine({ t: 'spotify.start' }) }
  /* a card from another part */
  const card = v => open(v)
  return { M, pos, card, takes: (n, d) => takes(n, d), waiting: () => wait.length, now: () => ctx.on() && ctx.here('spotify') ? now : null, nowNode: () => now, tapSong, paint: paintNow, hold, close: () => { clearTimeout(timer); wait = []; sticky = false; showing = null; if (face.kind()) face.show(null) } }
}
