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
const say2 = s => ({ in_progress: 'on', completed: 'done', pending: 'todo', on: 'on', done: 'done', todo: 'todo' })[s] ?? 'todo'
function todosOf(x) {
  let o = x; if (typeof x === 'string') { try { o = JSON.parse(x) } catch { return null } }
  if (!o || typeof o !== 'object') return null
  const list = o.todos ?? o.TodosUpdated?.todos ?? o.input?.todos; if (!Array.isArray(list) || !list.length) return null
  return list.map(t => ({ t: String(t.content ?? t.t ?? t.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 120), s: say2(t.status ?? t.s) })).filter(t => t.t)
}
/// Grok writes its plan as todo_write rows; until the engine keeps c.todo, read the latest of those in this turn.
export function planFrom(c, items) {
  if (c?.todo?.length) return c.todo
  const list = items ?? []
  for (let i = list.length - 1; i >= 0; i--) {
    const x = list[i]; if (x.k === 'user') break
    if (x.k === 'tool' && (x.name === 'Plan' || x.sum === 'todo_write' || /TodosUpdated/.test(x.out ?? ''))) { const t = todosOf(x.out); if (t?.length) return t }
  }
  return c?.todo ?? []
}
const BARE = /^(read_file|grep|write|search_replace|glob|list_dir|todo_write|run_terminal_command|search_tool|read|edit|bash|checklist)$/i
const VERB = { Read: 'Read', Edit: 'Edited', Write: 'Wrote', Grep: 'Searched', Search: 'Searched', Glob: 'Looked for', WebSearch: 'Searched the web', WebFetch: 'Read page', Bash: 'Ran', PowerShell: 'Ran', Step: 'Working', Browser: 'Used the browser' }
const baseName = f => String(f ?? '').split(/[\\/]/).filter(Boolean).at(-1) ?? ''
const fromOut = out => {
  const s = String(out ?? '')
  const p = /"absolute_path"\s*:\s*"((?:\\\\|[^"\\])*)"/.exec(s) || /"path"\s*:\s*"((?:\\\\|[^"\\])*)"/.exec(s)
  if (p) return baseName(p[1].replace(/\\\\/g, '\\'))
  try { const o = JSON.parse(s), f = o.file_matches?.[0]?.path ?? o.FileContent?.absolute_path ?? o.Content?.absolute_root_path; if (f) return baseName(f) } catch {}
  return ''
}
/// the file, pattern or command a step is about, even when the live engine only stored the bare tool name
export function stepDetail(i) {
  if (i?.file) return baseName(i.file)
  if (i?.sum && !BARE.test(i.sum)) return i.sum
  return fromOut(i?.out)
}
export function stepLabel(i) {
  const verb = VERB[i?.name] ?? i?.name ?? 'Step', what = stepDetail(i)
  return what ? verb + ' ' + what : verb
}
const planRow = i => i?.k === 'tool' && (i.name === 'Plan' || i.sum === 'todo_write' || i.sum === 'checklist')
/// the steps of this turn, the same list the chat used to show one row at a time
export function stepsFrom(items) {
  const list = items ?? [], you = list.findLastIndex(i => i.k === 'user')
  return list.slice(you + 1).filter(i => i.k === 'tool' && !planRow(i) && i.name !== 'Agent' && i.name !== 'Helper')
}
const stepState = (i, busy) => i.state === 'bad' ? 'bad' : i.state === 'run' && busy ? 'on' : 'done' /* a step that failed says so (it is not shown as done) */
const SHOWN = 40 /* the steps listed: the latest few dozen; a long turn says how many came before */
/// the whole block, or nothing when there is nothing left to show
export function checklist(c, open) {
  const t = planFrom(c, c.items), h = c.helpers ?? [], steps = stepsFrom(c.items), tn = t.filter(x => x.s === 'done').length, on = h.filter(x => x.s === 'on').length
  const tally = x => { const sub = x.sub ?? []; return sub.length ? { all: sub.length, done: x.s === 'on' ? sub.filter(y => y.s === 'done').length : sub.length } : { all: 1, done: x.s === 'on' ? 0 : 1 } } /* a helper counts by its own steps, so the bar moves as it works */
  const hs = h.map(tally), planAll = t.length + hs.reduce((a, x) => a + x.all, 0), planDone = tn + hs.reduce((a, x) => a + x.done, 0)
  const stepDone = steps.filter(i => stepState(i, c.busy) !== 'on').length
  const all = planAll || steps.length, done = planAll ? planDone : stepDone
  if (!all && !steps.length || planAll && planDone === planAll && !steps.some(i => i.state === 'run') && !c.busy) return null
  if (!planAll && steps.length && stepDone === steps.length && !c.busy) return null
  const busyH = h.find(x => x.s === 'on'), hstep = busyH && (busyH.sub ?? []).find(y => y.s === 'on')
  const now = steps.findLast(i => i.state === 'run') ?? steps.at(-1)
  const step = t.find(x => x.s === 'on') ?? (hstep ? { t: hstep.t } : null) ?? t.find(x => x.s === 'todo') ?? (now ? { t: stepLabel(now) } : null), working = on ? many(on, 'helper') + ' working' : ''
  const head = step?.t ?? (working || 'Finishing up'), count = planAll > 1 ? `${planDone} of ${planAll}` : steps.length > 1 ? `${steps.length} steps` : '' /* with no plan there is no end to count to: how many so far */
  const note = [count, head !== working ? working : ''].filter(Boolean).join(' · ')
  const pct = all ? done / all * 100 : 0, from = bars.get(c.id) ?? pct, bar = el('i', { style: `width:${from}%` }); bars.set(c.id, pct)
  if (from !== pct) requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = pct + '%' }))
  const plan = t.length || h.length ? el('ol', {}, t.map(x => el('li', { class: x.s + (x.s === 'on' && c.busy ? ' going' : '') }, x.t)), h.map(item)) : null
  const more = steps.length - SHOWN, work = steps.length ? el('ol', { class: 'steps' }, more > 0 ? el('li', { class: 'earlier' }, many(more, 'earlier step')) : null, steps.slice(-SHOWN).map(i => { const s = stepState(i, c.busy); return el('li', { class: s + (s === 'on' ? ' going' : ''), title: stepLabel(i) }, stepLabel(i)) })) : null
  return el('details', { class: 'plan todo', open: open || undefined },
    el('summary', {}, el('b', {}, head), note ? el('span', { class: 'muted' }, note) : null, planAll ? el('i', { class: 'bar' + (on || steps.some(i => i.state === 'run') ? ' live' : '') }, bar) : null) /* the bar fills toward the plan's end; steps alone have no end to fill toward */,
    long(c.id, el('div', { class: 'planbody' }, plan, work)))
}
// a list too long for its room stays where you scrolled it; until you do, the first helper still working is in view
function long(id, ol) {
  ol.onscroll = () => { if (!ol.dataset.set) kept.set(id, ol.scrollTop) }
  requestAnimationFrame(() => { if (ol.scrollHeight <= ol.clientHeight) return; const f = ol.querySelector('.hrow.on, li.going, li.on'), at = kept.get(id) ?? (f ? f.getBoundingClientRect().top - ol.getBoundingClientRect().top - 10 : 0)
    ol.dataset.set = 1; ol.scrollTop = at; requestAnimationFrame(() => delete ol.dataset.set) })
  return ol }
