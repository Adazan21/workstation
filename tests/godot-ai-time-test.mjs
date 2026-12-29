// godot_time against the real Workstation Engine: a game with frame counters plays invisibly, and the test checks that pause stops it,
// step:N runs exactly N physics frames, slow motion slows game time against real time, scale 0, resume, godot_watch putting the pause back,
// nodes set to process mode Always, bad arguments, and a game stalled by a long frame. node tests/godot-ai-time-test.mjs [data folder]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { godot } from '../app/studio/godot.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
if (!fs.existsSync(path.join(ROOT, 'tools', 'engine', 'WorkstationEngine.exe'))) { console.log('skip: tools/engine/WorkstationEngine.exe is not built'); process.exit(0) }

const temp = !process.argv[2], data = process.argv[2] ? path.resolve(process.argv[2]) : fs.mkdtempSync(path.join(os.tmpdir(), 'godot-ai-time-'))
let passed = 0, failed = 0
const check = (name, cond, info) => { if (cond) { passed++; console.log('pass', name) } else { failed++; console.log('FAIL', name, info === undefined ? '' : '\n   ' + String(info).slice(0, 600)) } }
const sleep = ms => new Promise(r => setTimeout(r, ms))

/* Counter counts its own frames and game time; writing res://hang.txt makes it stall one physics frame for that many ms, res://say.txt makes it print */
const COUNTER = 'extends Node\nvar phys := 0\nvar proc := 0\nvar game_t := 0.0\n\nfunc _process(d: float) -> void:\n\tproc += 1\n\tgame_t += d\n\tif FileAccess.file_exists("res://say.txt"):\n\t\tprint(FileAccess.get_file_as_string("res://say.txt"))\n\t\tDirAccess.remove_absolute(ProjectSettings.globalize_path("res://say.txt"))\n\n'
  + 'func _physics_process(_d: float) -> void:\n\tphys += 1\n\tif FileAccess.file_exists("res://hang.txt"):\n\t\tvar ms := int(FileAccess.get_file_as_string("res://hang.txt"))\n'
  + '\t\tDirAccess.remove_absolute(ProjectSettings.globalize_path("res://hang.txt"))\n\t\tOS.delay_msec(ms)\n'
const ALWAYS = 'extends Node\nvar phys := 0\n\nfunc _physics_process(_d: float) -> void:\n\tphys += 1\n'
const SCENE = '[gd_scene load_steps=3 format=3]\n\n[ext_resource type="Script" path="res://counter.gd" id="1_c"]\n[ext_resource type="Script" path="res://always.gd" id="2_a"]\n\n'
  + '[node name="Main" type="Node2D"]\n\n[node name="Counter" type="Node" parent="."]\nscript = ExtResource("1_c")\n\n[node name="Hud" type="Node" parent="."]\nprocess_mode = 3\n\n'
  + '[node name="Always" type="Node" parent="Hud"]\nscript = ExtResource("2_a")\n'

const g = godot({ data, say: () => {}, toast: () => {}, hand: () => ({ on: false }) })
const gone = async pid => { for (let i = 0; i < 100; i++) { try { process.kill(pid, 0) } catch { return } await sleep(200) } }
const T = async (q = {}) => { const r = await g.call('godot_time', q); let j = null; try { j = JSON.parse(r.text) } catch {} return { r, j: j ?? {} } }
const V = (t, k) => t.j.values?.[k]
const COUNTS = ['Counter:phys', 'Counter:proc', 'Hud/Always:phys', 'Counter:game_t']
let pid = null
try {
  const dir = g.make('Time Test')
  fs.writeFileSync(path.join(dir, 'counter.gd'), COUNTER); fs.writeFileSync(path.join(dir, 'always.gd'), ALWAYS); fs.writeFileSync(path.join(dir, 'main.tscn'), SCENE)
  const o = await g.call('godot_open', { path: dir, invisible: true }); check('the project opens invisibly', !o.bad, o.text); pid = g.state()?.pid
  /* the addon's scripts compile (Workstation Engine's built-in link puts no addon in the project) */ if (fs.existsSync(path.join(g.state()?.dir ?? '', 'addons', 'tiffany_link'))) { const ck = await g.call('godot_check', { path: 'res://addons/tiffany_link/game.gd' }); check('game.gd compiles', /^It compiles/.test(ck.text), ck.text) }

  /* arguments are checked before anything is sent */
  for (const [q, re] of [[{ pause: 'maybe' }, /pause must be/], [{ step: -3 }, /step must be/], [{ step: 'lots' }, /step must be/], [{ scale: -1 }, /scale must be/], [{ scale: 'fast' }, /scale must be/]]) {
    const { r } = await T(q); check('refuses ' + JSON.stringify(q), r.bad && re.test(r.text), r.text)
  }
  const off = await T({ pause: true }); check('says when the game is not running', off.r.bad && /not running/.test(off.r.text), off.r.text)

  const run = await g.call('godot_run'); check('the game runs', !run.bad, run.text)
  let s = { j: {} }; for (let i = 0; i < 40 && s.j.paused === undefined; i++) { await sleep(250); s = await T() }
  check('with nothing given it reports the state', s.j.paused === false && s.j.time_scale === 1 && typeof s.j.seconds === 'number' && !s.j.stepped, s.r.text)

  /* pause stops _process and _physics_process; the Always branch keeps going and is named */
  const p0 = await T({ pause: true, get: COUNTS }); await sleep(1000); const p1 = await T({ get: COUNTS })
  check('pause:true answers paused', p0.j.paused === true && p1.j.paused === true, p0.r.text)
  check('paused: no _physics_process', V(p0, 'Counter:phys') === V(p1, 'Counter:phys'), [V(p0, 'Counter:phys'), V(p1, 'Counter:phys')])
  check('paused: no _process', V(p0, 'Counter:proc') === V(p1, 'Counter:proc'), [V(p0, 'Counter:proc'), V(p1, 'Counter:proc')])
  check('process mode Always keeps running while paused', V(p1, 'Hud/Always:phys') - V(p0, 'Hud/Always:phys') > 30, [V(p0, 'Hud/Always:phys'), V(p1, 'Hud/Always:phys')])
  check('the answer names what runs while paused', JSON.stringify(p1.j.runs_while_paused) === '["Hud"]', p1.r.text)

  /* step:N is exact, again and again, and _process ran exactly as often as the answer says */
  let before = p1
  for (const n of [1, 10, 1, 37, 60, 3, 120]) {
    const st = await T({ step: n, get: COUNTS })
    const dp = V(st, 'Counter:phys') - V(before, 'Counter:phys'), di = V(st, 'Counter:proc') - V(before, 'Counter:proc')
    check(`step ${n} runs exactly ${n} physics frames`, st.j.stepped === n && dp === n && st.j.paused === true, `stepped ${st.j.stepped}, counted ${dp}: ${st.r.text}`)
    check(`step ${n}: _process ran as often as reported`, di === st.j.process_frames, `reported ${st.j.process_frames}, counted ${di}`)
    check(`step ${n}: game time is n / 60 s`, Math.abs(st.j.game_seconds - n / 60) < 0.002, st.j.game_seconds)
    before = st
  }
  await sleep(600); const after = await T({ get: COUNTS })
  check('after a step the game stays paused', V(after, 'Counter:phys') === V(before, 'Counter:phys') && V(after, 'Counter:proc') === V(before, 'Counter:proc') && after.j.paused === true, after.r.text)

  /* asking for too many steps: capped, and said */
  const big = await T({ step: 1000, get: ['Counter:phys'] })
  check('step 1000 is capped at 600 and says so', big.j.stepped === 600 && V(big, 'Counter:phys') - V(after, 'Counter:phys') === 600 && /at most 600/.test(big.j.note), big.r.text)

  /* two calls at once: the second is told to wait instead of muddling the count */
  const [a1, a2] = await Promise.all([T({ step: 120, get: ['Counter:phys'] }), sleep(300).then(() => T({ step: 5 }))])
  check('a step while stepping is refused', a1.j.stepped === 120 && a2.r.bad && /Still stepping/.test(a2.r.text), a1.r.text + ' / ' + a2.r.text)
  check('the first step still ran exactly', V(a1, 'Counter:phys') - V(big, 'Counter:phys') === 120, V(a1, 'Counter:phys'))

  /* godot_watch runs the paused game while it records, then puts the pause back */
  const w = await g.call('godot_watch', { get: ['Counter:phys'], seconds: 0.5, every: 0.1 }); let wj = {}; try { wj = JSON.parse(w.text) } catch {}
  const col = (wj.cols ?? []).indexOf('Counter:phys'), ws = wj.rows ? wj.rows.map(x => x[col]) : (wj.samples ?? []).map(x => x['Counter:phys']) /* rows and cols, or older samples */
  check('watch runs the game while recording', ws.length >= 3 && ws.at(-1) > ws[0], w.text)
  const w1 = await T({ get: COUNTS }); await sleep(500); const w2 = await T({ get: COUNTS })
  check('after watch the game is paused again', w1.j.paused === true && V(w1, 'Counter:phys') === V(w2, 'Counter:phys'), w1.r.text)

  /* resume */
  const r0 = await T({ pause: false, get: COUNTS }); await sleep(800); const r1 = await T({ get: COUNTS })
  check('pause:false resumes', r0.j.paused === false && !r0.j.runs_while_paused && V(r1, 'Counter:phys') - V(r0, 'Counter:phys') > 20 && V(r1, 'Counter:proc') > V(r0, 'Counter:proc'), r1.r.text)

  /* slow motion: game time against real time, both measured inside the game */
  const q0 = await T({ scale: 0.25, get: COUNTS }); await sleep(2500); const q1 = await T({ get: COUNTS })
  const ratio = (V(q1, 'Counter:game_t') - V(q0, 'Counter:game_t')) / (q1.j.seconds - q0.j.seconds)
  check('scale 0.25 answers time_scale 0.25', q0.j.time_scale === 0.25 && q0.j.paused === false, q0.r.text)
  check('scale 0.25 runs game time at a quarter speed', Math.abs(ratio - 0.25) < 0.03, ratio)
  const sq = await T({ pause: true, step: 60 })
  check('a step in slow motion covers a quarter of the game time', sq.j.stepped === 60 && Math.abs(sq.j.game_seconds - 0.25) < 0.002, sq.r.text)

  /* scale 0: frames run, game time stands still, and the answer says so */
  const z0 = await T({ scale: 0, pause: false, get: COUNTS }); await sleep(800); const z1 = await T({ get: COUNTS })
  check('scale 0 freezes game time but frames still run', V(z1, 'Counter:game_t') === V(z0, 'Counter:game_t') && V(z1, 'Counter:proc') > V(z0, 'Counter:proc') && z0.j.time_scale === 0, z1.r.text)
  check('scale 0 is explained', /time scale 0/.test(z0.j.note), z0.r.text)
  fs.writeFileSync(path.join(dir, 'say.txt'), 'said-at-scale-zero'); await sleep(1500); const zp = await g.call('godot_errors', { prints: true })
  check('at scale 0 the game\'s prints still reach godot_errors', /said-at-scale-zero/.test(zp.text), zp.text)
  const zs = await T({ step: 5, get: ['Counter:phys'] })
  check('step at scale 0 runs frames that take no game time', zs.j.stepped === 5 && zs.j.game_seconds === 0 && zs.j.paused === true, zs.r.text)
  await g.call('godot_watch', { get: ['Counter:phys'], seconds: 0.3 }); const zw = await T()
  check('a watch at scale 0, paused, puts both back', zw.j.paused === true && zw.j.time_scale === 0, zw.r.text)
  const big2 = await T({ scale: 50 }); check('scale above 10 is capped and said', big2.j.time_scale === 10 && /at most 10/.test(big2.j.note), big2.r.text)
  const one = await T({ scale: 1, get: ['Counter:phys'] }); check('scale 1 again', one.j.time_scale === 1 && !one.j.note, one.r.text)

  /* a game stalled in one long frame: a step gives up after its budget and says how far it got */
  fs.writeFileSync(path.join(dir, 'hang.txt'), '6000')
  const t0 = Date.now(), hs = await T({ step: 60, get: ['Counter:phys'] }), took = Date.now() - t0
  check('a stalled step answers with how far it got', !hs.r.bad && hs.j.stepped >= 1 && hs.j.stepped < 60 && /stopped after/.test(hs.j.note) && hs.j.paused === true, hs.r.text)
  check('...and its count is still exact', V(hs, 'Counter:phys') - V(one, 'Counter:phys') === hs.j.stepped, V(hs, 'Counter:phys'))
  check('...within a sane time', took > 5000 && took < 12000, took)
  /* a game frozen longer than the editor waits: a clear error, then it carries on */
  await T({ pause: false }); fs.writeFileSync(path.join(dir, 'hang.txt'), '12000'); await sleep(700)
  const f0 = Date.now(), fz = await T({ get: ['Counter:phys'] }), fwait = Date.now() - f0
  check('a frozen game gets a clear error in about 8 s', fz.r.bad && /did not answer/.test(fz.r.text) && /long loop/.test(fz.r.text) && fwait < 12000, fwait + ' ms: ' + fz.r.text)
  await sleep(5000); const back = await T({ pause: true, get: ['Counter:phys'] })
  check('after the stall it answers again', !back.r.bad && back.j.paused === true, back.r.text)
  if (process.env.DUMP) console.log(back.r.text)
  const fin = await T({ step: 10, get: ['Counter:phys'] })
  check('and steps exactly again', fin.j.stepped === 10 && V(fin, 'Counter:phys') - V(back, 'Counter:phys') === 10, fin.r.text)
  await g.call('godot_stop')
} catch (e) { check('no crash', false, e.stack) } finally {
  await g.quit(); if (pid) await gone(pid)
  /* the editor's files can stay locked for a moment after it exits */
  for (let i = 0; temp && i < 10; i++) { try { fs.rmSync(data, { recursive: true, force: true }); break } catch { await sleep(1000) } }
}
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
