// What every full-screen look shares: the names around the edge, their few useful rows, and where the open part goes.
// where each part lives on screen: column (0 left, 1 middle, 2 right) and height. A look may move some and add its own (o.place).
const SHORT = { chat: 'Chats', apps: 'Apps', skills: 'Start', use: 'Tokens', runs: 'Coming up' }
/* Conversations holds what Projects used to (the sessions, their stars and folders), and Studio took Terminal's place. The terminal panel is still there for > commands, but has no name on screen (parts.term.hidden). */
const ALL = { chat: [0, .08], studio: [0, .38], brain: [0, .68], pc: [2, .08], use: [2, .38], runs: [2, .68], skills: [1, .845] }
import { facts } from './facts.js'
import { pack } from './screens.js'
export function cinema(ctx, o) {
  const { own, S, parts, nodes, el, focus, $ } = ctx
  const labels = $('#labels'), nav = $('#nav')
  // each monitor lays out only its own parts, and rests on a scene of its own. With a spread you chose yourself (S.custom) the names are packed to fit.
  const BASE = { ...ALL, ...o.place }, PLACE = S.custom ? pack(BASE, Object.keys(BASE).filter(id => own(id) && parts[id] && !parts[id].hidden)) : Object.fromEntries(Object.entries(S.screens === 1 ? BASE : { ...BASE, files: [2, .06], studio: [2, .5], pc: [0, .06], apps: [2, .06], use: [0, .5], runs: [1, .05], ...(BASE.brain ? { brain: [0, .5] } : {}) }).filter(([id]) => own(id) && parts[id] && !parts[id].hidden))
  const { TELL, busyList, waiting } = facts(ctx)
  const spots = {}
  for (const id in PLACE) { const s = spots[id] = el('div', { 'data-id': id, class: 'spot ' + ['', 'mid', 'right'][PLACE[id][0]] }), b = el('button', { onclick: () => { if (S.focus !== 'chat') focus(id) }, onfocus: () => { if (S.focus !== 'chat') o.go(id) } }, el('h2', {}, parts[id].title), el('b', {}), el('div', { class: 'sub more' })), more = el('div', { class: 'more' }); s.append(b, more); s.key = ''; labels.append(s) }
  function tell() { for (const id in spots) { const [a, b, rows] = TELL[id](), s = spots[id], k = a + b + rows.map(r => r.textContent + !!r.querySelector('img')).join('|'); if (k === s.key || S.sliding) continue; s.key = k; const B = s.firstChild; B.children[1].textContent = a; B.children[2].textContent = b; s.lastChild.replaceChildren(...rows) }
    nav.replaceChildren(el('button', { onclick: () => focus('core') }, o.back), ...Object.keys(PLACE).map(id => el('button', { 'aria-current': S.focus === id, title: parts[id].title, 'aria-label': parts[id].title, onclick: () => focus(id) }, SHORT[id] ?? parts[id].title))); room() }
  // on the overview the message in the middle grows with a question and its answers: it moves up to keep clear of "Start something", and hides that name only if there is still no room
  function room() { const core = nodes.core, sk = spots.skills; if (!core || !sk || !PLACE.skills) return; if (S.focus !== 'core') { sk.classList.remove('hush'); return } const H = innerHeight, top0 = H * .655, need = [...core.children].reduce((m, c) => Math.max(m, c.offsetTop + c.offsetHeight), 0), end = (parseFloat(sk.style.top) || H * PLACE.skills[1]) - (document.body.classList.contains('bar3d') ? 24 : 0) /* bar3d.css lifts the name 24px */ - 14, top = Math.max(H * .5, Math.min(top0, end - need)); if (Math.abs((parseFloat(core.style.top) || 0) - top) > 1) core.style.top = top + 'px'; sk.classList.toggle('hush', top + need > end) }

  /* --dpx (app.css): the size of the words over the film, 1 on a 1440p screen, less on a laptop, more on 4K */
  const fit = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dpx')) || 1
  /* where the hand is steers the film: the outer columns belong to their names, the wide middle (the ring, the words under it) to the overview */
  const NEARBY = 48 /* px round a name that count as aiming at it: the hand has to come to the name itself, not just into its column */
  const zone = (x, y) => { const u = x / innerWidth, v = y / innerHeight; if (v > .925 && u > .3 && u < .7) return null; let best = null, bd = Infinity; for (const id in spots) { if (!PLACE[id]) continue; const r = spots[id].getBoundingClientRect(); if (!r.width) continue; const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom), d = Math.hypot(dx, dy); if (d <= NEARBY && d < bd) { bd = d; best = id } } return best ?? 'core' }
  /* the 3D bar's keys stand on the typing bar's glass: an open part ends above them, so they never sit on it. Put away (bar3d.js askOpen, the whole-desktop
     edition), the keys dock at the screen's bottom edge, below where the typing bar would be, so nothing is kept for them */
  const keysUp = () => { const B = document.body.classList; return !B.contains('bar3d') || B.contains('askshut') || hid() ? 0 : B.contains('keysfloat') ? 66 : 42 }
  /* the bar hidden (bar3d.js hideBar, the whole-desktop edition): its keys are gone; with the typing bar put away too, nothing at all is kept for it */
  const hid = () => !!ctx.S?.prefs?.barHidden && document.body.classList.contains('bar3d') && document.body.matches('.desk3d,.nobar')
  const barRoom = bar => hid() && document.body.classList.contains('askshut') ? 0 : bar + 16 + keysUp()
  function arrange() {
    const W = innerWidth - (document.body.matches('.sited') ? 20 : 0) /* room for the web page's rail; beside a docked app innerWidth is already only the desktop's part (dock.js) */, H = innerHeight, m = 30, home = S.focus === 'core', bar = 60, X = Math.round(W * (document.body.matches('.sited,.docked') ? .24 : .36)) /* with a web page or an app docked beside it, the chat keeps more of the narrower screen */, put = (n, x, y, w, h) => { n = n.style; n.left = x + 'px'; n.top = y + 'px'; n.width = w + 'px'; n.height = h + 'px' }
    if (!home) o.go(S.focus); document.body.classList.toggle('in', !home); if (document.body.dataset.was !== S.focus) o.hand().opened(); document.body.dataset.was = S.focus
    for (const id in nodes) { if (!own(id)) { nodes[id].style.display = 'none'; continue } const n = nodes[id], on = id === S.focus; n.style.display = !on && id !== 'core' && !PLACE[id] ? 'none' : '' /* a part with no name here (the terminal) shows only while open */; n.classList.toggle('away', !on && id !== 'core'); n.style.zIndex = on ? 3 : 1; n.style.visibility = id === 'core' && !home ? 'hidden' : ''
      if (id === 'core') put(n, W * .2, H * .655, W * .6, 200)
      else if (on) { const max = H - 2 * m - barRoom(bar), w = W - X - m; let h = max; if (id === 'term') h = Math.min(max, Math.max(420, 170 + S.term.length * 22)); else if (['studio', 'use', 'runs', 'skills'].includes(id)) { const s = n.querySelector('.scroll'); if (s) { s.style.height = 'auto'; s.style.width = w + 'px'; h = Math.max(150, Math.min(max, s.offsetHeight + n.firstChild.offsetHeight + 4)); s.style.height = s.style.width = '' } } put(n, X, m, w, h) }
      else if (PLACE[id]) { const [c, y] = PLACE[id]; put(n, [W * .1, W * .5, W * .9][c] - 450, H * (y + .1) - 280, 900, 560) } }
    for (const id in spots) { const [c, y] = PLACE[id], s = spots[id].style, w = Math.min(430, W * .27); s.width = (c === 1 ? 620 : w) + 'px'; s.left = (c === 0 ? 44 : c === 2 ? W - w - 44 : W / 2 - 310) + 'px'; s.top = (id === 'skills' && c === 1 ? Math.min(H * y, H - 166 - Math.max(spots[id].offsetHeight, 57 * fit())) /* on a short screen it stays clear of the bar and its keys */ : H * y) + 'px' }
    const bw = home ? Math.min(1215, Math.max(W * .62, W - 360)) : W - X - m; put($('#bar'), home ? (W - bw) / 2 : X, H - m - bar + 4, bw, bar); { const b = $('#bar').style; b.height = ''; b.top = 'auto'; b.bottom = (m - 4) + 'px' } /* anchored at the bottom, so a longer message grows the bar upward */
    nav.style.left = m + 'px'; nav.style.bottom = m + 'px'; nav.style.width = X - m * 2 + 'px'; nav.style.opacity = home ? 0 : 1; nav.style.visibility = home ? 'hidden' : ''; tell()
  }

  setInterval(() => { if (S.focus === 'core' && !document.hidden) room() }, 1000) /* the message in the middle can grow at any time (a question arrives, the picker shows): keep checking */
  return { PLACE, spots, tell, arrange, zone, busyList, waiting, room }
}
