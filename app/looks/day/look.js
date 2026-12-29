// Day: your day as a landscape. Time runs left to right, every project has its own street, and height is how much was written.
// The bright line is now; what is scheduled stands to the right of it. The parts lie along the bottom edge and rise when you reach for them.
import { steer } from '../shared/intent.js'
import { facts } from '../shared/facts.js'
import { world } from '../jarvis/world.js'
const mix = (a, b, k) => a + (b - a) * k, ease = k => k * k * k * (k * (k * 6 - 15) + 10), SLOT = 6e5, HOUR = 36e5, PAST = 12, NEXT = 5, X = 3.1 // units per hour
const HUE = [[.16, .62, .95], [.95, .5, .2], [.2, .78, .5], [.78, .42, .95], [.95, .76, .22], [.92, .32, .42], [.3, .82, .84]]
// where the camera goes for each part: eye and target, along (hours from now), up, and across
const VIEW = { core: [-3.7, 12.5, 18.5, -3.7, 0, .4], chat: [1.4, 8, 13.5, -1.2, .4, 0], files: [-10.5, 7, 14, -7.5, 0, -1], studio: [-.6, 3.4, 10, -2.6, 1.6, -1], skills: [3.4, 17, 23, .2, 0, 0], pc: [1.6, 4.2, 5, -7, .6, -.5], use: [-4.4, 6.4, 11.5, -5, .8, 0], runs: [2.2, 10, 17, 2.2, .5, 0], apps: [-2, 24, 17, -2, 0, 1] }
// a project keeps its street and colour while the desktop runs, whichever is busiest
const seen = new Map(), place = p => { const k = p.key ?? p.cwd; if (!seen.has(k)) seen.set(k, seen.size); return seen.get(k) }, hue = p => HUE[place(p) % 7]
export default ctx => {
  const { own, S, el, nodes, parts, act, status, focus, clock, projects, pace: beat, $ } = ctx, { TELL, waiting } = facts(ctx), ids = ['files', 'chat', 'studio', 'pc', 'use', 'skills', 'runs', 'apps'].filter(own)
  const canvas = $('#scene'), labels = $('#labels'), tabs = {}, stat = { fps: 0, cpu: 0, frames: 0, ms: 0, since: 0 }; let W3, scene = 'core', cut = -1e9, held = false, covered = false, last = 0, load = 0, mx = 0, my = 0, wake = () => {}, state = 'idle', sheet = 0
  try { W3 = world(canvas) } catch (e) { S.sceneError = String(e) }
  const cam = { p: null, from: null }, high = new Map(), streets = [], hours = [], posts = []; const strip = el('div', { class: 'strip' }); labels.append(strip)
  for (const id of ids) { const t = tabs[id] = el('div', { class: 'tab', 'data-id': id }, el('div', { class: 'card' }, el('p', {}), el('div', { class: 'rows' })), el('button', { class: 'cap', onclick: () => focus(id), onfocus: () => go(id) }, el('h2', {}, parts[id].title), el('b', {}))); strip.append(t) }
  const tag = (list, i, cls) => list[i] ??= labels.insertBefore(el('div', { class: 'mark ' + cls }), strip)
  function tell() { for (const id of ids) { const [a, b, rows] = TELL[id]?.() ?? ['', '', []], t = tabs[id], k = a + b + rows.map(r => r.textContent + !!r.querySelector('img')).join('|'); t.classList.toggle('wait', id === 'chat' && waiting().length > 0); if (k === t.key || S.sliding) continue; t.key = k; t.querySelector('.cap b').textContent = a; t.querySelector('p').textContent = b; t.querySelector('.rows').replaceChildren(...rows) } }
  function go(id) { if (id === scene) return; scene = id; cut = performance.now(); cam.from = cam.p && [...cam.p]; for (const k in tabs) tabs[k].classList.toggle('on', k === id); document.body.classList.toggle('dim', id !== 'core') }
  function arrange() {
    const W = innerWidth, H = innerHeight, home = S.focus === 'core', w = Math.min(1720, W - 88); sheet = Math.round(H * .3); if (!home) go(S.focus); document.body.classList.toggle('in', !home); if (document.body.dataset.was !== S.focus) hand.opened(); document.body.dataset.was = S.focus
    for (const id in nodes) { const p = nodes[id], s = p.style, on = id === S.focus; if (!own(id)) { s.display = 'none'; continue } p.classList.toggle('away', id !== 'core' && !on); if (id === 'core') { s.left = '44px'; s.top = '34px'; s.width = W * .5 + 'px'; s.height = '190px' } else { s.left = (W - w) / 2 + 'px'; s.top = sheet + 'px'; s.width = w + 'px'; s.height = H - sheet + 'px' } }
    const b = $('#bar').style, bw = Math.min(1215, Math.max(W * .56, W - 360)); b.left = W - bw - 44 + 'px'; b.top = '38px'; b.width = bw + 'px'; b.height = '60px'; tell()
  }
  const zone = (x, y) => { const H = innerHeight, W = innerWidth, n = ids.length, i = Math.min(n - 1, Math.max(0, Math.floor(x / W * n))); if (y < 110 && x > W * .5) return null; if (y > H - 116) return ids[i]; if (tabs[scene]) { const r = tabs[scene].firstChild.getBoundingClientRect(); if (y > r.top - 20 && x > r.left - 20 && x < r.right + 20) return scene } return 'core' }
  const hand = steer({ S, zone, current: () => scene, go, focus, title: '.tab.on .cap', inside: (x, y) => y > sheet - 24 || y < 110, within: (x, y) => y > sheet })
  addEventListener('pointermove', e => { if (!held) { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1 } }); canvas.addEventListener('click', () => {})
  const size = () => { canvas.width = innerWidth; canvas.height = innerHeight }; addEventListener('resize', size); size()
  function frame(now) {
    if (covered || document.hidden) { last = 0; return 0 } const moving = now - cut < 2300, fps = beat.fps(now, moving, load), dt = Math.min(.05, (now - (last || now - 16)) / 1000), t0 = performance.now(), t = now / 1000 % 3600, D = W3.data, clockNow = Date.now(), k = 1 - Math.exp(-dt * 2.2); last = now; let n = 0; if (!held) hand.tick(now, now - cut)
    const every = projects().slice(0, 7), lively = every.filter(p => p.busy || Object.keys(p.slots ?? {}).length || S.snap.jobs.some(j => j.project === p.name)), list = (lively.length > 2 ? lively : every.slice(0, 3)).sort((a, b) => place(a) - place(b)), z = i => (i - (list.length - 1) / 2) * 1.75, at = h => (h + 3.2) * X, put = (x, y, zz, w, h, d, c, e) => { if (n >= W3.MAX) return; const q = n++ * 12; D[q] = x; D[q + 1] = y + h / 2; D[q + 2] = zz; D[q + 3] = 0; D[q + 4] = w; D[q + 5] = h; D[q + 6] = d; D[q + 7] = 0; D[q + 8] = c[0]; D[q + 9] = c[1]; D[q + 10] = c[2]; D[q + 11] = e }
    const top = 1.75 * list.length / 2 + .6, end = PAST * 6
    // ground: one slab an hour, darker ahead of now
    const h0 = Math.floor(clockNow / HOUR), f = clockNow / HOUR - h0; for (let h = -PAST; h <= NEXT; h++) { const x = at(h - f + .5); put(x, -.32, 0, X - .06, .3, top * 2, h > 0 ? [.035, .045, .075] : [.06, .075, .115], 0) }
    list.forEach((p, i) => { const c = hue(p), zz = z(i), s0 = Math.floor(clockNow / SLOT); put(at(-PAST / 2 + NEXT / 2), 0, zz, (PAST + NEXT) * X, .02, .04, c, .07)
      for (let s = 0; s < end; s++) { const v = p.slots?.[s0 - s]; if (!v) continue; const key = p.key + (s0 - s), aim = .18 + Math.min(4.6, Math.log2(1 + v / 260) * .62), g = high.get(key) ?? 0, h = mix(g, aim, k); high.set(key, h); const age = s / end, x = at(-((s + clockNow % SLOT / SLOT) - .5) / 6), live = p.busy && s < 2; put(x, 0, zz, X / 6 - .07, h * (live ? 1 + Math.sin(t * 3 + s) * .03 : 1), 1.15, c.map(q => q * mix(.8, .32, age)), live ? .55 + Math.sin(t * 3) * .2 : .05) }
      if (p.busy) for (let u = 0; u < 5; u++) { const v = (t * .35 + u / 5) % 1; put(at(0), .2 + v * 3.4, zz + Math.sin(u * 4 + t) * .25, .09, .09, .09, c, 1.3 * (1 - v)) } })
    const jobs = (S.snap?.jobs ?? []).filter(j => j.at && j.at - clockNow < NEXT * HOUR), jx = j => at((j.at - clockNow) / HOUR); jobs.forEach((j, i) => { const l = Math.max(0, list.findIndex(p => p.name === j.project)), u = 1.7 + (i % 3) * .75; put(jx(j), 0, z(l), .07, u, .07, [1, .7, .2], .5); put(jx(j), u, z(l), .42, .42, .42, [1, .66, .16], .8 + Math.sin(t * 2 + i) * .15) })
    const glow = state === 'waiting' ? [1, .62, .12] : state === 'busy' ? [.25, .95, .62] : [.75, .86, 1]; put(at(0), 0, 0, .035, .04, top * 2, glow, 1.1); for (const s of [-1, 1]) put(at(0), 0, s * top, .045, 3.4, .045, glow, 1)
    // the camera
    const v = VIEW[scene] ?? VIEW.core /* the terminal has no place of its own on the landscape */, open = S.focus !== 'core', go2 = [at(v[0]), v[1], v[2], at(v[3]), v[4], v[5]], e = ease(Math.min(1, (now - cut) / 2000)); cam.p = cam.from ? go2.map((q, i) => mix(cam.from[i], q, e)) : go2; const c = cam.p, sw = Math.min(1.6, c[1] * .1); cam.y = mix(cam.y ?? 0, open ? .62 : scene === 'core' ? -.16 : .02, k)
    cam.mx = mix(cam.mx ?? 0, mx, k * .8); cam.my = mix(cam.my ?? 0, my, k * .8); W3.fly([c[0] + cam.mx * sw + Math.sin(t * .1) * .3, c[1] - cam.my * sw * .4, c[2]], [c[3], c[4], c[5]], .8, 0, cam.y, 0)
    const lp = new Float32Array(40), lc = new Float32Array(30); lp.set([at(0), 2, 0, 7], 0); lc.set(glow, 0); list.forEach((p, i) => { if (p.busy) { lp.set([at(-.2), 2.5, z(i), 6], (i + 1) * 4); lc.set(hue(p), (i + 1) * 3) } })
    W3.draw(n, { sun: [.5, .78, .38], sunC: [1.15, 1.02, .9], sky: [.24, .29, .42], lp, lc, centre: [at(-3), 0, 0], reach: 27, fy: .5, soft: .22, night: .55, glow: .15, t, top: [.05, .07, .13], low: [.012, .016, .032], fog: .0085 })
    // words on the landscape
    const show = !open, set = (m, text, p, on, cls) => { if (m.textContent !== text) m.textContent = text; if (!on) { m.style.visibility = 'hidden'; return } const q = W3.project(p), ok = q[0] > -80 && q[0] < innerWidth + 80 && q[1] > (q[0] < innerWidth * .55 ? 225 : 125) && q[1] < innerHeight - (scene === 'core' ? 130 : 470); m.style.visibility = ok ? '' : 'hidden'; m.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px) ${cls}` }
    for (let i = 0; i < 7; i++) { const m = tag(streets, i, 'street'), p = list[i]; if (p) m.style.color = `rgb(${hue(p).map(q => Math.round(255 * Math.sqrt(mix(q, 1, .35)))).join()})`; set(m, p?.name ?? '', [at(.25), .1, z(i)], show && p && scene !== 'runs', 'translate(8px,-50%)') }
    for (let i = 0; i <= PAST + NEXT; i += 2) { const h = i - PAST + 1, m = tag(hours, i / 2, 'hour'); set(m, new Date((h0 + h) * HOUR).toLocaleTimeString([], { hour: 'numeric' }), [at(h - f), -.3, top + .3], show, 'translate(-50%,0)') }
    for (let i = 0; i < 6; i++) { const j = jobs[i], m = tag(posts, i, 'post'); set(m, j ? clock(j.at) + (scene === 'runs' ? '  ' + (j.name ?? '') : '') : '', j ? [jx(j), 2.5 + (i % 3) * .75, z(Math.max(0, list.findIndex(p => p.name === j.project)))] : [0, 0, 0], show && j, 'translate(-50%,-100%)') }
    if (high.size > 900) for (const q of [...high.keys()].slice(0, 300)) high.delete(q)
    stat.frames++; stat.ms += performance.now() - t0; if (now - stat.since > 2000) { stat.fps = Math.round(stat.frames / (now - stat.since) * 1000); stat.cpu = +(stat.ms / stat.frames).toFixed(2); stat.frames = stat.ms = 0; stat.since = now } return fps
  }
  if (W3) wake = beat.run(frame); window.__sc = { stat, go, zone, now: () => scene, hold: h => { held = h }, set: o => { if ('covered' in o) covered = o.covered; wake() } }
  return { arrange, small() { return this.full() }, pulse() {}, sample(c, g) { load = g ?? 0 }, covered(on) { covered = on; wake() }, update(s) { state = S.force?.state ?? s.k; tell() },
    full() { tell(); const s = status(), d = new Date(); return el('div', { class: 'sky ' + s.k }, el('p', {}, d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) + '   ' + clock(d)), el('h1', {}, S.screen ? clock(d) : s.title), !S.screen && el('p', {}, s.sub), !S.screen && s.go && act(s.k === 'waiting' ? 'Answer' : 'Watch it work', s.go, s.k === 'waiting' ? 'main' : '')) } }
}
