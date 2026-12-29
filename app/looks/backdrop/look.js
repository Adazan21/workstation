// Backdrop: any picture, video or Wallpaper Engine background becomes the place you work in. Each part has its own view of it.
import { steer } from '../shared/intent.js'
import { cinema } from '../shared/cinema.js'
import { on } from '../shared/link.js'
import { film } from './film.js'
import { study, guess } from './study.js'
const mix = (a, b, k) => a + (b - a) * k, rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), STATE = { waiting: [1, .62, .12], working: [.1, .8, .5], busy: [.1, .8, .5], alert: [1, .2, .15], idle: [0, 0, 0] }
export default ctx => {
  const beat = ctx.pace; let wake = () => {}
  const { S, el, act, status, focus, host, engine, clock, $ } = ctx, { PLACE, spots, tell, arrange, zone, busyList } = cinema(ctx, { go: id => go(id), hand: () => hand, back: '‹ Whole view' })
  const canvas = $('#scene'); let W3, all = null, mine = null, asked = 0, busy = false
  try { W3 = film(canvas) } catch (e) { console.error(e); S.sceneError = String(e) }
  const HOME = { x: .5, y: .5, zoom: 1.06 }, cam = { x: .5, y: .5, zoom: 1.06, vx: 0, vy: 0, vz: 0 }, d = { gpu: 0, cpu: 0, working: 0, accent: [.36, .61, 1], state: [0, 0, 0], dim: .2, swap: 1, veil: 0, mx: 0, my: 0 }, aim = { gpu: 0, cpu: 0, working: 0 }
  let scene = 'core', mx = 0, my = 0, held = false, covered = false, last = 0, at0 = 0, vid0 = 0, load = 0, state = 'idle', cut = -1e9, slice = null; const stat = { frames: 0, ms: 0, since: 0, fps: 0, cpu: 0 }

  // ---- which background
  const chosen = () => { if (!all?.length) return null; const i = Math.max(0, all.findIndex(b => b.id === S.prefs?.background)); return all[(i + (all.length > 1 ? S.screen : 0)) % all.length] }
  const url = (b, f) => `https://backgrounds.local/${b.id}/${encodeURIComponent(f)}?${b.stamp}`
  const picture = src => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(Error('That background could not be opened.')); i.src = src })
  const movie = src => new Promise((ok, no) => { const v = document.createElement('video'); Object.assign(v, { crossOrigin: 'anonymous', muted: true, loop: true, playsInline: true, src }); v.onloadeddata = () => { const t = setTimeout(() => ok(v), 2500); v.requestVideoFrameCallback(() => { clearTimeout(t); ok(v) }); v.play().catch(() => {}) }; /* a loaded video is black until its first frame is shown */ v.onerror = () => no(Error('This video uses a format that cannot be played here.')); v.load() })
  async function use(b) {
    const key = b && JSON.stringify(b); if (!b || key === mine?.key || !W3) return; const turn = ++asked
    try {
      let image, video, w, h; if (b.kind === 'video') { video = await movie(url(b, b.file)); w = video.videoWidth; h = video.videoHeight } else { image = await picture(url(b, b.file)); w = image.naturalWidth; h = image.naturalHeight; const m = W3.most / Math.max(w, h); if (m < 1) { const c = document.createElement('canvas'); c.width = w * m; c.height = h * m; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, c.width, c.height); image = c } }
      const deep = b.depth ? await picture(url(b, b.depth)) : guess(video ?? image); if (turn !== asked) { video?.removeAttribute('src'); return }
      let auto = b.auto?.views && Object.keys(b.auto.views).length && !['projects', 'term'].some(k => k in b.auto.views) ? b.auto : null; /* views learned before Studio took Terminal's place and Projects joined Conversations are learned again */ if (!auto) { auto = study(video ?? image, S.screens === 1 ? PLACE : FULL); if (!S.screen) engine({ t: 'bg.learn', id: b.id, auto }) }
      mine?.video?.pause(); const first = !mine; W3.show({ image, video, deep, w, h }); mine = { key, b, video, w, h, auto, accent: rgb(b.accent ?? auto.accent), dim: b.dim ?? auto.dim }; if (!covered) video?.play().catch(() => {}); d.swap = first ? 1 : 0; cut = performance.now()
      // two monitors, one background: each shows its own stretch of it
      slice = S.screens > 1 && all.length === 1 ? S.screen : null; if (first) Object.assign(cam, goal()); picks()
    } catch (e) { S.sceneError = e.message; $('#toast').textContent = e.message; $('#toast').hidden = false; setTimeout(() => { $('#toast').hidden = true }, 6000) }
  }
  const FULL = { chat: [0, .06], files: [0, .4], studio: [0, .69], pc: [2, .06], use: [2, .275], runs: [2, .49], apps: [2, .705], skills: [1, .845] }
  // the view for a part, kept inside the picture and never so close that it turns blurry
  function goal() {
    const v = { ...HOME, ...mine?.auto?.views?.[scene], ...mine?.b.views?.[scene] }, W = innerWidth, H = innerHeight; if (!mine) return v; const a = W / H / (mine.w / mine.h), sx = a < 1 ? a : 1, sy = a < 1 ? 1 : 1 / a
    let z = Math.max(slice === null ? 1.04 : S.screens * 1.04, Math.min(v.zoom * (slice === null ? 1 : S.screens * .8), Math.max(1.3, mine.w * sx / W * 2.2))), x = v.x, y = v.y; if (S.focus !== 'core') z *= 1.08
    if (scene !== 'core') { const c = PLACE[scene]?.[0]; x += (c === 0 ? -.13 : c === 2 ? .13 : 0) * sx / z; if (S.focus !== 'core') x = v.x + .3 * sx / z; if (c === 1) y += (PLACE[scene][1] < .5 ? -.08 : .08) * sy / z } else if (slice !== null) x = (S.screen + .5) / S.screens
    const m = .008, hx = sx / z / 2 + m, hy = sy / z / 2 + m; return { x: Math.min(1 - hx, Math.max(hx, x)), y: Math.min(1 - hy, Math.max(hy, y)), zoom: z }
  }

  // ---- choosing and adding, under the headline
  const pick = el('div', { class: 'pick' })
  function picks() { const b = chosen(); pick.replaceChildren(...(all ?? []).slice(0, 6).map(m => el('button', { 'aria-pressed': m.id === b?.id, onclick: () => { S.prefs = { ...S.prefs, background: m.id }; engine({ t: 'prefs', prefs: { background: m.id } }); use(chosen()); picks() } }, m.name)), el('button', { class: 'mode', disabled: busy, onclick: () => host({ t: 'bgfile' }) }, busy ? 'Adding…' : 'Add a background'), el('button', { class: 'mode', onclick: () => host({ t: 'look', name: 'jarvis' }) }, 'Tiffany mode'), el('button', { class: 'mode', onclick: () => host({ t: 'look', name: 'workshop' }) }, 'Workshop mode')) }
  on('bgfile', ({ path }) => { busy = true; picks(); engine({ t: 'bg.add', path }) })
  on('bg.fail', () => { busy = false; picks() })
  on('bg.list', ({ list, pick: id }) => { all = list; busy = false; if (id) S.prefs = { ...S.prefs, background: id }; picks(); if (list.length) use(chosen()); ctx.S.noBackdrop = !list.length; dispatchEvent(new Event('bg')) }); engine({ t: 'bg.list' })

  function go(id) { if (id === scene) return; scene = id; cut = performance.now(); document.body.classList.toggle('dim', id !== 'core'); for (const k in spots) spots[k].classList.toggle('on', k === id) }
  const hand = steer({ S, zone, current: () => scene, go, focus, title: '.spot.on>button', left: () => Math.round(innerWidth * .36) })
  addEventListener('pointermove', e => { if (!held) { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1 } }); canvas.addEventListener('click', e => { if (S.focus !== 'core') return; const id = zone(e.clientX, e.clientY); if (id && id !== 'core') focus(id) })
  const size = () => { canvas.width = innerWidth; canvas.height = innerHeight }; addEventListener('resize', size); size()
  function frame(now) {
    if (covered || document.hidden || !W3) { last = 0; return 0 } const moving = now - cut < 2600 || d.swap < 1, fps = beat.fps(now, moving, load); if (!last) last = now - 16
    const dt = Math.min(.05, (now - last) / 1000), t0 = performance.now(), t = now / 1000 % 3600, ks = 1 - Math.exp(-dt * 2.4), M = { parallax: .6, drift: .5, blocks: .5, ...mine?.b.motion }; at0 = last = now; if (!held) hand.tick(now, now - cut)
    // a spring without bounce: changing your mind halfway bends the path instead of restarting it
    const g = goal(), w = 2.9; for (const [k, v] of [['x', 'vx'], ['y', 'vy'], ['zoom', 'vz']]) { cam[v] += ((g[k] - cam[k]) * w * w - 2 * w * cam[v]) * dt; cam[k] += cam[v] * dt }
    for (const k in aim) d[k] = mix(d[k], aim[k], ks * .6); for (let i = 0; i < 3; i++) { d.accent[i] = mix(d.accent[i], mine?.accent[i] ?? .5, ks); d.state[i] = mix(d.state[i], (STATE[state] ?? STATE.idle)[i], ks) } d.dim = mix(d.dim, mine?.dim ?? .2, ks); d.veil = mix(d.veil, scene === 'core' ? 0 : 1, ks); d.mx = mix(d.mx, mx, ks); d.my = mix(d.my, my, ks); if (d.swap < 1) { d.swap = Math.min(1, d.swap + dt / 1.8); if (d.swap === 1) W3.settled() }
    const speed = Math.min(1, Math.hypot(cam.vx * 2.4, cam.vy * 2.4, cam.vz * .8)), fresh = now - vid0 > 32; if (fresh) vid0 = now; const D = M.drift * .012
    W3.draw({ x: cam.x + Math.sin(t * .13) * D * .4, y: cam.y + Math.cos(t * .17) * D * .3, zoom: cam.zoom * (1.01 + Math.sin(t * .09) * D), lean: [d.mx * .05 + Math.sin(t * .11) * D, d.my * .035 + Math.cos(t * .14) * D], push: cam.vz * .22 * M.parallax, blocks: Math.max(speed * speed * (3 - 2 * speed), Math.sin(d.swap * Math.PI) * .8) * M.blocks, par: M.parallax, t, swap: d.swap, dim: d.dim, gpu: d.gpu, veil: d.veil, accent: d.accent, state: d.state, fresh, effects: (mine?.b.effects ?? []).map(e => ({ ...e, power: e.strength * (e.follows === 'none' ? 1 : .15 + .85 * Math.min(1, d[e.follows])) })) })
    stat.frames++; stat.ms += performance.now() - t0; if (now - stat.since > 2000) { stat.fps = Math.round(stat.frames / (now - stat.since) * 1000); stat.cpu = +(stat.ms / stat.frames).toFixed(2); stat.frames = stat.ms = 0; stat.since = now } return fps
  }
  if (W3) wake = beat.run(frame); window.__sc = { stat, go, now: () => scene, hold: h => { held = h }, set: o => { if ('covered' in o) covered = o.covered; wake() }, cam, bg: () => mine && { id: mine.b.id, w: mine.w, h: mine.h, views: mine.auto.views, accent: mine.b.accent ?? mine.auto.accent, dim: mine.dim, video: !!mine.video } }
  return {
    arrange, small: () => '', pulse() {}, sample(c, g) { load = g ?? 0 }, covered(on) { covered = on; wake(); if (mine?.video) on ? mine.video.pause() : mine.video.play().catch(() => {}) },
    update(s) { state = S.force?.state ?? s.k; const n = S.snap; if (n) { aim.cpu = n.cpu.pct / 100; aim.gpu = (n.gpu?.pct ?? 0) / 100 } aim.working = busyList().length ? 1 : 0; if (all?.length) use(chosen()); tell() },
    full() { if (S.screen) return el('div', { class: 'sky' }, el('h1', {}, clock(Date.now())), el('p', {}, new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }))); const s = status(), none = all && !all.length; picks(); return el('div', { class: 'sky ' + s.k }, el('h1', {}, none ? 'Bring your own world' : s.title), el('p', {}, none ? 'Add a picture, a video or a Wallpaper Engine folder. The camera learns where to go.' : s.sub), el('div', { class: 'btns' }, s.go && !none && act(s.k === 'waiting' ? 'Answer Claude' : 'Watch it work', s.go, s.k === 'waiting' ? 'main' : '')), pick) },
  }
}
