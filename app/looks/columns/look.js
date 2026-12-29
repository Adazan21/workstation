// Columns: the screen is cut into full-height sheets, one per part. The one you aim at slides open and lights up; the rest close up beside it.
// Sheets only ever move sideways over each other, so the graphics card does all the animation and nothing runs while you are still.
import { steer } from '../shared/intent.js'
import { facts } from '../shared/facts.js'
export default ctx => {
  const { own, S, el, svg, parts, nodes, act, status, focus, host, clock, mine, elsewhere, pace: beat, $ } = ctx, { TELL, busyList, waiting, shelf } = facts(ctx)
  const ids = ['chat', 'files', 'studio', 'skills', 'pc', 'use', 'runs', 'apps'].filter(own), labels = $('#labels'), TOP = 178, cols = {}, stat = { fps: 0, cpu: 0, frames: 0 }
  let scene = 'core', cut = -1e9, held = false, covered = false, xs = [], E = 0, slot = [0, 0], active = 0, wake = () => {}
  for (const id of ids) {
    const c = cols[id] = el('div', { class: 'col', 'data-id': id }, el('div', { class: 'lit' }), el('div', { class: 'art' }), el('button', { class: 'name', onclick: () => focus(id), onfocus: () => go(id) }, el('h2', {}, parts[id].title)), el('button', { class: 'sum', tabindex: -1, onclick: () => focus(id) }, el('b', {}), el('span', {})), el('div', { class: 'rows' }))
    c.style.setProperty('--n', ids.indexOf(id) / Math.max(1, ids.length - 1)); c.addEventListener('click', e => { if (!e.target.closest('button,a,input')) focus(S.focus === id ? 'core' : id) }); labels.append(c)
  }
  // what fills a sheet: the thing itself, drawn as simply as it can be
  const ART = {
    chat: () => [...mine().slice(0, 7).map(c => [c.title, c.needs ? 'wait' : c.busy ? 'work' : '']), ...elsewhere().map(s => [s.name, s.status === 'busy' ? 'work' : s.status === 'waiting' ? 'wait' : ''])].slice(0, 9).map(([t, k]) => el('p', { class: 'line ' + k }, t)),
    pc: () => { const s = S.snap; if (!s) return []; return [['Graphics', s.gpu?.pct ?? 0], ['Processor', s.cpu.pct], ['Memory', Math.round(s.mem.used / s.mem.total * 100)]].map(([n, v]) => el('div', { class: 'level' }, el('i', { style: `transform:scaleY(${v / 100})` }), el('small', {}, n), el('em', {}, v + '%'))) },
    use: () => (S.plan?.list ?? []).slice(0, 3).map(l => el('div', { class: 'level' }, el('i', { style: `transform:scaleY(${Math.min(1, l.pct / 100)})` }), el('small', {}, l.name), el('em', {}, Math.round(l.pct) + '%'))),
    files: () => (S.dir?.rows ?? []).slice(0, 14).map(f => el('p', { class: f.dir ? 'line dir' : 'line' }, f.name)),
    studio: () => ['Photo', 'Video', 'Motion', 'Blender', 'Engine'].map(t => el('p', { class: 'line' }, t)),
    runs: () => { const now = Date.now(), h = 12 * 36e5, jobs = (S.snap?.jobs ?? []).filter(j => j.at && j.at - now < h); return [el('div', { class: 'hours' }, Array.from({ length: 13 }, (_, i) => { const d = new Date(now + i * 36e5); return i % 2 ? el('i', {}) : el('i', { class: 'long' }, i ? d.toLocaleTimeString([], { hour: 'numeric' }) : 'Now') }), jobs.map(j => el('s', { style: `top:${((j.at - now) / h * 100).toFixed(1)}%` }, clock(j.at))))] },
    apps: () => shelf().slice(0, 10).map(a => { if (!S.icons.has(a.path)) { S.icons.set(a.path, null); host({ t: 'icon', path: a.path }) } const g = S.icons.get(a.path); return el('button', { class: 'pic', title: a.name, onclick: e => { e.stopPropagation(); host({ t: 'open', path: a.path }) } }, g ? el('img', { src: g, alt: '' }) : el('span', {}, a.name[0]), el('small', {}, a.name)) }),
    skills: () => ['What changed here', 'Find problems', 'Plan my next step', 'Tidy up', ...S.skills.slice(0, 6).map(k => k.name.replace(/[-_]/g, ' '))].map(t => el('p', { class: 'line' }, t)),
  }
  function tell() {
    for (const id of ids) {
      const [a, b, rows] = TELL[id]?.() ?? ['', '', []], c = cols[id], art = ART[id](), k = a + b + rows.map(r => r.textContent).join('|') + art.map(n => n.outerHTML).join('').length + art.map(n => n.textContent).join('|')
      c.classList.toggle('wait', id === 'chat' && waiting().length > 0); c.classList.toggle('work', id === 'chat' && busyList().length > 0); if (k === c.key || S.sliding) continue; c.key = k
      const [, A, , H, R] = c.children; A.replaceChildren(...art); H.children[0].textContent = a; H.children[1].textContent = b; R.replaceChildren(...rows)
    }
  }
  function arrange() {
    const W = innerWidth, H = innerHeight, home = S.focus === 'core', open = home ? scene : S.focus, n = ids.length, i = ids.indexOf(open), spare = !home && i < 0 /* a part with no sheet of its own (the terminal) opens beside the last sheet */, thin = home ? .068 : .046; E = n < 2 ? W : Math.round(W * (1 - thin * (n - 1)))
    const wide = n < 2 ? W : Math.max(Math.round(W * (1 - .046 * (n - 1))), Math.ceil(W / n)); xs = ids.map((_, j) => spare ? Math.round(W * thin * j) : i < 0 ? Math.round(W * j / n) : j <= i ? Math.round(W * thin * j) : Math.round(W * thin * (j - 1)) + E); slot = spare ? [Math.round(W * thin * n), W - Math.round(W * thin * n)] : [xs[i] ?? 0, E]
    ids.forEach((id, j) => { const c = cols[id]; c.style.width = wide + 'px'; c.style.transform = `translate3d(${xs[j]}px,0,0)`; c.classList.toggle('on', j === i); c.style.setProperty('--room', (spare ? W * thin : i < 0 ? W / n : j === i ? E : W * thin) + 'px') })
    document.body.classList.toggle('dim', i >= 0 || spare); document.body.classList.toggle('in', !home); if (document.body.dataset.was !== S.focus) hand.opened(); document.body.dataset.was = S.focus
    for (const id in nodes) { if (!own(id)) { nodes[id].style.display = 'none'; continue } const p = nodes[id], on = id === S.focus, s = p.style; p.classList.toggle('away', id !== 'core' && !on); if (id === 'core') { s.left = '44px'; s.top = '26px'; s.width = W * .46 + 'px'; s.height = TOP - 30 + 'px' } else if (on) { s.left = slot[0] + 'px'; s.top = TOP + 'px'; s.width = slot[1] + 'px'; s.height = H - TOP + 'px' } }
    const b = $('#bar').style, bw = Math.min(1215, Math.max(W * .62, W - 360)); b.width = bw + 'px'; b.left = W - bw - 44 + 'px'; b.top = TOP - 60 - 26 + 'px'; b.height = '60px'; tell()
  }
  const zone = (x, y) => { if (y < TOP) return x > innerWidth * .5 ? null : 'core'; let k = 0; xs.forEach((v, j) => { if (x >= v) k = j }); return ids[k] }
  function go(id) { if (id === scene) return; scene = id; cut = performance.now(); arrange() }
  const within = (x, y) => y >= TOP && x >= slot[0] && x <= slot[0] + slot[1]
  const hand = steer({ S, zone, current: () => scene, go, focus, title: '.col.on .name, .col.on .sum', inside: (x, y) => y < TOP || within(x, y), within })
  addEventListener('pointermove', () => { active = performance.now(); wake() })
  // frames are only needed to read the cursor; a moment after it stops they stop too
  function frame(now) { if (covered || document.hidden || now - active > 2500) { stat.fps = 0; return 0 } const t0 = performance.now(); if (!held) hand.tick(now, now - cut); stat.cpu = +(performance.now() - t0).toFixed(2); stat.fps = 60; return 60 }
  wake = beat.run(frame); window.__sc = { stat, go, zone, now: () => scene, hold: h => { held = h }, set: o => { if ('covered' in o) covered = o.covered; wake() } }
  return {
    arrange, small() { return this.full() }, pulse() {}, sample() {}, covered(on) { covered = on; wake() }, update() { tell() },
    full() { tell(); const s = status(), d = new Date(); return el('div', { class: 'sky ' + s.k }, el('h1', {}, S.screen ? clock(d) : s.title), el('p', {}, d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) + (S.screen ? '' : '   ' + clock(d) + '   ' + s.sub)), !S.screen && s.go && act(s.k === 'waiting' ? 'Answer Claude' : 'Watch it work', s.go, s.k === 'waiting' ? 'main' : '')) },
  }
}
