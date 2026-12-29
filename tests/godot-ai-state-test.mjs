// godot_game_state against the real Workstation Engine: a small platformer plays invisibly (a CharacterBody2D on a floor, one falling
// forever, a RigidBody2D, an Area2D, a Timer, an AnimationPlayer, an autoload, coins spawned while it runs, a node freed every frame and
// a crowd of 320), and the test reads it back as text: live facts, nested paths, methods, clear errors, the node / depth / children
// limits, freed nodes, how short the answer is and how long a call takes. node tests/godot-ai-state-test.mjs [data folder]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { godot } from '../app/studio/godot.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
if (!fs.existsSync(path.join(ROOT, 'tools', 'engine', 'WorkstationEngine.exe'))) { console.log('skip: tools/engine/WorkstationEngine.exe is not built'); process.exit(0) }

const temp = !process.argv[2], data = process.argv[2] ? path.resolve(process.argv[2]) : fs.mkdtempSync(path.join(os.tmpdir(), 'godot-ai-state-'))
let passed = 0, failed = 0
const check = (name, cond, info) => { if (cond) { passed++; console.log('pass', name) } else { failed++; console.log('FAIL', name, info === undefined ? '' : '\n   ' + String(info).slice(0, 700)) } }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const near = (a, b, d) => typeof a === 'number' && Math.abs(a - b) <= d

/* the game: everything is made in main.gd's _ready, so the scene file stays one node */
const GLOBAL = 'extends Node\nvar coins := 7\nvar best := {"time": 12.5}\n'
const PLAYER = `extends CharacterBody2D
const GRAVITY := 980.0
@export var speed := 120.0
var jumps := 0
var hp := 5
var stats := {"luck": 3}
var target: Node = null
var trail: Array = []

func _physics_process(d: float) -> void:
	if not is_on_floor():
		velocity.y += GRAVITY * d
	move_and_slide()

func label() -> String:
	return "P%d" % hp

func scaled(k: float) -> float:
	return k * 2.0
`
const MAIN = `extends Node2D
var score := 0
var spawned := 0
var last_spark: Node = null
var _t := 0.0

func _box(w: float, h: float) -> CollisionShape2D:
	var s := CollisionShape2D.new()
	var r := RectangleShape2D.new()
	r.size = Vector2(w, h)
	s.shape = r
	s.name = "Shape"
	return s

func _body(n: String, at: Vector2) -> CharacterBody2D:
	var b := CharacterBody2D.new()
	b.name = n
	b.set_script(load("res://player.gd"))
	b.position = at
	b.add_child(_box(20, 40))
	add_child(b)
	return b

func _ready() -> void:
	var fl := StaticBody2D.new()
	fl.name = "Floor"
	fl.position = Vector2(400, 500)
	fl.add_child(_box(2000, 40))
	add_child(fl)
	var player := _body("Player", Vector2(200, 400))
	_body("Faller", Vector2(5000, 0))
	var ball := RigidBody2D.new()
	ball.name = "Ball"
	ball.position = Vector2(260, 300)
	var bs := CollisionShape2D.new()
	var c := CircleShape2D.new()
	c.radius = 10.0
	bs.shape = c
	ball.add_child(bs)
	add_child(ball)
	var zone := Area2D.new()
	zone.name = "Zone"
	zone.position = Vector2(230, 430)
	zone.add_child(_box(200, 80))
	add_child(zone)
	var timer := Timer.new()
	timer.name = "Clock"
	timer.wait_time = 120.0
	timer.one_shot = true
	timer.autostart = true
	add_child(timer)
	var marker := Node2D.new()
	marker.name = "Marker"
	add_child(marker)
	var anim := AnimationPlayer.new()
	anim.name = "Anim"
	var lib := AnimationLibrary.new()
	var a := Animation.new()
	a.length = 2.0
	a.loop_mode = Animation.LOOP_LINEAR
	var k := a.add_track(Animation.TYPE_VALUE)
	a.track_set_path(k, "Marker:position:x")
	a.track_insert_key(k, 0.0, 0.0)
	a.track_insert_key(k, 2.0, 100.0)
	lib.add_animation("bob", a)
	anim.add_animation_library("", lib)
	add_child(anim)
	anim.play("bob")
	var level := Node2D.new()
	level.name = "Level"
	level.position = Vector2(100, 0)
	var room := Node2D.new()
	room.name = "Room"
	room.position = Vector2(10, 20)
	var door := Node2D.new()
	door.name = "Door"
	door.position = Vector2(5, 5)
	room.add_child(door)
	level.add_child(room)
	add_child(level)
	var coins := Node2D.new()
	coins.name = "Coins"
	add_child(coins)
	var ghost := Node.new()
	player.target = ghost
	player.trail = [ghost, player]
	ghost.free()
	var crowd := Node2D.new()
	crowd.name = "Crowd"
	for i in 320:
		var n := Node2D.new()
		n.name = "N%d" % i
		n.position = Vector2(i, i)
		crowd.add_child(n)
	add_child(crowd)

func _process(delta: float) -> void:
	_t += delta
	if _t >= 0.25:
		_t = 0.0
		var coin := Node2D.new()
		coin.name = "Coin%d" % spawned
		$Coins.add_child(coin)
		spawned += 1
	var spark := Node2D.new()
	spark.name = "Spark"
	add_child(spark)
	spark.queue_free()
	last_spark = spark
`
const SCENE = '[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://main.gd" id="1_m"]\n\n[node name="Main" type="Node2D"]\nscript = ExtResource("1_m")\n'

const g = godot({ data, say: () => {}, toast: () => {}, hand: () => ({ on: false }) })
const gone = async pid => { for (let i = 0; i < 100; i++) { try { process.kill(pid, 0) } catch { return true } await sleep(200) } return false }
const S = async (q = {}) => { const t = Date.now(), r = await g.call('godot_game_state', q); let j = null; try { j = JSON.parse(r.text) } catch {} return { r, j: j ?? {}, ms: Date.now() - t } }
const node = (s, p) => (s.j.nodes ?? []).find(e => e.path === p)
let pid = null
try {
  const dir = g.make('State Test')
  for (const [f, t] of [['global.gd', GLOBAL], ['player.gd', PLAYER], ['main.gd', MAIN], ['main.tscn', SCENE]]) fs.writeFileSync(path.join(dir, f), t)
  const pg = path.join(dir, 'project.godot'), AL = 'Global="*res://global.gd"\n'
  let pt = fs.readFileSync(pg, 'utf8').replace(/\r\n/g, '\n'); pt = /^\[autoload\]$/m.test(pt) ? pt.replace(/^\[autoload\]\n\n?/m, s => s + AL) : pt.replace(/\n*$/, '\n\n[autoload]\n\n' + AL); fs.writeFileSync(pg, pt)
  const o = await g.call('godot_open', { path: dir, invisible: true }); check('the project opens invisibly', !o.bad, o.text); pid = g.state()?.pid
  /* the addon's scripts compile (Workstation Engine's built-in link puts no addon in the project) */ if (fs.existsSync(path.join(g.state()?.dir ?? '', 'addons', 'tiffany_link'))) for (const f of ['game.gd', 'ai_view.gd']) { const ck = await g.call('godot_check', { path: 'res://addons/tiffany_link/' + f }); check(f + ' compiles', /^It compiles/.test(ck.text), ck.text) }

  const off = await S(); check('before the game runs: a clear error', off.r.bad && /not running/.test(off.r.text), off.r.text)
  const run = await g.call('godot_run'); check('the game runs', !run.bad, run.text)
  /* wait until the player and the ball have landed */
  let s; const t0 = Date.now()
  for (let i = 0; i < 60; i++) { s = await S({ get: ['Player:is_on_floor', 'Ball:sleeping', ':spawned'] }); const v = s.j.values ?? {}; if (v['Player:is_on_floor'] === true && v['Ball:sleeping'] === true && v[':spawned'] >= 2) break; await sleep(250) }
  check('the game answers and settles', s.j.values?.['Player:is_on_floor'] === true, s.r.text); console.log(`   settled after ${Date.now() - t0} ms`)

  /* live facts */
  s = await S({ get: ['Player', 'Faller', 'Zone', 'Clock', 'Anim', 'Marker:position:x', 'Ball'] })
  const v = s.j.values ?? {}, P = v.Player ?? {}
  check('player on the floor, at rest, hitting the floor', P.on_floor === true && P.velocity?.[0] === 0 && P.velocity?.[1] === 0 && P.hit?.includes('Floor') && near(P.position?.[1], 460, 0.5), JSON.stringify(P))
  check('a bare node read has script variables, non-exported too, and no repeated global_position', P.hp === 5 && P.jumps === 0 && P.stats?.luck === 3 && !('global_position' in P) && !('on_wall' in P), JSON.stringify(P))
  const F1 = v.Faller ?? {}
  await sleep(300)
  const F2 = (await S({ get: ['Faller'] })).j.values?.Faller ?? {}
  check('a falling body: not on the floor, falling faster', F1.on_floor === false && F1.velocity?.[1] > 0 && F2.velocity?.[1] > F1.velocity?.[1] && F2.position?.[1] > F1.position?.[1], JSON.stringify([F1, F2]))
  check('the area lists exactly what touches it', JSON.stringify([...(v.Zone?.touching ?? [])].sort()) === '["Ball","Player"]', JSON.stringify(v.Zone))
  check('the timer counts down from 120 in step with the clock', v.Clock?.running === true && near(v.Clock?.time_left + s.j.clock?.seconds, 120, 0.6), JSON.stringify([v.Clock, s.j.clock]))
  check('the animation playing, where it is and its length', v.Anim?.playing === 'bob' && v.Anim?.length === 2 && v.Anim?.at >= 0 && v.Anim?.at < 2 && near(v['Marker:position:x'], v.Anim?.at * 50, 3), JSON.stringify([v.Anim, v['Marker:position:x']]))
  check('a resting rigid body: still and asleep', v.Ball?.sleeping === true && v.Ball?.linear_velocity?.[0] === 0, JSON.stringify(v.Ball))

  /* paths */
  const want = { 'Level/Room/Door:position:x': 5, 'Level/Room/Door:global_position': [115, 25], 'Player/Shape:shape:size:x': 20, 'Player:stats:luck': 3, 'Player:trail:1:hp': 5, 'Player:trail:-1:hp': 5, 'Global:best:time': 12.5, '/root/Global:coins': 7, ':score': 0, 'Player:label': 'P5', 'Player:is_on_floor': true, 'Player:get_floor_normal:y': -1, 'Player:target': null, 'Player:trail:0': null, 'Player:speed': 120 }
  s = await S({ get: Object.keys(want) })
  for (const [p, w] of Object.entries(want)) check('reads ' + p, JSON.stringify(s.j.values?.[p]) === JSON.stringify(w), JSON.stringify(s.j.values?.[p]))
  const bad = { 'Nope:x': /no node Nope: \. has no child Nope \(it has .*Player/, 'Level/Rom/Door': /Level has no child Rom; did you mean Room\?/, 'Player:hpp': /has no property or method hpp; did you mean hp\?/, 'Player:nope': /Player \(CharacterBody2D\) has no property or method nope/, 'Player:scaled': /needs 1 argument/, 'Player:stats:nope': /no key nope \(it has luck\)/, 'Player:trail:5': /no index 5 \(it has 2 items\)/, 'Player:position:q': /Player:position has no q/, 'Player:target:x': /null \(or freed\)/, '/root/Nope:x': /\/root has no child Nope/ }
  s = await S({ get: Object.keys(bad) })
  for (const [p, re] of Object.entries(bad)) check('error for ' + p, re.test(s.j.values?.[p]?.error ?? ''), JSON.stringify(s.j.values?.[p]))
  const nn = await S({ node: 'Nope' }); check('a missing tree node is a failed call that says what is there', nn.r.bad && /it has Floor, Player/.test(nn.j.error), nn.r.text)

  /* the tree, and its limits */
  s = await S()
  const Pn = node(s, 'Player') ?? {}, all = s.j.nodes ?? []
  check('the tree carries live facts and script variables', Pn.live?.on_floor === true && Pn.props?.hp === 5 && Pn.script === 'res://player.gd', JSON.stringify(Pn))
  check('nothing said twice: no global_position, no position equal to world_at, no screen equal to world', all.every(e => !e.live?.global_position) && !('position' in (Pn.props ?? {})) && all.every(e => !e.screen || JSON.stringify(e.screen) !== JSON.stringify(e.world)) && all.every(e => !e.screen_at || JSON.stringify(e.screen_at) !== JSON.stringify(e.world_at)), JSON.stringify(Pn))
  check('no engine-internal signal connections, no empty props', all.every(e => !(e.signals ?? []).some(x => x.includes('::'))) && all.every(e => !e.props || Object.keys(e.props).length), JSON.stringify(all.find(e => e.signals)))
  check('local position kept where it differs from world_at', node(s, 'Level/Room/Door')?.props?.position?.[0] === 5 && node(s, 'Level/Room/Door')?.world_at?.[0] === 115, JSON.stringify(node(s, 'Level/Room/Door')))
  const more = all.find(e => e.path === 'Crowd/…')
  check('a crowd past 20 children is one line counting the rest by type', more?.more === 300 && more?.types?.Node2D === 300 && node(s, 'Crowd/N19') && !node(s, 'Crowd/N20'), JSON.stringify(more))
  check('the autoload\'s variables come with the tree', s.j.autoloads?.Global?.coins === 7 && s.j.autoloads?.Global?.best?.time === 12.5 && !s.j.autoloads?.TiffanyGame, JSON.stringify(s.j.autoloads))
  check('the whole tree is short', s.r.text.length < 7000, s.r.text.length + ' chars')
  check('not_shown counts what was left out', s.j.not_shown >= 300, s.j.not_shown)
  const d0 = await S({ node: 'Player', depth: 0 })
  check('depth 0: only the node, with its child count', d0.j.nodes?.length === 1 && d0.j.nodes[0].children === 1 && d0.j.not_shown === 1, JSON.stringify(d0.j.nodes))
  const d1 = await S({ depth: 1 })
  check('depth 1: the root and its children only', d1.j.nodes?.length > 5 && d1.j.nodes.every(e => e.path === '.' || !e.path.includes('/')) && node(d1, 'Crowd')?.children === 320, d1.r.text.slice(0, 400))
  const m5 = await S({ max: 5 })
  check('max 5: five nodes, the rest counted', m5.j.nodes?.length === 5 && m5.j.not_shown > 330, JSON.stringify([m5.j.nodes?.length, m5.j.not_shown]))
  const br = await S({ brief: true, node: 'Player' })
  check('brief: no properties, live facts kept', br.j.nodes?.every(e => !e.props) && br.j.nodes?.[0]?.live?.on_floor === true, br.r.text)
  const both = await S({ get: [':score'], tree: true, depth: 0 })
  check('get with tree:true gives both', both.j.values?.[':score'] === 0 && both.j.nodes?.length === 1, both.r.text)
  const str = await S({ get: 'Player:hp' })
  check('get as one string works too', str.j.values?.['Player:hp'] === 5, str.r.text)
  const auto = await S({ node: 'Global' })
  check('the tree can start at an autoload', auto.j.nodes?.[0]?.props?.coins === 7, auto.r.text)

  /* made while it runs, and freed */
  const c1 = await S({ node: 'Coins', children: 1000 }), n1 = (c1.j.nodes ?? []).length - 1
  await sleep(800)
  const c2 = await S({ node: 'Coins', children: 1000, get: [':spawned'] }), n2 = (c2.j.nodes ?? []).length - 1
  check('nodes made while the game runs appear', n1 >= 2 && n2 > n1 && node(c2, 'Coins/Coin0') && n2 === c2.j.values?.[':spawned'], JSON.stringify([n1, n2, c2.j.values]))
  let ok = true, last = null
  for (let i = 0; i < 15; i++) { last = await S({ get: ['.', ':last_spark', 'Player:target', 'Player:trail'], tree: true, max: 40 }); if (last.r.bad || !last.j.values) { ok = false; break } }
  check('freed nodes (every frame, and held in variables) never break it', ok && last.j.values?.['Player:target'] === null, last?.r.text.slice(0, 500))
  const er = await g.call('godot_errors', {})
  check('and the game raised no script errors', !/"game":\[\{/.test(er.text) && !/"stopped"/.test(er.text), er.text.slice(0, 600))

  /* cost: a full tree of 330+ nodes against a single value; the round trip includes the editor's own 0.1 s wait for the game's answer */
  const big = await S({ max: 1000, children: 1000 }), one = await S({ get: [':score'] })
  console.log(`   full tree: ${big.j.nodes?.length} nodes, ${big.r.text.length} chars, ${big.ms} ms; one value: ${one.ms} ms`)
  check('a 330+ node tree in one call, quickly', big.j.nodes?.length >= 330 && !big.j.not_shown && big.ms < 600 && big.ms - one.ms < 250, JSON.stringify([big.j.nodes?.length, big.ms, one.ms]))
  check('about 80 characters a plain node', big.r.text.length / big.j.nodes.length < 110, big.r.text.length / big.j.nodes.length)

  await g.call('godot_stop')
  const after = await S(); check('after stopping: a clear error', after.r.bad && /not running/.test(after.r.text), after.r.text)
} catch (e) { failed++; console.log('FAIL the test itself', e?.stack ?? e) } finally {
  await g.quit()
  if (pid && !(await gone(pid))) { try { process.kill(pid) } catch {} } /* only the engine this test started */
  if (temp) try { fs.rmSync(data, { recursive: true, force: true }) } catch {}
}
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
