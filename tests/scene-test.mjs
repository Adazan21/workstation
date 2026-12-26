// The quick way of placing blocks must give the same picture as the plain one.   node tests/scene-test.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const from = path.join(import.meta.dirname, '../app/looks/jarvis'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scene-')); for (const f of ['scenes', 'live', 'count']) fs.writeFileSync(path.join(dir, f + '.mjs'), fs.readFileSync(path.join(from, f + '.js'), 'utf8').replace(/'\.\/(live|count)\.js'/g, "'./$1.mjs'"))
const { scenes, N, WALL, shapes } = await import(pathToFileURL(path.join(dir, 'scenes.mjs'))); fs.rmSync(dir, { recursive: true })
let ok = 0, bad = 0; const check = (name, d, t, id) => {
  const D = new Float32Array(6400 * 12).fill(9), o = new Float32Array(12), n = scenes[id].all(D, t, d); D.fill(0, n * 12, N * 12); let worst = 0, at = ''
  for (let i = 0; i < N; i++) { o.fill(0); scenes[id].put(o, i, t, d); const e = [o[0], o[1], o[2], o[10], o[3], o[4], o[5], o[11], o[6], o[7], o[8], o[9]]; if (!o[3] && !D[i * 12 + 4]) continue; e.forEach((v, j) => { const x = Math.abs(v - D[i * 12 + j]); if (!(x <= worst)) { worst = x; at = `block ${i} value ${j}: ${v} / ${D[i * 12 + j]}` } }) }
  worst < 1e-3 ? ok++ : (bad++, console.log('FAILED', name, worst, at)) }
const rnd = n => Float32Array.from({ length: n }, Math.random), size = WALL.cols * WALL.rows
for (const [heat, sats, shape] of [[.1, 0, 'Cube'], [.9, 0, 'Sphere'], [.6, 2, 'Reactor']]) for (const t of [0, 12.34, 7000.5]) for (const flip of [0, .37, 1]) {
  const d = { col: [.3, .56, 1], shape, turn: t * .13, beat: .3, cpu: .4, gpu: .6, hC: heat * .8, hG: heat, rc: [1, .5, .2], rg: [.4, .7, 1], cpuH: [...rnd(60)], gpuH: [...rnd(heat > .5 ? 60 : 9)], sats: Array.from({ length: sats }, () => ({ p: [1, 2, 3], c: [1, 1, 0], a: 1, g: 1, blink: 0, at: (a, o) => { o[0] = a; o[1] = 2; o[2] = 1 } })), game: { flip, dir: flip ? 1 : -1, la: rnd(size), lb: rnd(size), floor: rnd(WALL.cols * 3) } }
  check(`core ${shape} ${t}`, d, t, 'core'); check(`games ${flip} ${t}`, d, t, 'games')
}
console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
