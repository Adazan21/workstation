// How much of your Codex plan is used: the last figure Codex wrote into its own session records (~/.codex/sessions). Asking Codex costs nothing;
// only the ends of the newest few records are read, and nothing of what was said in them leaves this file.
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'

let cached = null, asking = null
const live = (best, now) => ({ at: best.at, list: best.list.filter(x => x.resets > now) })
// plain names, as Claude's are: "Codex five hours", "Codex this week"
const nameOf = min => min === 10080 ? 'this week' : min === 300 ? 'five hours' : min === 1440 ? 'today' : min % 60 ? min + ' minutes' : min / 60 + ' hours'

export function codexLimits(home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), now = Date.now()) {
  if (asking) return asking /* one look at a time, however often the screen asks */
  asking = look(home, now).finally(() => { asking = null })
  return asking
}
async function look(home, now) {
  const files = []
  for (let day = 0; day <= 7; day++) {
    const d = new Date(now - day * 86400000)
    const dir = path.join(home, 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'))
    for (const name of await fs.readdir(dir).catch(() => [])) {
      if (!/^rollout-.*\.jsonl$/.test(name)) continue
      const file = path.join(dir, name), stat = await fs.stat(file).catch(() => null)
      if (stat) files.push({ file, size: stat.size, mtimeMs: stat.mtimeMs })
    }
  }
  const recent = files.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, 8), signature = JSON.stringify(recent)
  if (cached?.signature === signature && now >= cached.at && now - cached.at < 60000) return live(cached.best, now)
  let best = { at: 0, list: [] }
  for (const { file, size, mtimeMs } of recent) {
    if (mtimeMs < best.at) break /* the rest are older than the figure already found */
    let handle
    try {
      handle = await fs.open(file, 'r')
      const buf = Buffer.alloc(Math.min(size, 512 * 1024))
      await handle.read(buf, 0, buf.length, size - buf.length)
      for (const line of buf.toString().split('\n').reverse()) {
        if (!line.includes('"rate_limits"')) continue
        let event
        try { event = JSON.parse(line) } catch { continue }
        const r = event.payload?.rate_limits, at = Date.parse(event.timestamp)
        if (event.payload?.type !== 'token_count' || !r || (r.limit_id && r.limit_id !== 'codex') || !(at > best.at)) continue
        const list = []
        for (const key of ['primary', 'secondary']) {
          const w = r[key], resets = w?.resets_at > 0 ? w.resets_at * 1000 : w?.resets_in_seconds > 0 ? at + w.resets_in_seconds * 1000 : 0 /* older Codex said how long until the reset */
          if (!Number.isFinite(w?.used_percent) || !(w.window_minutes > 0) || !(resets > now)) continue
          list.push({ key: 'codex_' + key, name: 'Codex ' + nameOf(w.window_minutes), pct: w.used_percent, span: w.window_minutes * 60000, resets })
        }
        best = { at, list }
        break
      }
    } catch { /* a record may have moved */ } finally { await handle?.close() }
  }
  if (best.at) cached = { signature, at: now, best }
  return live(best, now)
}
