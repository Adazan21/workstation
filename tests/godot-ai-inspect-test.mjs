// godot_inspect against the real Workstation Engine: opens a project invisibly (nothing on the person's screen), builds a 2D scene
// (Controls plain and anchored, a container, an instanced sub-scene, saved signal connections, groups, embedded resources, script
// exports, class_name), a 3D scene (mesh, camera, lights, collision shape) and a 520-coin scene, and checks the text answer says every
// fact once, drops default noise and stays readable when capped. node tests/godot-ai-inspect-test.mjs [data folder]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { godot, inspectText } from '../app/studio/godot.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ENGINE = path.join(ROOT, 'tools', 'engine', 'WorkstationEngine.exe')
if (!fs.existsSync(ENGINE)) { console.log('skip: tools/engine/WorkstationEngine.exe is not built'); process.exit(0) }

const temp = !process.argv[2], data = process.argv[2] ? path.resolve(process.argv[2]) : fs.mkdtempSync(path.join(os.tmpdir(), 'godot-ai-inspect-'))
let passed = 0, failed = 0
const check = (name, cond, info) => { if (cond) { passed++; console.log('pass', name) } else { failed++; console.log('FAIL', name, info === undefined ? '' : '\n   ' + String(info).slice(0, 900)) } }
const gone = async pid => { for (let i = 0; i < 100; i++) { try { process.kill(pid, 0) } catch { return } await new Promise(r => setTimeout(r, 200)) } }
/* the line for one node path ("." is the root); lines start with the path and a space */
const line = (t, p) => String(t).split('\n').find(l => l.startsWith(p + ' ')) ?? ''

const MAIN = `extends Node2D
@export var speed := 100.0
@export var hp := 3
@export var tag := "x"
@export var far := 10.0
@export var target: Node2D
var plain := 5
func _on_go_pressed():
\tpass
func _on_play(_n):
\tpass
`

/* the text formatter on its own: repeats dropped, keys unquoted, "new" first */
{
  const t = inspectText({ scene: 'res://a.tscn', main: 'res://a.tscn', screen: { w: 100, h: 50, camera: null }, total: 3, shown: 2, capped: true, nodes: [
    { path: '.', type: 'Node2D', world_at: [0, 0], screen_at: [0, 0], props: { m: { size: [1, 2], new: 'BoxMesh', 'a b': 1 } } },
    { path: 'A', type: 'Sprite2D', world: [1, 2, 3, 4], screen: [1, 2, 3, 4], props: { position: [5, 5] }, world_at: undefined },
    { path: 'B', type: 'Marker2D', world_at: [7, 7], screen_at: [8, 8], props: { position: [7, 7] } },
    { path: '.', more: 4, nodes: 9, kinds: { 'Area2D coin.tscn': 4 } }] })
  check('text: header names the scene, the screen and the cap', /^Scene res:\/\/a\.tscn \(the main scene\)\. Game screen 100x50, camera none\. 3 nodes, 2 shown/.test(t), t)
  check('text: the root shows no repeated position or screen point', line(t, '.') === '. Node2D | m={new:"BoxMesh",size:[1,2],"a b":1}', line(t, '.'))
  check('text: screen is left out when it equals world', line(t, 'A') === 'A Sprite2D world=[1,2,3,4] | position=[5,5]', line(t, 'A'))
  check('text: at is left out when it equals position, screen_at kept when it differs', line(t, 'B') === 'B Marker2D screen_at=[8,8] | position=[7,7]', line(t, 'B'))
  check('text: a "more" line counts what was left out by kind', t.includes('… +4 more (9 nodes): Area2D coin.tscn x4'), t)
}

const g = godot({ data, say: () => {}, toast: () => {}, hand: () => ({ on: false }) })
let pid = null
const call = async (n, q = {}) => { const r = await g.call(n, q); if (process.env.DUMP) console.log('==', n, JSON.stringify(q).slice(0, 100), '\n' + r.text); return r }
const eval_ = async code => { const r = await call('godot_eval', { code }); if (r.bad || /ERROR/.test(r.text)) console.log('note: eval said', r.text.slice(0, 300)); return r }
const inspect = async (q = {}) => { const r = await call('godot_inspect', q); return { bad: !!r.bad, t: String(r.text) } }
try {
  const o = await call('godot_new', { name: 'Inspect', invisible: true }); check('the project opens invisibly', !o.bad && /invisibly/.test(o.text), o.text); pid = g.state()?.pid
  if (o.bad) throw Error('no engine')
  const dir = g.state().dir
  /* the addon's scripts compile (Workstation Engine's built-in link puts no addon in the project) */ if (fs.existsSync(path.join(g.state()?.dir ?? '', 'addons', 'tiffany_link'))) for (const f of ['ai_view.gd', 'plugin.gd']) { const r = await call('godot_check', { path: 'res://addons/tiffany_link/' + f }); check(f + ' compiles', /^It compiles/.test(r.text), r.text) }

  /* ---- the 2D scene */
  await call('godot_script', { path: 'res://main.gd', code: MAIN })
  await call('godot_script', { path: 'res://hero.gd', code: 'class_name Hero\nextends Sprite2D\n@export var lives := 3\n' })
  await call('godot_edit', { ops: [{ op: 'new_scene', type: 'Node2D', path: 'res://enemy.tscn' }, { op: 'add', parent: '.', type: 'Sprite2D', name: 'Body', props: { position: [4, 4] } }, { op: 'add', parent: '.', type: 'CollisionShape2D', name: 'Hit', props: { shape: { new: 'CircleShape2D', radius: 12 } } }] })
  await call('godot_save')
  const built = await call('godot_edit', { ops: [{ op: 'open_scene', path: 'res://main.tscn' }, { op: 'attach', node: '.', script: 'res://main.gd' }, { op: 'set', node: '.', props: { speed: 250 } },
    { op: 'add', parent: '.', type: 'Sprite2D', name: 'Hero', props: { position: [100, 50], rotation: 0.5, texture: { new: 'GradientTexture2D', width: 32, height: 32 } } },
    { op: 'attach', node: 'Hero', script: 'res://hero.gd' },
    { op: 'add', parent: '.', type: 'StaticBody2D', name: 'Wall', props: { position: [400, 300] } },
    { op: 'add', parent: 'Wall', type: 'CollisionShape2D', name: 'Shape', props: { shape: { new: 'RectangleShape2D', size: [64, 32] } } },
    { op: 'add', parent: '.', scene: 'res://enemy.tscn', name: 'Enemy', props: { position: [200, 200] } },
    { op: 'add', parent: 'Enemy', type: 'Marker2D', name: 'Added', props: { position: [10, 0] } },
    { op: 'add', parent: '.', type: 'CanvasLayer', name: 'UI' },
    { op: 'add', parent: 'UI', type: 'Control', name: 'Hud', props: { position: [10, 10], size: [300, 100] } },
    { op: 'add', parent: 'UI/Hud', type: 'Label', name: 'Score', props: { position: [5, 5], size: [120, 30], text: 'Score: 0' } },
    { op: 'add', parent: 'UI/Hud', type: 'Button', name: 'Go', props: { text: 'Go' } },
    { op: 'add', parent: 'UI', type: 'ColorRect', name: 'Full', props: { color: '#00000080' } },
    { op: 'add', parent: 'UI', type: 'VBoxContainer', name: 'Menu', props: { position: [600, 10], size: [200, 100] } },
    { op: 'add', parent: 'UI/Menu', type: 'Button', name: 'Play', props: { text: 'Play' } }] })
  check('the 2D scene is built', !built.bad, built.text)
  await eval_(`var go = root.get_node("UI/Hud/Go")
go.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
root.get_node("UI/Full").set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
go.pressed.connect(Callable(root, "_on_go_pressed"), CONNECT_PERSIST)
root.get_node("UI/Menu/Play").pressed.connect(Callable(root, "_on_play").bind(7), CONNECT_PERSIST | CONNECT_DEFERRED)
root.get_node("Hero").add_to_group("players", true)
root.target = root.get_node("Hero")
var gh = Sprite2D.new()
gh.name = "Ghost"
gh.visible = false
root.add_child(gh)
gh.owner = root`)
  await call('godot_save')
  /* read back from disk, so what is listed is what was saved (the persist flag, the persistent group) */
  await eval_('EditorInterface.reload_scene_from_path("res://main.tscn")')
  const tscn = fs.readFileSync(path.join(dir, 'main.tscn'), 'utf8')
  check('the saved scene has the connection and the group', /\[connection signal="pressed" from="UI\/Hud\/Go" to="\." method="_on_go_pressed"\]/.test(tscn) && /groups=\["players"\]/.test(tscn), tscn.slice(-600))

  let { bad, t } = await inspect()
  check('inspect answers', !bad && t.startsWith('Scene res://main.tscn (the main scene). Game screen 1152x648, camera none. 14 nodes.'), t)
  check('script exports: only the one that differs from its default, a node export by path', line(t, '.') === '. Node2D script=res://main.gd | speed=250 target="<Sprite2D Hero>"', line(t, '.'))
  const hero = line(t, 'Hero')
  check('class_name, script, group, degrees and an embedded texture', /^Hero Sprite2D class=Hero script=res:\/\/hero\.gd groups=players world=\[/.test(hero) && hero.includes('rotation_degrees=28.648') && hero.includes('texture={new:"GradientTexture2D",height:32,width:32}') && !hero.includes('lives'), hero)
  check('an embedded shape, with its global box', line(t, 'Wall/Shape') === 'Wall/Shape CollisionShape2D world=[368,284,64,32] | shape={new:"RectangleShape2D",size:[64,32]}', line(t, 'Wall/Shape'))
  check('a plain Control: position, size and global box, no offset or anchor noise', line(t, 'UI/Hud') === 'UI/Hud Control world=[10,10,300,100] | position=[10,10] size=[300,100]', line(t, 'UI/Hud'))
  check('a Control inside a plain one gets its global box', line(t, 'UI/Hud/Score') === 'UI/Hud/Score Label world=[15,15,120,30] | position=[5,5] size=[120,30] text="Score: 0"', line(t, 'UI/Hud/Score'))
  check('an anchored Control names its preset, with the saved signal', line(t, 'UI/Hud/Go') === 'UI/Hud/Go Button signals=[pressed -> .:_on_go_pressed] world=[280,79,30,31] | anchors="bottom_right" position=[270,69] size=[30,31] text="Go"', line(t, 'UI/Hud/Go'))
  check('a full-rect Control', line(t, 'UI/Full') === 'UI/Full ColorRect world=[0,0,1152,648] | anchors="full_rect" color="#00000080" size=[1152,648]', line(t, 'UI/Full'))
  check('a container child: size from the container, flags and binds on its signal', line(t, 'UI/Menu/Play') === 'UI/Menu/Play Button signals=[pressed -> .:_on_play (deferred, binds [7])] world=[600,10,200,31] | size=[200,31] text="Play"', line(t, 'UI/Menu/Play'))
  check('no offset_, anchor_, layout_mode or empty properties anywhere', !/offset_|anchor_|layout_mode|anchors_preset|\{\}|"depth"| \| ?$/m.test(t), t)
  check('an instance is one node saying how much it holds', line(t, 'Enemy') === 'Enemy Node2D scene=res://enemy.tscn (2 nodes inside) | position=[200,200]' && !t.includes('Enemy/Body'), line(t, 'Enemy'))
  check('a node this scene added under the instance is listed', line(t, 'Enemy/Added') === 'Enemy/Added Marker2D at=[210,200] | position=[10,0]', line(t, 'Enemy/Added'))
  check('a hidden node says so', line(t, 'Ghost').startsWith('Ghost Sprite2D hidden') && line(t, 'Ghost').endsWith('| visible=false'), line(t, 'Ghost'))
  check('the text is compact', t.length < 2200, t.length)

  await eval_('root.set_editable_instance(root.get_node("Enemy"), true)');
  ({ t } = await inspect({ node: 'Enemy' }))
  check('editable children are listed too', line(t, 'Enemy/Body') === 'Enemy/Body Sprite2D world=[204,204,1,1] | position=[4,4]' && line(t, 'Enemy/Hit').includes('shape={new:"CircleShape2D",radius:12}') && !line(t, 'Enemy').includes('inside'), t)
  await eval_('root.set_editable_instance(root.get_node("Enemy"), false)')

  const whole = (await inspect()).t, dot = (await inspect({ node: '.' })).t, dotslash = (await inspect({ node: './UI/Hud' })).t
  check('node "." is the whole scene', dot === whole, dot)
  check('"./UI/Hud" is that branch, paths still from the root', dotslash.split('\n').slice(2).map(l => l.split(' ')[0]).join(',') === 'UI/Hud,UI/Hud/Score,UI/Hud/Go', dotslash)
  ;({ t } = await inspect({ node: '.', depth: 0 }))
  check('depth 0 is just that node, counting what is below', t.split('\n').length === 3 && line(t, '.').includes('+13 nodes below (depth limit)') && /14 nodes, 1 shown/.test(t), t)
  ;({ bad, t } = await inspect({ node: 'Wal' }))
  check('a wrong path says what is there', bad && /did you mean Wall\?/.test(t), t)
  ;({ bad, t } = await inspect({ node: '/root' }))
  check('a path outside the scene is refused', bad && /not in the open scene/.test(t), t)
  ;({ t } = await inspect({ node: 'Wall/Shape', all: true }))
  check('all:true lists every stored property', /disabled=false/.test(t) && /z_index=0/.test(t) && /shape=\{new:"RectangleShape2D"/.test(t), t)

  /* a method the connection calls goes away; an infinite number is still valid JSON */
  await call('godot_script', { path: 'res://main.gd', code: MAIN.replace('func _on_go_pressed():\n\tpass\n', '') })
  await eval_('root.far = INF')
  ;({ bad, t } = await inspect({ node: '.', depth: 1 }))
  const goLine = line((await inspect({ node: 'UI/Hud/Go' })).t, 'UI/Hud/Go')
  check('a connection to a missing method is flagged', goLine.includes('signals=[pressed -> .:_on_go_pressed (NO SUCH METHOD)]'), goLine)
  check('inf comes through as text', !bad && line(t, '.').includes('far="inf"'), line(t, '.'))

  /* ---- the 3D scene */
  const b3 = await call('godot_edit', { ops: [{ op: 'new_scene', type: 'Node3D', path: 'res://level.tscn' },
    { op: 'add', parent: '.', type: 'MeshInstance3D', name: 'Box', props: { mesh: { new: 'BoxMesh', size: [2, 1, 1], material: { new: 'StandardMaterial3D', albedo_color: '#ff0000' } }, position: [0, 0.5, 0] } },
    { op: 'add', parent: '.', type: 'Camera3D', name: 'Cam', props: { position: [0, 2, 6], current: true } },
    { op: 'add', parent: '.', type: 'DirectionalLight3D', name: 'Sun', props: { rotation: [-0.8, 0.3, 0] } },
    { op: 'add', parent: '.', type: 'OmniLight3D', name: 'Lamp', props: { position: [2, 2, 0], omni_range: 3 } },
    { op: 'add', parent: '.', type: 'StaticBody3D', name: 'Floor', props: { position: [0, -1, 0] } },
    { op: 'add', parent: 'Floor', type: 'CollisionShape3D', name: 'Shape', props: { shape: { new: 'BoxShape3D', size: [10, 0.2, 10] } } },
    { op: 'add', parent: '.', type: 'Marker3D', name: 'Spawn', props: { position: [1, 0, -2] } },
    { op: 'add', parent: '.', type: 'Marker3D', name: 'Behind', props: { position: [0, 2, 10] } }] })
  check('the 3D scene is built', !b3.bad, b3.text)
  await call('godot_save')
  ;({ t } = await inspect())
  check('3D: header names its camera', t.startsWith('Scene res://level.tscn, main scene res://main.tscn. Game screen 1152x648, camera Cam. 9 nodes.'), t)
  check('3D: a mesh with its world box, screen box and nested material', /^Box MeshInstance3D world=\[-1,0,-0\.5,2,1,1\] screen=\[499\.\d+,388\.\d+,153\.\d+,88\.\d+\] \| mesh=\{new:"BoxMesh",material:\{new:"StandardMaterial3D",albedo_color:"#ff0000ff"\},size:\[2,1,1\]\} position=\[0,0\.5,0\]$/.test(line(t, 'Box')), line(t, 'Box'))
  check('3D: the camera faces forward, position instead of a transform', line(t, 'Cam') === 'Cam Camera3D facing=[0,0,-1] | current=true position=[0,2,6]', line(t, 'Cam'))
  check('3D: a sun has a direction, no box', /^Sun DirectionalLight3D facing=\[-0\.206,-0\.717,-0\.666\] \| rotation_degrees=\[-45\.837,17\.189,0\]$/.test(line(t, 'Sun')), line(t, 'Sun'))
  check('3D: an omni light has its reach as a box', line(t, 'Lamp').startsWith('Lamp OmniLight3D world=[-1,-1,-3,6,6,6] screen=['), line(t, 'Lamp'))
  check('3D: a collision shape has its world box and screen box', line(t, 'Floor/Shape').startsWith('Floor/Shape CollisionShape3D world=[-5,-1.1,-5,10,0.2,10] screen=[') && line(t, 'Floor/Shape').endsWith('| shape={new:"BoxShape3D",size:[10,0.2,10]}'), line(t, 'Floor/Shape'))
  check('3D: a point in front of the camera lands on screen', /^Spawn Marker3D screen_at=\[628\.\d+,429\.\d+\] \| position=\[1,0,-2\]$/.test(line(t, 'Spawn')), line(t, 'Spawn'))
  check('3D: a point behind the camera says so', line(t, 'Behind') === 'Behind Marker3D screen_at="behind the camera" | position=[0,2,10]', line(t, 'Behind'))
  check('3D: no transform literals', !/Transform3D|transform=/.test(t), t)

  /* ---- a big scene: 520 coins (1,040 nodes) between the scene's other nodes */
  await call('godot_edit', { ops: [{ op: 'open_scene', path: 'res://main.tscn' }] })
  await eval_(`var c = Node2D.new()
c.name = "Coins"
root.add_child(c)
c.owner = root
for i in 520:
\tvar a = Area2D.new()
\ta.name = "Coin%d" % i
\ta.position = Vector2(i * 10, 0)
\tc.add_child(a)
\ta.owner = root
\tvar s = CollisionShape2D.new()
\ts.name = "S"
\ta.add_child(s)
\ts.owner = root
var after = Node2D.new()
after.name = "After"
root.add_child(after)
after.owner = root`)
  const t0 = Date.now()
  ;({ bad, t } = await inspect())
  const ms = Date.now() - t0
  check('big: it says it was capped, and how much there is', !bad && /\. 1056 nodes, \d+ shown; "\+N more" and "below" count what was left out/.test(t), t.split('\n')[0])
  check('big: a run of alike coins shows a few, then counts the rest by kind', line(t, 'Coins/Coin19') !== '' && line(t, 'Coins/Coin20') === '' && t.includes('Coins/… +500 more (1000 nodes): Area2D x500'), t.slice(-400))
  check('big: what comes after the run is still listed', line(t, 'After') === 'After Node2D' && line(t, 'UI/Menu/Play') !== '', line(t, 'After'))
  check('big: it stays short and quick', t.length < 6000 && ms < 10000, t.length + ' chars, ' + ms + ' ms')
  ;({ t } = await inspect({ node: 'Coins', max: 30 }))
  check('big: a smaller max shows fewer of the run', line(t, 'Coins/Coin9') !== '' && line(t, 'Coins/Coin10') === '' && t.includes('Coins/… +510 more (1020 nodes): Area2D x510'), t.slice(-300))
  ;({ t } = await inspect({ node: 'Coins', max: 1100 }))
  check('big: a big enough max lists every coin', line(t, 'Coins/Coin519/S') !== '' && !t.includes('more (') && /1041 nodes\./.test(t), t.split('\n')[0])
  ;({ t } = await inspect({ max: 12 }))
  check('big: a tiny cap still ends with counts, not silence', t.split('\n').length < 30 && /… \+\d+ more/.test(t), t)
} catch (e) {
  check('the run finishes', false, e?.stack ?? e)
} finally {
  await g.quit(); if (pid) await gone(pid)
  if (temp) try { fs.rmSync(data, { recursive: true, force: true }) } catch {}
}
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
