import { videoHold } from '../app/spot.mjs'; import assert from 'node:assert/strict'
let t = 0, timers = [], acts = [], cur = {}; const clock = () => t, later = (f, ms) => { const x = { f, at: t + ms }; timers.push(x); return x }, stop = x => { timers = timers.filter(y => y !== x) }, run = () => { const due = timers.filter(x => x.at <= t); timers = timers.filter(x => x.at > t); due.forEach(x => x.f()) }
const mk = on => videoHold({ act: w => acts.push(w), pauseFor: () => on, current: () => cur, clock, later, stop })
const feed = (h, m) => { cur = m; h(m) }
let h = mk(true); feed(h, { on: true, playing: true, other: null }); assert.deepEqual(acts, [])
feed(h, { on: true, playing: true, other: 'Brave.exe' }); assert.deepEqual(acts, ['pause'], 'a video starts: pause')
t += 200; feed(h, { on: true, playing: false, other: 'Brave.exe' }); assert.deepEqual(acts, ['pause'])
t += 60000; feed(h, { on: true, playing: false, other: null }); t += 1600; run(); assert.deepEqual(acts, ['pause', 'play'], 'video ends: resume')
acts = []; h = mk(true); feed(h, { on: true, playing: true, other: 'VLC' }); t += 3000; feed(h, { on: true, playing: true, other: 'VLC' }); feed(h, { on: true, playing: false, other: null }); t += 2000; run(); assert.deepEqual(acts, ['pause'], 'you resumed it yourself during the video: it is left alone')
acts = []; h = mk(false); feed(h, { on: true, playing: true, other: 'Brave.exe' }); assert.deepEqual(acts, [], 'switch off: nothing happens')
acts = []; h = mk(true); feed(h, { on: true, playing: false, other: 'Brave.exe' }); assert.deepEqual(acts, [], 'music already paused: nothing to pause')
console.log('hold-test: all passed')
