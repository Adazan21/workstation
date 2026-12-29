// Carrying on after a usage limit: which errors count, and when the limit resets.   node tests/carry-test.mjs
import { limitHit, resetAt } from '../app/carry.mjs'
let good = 0, bad = 0; const is = (n, ok) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n) }
const now = new Date('2026-12-26T14:05:00').getTime(), hm = t => { const d = new Date(t); return d.getDay() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0') }
is('a five-hour limit counts', limitHit('You\u2019ve hit your 5-hour limit \u00b7 resets 3:40pm (America/Regina)'))
is('an ordinary error does not', !limitHit('Claude could not finish that.') && !limitHit('API Error: 500'))
is('reads 3:40pm today', hm(resetAt('You\u2019ve hit your 5-hour limit \u00b7 resets 3:40pm (America/Regina)', now)) === '6 15:40')
is('reads a weekday', hm(resetAt('You\'ve hit your weekly limit \u00b7 resets Thu 1:17 PM', now)) === '4 13:17')
is('a time already past means tomorrow', hm(resetAt('You\'ve hit your limit \u00b7 resets 1am', now)) === '0 1:00')
is('falls back to what Claude last reported', resetAt('You hit your limit', now, [now - 1, now + 36e5]) === now + 36e5)
is('nothing known, no guess', resetAt('You hit your limit', now) === null)
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
