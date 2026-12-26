// Which monitor each part lives on: the usual spread, your own choice, and names that never overlap.   node tests/screens-test.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'screens-')); fs.copyFileSync(path.join(import.meta.dirname, '../app/looks/shared/screens.js'), path.join(tmp, 'screens.mjs'))
const store = new Map(); globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)) } }
const { PARTS, usual, clean, homeOf, isUsual, diff, pack, local, keepLocal } = await import(pathToFileURL(path.join(tmp, 'screens.mjs'))); fs.rmSync(tmp, { recursive: true })
let good = 0, bad = 0; const is = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 300))) }
const on = (n, map) => Array.from({ length: n }, (_, i) => PARTS.filter(id => homeOf(id, n, map) === i).join())
is('one monitor has everything', on(1)[0] === PARTS.join() && on(1, { pc: 3 })[0] === PARTS.join())
is('two monitors: work on the first, the PC side on the second, as before', on(2).join(' | ') === 'chat,projects,files,term,skills,brain | pc,use,runs,apps')
is('three and four monitors keep their usual spread', on(3).join(' | ') === 'chat,projects,files,term,skills,brain | pc,apps | use,runs' && on(4).join(' | ') === 'chat,projects,files,term,skills,brain | pc | use,runs | apps')
is('every part is on exactly one monitor, whatever the map', [1, 2, 3, 4, 6].every(n => [{}, null, { chat: 1, pc: 0, apps: 9, files: 'x' }].every(m => on(n, m).join().split(',').filter(Boolean).sort().join() === [...PARTS].sort().join())))
is('your choice is followed', homeOf('files', 2, { files: 1 }) === 1 && homeOf('pc', 3, { pc: 0 }) === 0 && on(2, { files: 1, pc: 0 }).join(' | ') === 'chat,projects,term,skills,brain,pc | files,use,runs,apps' && homeOf('term', 2, { files: 1 }) === 0)
is('a monitor that is not plugged in falls back to the usual place', homeOf('files', 2, { files: 2 }) === 0 && homeOf('apps', 2, { apps: 3 }) === 1 && homeOf('apps', 4, { apps: 3 }) === 3)
is('a broken map is ignored', JSON.stringify(clean({ files: 1, nope: 1, pc: -1, use: 1.5, runs: '1', apps: 7, __proto__: { chat: 2 } })) === '{"files":1}' && JSON.stringify(clean('x')) === '{}' && JSON.stringify(clean(null)) === '{}' && homeOf('pc', 2, { pc: '0' }) === 1)
is('the usual spread is known as such', isUsual(2, {}) && isUsual(2, { pc: 1, chat: 0 }) && !isUsual(2, { pc: 0 }) && isUsual(1, { pc: 0 }) && isUsual(2, { pc: 3 }))
is('only what differs is saved', JSON.stringify(diff(2, { pc: 0, chat: 0, apps: 1 })) === '{"pc":0}' && diff(2, { chat: 0 }) === null && diff(2, null) === null)
// ---- the names on a monitor with a spread of your own
const BASE = { chat: [0, .06], files: [0, .35], term: [0, .56], projects: [1, .05], pc: [2, .06], use: [2, .275], runs: [2, .49], apps: [2, .705], skills: [1, .845], brain: [0, .75] }
const clear = P => { const l = Object.values(P); return l.every((a, i) => l.every((b, j) => i >= j || a[0] !== b[0] || Math.abs(a[1] - b[1]) >= .16)) && l.every(p => p[1] >= 0 && p[1] < .9) }
const sets = []; for (let m = 1; m < 1 << PARTS.length; m++) sets.push(PARTS.filter((_, i) => m >> i & 1))
is('every possible set of parts is placed, each once, and no two names overlap', sets.every(ids => { const P = pack(BASE, ids); return Object.keys(P).sort().join() === [...ids].sort().join() && clear(P) }), JSON.stringify(sets.find(ids => !clear(pack(BASE, ids)))))
is('everything on one monitor looks like the one-monitor layout', JSON.stringify(pack(BASE, PARTS).chat) === '[0,0.06]' && pack(BASE, PARTS).projects[0] === 1 && Object.values(pack(BASE, PARTS)).filter(p => p[0] === 0).length === 4)
is('parts from one side are spread over both', (() => { const P = pack(BASE, ['pc', 'use', 'runs', 'apps']); return Object.values(P).filter(p => p[0] === 0).length === 2 && Object.values(P).filter(p => p[0] === 2).length === 2 })() && pack(BASE, ['pc'])['pc'][0] === 2)
is('a look without a Brain part is fine', (() => { const { brain, ...B } = BASE; const P = pack(B, PARTS.filter(id => id !== 'brain')); return !P.brain && clear(P) })())
// ---- the copy kept in the browser
is('nothing kept yet: the usual spread', JSON.stringify(local()) === '{}' && keepLocal(undefined) === false && keepLocal(null) === false && keepLocal({}) === false)
is('a new map is kept, and says the screen should start over once', keepLocal({ pc: 0 }) === true && JSON.stringify(local()) === '{"pc":0}' && keepLocal({ pc: 0 }) === false)
is('going back to the usual spread too', keepLocal(null) === true && JSON.stringify(local()) === '{}' && keepLocal(null) === false)
store.set('screensMap', '{broken'); is('a broken copy is read as nothing', JSON.stringify(local()) === '{}')
globalThis.localStorage = { getItem() { throw Error('no') }, setItem() { throw Error('no') } }; is('without storage nothing restarts', keepLocal({ pc: 0 }) === false && JSON.stringify(local()) === '{}')
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
