// How much of your Grok plan is used, as Grok Build itself reports it (grok usage --json). Asking sends no message and uses no tokens.
import { execFile } from 'node:child_process'
import { findGrok } from './models.mjs'

const DAY = 864e5, WEEK = 7 * DAY
let cached = null, asking = null
const ask = (exe, args) => new Promise(r => execFile(exe, args, { timeout: 15000, windowsHide: true, maxBuffer: 1e6 }, (e, out) => r(e ? null : String(out))))
const live = (best, now) => ({ at: best.at, list: best.list.filter(x => x.resets > now) })

// The window the plan counts in: a week unless Grok says otherwise. A month is the real length of the month that ends at the reset.
function windowOf(period, resets) {
  const p = String(period ?? 'weekly').toLowerCase()
  if (/week/.test(p)) return { key: 'week', name: 'this week', span: WEEK }
  if (/day|daily/.test(p)) return { key: 'day', name: 'today', span: DAY }
  if (/month/.test(p)) { const d = new Date(resets); d.setMonth(d.getMonth() - 1); return { key: 'month', name: 'this month', span: resets - +d } }
  const h = /(\d+)\s*h/.exec(p); if (h) return { key: h[1] + 'h', name: h[1] + ' hours', span: +h[1] * 36e5 }
  return { key: p.replace(/[^a-z0-9]+/g, '_') || 'plan', name: p, span: WEEK }
}

export function grokPlan(j, now = Date.now()) {
  if (!j || j.status !== 'ok' || !Number.isFinite(j.usedPercent)) return { at: 0, list: [] }
  const resets = Date.parse(j.resetsAt)
  if (!(resets > now)) return { at: now, list: [] }
  const w = windowOf(j.period, resets)
  return { at: now, list: [{ key: 'grok_' + w.key, name: 'Grok ' + w.name, pct: j.usedPercent, span: w.span, resets }] }
}

// A fresh answer is kept for a minute. No answer (signed out, or Grok's background service is not running) is not asked again for five minutes,
// and a failed look after a good one keeps the good figure on screen and tries again in twenty seconds.
export async function grokLimits(opts = {}) {
  const now = opts.now ?? Date.now()
  const grok = opts.grok === undefined ? findGrok() : opts.grok
  if (!grok?.exe) return { at: 0, list: [] }
  if (cached && now >= cached.at && now - cached.at < (cached.best.list.length ? 60e3 : 5 * 60e3)) return live(cached.best, now)
  if (asking) return asking /* one question at a time, however often the screen asks */
  const run = opts.run ?? ask
  asking = (async () => {
    let j = null
    try { j = JSON.parse(String(await run(grok.exe, [...(grok.pre ?? []), 'usage', '--json']) ?? '').trim()) } catch {}
    const best = grokPlan(j, now), had = cached?.best.list.some(x => x.resets > now)
    cached = best.list.length || !had ? { at: now, best } : { best: cached.best, at: now - 40e3 }
    return live(cached.best, now)
  })().finally(() => { asking = null })
  return asking
}
