// Workshop: a miniature table where each part of your work is a small building made of its own data,
// and every Claude session is a worker you can see: at its project when busy, hopping when it needs you, resting otherwise.
import { steer } from '../shared/intent.js'
import { world, YAW } from './world.js'
import { facts } from '../shared/facts.js'
import { all } from '../shared/use.js'
const K = { clay: '#d2603a', ochre: '#e3a92f', moss: '#6f9455', cobalt: '#3f69d0', plum: '#8d5c88', stone: '#ece7dc', sand: '#d8cfbf', ink: '#2c313c', white: '#fbf8f0', green: '#35c98a', amber: '#ffb32e', red: '#e2493c', skin: '#e58a63' }
const PAINT = [K.clay, K.cobalt, K.ochre, K.moss, K.plum, '#3e8f92', '#c9798b']
const hex = c => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join(''), fade = (h, k) => hex(mix3(rgb(h), rgb('#a8a297'), k))
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967295 }
const cy = Math.cos(YAW), sy = Math.sin(YAW), at = (u, v) => [u * cy + v * sy, 0, -u * sy + v * cy], mix = (a, b, k) => a + (b - a) * k, mix3 = (a, b, k) => a.map((x, i) => mix(x, b[i], k)), step = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x) }
export default ctx => {
  const { pace: beat, own, S, C, parts, nodes, el, act, status, focus, follow, openChat, projects, elsewhere, mine, nameFor, host, ago, clock, base, big, $ } = ctx, { TELL } = facts(ctx)
  let wake = () => {}
  const canvas = $('#scene'), labels = $('#labels'), nav = $('#nav'); let W3
  try { W3 = world(canvas) } catch (e) { console.error(e); S.sceneError = String(e) }
  // where each part stands on the table (across, toward you), how tall its label floats, and how close the camera comes
  const town = { pc: [13.4, -8.4, 6.2, 37], runs: [15.2, .9, 2.6, 33], use: [-7.6, -11.8, 4.4, 33], apps: [12.2, 8.6, 3, 33], chat: [-14, -3.6, 4.9, 36], files: [-14.2, 4.6, 3.9, 33], studio: [-9.2, 10, 4, 30], skills: [5.2, -11.6, 2.6, 32] }
  // the projects' little town in the middle is scenery of Conversations, which now holds the projects too; it is not a part of its own
  const HUB = [0, .2]
  // each monitor has its own table, holding only its own buildings
  if (S.screens > 1) { const mv = (id, u, v) => { town[id][0] = u; town[id][1] = v }; mv('files', 14, 4.4); mv('studio', 13.4, -6.4); mv('skills', 4.6, -11.8); mv('use', 0, -10); if (S.screens === 2) { mv('pc', -9.4, 0); mv('runs', .2, 0); mv('apps', 9, 0) } else if (own('pc') && own('apps')) { mv('pc', -4.8, 0); mv('apps', 4.8, 0) } else for (const id of ['pc', 'runs', 'apps']) mv(id, 0, 0) }
  const owned = Object.keys(town).filter(own)
  const spot = Object.fromEntries(Object.entries(town).map(([id, t]) => [id, at(t[0], t[1])])), hub = at(HUB[0], HUB[1])
  // the project with the most work today stands in the middle and largest; quiet ones are small, in the front row
  const SPOTS = [[0, -2.6, 1.42], [-6.2, -2, 1.15], [6.2, -2, 1.15], [-6, 5, .82], [-2, 5, .82], [2, 5, .82], [6, 5, .82]], PLOTS = SPOTS.map(([u, v, k]) => { const p = at(HUB[0] + u, HUB[1] + v); p[3] = k; return p })
  const ranked = () => projects().slice(0, 7).sort((a, b) => (b.today || 0) - (a.today || 0) || b.last - a.last)
  const plotOf = cwd => { const i = ranked().findIndex(p => p.cwd?.toLowerCase() === cwd?.toLowerCase()); return i < 0 ? null : i }
  const floorsOf = p => 1 + Math.min(9, Math.floor((p.today || 0) / 25000)) // one floor for every 25,000 tokens today

  // ---- buildings, from data
  const build = {
    village(b) { ranked().forEach((p, i) => { const [x, , z, g] = PLOTS[i], stale = Math.min(1, (Date.now() - p.last) / (4 * 864e5)), paint = fade(PAINT[Math.floor(hash(p.name) * 97) % PAINT.length], stale * .8), floors = floorsOf(p), on = p.cwd === S.where, k = p.cwd; let lit = p.live || 0
      const q = (key, dx, y, dz, w, h, d, c, e, st) => b(k + key, x + dx * g, y * g, z + dz * g, w * g, h * g, d * g, c, e, 0, st)
      q('b', 0, 0, 0, 3.1, .22, 3.1, on ? K.clay : K.white); q('g', 0, .22, 0, 2.75, .06, 2.75, K.sand)
      for (let f = 0; f < floors; f++) { const w = 1.75 - f * .09; q('f' + f, -.2, .28 + f * .62, -.2, w, .54, w, f % 2 ? K.stone : paint); for (const o of [-.42, 0, .42]) if (w > 1.1) { const l = lit-- > 0 ? 1.3 : 0; q('w' + f + o, -.2 + o, .42 + f * .62, -.2 + w / 2 + .012, .22, .28, .03, l ? K.ochre : K.ink, l, 1); q('v' + f + o, -.2 + w / 2 + .012, .42 + f * .62, -.2 + o, .03, .28, .22, l ? K.ochre : K.ink, l, 1) } }
      q('r', -.2, .28 + floors * .62, -.2, 1.0, .12, 1.0, K.ink) }) },
    pc(b) { const s = S.snap, [x, , z] = spot.pc; b('pcb', x, 0, z, 6.6, .24, 5.4, K.white); if (!s) return
      const per = Math.ceil(s.cpu.cores.length / 2), gap = 3.72 / per, cw = gap * .8; s.cpu.cores.forEach((c, i) => { const px = x - 2.35 + (i % per) * gap, pz = z - 1.5 + Math.floor(i / per) * .62; b('c' + i, px, .24, pz, cw, .18 + c / 100 * 3.2, .5, c > 90 ? K.clay : K.cobalt, c / 100 * .28); b('ct' + i, px, .24 + .18 + c / 100 * 3.2, pz, cw, .07, .5, K.white) })
      const g = s.gpu; if (g) { b('g1', x + .4, .24, z + 1.35, 4.4, 1.05, 1.5, K.ink); b('g2', x + .4, 1.29, z + 1.35, 4.4, .08, 1.5, K.clay, (g.pct ?? 0) / 100 * .7); b('g3', x + 1.55 + .5, .24, z - 1.05, 1.15, .3, 1.15, K.stone); b('ch', x + 2.05, .54, z - 1.05, .72, 2.7, .72, K.sand); b('ch2', x + 2.05, 3.24, z - 1.05, .86, .14, .86, K.clay) }
      const m = s.mem.used / s.mem.total; for (let i = 0; i < 8; i++) b('m' + i, x - 2.75, .24 + i * .3, z + 1.4, .7, .26, .7, i / 8 < m ? (m > .92 ? K.red : m > .87 ? K.amber : K.moss) : K.sand, i / 8 < m ? .12 : 0) },
    chat(b) { const [x, , z] = spot.chat; b('hb', x, 0, z, 6, .24, 4.6, K.white); b('h1', x - 1.2, .24, z - .9, 2.8, 1.7, 2.1, K.clay); for (let i = 0; i < 5; i++) b('hr' + i, x - 1.2, 1.94 + i * .24, z - .9, 3.1 - i * .62, .24, 2.3, K.ink); b('hd', x - 1.2, .24, z + .16, .55, 1, .04, K.ochre, .9); b('hw', x - .3, .85, z + .16, .5, .45, .04, K.ochre, .9)
      ;[...mine().slice(0, 9)].forEach((c, i) => b('lt' + c.id, x + 1.7, .24 + i * .2, z - 1 + hash(c.id) * .2, 1.25, .15, .9, c.needs ? K.amber : c.busy ? K.green : i % 2 ? K.stone : K.sand, c.needs ? 1 : c.busy ? .6 : 0, hash(c.id) * .3 - .15)); b('bn', x - .05, .24, z + 1.5, 5.6, .34, .5, K.sand); build.village(b) },
    files(b) { const [x, , z] = spot.files; b('fb', x, 0, z, 5, .24, 3.2, K.white); b('fl', x - 2.1, .24, z - .3, .16, 2.3, 1.3, K.clay); b('fr', x + 2.1, .24, z - .3, .16, 2.3, 1.3, K.clay); for (const s of [0, 1]) b('fs' + s, x, 1.28 + s * 1.2, z - .3, 4.3, .12, 1.3 - s * .35, K.clay); b('fz', x, .24, z - .93, 4.3, 2.3, .06, K.sand)
      ;(S.dir?.rows ?? []).slice(0, 28).forEach((f, i) => { const r = Math.floor(i / 14), ext = f.dir ? 'dir' : f.name.split('.').pop(); b('fk' + r + '-' + i, x - 1.84 + (i % 14) * .283, r ? 1.4 : .24, z - .3, .21, .62 + hash(f.name) * .32, .95, f.dir ? K.ochre : PAINT[Math.floor(hash(ext) * 7)]) }) },
    runs(b) { const [x, , z] = spot.runs, now = new Date(), due = new Set((S.snap?.jobs ?? []).filter(j => j.at && j.at - now < 12 * 36e5).map(j => new Date(j.at).getHours() % 12)); b('rb', x, 0, z, 5, .24, 5, K.white); b('rc', x, .24, z, .5, .3, .5, K.ink); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832 - 1.5708 - YAW, d = due.has(i); b('rh' + i, x + Math.cos(a) * 1.95, .24, z + Math.sin(a) * 1.95, .42, d ? 1.15 : i % 3 ? .16 : .42, .42, d ? K.cobalt : i % 3 ? K.sand : K.ink, d ? .9 : 0, -a) } },
    // stacks of coins, one for each of the last seven days; the tallest day is six high
    use(b) { const [x, , z] = spot.use, d = (S.tok?.hours ?? []).map(h => h.reduce((a, v) => a + v, 0)), m = Math.max(1, ...d); b('ub', x, 0, z, 5.4, .24, 2.6, K.white); d.forEach((v, i) => { const n = Math.max(v ? 1 : 0, Math.round(v / m * 12)); for (let k = 0; k < n; k++) b('uc' + i + '-' + k, x - 2.1 + i * .7, .24 + k * .24, z, .54, .2, .54, i === 6 ? K.ochre : k % 2 ? K.sand : K.stone, i === 6 ? .45 : 0, k * .3) }) },
    apps(b) { const [x, , z] = spot.apps; b('ab', x, 0, z, 5.4, .24, 4.2, K.white); shelf().forEach((a, i) => { const [px, , pz] = appAt(i); b('ap' + i, px, .24, pz, 1.05, .34, 1.05, PAINT[i % PAINT.length]) }) },
    // an easel with a painting on it, paint pots, a film slate and a modelling cube: photo, video and 3D
    studio(b) { const [x, , z] = spot.studio; b('sb', x, 0, z, 4.4, .24, 2.8, K.white); for (const o of [-.95, .95]) b('sl' + o, x + o, .24, z - .5, .13, 2.75, .13, K.ochre); b('sx', x, .95, z - .38, 2.2, .13, .2, K.ochre); b('sc', x, 1.08, z - .43, 2.5, 1.75, .08, K.stone); b('sh', x - .25, 1.2, z - .38, 2.1, .42, .03, K.moss, 0, 0, 1); b('sw', x + .45, 1.62, z - .38, .9, .3, .03, K.cobalt, 0, 0, 1); b('ss', x - .6, 2.2, z - .38, .4, .4, .03, K.ochre, .5, 0, 1)
      for (let i = 0; i < 4; i++) b('sp' + i, x - 1.2 + i * .8, .24, z + .8, .44, .34 + (i % 2) * .1, .44, PAINT[i]); b('sv', x - 1.75, .24, z - .15, .62, .46, .1, K.ink); b('sv2', x - 1.75, .7, z - .15, .62, .09, .1, K.white); b('s3', x + 1.7, .24, z - .15, .5, .5, .5, K.clay, 0, .6) },
    skills(b) { const [x, , z] = spot.skills, n = 4 + S.skills.length; b('sb', x, 0, z, 5.2, .24, 2.8, K.white); for (let i = 0; i < Math.min(8, n); i++) { const px = x - 1.75 + (i % 4) * 1.15, pz = z - .6 + Math.floor(i / 4) * 1.15; b('sk' + i, px, .24, pz, .8, .5, .8, PAINT[i % 7]); b('sn' + i, px, .74, pz, .34, .16 + (i % 3) * .1, .34, PAINT[i % 7]) } },
  }
  const shelf = () => [...S.desktop, ...S.pins.map(p => S.apps.find(a => a.path === p)).filter(Boolean)].filter((a, i, l) => l.findIndex(b => b.name === a.name) === i).slice(0, 12)
  const appAt = i => { const [x, , z] = spot.apps; return [x - 1.95 + (i % 4) * 1.3, 0, z - 1.3 + Math.floor(i / 4) * 1.3] }

  // ---- blocks glide to where the data puts them; new ones drop in and assemble
  const blocks = new Map(); let order = 0
  function rebuild() { const seen = new Set(), t = performance.now(); let n = 0; for (const id of owned) build[id]((k, x, y, z, w, h, d, c, e = 0, r = 0, still = 0) => { k = id + k; seen.add(k); const want = [x, y, z, w, h, d, ...rgb(c), e, r]; let b = blocks.get(k); if (!b) { b = { v: [x, y + 5 + hash(k) * 5, z, .01, .01, .01, ...rgb(c), 0, r], from: t + Math.min(1400, n++ * 5), id, still }; blocks.set(k, b) } b.to = want; b.gone = false }); for (const [k, b] of blocks) if (!seen.has(k)) { b.gone = true; b.to = [...b.v]; b.to[3] = b.to[4] = b.to[5] = 0 } }

  // ---- workers
  const crew = new Map()
  function staff() {
    if (!own('chat')) return
    const list = [...mine().filter(c => c.busy || c.needs || Date.now() - c.at < 36e5).map(c => ({ key: c.id, name: c.title, cwd: c.cwd, st: c.needs ? 'waiting' : c.busy ? 'busy' : 'idle', go: () => openChat(c.id) })), ...elsewhere().map(s => ({ key: s.key, name: s.name, cwd: s.cwd, st: s.status === 'busy' ? 'busy' : s.status === 'waiting' ? 'waiting' : 'idle', go: () => s.host ? host({ t: 'open', path: 'claude://claude.ai/epitaxy/' + s.host }) : focus('chat') }))].slice(0, 9), seen = new Set(), perPlot = {}; let rest = 0
    for (const w of list) { seen.add(w.key); const i = w.st === 'idle' ? null : plotOf(w.cwd); let goal
      if (i != null) { const n = perPlot[i] = (perPlot[i] ?? -1) + 1, [x, , z] = PLOTS[i]; const g = PLOTS[i][3]; goal = [x + 1.95 * g + (n % 2) * .3, 0, z + 1.2 * g - n * .95]; w.face = [x - .2, z - .2] } else { const [x, , z] = spot.chat, n = rest++; goal = w.st === 'idle' ? [x - 2.5 + n * 1.02, .58, z + 1.5] : [x + 2.2 - n * .8, 0, z + 2.8]; w.face = [goal[0] + sy, goal[2] + cy]; w.sit = w.st === 'idle' }
      let c = crew.get(w.key); if (!c) { const [x, , z] = spot.chat; c = { p: [x - 1.2, 0, z + .6], a: 0, tint: PAINT[Math.floor(hash(w.key) * 7)], phase: hash(w.key) * 9 }; c.tag = el('button', { class: 'tag who' }); labels.append(c.tag); crew.set(w.key, c) }
      Object.assign(c, w, { goal, sit: !!w.sit }); c.tag.className = 'tag who ' + w.st; c.tag.textContent = w.st === 'waiting' ? `Needs you: ${w.name}` : w.name; c.tag.onclick = w.go }
    for (const [k, c] of crew) if (!seen.has(k)) { c.tag.remove(); crew.delete(k) }
  }

  // ---- labels
  const tags = {}, plotTags = [], pics = []
  const NOTE = { pc: () => S.snap ? `CPU ${S.snap.cpu.pct}%  GPU ${S.snap.gpu?.pct ?? '–'}%` : '', chat: () => { const n = mine().filter(c => c.needs).length, w = mine().filter(c => c.busy).length + elsewhere().filter(s => s.status === 'busy').length; return n ? `${n} waiting for you` : w ? `${w} working` : 'all quiet' }, files: () => S.dir ? nameFor(S.dir.path) : '', runs: () => { const j = S.snap?.jobs.find(j => j.at); return j ? clock(j.at) : 'nothing due' }, apps: () => '', use: () => S.tok ? big(all(S.tok.today) + (S.flow?.n ?? 0)) + ' today' : '', studio: () => TELL.studio?.()?.[0] ?? '', skills: () => '' }
  let peek = null, leave = 0
  const showPeek = id => { clearTimeout(leave); if (peek === id || S.focus !== 'core' && S.focus === id) return; peek = id; arrange() }, hidePeek = () => { clearTimeout(leave); leave = setTimeout(() => { peek = null; arrange() }, 220) }
  for (const id of owned) { const t = tags[id] = el('button', { class: 'tag', onclick: () => { peek = null; focus(id) } }); labels.append(t);  }
  let hot = null, tagKey = ''
  function relabel() {
    for (const id in tags) { const k = parts[id].title + '|' + NOTE[id](); if (tags[id].k !== k) { tags[id].k = k; tags[id].replaceChildren(el('b', {}, parts[id].title), el('span', {}, NOTE[id]())) } }
    if (own('chat')) { const ps = ranked(), k = JSON.stringify([ps.map(p => [p.name, p.key]), S.chat]); if (k !== tagKey) { tagKey = k; plotTags.splice(0).forEach(t => t.remove()); ps.forEach(p => { const t = el('button', { class: 'tag proj' + (S.chat === 'see-' + p.key ? ' on' : ''), onclick: () => follow(p) }, el('b', {}, p.name), p.git?.dirty ? el('span', {}, `${p.git.dirty} unsaved`) : ''); plotTags.push(t); labels.append(t) }) }
    }
    if (own('apps')) { const sh = shelf(), ak = sh.map(a => a.path + !!S.icons.get(a.path)).join(); if (ak !== pics.k) { pics.k = ak; pics.splice(0).forEach(p => p.remove()); sh.forEach(a => { const g = S.icons.get(a.path); if (g === undefined) { S.icons.set(a.path, null); host({ t: 'icon', path: a.path }) } const p = el('button', { class: 'pic', title: a.name, 'aria-label': 'Open ' + a.name, onclick: () => host({ t: 'open', path: a.path }) }, g ? el('img', { src: g, alt: '' }) : ''); pics.push(p); labels.append(p) }) }
    }
    nav.replaceChildren(el('button', { onclick: () => focus('core') }, '‹ Whole table'), ...owned.map(id => el('button', { 'aria-current': S.focus === id, onclick: () => focus(id) }, parts[id].title, el('small', {}, id === S.focus ? '' : NOTE[id]()))))
  }

  // ---- space: the whole table, or one building with its workspace open beside it
  function arrange() {
    const W = innerWidth, H = innerHeight, m = 30, home = S.focus === 'core', bar = 60, sheetX = Math.round(W * .335), put = (id, x, y, w, h) => { const n = nodes[id].style; n.left = x + 'px'; n.top = y + 'px'; n.width = w + 'px'; n.height = h + 'px' }
    for (const id in nodes) { if (!own(id)) { nodes[id].style.display = 'none'; continue } const n = nodes[id], on = id === S.focus, pk = id === peek && !on; n.classList.toggle('away', !on && !pk); n.classList.toggle('peek', pk); n.style.zIndex = on ? 3 : 1
      if (id === 'core') put(id, m + 14, m + 6, W * .42, 260)
      else if (on) { const max = H - 2 * m - bar - 16, w = W - sheetX - m; let h = max; if (id === 'term') h = Math.min(max, Math.max(420, 170 + S.term.length * 22)); else if (['studio', 'runs', 'skills'].includes(id)) { const s = n.querySelector('.scroll'); if (s) { s.style.height = 'auto'; s.style.width = w + 'px'; h = Math.max(150, Math.min(max, s.offsetHeight + n.firstChild.offsetHeight + 4)); s.style.height = s.style.width = '' } } put(id, sheetX, m, w, h) }
      else if (pk) { const r = tags[id].getBoundingClientRect(), w = 370, h = Math.min(430, parts[id].need() + 20); put(id, Math.max(m, Math.min(W - w - m, r.left + r.width / 2 - w / 2)), r.bottom + h + 12 < H - 40 ? r.bottom + 10 : r.top - h - 10, w, h) }
      else { const w = 900, h = 560, r = spots[id] ?? [W / 2, H / 2]; put(id, r[0] - w / 2, r[1] - h / 2, w, h) } }
    figure()
    const bw = home ? Math.min(1215, Math.max(W * .62, W - 360)) : W - sheetX - m, b = $('#bar').style; b.left = home ? (W - bw) / 2 + 'px' : sheetX + 'px'; b.width = bw + 'px'; b.top = H - m - bar + 'px'; if (document.body.dataset.was !== S.focus) { hand.opened(); if (!home) go(S.focus) } document.body.dataset.was = S.focus
    nav.style.left = m + 'px'; nav.style.top = 'auto'; nav.style.bottom = m + 'px'; nav.style.width = sheetX - m * 2 + 'px'; nav.style.opacity = home ? 0 : 1; nav.style.pointerEvents = home ? 'none' : ''; moving = performance.now(); relabel()
  }

  // one large live figure beside the building you are at
  const fig = el('div', { id: 'fig' }), spots = {}; labels.append(fig); let figKey = ''
  const FIG = { pc: s => [s.gpu?.pct >= s.cpu.pct ? s.gpu.pct + '%' : s.cpu.pct + '%', s.gpu?.pct >= s.cpu.pct ? 'graphics card in use' : 'processor in use'], runs: s => { const j = s.jobs.find(j => j.at); return j ? [clock(j.at), j.name ?? 'next scheduled run'] : ['Nothing due', ''] }, chat: () => { const n = mine().filter(c => c.needs).length, w = mine().filter(c => c.busy).length + elsewhere().filter(x => x.status === 'busy').length; return n ? [n + ' waiting', 'for your answer'] : [w + ' working', 'right now'] }, files: () => [S.dir ? String(S.dir.rows.length) : '', S.dir ? 'items in ' + nameFor(S.dir.path) : ''], studio: () => (TELL.studio?.() ?? ['', '']).slice(0, 2), apps: () => [String(S.apps.length), 'apps on this PC'], skills: () => [String(4 + S.skills.length), 'ways to start'] }
  function figure() { const id = S.focus === 'core' ? tour : S.focus, f = !id || !S.snap ? null : FIG[id]?.(S.snap), k = JSON.stringify(f); fig.classList.toggle('on', !!f); if (f && k !== figKey) { figKey = k; fig.replaceChildren(el('b', {}, f[0]), el('span', {}, f[1])) } }

  // ---- the picture
  const cam = { t: [0, 0, 0], d: 95, sx: 0, sy: 0, p: .9 }; let mx = 0, my = 0, moving = 0, last = 0, at0 = 0, covered = false, load = 0, spin = 0, night = 0, steps = 0; const stat = { frames: 0, ms: 0, since: performance.now(), fps: 0, cpu: 0, n: 0 }, calm = matchMedia('(prefers-reduced-motion:reduce)')
  addEventListener('pointermove', e => { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; moving = performance.now() })
  const near = e => { let best = null, d = 150; for (const id of owned) { const p = W3.project([spot[id][0], 1, spot[id][2]]), q = Math.hypot(p[0] - e.clientX, p[1] - e.clientY); if (q < d) { d = q; best = id } } if (own('chat')) { const p = W3.project([hub[0], 1, hub[2]]); if (Math.hypot(p[0] - e.clientX, p[1] - e.clientY) / 2.4 < d) best = 'chat' } /* the projects' town opens Conversations */ return best }
  // where each part sits on screen in the whole view; the cursor chooses among these, even while the camera is close to one
  const HOME = { t: at(.5, .6), d: !S.screen ? 60 : owned.length === 3 ? 46 : owned.length === 2 ? 38 : 30, sx: 0, sy: S.screen ? .1 : -.05, p: .76 }; if (S.screen) HOME.t = at(0, 0); else if (S.screens > 1) HOME.t = at(-.4, .2); let homes = {}, hubHome = null, tour = null, tourAt = 0, held = false
  function map() { if (!W3) return; W3.view([HOME.t[0], .6, HOME.t[2]], HOME.d, HOME.p, 0, HOME.sy, 0); for (const id of owned) homes[id] = W3.project([spot[id][0], 1.2, spot[id][2]]); hubHome = own('chat') ? W3.project([hub[0], 1.2, hub[2]]) : null }
  const zone = (x, y) => { if (y > innerHeight * .925 && Math.abs(x / innerWidth - .5) < .2) return null; let best = 'core', m = innerWidth * .105; for (const id in homes) { const q = Math.hypot(homes[id][0] - x, homes[id][1] - y); if (q < m) { m = q; best = id } } if (hubHome && Math.hypot(hubHome[0] - x, hubHome[1] - y) / 1.75 < m) best = 'chat'; return best }
  function go(id) { tour = id === 'core' || !spot[id] ? null : id; tourAt = moving = performance.now(); hot = tour; cam.k = 0; document.body.classList.toggle('dim', !!tour); figure() }
  const hand = steer({ S, zone, current: () => tour ?? 'core', go, focus, title: '#fig', left: () => Math.round(innerWidth * .335) })
  canvas.addEventListener('click', e => { if (S.focus !== 'core') return; const id = tour ?? near(e); if (id) focus(id) }); fig.onclick = () => focus(tour ?? S.focus)
  const homeD = HOME.d, size = () => { canvas.width = innerWidth; canvas.height = innerHeight; HOME.d = homeD * Math.min(2.2, Math.max(1, 1.7 * innerHeight / innerWidth)); map() }; // narrow screens step back until every building fits
  addEventListener('resize', size); size()
  function frame(now) {
    if (covered || document.hidden) { last = 0; return 0 } if (!blocks.size && !S.snap) { last = now; return 10 } if (!last) last = now - 16
    const busy = [...crew.values()].some(c => c.st !== 'idle' || c.walk), fps = calm.matches ? 4 : beat.fps(now, now - moving < 1400, load); const dt = Math.min(.1, (now - last) / 1000); at0 = last = now; const t0 = performance.now(), T = now / 1000, k = 1 - Math.exp(-dt * 4.2), D = W3.data; let n = 0
    const put = (x, y, z, w, h, d, c, e = 0, r = 0) => { if (n >= W3.MAX) return; const o = n++ * 12; D[o] = x; D[o + 1] = y + h / 2; D[o + 2] = z; D[o + 3] = r; D[o + 4] = w; D[o + 5] = h; D[o + 6] = d; D[o + 7] = 0; D[o + 8] = c[0]; D[o + 9] = c[1]; D[o + 10] = c[2]; D[o + 11] = e }
    // light follows the real clock
    const hour = S.hour ?? (new Date().getHours() + new Date().getMinutes() / 60), day = step(5.6, 8, hour) * (1 - step(17.2, 19.8, hour)), gold = Math.min(1, 4 * day * (1 - day)); night = 1 - day; document.body.classList.toggle('night', day < .5)
    const ang = mix(-.95, .95, Math.min(1, Math.max(0, (hour - 6) / 13))), sl = at(ang, -.55), sl2 = [sl[0], mix(.95, 1.15, day) - gold * .35, sl[2]], q = Math.hypot(...sl2), sun = sl2.map(x => x / q), sunC = mix3(mix3([.1, .15, .32], [1.02, .93, .78], day), [1.5, .85, .45], gold * .7), sky = mix3(mix3([.03, .042, .085], [.25, .29, .36], day), [.26, .2, .27], gold * .5)
    if (!held) hand.tick(now, now - tourAt)
    // camera
    const f = S.focus === 'core' ? null : S.focus, g = f ? spot[f] ? { t: spot[f], d: town[f][3], sx: -.665, sy: .06, p: .62 } : { ...HOME, sx: -.665 } /* the terminal has no building: the whole table rests beside it */ : tour ? { t: spot[tour], d: town[tour][3] * .8, sx: 0, sy: -.06, p: .58 } : HOME, cK = (cam.k = mix(cam.k ?? 0, 1, 1 - Math.exp(-dt * 2.2))) * (1 - Math.exp(-dt * 2.6)); cam.t = mix3(cam.t, g.t, cK); for (const i of ['d', 'sx', 'sy', 'p']) cam[i] = mix(cam[i], g[i], cK); cam.mx = mix(cam.mx ?? 0, calm.matches ? 0 : mx, k * .5); cam.my = mix(cam.my ?? 0, calm.matches ? 0 : my, k * .5)
    W3.view([cam.t[0], .6, cam.t[2]], cam.d, cam.p - cam.my * .035, cam.sx, cam.sy, cam.mx * .07)
    // table and buildings
    put(0, -1, 0, 170, 1, 170, rgb('#c6b598')); for (const s of path) put(s[0], 0, s[1], .5, .05, .34, rgb('#a99876'), 0, s[2]); const grow = {}; for (const id of owned) grow[id] = (lift[id] = mix(lift[id] ?? 0, hot === id && !f ? 1 : 0, k * 1.6)) * .38
    for (const [key, b] of blocks) { if (now < b.from) continue; let alive = 0; for (let i = 0; i < 11; i++) { b.v[i] += (b.to[i] - b.v[i]) * (i === 1 ? k * 1.5 : k * 1.8); } if (b.gone) { if (b.v[4] < .02) { blocks.delete(key); continue } } const v = b.v; put(v[0], v[1] + grow[b.id], v[2], v[3], v[4], v[5], [v[6], v[7], v[8]], v[9] * (.85 + night * .45), v[10]) }
    if (own('chat')) ranked().forEach((p, i) => { if (p.git?.dirty) { const [x, , z, g] = PLOTS[i]; put(x - .2 * g, (.62 + floorsOf(p) * .62 + Math.sin(T * 1.8) * .1) * g + grow.chat, z - .2 * g, .6 * g, .6 * g, .6 * g, rgb(K.amber), .9, T * .6) } })
    const lp = new Float32Array(40), lc = new Float32Array(30); let ln = 0; const lamp = (x, y, z, c, p) => { if (ln < 10) { lp.set([x, y, z, p * (.25 + night)], ln * 4); lc.set(rgb(c).map(v => v * v), ln++ * 3) } }
    const s = S.snap
    if (s && own('pc')) { const [x, , z] = spot.pc, G = (s.gpu?.pct ?? 0) / 100, up = grow.pc; spin += dt * (1 + G * 16); for (const o of [-.85, 1.35]) for (let i = 0; i < 4; i++) put(x + .4 + o, .5 + up, z + 2.115, .92 - (i % 2) * .5, .92 - (1 - i % 2) * .5 - .2, .03, rgb(i ? K.stone : K.sand), .1); for (const o of [-.85, 1.35]) for (let i = 0; i < 3; i++) put(x + .4 + o, 1.38 + up, z + 1.35, 1.15, .05, .2, rgb(K.stone), G * .4, spin + i * 1.0472)
      const puffs = Math.round(3 + G * 9); for (let i = 0; i < puffs; i++) { const a = (T * (.16 + G * .22) + i / puffs) % 1, r = .22 + a * .55; put(x + 2.05 + Math.sin(i * 9 + T * .5) * a * .5 + a * 1.3, 3.4 + a * 4 + up, z - 1.05 + Math.cos(i * 5 + T * .4) * a * .5, r * (1 - step(.6, 1, a)), r * (1 - step(.6, 1, a)), r * (1 - step(.6, 1, a)), rgb(K.white), 0, a * 3 + i) }
      lamp(x, 2.2, z + 1.4, K.clay, G * 1.4); lamp(x - 1, 2.4, z - 1.2, K.cobalt, s.cpu.pct / 100 * 1.6) }
    if (own('runs')) { const [x, , z] = spot.runs, d = new Date(), up = grow.runs, hand = (a, l, w, c, y) => { const q = a * 6.2832 - 1.5708 - YAW; put(x + Math.cos(q) * l / 2, y + up, z + Math.sin(q) * l / 2, l, .1, w, rgb(c), 0, -q) }, mi = d.getMinutes() + d.getSeconds() / 60; hand((d.getHours() % 12 + mi / 60) / 12, 1.15, .2, K.ink, .56); hand(mi / 60, 1.65, .13, K.clay, .67); hand((d.getSeconds() + d.getMilliseconds() / 1000) / 60, 1.7, .05, K.cobalt, .78) }
    if (own('studio')) { const [x, , z] = spot.studio; lamp(x, 2.4, z + 1, K.ochre, .8) }
    if (own('chat')) lamp(spot.chat[0] - 1, 1.2, spot.chat[2] + 1.2, K.ochre, 1.6)
    // workers: walk, build, hop, rest
    for (const c of crew.values()) { const to = c.goal, dx = to[0] - c.p[0], dz = to[2] - c.p[2], far = Math.hypot(dx, dz); c.walk = far > .06; if (c.walk) { const v = Math.min(far, dt * Math.min(4.6, 1.9 + far * .35)); c.p[0] += dx / far * v; c.p[2] += dz / far * v; c.w = Math.atan2(dx, dz) } else c.w = Math.atan2(c.face[0] - c.p[0], c.face[1] - c.p[2]); c.p[1] = mix(c.p[1], c.walk ? 0 : to[1], k * 2); let da = c.w - c.a; da = Math.atan2(Math.sin(da), Math.cos(da)); c.a += da * k * 2.4
      const st = c.walk ? 'walk' : c.st, ph = T + c.phase, hop = st === 'waiting' ? Math.abs(Math.sin(ph * 5)) * .55 : st === 'walk' ? Math.abs(Math.sin(ph * 9)) * .09 : st === 'busy' ? Math.max(0, Math.sin(ph * 7)) * .05 : Math.sin(ph * 1.4) * .012, y = c.p[1] + hop, ca = Math.cos(c.a), sa = Math.sin(c.a), z = f === 'chat' ? 1 : 1.32, limb = (lx, ly, lz, w, h, d, col, e) => put(c.p[0] + (lx * ca + lz * sa) * z, y + ly * z, c.p[2] + (-lx * sa + lz * ca) * z, w * z, h * z, d * z, rgb(col), e, c.a)
      const sw = st === 'walk' ? Math.sin(ph * 9) * .14 : 0, sit = st === 'idle' && c.sit; limb(-.11, sit ? -.05 : 0, sit ? .16 : sw, .14, .2, sit ? .3 : .16, K.ink); limb(.11, sit ? -.05 : 0, sit ? .16 : -sw, .14, .2, sit ? .3 : .16, K.ink); limb(0, .2, 0, .44, .4, .3, c.tint); limb(0, .62, 0, .5, .4, .42, K.skin)
      const blink = Math.sin(ph * 1.7) > .985 || sit && Math.sin(ph * .4) > .2; limb(-.11, .78, .215, .07, blink ? .02 : .1, .02, K.ink); limb(.11, .78, .215, .07, blink ? .02 : .1, .02, K.ink); limb(0, 1.02, -.01, .54, .1, .46, c.st === 'busy' ? K.green : c.st === 'waiting' ? K.amber : c.tint, c.st === 'busy' ? .8 : c.st === 'waiting' ? 1.5 : 0)
      const beat = st === 'busy' ? Math.max(0, Math.sin(ph * 7)) : 0, wave = st === 'waiting' ? .5 + Math.sin(ph * 12) * .08 : 0; limb(-.29, .3 + wave * .7, sw * .8, .12, .3, .14, K.skin); limb(.29, .3 + beat * .34 + wave * .7, .12 + (st === 'busy' ? .1 : 0) - sw * .8, .12, .3, .14, K.skin)
      if (st === 'busy') { limb(.29, .55 + beat * .5, .3, .07, .07, .4, K.sand); limb(.29, .48 + beat * .5, .5, .16, .2, .16, K.ink); const p = (ph * 7 / 6.2832 + .5) % 1; if (p < .45) for (let i = 0; i < 4; i++) { const a = i * 1.7 + Math.floor(ph * 7 / 6.2832), r = p * 1.1; limb(.29 + Math.cos(a) * r, .45 + p * 1.5 - p * p * 2.4, .6 + Math.sin(a) * r, .07 * (1 - p * 2), .07 * (1 - p * 2), .07 * (1 - p * 2), K.ochre, 3) } lamp(c.p[0], 1.3, c.p[2] + .3, K.green, 1.1) }
      if (st === 'waiting') { limb(0, 1.55, 0, .15, .5, .15, K.amber, 2); limb(0, 1.33, 0, .15, .14, .15, K.amber, 2); const bp = (T / 1.2) % 1; put(c.p[0], 2.9, c.p[2], .09, 3.2, .09, rgb(K.amber), 2.4); for (let i = 0; i < 28; i++) { const a = i / 28 * 6.2832, r = .7 + bp * 2.2; put(c.p[0] + Math.cos(a) * r, .26, c.p[2] + Math.sin(a) * r, .22, .06, .1, rgb(K.amber), 2.2 * (1 - bp), 1.5708 - a) } lamp(c.p[0], 1.8, c.p[2], K.amber, 2.4) }
      const q = W3.project([c.p[0], c.p[1] + 1.55 * z + (c.st === 'waiting' ? .8 : 0), c.p[2]]); const show = c.st !== 'idle' && !f || f === 'chat' && q[0] < innerWidth * .32; c.tag.style.opacity = show ? 1 : 0; c.tag.style.visibility = show ? '' : 'hidden'; c.tag.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px) translate(-50%,-100%)`; c.tag.style.zIndex = 3 }
    sent.forEach(r => { const a = (now - r.t) / 900; if (a < 1) { const e = a * a * (3 - 2 * a), o = spot.chat; for (let j = 0; j < 4; j++) { const q = Math.max(0, e - j * .035); put(mix(o[0], r.to[0], q), .3 + Math.sin(q * 3.1416) * 2.4, mix(o[2], r.to[2], q), .34 - j * .07, .34 - j * .07, .34 - j * .07, rgb(K.green), 2.2, T * 3) } } })
    // a step Claude takes sends a ring of light across the table
    rings.forEach((r, i) => { const a = (now - r.t) / 1400; if (a > 0 && a < 1) for (let j = 0; j < 40; j++) { const q = j / 40 * 6.2832, R = a * 7; put(r.p[0] + Math.cos(q) * R, .01, r.p[2] + Math.sin(q) * R, .3, .05 * (1 - a), .1, rgb(K.green), 1.6 * (1 - a), -q + 1.5708) } })
    for (const id in tags) spots[id] = W3.project([spot[id][0], 1, spot[id][2]])
    for (const id in tags) { const back = id === 'apps' || id === 'runs' ? at(town[id][0], town[id][1] - 3.4) : spot[id], p = W3.project([back[0], town[id][2] - (back === spot[id] ? 0 : 1.6) + (grow[id] ?? 0), back[2]]), e = tags[id]; e.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px) translate(-50%,-100%)`; e.style.opacity = f ? 0 : 1; e.style.visibility = f ? 'hidden' : ''; e.classList.toggle('hot', hot === id && !f) }
    plotTags.forEach((e, i) => { const [x, , z] = PLOTS[i], o = at(-.2, 2.6).map(v => v * PLOTS[i][3]), p = W3.project([x + o[0], 0, z + o[2]]), show = !f || f === 'chat' && p[0] < innerWidth * .32; e.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px) translate(-50%,-50%)`; e.style.opacity = show ? 1 : 0; e.style.visibility = show ? '' : 'hidden' })
    pics.forEach((e, i) => { const a = appAt(i), p = W3.project([a[0], .75 + (grow.apps ?? 0), a[2]]), show = !f || f === 'apps'; e.style.transform = `translate(${(p[0] - 17).toFixed(1)}px,${(p[1] - 26).toFixed(1)}px)`; e.style.opacity = show ? 1 : 0; e.style.visibility = show ? '' : 'hidden' })
    W3.draw(n, { sun, sunC, sky, lp, lc, centre: cam.t, reach: mix(27, 13, step(60, 30, cam.d) || (cam.d < 45 ? 1 : 0)), fy: f ? .47 : .5, soft: f ? .85 : .75, night, t: T, top: [.6, .58, .54], low: [.4, .4, .4] })
    stat.n = n; stat.frames++; stat.ms += performance.now() - t0; if (now - stat.since > 2000) { stat.fps = Math.round(stat.frames / (now - stat.since) * 1000); stat.cpu = +(stat.ms / stat.frames).toFixed(2); stat.frames = stat.ms = 0; stat.since = now } return fps
  }
  const lift = {}, sent = [], rings = [], path = []
  // stepping stones join each part to the projects in the middle
  for (const id of owned) if (own('chat')) { const a = HUB, b = town[id], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / .8); for (let i = 0; i < n; i++) { const k = i / n, u = mix(a[0], b[0], k), v = mix(a[1], b[1], k); if (Math.abs(u) < 9.6 && Math.abs(v - .4) < 5.9 || Math.hypot(u - b[0], v - b[1]) < 3.7) continue; const p = at(u, v); path.push([p[0], p[2], hash(id + i) * .5]) } }
  if (W3) wake = beat.run(frame); window.__sc = { stat, go, zone, now: () => tour ?? "core", homes: () => homes, hold: on => { held = on }, set: o => { if ('covered' in o) covered = o.covered; wake() } }
  return {
    arrange, covered: on => { covered = on; wake() }, sample: (c, g) => { load = g },
    pulse() { const c = [...crew.values()].find(c => c.key === S.chat); if (c) { sent.push({ t: performance.now(), to: [...c.p] }); if (sent.length > 6) sent.shift(); rings.push({ t: performance.now() + 850, p: [...c.p] }); if (rings.length > 4) rings.shift() } moving = performance.now() },
    update() { rebuild(); staff(); relabel(); figure() },
    small: () => '',
    full() { if (S.screen) return el('div', { class: 'sky' }, el('h1', {}, clock(Date.now())), el('p', {}, new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }))); const s = status(); return el('div', { class: 'sky ' + s.k }, S.screens > 1 ? '' : el('div', { class: 'd' }, new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) + '   ' + clock(Date.now())), el('h1', {}, s.title), el('p', {}, s.sub), el('div', { class: 'btns' }, s.go && act(s.k === 'waiting' ? 'Answer Claude' : 'Watch it work', s.go, s.k === 'waiting' ? 'main' : ''), s.open?.host && act('Open that session', () => host({ t: 'open', path: 'claude://claude.ai/epitaxy/' + s.open.host }))), el('div', { class: 'pick' }, el('button', { onclick: () => host({ t: 'look', name: 'jarvis' }) }, 'Tiffany mode'), el('button', { class: 'mode', onclick: () => host({ t: 'look', name: 'backdrop' }) }, 'Your backgrounds'))) },
  }
}
