// The checklist over a chat: the plan Claude keeps (c.todo), then its helpers (c.helpers, from the engine's crew.mjs) in a quiet group of their own.
// Each helper is one row lit by how it is going: a slow pulse while it works, mint once done, dim with "stopped" when stopped. Its own short list sits under it
// while it works.
// The summary and the bar count both, and the block still shows with no plan while helpers work. Redrawn whole each time, so the pulse keeps its beat
// (a negative delay from the clock), the bar slides on from where it was, and a row only rises in or blooms once, when it is new or has just changed.
import { el } from './link.js'
document.head.append(el('link', { rel: 'stylesheet', href: new URL('./checklist.css', import.meta.url).href }))
const WORD = { stopped: 'stopped', bad: 'failed' }, BEAT = 2800
const seen = new Map() /* helper -> its state when last drawn */, bars = new Map() /* chat -> how full its bar was */, kept = new Map() /* chat -> where you scrolled a long list */
const many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's')

function helper(x) {
  const was = seen.get(x.id); seen.set(x.id, x.s); if (seen.size > 400) seen.delete(seen.keys().next().value)
  const cls = 'hrow ' + x.s + (was === undefined ? ' new' : was !== x.s ? ' turned' : ''), sub = x.sub ?? []
  return el('li', { class: cls, style: x.s === 'on' ? `--beat:-${Date.now() % BEAT}ms` : undefined },
    el('div', { class: 'hline' }, el('i', { class: 'hglow' }), el('span', { class: 'hwho' }, x.by || 'Helper'), el('span', { class: 'hdot' }, '·'), el('span', { class: 'hwhat', title: x.t }, x.t), WORD[x.s] ? el('em', {}, WORD[x.s]) : x.bg && x.s === 'on' ? el('em', { class: 'bg' }, 'in the background') : null),
    sub.length && x.s === 'on' ? el('ol', { class: 'hsub' }, sub.map(y => el('li', { class: y.s }, el('i'), y.t))) : null) /* finished, it folds back to one line, as its card does */
}

/* a helper as an item of the main list: its state as the plan's are drawn, who it is and what it does, its own steps under it while it works */
function item(x) {
  const was = seen.get(x.id); seen.set(x.id, x.s); if (seen.size > 400) seen.delete(seen.keys().next().value)
  const s = x.s === 'on' ? 'on going' : x.s === 'done' ? 'done' : 'x ' + x.s, sub = x.sub ?? []
  return el('li', { class: 'hitem ' + s + (was === undefined ? ' new' : was !== x.s ? ' turned' : ''), title: x.t, style: x.s === 'on' ? `--beat:-${Date.now() % BEAT}ms` : undefined },
    el('span', { class: 'hwho' }, x.by || 'Helper'), ' · ', x.t, WORD[x.s] ? el('em', {}, ' ' + WORD[x.s]) : x.bg && x.s === 'on' ? el('em', { class: 'bg' }, ' in the background') : null,
    sub.length && x.s === 'on' ? el('ol', { class: 'hsub' }, sub.map(y => el('li', { class: y.s }, y.t))) : null)
}
/// the whole block, or nothing when there is nothing left to show
export function checklist(c, open) {
  const t = c.todo ?? [], h = c.helpers ?? [], tn = t.filter(x => x.s === 'done').length, on = h.filter(x => x.s === 'on').length
  const steps = x => { const sub = x.sub ?? []; return sub.length ? { all: sub.length, done: x.s === 'on' ? sub.filter(y => y.s === 'done').length : sub.length } : { all: 1, done: x.s === 'on' ? 0 : 1 } } /* a helper counts by its own steps, so the bar moves as it works */
  const hs = h.map(steps), all = t.length + hs.reduce((a, x) => a + x.all, 0), done = tn + hs.reduce((a, x) => a + x.done, 0); if (!all || done === all && !c.busy) return null
  const busyH = h.find(x => x.s === 'on'), hstep = busyH && (busyH.sub ?? []).find(y => y.s === 'on')
  const step = t.find(x => x.s === 'on') ?? (hstep ? { t: hstep.t } : null) ?? t.find(x => x.s === 'todo'), working = on ? many(on, 'helper') + ' working' : ''
  const head = step?.t ?? (working || 'Finishing up'), count = all > 1 ? `${done} of ${all}` : ''
  const note = [count, head !== working ? working : ''].filter(Boolean).join(' · ')
  const pct = done / all * 100, from = bars.get(c.id) ?? pct, bar = el('i', { style: `width:${from}%` }); bars.set(c.id, pct)
  if (from !== pct) requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = pct + '%' }))
  return el('details', { class: 'plan todo', open: open || undefined },
    el('summary', {}, el('b', {}, head), note ? el('span', { class: 'muted' }, note) : null, el('i', { class: 'bar' + (on ? ' live' : '') }, bar)),
    long(c.id, el('ol', {}, t.map(x => el('li', { class: x.s + (x.s === 'on' && c.busy ? ' going' : '') }, x.t)), h.map(item))))
}
// a list too long for its room stays where you scrolled it; until you do, the first helper still working is in view
function long(id, ol) {
  ol.onscroll = () => { if (!ol.dataset.set) kept.set(id, ol.scrollTop) }
  requestAnimationFrame(() => { if (ol.scrollHeight <= ol.clientHeight) return; const f = ol.querySelector('.hrow.on'), at = kept.get(id) ?? (f ? f.getBoundingClientRect().top - ol.getBoundingClientRect().top - 10 : 0)
    ol.dataset.set = 1; ol.scrollTop = at; requestAnimationFrame(() => delete ol.dataset.set) })
  return ol }
