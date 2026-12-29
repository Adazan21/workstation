// When Claude stops because a usage limit was reached, the chat carries on by itself once the limit resets.
// limitHit(text) says whether an error is a usage limit; resetAt(text, now, heard) finds when it resets:
// from the time in the message ("resets 3:40pm (America/Regina)", "resets Thu 1:17 PM"), else from the limits Claude last reported.
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
export const limitHit = text => /\b(hit your|reached your|usage limit|limit reached|out of (extra )?usage)\b/i.test(String(text ?? '')) && /limit/i.test(String(text ?? ''))
export function resetAt(text, now = Date.now(), heard = null) {
  const m = /reset[s]?\s+(?:at\s+|on\s+)?(?:(sun|mon|tue|wed|thu|fri|sat)[a-z]*,?\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(String(text ?? ''))
  if (m) {
    let h = +m[2] % 24; const min = +(m[3] ?? 0), ap = m[4]?.toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0
    const d = new Date(now); d.setSeconds(0, 0); d.setHours(h, min)
    if (m[1]) { const want = DAYS.indexOf(m[1].toLowerCase()); let add = (want - d.getDay() + 7) % 7; if (add === 0 && d.getTime() <= now) add = 7; d.setDate(d.getDate() + add) }
    else if (d.getTime() <= now - 5 * 60e3) d.setDate(d.getDate() + 1)
    return d.getTime()
  }
  const later = (heard ?? []).filter(t => t > now).sort((a, b) => a - b)
  return later[0] ?? null
}
