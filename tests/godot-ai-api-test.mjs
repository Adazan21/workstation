// godot_api against the real Workstation Engine: opens a project invisibly (nothing on the person's screen) and asks for classes,
// members, inherited listings, global functions and constants (lerp, PI, Key), unknown names and the project's own script classes,
// checking the answers are the docs' words in plain text (no BBCode) and stay short. FALLBACK=1 also runs the official Godot
// (kept off screen; it cannot hide), where answers come from ClassDB alone. node tests/godot-ai-api-test.mjs [data folder]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn as spawnReal } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { godot } from '../app/studio/godot.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ENGINE = path.join(ROOT, 'tools', 'engine', 'WorkstationEngine.exe'), OFFICIAL = path.join(ROOT, 'tools', 'godot', 'Godot_v4.8-stable_win64.exe')
if (!fs.existsSync(ENGINE)) { console.log('skip: tools/engine/WorkstationEngine.exe is not built'); process.exit(0) }

const temp = !process.argv[2], data = process.argv[2] ? path.resolve(process.argv[2]) : fs.mkdtempSync(path.join(os.tmpdir(), 'godot-ai-api-'))
let passed = 0, failed = 0
const check = (name, cond, info) => { if (cond) { passed++; console.log('pass', name) } else { failed++; console.log('FAIL', name, info === undefined ? '' : '\n   ' + String(info).slice(0, 600)) } }
const gone = async pid => { for (let i = 0; i < 100; i++) { try { process.kill(pid, 0) } catch { return } await new Promise(r => setTimeout(r, 200)) } }
const BBCODE = /\[(member|method|signal|param|constant|enum|code|codeblock|b|i|url)[ \]=]/

const PLAYER = `## The hero the person plays.
##
## Runs and jumps with [member speed]; see [method jump].
class_name Player
extends CharacterBody2D

## Emitted when the player lands.
signal landed(height: float)
enum State { IDLE, RUN, JUMP }
const MAX_HP := 5
## How fast the player runs, in pixels per second.
@export var speed: float = 200.0
var hp := MAX_HP

## Jumps with [param force], unless already in the air.
func jump(force: float = 400.0) -> bool:
\treturn is_on_floor() and force > 0
`

/* one engine: open, run the checks, quit and wait for it to be gone */
async function session(name, opts, body) {
  const g = godot({ data: path.join(data, name), say: () => {}, toast: () => {}, hand: () => ({ on: false }), ...opts })
  let pid = null
  try {
    const o = await g.call('godot_new', { name: 'Api ' + name, invisible: true }); check(name + ': the project opens', !o.bad, o.text); pid = g.state()?.pid
    if (o.bad) return
    /* the addon's scripts compile (Workstation Engine's built-in link puts no addon in the project) */ if (fs.existsSync(path.join(g.state()?.dir ?? '', 'addons', 'tiffany_link'))) { const chk = await g.call('godot_check', { path: 'res://addons/tiffany_link/plugin.gd' }); check(name + ': plugin.gd compiles', /^It compiles/.test(chk.text), chk.text) }
    const s = await g.call('godot_script', { path: 'res://player.gd', code: PLAYER }); check(name + ': the player script is written', !s.bad, s.text)
    await g.call('godot_script', { path: 'res://enemy.gd', code: 'extends "res://player.gd"\nvar anger := 1\n' })
    const api = async q => { const r = await g.call('godot_api', q); let j = null; try { j = JSON.parse(r.text) } catch {} if (process.env.DUMP) console.log(JSON.stringify(q), r.text.slice(0, 400)); return { bad: !!r.bad, text: r.text, j: j ?? {} } }
    await body(api, (n, c, i) => check(name + ': ' + n, c, i))
  } finally {
    await g.quit(); if (pid) await gone(pid)
  }
}

try {
  await session('engine', {}, async (api, ok) => {
    let r = await api({ class: 'Node2D' })
    ok('Node2D lists its chain, properties with defaults and method signatures', !r.bad && r.j.inherits === 'Node2D < CanvasItem < Node < Object' && r.j.properties?.includes('position: Vector2 = Vector2(0, 0)') && r.j.methods?.includes('look_at(point: Vector2) -> void'), r.text)
    ok('Node2D listing is short and plain text', r.text.length < 4000 && !BBCODE.test(r.text) && /CanvasItem\.z_index/.test(r.j.description), r.text.length + ' ' + r.text)
    r = await api({ class: 'CharacterBody2D', member: 'move_and_slide' })
    ok('one member comes back whole, in the docs\' words, as plain text', !r.bad && r.j.kind === 'method' && r.j.sig === 'move_and_slide() -> bool' && /Moves the body based on velocity/.test(r.j.about) && /`delta`/.test(r.j.about) && !BBCODE.test(r.text), r.text)
    r = await api({ class: 'CharacterBody2D', member: 'position' })
    ok('a member is found in what the class inherits', !r.bad && r.j.name === 'position' && r.j.from === 'Node2D' && r.j.default === 'Vector2(0, 0)', r.text)
    r = await api({ class: 'Node2D.rotation' })
    ok('"Class.member" is understood', !r.bad && r.j.kind === 'property' && r.j.name === 'rotation', r.text)
    r = await api({ class: 'Input', member: 'is_action' })
    ok('part of a name lists the members containing it, one line each', !r.bad && r.j.matches?.length >= 3 && r.j.matches.some(m => m.startsWith('is_action_pressed(')) && /exactly/.test(r.j.note), r.text)
    r = await api({ class: 'Tween' })
    ok('Tween lists its enums compactly', !r.bad && /TRANS_SINE=1/.test(r.j.enums?.TransitionType) && r.j.methods?.some(m => m.startsWith('tween_property(')), r.text)
    r = await api({ class: 'Input' })
    ok('Input (a singleton) is described and stays short', !r.bad && r.j.methods?.some(m => m.startsWith('is_action_pressed(')) && r.text.length < 8000, r.text.length)
    r = await api({ class: 'AnimationPlayer', member: 'play' })
    ok('AnimationPlayer.play has its full signature', !r.bad && /^play\(name: StringName = &"", custom_blend: float = -1/.test(r.j.sig) && r.j.about?.length > 100, r.text)
    r = await api({ class: 'AnimationPlayer', member: 'active' })
    ok('AnimationPlayer finds a property from AnimationMixer', !r.bad && r.j.from === 'AnimationMixer', r.text)
    r = await api({ class: 'Resource' })
    ok('Resource lists its signals', !r.bad && r.j.signals?.includes('changed()') && r.j.inherits === 'Resource < RefCounted < Object', r.text)
    r = await api({ class: 'Node', member: 'ready' })
    ok('a signal comes back as a signal', !r.bad && r.j.kind === 'signal' && r.j.sig === 'ready()', r.text)
    r = await api({ class: 'CharacterBody2D', inherited: true })
    ok('inherited:true stays capped (names per ancestor, nearest first)', !r.bad && r.text.length < 14000 && r.j.inherited?.[0]?.class === 'PhysicsBody2D' && r.j.inherited.some(a => a.class === 'Node' && / add_child,/.test(a.methods ?? a.summary)), r.text.length + ' ' + r.text.slice(0, 300))
    r = await api({ class: 'CharacterBody2D', member: 'MotionMode' })
    ok('an enum asked for by name gives its values with their meaning', !r.bad && r.j.enum === 'MotionMode' && /^MOTION_MODE_GROUNDED=0: /.test(r.j.values?.[0]), r.text)
    r = await api({ class: 'Vector2', member: 'move_toward' })
    ok('built-in types are described too (with qualifiers like const)', !r.bad && /^move_toward\(to: Vector2, delta: float\) -> Vector2( const)?$/.test(r.j.sig ?? ''), r.text)
    r = await api({ class: 'node2d' })
    ok('a class name in the wrong case is forgiven', !r.bad && r.j.name === 'Node2D', r.text)
    r = await api({ class: 'Charactr2D' })
    ok('an unknown class suggests names', r.bad && r.j.did_you_mean?.[0] === 'CharacterBody2D', r.text)
    r = await api({ class: 'Node2D', member: 'rotaton' })
    ok('an unknown member suggests names', r.bad && r.j.did_you_mean?.includes('rotation'), r.text)
    r = await api({ class: 'Node2D', member: 'lerp' })
    ok('a global function asked as a member says it is global', r.bad && /global function/.test(r.j.global), r.text)
    for (const [f, sig] of [['lerp', /^lerp\(from: Variant, to: Variant, weight: Variant\) -> Variant$/], ['randf_range', /^randf_range\(from: float, to: float\) -> float$/], ['move_toward', /^move_toward\(from: float, to: float, delta: float\) -> float$/]]) {
      r = await api({ class: f })
      ok(f + ' is found among the global functions', !r.bad && r.j.global === '@GlobalScope' && sig.test(r.j.sig) && r.j.about?.length > 20 && !BBCODE.test(r.text), r.text)
    }
    r = await api({ class: 'PI' })
    ok('PI is a GDScript constant', !r.bad && r.j.global === '@GDScript' && r.j.kind === 'constant' && /^3\.14159/.test(r.j.value), r.text)
    r = await api({ class: 'Key' })
    ok('a global enum (Key) gives its values, short', !r.bad && r.j.values?.includes('KEY_SPACE=32') && r.text.length < 6000, r.text.length)
    r = await api({ class: 'Player' })
    ok('a class_name script is read from the script', !r.bad && r.j.script === 'res://player.gd' && r.j.extends === 'CharacterBody2D' && r.j.properties?.includes('@export speed: float = 200.0') && r.j.methods?.includes('jump(force: float = 400.0) -> bool') && r.j.signals?.includes('landed(height: float)') && r.j.constants?.includes('State = enum { IDLE=0, RUN=1, JUMP=2 }'), r.text)
    ok('the script\'s ## doc comments are its description, as plain text', r.j.brief === 'The hero the person plays.' && r.j.description === 'Runs and jumps with speed; see jump().', r.text)
    r = await api({ class: 'Player', member: 'speed' })
    ok('a script member carries its doc comment', !r.bad && r.j.about === 'How fast the player runs, in pixels per second.', r.text)
    r = await api({ class: 'Player', member: 'move_and_slide' })
    ok('an engine member of the class a script extends is found', !r.bad && r.j.class === 'Player' && r.j.from === 'CharacterBody2D' && r.j.sig === 'move_and_slide() -> bool', r.text)
    r = await api({ class: 'res://enemy.gd' })
    ok('a script without class_name is read by its path', !r.bad && r.j.extends === 'Player' && r.j.engine_base === 'CharacterBody2D' && r.j.properties?.includes('anger: int'), r.text)
    r = await api({ class: 'res://nope.gd' })
    ok('a missing script says so', r.bad && /No script/.test(r.j.error), r.text)
    r = await api({ class: '' })
    ok('no class is refused with a hint', r.bad && /Give a class name/.test(r.j.error), r.text)
  })

  /* the official Godot cannot hide its window, so it is started far off screen instead */
  if (process.env.FALLBACK === '1' && fs.existsSync(OFFICIAL)) {
    await session('official', { exe: OFFICIAL, spawn: (e, a, o) => spawnReal(e, [...a, '--position', '-4000,-4000'], o) }, async (api, ok) => {
      let r = await api({ class: 'Node2D' })
      ok('Node2D comes from ClassDB, without set_/get_ noise', !r.bad && r.j.from_docs === false && r.j.properties?.includes('position: Vector2 = Vector2(0, 0)') && !r.j.methods?.includes('set_position(position: Vector2) -> void') && r.j.methods?.includes('look_at(point: Vector2) -> void'), r.text)
      r = await api({ class: 'CharacterBody2D', member: 'move_and_slide' })
      ok('a member is found', !r.bad && r.j.members?.[0] === 'move_and_slide() -> bool', r.text)
      r = await api({ class: 'CharacterBody2D', inherited: true })
      ok('inherited:true stays capped', !r.bad && r.text.length < 14000, r.text.length)
      r = await api({ class: 'Vector2' })
      ok('a built-in type says the docs are needed', r.bad && /built-in type/.test(r.j.error), r.text)
      r = await api({ class: 'Player', member: 'move_and_slide' })
      ok('a script class reaches its engine base', !r.bad && r.j.class === 'Player' && r.j.from === 'CharacterBody2D', r.text)
    })
  } else console.log('note: FALLBACK=1 also checks the official Godot (it shows a window off screen)')
} finally {
  if (temp) try { fs.rmSync(data, { recursive: true, force: true }) } catch {}
}
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
