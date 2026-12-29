// godot_watch against the real Workstation Engine: a CharacterBody2D with gravity on a floor jumps when the "jump" action is pressed,
// played invisibly. Checks the AI can tell from the numbers alone that the jump worked, and that step timing, press and release events,
// unknown actions, the caps, pause, slow motion, a node freed mid-watch and inputs held at the end all behave. node tests/godot-ai-watch-test.mjs [data folder]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { godot } from '../app/studio/godot.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
if (!fs.existsSync(path.join(ROOT, 'tools', 'engine', 'WorkstationEngine.exe'))) { console.log('skip: tools/engine/WorkstationEngine.exe is not built'); process.exit(0) }

const temp = !process.argv[2], data = process.argv[2] ? path.resolve(process.argv[2]) : fs.mkdtempSync(path.join(os.tmpdir(), 'godot-ai-watch-'))
let passed = 0, failed = 0
const check = (name, cond, info) => { if (cond) { passed++; console.log('pass', name) } else { failed++; console.log('FAIL', name, info === undefined ? '' : '\n   ' + String(info).slice(0, 900)) } }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const gone = async pid => { for (let i = 0; i < 100; i++) { try { process.kill(pid, 0) } catch { return } await sleep(200) } }
let pid = null
const near = (a, b, d = 0.002) => typeof a === 'number' && Math.abs(a - b) <= d
const STEP = 1 / 60, REST = 384 /* the floor's top is at 400 and the player is 32 tall */

/* the game: a player that counts its physics steps and when it saw the jump action, a floor, and a node that frees itself on "kill" */
const key = k => `Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":${k},"key_label":0,"unicode":0,"location":0,"echo":false,"script":null)`
const PLAYER = `extends CharacterBody2D
var ticks := 0
var jumps := 0
var pressed_steps := 0
var press_tick := -1
var just_tick := -1
var holding := false

func _physics_process(delta: float) -> void:
	ticks += 1
	var now := Input.is_action_pressed("jump")
	if now and not holding:
		press_tick = ticks
	holding = now
	if holding:
		pressed_steps += 1
	if not is_on_floor():
		velocity.y += 980.0 * delta
	if Input.is_action_just_pressed("jump"):
		just_tick = ticks
		if is_on_floor():
			velocity.y = -500.0
			jumps += 1
	move_and_slide()
`
const DOOMED = 'extends Node2D\n\nfunc _physics_process(_delta: float) -> void:\n\tif Input.is_action_pressed("kill"):\n\t\tqueue_free()\n'
const SCENE = `[gd_scene load_steps=5 format=3]

[ext_resource type="Script" path="res://player.gd" id="1_p"]
[ext_resource type="Script" path="res://doomed.gd" id="2_d"]

[sub_resource type="RectangleShape2D" id="R_p"]
size = Vector2(32, 32)

[sub_resource type="RectangleShape2D" id="R_f"]
size = Vector2(1200, 40)

[node name="Main" type="Node2D"]

[node name="Floor" type="StaticBody2D" parent="."]
position = Vector2(576, 420)

[node name="Shape" type="CollisionShape2D" parent="Floor"]
shape = SubResource("R_f")

[node name="Player" type="CharacterBody2D" parent="."]
position = Vector2(300, 360)
script = ExtResource("1_p")

[node name="Shape" type="CollisionShape2D" parent="Player"]
shape = SubResource("R_p")

[node name="Doomed" type="Node2D" parent="."]
position = Vector2(50, 50)
script = ExtResource("2_d")
`

const g = godot({ data, say: () => {}, toast: () => {}, hand: () => ({ on: false }) })
const call = (n, q = {}) => g.call(n, q)
const watch = async q => { const t0 = Date.now(), r = await call('godot_watch', q); let j = null; try { j = JSON.parse(r.text) } catch {} return { r, j, ms: Date.now() - t0 } }
const col = (j, name) => { const i = j?.cols?.indexOf(name) ?? -1; return (j?.rows ?? []).map(row => [row[0], i < 0 ? undefined : row[i]]) }
const evs = j => JSON.stringify((j?.events ?? []).map(e => Object.keys(e).sort().map(k => k + '=' + e[k]).join(' '))) /* Godot sorts keys, so compare them sorted */
const state = async get => { const r = await call('godot_game_state', { get }); try { return JSON.parse(r.text).values ?? {} } catch { return {} } }

try {
  const dir = g.make('Watch Test')
  fs.writeFileSync(path.join(dir, 'player.gd'), PLAYER); fs.writeFileSync(path.join(dir, 'doomed.gd'), DOOMED); fs.writeFileSync(path.join(dir, 'main.tscn'), SCENE)
  const pg = path.join(dir, 'project.godot')
  fs.writeFileSync(pg, fs.readFileSync(pg, 'utf8') + `\n[input]\n\njump={\n"deadzone": 0.2,\n"events": [${key(32)}]\n}\nkill={\n"deadzone": 0.2,\n"events": [${key(75)}]\n}\n`)

  let r = await call('godot_open', { path: dir, invisible: true })
  check('the project opens invisibly', !r.bad && /invisibly/.test(r.text), r.text); pid = g.state()?.pid
  /* the addon's scripts compile (Workstation Engine's built-in link puts no addon in the project) */ if (fs.existsSync(path.join(g.state()?.dir ?? '', 'addons', 'tiffany_link'))) for (const f of ['game.gd', 'plugin.gd']) { r = await call('godot_check', { path: 'res://addons/tiffany_link/' + f }); check(f + ' compiles', /^It compiles/.test(r.text), r.text) }

  r = await call('godot_watch', { get: ['Player:position:y'] })
  check('a watch with no game running says to start it', r.bad && /godot_run/.test(r.text), r.text)

  r = await call('godot_run')
  check('the game plays', !r.bad, r.text)
  let landed = false
  for (let i = 0; i < 60 && !landed; i++) { await sleep(250); landed = (await state(['Player:is_on_floor']))['Player:is_on_floor'] === true }
  check('the player has landed on the floor before the watches', landed)
  await sleep(300)

  /* the jump, from the numbers alone: resting, up, the top, back down, resting again */
  let w = await watch({ get: ['Player:position:y', 'Player:velocity:y', 'Player:is_on_floor', 'Player:jumps'], seconds: 1.5, every: 0.05, inputs: [{ action: 'jump', at: 0.2, hold: 0.1 }] })
  check('jump watch answers in columns and rows', !w.r.bad && w.j && w.j.cols?.join() === 't,Player:position:y,Player:velocity:y,Player:is_on_floor,Player:jumps' && w.j.rows.every(x => x.length === 5), w.r.text)
  const ys = col(w.j, 'Player:position:y'), floor = col(w.j, 'Player:is_on_floor')
  const top = Math.min(...ys.map(x => x[1])), topAt = ys.find(x => x[1] === top)?.[0]
  check('y starts at rest on the floor', near(ys[0]?.[1], REST, 0.5) && floor[0]?.[1] === true, JSON.stringify(ys.slice(0, 3)))
  check('y goes up by about v²/2g = 127 px', top < REST - 110 && top > REST - 135, top)
  check('the top is reached about v/g = 0.51 s after the press', topAt > 0.6 && topAt < 0.8, topAt)
  check('y comes back down to rest, on the floor again', near(ys.at(-1)?.[1], REST, 0.5) && floor.at(-1)?.[1] === true && floor.some(x => x[1] === false), JSON.stringify(ys))
  check('the player jumped once', col(w.j, 'Player:jumps').at(-1)?.[1] - col(w.j, 'Player:jumps')[0]?.[1] === 1, w.r.text)
  check('press at 0.2 and release at 0.3 are reported', evs(w.j) === '["press=jump t=0.2","release=jump t=0.3"]', JSON.stringify(w.j?.events))
  check('rows sit on the 0.05 s grid and the last is the end', w.j?.rows.every(x => near(x[0] / 0.05, Math.round(x[0] / 0.05), 0.03)) && w.j.rows.at(-1)[0] === 1.5 && w.j.ran === 1.5 && w.j.steps === 90, JSON.stringify(w.j?.rows.map(x => x[0])))
  check('rows equal to the one before are left out and counted', w.j?.unchanged >= 2 && w.j.rows.length + w.j.unchanged === 31, `${w.j?.rows.length} rows, ${w.j?.unchanged} unchanged`)
  console.log('   ' + w.r.text.length + ' characters for the jump watch')

  /* step-exact: the press is first seen by the step that starts at its time, through both is_action_pressed and is_action_just_pressed */
  w = await watch({ get: ['Player:ticks', 'Player:position:y', 'Player:press_tick', 'Player:just_tick', 'Player:pressed_steps'], seconds: 0.4, every: 0, inputs: [{ action: 'jump', at: 0.2, hold: 0.1 }] })
  const rowAt = t => w.j?.rows.find(x => near(x[0], t, 0.001))
  const at02 = rowAt(0.2), after = rowAt(0.217)
  check('every:0 gives a row every physics step', w.j?.rows.length === 25 && w.j.steps === 24, w.r.text.slice(0, 400))
  check('the row at 0.2 is still at rest; the next step has moved up', at02 && after && near(at02[2], REST, 0.5) && after[2] < REST - 5, JSON.stringify([at02, after]))
  check('the first step to see the press is the one starting at 0.2 (pressed and just_pressed alike)', after && after[3] === at02[1] + 1 && after[4] === at02[1] + 1, JSON.stringify([at02, after]))
  check('hold 0.1 is held for exactly 6 steps', w.j && w.j.rows.at(-1)[5] - w.j.rows[0][5] === 6, JSON.stringify([w.j?.rows[0], w.j?.rows.at(-1)]))
  check('ticks rise by exactly one per step', w.j?.rows.every((x, i, a) => i === 0 || x[1] - a[i - 1][1] === 1), w.r.text.slice(0, 300))
  await sleep(1200) /* let the jump land */

  /* sample timing against the game's own step count, and real time */
  w = await watch({ get: ['Player:ticks'], seconds: 1, every: 0.1 })
  let tk = col(w.j, 'Player:ticks')
  check('every 0.1 gives rows at 0, 0.1 … 1.0', JSON.stringify(tk.map(x => x[0])) === '[0,0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8,0.9,1]', JSON.stringify(tk))
  check('each 0.1 s row is 6 physics steps apart', tk.every((x, i) => i === 0 || x[1] - tk[i - 1][1] === 6), JSON.stringify(tk))
  check('1 game second takes about 1 real second', w.j?.real > 0.9 && w.j.real < 2.5 && !w.j.time_scale, w.r.text)

  /* mistakes are reported straight away */
  w = await watch({ get: ['Player:ticks'], seconds: 5, inputs: [{ action: 'jmp', at: 0.1 }] })
  check('an unknown action is reported, with the real ones, without running', w.r.bad && /jmp/.test(w.r.text) && /jump/.test(w.r.text) && /kill/.test(w.r.text) && !/ui_accept/.test(w.r.text) && w.ms < 3000, w.r.text)
  w = await watch({ get: ['Player:ticks'], seconds: 5, until: 'Player:ticks is big' })
  check('an until that cannot be read is reported', w.r.bad && /until must look like/.test(w.r.text) && w.ms < 3000, w.r.text)
  w = await watch({ get: ['Nobody:position', 'Player:nothing_here', 'Player:ticks'], seconds: 0.2 })
  check('paths that cannot be read are null, with the reason once', !w.r.bad && /no node Nobody/.test(w.j?.errors?.['Nobody:position']) && /nothing_here/.test(w.j?.errors?.['Player:nothing_here']) && w.j.rows.every(x => x[1] === null && x[2] === null), w.r.text)

  /* until: stop as soon as the player is back on the floor */
  w = await watch({ get: ['Player:position:y', 'Player:is_on_floor'], seconds: 5, inputs: [{ action: 'jump', at: 0.1 }], until: 'Player:is_on_floor == true' })
  check('until stops the watch when the player lands', !w.r.bad && /until Player:is_on_floor == true: met at t=/.test(w.j?.stopped) && w.j.ran > 0.9 && w.j.ran < 1.4 && w.j.rows.at(-1)[2] === true && near(w.j.rows.at(-1)[1], REST, 0.5), w.r.text)
  check('until ends early in real time too', w.ms < 3500, w.ms)
  w = await watch({ get: ['Player:position:y'], seconds: 3, inputs: [{ action: 'jump', at: 0 }], until: 'Player:position:y < 300' })
  check('until with < stops at the first step above 300 px', /met at/.test(w.j?.stopped) && w.j.rows.at(-1)[1] < 300 && w.j.ran < 0.5, w.r.text)
  await sleep(1200)

  /* inputs still held at the end are released, and inputs never reached are said so */
  w = await watch({ get: ['Player:holding'], seconds: 0.4, inputs: [{ action: 'jump', at: 0.1, hold: 10 }, { action: 'kill', at: 9 }] })
  check('a held input is released at the end and says so', evs(w.j) === '["press=jump t=0.1","at_end=true release=jump t=0.4","not_pressed=kill t=0.4"]', JSON.stringify(w.j?.events))
  check('the game sees it held during the watch', w.j?.rows.some(x => x[1] === true), w.r.text)
  await sleep(200)
  check('the action is up again after the watch', (await state(['Player:holding']))['Player:holding'] === false)
  await sleep(1200)

  /* a node freed mid-watch: null from then on, the reason with its time, and the watch carries on */
  w = await watch({ get: ['Doomed:position:x', 'Player:ticks'], seconds: 0.5, inputs: [{ action: 'kill', at: 0.2 }] })
  const dm = col(w.j, 'Doomed:position:x')
  check('a node freed mid-watch does not stop the watch', !w.r.bad && w.j.ran === 0.5 && w.j.rows.at(-1)[2] > w.j.rows[0][2], w.r.text)
  check('its value is null after it is freed, with when', dm[0]?.[1] === 50 && dm.at(-1)?.[1] === null && /Doomed.*\(from t=0\.3\)$/.test(w.j?.errors?.['Doomed:position:x']), w.r.text)
  check('the game still answers afterwards', typeof (await state(['Player:ticks']))['Player:ticks'] === 'number')

  /* pause: a paused game runs for the watch and is paused again */
  r = await call('godot_time', { pause: true })
  w = await watch({ get: ['Player:ticks'], seconds: 0.5, every: 0.25 })
  tk = col(w.j, 'Player:ticks')
  check('a paused game runs for the watch', tk.length === 3 && tk[2][1] - tk[0][1] === 30 && w.j.notes?.some(n => /paused/.test(n)), w.r.text)
  r = await call('godot_time', { get: ['Player:ticks'] }); let tj = JSON.parse(r.text)
  const t1 = tj.values?.['Player:ticks']; await sleep(400); r = await call('godot_time', { get: ['Player:ticks'] }); tj = JSON.parse(r.text)
  check('and is paused again after', (tj.clock ?? tj).paused === true && tj.values?.['Player:ticks'] === t1, r.text)
  w = await watch({ get: ['Player:ticks'], seconds: 0.3, unpause: false })
  check('unpause:false watches a paused game frozen', !w.r.bad && w.j.rows.length === 2 && w.j.unchanged > 0 && w.j.rows[0][1] === w.j.rows[1][1], w.r.text)
  await call('godot_time', { pause: false })

  /* time_scale 0 is frozen too: it runs at 1 for the watch and goes back to 0 */
  await call('godot_time', { scale: 0 })
  w = await watch({ get: ['Player:ticks'], seconds: 0.3, every: 0.3 })
  tk = col(w.j, 'Player:ticks')
  check('time_scale 0 runs at 1 for the watch', tk.length === 2 && tk[1][1] - tk[0][1] === 18 && w.j.notes?.some(n => /time_scale was 0/.test(n)), w.r.text)
  r = await call('godot_time', {}); tj = JSON.parse(r.text)
  check('and time_scale is 0 again after', (tj.clock ?? tj).time_scale === 0, r.text)

  /* slow motion: game time stays exact, it just takes longer for real */
  await call('godot_time', { scale: 0.5 })
  w = await watch({ get: ['Player:ticks'], seconds: 1, every: 0.1 })
  tk = col(w.j, 'Player:ticks')
  check('at time_scale 0.5 rows are still 0.1 game seconds apart, 12 steps each', tk.length === 11 && tk.every((x, i) => i === 0 || x[1] - tk[i - 1][1] === 12) && w.j.steps === 120 && w.j.time_scale === 0.5, w.r.text)
  check('and 1 game second takes about 2 real seconds', w.j?.real > 1.8 && w.j.real < 4, w.j?.real)
  await call('godot_time', { scale: 0.01 })
  w = await watch({ get: ['Player:ticks'], seconds: 0.5 })
  check('very slow motion stops at the real-time limit and still answers', !w.r.bad && /real-time limit of 15 s/.test(w.j?.stopped) && w.j.ran < 0.5 && w.j.rows.length > 1, w.r.text)
  check('the editor waits long enough for it', w.ms > 14000 && w.ms < 25000, w.ms)
  await call('godot_time', { scale: 2 })

  /* the caps: at most 30 s and about 400 rows, the whole time covered */
  w = await watch({ get: ['Player:ticks'], seconds: 100, every: 0.01 })
  check('seconds are capped at 30', !w.r.bad && w.j.ran === 30 && w.j.notes?.some(n => /capped at 30/.test(n)), w.r.text.slice(-400))
  check('rows stay within the cap and reach the end', w.j?.rows.length <= 401 && w.j.rows.length >= 390 && w.j.rows.at(-1)[0] === 30 && w.j.notes?.some(n => /every raised to 0.075/.test(n)), `${w.j?.rows.length} rows, last ${w.j?.rows.at(-1)}`)
  console.log('   ' + w.r.text.length + ' characters for the 400-row watch')
  await call('godot_time', { scale: 1 })

  /* one watch at a time */
  const [a, b] = await Promise.all([watch({ get: ['Player:ticks'], seconds: 1 }), sleep(300).then(() => watch({ get: ['Player:ticks'], seconds: 1 }))])
  check('a second watch while one runs is turned away; the first finishes', !a.r.bad && b.r.bad && /Another watch/.test(b.r.text), a.r.text.slice(0, 200) + ' | ' + b.r.text)

  /* the game stopped mid-watch: the editor gives up quickly instead of waiting out the timeout */
  const pending = watch({ get: ['Player:ticks'], seconds: 20 })
  await sleep(1000); await call('godot_stop')
  w = await pending
  check('stopping the game mid-watch answers within a few seconds', w.r.bad && /stopped/.test(w.r.text) && w.ms < 8000, `${w.ms} ms: ${w.r.text}`)
} catch (e) {
  failed++; console.log('FAIL the run threw\n   ' + (e?.stack ?? e))
} finally {
  await g.quit(); if (pid) await gone(pid)
  if (temp) try { fs.rmSync(data, { recursive: true, force: true, maxRetries: 4, retryDelay: 500 }) } catch { /* Windows can keep the new files locked a while after the editor exits: a detached helper removes them later */ spawn(process.execPath, ['-e', 'const fs = require("fs"); let n = 0; const t = setInterval(() => { try { fs.rmSync(process.argv[1], { recursive: true, force: true }); clearInterval(t) } catch { if (++n > 90) clearInterval(t) } }, 1000)', data], { detached: true, stdio: 'ignore', windowsHide: true }).unref() }
}
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
