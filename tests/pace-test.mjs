// The pace keeper's choices, with made-up limits and stand-in chats; nothing is started.   node tests/pace-test.mjs
import { judge, paceKeeper, helperLine, RULE, STEPS, saidSo } from '../app/pace.mjs'
let good = 0, bad = 0; const is = (n, ok) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n) }
const H = 36e5, M = 60e3, T = Date.UTC(2026, 11, 26, 15)
const fh = (pct, leftMin, pace) => ({ key: 'five_hour', name: 'Five hours', pct, resets: T + leftMin * M, span: 5 * H, ...(pace == null ? {} : { pace }) })
const wk = (pct, pace, key = 'seven_day', name = 'This week', full = null) => ({ key, name, pct, resets: T + 3 * 864e5, span: 7 * 864e5, pace, full })

// ---- the three modes
let j = judge({ list: [fh(30, 50, 5), wk(20, 0.1)], now: T })
is('little used near the end: spare, aiming for the full session', j.mode === 'spare' && j.target === 100 && j.projected === 34 && j.level === 3)
j = judge({ list: [fh(80, 60, 40), wk(20, 0.1)], now: T }); is('running out before the reset: slow down, no new helpers', j.mode === 'slow' && j.level === 0 && /run out/.test(j.why))
j = judge({ list: [fh(75, 90, 10), wk(20, 0.1)], now: T }); is('heading for about 90%: steady', j.mode === 'steady' && j.level === 1 && j.projected === 90)
j = judge({ list: [fh(60, 60, 10), wk(20, 0.1)], now: T }); is('moderate room: spare with helpers encouraged (level 2)', j.mode === 'spare' && j.level === 2)
is('a spare session stays spare a little longer (no flapping)', judge({ list: [fh(76, 60, 12), wk(20, 0.1)], now: T, was: 'spare' }).mode === 'spare' && judge({ list: [fh(76, 60, 12), wk(20, 0.1)], now: T }).mode === 'steady')
// ---- the week caps the session
const wp = (pct, pace) => pct + pace * 72 /* its projection at reset, 72 hours away */
j = judge({ list: [fh(30, 50, 5), wk(90, 7 / 72)], now: T, ratio: 0.12 }); is('a nearly full week caps the target (3 weekly points = 25 session points)', wp(90, 7 / 72) === 97 && j.target === 59 && j.mode === 'spare' && /This week allows about 59%/.test(j.why))
j = judge({ list: [fh(30, 50, 5), wk(80, 25 / 72)], now: T }); is('a week heading past 100%: slow down', j.mode === 'slow' && /ahead of its pace/.test(j.why) && j.target === 30)
j = judge({ list: [fh(30, 50, 5), wk(50, 0.1, 'seven_day', 'This week', T + 864e5)], now: T }); is('a week that would run out before its reset: slow down', j.mode === 'slow')
j = judge({ list: [fh(30, 50, 5), wk(20, 0.1), wk(99.5, 0.2, 'week_opus', 'Opus this week')], now: T, model: 'opus' }); is('the leading model\'s own week counts', j.mode === 'slow')
j = judge({ list: [fh(30, 50, 5), wk(20, 0.1), wk(99.5, 0.2, 'week_opus', 'Opus this week')], now: T, model: 'sonnet' }); is('another model\'s week does not', j.mode === 'spare')
j = judge({ list: [fh(30, 50, 5), wk(97, 0)], now: T, hist: [[T - 60 * M, 'five_hour', 10, T + 50 * M], [T - 60 * M, 'seven_day', 95, T + 3 * 864e5], [T - M, 'five_hour', 30, T + 50 * M], [T - M, 'seven_day', 97, T + 3 * 864e5]] })
is('how much of the week a session point costs is learned from the readings', j.rate === 0.1 && j.target === 64)
is('no numbers, or a session that has reset: steady, nothing known', judge({ list: [], now: T }).known === false && judge({ list: [fh(40, -1, 5)], now: T }).mode === 'steady')

// ---- what the chats are told
is('the usual level adds nothing', helperLine(1) === '')
is('every other level says the person\'s own words win', [0, 2, 3].every(l => helperLine(l).includes(RULE)) && /follow the person exactly/.test(RULE) && /number of helpers or agents/.test(RULE) && /no helpers/.test(RULE) && /particular effort/.test(RULE))
is('slow down says not to start helpers; plenty says run them in parallel', /do not start new helpers/.test(helperLine(0)) && /in parallel/.test(helperLine(3)) && !/in parallel/.test(helperLine(2)))
is('a chat where you talked about agents or effort counts as yours', saidSo({ items: [{ k: 'user', text: 'use 4 agents for this' }] }) && saidSo({ items: [{ k: 'user', text: 'do it yourself' }] }) && saidSo({ items: [{ k: 'user', text: 'no helpers please' }] }) && !saidSo({ items: [{ k: 'user', text: 'fix the login page' }, { k: 'text', text: 'I could use agents' }] }))

// ---- the keeper itself, with stand-ins
function rig({ prefs = {}, limits = [fh(30, 50, 5), wk(20, 0.1)], chats = [], quiet = true } = {}) {
  const r = { now: T, said: [], starts: [], efforts: [], drops: [], prefs: { paceKeeper: true, spare: [{ key: 'a', text: 'tidy the notes', cwd: 'D:\\p' }, { key: 'b', text: 'write tests', cwd: 'D:\\q' }], ...prefs }, chats, quiet, limits }
  r.k = paceKeeper({ now: () => r.now, say: m => r.said.push(m), load: (f, d) => d, store() {}, prefs: () => r.prefs, chats: () => r.chats, own: c => !c.see && !c.jobs && !c.jobsFrom, quiet: () => r.quiet,
    start: x => { const id = 'spare-' + x.key; r.starts.push(x.key); r.chats.push({ id, title: x.text, spare: x.key, busy: true, items: [] }); return id }, setEffort: (c, e) => { r.efforts.push([c.id, e]); c.effort = e }, drop: key => { r.drops.push(key); r.prefs = { ...r.prefs, spare: r.prefs.spare.filter(x => x.key !== key) } } })
  r.hear = () => r.k.heard({ t: 'limits', at: r.now, list: r.limits }); return r }
const mine = (id, more = {}) => ({ id, title: id, busy: true, effort: 'high', items: [{ k: 'user', text: 'fix the login page' }], ...more })

let r = rig({ prefs: { paceKeeper: false }, chats: [mine('c1')] }); let m = r.hear(); r.now += 30 * M; r.k.tick()
is('switched off: no effort changed, nothing started, nothing dropped', !r.efforts.length && !r.starts.length && !r.drops.length && r.chats[0].effort === 'high')
is('switched off: the screen still hears the pace, marked off', m.t === 'pace' && m.on === false && m.mode === 'spare' && m.line === 'Pace keeper off' && r.k.levelFor(r.chats[0]) === 1)

r = rig({ chats: [mine('c1'), mine('idle', { busy: false }), mine('app', { see: true }), mine('job', { jobs: 1 }), mine('later', { jobsFrom: T - H }), mine('hand', { effortOwn: true }), mine('said', { items: [{ k: 'user', text: 'use 4 agents and think hard' }] })] }); m = r.hear()
is('spare: a working chat of the desktop\'s own goes up one step', r.efforts.length === 1 && r.efforts[0][0] === 'c1' && r.efforts[0][1] === 'xhigh' && r.chats[0].paceFrom === 'high')
is('never: idle chats, the Claude app\'s, scheduled jobs\', ones you set by hand, ones where you said how', ['idle', 'app', 'job', 'later', 'hand', 'said'].every(id => r.chats.find(c => c.id === id).effort === 'high'))
is('the pace message says it plainly', m.mode === 'spare' && m.target === 100 && m.projected === 34 && m.level === 3 && m.line === 'Spare usage: Extra high, parallel helpers encouraged' && m.helpers === 'parallel helpers encouraged' && /On pace for 34%/.test(m.why) && typeof m.next === 'string')
is('helper level reaches only chats it may steer', r.k.levelFor(r.chats[0]) === 3 && ['app', 'job', 'said'].every(id => r.k.levelFor(r.chats.find(c => c.id === id)) === 1))
r.now += 11 * M; r.k.tick(); is('no higher on the next step than Extra high (the new spare chat gets its own one step)', r.chats[0].effort === 'xhigh' && r.efforts.filter(e => e[0] === 'c1').length === 1 && r.efforts.find(e => e[0] === 'spare-a')?.[1] === 'xhigh')
let r2 = rig({ prefs: { paceMax: 'max' }, chats: [mine('c1')] }); r2.hear(); r2.now += 11 * M; r2.k.tick(); is('never above Extra high, even with Max chosen', r2.chats[0].effort === 'xhigh' && r2.efforts.filter(e => e[0] === 'c1').length === 1)
r2 = rig({ prefs: { paceMax: 'medium' }, chats: [mine('c1')] }); r2.hear(); is('never above the highest effort you chose', !r2.efforts.length)
r2 = rig({ chats: [mine('c1', { effort: 'max' })] }); r2.hear(); is('a chat already above the ceiling is not raised', !r2.efforts.length)
r2 = rig({ limits: [fh(80, 60, 40), wk(20, 0.1)], chats: [mine('c1'), mine('hand', { effortOwn: true })] }); m = r2.hear(); r2.now += 2 * M; r2.k.tick()
is('slow down: one step lower, and only once in ten minutes', r2.efforts.length === 1 && r2.chats[0].effort === 'medium' && r2.chats[1].effort === 'high' && m.level === 0 && m.helpers === 'no new helpers')
r2.prefs = { ...r2.prefs, paceKeeper: false }; r2.k.tick(); is('switched off again: your own effort comes back', r2.chats[0].effort === 'high' && r2.chats[0].paceFrom === undefined)

// ---- the spare-time list
r = rig({ limits: [fh(30, 100, 5), wk(20, 0.1)] }); m = r.hear(); is('more than an hour left: waits, and says when', !r.starts.length && /^Starting your next spare-time task at /.test(m.next))
r = rig({ quiet: false }); m = r.hear(); is('your own chats working: waits', !r.starts.length && /once your chats are quiet/.test(m.next))
r = rig(); m = r.hear(); is('last hour, room, quiet: the top task starts as a new chat and leaves the list', r.starts.join() === 'a' && r.drops.join() === 'a' && /Started your spare-time task: tidy the notes/.test(m.next))
r.now += 5 * M; m = r.k.tick(); is('one at a time: nothing more while it runs', r.starts.join() === 'a' && /Spare-time task running/.test(m.next) && m.running?.id === 'spare-a')
r.chats[0].busy = false; r.now += M; r.k.tick(); is('the next one once it has finished', r.starts.join() === 'a,b')
r = rig(); r.hear(); r.limits = [fh(95, 20, 60), wk(20, 0.1)]; r.chats[0].busy = false; r.now += 10 * M; m = r.hear(); is('slow down: no new ones', r.starts.join() === 'a' && m.mode === 'slow')
r = rig(); r.hear(); r.chats[0].busy = false; r.now += 60 * M; m = r.k.tick(); is('the window has reset: no new ones until its own last hour', r.starts.join() === 'a' && m.known === false)
r = rig({ limits: [fh(30, 8, 5), wk(20, 0.1)] }); r.hear(); is('too close to the reset: no new ones', !r.starts.length)
r = rig({ prefs: { paceKeeper: false } }); r.hear(); is('switched off: the list is left alone', !r.starts.length && !r.drops.length)
r = rig({ chats: [mine('app', { see: true }), mine('job', { jobs: 1, busy: false })] }); r.hear(); is('nothing is ever sent into an existing conversation', r.chats.slice(0, 2).every(c => c.items.length === 1) && r.starts.join() === 'a')
is('effort steps are the ones Claude offers', STEPS.join() === 'low,medium,high,xhigh,max')

console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
