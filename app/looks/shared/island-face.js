// The island's face: the black notch that hangs from the top edge of the screen, and the one surface that stretches out of it into a card
// (a song, a message, the volume, the Wi-Fi) and settles back. island.js keeps what is on it (the chips, docking, dragging); this draws it.
//   - one surface (.ibg) behind everything: flat top flush with the screen's edge, rounded bottom corners. Its width, height and corner
//     radius move on a real spring (motion.js ease), overshooting a little as it opens and settling as it closes.
//   - a glow washing in from the left in the colour of what it shows (the album's cover, the sender's picture, the app's own colour): two
//     layers, so one colour crossfades into the next.
//   - what it shows comes in piece by piece, each a moment after the one before; Less motion: only fades, nothing stretches.
//   - reach(): the largest box it will fill (where it is going, and where it is coming from until it gets there), so the bar's own window
//     (barwin.js) takes that whole place into its shape before the surface grows into it.
// Nothing here runs while nothing changes: no timers, no frames, only the browser's own animations, which stop when they land.
import { el } from './link.js'
import { ease, calm } from './motion.js'

const NS = 'http://www.w3.org/2000/svg'
/* a small drawn picture (16 by 16): original shapes only */
export const glyph = (inner, cls = '') => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); s.innerHTML = inner; return s }
export const G = {
  chat: '<path fill="currentColor" d="M3.2 3h9.6A1.7 1.7 0 0 1 14.5 4.7v5.1a1.7 1.7 0 0 1-1.7 1.7H8.3l-3.1 2.4v-2.4h-2A1.7 1.7 0 0 1 1.5 9.8V4.7A1.7 1.7 0 0 1 3.2 3z"/><circle cx="5.6" cy="7.3" r="1" fill="#000" opacity=".35"/><circle cx="10.4" cy="7.3" r="1" fill="#000" opacity=".35"/>',
  wifi: '<path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M1.8 6.2a9 9 0 0 1 12.4 0M4 8.6a5.8 5.8 0 0 1 8 0M6.2 11a2.6 2.6 0 0 1 3.6 0"/><circle cx="8" cy="13.2" r="1.1" fill="currentColor"/>',
  wifiOff: '<path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M1.8 6.2a9 9 0 0 1 12.4 0M4 8.6a5.8 5.8 0 0 1 8 0M2.5 2.5l11 11"/>',
  vol: '<path fill="currentColor" d="M2 6h2.6L8 3v10L4.6 10H2z"/><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M10.4 5.6a3.4 3.4 0 0 1 0 4.8M12.3 3.8a6 6 0 0 1 0 8.4"/>',
  mute: '<path fill="currentColor" d="M2 6h2.6L8 3v10L4.6 10H2z"/><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M10.5 6l4 4M14.5 6l-4 4"/>',
  note: '<path fill="currentColor" d="M6 3.2 13 2v8.6a2 2 0 1 1-1.4-1.9V5L7.4 5.8v6.3a2 2 0 1 1-1.4-1.9z"/>',
  prev: '<path fill="currentColor" d="M3 3h1.6v10H3zM13.5 3.2v9.6L5.6 8z"/>',
  next: '<path fill="currentColor" d="M11.4 3H13v10h-1.6zM2.5 3.2v9.6L10.4 8z"/>',
  play: '<path fill="currentColor" d="M4.5 2.6v10.8L13.4 8z"/>',
  pause: '<path fill="currentColor" d="M4 2.8h2.8v10.4H4zM9.2 2.8H12v10.4H9.2z"/>',
  bell: '<path fill="currentColor" d="M8 1.8a4 4 0 0 1 4 4v2.6l1.3 2.2H2.7L4 8.4V5.8a4 4 0 0 1 4-4zM6.3 12.2h3.4a1.7 1.7 0 0 1-3.4 0z"/>',
  spotify: '<circle cx="8" cy="8" r="7" fill="currentColor"/><path fill="none" stroke="#000" stroke-linecap="round" d="M4.2 6.1c2.5-.8 5.4-.6 7.7.7" stroke-width="1.45"/><path fill="none" stroke="#000" stroke-linecap="round" d="M4.6 8.4c2.1-.6 4.4-.4 6.3.6" stroke-width="1.25"/><path fill="none" stroke="#000" stroke-linecap="round" d="M5 10.6c1.6-.4 3.3-.3 4.7.5" stroke-width="1.05"/>',
  discord: '<path fill="currentColor" d="M13.1 3.7a11.4 11.4 0 0 0-2.8-.9l-.36.72a10.5 10.5 0 0 0-3.9 0l-.36-.72a11.4 11.4 0 0 0-2.8.9C1.2 6.4.7 9 .9 11.6a11.5 11.5 0 0 0 3.5 1.75l.74-1.2a7.4 7.4 0 0 1-1.17-.56l.29-.23a8.2 8.2 0 0 0 7.5 0l.29.23c-.37.22-.76.4-1.17.56l.74 1.2a11.5 11.5 0 0 0 3.5-1.75c.3-3-.5-5.6-2.1-7.9zM5.7 10.1c-.7 0-1.3-.66-1.3-1.46s.57-1.46 1.3-1.46 1.3.66 1.3 1.46-.57 1.46-1.3 1.46zm4.6 0c-.7 0-1.3-.66-1.3-1.46s.57-1.46 1.3-1.46 1.3.66 1.3 1.46-.57 1.46-1.3 1.46z"/>',
  x: '<path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>'
}
/* an app's own colour, for its badge and its glow when it sends no picture */
export const APPS = [[/discord/i, '88,101,242'], [/whatsapp/i, '37,211,102'], [/telegram/i, '42,171,238'], [/signal/i, '58,118,240'], [/messenger/i, '0,132,255'], [/slack/i, '224,30,90'], [/teams/i, '98,100,167'], [/spotify/i, '30,215,96']]
export const appColour = name => APPS.find(([r]) => r.test(name || ''))?.[1] ?? null

/* the liveliest colour in a picture, brightened (as pill.js does for the cover): "r,g,b", or null */
export function tintOf(img) {
  try {
    if (!img?.naturalWidth) return null
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = 20; x.drawImage(img, 0, 0, 20, 20)
    const d = x.getImageData(0, 0, 20, 20).data; let best = null, bs = -1
    for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0, score = s * s * (mx / 255) * (mx > 50 ? 1 : .2) + (d[i + 3] < 128 ? -9 : 0); if (score > bs) { bs = score; best = [r, g, b] } }
    if (!best) return null; const mx = Math.max(...best) || 1, k = Math.max(1, 210 / mx); return best.map(v => Math.min(255, Math.round(v * k))).join(',')
  } catch { return null }
}
/* a picture's colour, once it has loaded (a data: picture loads at once; others may never tell: then nothing) */
export const tintFrom = (src, cb) => { if (!src) return cb(null); const i = new Image(); i.decoding = 'async'; i.onload = () => cb(tintOf(i)); i.onerror = () => cb(null); i.src = src }

const OPEN = ease(330, 21) /* opening: quick, with a little overshoot, the surface stretching out of the notch */
const SHUT = ease(380, 30) /* closing: settles back with barely any bounce */
const R0 = 16, R1 = 28 /* the notch's corner radius, the card's */

// box: #island. Returns { bg, view, show(v), fit(), glow(rgb), reach(), shownKind() }
export function face(box, opts = {}) {
  const glows = [el('i', { class: 'iglow' }), el('i', { class: 'iglow' })]
  const bg = el('div', { class: 'ibg', 'aria-hidden': 'true' }, ...glows, el('i', { class: 'irim' }))
  const view = el('div', { class: 'ixp' })
  let cur = null /* the card showing: { kind, w, h, top, glow } */, size = [0, 0], goingTo = null, was = null, anim = null, glowNow = null, gi = 0

  /* the surface's size: the notch (the box itself) or the card's */
  const target = () => cur ? [Math.max(cur.w, box.offsetWidth), cur.h] : [box.offsetWidth, box.offsetHeight]
  function set(w, h, r) { bg.style.width = w + 'px'; bg.style.height = h + 'px'; bg.style.borderRadius = `0 0 ${r}px ${r}px` }
  function morph(opening) {
    const [w, h] = target(), r = cur ? R1 : R0
    if (!size[0] || calm() || document.hidden) { anim?.cancel(); anim = null; set(w, h, r); size = [w, h]; goingTo = null; was = null; return }
    if (Math.abs(w - size[0]) < .5 && Math.abs(h - size[1]) < .5 && !anim) { set(w, h, r); return }
    const cs = getComputedStyle(bg), fw = parseFloat(cs.width) || size[0], fh = parseFloat(cs.height) || size[1], fr = parseFloat(cs.borderBottomLeftRadius) || R0
    anim?.cancel(); was = [Math.max(fw, w), Math.max(fh, h)]; goingTo = [w, h]; set(w, h, r); size = [w, h]
    const e = opening ? OPEN : SHUT
    anim = bg.animate([{ width: fw + 'px', height: fh + 'px', borderRadius: `0 0 ${fr}px ${fr}px` }, { width: w + 'px', height: h + 'px', borderRadius: `0 0 ${r}px ${r}px` }], { duration: e.duration, easing: e.easing })
    const me = anim; me.onfinish = () => { if (anim !== me) return; anim = null; was = null; goingTo = null; window.__barwin?.now?.() /* landed smaller: the window's shape may shrink (after its own wait) */ }
  }
  function glow(rgb) {
    if (rgb === glowNow) return; glowNow = rgb
    const off = glows[gi], on = glows[gi ^= 1]
    off.classList.remove('on')
    if (rgb) { on.style.setProperty('--c', rgb); on.classList.add('on') }
  }
  /* pieces come in one after another: each marked .st rises and fades in, a moment after the one before */
  function bring(node) {
    const parts = [...node.querySelectorAll('.st')]
    if (calm()) { node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' }); return }
    const e = ease(420, 26)
    parts.forEach((p, i) => p.animate([{ opacity: 0, transform: 'translateY(7px) scale(.96)', filter: 'blur(3px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: e.duration, easing: e.easing, delay: 70 + i * 45, fill: 'backwards' }))
  }
  /* a card shown again (the panel is one node, kept): whatever its last close left on it goes, so it draws in full every time, not as the glow alone */
  function revive(n) { n.__fade?.cancel(); n.__fade = null; n.classList.remove('gone'); n.style.pointerEvents = ''; for (const a of n.getAnimations()) a.cancel() } /* called once it is in the page again: a node out of it lists no animations */
  // v: null (back to the notch) or { kind, node, w, h, top (px under the row, or 0: the row steps aside), glow }
  function show(v) {
    const before = cur
    const old = [...view.children].find(n => !n.classList.contains('gone')) ?? null
    for (const o of [...view.children]) if ((!v || v.node !== o) && !o.classList.contains('gone')) {
      if (calm()) o.remove(); else { o.style.pointerEvents = 'none'; o.classList.add('gone'); const a = o.animate([{ opacity: 1 }, { opacity: 0, transform: v ? 'translateY(-4px)' : 'scale(.97)' }], { duration: v ? 120 : 160, easing: 'ease-in', fill: 'forwards' }); o.__fade = a; a.onfinish = () => { if (o.__fade === a) o.remove() } }
    }
    cur = v ? { ...v } : null
    box.classList.toggle('xp', !!cur)
    box.dataset.view = cur?.kind ?? ''
    box.classList.toggle('rowoff', !!cur && !cur.top)
    document.body.classList.toggle('isle-xp', !!cur && cur.h > box.offsetHeight + 14) /* a card reaching the pills under the island: they dip away while it shows (island.css) */
    if (cur) {
      view.style.top = (cur.top || 0) + 'px'; view.style.width = cur.w + 'px'; view.style.height = (cur.h - (cur.top || 0)) + 'px'
      if (v.node !== old) { view.append(v.node); revive(v.node); bring(v.node) }
    }
    glow(cur ? cur.glow ?? null : box.dataset.rest || null)
    window.__barwin?.now?.() /* the window takes the card's whole place before the surface grows into it */
    morph(!!cur && (!before || cur.w * cur.h > before.w * before.h))
    opts.changed?.()
  }
  /* the notch's contents changed size (a chip came or went, the clock's width): the notch follows, on the same spring */
  function fit() { morph(false) }
  /* an item pulled out of the notch (island-drag.js): the surface bulges down after it (dy) and leans (dx); let go (back): springs home */
  let pulled = 0
  function pull(dy, dx, back = false) {
    if (cur) return
    if (!back) { pulled = dy; anim?.cancel(); anim = null; bg.style.height = size[1] + dy + 'px'; bg.style.translate = `calc(-50% + ${dx}px) 0`; return }
    const from = size[1] + pulled, fx = bg.style.translate; pulled = 0
    bg.style.height = size[1] + 'px'; bg.style.translate = ''
    if (calm() || from === size[1]) return
    const e = ease(560, 17); bg.animate([{ height: from + 'px', translate: fx || '-50% 0' }, { height: size[1] + 'px', translate: '-50% 0' }], { duration: e.duration, easing: e.easing })
  }
  function reach() {
    const r = box.getBoundingClientRect(); if (!r.width || box.hidden) return null
    const cx = r.left + r.width / 2, [w, h] = target(), m = was ? [Math.max(was[0], w), Math.max(was[1], h)] : [w, h]
    let L = Math.min(r.left, cx - m[0] / 2), R = Math.max(r.right, cx + m[0] / 2), T = 0, B = Math.max(r.bottom, m[1] + pulled)
    for (const g of box.querySelectorAll('.ighost')) { const q = g.getBoundingClientRect(); L = Math.min(L, q.left - 30); R = Math.max(R, q.right + 30); T = Math.min(T, q.top - 30); B = Math.max(B, q.bottom + 30) } /* an item being dragged: wherever the hand takes it */
    return { left: L, top: T, right: R, bottom: B, width: R - L, height: B - T }
  }
  /* the notch's own quiet glow (the song playing), shown while nothing else is */
  const rest = rgb => { if (rgb) box.dataset.rest = rgb; else delete box.dataset.rest; if (!cur) glow(rgb || null) }
  new ResizeObserver(() => { if (!cur) morph(false) }).observe(box)
  return { bg, view, show, fit, glow, rest, reach, pull, kind: () => cur?.kind ?? null, goingTo: () => goingTo }
}
