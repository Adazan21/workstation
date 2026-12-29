// Counts tokens from Claude Code's own records. Each message is counted once, however often it is written down or copied into another conversation.
import { price, plain } from './prices.mjs'
const DAY = 86400e3
export const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const zero = () => [0, 0, 0, 0, 0, 0] // read fresh, kept, read again, written, dollars, messages
const sum = (a, m) => { a[0] += m[3]; a[1] += m[4]; a[2] += m[5]; a[3] += m[6]; a[4] += m[7] ?? 0; a[5]++; return a }
const join = (a, b) => { for (let i = 0; i < 6; i++) a[i] += b[i]; return a }
const say = a => ({ in: a[0], kept: a[1], again: a[2], out: a[3], usd: Math.round(a[4] * 1e4) / 1e4, n: a[5] })
export const fresh = () => ({ msgs: {}, days: {}, life: {}, ctx: {}, from: 0 }) // msgs: id -> [minute, conversation, model, fresh, kept, again, written, dollars]; older ones are folded into days and life

export function tokens(box) { // box is kept on disk by the collector
  let edge = null
  return {
    take(j, folder) {
      const u = j.message?.usage, id = j.message?.id, t = Date.parse(j.timestamp), model = plain(j.message?.model); if (!u || !id || !t || !/^(fable|mythos|opus|sonnet|haiku)/.test(model)) return false
      if (t < box.from) return false // already folded in; a copy of an old conversation adds nothing
      const w1 = u.cache_creation?.ephemeral_1h_input_tokens ?? 0, w5 = Math.max(0, (u.cache_creation_input_tokens ?? 0) - w1), c = { in: u.input_tokens ?? 0, w5, w1, r: u.cache_read_input_tokens ?? 0, out: u.output_tokens ?? 0 }, old = box.msgs[id]
      if (old && c.out <= old[6]) return false
      box.msgs[id] = [Math.floor(t / 6e4), old?.[1] ?? folder, model, c.in, w5 + w1, c.r, c.out, price(model, c, u.speed === 'fast'), t]; if (!j.isSidechain && !(box.ctx[folder]?.[0] > t)) box.ctx[folder] = [t, c.in + w5 + w1 + c.r + c.out]; return true
    },
    // Older than eight days: into the totals, for good.
    fold(now = Date.now()) {
      const d = new Date(now - 8 * DAY); d.setHours(0, 0, 0, 0); const cut = +d; if (cut === box.from) return
      for (const id in box.msgs) { const m = box.msgs[id]; if (m[0] * 6e4 >= cut) continue; sum((box.days[dayKey(m[0] * 6e4)] ??= zero()), m); sum((box.life[m[1]] ??= zero()), m); delete box.msgs[id] }
      box.from = cut; const old = dayKey(now - 120 * DAY); for (const k in box.days) if (k < old) delete box.days[k]
    },
    // Everything the desktop shows about tokens. `names` picks which conversations get their own totals.
    tell(names = [], now = Date.now(), since = {}) { // `since` says when a conversation began its present answer
      const mid = new Date(now); mid.setHours(0, 0, 0, 0); const day0 = +mid, week = Array.from({ length: 7 }, (_, i) => { const d = new Date(day0); d.setDate(d.getDate() - 6 + i); return +d })
      const hours = week.map(() => Array(48).fill(0)), by = {}, today = zero(), all = zero(), chats = {}, days = {}, m0 = now / 6e4, recent = {}, turn = {}, was = zero(), life = {}, want = new Set(names); let rate = 0
      for (const k in box.days) days[k] = [...box.days[k]]; for (const k of want) if (box.life[k]) life[k] = [...box.life[k]]
      for (const id in box.msgs) { const m = box.msgs[id], t = m[0] * 6e4, k = dayKey(t); sum(days[k] ??= zero(), m); if (want.has(m[1])) sum(life[m[1]] ??= zero(), m)
        for (let i = 6; i >= 0; i--) if (t >= week[i]) { const d = new Date(t); hours[i][d.getHours() * 2 + (d.getMinutes() >= 30)] += m[6]; sum(all, m); break }
        if (t >= day0) { sum(today, m); sum(by[m[2]] ??= zero(), m); sum(chats[m[1]] ??= zero(), m) } else if (t >= day0 - DAY && t < now - DAY) sum(was, m)
        if ((m[8] ?? t) >= (since[m[1]] ?? Infinity)) turn[m[1]] = (turn[m[1]] ?? 0) + m[6]; if (m[0] > m0 - 10) rate += m[6]; if (m[0] > m0 - 4) recent[id] = m[6] }
      const map = (o, f = say) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]))
      return { k: 'tok', at: now, today: say(today), was: say(was), week: say(all), rate: Math.round(rate / 10), by: map(by), chats: map(chats), life: map(life), ctx: Object.fromEntries([...want].filter(k => box.ctx[k]).map(k => [k, box.ctx[k][1]])), hours, days: Object.entries(days).sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-35).map(([day, a]) => ({ day, out: a[3], usd: Math.round(a[4] * 100) / 100 })), recent, turn }
    },
  }
}
