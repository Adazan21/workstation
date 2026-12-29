// Scheduled jobs of the chats that run here. Claude Code's own scheduler fires them, but only while the chat's process is open, so:
// a chat with jobs keeps its process, gets it back when the desktop starts, and a job that came due while nothing ran is not lost.
// What is scheduled is read from the conversation's own record; nothing here writes to it.
import fs from 'node:fs'
const MARKS = ['"nextFireAt"', '"CronCreate"', '"CronDelete"', '"turnOrigin":"scheduled"'].map(s => Buffer.from(s)), MONTH = 30 * 864e5, LATE = 10 * 60e3

/// one line of the record; `s` collects { pend, jobs }
export function take(s, line) {
  let j; try { j = JSON.parse(line) } catch { return } if (j.isSidechain) return
  const r = j.toolUseResult, c = j.message?.content
  if (j.type === 'user' && r?.id && r.nextFireAt) { const text = s.pend[c?.[0]?.tool_use_id]; if (text) s.jobs[r.id] = { id: r.id, text, at: Math.round(r.nextFireAt), every: !!r.recurring, made: Date.parse(j.timestamp) || 0 }; return }
  if (j.type === 'user' && j.turnOrigin === 'scheduled') { const w = typeof c === 'string' ? c : (c ?? []).map(x => x.text ?? '').join(''), t = Date.parse(j.timestamp) || 0
    const k = Object.values(s.jobs).filter(x => !x.every && x.text === w && x.made <= t).sort((a, b) => a.at - b.at)[0]; if (k) delete s.jobs[k.id]; return }
  if (j.type === 'assistant' && Array.isArray(c)) for (const x of c) if (x.type === 'tool_use') { if (x.name === 'CronCreate') s.pend[x.id] = String(x.input?.prompt ?? ''); if (x.name === 'CronDelete') delete s.jobs[x.input?.id] }
}
/// reads what was added since last time; a record can be hundreds of megabytes, so never at once and never blocking
export async function read(f, s = { at: 0, pend: {}, jobs: {} }) {
  const h = await fs.promises.open(f, 'r'); try {
    let rest = Buffer.alloc(0), at = s.at; const buf = Buffer.alloc(4 << 20)
    for (;;) { const { bytesRead: n } = await h.read(buf, 0, buf.length, at); if (!n) break; at += n; const b = rest.length ? Buffer.concat([rest, buf.subarray(0, n)]) : Buffer.from(buf.subarray(0, n)), end = b.lastIndexOf(10) + 1
      if (end) { const b2 = b.subarray(0, end), spots = new Set(); for (const m of MARKS) for (let i = b2.indexOf(m); i >= 0; i = b2.indexOf(m, i + m.length)) spots.add(b2.lastIndexOf(10, i) + 1); for (const p of [...spots].sort((x, y) => x - y)) take(s, b2.subarray(p, b2.indexOf(10, p)).toString('utf8')); s.at += end } rest = b.subarray(end) }
  } finally { await h.close() } return s
}
/// still to come, and those that came due without running since the chat lives here
export const coming = (s, now = Date.now()) => Object.values(s.jobs).filter(x => x.every ? now - x.made < MONTH : x.at > now)
export const overdue = (s, since, now = Date.now()) => Object.values(s.jobs).filter(x => !x.every && x.at >= since && x.at < now - 120e3)

/// was the chat itself used after a moment? Its own record in Claude's files is the truth, with the desktop's last activity as a second sign
export function activeSince(c, file, at) { let t = 0; try { t = fs.statSync(file).mtimeMs } catch {} return Math.max(t, c.at ?? 0) > at + 60e3 }
/// o: chats(), record(session), inApp(chat), live(chat) -> its process or null, start(chat), end(chat), late(chat, job, ask), save()
export function keeper(o, { every = 20e3, twice = 35e3 } = {}) {
  const seen = new Map(), doubt = new Map(), known = c => seen.get(c.session)
  async function look(c) { const f = c.session && o.record(c.session); if (!f) return null; let k = known(c); if (!k) seen.set(c.session, k = { s: undefined, run: Promise.resolve() })
    k.run = k.run.then(async () => { k.s = await read(f, k.s) }).catch(() => {}); await k.run; if (!k.s) return null; const n = coming(k.s).length; if ((c.jobs ?? 0) !== n) { c.jobs = n || undefined; if (n) c.jobsFrom ??= Date.now(); o.save(c) } return k.s }
  let going = false
  async function tick() { if (going) return; going = true; try { for (const c of o.chats()) { if (c.see || c.fork || c.noJobs || !c.session || !c.jobs && !c.jobsFrom) continue
    if (o.inApp(c)) { if (o.live(c) && !c.busy) o.end(c); c.jobsFrom = Date.now(); doubt.clear(); continue } // open in the Claude app again, which fires them itself: never both
    if (c.busy) continue; const s = await look(c); if (!s || c.busy) continue
    if (c.jobs && !o.live(c)) o.start(c)
    const now = Date.now(); for (const j of overdue(s, c.jobsFrom ?? now, now)) { if ((c.jobsLate ??= []).includes(j.id)) continue; const t = doubt.get(j.id); if (!t) { doubt.set(j.id, now); continue } if (now - t < twice) continue // after sleep the scheduler gets its chance first
      doubt.delete(j.id); c.jobsLate = [...c.jobsLate, j.id].slice(-60); o.save(c); if (activeSince(c, o.record(c.session), j.at)) continue /* the chat was used after the job was due: it is not sent again */
      o.late(c, j, now - j.at > LATE); if (c.busy) break }
  } } finally { going = false } }
  const timer = setInterval(() => tick().catch(e => console.error('jobs', e)), every); timer.unref?.()
  return { look, tick, stop: () => clearInterval(timer), due: (c, now = Date.now()) => { const s = known(c)?.s; return s ? Object.values(s.jobs).filter(x => x.every || Math.abs(x.at - now) < 20 * 60e3).sort((a, b) => a.every - b.every || a.at - b.at)[0] : null } }
}
export const lateText = j => `[Scheduled job, not typed by the person. It was due ${new Date(j.at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })} and did not run then. Check first whether it is still needed.]\n\n${j.text}`
