// Jarvis: the whole screen is a film. Where the cursor rests decides the scene; a click opens that part to work in.
import { steer } from '../shared/intent.js'
import { by } from '../shared/use.js'
import { cinema } from '../shared/cinema.js'
import { world } from './world.js'
import { scenes, shapes, N, WALL } from './scenes.js'
import { read, ramp, feel, tight } from './live.js'
import { count, read as readCount, step as stepCount, NUM, G } from './count.js'
import { checks } from './checks.js'
const mix = (a, b, k) => a + (b - a) * k, ease = k => k * k * k * (k * (k * 6 - 15) + 10)
const COL = { waiting: [1, .66, .16], working: [.22, .92, .64], busy: [.22, .92, .64], alert: [1, .3, .24], idle: [.3, .56, 1] }
export default ctx => {
  const beat = ctx.pace; let wake = () => {}
  const { own, S, parts, nodes, el, act, status, focus, pickWhere, openChat, projects, elsewhere, mine, nameFor, host, engine, shareBox, shareRows, skillGrid, ago, clock, base, big, $ } = ctx, { PLACE, spots, tell, arrange, zone, busyList, waiting } = cinema(ctx, { go: id => go(id), hand: () => hand, back: '‹ Back to the film', place: { files: [0, .35], term: [0, .56], brain: [0, .75] } })
  const film = id => id !== 'core' || !S.screen ? id : ['runs', 'pc', 'apps', 'use', 'projects', 'files', 'term', 'skills', 'brain', 'chat'].find(own) ?? 'apps'
  const canvas = $('#scene'), labels = $('#labels'), nav = $('#nav'); let W3
  try { W3 = world(canvas) } catch (e) { console.error(e); S.sceneError = String(e) }
  // ---- which scene: the cursor decides, after resting a moment
  let scene = 'core', from = null, cut = -1e9, mx = 0, my = 0
  // remember where everything is and how fast it moves, so the next scene picks up from there
  const lamps = { p: new Float32Array(40), c: new Float32Array(30) }, near = (a, b) => { const x = (b - a) % (Math.PI * 2); return a + (x > Math.PI ? x - Math.PI * 2 : x < -Math.PI ? x + Math.PI * 2 : x) } // the short way round
  function leave() {
    const v = new Float32Array(N * 12), s = new Float32Array(N * 3), D = W3?.data; if (D) for (let o = 0, q = 0; o < v.length; o += 12, q += 3) { v[o] = D[o]; v[o + 1] = D[o + 1]; v[o + 2] = D[o + 2]; v[o + 10] = D[o + 3]; v[o + 3] = D[o + 4]; v[o + 4] = D[o + 5]; v[o + 5] = D[o + 6]; v[o + 11] = D[o + 7]; v[o + 6] = D[o + 8]; v[o + 7] = D[o + 9]; v[o + 8] = D[o + 10]; v[o + 9] = D[o + 11]; for (let j = 0; j < 3; j++) { const x = (D[o + j] - lastD[o + j]) / wasDt; s[q + j] = x > 14 || x < -14 ? 0 : x } }
    from = { lp: lamps.p.slice(0, 20), lc: lamps.c.slice(0, 15), v, s, eye: [...cam.eye], ev: [...cam.v], to: [...cam.to], fov: cam.fov, grade: { ...grade }, roll: cam.roll }; cut = performance.now()
  }
  function reshape(n) { for (const b of document.querySelectorAll('.pick [aria-pressed]')) b.setAttribute('aria-pressed', b.textContent === n); if (n === d.shape || !shapes[n]) return; leave(); d.shape = n; engine({ t: 'prefs', prefs: { shape: n } }); S.prefs = { ...S.prefs, shape: n } }
  let stage = null
  function go(id) { if (id === scene || stage && id !== 'team' || playing) return; leave(); scene = id; document.body.classList.toggle('dim', id !== 'core'); for (const k in spots) spots[k].classList.toggle('on', k === id) }
  const hand = steer({ S, zone, current: () => scene, go, focus, title: '.spot.on>button', left: () => Math.round(innerWidth * .36) })
  addEventListener('pointermove', e => { const u = e.clientX / innerWidth, v = e.clientY / innerHeight; document.body.classList.toggle('near', u > .3 && u < .7 && v > .6 && v < .92); if (!held) { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1 } })
  canvas.addEventListener('click', e => { if (S.focus !== 'core') return; const id = zone(e.clientX, e.clientY); if (id !== 'core') focus(id) })

  // ---- game mode, in this same room: the page with your games lies over the scene, and the wall behind it is made of the cube
  let playing = false, folding = 0, resting = false, frameEl = null, want = null, showing = null; const small = document.createElement('canvas'), art = { dive: 0, wide: 0 }; small.width = WALL.cols; small.height = WALL.rows
  function games(on) {
    if (on === playing || !W3) return playing; if (on) { focus('core'); stage = null; leave(); playing = true; scene = 'games'; hand.I.gone() } else { leave(); playing = false; scene = 'core'; art.dive = art.wide = 0; hand.I.gone() }
    document.body.classList.toggle('gaming', on); document.body.classList.remove('dim'); clearTimeout(folding); folding = 0; if (on) host({ t: 'games', on }); else folding = setTimeout(() => { folding = 0; host({ t: 'games', on }) }, 2300) /* the cube closes first, then your other windows come back */; if (!frameEl) ready(); frameEl.classList.toggle('on', on); const w = frameEl.contentWindow; if (on) setTimeout(() => { frameEl.focus(); w.focus() }, 60); w.__enter?.(on); wake(); return on
  }
  function ready() { if (!frameEl && W3) document.body.append(frameEl = el('iframe', { id: 'games', title: 'Games', src: '../games/index.html', allow: 'gamepad' })) } setTimeout(ready, 9000)
  // the wall turns to one picture at a time; if you have moved on meanwhile, it goes straight to where you are now
  async function picture() {
    if (showing || !want) return; const p = want; want = null; showing = p; try { let src; if (p.url) { const i = new Image(); i.crossOrigin = 'anonymous'; i.src = p.url; await i.decode(); src = await createImageBitmap(i, { resizeWidth: Math.min(2560, i.naturalWidth), resizeQuality: 'high' }) } else src = plate(p)
      W3.art(src, WALL.cols / WALL.rows); const x = small.getContext('2d', { willReadFrequently: true }), r = WALL.cols / WALL.rows, q = src.width / src.height, w = q > r ? src.height * r : src.width, h = q > r ? src.height : src.width / r; x.drawImage(src, (src.width - w) / 2, (src.height - h) / 2, w, h, 0, 0, WALL.cols, WALL.rows); const px = x.getImageData(0, 0, WALL.cols, WALL.rows).data, G = d.game; src.close?.()
      G.la = G.lb; G.fa = G.fb; G.lb = new Float32Array(WALL.cols * WALL.rows); G.fb = new Float32Array(WALL.cols * 3); for (let n = 0; n < G.lb.length; n++) { const c = n % WALL.cols, low = n / WALL.cols >= 6 ? 1 / (WALL.rows - 6) : 0; for (let j = 0; j < 3; j++) { G.lb[n] += px[n * 4 + j] / 765; G.fb[c * 3 + j] += px[n * 4 + j] / 255 * low } } G.dir = p.dir || 1; G.flip = 0; wake()
    } catch (e) { console.warn('picture', e); showing = null; if (p.url) { want ??= { name: p.name, color: '#1b2742', dir: p.dir } ; picture() } }
  }
  // something without a picture gets its name in its own colour
  function plate(p) { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1680; c.height = 540; const g = x.createRadialGradient(1180, 200, 40, 1100, 260, 1250); g.addColorStop(0, p.color); g.addColorStop(1, '#070a13'); x.fillStyle = g; x.fillRect(0, 0, 1680, 540); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; let s = 170; do x.font = `600 ${s}px Bahnschrift, "Segoe UI"`; while (x.measureText(p.name).width > 780 && (s -= 8) > 40); x.fillText(p.name, 1060, 270); return c }
  window.__stage = { show(p) { if (want?.key === p.key || !want && (showing ?? art.last)?.key === p.key) return; want = p; picture() }, dive: v => { art.to = v; wake() }, rest: v => { resting = v; spare(); wake() } /* nothing to draw behind a film */, wide: v => { art.wideTo = v ? 1 : 0; wake() }, leave: () => games(false), look: (x, y) => { mx = x; my = y; beat.touch() }, voice: () => $('#mic').click(), get playing() { return playing } }

  // ---- the film
  const lastD = new Float32Array(N * 12), out = new Float32Array(12), cam = { eye: [0, 5, 25], v: [0, 0, 0], to: [0, 0, 0], fov: .74, sx: 0, roll: 0, mx: 0, my: 0 }, grade = { top: [0, 0, 0], low: [0, 0, 0], fog: .015 }, tags = []
  const d = { col: [...COL.idle], cpu: 0, gpu: 0, cores: [], cpuH: [], gpuH: [], spin: 0, flow: 0, voice: 0, fall: 0, turn: 0, shape: 'Cube', shelf: [], towers: [], busy: 0, wait: 0, jobs: new Set(), now: { h: 0, m: 0, s: 0 }, run: false, beat: 0, mx: 0, my: 0, rc: [], rg: [], rv: [], rm: [], tun: [], tau: 0, blade: 0, road: 0, lift: 0, room: 1, throb: 0, err: 0, tight: 0, next: -1, sats: [], mind: { pages: [], links: [], raw: 0 }, game: { flip: 1, dir: 1, la: new Float32Array(WALL.cols * WALL.rows), lb: new Float32Array(WALL.cols * WALL.rows), fa: new Float32Array(WALL.cols * 3).fill(.15), fb: new Float32Array(WALL.cols * 3).fill(.15), floor: new Float32Array(WALL.cols * 3) }, orbit: new Float32Array(W3 ? W3.data.length : 0), orbits: 0 }
  // live readings are goals; what is drawn eases toward them
  const LIVE = ['hG', 'hV', 'hC', 'heat', 'fan', 'power', 'mem', 'vram', 'disk']; for (const n of LIVE) d[n] = 0
  for (let k = 0; k < 90; k++) d.tun[(90 - k) % 90] = { n: -k, v: Array(12).fill(0) }
  let pc = null, ticks = 0, tickAt = 0, every = 2; const aimed = { cpu: 0, gpu: 0, cores: [], busy: 0, rush: 0, cpuH: [], gpuH: [], tall: [] }; let shaped = false; d.rush = 0
  function soften(k) { for (const n of ['cpu', 'gpu', 'busy', 'rush', 'err', ...LIVE]) d[n] = mix(d[n], aimed[n] ?? 0, k * .6); for (const n of ['cores', 'cpuH', 'gpuH']) aimed[n].forEach((v, i) => { d[n][i] = mix(d[n][i] ?? 0, v, k * .5) }); d.towers.forEach((p, i) => { p.h = mix(p.h, aimed.tall[i] ?? p.h, k * .5) }) }
  const SPOT = [[0, 0], [-7.5, 3], [7.5, 2], [-4, -8], [5, -8], [-13, -5], [13, -6], [-9, -15], [0, -17], [10, -15], [-15, 5], [15, 4]], stat = { frames: 0, ms: 0, since: 0, fps: 0, cpu: 0, n: N, boot: 0 }
  let wasDt = .016, count = N; const SUN = [.42, .8, .43], SUNC = [.34, .4, .56], SKY = [.1, .125, .2]
  let held = false, covered = false, last = 0, at0 = 0, state = 'idle', load = 0
  // a canvas goes blank when its size changes, so that happens right before the next picture is drawn, never between two
  const size = () => { if (canvas.width !== innerWidth || canvas.height !== innerHeight) { canvas.width = innerWidth; canvas.height = innerHeight } }; addEventListener('resize', () => wake()); size()
  const LAMP = { games: () => [[-9, 3, -2, 10], [9, 3, -2, 10]], team: () => [], core: () => [[0, -2.6, 0, 9], [5, 6, 9, 9]], projects: () => d.towers.slice(0, 5).map(p => [p.x + 2, 2, p.z + 2.4, 5]), pc: () => [[0, 0, 5, 3 + d.hG * 5], [0, 0, -16, 10 + d.hG * 14]], chat: () => [[0, 0, 0, 14], [0, 2, 13, 6]], files: () => [[0, 3, 8, 9], [0, 3, -6, 14], [0, 3, -22, 20]], term: () => [[0, 4, 6, 12]], use: () => [[0, 2, 6, 12], [(count.now * 2 - 47) * .3, -2, 10, 7 + count.flow * 5]], runs: () => [[0, 5, 0, 9]], apps: () => [[d.mx * 14, -d.my * 9, 1, 12]], skills: () => [[0, -4, 0, 26], [0, 3, 0, 9]], brain: () => [[0, 1, 5, 11], ...d.mind.pages.filter(p => p.l > .3).slice(0, 4).map(p => [p.x, p.y, p.z + 2, 4 + p.l * 4])] }
  const TINT = { games: [.3, .4, .6], pc: d.rg, files: [1, .68, .36], term: [.3, 1, .6], use: [.35, .62, 1], runs: [.72, .6, 1], apps: d.rm, skills: [1, .5, .22], projects: [1, .7, .4], brain: [.62, .56, 1] }
  // out of sight for a while: the drawing surfaces go back to whatever you are playing or watching
  const spare = () => { clearTimeout(spare.t); if (covered || resting) spare.t = setTimeout(() => W3?.free(), 15000) }
  let warm = 0, wide = 0, lit = 0
  // the PC, moment to moment
  function live(dt, t) {
    ramp(d.hG, d.rg); ramp(d.hV, d.rv); ramp(d.hC, d.rc); d.tight = Math.max(0, d.disk - .85) / .15; ramp(tight(d.mem), d.rm); wide = mix(wide, stage ? 1 : 0, 1 - Math.exp(-dt * 2)); const over = Math.max(0, (d.heat - .8) / .2); d.throb = over * (.5 + .5 * Math.sin(t * 3)); d.room = 1 - Math.max(d.cpu, d.gpu)
    d.blade += dt * d.fan * 11; d.road += dt * (.35 + d.cpu * 2.2); d.lift += dt * (.55 + d.room * .7); if (ticks - d.tau > 6) d.tau = ticks - 1; else d.tau = Math.min(ticks, d.tau + dt / every * Math.max(.3, 1 + (ticks - d.tau - 1) * .5))
    // each job in progress circles the cube. When it ends it falls in, and the cube takes the beat.
    for (const s of d.sats) { if (s.gone) { s.g -= dt / .8; if (s.g <= 0) { s.dead = true; d.pulse = Math.min(.9, (d.pulse ?? 0) + .5) } } else s.g = mix(s.g, 1, 1 - Math.exp(-dt * 1.8)); s.a += dt * s.v * (s.gone ? 3 : 1); s.blink = s.ask ? .5 + .5 * Math.sin(t * 3) : 0; s.at(s.a, s.p) }
    if (d.sats.some(s => s.dead)) { d.sats.filter(s => s.dead).forEach(s => s.l.remove()); d.sats = d.sats.filter(s => !s.dead) }
  }
  const orbiter = (key, i) => { const s = { key, a: i * 2.1 + 1, g: 0, v: .34 - (i % 3) * .05, p: [0, 0, 0], c: [1, 1, 1], blink: 0, l: el('div', { class: 'job' }) }, tilt = .16 + (i % 3) * .2, dir = i % 2 ? -1 : 1, R = 5.1 + (i % 3) * .55; s.at = (a, o) => { const r = R * Math.max(0, s.g), e = Math.sin(a) * r; o[0] = Math.cos(a) * r; o[1] = 1.9 + e * Math.sin(tilt) * dir; o[2] = e * Math.cos(tilt) }; labels.append(s.l); return s }
  function jobs() {
    const V = S.teamView, l = [...waiting().map(c => ({ key: c.id, text: 'Needs you: ' + c.title, c: COL.waiting, ask: true })), ...(V?.jobs() ?? []).map(j => ({ key: j.key, text: j.text, c: V.tint(j.model) }))].slice(0, 6), on = new Set(l.map(j => j.key))
    for (const s of d.sats) s.gone = !on.has(s.key)
    for (const j of l) { let s = d.sats.find(s => s.key === j.key); if (!s) { if (d.sats.length >= 6) continue; d.sats.push(s = orbiter(j.key, [0, 1, 2, 3, 4, 5].find(i => !d.sats.some(s => s.i === i)) ?? 0)); s.i = d.sats.length - 1 } s.c = j.c; s.ask = j.ask; const n = j.text.length > 34 ? j.text.slice(0, 33) + '…' : j.text; if (s.l.textContent !== n) s.l.textContent = n }
  }
  // a few words fixed to the thing they describe, so every shape can be read
  const pct = v => Math.round(v * 100) + '%', deg = v => v == null ? '' : Math.round(v) + '°'
  const NOTES = {
    core: () => [[[-15.5, -3.6 + d.cpu * 7, -2], `Processor ${pct(aimed.cpu)}`, pc.cpuTemp == null ? '' : `${deg(pc.cpuTemp)} ${feel(pc.hC)}`, 'c', d.hC], [[15.5, -3.6 + d.gpu * 7, -2], `Graphics card ${pct(aimed.gpu)}`, pc.hot == null ? '' : `${deg(pc.hot)} ${feel(pc.hG)}`, 'c', d.hG]],
    pc: () => [[[0, 0, 1.7], deg(pc.hot) || pct(aimed.gpu), pc.hot == null ? '' : feel(pc.hG), 'big', d.hG], [[-.25, 2.55, .4], 'Graphics card ' + pct(aimed.gpu), '', 'l'], [[-.25, 3.33, .4], 'Video memory ' + pct(pc.vram), '', 'l'], [[-.25, 4.11, .4], 'Memory ' + pct(pc.mem), '', 'l', tight(pc.mem)], [[0, -5.15, 0], pc.rpm ? `Fan ${pc.rpm} rpm` : 'Fan resting', pc.watts ? pc.watts + ' watts' : '', 'c'], [[-6.6, -5.4, 2], 'Processor ' + pct(aimed.cpu), pc.cpuTemp == null ? '' : `${deg(pc.cpuTemp)} ${feel(pc.hC)}`, 'c', d.hC]],
    apps: () => [[[0, (d.mem * 36 + 7 - 24.5) * .52 + .9, -10.6], `Memory ${pct(pc.mem)} used`, pc.mem > .88 ? 'Close something to free it' : '', 'c', tight(pc.mem)]],
    files: () => pc.drive ? [[[0, 6.2, -12], `Drive ${pc.drive} ${pct(pc.disk)} full`, '', 'c', tight(pc.disk)]] : [],
    skills: () => [[[0, 8.6, 0], d.room > .5 ? 'Plenty of room to work' : d.room > .2 ? 'Your PC is busy' : 'Your PC is at its limit', `${pct(d.room)} free`, 'c', 1 - d.room]],
    use: () => { const L = S.plan?.list ?? [], one = (k, i) => { const l = L.find(x => x.key === k); return l ? [[[i ? -14.9 : -8.7, i ? -1.4 : -2.4, -4], `${l.name} ${Math.round(l.pct)}%`, l.full ? 'used up ' + by(l.full) : 'resets ' + (i ? new Date(l.resets).toLocaleDateString([], { weekday: 'long' }) : clock(l.resets)), 'c', l.full ? .75 : l.pct / 100 * .8]] : [] }; return S.tok ? [[[0, NUM[0] - 3.5, NUM[1]], 'tokens written today', S.tok.rate ? big(S.tok.rate) + ' a minute' : '', 'c'], ...one('five_hour', 0), ...one('seven_day', 1), [[0, -4.9, 8.6], 'Noon', '', 'c']] : [] },
    brain: () => d.mind.pages.length ? [...d.mind.pages].sort((a, b) => (b.k === 0) - (a.k === 0) || b.at - a.at).slice(0, 6).map(p => [[p.x, p.y + p.r + .75, p.z], p.title.length > 26 ? p.title.slice(0, 25).trimEnd() + '…' : p.title, p.l > 0 ? 'changed ' + (ago(p.at) === 'now' ? 'just now' : ago(p.at) + ' ago') : '', 'c', 0]) : [[[0, 2.2, 0], 'Nothing remembered yet', 'Chats add notes as you work', 'c', 0]],
    term: () => aimed.err ? [[[0, -6.4, 4], 'The last command had an error', '', 'c', 1]] : [],
  }
  const notes = Array.from({ length: 6 }, () => { const n = el('div', { class: 'fact' }, el('b', {}), el('span', {})); labels.append(n); return n }); let noted = 0, list = []
  const place = (n, q, by) => { n.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px) translate(${by})` }
  function caption(age) {
    const id = film(scene), show = pc && age > 1.1 && !stage; if (show && (last - noted > 250 || list.id !== id)) { noted = last; list = NOTES[id]?.() ?? []; list.id = id; notes.forEach((n, i) => { const x = list[i]; if (!x) return; const [, a, b, cls, h] = x; if (n.a !== a) n.firstChild.textContent = n.a = a; if (n.b !== b) n.lastChild.textContent = n.b = b; n.className = 'fact ' + cls; n.style.setProperty('--heat', h > .3 ? `rgb(${ramp(h).map(v => Math.round(120 + 135 * v)).join()})` : '') }) }
    notes.forEach((n, i) => { const x = show && list[i], v = x ? 1 : 0; if (!x && n.v !== v) { n.v = v; n.style.opacity = v } if (x) { const q = W3.project(x[0]), o = S.focus !== 'core' && q[0] > innerWidth * .33 ? 0 : 1; if (n.v !== o) { n.v = o; n.style.opacity = o } place(n, q, x[3] === 'l' ? '-100%,-50%' : '-50%,-50%') } })
    const home = id === 'core' && !stage && S.focus === 'core'; for (const s of d.sats) { const v = home && age > 1 && !(s.p[2] < 0 && Math.abs(s.p[0]) < 4.8) ? s.g * (.62 + .38 * Math.sin(s.a)) : 0; if (Math.abs((s.v0 ?? -1) - v) > .02) { s.v0 = v; s.l.style.opacity = v.toFixed(2) } if (v) { const q = W3.project(s.p); place(s.l, [q[0] + (s.p[0] < 0 ? -34 : 34), q[1]], s.p[0] < 0 ? '-100%,-50%' : '0,-50%') } }
  }
  // ---- the day's tokens above the shape: each digit rolls on its own as Claude writes
  const tally = el('div', { class: 'tally' }, el('div', { class: 'roll' }), el('small', {}, 'tokens written today')), roll = tally.firstChild, ty = { shown: -1, text: '', v: -1, live: false }; labels.append(tally)
  function tallyStep(dt, id) {
    const t = S.tok, q = t && W3.project([0, 4.3, 0]), show = (id === 'core' || S.focus === 'chat') && !stage && !playing && t && !(S.focus !== 'core' && S.focus !== 'chat' && q[0] > innerWidth * .36) ? 1 : 0
    if (ty.v !== show) { ty.v = show; tally.style.opacity = show } BL.show = show; if (!show) return
    const aim = t.today.out + (S.flow?.n ?? 0); ty.shown = ty.shown < 0 || aim < ty.shown ? aim : ty.shown + (aim - ty.shown) * (1 - Math.exp(-dt * 2.5))
    const s = Math.round(ty.shown).toLocaleString('en-US'); if (s !== BL.text) blocksSet(s)
    const live = Object.values(S.flow?.by ?? {}).some(f => f.on); if (live !== ty.live) { ty.live = live; tally.classList.toggle('live', live) }
    BL.live = live; place(tally, W3.project([0, (BL.by ?? BY) + .95, 0]), '-50%,-50%')
  }
  const feed = el('canvas', { class: 'feed', width: 260, height: 160 }), fx = feed.getContext('2d'), sparks = []; let owe = 0, flashAt = 0; labels.insertBefore(feed, tally)
  function feedStep(dt, q, gap, live) {
    const b = W3.project([0, 3.1, 0]), h = Math.max(40, Math.round((b[1] - q[1] + 6) / 8) * 8); if (feed.height !== h) feed.height = h
    place(feed, [q[0], q[1] - 18], '-50%,0'); owe += dt * (Math.min(40, Math.max(0, gap) / 25) + (live ? 16 : 0)); while (owe >= 1 && sparks.length < 90) { owe--; sparks.push({ x: (Math.random() - .5) * 150, t: 0, life: .9 + Math.random() * .6, r: 1.2 + Math.random() * 1.8 }) } if (owe > 1) owe = 1
    fx.clearRect(0, 0, 260, h); if (!sparks.length) return; const c = live ? [143, 243, 205] : d.col.map(v => Math.round(90 + 165 * v)); fx.globalCompositeOperation = 'lighter'
    for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.t += dt / s.life; if (s.t >= 1) { sparks.splice(i, 1); if (performance.now() - flashAt > 220) { flashAt = performance.now(); roll.animate([{ filter: 'brightness(1.7)' }, { filter: 'brightness(1)' }], 320) } continue }
      const e = 1 - Math.pow(1 - s.t, 2.2), y = h - e * (h - 10), x = 130 + s.x * (1 - e * e) + Math.sin(s.t * 6 + s.x) * 4 * (1 - e), a = Math.sin(Math.PI * Math.min(1, s.t * 1.15)) * .9
      const g = fx.createRadialGradient(x, y, 0, x, y, s.r * 4); g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(1, `rgba(${c},0)`); fx.fillStyle = g; fx.fillRect(x - s.r * 4, y - s.r * 4, s.r * 8, s.r * 8) }
  }
  function digits(s) {
    if (s.length !== ty.text.length) { roll.replaceChildren(...[...s].map(c => c === ',' ? el('span', { class: 'sep' }, ',') : el('span', { class: 'col' }, el('i', {}, [...'0123456789'].map(n => el('b', {}, n)))))); ty.text = '' }
    for (let k = 0; k < s.length; k++) if (s[k] !== ',' && s[k] !== ty.text[k]) roll.children[k].firstChild.style.transform = 'translateY(' + (-s[k] * 10) + '%)'
    ty.text = s
  }
  // ---- while a chat is open: what it is doing, a short checklist inside the shape. Done, working, failed or waiting, so the chat need not be read.
  const steps = el('div', { class: 'steps' }, el('h4', {}, el('b', {}), el('span', {})), el('ul', {})), lines = new Map(); let stepsAt = 0, stepsOf = null, stepsSig = ''; const CK = checks(); let ckShow = 0
  const trim = (s, n = 36) => { s = String(s ?? '').replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s }
  function stepLines(c) {
    // a plan counts only if this turn made it; otherwise: what is running now and what just finished, live
    const it = S.items.get(c.id) ?? [], t = c.todoTurn != null && c.todoTurn === c.turns ? c.todo ?? [] : [], out = [], you = it.findLastIndex(i => i.k === 'user')
    if (t.length) { const i = t.findIndex(x => x.s !== 'done'), at = i < 0 ? t.length : i, from = Math.max(0, Math.min(at - 2, t.length - 5)); t.slice(from, from + 5).forEach((x, k) => out.push({ key: 'p' + (from + k) + x.t, text: x.t, s: x.s === 'done' ? 'ok' : x.s === 'on' && c.busy ? 'run' : 'todo' })) }
    else { const tools = it.filter(i => i.k === 'tool'), now = it.slice(you + 1).filter(i => i.k === 'tool'), pick = (now.length ? now : tools).slice(-5)
      for (const i of pick) out.push({ key: 't' + i.id, text: i.plain ? i.plain : i.name === 'Agent' ? 'Helper: ' + (i.sum ?? '') : i.sum && i.sum !== 'a command' ? (DO[i.name] ? DO[i.name] + ' ' : '') + i.sum : VERBS[i.name] ?? i.name, s: i.state === 'bad' || i.state === 'stopped' ? 'bad' : i.state === 'run' && c.busy ? 'run' : 'ok' })
      if (c.busy && !pick.some(i => i.state === 'run')) out.push({ key: 'think' + you, text: 'Thinking', s: 'run' }) }
    const last = it.at(-1); if (last?.k === 'err') out.push({ key: 'e' + it.length, text: last.text, s: 'bad' })
    if (c.needs) out.push({ key: 'ask', text: 'Waiting for your answer', s: 'ask' })
    else if (!c.busy && out.length && last?.k !== 'err' && (!t.length || t.every(x => x.s === 'done'))) out.push({ key: 'end' + you, text: 'Finished', s: 'end' })
    return out.slice(-5)
  }
  const DO = { Read: 'Read', Edit: 'Edit', Write: 'Write', Grep: 'Search', Glob: 'Find', WebFetch: 'Read', WebSearch: 'Search' }
  const VERBS = { Bash: 'Ran a command', PowerShell: 'Ran a command', Read: 'Read a file', Edit: 'Edited a file', Write: 'Wrote a file', Grep: 'Searched', Glob: 'Looked for files', WebSearch: 'Searched the web', WebFetch: 'Read a page', Step: 'Working' }
  function stepsStep(now) {
    const c = S.focus === 'chat' && S.chats.get(S.chat); ckShow = c && !playing && !stage && scene === 'chat' ? 1 : 0; if (!ckShow || now - stepsAt < 250) return; stepsAt = now
    const cl = stepLines(c).slice(-5), cs = c.id + JSON.stringify(cl); if (cs !== stepsSig) { stepsSig = cs; CK.set(cl.map(x => ({ ...x, text: trim(x.text, 22) }))) } return
    if (stepsOf !== c.id) { stepsOf = c.id; stepsSig = ''; lines.clear(); steps.lastChild.replaceChildren() }
    const l = stepLines(c), t = c.todo ?? [], head = [trim(c.title, 26), t.length ? t.filter(x => x.s === 'done').length + ' of ' + t.length : c.busy ? 'working' : ''], sig = JSON.stringify([l, head]); if (sig === stepsSig) return; stepsSig = sig
    steps.firstChild.firstChild.textContent = head[0]; steps.firstChild.lastChild.textContent = head[1]; steps.classList.toggle('none', !l.length)
    const ul = steps.lastChild, keep = new Set(l.map(x => x.key)); for (const [k, n] of lines) if (!keep.has(k)) { lines.delete(k); n.classList.add('leave'); setTimeout(() => n.remove(), 500) }
    let prev = null; for (const x of l) { let n = lines.get(x.key); if (!n) { n = el('li', { class: 'enter' }, el('i', {}), el('span', {})); lines.set(x.key, n); requestAnimationFrame(() => requestAnimationFrame(() => n.classList.remove('enter'))) }
      n.dataset.s = x.s; const tx = trim(x.text); if (n.lastChild.textContent !== tx) n.lastChild.textContent = tx; const at = prev ? prev.nextSibling : ul.firstChild; if (n !== at) ul.insertBefore(n, at); prev = n }
  }
  // ---- the day's count in cubes above the shape. A cube that lights is first pulled up out of the shape; one that goes out sinks back.
  const SLOTS = 11 * 35, BS = .19, BY = 5.55, BL = { text: '', show: 0, live: false, want: new Uint8Array(SLOTS), lit: new Float32Array(SLOTS), due: new Float64Array(SLOTS), x: new Float32Array(SLOTS), wx: new Float32Array(SLOTS), y: new Float32Array(SLOTS), fly: [] }
  function blocksSet(s) {
    let w = -1; for (const ch of s) w += ch === ',' ? 2 : 6; let x = w / 2; const now = performance.now()
    for (let k = 0; k < 11; k++) { const ch = s[s.length - 1 - k], g = ch && G[ch], cw = ch === ',' ? 2 : 6; if (ch) x -= cw
      for (let j = 0; j < 35; j++) { const i = k * 35 + j, on = g ? g[j] === '1' : ch === ',' && j === 30, was = BL.want[i]; BL.want[i] = on ? 1 : 0; BL.wx[i] = (x + 1 + j % 5) * BS - (ch === ',' ? BS : 0); BL.y[i] = (3 - (j / 5 | 0)) * BS; if (!BL.text) BL.x[i] = BL.wx[i]
        if (on && !was && BL.lit[i] < .5) { if (BL.text && BL.fly.length < 80) { const a = Math.random() * Math.PI * 2, v = .35 + Math.random() * .6, h = Math.sqrt(1 - v * v) * 3, dur = 520 + Math.random() * 380; BL.fly.push({ i, r: scene === 'chat' ? 2.05 : 1, x: Math.cos(a) * h, y: v * 3, z: Math.sin(a) * h, t0: now, dur }); BL.due[i] = now + dur } else BL.due[i] = now } } }
    BL.text = s
  }
  // RGB mode: every colour in the scene, the lights and the sky turn slowly round the colour wheel together (the checklist keeps its meaning colours)
  const HUE = { a: 0, k: 0, m: [1, 0, 0, 0, 1, 0, 0, 0, 1] }
  function hueStep(dt) { HUE.k = mix(HUE.k, S.prefs?.rgb ? 1 : 0, 1 - Math.exp(-dt * 1.5)); if (HUE.k < .002) return false; HUE.a = (HUE.a + dt * .32) % (Math.PI * 2); const a = HUE.a * HUE.k, c = Math.cos(a), s = Math.sin(a); HUE.m = [.213 + c * .787 - s * .213, .715 - c * .715 - s * .715, .072 - c * .072 + s * .928, .213 - c * .213 + s * .143, .715 + c * .285 + s * .14, .072 - c * .072 - s * .283, .213 - c * .213 - s * .787, .715 - c * .715 + s * .715, .072 + c * .928 + s * .072]; return true }
  function hueAll(A, from, to, at, step) { const m = HUE.m; for (let i = from; i < to; i++) { const o = i * step + at, r = A[o], g = A[o + 1], b = A[o + 2]; A[o] = Math.max(0, m[0] * r + m[1] * g + m[2] * b); A[o + 1] = Math.max(0, m[3] * r + m[4] * g + m[5] * b); A[o + 2] = Math.max(0, m[6] * r + m[7] * g + m[8] * b) } }
  function topOf(D, scn) { let top = 3.6; for (let i = 0; i < scn; i++) { const o = i * 12, h = D[o + 5]; if (h > .02 && Math.abs(D[o]) < 7 && Math.abs(D[o + 2]) < 7) { const y = D[o + 1] + h / 2; if (y > top) top = y } } return Math.min(9.5, top + .95) }
  function blocksAdd(D, n, t, dt, scn) {
    const now = performance.now(), k = 1 - Math.exp(-dt * 9), kx = 1 - Math.exp(-dt * 6), len = BL.text.length * 35, aimY = topOf(D, scn), by = BL.by = mix(BL.by ?? aimY, aimY, 1 - Math.exp(-dt * (aimY > (BL.by ?? 0) ? 6 : 1))); let any = false
    for (let i = 0; i < SLOTS; i++) { const aim = BL.show && i < len && BL.want[i] && now >= BL.due[i] ? 1 : 0; BL.lit[i] += (aim - BL.lit[i]) * k; BL.x[i] += (BL.wx[i] - BL.x[i]) * kx }
    const put = (x, y, z, s, roll, r, g, b, l) => { if (n >= W3.MAX - 10) return; const o = n++ * 12; D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = 0; D[o + 4] = D[o + 5] = D[o + 6] = s; D[o + 7] = roll; D[o + 8] = r; D[o + 9] = g; D[o + 10] = b; D[o + 11] = l }
    for (let i = 0; i < SLOTS; i++) { const l = BL.lit[i]; if (l < .02) continue; any = true; const s = .04 + l * .13; put(BL.x[i], by + BL.y[i] + Math.sin(t * .9 + BL.x[i] * .6) * .035, 0, s, (1 - l) * 1.6, mix(.12, BL.live ? .62 : .84, l), mix(.18, .95, l), mix(.32, BL.live ? .82 : 1, l), l * (.34 + (BL.live ? .22 : 0) + d.beat * .2)) }
    const c = d.col; for (let j = BL.fly.length - 1; j >= 0; j--) { const f = BL.fly[j], p = (now - f.t0) / f.dur; if (p >= 1 || !BL.show) { BL.fly.splice(j, 1); continue } const e = p * p * (3 - 2 * p), tx = BL.wx[f.i], ty = by + BL.y[f.i], fr = f.r ?? 1
      put(mix(f.x * fr, tx, e), mix(f.y * fr, ty, e) + Math.sin(Math.PI * e) * .9, mix(f.z * fr, 0, e), .13, e * 6, mix(c[0], .84, e), mix(c[1], .95, e), mix(c[2], 1, e), .5 + .2 * Math.sin(Math.PI * e)) }
    return n
  }
  function frame(now) {
    if (covered && !folding || resting || document.hidden || !W3) { last = 0; return 0 }
    window.__ran = now; window.__ranFirst ??= now /* the screen's watchdog: a frame ran */
    if (stat.boot !== undefined && ++stat.boot === 3) { const v = new Float32Array(N * 12); for (let i = 0; i < N; i++) { scenes.core.put(out, i, 0, d); v.set([out[0] * 1.5, out[1] - 9 - (i * 7 % 13), out[2] * 1.3, 0, 0, 0, out[6], out[7], out[8], 0, out[10], 0], i * 12) } from = { v, s: new Float32Array(N * 3), eye: [0, 9, 34], to: [0, 0, 0], fov: .74, grade: { top: [0, 0, 0], low: [0, 0, 0], fog: .017 }, roll: 0 }; cut = now }
    const fps = beat.fps(now, now - cut < 2600 || playing && (d.game.flip < 1 || Math.abs((art.to ?? 0) - art.dive) + Math.abs((art.wideTo ?? 0) - art.wide) > .01), load); if (!last) last = now - 16; const dt = Math.min(.1, (now - last) / 1000), t0 = performance.now(), t = now / 1000; at0 = last = now
    if (scene === 'games') { const G = d.game, kk = 1 - Math.exp(-dt * 3.4); art.dive = mix(art.dive, art.to ?? 0, kk); art.wide = mix(art.wide, art.wideTo ?? 0, kk); if (G.flip < 1) { G.flip = Math.min(1, G.flip + dt / .85); if (G.flip >= 1) { art.last = showing; showing = null; picture() } } for (let i = 0; i < G.floor.length; i++) { const u = Math.floor(i / 3) / (WALL.cols - 1), p = Math.min(1, Math.max(0, G.flip * 1.7 - (G.dir > 0 ? 1 - u : u))); G.floor[i] = mix(G.fa[i], G.fb[i], p) } for (let i = 0; i < 3; i++) TINT.games[i] = (G.floor[60 + i] + G.floor[108 + i]) * .5
      const s = scenes.games, L3 = (a, b, c) => { const w = mix(a, b, art.wide); return mix(w, c, art.dive) }; s.eye = [0, L3(4.2, 6, 6.3), L3(24, 24, 8.5)]; s.to = [0, L3(1.2, -4.2, 6.3), -8]; s.sway = mix(2.1, .7, art.dive) }
    if (!held && !stage && !playing) hand.tick(now, now - cut); live(dt, t); if (film(scene) === 'use') { readCount(S, S.tok ? S.tok.today.out + (S.flow?.n ?? 0) : 0); stepCount(dt) } if (stage) { d.orbits = Math.min(N, stage.step(now, d.orbit, N)); scenes.team.eye = stage.eye }
    const sc = scenes[film(scene)], D = W3.data, D0 = new Date(), ks = 1 - Math.exp(-dt * 2.6); d.now = { h: D0.getHours(), m: D0.getMinutes() + D0.getSeconds() / 60, s: D0.getSeconds() + D0.getMilliseconds() / 1000 }; d.beat = mix(d.beat, 0, 1 - Math.exp(-dt * 1.6)); d.pulse = (d.pulse ?? 0) * Math.exp(-dt * 5); d.beat += d.pulse * dt * 5; soften(ks); d.spin += dt * (.06 + d.gpu * .5); d.flow += dt * (.5 + d.gpu * 2.6); d.voice += dt * (.6 + Math.min(3, d.busy) * .35); d.fall += dt * (.22 + d.rush * .9); d.turn += dt * (.13 + Math.min(2, d.busy) * .07); d.mx = mix(d.mx, mx, ks * .8); d.my = mix(d.my, my, ks * .8); const c = COL[state] ?? COL.idle; for (let i = 0; i < 3; i++) d.col[i] = mix(d.col[i], c[i], ks)
    const age = (now - cut) / 1000, L = 1.7, moving = from && age < L + .55, tail = .32 * (1 - Math.exp(-age / .32))
    lastD.set(D.subarray(0, N * 12)); wasDt = dt; if (!moving && sc.all) { count = sc.all(D, t, d); D.fill(0, count * 12, N * 12) } else { count = N; for (let i = 0; i < N; i++) { sc.put(out, i, t, d); const o = i * 12, p = o
      if (moving) { // an ordered sweep: neighbours leave one after another, keeping the speed they had
        const k = ease(Math.min(1, Math.max(0, (age - i / N * .5) / L))), f = from.v, v = from.s, q = i * 3; for (let j = 0; j < 3; j++) out[j] = mix(f[p + j] + v[q + j] * tail, out[j], k); out[1] += Math.sin(k * Math.PI) * .7; for (let j = 3; j < 12; j++) out[j] = mix(f[p + j], j > 9 ? near(f[p + j], out[j]) : out[j], k) }
      D[o] = out[0]; D[o + 1] = out[1]; D[o + 2] = out[2]; D[o + 3] = out[10]; D[o + 4] = out[3]; D[o + 5] = out[4]; D[o + 6] = out[5]; D[o + 7] = out[11]; D[o + 8] = out[6]; D[o + 9] = out[7]; D[o + 10] = out[8]; D[o + 11] = out[9] } }
    // the camera flies there, then keeps drifting and leans with the cursor
    const k = from ? ease(Math.min(1, age / 2.1)) : 1, was = [...cam.eye], F = from ?? { eye: sc.eye, to: sc.to, fov: sc.fov, sx: 0, roll: 0, grade: sc }, inn = S.focus !== 'core', a = Math.sin(t * .11) * .5 * (S.prefs?.calm ? .3 : 1), w = sc.sway * (S.prefs?.calm ? .3 : 1), E = [sc.eye[0] + (d.mx * .55 + a) * w, sc.eye[1] - d.my * w * .32 + Math.sin(t * .17) * w * .06, sc.eye[2] - Math.abs(d.mx) * w * .15]
    for (let i = 0; i < 3; i++) { cam.eye[i] = mix(F.eye[i] + (F.ev?.[i] ?? 0) * tail, E[i], k); cam.v[i] = (cam.eye[i] - was[i]) / Math.max(dt, .001); cam.to[i] = mix(F.to[i], sc.to[i], k); grade.top[i] = mix(F.grade.top[i], sc.top[i], k); grade.low[i] = mix(F.grade.low[i], sc.low[i], k) } grade.top = [...grade.top]; grade.low = [...grade.low]; grade.fog = mix(F.grade.fog, sc.fog, k); { const w = scene === 'team' ? 0 : ({ pc: .25, skills: .3, files: .4 }[film(scene)] ?? .75) * d.heat * d.heat * (.75 + d.throb * .25); warm = mix(warm, w, ks); grade.top[0] += .075 * warm; grade.top[1] += .012 * warm; grade.top[2] *= 1 - warm * .5; grade.low[0] += .032 * warm; grade.low[1] += .004 * warm } cam.fov = mix(F.fov, sc.fov, k); cam.sx = mix(cam.sx, inn && !stage ? -.62 : 0, ks * 1.6); cam.roll = mix(F.roll, (sc.roll ?? .02) * Math.sin(t * .13) - d.mx * .015, k)
    size(); W3.fly(cam.eye, cam.to, cam.fov, cam.sx, 0, cam.roll)
    const lp = new Float32Array(40), lc = new Float32Array(30), tint = stage || film(scene) === 'core' || scene === 'chat' ? d.col : TINT[film(scene)]; LAMP[film(scene)]().slice(0, 10).forEach((l, i) => { lp.set([l[0], l[1], l[2], l[3] * (moving ? k : 1) * (1 + d.beat * .4)], i * 4); lc.set(tint.map(v => v * v), i * 3) }); if (from?.lp && k < 1 && !stage) { for (let i = 0; i < 20; i++) lp[20 + i] = from.lp[i] * (i % 4 === 3 ? 1 - k : 1); lc.set(from.lc, 15) } /* the old lamps go down as the new ones come up */ if (stage) { for (let i = 0; i < 40; i++) lp[i] = stage.lp[i] * (i % 4 === 3 ? k : 1); lc.set(stage.lc) }
    lamps.p = lp; lamps.c = lc; if (lit > .995 && playing) lit = 1; const scn = count, rgb = hueStep(dt); if (rgb && S.prefs?.rgbSync !== false && now - (HUE.sent ?? 0) > 70) { HUE.sent = now; const m = HUE.m, bc = d.col, q = [0, 3, 6].map(r => Math.max(0, m[r] * bc[0] + m[r + 1] * bc[1] + m[r + 2] * bc[2])), top = Math.max(.001, ...q); engine({ t: 'rgb', c: q.map(v => v / top * 255) }) } /* the PC's lights follow */ if (rgb) { hueAll(D, 0, scn, 8, 12); hueAll(lc, 0, 10, 0, 3); for (const g of [grade.top, grade.low]) hueAll(g, 0, 1, 0, 3) } const m = HUE.m, bc = d.col, base = rgb ? [0, 3, 6].map(r => Math.max(0, m[r] * bc[0] + m[r + 1] * bc[1] + m[r + 2] * bc[2])) : bc; try { count = CK.add(D, count, W3.MAX - 10, count, ckShow, t, dt, base) } catch (e) { console.error(e) } const ckEnd = count; count = blocksAdd(D, count, t, dt, scn); if (rgb) hueAll(D, ckEnd, count, 8, 12); W3.draw(count, { still: fps <= 30 && !moving && !stage, sun: SUN, sunC: SUNC, sky: SKY, lp, lc, centre: [0, 0, scene === 'files' || film(scene) === 'pc' ? -6 : 0], reach: stage ? 20 : 26, fy: .5, soft: mix(.3, .12, wide), night: .8, glow: .16 + d.power * .05 * (1 - wide), t, top: grade.top, low: grade.low, fog: grade.fog, wall: { ...WALL, flip: d.game.flip, dir: d.game.dir, on: (lit = mix(lit, playing && age > .55 ? 1 : 0, 1 - Math.exp(-dt * (playing ? 3.2 : 7)))) } })
    window.__drew = now; if (stage) stage.after(W3); caption(age); tallyStep(dt, film(scene)); stepsStep(now)
    // names over the towers
    const show = scene === 'projects' && age > .9; tags.forEach((g, i) => { const p = d.towers[i]; if (!p || !show) { g.style.opacity = 0; g.style.visibility = 'hidden'; return } const q = W3.project([p.x, p.h + .6, p.z]); g.style.visibility = ''; g.style.opacity = 1; g.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px) translate(-50%,-100%)` })
    stat.frames++; stat.ms += performance.now() - t0; if (now - stat.since > 2000) { stat.fps = Math.round(stat.frames / (now - stat.since) * 1000); stat.cpu = +(stat.ms / stat.frames).toFixed(2); stat.frames = stat.ms = 0; stat.since = now } return fps
  }
  if (W3) wake = beat.run(frame); window.__sc = { stat, go, zone, now: () => scene, reshape, hold: on => { held = on }, set: o => { if ('covered' in o) covered = o.covered; wake() }, cursor: (x, y) => { mx = x; my = y } }
  // the brain scene: the map in the middle, the other pages round it on a spiral, each as big as its words and lit while it is fresh (three days)
  let mindKey = ''
  function mind() { const b = S.brain, P = (b?.pages ?? []).filter(p => p.kind === 'wiki').slice(0, 24), open = S.focus === 'brain' ? S.page?.path : null, key = JSON.stringify([P.map(p => [p.path, p.words, p.at, p.links]), b?.raw, open, Math.floor(Date.now() / 6e5)]); if (key === mindKey) return; mindKey = key
    const now = Date.now(), at = new Map(P.map((p, k) => [p.name.toLowerCase(), k])), links = [], had = new Set()
    P.forEach((p, k) => { for (const n of p.links) { const j = at.get(n), id = Math.min(k, j) + '-' + Math.max(k, j); if (j != null && j !== k && !had.has(id) && links.length < 40) { had.add(id); links.push([k, j]) } } })
    d.mind = { raw: Math.min(40, b?.raw ?? 0), links, pages: P.map((p, k) => { const n = Math.round(Math.min(150, 26 + p.words / 3)), a = k * 2.399963, R = k ? 4.8 + Math.sqrt(k) * 2.2 : 0; return { k, x: Math.cos(a) * R, y: k ? .6 + Math.sin(k * 1.7) * 2.6 : .6, z: Math.sin(a) * R * .7, n, r: .65 + Math.sqrt(n) * .125, l: Math.max(0, 1 - (now - p.at) / (3 * 864e5)), sel: open === p.path ? 1 : 0, c: p.name === 'index' ? [1, .78, .46] : [.5, .62, 1], title: p.title, at: p.at } }) } }
  let tagKey = ''
  return {
    games, arrange, stage(s) { document.body.classList.toggle('orbit', !!s); hand.I.gone(); /* a hand resting where a button was means nothing: wait until it moves */ if (s) { d.orbits = 0; stage = s; go('team') } else if (stage) { stage = null; go(S.focus) } }, small: () => '', covered: on => { covered = on; spare(); wake() }, reshape, level: v => { d.pulse = Math.max(d.pulse ?? 0, v / 100 * .7) }, pulse: () => { d.pulse = Math.min(.8, (d.pulse ?? 0) + .5) },
    sample(c, g) { load = g ?? 0; { const n = performance.now(), v = S.force?.cores ?? S.snap?.cpu.cores; if (tickAt && n - tickAt > 400 && n - tickAt < 9000) every = mix(every, (n - tickAt) / 1000, .3); tickAt = n; ticks++; d.tun[ticks % 90] = { n: ticks, v: v ? v.map(x => x / 100) : Array(12).fill((c || 0) / 100) } } aimed.cpuH.push((c || 0) / 100); aimed.gpuH.push((g || 0) / 100); if (aimed.cpuH.length > 60) { aimed.cpuH.shift(); aimed.gpuH.shift() } },
    update(s) { state = (S.force?.state ?? s.k); const n = S.snap; jobs(); if (n) { pc = Object.assign(read(n, S.where ?? ''), S.force?.pc).level(); for (const k of LIVE) aimed[k] = pc[k]; { const j = n.jobs.filter(j => j.at && j.at > Date.now() && j.at - Date.now() < 36e5)[0]; d.next = j ? new Date(j.at).getHours() % 12 : -1 } { let e = 0; for (let i = S.term.length - 1; i >= 0 && !S.term[i].cmd; i--) if (S.term[i].err) { e = 1; break } aimed.err = e } aimed.cpu = n.cpu.pct / 100; aimed.gpu = (n.gpu?.pct ?? 0) / 100; aimed.cores = n.cpu.cores.map(x => x / 100); d.jobs = new Set(n.jobs.filter(j => j.at && j.at - Date.now() < 12 * 36e5).map(j => new Date(j.at).getHours() % 12)) } aimed.busy = busyList().length; d.wait = waiting().length; if (S.force?.cpu != null) aimed.cpu = S.force.cpu; if (S.force?.gpu != null) aimed.gpu = S.force.gpu; d.shelf = (S.dir?.rows ?? []).map(f => f.dir ? 2 : 1); mind(); aimed.rush = S.trun ? 1 : 0; if (!aimed.primed && S.hist?.cpu?.length > 2) { aimed.primed = true; aimed.cpuH = S.hist.cpu.map(v => v / 100); aimed.gpuH = S.hist.gpu.map(v => v / 100) } if (!shaped && S.prefs) { shaped = true; if (shapes[S.prefs.shape]) d.shape = S.prefs.shape }
      const ps = projects().slice(0, 12).sort((a, b) => (b.today || 0) - (a.today || 0) || b.last - a.last); aimed.tall = ps.map(p => 2.6 + Math.min(10, (p.today || 0) / 25000)); d.towers = ps.map((p, i) => ({ x: Math.round(SPOT[i][0] / 1.15) * 1.15 + .575, z: Math.round((SPOT[i][1] + 8) / 1.15) * 1.15 + .575 - 8, h: d.towers[i]?.h ?? 2, c: p.busy ? COL.working : p.live ? COL.idle : [.5, .52, .6], e: p.busy ? .55 : p.live ? .32 : .06, name: p.name, busy: p.busy })); { const rows = S.share?.rows ?? []; ps.forEach((p, i) => { const r = ps.filter(x => x.cwd === p.cwd).length === 1 && rows.find(x => x.cwd.toLowerCase() === p.cwd.toLowerCase()), w = Math.min(1, (r?.cpu ?? 0) / 100); d.towers[i].use = r?.cpu ?? 0; if (w > .05) { d.towers[i].c = ramp(w); d.towers[i].e += w * .4 } }) }
      const k = d.towers.map(p => p.name + p.busy + Math.round(p.use)).join(); if (k !== tagKey) { tagKey = k; tags.splice(0).forEach(x => x.remove()); d.towers.forEach(p => { const g = el('div', { class: 'tower' + (p.busy ? ' busy' : '') }, p.name.length > 34 ? p.name.slice(0, 32).trimEnd() + '…' : p.name, p.use >= 3 ? el('small', {}, ` ${Math.round(p.use)}% of processor`) : ''); tags.push(g); labels.append(g) }) } tell() },
    full() { if (S.screen) return el('div', { class: 'sky' }, el('h1', {}, clock(Date.now())), el('p', {}, new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }))); const s = status(); return el('div', { class: 'sky ' + s.k }, S.screens > 1 ? '' : el('div', { class: 'd' }, new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) + '   ' + clock(Date.now())), el('h1', {}, s.title), el('p', {}, s.sub), el('div', { class: 'btns' }, s.go && act(s.k === 'waiting' ? 'Answer Claude' : 'Watch it work', s.go, s.k === 'waiting' ? 'main' : '')), el('div', { class: 'pick' }, ...Object.keys(shapes).map(n => el('button', { 'aria-pressed': n === d.shape, onclick: e => { reshape(n); for (const b of e.target.parentNode.children) b.setAttribute('aria-pressed', b === e.target) } }, n)), el('button', { class: 'mode', onclick: () => host({ t: 'look', name: 'workshop' }) }, 'Workshop mode'), el('button', { class: 'mode', onclick: () => host({ t: 'look', name: 'backdrop' }) }, 'Your backgrounds'))) },
  }
}
