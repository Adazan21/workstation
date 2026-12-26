// Orbit: a living layout around the cube, over a landscape made of the PC's load.
import { scene } from './scene.js'
export default ({ S, C, parts, nodes, el, act, status, focus, pickWhere, projects, host, ago, clock, $ }) => {
const order = () => S.focus === 'core' ? { L: ['skills', 'chat', 'files'], R: ['pc', 'use', 'runs', 'apps', 'term'] } : { L: ['core', ...['projects', 'chat', 'files'].filter(x => x !== S.focus)], R: ['pc', 'use', 'runs', 'apps', 'term'].filter(x => x !== S.focus) }
let sc = null
// Every part gets the height its contents need. Spare room goes where it helps; when tight, the least important give way first.
function fit(ids, free) {
  const want = ids.map(id => id === 'core' ? 210 : Math.max(96, parts[id].need() * (id === S.hover ? 1.15 : 1))), least = ids.map((id, i) => id === 'core' ? 210 : Math.min(want[i], 118)); let h = [...want], over = h.reduce((a, b) => a + b, 0) - free
  if (over > 0) { const give = ids.map((id, i) => (h[i] - least[i]) / (parts[id].weight() * (id === S.hover ? 3 : 1))), sum = give.reduce((a, b) => a + b, 0) || 1; h = h.map((x, i) => x - over * give[i] / sum) }
  return h
}
function arrange() {
  const W = innerWidth, H = innerHeight, m = Math.round(Math.min(W, H) * .016) + 4, g = 14, home = S.focus === 'core', rail = Math.round(Math.max(270, Math.min(440, W * (home ? .168 : .142)))), bar = 60, box = {}
  const cx = m + rail + g + 6, cw = W - 2 * cx; box[S.focus] = home ? { x: cx, y: m, w: cw, h: H - 2 * m - bar - 10 } : { x: cx, y: m, w: cw, h: H - 2 * m - bar - 22 }
  if (['projects', 'pc', 'use', 'runs', 'skills'].includes(S.focus)) { const sc = nodes[S.focus].querySelector('.scroll'); if (sc) { const was = sc.style.height; sc.style.height = 'auto'; sc.style.width = cw + 'px'; const need = sc.offsetHeight + nodes[S.focus].firstChild.offsetHeight + 4; sc.style.height = was; sc.style.width = ''; box[S.focus].h = Math.max(300, Math.min(box[S.focus].h, need)) } }
  for (const s of ['L', 'R']) { const ids = order()[s], free = H - 2 * m - g * (ids.length - 1), hs = fit(ids, free); let y = m; const spare = free - hs.reduce((a, b) => a + b, 0); ids.forEach((id, i) => { const h = Math.round(hs[i]); if (i === ids.length - 1 && spare > 0) y += Math.round(spare); box[id] = { x: s === 'L' ? m : W - m - rail, y, w: rail, h }; y += h + g }) }
  let step = 0
  for (const id in nodes) if (!box[id]) nodes[id].classList.add('away')
  for (const id in box) { const b = box[id], n = nodes[id]; n.classList.remove('away'); n.style.transitionDelay = id === S.focus ? '0ms' : ++step * 28 + 'ms'; n.style.left = b.x + 'px'; n.style.top = b.y + 'px'; n.style.width = b.w + 'px'; n.style.height = b.h + 'px'; n.style.zIndex = id === S.focus ? 2 : 1 }
  const bw = home ? Math.min(970, cw) : cw, b = $('#bar').style; b.left = (W - bw) / 2 + 'px'; b.width = bw + 'px'; b.top = H - m - bar + 'px'
  sc?.set({ rect: box.core, home }); sc?.stir()
}

try { sc = scene($('#scene'), $('#labels'), cwd => { pickWhere(cwd); focus('projects') }) } catch (e) { console.error(e); S.sceneError = String(e) } window.__sc = sc
return {
  arrange, small: () => { const s = status(); return el('div', { class: 'mini' }, el('div', { class: 't num' }, clock(Date.now())), el('p', {}, s.title)) },
  full: () => { const s = status(); return el('div', { style: 'height:100%' }, el('div', { class: 'clock' }, el('div', { class: 'd' }, new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) + '   ' + clock(Date.now())), el('h1', {}, s.title), el('p', {}, s.sub), el('div', { class: 'btns' }, s.go && act(s.k === 'waiting' ? 'Answer Claude' : 'Watch it work', s.go, s.k === 'waiting' ? 'main' : ''), s.open?.host && act('Open that session', () => host({ t: 'open', path: 'claude://claude.ai/epitaxy/' + s.open.host })))), el('div', { class: 'axis' }, el('span', {}, 'CPU, last minute and a half'), el('span', {}, 'GPU'))) },
  pulse: () => sc?.pulse(), sample: (c, g) => sc?.sample(c, g), covered: on => sc?.set({ covered: on }),
  update(s) { sc?.set(S.force ?? { state: s.k, color: s.color }); sc?.satellites(projects().filter((p, i) => i < 3 || Date.now() - p.last < 3 * 864e5).slice(0, 6).map(p => ({ name: p.name, note: p.busy ? 'working now' : p.live ? `${p.live} open` : 'quiet ' + ago(p.last), busy: !!p.busy, color: p.busy ? C.green : p.live ? C.blue : C.quiet, cwd: p.cwd }))) },
}
}
