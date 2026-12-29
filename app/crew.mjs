// The helpers in a chat's checklist: one row for each helper the lead sends, kept in c.helpers and apart from the plan in c.todo (a TodoWrite replaces that whole).
// A row is { id, t, s, n, bg, task, by, sub }: the call that sent it, what it is doing, 'on' | 'done' | 'stopped' | 'bad', the turn it began in, true once it
// works in the background, its task id in Claude Code, the AI it is when it comes from the team (ask_helper), and its own short todo list.
// A helper in the foreground ends with its tool result. One in the background only starts with it ("Async agent launched"), and ends when Claude Code's
// task_notification (or task_updated) says completed, failed or stopped. Rows of running helpers outlive a turn; finished ones go the way a plan does: at the
// next turn, unless they began in the turn just ended and others still run. Never saved (chats.json leaves them out): when Claude Code closes, its helpers stop.
const ROWS = 20, SUBS = 12
const short = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
const words = c => typeof c === 'string' ? c : Array.isArray(c) ? c.filter(x => x?.type === 'text').map(x => x.text).join('\n') : ''
const END = { completed: 'done', failed: 'bad', stopped: 'stopped', killed: 'stopped' }
const LAUNCHED = /^\s*async agent launched/i, SUBPLAN = /^(TodoWrite|TaskCreate|TaskUpdate)$/
const st = s => ({ in_progress: 'on', completed: 'done' })[s] ?? 'todo'
const row = (c, id) => id ? c.helpers?.find(x => x.id === id) : undefined
const mine = new WeakMap() /* a Claude Code process -> the rows it started, for when it closes */
const ofTask = (c, e) => (e.task_id && c.helpers?.find(x => x.task === e.task_id)) || row(c, e.tool_use_id)
// what it is doing: its short description, or the first sentence of what it was asked
export const what = i => short(i?.description || String(i?.prompt ?? '').split(/(?<=[.!?])\s|\n/)[0], 90) || 'Helping'

function add(c, r) { const h = c.helpers ??= []; h.push(r); while (h.length > ROWS) { const k = h.findIndex(x => x.s !== 'on'); h.splice(k < 0 ? 0 : k, 1) } return r } /* full: the oldest finished one goes first */

// its own todo list: TodoWrite gives the whole list, TaskCreate adds one, TaskUpdate changes one by the number its TaskCreate was given back
export function subNext(t, b) { const i = b.input ?? {}
  if (b.name === 'TodoWrite') t = (i.todos ?? []).map(x => ({ t: short(x.content, 100), s: st(x.status) }))
  else if (b.name === 'TaskCreate') t = [...(t.length && t.every(x => x.s === 'done') ? [] : t), { t: short(i.subject, 100), s: 'todo', by: b.id }]
  else if (b.name === 'TaskUpdate') t = t.filter(x => !(x.id === String(i.taskId) && i.status === 'deleted')).map(x => x.id === String(i.taskId) ? { ...x, t: i.subject ? short(i.subject, 100) : x.t, s: i.status ? st(i.status) : x.s } : x)
  else return t
  while (t.length > SUBS) { const k = t.findIndex(x => x.s === 'done'); t.splice(k < 0 ? t.length - 1 : k, 1) } /* too long: the oldest done ones go, else the last ones */
  return t }

// One event from the lead's Claude Code (stream-json). True when the rows changed, so the chat's meta goes out again.
export function heard(c, e, l) {
  if (e.type === 'system') {
    if (e.subtype === 'task_started' && e.task_type === 'local_agent') { const r = row(c, e.tool_use_id) ?? (e.task_id && c.helpers?.find(x => x.task === e.task_id)); if (!r) return false; r.task = e.task_id; if (e.is_backgrounded) r.bg = true; r.s = 'on'; return true } /* by its task id: a finished one sent another message works again */
    if (e.subtype === 'task_notification' || e.subtype === 'task_updated') { const s = END[e.subtype === 'task_updated' ? e.patch?.status : e.status], r = s && ofTask(c, e); if (!r || r.s === s) return false; r.s = s; return true }
    return false }
  if (e.type === 'assistant' && Array.isArray(e.message?.content)) { let hit = false
    for (const b of e.message.content) { if (b?.type !== 'tool_use') continue
      if (!e.parent_tool_use_id) { if (b.name === 'Agent' && !row(c, b.id)) { add(c, { id: b.id, t: what(b.input), s: 'on', n: c.turns ?? 0 }); if (l) (mine.get(l) ?? mine.set(l, new Set()).get(l)).add(b.id); hit = true } }
      else if (SUBPLAN.test(b.name)) { const r = row(c, e.parent_tool_use_id); if (r) { r.sub = subNext(r.sub ?? [], b); hit = true } } } /* a helper's own list; a helper's helper is just one of its steps */
    return hit }
  if (e.type === 'user' && Array.isArray(e.message?.content)) { let hit = false
    for (const b of e.message.content) { if (b?.type !== 'tool_result') continue
      if (e.parent_tool_use_id) { const x = row(c, e.parent_tool_use_id)?.sub?.find(x => x.by === b.tool_use_id), n = x && /#(\d+)/.exec(words(b.content)); if (n) { x.id = n[1]; delete x.by; hit = true } continue } /* the number a helper's TaskCreate was given */
      const r = row(c, b.tool_use_id); if (!r || r.s !== 'on') continue; const text = words(b.content)
      if (!b.is_error && (LAUNCHED.test(text) || e.tool_use_result?.status === 'async_launched' || r.bg)) { if (!r.bg) { r.bg = true; hit = true } continue } /* only launched: it works on in the background (a remote one is handed off and never heard of again: done) */
      r.s = !b.is_error ? 'done' : l?.stopped || /interrupted/i.test(text) ? 'stopped' : 'bad'; hit = true }
    return hit }
  return false }

// a new turn (c.turns already counts it): running helpers stay, and those that finished in the turn just ended while others still run
export function turn(c) { if (!c.helpers) return; const h = c.helpers.filter(x => x.s === 'on' || x.n === (c.turns ?? 0) - 1); c.helpers = h.some(x => x.s === 'on') ? h : undefined }
// a Claude Code process closed: the helpers it ran stop with it (one that took its place keeps its own)
export function over(c, l) { const ids = mine.get(l); let n = 0; for (const x of c.helpers ?? []) if (x.s === 'on' && ids?.has(x.id)) { x.s = 'stopped'; n++ } return n > 0 }
// a helper from the team (ask_helper), which this desktop runs itself
export const begin = (c, task, by) => add(c, { id: 'team-' + Math.random().toString(36).slice(2, 10), t: short(task, 90) || 'Helping', s: 'on', n: c.turns ?? 0, by })
export function end(r, s) { if (!r || r.s !== 'on') return false; r.s = s; return true }
