// The pace keeper: steers the desktop's own chats so each five-hour session ends close to full, and never past what the week allows.
// It only ever changes what the desktop itself runs: the effort of its own working chats (never one you set by hand), how readily they bring in helpers,
// and, in the last hour of a session with room left, the start of the next task from your spare-time list as a new chat. Never a scheduled job, never a message into a conversation you have.
// Whatever you said yourself wins: a chat where you set the effort by hand, or talked about agents, helpers or effort, is left exactly as you said.
export const STEPS = ['low', 'medium', 'high', 'xhigh', 'max'], CEIL = 'xhigh', NAMES = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' }
export const HELPERS = ['no new helpers', 'helpers as usual', 'helpers encouraged', 'parallel helpers encouraged']
const H = 36e5, MIN = 60e3, GAP = 10 * MIN /* one effort step at a time, so each can show in the pace first */
/// no effort chosen is Claude's own default, which is high
export const rank = e => STEPS.indexOf(STEPS.includes(e) ? e : 'high')
export const RULE = 'This is usage guidance only: if the person has asked for a specific number of helpers or agents, for no helpers, for you to do it yourself, or for a particular effort, follow the person exactly and ignore this guidance.'
/// what a chat is told about helpers at each level; level 1 is the usual, so nothing is added
export function helperLine(level) {
  if (level == null || level === 1) return ''
  const w = level <= 0 ? 'The person\'s Claude plan is close to its limit for this session. Do the work yourself in this conversation and do not start new helpers or subagents (the Agent tool, or ask_helper if you have it).'
    : level === 2 ? 'The person\'s Claude plan has room to spare this session. When part of the work can be done on its own (looking something up, checking, a separate change), hand it to a helper (the Agent tool, or ask_helper if you have it) rather than doing everything in turn.'
    : 'The person\'s Claude plan has plenty of room left this session that would otherwise go unused. Split the work into independent pieces and run several helpers (the Agent tool, or ask_helper if you have it) in parallel, and use them freely to look things up, check and review. Still keep to what was asked.'
  return 'From the desktop\'s pace keeper: ' + w + ' ' + RULE
}
/// the person said something about agents, helpers or effort in this chat: that wins, so the chat is left alone
export const SAID = /\b(sub-?agents?|agents?|helpers?|parallel|yourself|effort|ultrathink|think (hard|harder|longer))\b/i
export const saidSo = c => (c.items ?? []).some(i => i.k === 'user' && SAID.test(i.text ?? ''))
const fam = m => /opus|sonnet|haiku|fable/i.exec(String(m ?? ''))?.[0]
const clockOf = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
// How many points of a week one point of this session costs, from the readings kept since the session began. Null until it has moved enough to tell.
export function rate(hist, s, w) {
  const by = k => hist.filter(h => h[1] === k).sort((a, b) => a[0] - b[0]), fh = by('five_hour').filter(h => h[3] === s.resets); if (fh.length < 2) return null
  const a = fh[0], b = fh.at(-1); if (b[2] - a[2] < 5) return null
  const wk = by(w.key).filter(h => h[3] === w.resets), wa = wk.findLast(h => h[0] <= a[0] + 2 * MIN) ?? wk[0], wb = wk.findLast(h => h[0] <= b[0] + 2 * MIN); if (!wa || !wb || wb[0] <= wa[0]) return null
  const d = (wb[2] - wa[2]) / (b[2] - a[2]); return d >= 0 ? Math.min(1, Math.max(0.02, d)) : null
}
/// the session's target, where it is heading, and the mode. list: the plan's limits as the engine tells them ({ key, name, pct, resets, span, pace (%/h), full })
export function judge({ list = [], now = Date.now(), hist = [], model = '', ratio = 0.12, was = '', clock = clockOf }) {
  const s = list.find(x => x.key === 'five_hour')
  if (!s || !(s.resets > now) || !Number.isFinite(s.pct)) return { mode: 'steady', level: 1, known: false, why: s ? 'A new session starts with your next message. Waiting for its numbers.' : 'Waiting for your plan\'s numbers.' }
  const left = (s.resets - now) / H, gone = (now - (s.resets - (s.span || 5 * H))) / H, speed = Number.isFinite(s.pace) ? s.pace : gone >= 1 / 3 ? s.pct / gone : null
  if (speed == null) return { mode: 'steady', level: 1, known: false, pct: s.pct, resets: s.resets, why: 'Too early in this session to tell its pace.' }
  const projected = s.pct + speed * left, f = fam(model), learned = []
  // the weeks this session counts toward: the whole week, and the week of the model that leads here
  const weeks = list.filter(w => w.span > 864e5 && w.resets > now && Number.isFinite(w.pct) && (w.key === 'seven_day' || f && new RegExp(f, 'i').test(w.key + ' ' + (w.name ?? ''))))
  let allowed = Infinity, over = null
  for (const w of weeks) { const wp = Number.isFinite(w.pace) ? w.pct + w.pace * (w.resets - now) / H : w.pct, r = rate(hist, s, w); if (r != null) learned.push(r)
    const a = (100 - wp) / (r ?? ratio); if (a < allowed) allowed = a; if (wp >= 100 || w.full != null || w.pct >= 100) over ??= w }
  const target = Math.round(Math.max(s.pct, Math.min(100, projected + allowed))), room = target - projected
  const mode = projected > (was === 'slow' ? 95 : 100) || over || projected > target + 5 ? 'slow' : room >= (was === 'spare' ? 10 : 15) ? 'spare' : 'steady'
  const level = mode === 'slow' ? 0 : mode === 'steady' ? 1 : room >= 35 ? 3 : 2, p = Math.round(Math.min(projected, 999))
  const why = over ? `${over.name ?? 'This week'} is running ahead of its pace, so this session eases off.`
    : projected > 100 && speed > 0 ? `On pace to run out at ${clock(now + (100 - s.pct) / speed * H)}, before this session resets at ${clock(s.resets)}.`
    : `On pace for ${p}% of this session.` + (target < 100 ? ` This week allows about ${target}%.` : '')
  return { mode, level, known: true, target, projected: p, room: Math.round(room), pct: s.pct, resets: s.resets, why, rate: learned.length ? Math.max(...learned) : null }
}

/// o: say, load, store, now(), prefs(), chats() -> the desktop's chats, own(c) -> one of the desktop's own Claude chats that may be steered (never a scheduled job's, never one from the Claude app),
/// quiet() -> none of your own chats is working, start(item) -> the new chat's id or null, setEffort(c, effort), drop(key) -> takes a started item off the list,
/// refresh() -> asks for fresh numbers, model() -> the leading model, hist() -> the limits' kept readings
export function paceKeeper(o) {
  const now = () => o.now?.() ?? Date.now(), st = { ratio: 0.12, lastStart: 0, ...o.load?.('pace.json', {}) }, clock = o.clock ?? clockOf
  let list = [], at = 0, last = null, told = ''
  const prefs = () => o.prefs() ?? {}, on = () => prefs().paceKeeper === true
  const top = () => Math.min(rank(CEIL), STEPS.includes(prefs().paceMax) ? rank(prefs().paceMax) : rank(CEIL)) /* never above Extra high, nor above what you chose */
  const steer = c => o.own(c) && !c.effortOwn && !saidSo(c)
  const levelFor = c => on() && last && o.own(c) && !saidSo(c) ? last.level : 1
  function tick() {
    const t = now(), j = judge({ list, now: t, hist: o.hist?.() ?? [], model: o.model?.() ?? '', ratio: st.ratio, was: last?.mode, clock })
    if (j.rate != null && Math.abs(j.rate - st.ratio) > 0.005) { st.ratio = Math.round((st.ratio * 0.7 + j.rate * 0.3) * 1000) / 1000; o.store?.('pace.json', st) }
    last = j; const chats = [...o.chats()], running = chats.find(c => c.spare && (c.busy || c.tasks)), items = (prefs().spare ?? []).filter(x => x && String(x.text ?? '').trim())
    let next = ''
    if (!on()) { for (const c of chats) if (c.paceFrom !== undefined) { if (!c.effortOwn) o.setEffort(c, c.paceFrom || undefined); delete c.paceFrom } next = 'The pace keeper is off.' } /* switched off: your own effort back */
    else {
      if (j.known && t - at > 10 * MIN && (j.resets - t < 75 * MIN || j.mode !== 'steady')) o.refresh?.()
      // effort, one step at a time, only on the desktop's own chats that are working
      if (j.mode !== 'steady') for (const c of chats) { if (!c.busy || !steer(c) || t - (c.paceAt ?? 0) < GAP) continue
        const r = rank(c.effort), want = j.mode === 'spare' ? (r >= top() ? r : r + 1) : Math.max(0, r - 1); if (want === r) continue
        if (c.paceFrom === undefined) c.paceFrom = c.effort ?? ''; c.paceAt = t; o.setEffort(c, STEPS[want]) }
      // the spare-time list, one task at a time
      const left = j.known ? (j.resets - t) / MIN : 0
      if (o.hold?.()) next = o.hold() /* the spare-time list is being checked: nothing starts until it is done */
      else if (running) next = 'Spare-time task running: ' + (running.title ?? 'a task') + '.'
      else if (j.mode !== 'spare' || !items.length) next = !items.length && j.mode === 'spare' ? 'Add tasks to your spare-time list in Settings to use the rest.' : ''
      else if (left > 60) next = `Starting your next spare-time task at ${clock(j.resets - 60 * MIN)}.`
      else if (left < 10) next = 'Too close to the reset to start a spare-time task.'
      else if (j.room < 15) next = 'Not enough room left to start a spare-time task.'
      else if (!o.quiet()) next = 'Starting your next spare-time task once your chats are quiet.'
      else if (t - st.lastStart < 3 * MIN) next = ''
      else { const x = items[0], id = o.start(x); if (id) { st.lastStart = t; o.store?.('pace.json', st); o.drop?.(x.key); next = 'Started your spare-time task: ' + String(x.text).trim().slice(0, 80) + '.' } else next = 'Your next spare-time task could not start (is its folder still there?).' }
    }
    const lv = on() ? j.level : 1, line = !on() ? 'Pace keeper off' : j.mode === 'spare' ? `Spare usage: ${NAMES[STEPS[top()]]}, ${HELPERS[lv]}` : j.mode === 'slow' ? `Slow down: lower effort, ${HELPERS[lv]}` : 'Steady: effort as set, helpers as usual'
    const m = { t: 'pace', on: on(), mode: j.mode, name: { spare: 'Spare', steady: 'Steady', slow: 'Slow down' }[j.mode], known: j.known, target: j.target ?? null, projected: j.projected ?? null, pct: j.pct ?? null, resets: j.resets ?? null, room: j.room ?? null,
      level: lv, helpers: HELPERS[lv], effort: on() && j.mode === 'spare' ? STEPS[top()] : null, line, why: j.why, next, running: running ? { id: running.id, title: running.title } : null, waiting: items.length }
    const k = JSON.stringify(m); if (k !== told) { told = k; o.say(m) } return m
  }
  return { tick, levelFor, heard(m) { if (Array.isArray(m?.list)) { list = m.list; at = m.at ?? now() } return tick() }, tell() { told = ''; return tick() }, view: () => last }
}
