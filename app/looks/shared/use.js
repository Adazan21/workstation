// Tokens: what your AIs write and read, as it happens. The engine sends true figures from Claude's, Codex's, Grok's and the local models' records ('tok'), the words still being written ('flow'),
// and how much of each plan is used ('limits' for Claude, 'codexLimits', 'grokLimits').
import { on, el, clock, when } from './link.js'
const full = n => Math.round(n).toLocaleString('en-US'), money = v => v >= 100 ? '$' + Math.round(v).toLocaleString('en-US') : '$' + v.toFixed(2)
export const by = t => { const d = new Date(t); return d.toDateString() === new Date().toDateString() || t - Date.now() < 6 * 36e5 ? 'at ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'on ' + d.toLocaleDateString([], { weekday: 'long' }) }
export const short = n => n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : full(n)
export const all = t => (t?.in ?? 0) + (t?.kept ?? 0) + (t?.again ?? 0) + (t?.out ?? 0)
const span = s => s < 60 ? Math.floor(s) + ' s' : s < 3600 ? Math.floor(s / 60) + ' min ' + String(Math.floor(s % 60)).padStart(2, '0') + ' s' : Math.floor(s / 3600) + ' h ' + String(Math.floor(s / 60 % 60)).padStart(2, '0') + ' min'
export const NAMES = m => m.replace(/^([a-z]+)-(\d+)-(\d+)$/, '$1 $2.$3').replace(/-/g, ' ').replace(/^./, c => c.toUpperCase())
// A number whose digits roll. Each digit keeps its place, counted from the right, so only what changes moves.
export function odo(n = 0) {
  const box = el('span', { class: 'odo' }), cols = []; let was = ''
  box.set = v => { const t = full(v); if (t === was) return box; was = t; box.setAttribute('aria-label', t); while (cols.length > t.length) cols.pop().remove()
    for (let i = 0; i < t.length; i++) { const c = t[t.length - 1 - i]; let b = cols[i]; const num = c >= '0' && c <= '9'; if (!b || b.num !== num) { const f = num ? el('i', { class: 'd', 'aria-hidden': 'true' }, el('i', {}, '0 1 2 3 4 5 6 7 8 9'.split(' ').map(x => el('u', {}, x)))) : el('i', { 'aria-hidden': 'true' }, c); f.num = num; b ? b.replaceWith(f) : box.prepend(f); cols[i] = b = f } if (num && b.at !== c) { b.at = c; b.firstChild.style.transform = `translateY(${-c * 10}%)` } } return box }
  return box.set(n)
}
export function usage({ S, act, engine, projects, follow, openChat, scroll }) {
  S.tok = null; S.flow = { n: 0, by: {} }; S.plan = null; const live = new Set(), turns = new Map() // chat -> when this answer began and what it had written by then
  const today = () => all(S.tok?.today) + S.flow.n
  const keep = (n, get) => { live.add({ n, get, used: false }); return n } // refreshed while it is on screen, forgotten after
  function tick() { for (const x of live) if (x.n.isConnected) { x.used = true; x.n.set(x.get()) } else if (x.used || (x.age = (x.age ?? 0) + 1) > 40) live.delete(x) }
  on('codexLimits', m => { S.codexLimits = m; if (!S.covered) draw() })
  on('grokLimits', m => { S.grokLimits = m; if (!S.covered) draw() })
  on('tok', m => { S.tok = m.s; if (!S.covered) { tick(); draw() } }); on('flow', m => { S.flow = m; if (!S.covered) tick() }); on('limits', m => { S.plan = m; if (!S.covered) draw() })
  // ---- your plan's limits, always in sight: small dials above the ask bar, like the gauges in a car. A needle springs to its value and rests; nothing redraws while nothing changes.
  const hud = el('div', { id: 'lims', role: 'group', 'aria-label': 'Plan limits' }); document.getElementById('bar')?.prepend(hud); let hudKey = ''
  const left = t => { const m = Math.max(0, Math.round((t - Date.now()) / 60000)); return m < 60 ? m + 'm' : m < 1440 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : new Date(t).toLocaleDateString([], { weekday: 'short' }) }
  const label = x => x.key === 'five_hour' ? 'Session' : x.key === 'seven_day' ? 'Week' : x.name.replace(/ this week$/i, ' week')
  const HOUR = 36e5, spanOf = x => x.span || (x.key === 'five_hour' ? 5 * HOUR : 168 * HOUR), hot = new Map() /* key -> on pace to run out; once lit it needs to drop under 96% projected to go out, so it does not flicker around 100 */
  function onPace(x) { const now = Date.now(), w = spanOf(x), gone = (now - (x.resets - w)) / w; if (x.pct >= 100 || x.over || !(gone >= .08 && gone < 1)) { hot.delete(x.key); return null } /* used up is red, not on fire; and the first moments of a window say too little */
    const speed = typeof x.pace === 'number' ? x.pace / HOUR : x.pct / (gone * w) /* the engine's own pace when it sent one, else the average since the window began */, proj = x.pct + speed * (x.resets - now), on = speed > 0 && proj >= (hot.get(x.key) ? 96 : 100); hot.set(x.key, on)
    return on ? { proj, out: Math.min(x.resets, x.full ?? now + (100 - x.pct) / speed) } : null }
  const at = t => (new Date(t).toDateString() === new Date().toDateString() ? '' : new Date(t).toLocaleDateString([], { weekday: 'short' }) + ' ') + clock(t)
  /* the dial: 240 degrees, 0 at lower left, 100 at lower right, centre (40,38) in an 80 by 72 box */
  const NS = 'http://www.w3.org/2000/svg', CX = 40, CY = 38, R = 33, xy = (p, r) => { const a = (2.4 * p - 120) * Math.PI / 180; return [CX + r * Math.sin(a), CY - r * Math.cos(a)] }, pt = (p, r) => xy(p, r).map(v => v.toFixed(2)).join(' ')
  const arc = (a, b, r = R) => `M${pt(a, r)}A${r} ${r} 0 ${(b - a) * 2.4 > 180 ? 1 : 0} 1 ${pt(b, r)}`, ticks = (a, b, s, r0, r1) => { let d = ''; for (let p = a; p <= b + .01; p += s) d += `M${pt(p, r0)}L${pt(p, r1)}`; return d }
  const NEEDLE = `M${CX - 1.25} ${CY - 18}L${CX - .4} ${CY - 31.5}L${CX + .4} ${CY - 31.5}L${CX + 1.25} ${CY - 18}Z`
  const FACE = `<circle class="face" cx="${CX}" cy="${CY}" r="37"/><path class="bez" d="${arc(16, 84, 37)}"/><g class="hx"><ellipse class="warm" cx="70" cy="42" rx="17" ry="22"/><path class="lick" d="${arc(80, 100, R + 1.2)}"/><g class="fl">${'<path class="tg" d="M-2 0C-2.7-2.4-1-4.4 0-8.6C1-4.4 2.7-2.4 2 0Q0 1.3-2 0Z"/>'.repeat(5)}</g>${'<circle class="em"/><circle class="em hot"/>'.repeat(2)}</g>`
    + `<path class="trk" d="${arc(0, 100)}"/><path class="red" d="${arc(80, 100)}"/><path class="tk" d="${ticks(0, 70, 10, 27.5, 23.5)}"/><path class="tk2" d="${ticks(5, 75, 10, 27.5, 25.6)}"/><path class="tkr" d="${ticks(80, 100, 10, 27.5, 23.5) + ticks(85, 95, 10, 27.5, 25.6)}"/>`
    + `<path class="val" pathLength="100" d="${arc(0, 100)}"/><g class="nd"><path class="ndg" d="${NEEDLE}"/><path class="ndl" d="${NEEDLE}"/></g>`
  hud.append(Object.assign(document.createElementNS(NS, 'svg'), { innerHTML: `<defs><filter id="gg-glow" filterUnits="userSpaceOnUse" x="-20" y="-20" width="120" height="112"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
    + `<filter id="gg-blur" filterUnits="userSpaceOnUse" x="-20" y="-20" width="120" height="112"><feGaussianBlur stdDeviation="1.5"/></filter>`
    + `<filter id="gg-heat" filterUnits="userSpaceOnUse" x="-20" y="-30" width="120" height="122"><feTurbulence type="fractalNoise" baseFrequency=".07 .16" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="6" xChannelSelector="R" yChannelSelector="G" result="d"/><feGaussianBlur in="d" stdDeviation="1.3"/></filter>`
    + `<filter id="gg-flick" filterUnits="userSpaceOnUse" x="-20" y="-30" width="120" height="122"><feTurbulence type="fractalNoise" baseFrequency=".12 .22" numOctaves="2" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" xChannelSelector="R" yChannelSelector="G" result="d"/><feGaussianBlur in="d" stdDeviation="1.8" result="g"/><feGaussianBlur in="d" stdDeviation=".4" result="s"/><feMerge><feMergeNode in="g"/><feMergeNode in="s"/></feMerge></filter>`
    + `<linearGradient id="gg-flame" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff2c0" stop-opacity=".95"/><stop offset=".3" stop-color="#ffb240" stop-opacity=".9"/><stop offset=".7" stop-color="#ff5a1f" stop-opacity=".55"/><stop offset="1" stop-color="#ff2d10" stop-opacity="0"/></linearGradient>`
    + `<radialGradient id="gg-face"><stop offset="0" stop-color="#000" stop-opacity=".8"/><stop offset=".72" stop-color="#000" stop-opacity=".62"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`
    + `<linearGradient id="gg-bez" gradientUnits="userSpaceOnUse" x1="6" y1="0" x2="74" y2="0"><stop offset="0" stop-opacity="0"/><stop offset=".5" stop-opacity=".2"/><stop offset="1" stop-opacity="0"/></linearGradient>`
    + `<radialGradient id="gg-warm"><stop offset="0" stop-color="#ff7a2a" stop-opacity=".5"/><stop offset=".5" stop-color="#ff3d1f" stop-opacity=".16"/><stop offset="1" stop-color="#ff2d10" stop-opacity="0"/></radialGradient></defs>` }))
  for (const [k, v] of [['class', 'ggdefs'], ['aria-hidden', 'true'], ['width', 0], ['height', 0]]) hud.lastChild.setAttribute(k, v); const turb = [...hud.querySelectorAll('feTurbulence')], G = new Map(), still = () => document.body.classList.contains('still'), K = 52, C = 9.6 /* a heavy needle: about 6% past the mark, settled in a little over a second */
  function gauge() { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 80 72'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = FACE
    const g = { n: el('div', { class: 'gg', role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 100 }, s, el('b', {}, '', el('small', {}, '%')), el('i', {}), el('span', {})), pos: 0, vel: 0, target: 0, k: Math.random() * 9 }
    g.nd = s.querySelector('.nd'); g.val = s.querySelector('.val'); g.warm = s.querySelector('.warm'); g.lick = s.querySelector('.lick'); g.tgs = [...s.querySelectorAll('.tg')]; g.ems = [...s.querySelectorAll('.em')].map(n => ({ n, t0: 0, life: 0 })); paint(g); return g }
  function paint(g) { const p = g.pos, sm = v => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v) }, a = Math.round(100 * sm((p - 48) / 2)) + '%', r = Math.round(100 * sm((p - 78) / 2)) + '%' /* green, amber from 50, red from 80, blended over the last two points so a sweep runs through them */
    g.nd.setAttribute('transform', `rotate(${(2.4 * p - 120).toFixed(2)} ${CX} ${CY})`); g.val.style.strokeDasharray = `${Math.max(0, p).toFixed(2)} 200`; g.val.style.opacity = p > .4 ? '' : 0
    if (a + r !== g.tone) { g.tone = a + r; g.n.style.setProperty('--a', a); g.n.style.setProperty('--r', r); g.n.classList.toggle('inred', p >= 79.5) } }
  function step(g, dt, now) { const w = g.sweep /* the start-up check: up to the stop, a breath, then down to the true value */
    if (w) { const t = (now - w.t0) / 1000; if (t < 0) return; if (t < .66) { g.pos = 100 * (.5 - .5 * Math.cos(Math.PI * t / .66)); return paint(g) } if (t < .84) { g.pos = 100; return paint(g) } g.sweep = null; g.vel = 0; g.n.classList.remove('wake') }
    for (let i = 0; i < 4; i++) { const h = dt / 4; g.vel += (K * (g.target - g.pos) - C * g.vel) * h; g.pos += g.vel * h }
    if (g.pos > 100.8) { g.pos = 100.8; g.vel *= -.3 } else if (g.pos < -.8) { g.pos = -.8; g.vel *= -.3 } /* the pins at either end */
    if (Math.abs(g.target - g.pos) < .03 && Math.abs(g.vel) < .06) { g.pos = g.target; g.vel = 0; g.moving = false } paint(g) }
  function burn(g, t, calm) { /* heat off the redline: a breathing glow, small tongues of flame that flicker in a heat shimmer, and a few sparks that rise and cool. calm: one still frame for Less motion */
    g.tgs.forEach((n, i) => { const p = 81 + i * 4.5, [x, y] = xy(p, R + 1.4), a = t * (6.5 + i * .9) + g.k + i * 2.1, f = calm ? 0 : (Math.sin(a) + .6 * Math.sin(a * 1.73 + 1.3) + .35 * Math.sin(a * 2.9 + .7)) / 1.95, m = [.72, .95, 1.1, .95, .72][i]
      n.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(.45 * (2.4 * p - 120) + 7 * f).toFixed(1)}) scale(${(m * (.82 + .08 * f)).toFixed(3)} ${(m * (.8 + .32 * f)).toFixed(3)})`) })
    if (calm) return; g.warm.style.opacity = (.62 + .22 * Math.sin(t * 1.9 + g.k) + .08 * Math.sin(t * 5.1 + g.k * 2)).toFixed(3); g.lick.style.opacity = (.5 + .2 * Math.sin(t * 6.3 + g.k) * Math.sin(t * 2.3 + g.k)).toFixed(3)
    for (const e of g.ems) { let a = (t - e.t0) / e.life; if (a >= 1 || !e.life) { e.t0 = t + Math.random() * (e.life ? .8 : 1.6); e.life = 1.2 + Math.random(); e.p = 82 + Math.random() * 17; e.h = 12 + Math.random() * 11; e.w = 1 + Math.random() * 4; e.s = .6 + Math.random() * .45; a = -1 }
      if (a < 0) { e.n.setAttribute('r', 0); continue } const [x, y] = xy(e.p, R + 5), up = 1 - (1 - a) * (1 - a) * .6 - .4 * (1 - a)
      e.n.setAttribute('cx', (x + e.w * a + Math.sin(a * 7 + g.k) * .7).toFixed(2)); e.n.setAttribute('cy', (y - e.h * up).toFixed(2)); e.n.setAttribute('r', (e.s * (1 - .55 * a)).toFixed(2)); e.n.style.opacity = (a < .12 ? a / .12 : Math.pow(1 - a, 1.4)).toFixed(3) } }
  let raf = 0, drew = 0, swept = false; const Q = new Set() /* the needles in the limits pill (the 3D bar's), moved by the same frames as the dials */
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame) }
  function frame(now) { raf = 0; const gs = [...G.values(), ...Q], moving = gs.some(g => g.moving), lit = gs.some(g => g.fire) && !still() && !document.body.classList.contains('rest'), fps = moving ? 60 : lit ? 30 : 0 /* never faster than 60, sparks at 30, and asleep at rest */
    if (!fps) { drew = 0; return } if (drew && now - drew < 1000 / fps - 3) { raf = requestAnimationFrame(frame); return } /* woke early on a fast screen */
    const dt = drew ? Math.min(.05, (now - drew) / 1000) : 1 / 60; drew = now; for (const g of gs) { if (g.moving) step(g, dt, now); if (lit && g.fire) burn(g, now / 1000) }
    if (lit) { const w = Math.sin(now / 430); turb[0].setAttribute('baseFrequency', `.07 ${(.16 + .025 * w).toFixed(4)}`); turb[1].setAttribute('baseFrequency', `.12 ${(.22 + .04 * Math.sin(now / 170)).toFixed(4)}`) } /* the shimmer */
    raf = -1; setTimeout(() => { raf = requestAnimationFrame(frame) }, Math.max(0, 1000 / fps - 4 - (performance.now() - now))) }
  new MutationObserver(() => { if ([...G.values()].some(g => g.fire)) kick() }).observe(document.body, { attributes: true, attributeFilter: ['class'] }) /* sparks stop for Less motion and when the screen rests, and start again after */
  function drawHud() { const l = (S.plan?.list ?? []).filter(x => x.resets > Date.now() - 6e4), fire = l.map(onPace), k = JSON.stringify(l.map((x, i) => [x.key, Math.round(x.pct * 10), left(x.resets), fire[i] && clock(fire[i].out)])); if (k === hudKey) return; hudKey = k
    const first = !swept && l.length > 0; for (const [key, g] of G) if (!l.some(x => x.key === key)) { g.n.remove(); G.delete(key) }
    l.forEach((x, i) => { let g = G.get(x.key); if (!g) G.set(x.key, g = gauge()); if (hud.children[i + 1] !== g.n) hud.insertBefore(g.n, hud.children[i + 1] ?? null) /* in the plan's order, after the shared defs */
      const p = Math.min(100, Math.max(0, x.pct)), f = fire[i], name = label(x); g.target = p; g.n.querySelector('b').firstChild.nodeValue = p < 10 ? Math.round(p * 10) / 10 : Math.round(p); g.n.querySelector('i').textContent = left(x.resets); g.n.querySelector('span').textContent = name
      g.n.title = name + ': ' + Math.round(p) + '% used, resets ' + when(x.resets) + (f ? `. On pace to run out around ${at(f.out)}, before it resets at ${at(x.resets)}` : ''); g.n.setAttribute('aria-label', name); g.n.setAttribute('aria-valuenow', Math.round(p)); g.n.setAttribute('aria-valuetext', g.n.title)
      if (!g.fire && f) { g.ems.forEach(e => { e.life = 0 }); burn(g, performance.now() / 1000, true) } g.fire = !!f; g.n.classList.toggle('fire', g.fire)
      if (still()) { g.pos = p; g.vel = 0; g.moving = false; g.sweep = null; paint(g) } else if (g.pos !== p || g.vel) g.moving = true })
    if (first) { swept = true; if (!still()) { const t0 = performance.now() + 350; [...G.values()].forEach((g, i) => { g.sweep = { t0: t0 + i * 120 }; g.moving = true; g.n.classList.add('wake') }) } } /* once per page load, like turning the key */
    kick() }
  const summary = el('div', { class: 'quotaSummary' }), details = el('div', { class: 'quotaDetails' })
  const card = el('div', { class: 'quotaCard', 'aria-hidden': 'true' })
  const pill = el('div', { class: 'quotaPill', style: 'display:none', tabindex: 0, role: 'group', 'aria-label': 'Usage limits' }, card, summary, details)
  hud.append(pill)
  // Same small-to-medium spring and hover timing as Spotify's pill.js.
  const shape = { h: 50, r: 25 }, velocity = { h: 0, r: 0 }
  let target = { ...shape }, frameId = 0, lastFrame = 0, expanded = false
  function drawQuota() {
    // Only the glass resizes. Reveal the stationary content with a clip.
    const scale = window.devicePixelRatio || 1
    const height = Math.round(shape.h * scale) / scale
    details.style.setProperty('--reveal', Math.max(0, height - 50) + 'px')
    Object.assign(card.style, { height: height + 'px',
      borderRadius: Math.min(shape.r, shape.h / 2) + 'px' })
  }
  function springQuota(now) {
    if (now - lastFrame < 15.5) { frameId = requestAnimationFrame(springQuota); return }
    const dt = Math.min(.034, (now - lastFrame) / 1000)
    lastFrame = now
    let settled = true
    for (const key in shape) {
      velocity[key] += ((target[key] - shape[key]) * 250 - velocity[key] * 26) * dt
      shape[key] += velocity[key] * dt
      if (Math.abs(target[key] - shape[key]) > .3 || Math.abs(velocity[key]) > .3) settled = false
    }
    if (settled) { Object.assign(shape, target); for (const key in velocity) velocity[key] = 0 }
    drawQuota()
    frameId = settled ? 0 : requestAnimationFrame(springQuota)
  }
  function placeLimits() {
    if (expanded) {
      const r = pill.getBoundingClientRect(), below = r.top < innerHeight - r.bottom
      pill.classList.toggle('below', below)
      const w = 138
      details.style.width = w + 'px'
      details.style.maxHeight = Math.max(50, (below ? innerHeight - r.top : r.bottom) - 62) + 'px'
      target = { h: 50 + details.offsetHeight, r: 26 }
    } else target = { h: 50, r: 25 }
    if (S.prefs?.calm || still() || matchMedia('(prefers-reduced-motion: reduce)').matches || pill.hidden) {
      cancelAnimationFrame(frameId); frameId = 0
      Object.assign(shape, target); for (const key in velocity) velocity[key] = 0
      drawQuota()
    } else if (!frameId && (shape.h !== target.h || shape.r !== target.r)) {
      lastFrame = performance.now() - 16
      frameId = requestAnimationFrame(springQuota)
    }
  }
  function expandLimits(open) {
    expanded = open && !pill.hidden
    pill.setAttribute('aria-expanded', String(expanded))
    placeLimits()
    if (expanded) window.__barwin?.now?.() /* the bar's own window (barwin.js) takes in the whole opened card now, before its glass springs open, so no frame of it is cut off */
  }
  pill.addEventListener('pointerenter', () => expandLimits(true))
  pill.addEventListener('pointerleave', () => expandLimits(false))
  pill.addEventListener('focus', () => expandLimits(true))
  pill.addEventListener('blur', () => expandLimits(pill.matches(':hover')))
  pill.addEventListener('keydown', e => { if (e.key === 'Escape') expandLimits(false) })
  addEventListener('resize', () => { if (expanded) placeLimits() })
  let layoutKey = '', entries = []
  const calm = () => S.prefs?.calm || still() || matchMedia('(prefers-reduced-motion: reduce)').matches
  const pillName = x => { const s = x.key === 'five_hour' || x.span === 5 * HOUR ? '5h session' : label(x).replace(/^(Codex|Grok) /i, ''); return s[0].toUpperCase() + s.slice(1) } /* "Week", "Fable week", "5h session" */
  function quotaEntry(parent, name) {
    const g = gauge(), time = el('small'); Q.add(g)
    g.n.querySelectorAll('i,span').forEach(n => n.remove())
    g.n.setAttribute('aria-label', name)
    parent.append(g.n, el('div', {}, el('strong', {}, name), time))
    return { g, time, number: g.n.querySelector('b').firstChild }
  }
  function refreshPill(team = S.team) {
    const lead = team?.models?.find(m => m.id === team.lead) ?? team?.models?.[0]
    const plan = lead?.kind === 'codex' ? S.codexLimits : lead?.kind === 'grok' ? S.grokLimits : lead?.kind === 'claude' ? S.plan : null
    const rows = (plan?.list ?? []).filter(x => x.resets > Date.now())
    const session = rows.find(x => x.key === 'five_hour') ?? rows.find(x => x.span === 5 * HOUR) ?? rows[0]
    if (!session) {
      if (!pill.hidden) { pill.hidden = true; expandLimits(false) }
      return
    }
    if (pill.hidden) pill.hidden = false
    const ordered = [session, ...rows.filter(x => x !== session)]
    const key = JSON.stringify([lead.id, lead.name, ordered.map(x => [x.key, x.name])])
    let measure = key !== layoutKey
    if (measure) {
      layoutKey = key; for (const e of entries) Q.delete(e.g)
      summary.replaceChildren()
      details.replaceChildren(el('strong', {}, lead.name))
      entries = ordered.map((x, i) => {
        if (!i) return quotaEntry(summary, pillName(session))
        const line = el('div', { class: 'quotaLine' })
        details.append(line)
        return quotaEntry(line, pillName(x))
      })
    }
    ordered.forEach((x, i) => {
      const entry = entries[i], { g, time, number } = entry
      const value = Math.round(Math.max(0, Math.min(100, x.pct)) * 10) / 10
      if (entry.value !== value) {
        entry.value = value; g.target = value
        if (calm() || pill.hidden) { g.pos = value; g.vel = 0; g.moving = false; paint(g) } else { g.moving = true; kick() } /* the needle springs to its value and rests, as the dials' do */
        number.nodeValue = String(value < 10 ? value : Math.round(value))
        g.n.setAttribute('aria-valuenow', Math.round(value))
      }
      const countdown = x.resets - Date.now() < 864e5 ? left(x.resets) + ' left' : 'Resets ' + left(x.resets) /* "2h 14m left", or "Resets Sun" when it is days away */
      if (time.textContent !== countdown) { time.textContent = countdown; measure = true }
      if (i && entry.reset !== x.resets) { entry.reset = x.resets; time.title = 'Resets ' + when(x.resets) }
    })
    if (expanded && measure) placeLimits()
  }
  on('team', team => refreshPill(team))
  on('codexLimits', () => refreshPill())
  on('grokLimits', () => refreshPill())
  on('limits', () => refreshPill())
  refreshPill()
  setInterval(refreshPill, 30000)
  on('limits', drawHud); setInterval(drawHud, 30e3)
  // ---- one conversation
  /* A chat can move between Claude, Codex, Grok and the local models; each keeps its records under its own name for the chat (collector.mjs).
     Its totals add them all up; this answer's count and the memory are those of the AI answering now. */
  const keysOf = c => [...new Set([c.session, c.grok, c.codex, c.id].filter(Boolean))]
  const keyOf = c => { const k = (S.team?.models ?? []).find(m => m.id === (c.now ?? c.lead))?.kind; return (k === 'grok' ? c.grok : k === 'codex' ? c.codex : k === 'claude' ? c.session : k ? c.id : null) ?? c.session ?? c.grok ?? c.codex ?? c.id }
  const lifeOf = c => { let o = null; for (const k of keysOf(c)) { const l = S.tok?.life?.[k]; if (!l) continue; o ??= { in: 0, kept: 0, again: 0, out: 0, usd: 0, n: 0 }; for (const f in o) o[f] += l[f] ?? 0 } return o }, wrote = c => (lifeOf(c)?.out ?? 0) + (S.flow.by[c.id]?.x ?? 0), readOf = c => { const l = lifeOf(c); return l ? l.in + l.kept + l.again : 0 }
  /* a chat carried on from another (Fresh chat): its totals run on from the earlier ones, kept apart (c.carried) so no day or model counts them twice. Its memory is its own. */
  const total = c => wrote(c) + readOf(c) + (c.carried?.out ?? 0) + (c.carried?.read ?? 0), earlier = k => k.chats > 1 ? `“${k.title}” and ${k.chats - 1} before it` : `“${k.title}”`
  function strip(c, more) { // the quiet line under a conversation's title
    const l = lifeOf(c), k = c.carried; if (!l && !S.flow.by[c.id] && !k) return null; const ctx = c.use?.n ?? S.tok?.ctx?.[keyOf(c)], pct = c.use ? Math.min(100, Math.round(c.use.n / c.use.of * 100)) : null, usd = (l?.usd ?? 0) + (k?.usd ?? 0)
    const from = k ? `This chat: ${short(wrote(c) + readOf(c))} tokens. From ${earlier(k)}: ${short((k.out ?? 0) + (k.read ?? 0))} tokens${k.usd > .005 ? ', worth ' + money(k.usd) : ''}.` : 'Tokens this chat has read and written'
    return el('div', { class: 'spent' }, el('span', { title: from }, keep(odo(total(c)), () => total(c)), ' tokens', k ? el('small', { class: 'carried' }, ` · includes ${short((k.out ?? 0) + (k.read ?? 0))} from ${k.chats > 1 ? 'earlier chats' : 'the earlier chat'}`) : null), usd > .005 && el('span', { title: 'What this would cost without a plan. You do not pay it.' + (k ? ' ' + from : '') }, 'worth ' + money(usd)), ctx ? el(more ? 'button' : 'span', { class: 'mem', onclick: more, title: more ? 'What fills it, and which add-ons it has' : null }, el('i', { class: 'gauge', style: pct == null ? 'display:none' : `--p:${pct}` }), pct == null ? short(ctx) + ' in memory' : `memory ${pct}% full`) : null)
  }
  const readLife = c => { const l = lifeOf(c); return l ? (l.in ?? 0) + (l.kept ?? 0) + (l.again ?? 0) : null }
  /* the tokens read when this answer began, kept for the page's life (a hot swap or a restart keeps counting from the same place); written once an answer */
  const bases = () => { try { return JSON.parse(sessionStorage.answerRead || '{}') } catch { return {} } }
  const keepBase = (c, t) => { if (!t || t.read0 != null || !S.tok) return; let saved = null; try { saved = bases()[c.id] } catch {}
    t.read0 = saved && saved.turns === (c.turns ?? 0) && saved.key === keyOf(c) ? saved.read0 : (readLife(c) ?? 0)
    try { const o = bases(); o[c.id] = { turns: c.turns ?? 0, key: keyOf(c), read0: t.read0 }; sessionStorage.answerRead = JSON.stringify(o) } catch {} }
  const dropBase = id => { try { const o = bases(); if (!o[id]) return; delete o[id]; sessionStorage.answerRead = JSON.stringify(o) } catch {} }
  const turn = c => { let t = turns.get(c.id); if (!c.busy) { turns.delete(c.id); dropBase(c.id); return null } if (!t) turns.set(c.id, t = { t0: c.see ? S.snap?.sessions?.find(s => s.key === c.session)?.since ?? Date.now() : Date.now(), }); keepBase(c, t); return t }
  /* this answer alone: what the records hold since it began (read and written), and what is still arriving. Never the chat's total, which arrives late for a chat that was resting. */
  /* this answer alone: what the records hold since it began (read and written), and what is still arriving. Never the chat's total, which arrives late for a chat that was resting.
     An engine that has not restarted yet (it waits until no chat is busy) still sends this answer as tokens written only: until it sends turnOut, add the tokens read since the answer began */
  const answer = c => {
    const f = S.flow.by[c.id] ?? {}, live = f.x ?? 0, rec = S.tok?.turn?.[keyOf(c)] ?? 0
    if (S.tok && 'turnOut' in S.tok) return rec + live
    const t = turns.get(c.id); keepBase(c, t)
    const read = readLife(c), gained = t?.read0 != null && read != null ? Math.max(0, read - t.read0) : 0, ask = f.ask ?? 0
    let pending = 0
    if (ask > 0 && live < ask) { if (t && t.askAt == null) t.askAt = read ?? 0; pending = Math.max(0, ask - Math.max(0, (read ?? 0) - (t?.askAt ?? 0))) }
    else if (t) t.askAt = null
    return rec + gained + live + pending
  }
  function working(c) { // in place of a spinner: what it is doing, for how long, and how many tokens this answer has read and written
    const t = turn(c); if (!t) return ''; const time = el('span', { class: 'num' }), n = keep(odo(0), () => answer(c)), what = el('b', {}); n.set(answer(c))
    const step = () => { if (!time.isConnected && step.on) return clearInterval(step.i); step.on ||= time.isConnected; const f = S.flow.by[c.id]; what.textContent = f?.on ? 'Writing' : S.items.get(c.id)?.some(i => i.k === 'tool' && i.state === 'run') ? 'Working' : 'Thinking'; time.textContent = span((Date.now() - t.t0) / 1000) }
    step(); step.i = setInterval(step, 1000); return el('div', { class: 'now' }, el('i', { class: 'beat' }), what, time, el('span', {}, n, ' tokens'))
  }
  // ---- the plan's limits
  const tone = p => p >= 90 ? 'red' : p >= 75 ? 'amber' : 'blue', even = x => Math.min(100, Math.max(0, 100 * (1 - (x.resets - Date.now()) / x.span)))
  const ahead = x => x.over || x.resets < Date.now() ? 'Starting over now' : x.full ? `At this pace it is used up ${by(x.full)}` : x.pct >= 99.5 ? 'Used up' : x.pace > 0 ? 'At this pace it lasts until it resets' : ''
  const limitRow = x => { const e = even(x), f = ahead(x); return el('div', { class: 'lim' }, el('div', { class: 'lh' }, el('b', {}, x.name), el('span', { class: 'num' }, (x.pct < 10 ? Math.round(x.pct * 10) / 10 : Math.round(x.pct)) + '%')), el('div', { class: 'gaug ' + tone(x.pct), title: `The mark shows where you would be if you used it evenly: ${Math.round(e)}%` }, el('i', { style: `width:${Math.min(100, x.pct)}%` }), el('u', { style: `left:${e}%` })), el('small', { class: x.full ? 'warn' : '' }, [f, 'Resets ' + when(x.resets)].filter(Boolean).join('. '))) }
  // ---- the whole page
  const nameOf = k => projects().find(p => p.key === k)?.name ?? S.snap?.sessions?.find(s => s.key === k)?.name ?? [...S.chats.values()].find(c => c.session === k || c.grok === k || c.codex === k || c.id === k)?.title
  const go = k => { const own = [...S.chats.values()].find(c => !c.see && (c.session === k || c.grok === k || c.codex === k || c.id === k)), p = projects().find(p => p.key === k) ?? S.snap?.sessions?.find(s => s.key === k && s.kind === 'session'); return own ? () => openChat(own.id) : p ? () => follow(p) : null }
  const bars = (rows, max) => el('div', { class: 'ub' }, rows.map(r => el(r.go ? 'button' : 'div', { class: 'ur', onclick: r.go ? e => { e.stopPropagation(); r.go() } : null }, el('span', {}, r.name), el('i', {}, el('i', { style: `width:${Math.max(.6, 100 * r.n / max)}%` })), el('b', { class: 'num' }, short(r.n)), el('small', {}, r.usd == null ? '' : money(r.usd)))))
  const tipOf = (box, sel) => { const tip = el('div', { class: 'utip', hidden: true }); box.append(tip); box.onpointermove = e => { const c = e.target.closest?.(sel); if (!c) { tip.hidden = true; return } tip.hidden = false; if (tip.textContent !== c.dataset.t) tip.textContent = c.dataset.t; const r = box.getBoundingClientRect(), x = c.getBoundingClientRect(); tip.style.transform = `translate(${Math.min(r.width - 90, Math.max(90, x.left + x.width / 2 - r.left))}px,${x.top - r.top - 8}px) translate(-50%,-100%)` }; box.onpointerleave = () => { tip.hidden = true }; return box }
  function heat(t) {
    const now = new Date(), col = now.getHours() * 2 + (now.getMinutes() >= 30), max = Math.max(1, ...t.hours.flat()), hr = h => new Date(2020, 0, 1, Math.floor(h / 2), h % 2 * 30).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    return tipOf(el('div', { class: 'heat' }, t.hours.map((row, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return [el('span', {}, i === 6 ? 'Today' : d.toLocaleDateString([], { weekday: 'short' })), row.map((v, h) => el('i', { class: i === 6 && h === col ? 'here' : i === 6 && h > col ? 'later' : '', style: v ? `--v:${Math.round(18 + 82 * Math.sqrt(v / max))}%` : '', 'data-t': `${d.toLocaleDateString([], { weekday: 'long' })} ${hr(h)}: ${full(v)} tokens` }))] }), el('span', {}), [0, 6, 12, 18].map(h => el('small', { style: `grid-column:span 12` }, new Date(2020, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' })))), 'i')
  }
  const longOf = t => { const d = t.days.filter(x => Date.now() - Date.parse(x.day) < 36 * 864e5)[0]; return d && Date.now() - Date.parse(d.day) > 14 * 864e5 ? 35 : 14 }
  function month(t) { const long = longOf(t), by = Object.fromEntries(t.days.map(d => [d.day, d])), l = Array.from({ length: long }, (_, i) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - long + 1 + i); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return { d, v: by[k]?.all ?? by[k]?.out ?? 0, usd: by[k]?.usd ?? 0 } }), max = Math.max(1, ...l.map(x => x.v))
    return tipOf(el('div', { class: 'month' }, l.map((x, i) => el('i', { class: i === long - 1 ? 'on' : '', 'data-t': `${x.d.toLocaleDateString([], { month: 'short', day: 'numeric' })}: ${full(x.v)} tokens${x.usd ? ', worth ' + money(x.usd) : ''}` }, el('i', { style: `height:${x.v ? Math.max(3, 100 * x.v / max) : 0}%` })))), '.month>i') }
  /* chats carried on from one another (Fresh chat) are one row: today's numbers of each, added once, under the newest */
  function chained(l) { const own = new Map([...S.chats.values()].filter(c => (c.session || c.grok || c.codex) && !c.see).flatMap(c => [[c.session, c], [c.grok, c], [c.codex, c]].filter(([k]) => k))), head = c => { for (let n = 0; c?.next && S.chats.get(c.next.id) && n < 50; n++) c = S.chats.get(c.next.id); return c }, out = new Map()
    for (const [k, v] of l) { const c = own.get(k), key = c && (c.prev || c.next) ? head(c)?.session ?? head(c)?.grok ?? head(c)?.codex ?? k : k, x = out.get(key) ?? { n: 0, usd: 0, all: 0 }; out.set(key, { ...v, all: x.all + all(v), usd: x.usd + (v.usd ?? 0), n: x.n + 1 }) }
    return [...out].sort((a, b) => b[1].all - a[1].all) }
  let page = null
  const signedIn = kind => (S.team?.models ?? []).some(m => m.kind === kind && m.ready)
  function planRows(limits, who, kind) { /* each AI's limits together, with when it last said them; a little apart from the next AI's */
    const rows = (limits?.list ?? []).filter(x => kind === 'claude' || x.resets > Date.now()) /* Claude's window that has just reset says it is starting over */; if (!rows.length && !signedIn(kind)) return null
    return el('div', { class: 'limgrp', style: 'margin-bottom:calc(24px*var(--z,1))' }, rows.map(limitRow), el('small', { class: 'muted' }, rows.length ? `${who}, as of ${at(limits.at)}` : `${who}'s limits show here once it reports them.`))
  }
  const codexRows = () => planRows(S.codexLimits, 'Codex', 'codex'), grokRows = () => planRows(S.grokLimits, 'Grok', 'grok')
  function whole() {
    const t = S.tok; if (!t) return el('div', { class: 'empty' }, el('div', {}, 'Adding up what has been read and written'))
    const was = all(t.was), now = all(t.today), more = was > 1000 ? Math.round((now / was - 1) * 100) : null, read = t.today.in + t.today.kept + t.today.again, models = Object.entries(t.by).sort((a, b) => all(b[1]) - all(a[1])), chats = chained(Object.entries(t.chats)), known = chats.filter(([k]) => nameOf(k)).slice(0, 7), rest = chats.filter(x => !known.includes(x)), other = rest.reduce((a, [, v]) => ({ all: a.all + v.all, usd: a.usd + v.usd }), { all: 0, usd: 0 })
    const rows = [...known.map(([k, v]) => ({ name: nameOf(k) + (v.n > 1 ? ` (+${v.n - 1} earlier)` : ''), n: v.all, usd: v.usd, go: go(k) })), ...(other.all ? [{ name: `${rest.length} short or closed ones`, n: other.all, usd: other.usd }] : [])]
    page = scroll(el('div', { class: 'usetop' }, el('div', { class: 'hero' }, keep(odo(today()), today), el('p', {}, 'tokens today', more == null ? '' : more >= 150 ? `, ${Math.round(more / 10 + 10) / 10} times as many as by this time yesterday` : Math.abs(more) < 3 ? ', about the same as by this time yesterday' : `, ${Math.abs(more)}% ${more > 0 ? 'more' : 'fewer'} than by this time yesterday`),
      el('div', { class: 'facts' }, el('div', {}, el('b', { class: 'num' }, short(t.rate)), 'a minute now'), el('div', {}, el('b', { class: 'num' }, short(t.today.out)), 'tokens written'), el('div', {}, el('b', { class: 'num' }, short(read)), 'read'), el('div', {}, el('b', { class: 'num' }, Math.round(100 * t.today.again / Math.max(1, read)) + '%'), 'of that from memory'), el('div', { title: 'Pay-as-you-go prices where a model has a published list. Your plan covers it.' }, el('b', { class: 'num' }, money(t.today.usd)), 'worth without a plan'), t.ever && el('div', { class: 'ever', title: `Every token read and written${t.ever.since ? ' since ' + new Date(t.ever.since).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' }) : ''}: ${full(all(t.ever))}${t.ever.usd > .005 ? ', worth ' + money(t.ever.usd) + ' without a plan' : ''}` }, el('b', { class: 'num' }, short(all(t.ever))), 'lifetime'))),
      el('div', { class: 'lims' }, S.plan ? planRows(S.plan, 'Claude', 'claude') : el('p', { class: 'muted' }, 'Your plan’s limits show here after Claude reports them.'), codexRows(), grokRows(), el('div', { class: 'btns' }, act('Check limits now', () => engine({ t: 'limits' }))))),
      el('h3', {}, 'The last seven days, by half hour'), heat(t), el('div', { class: 'charts' }, el('div', {}, el('h3', {}, 'By conversation today'), bars(rows, Math.max(1, ...rows.map(r => r.n)))), el('div', {}, el('h3', {}, 'By model today'), bars(models.map(([m, v]) => ({ name: NAMES(m), n: all(v), usd: v.usd })), Math.max(1, ...models.map(m => all(m[1])))), el('h3', {}, longOf(t) === 35 ? 'The last five weeks' : 'The last two weeks'), month(t))))
    page.classList.add('use'); return page
  }
  let due = 0
  function draw() { if (S.focus !== 'use' || !page?.isConnected || due) return; due = setTimeout(() => { due = 0; if (S.focus !== 'use' || !page.isConnected || page.matches(':hover') && page.querySelector('.utip:not([hidden])')) return; const at = page.scrollTop, old = page; old.replaceWith(whole()); page.scrollTop = at }, 2500) }
  /* the small Tokens panel: your lead's five-hour window, and any other past half or running out; a plan with no five-hour window shows its first */
  const tight = () => { const lead = S.team?.models?.find(m => m.id === S.team.lead) ?? S.team?.models?.[0], l = (lead?.kind === 'codex' ? S.codexLimits : lead?.kind === 'grok' ? S.grokLimits : S.plan)?.list ?? [], pick = l.filter(x => x.key === 'five_hour' || x.span === 5 * HOUR || x.pct > 50 || x.full); return (pick.length ? pick : l.slice(0, 1)).slice(0, 2) }
  return { bars, short, today, strip, working, whole, limitRow, tight, ahead, lifeOf, wrote, all }
}
