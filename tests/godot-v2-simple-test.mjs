// Workstation Engine v2, the simple editor, on the real engine (tools\engine\WorkstationEngine.exe, or WORKSTATION_GODOT; skipped if it
// is not built), invisibly. For someone who only watches Tiffany build: the bar keeps the 2D/3D/Game/Script switch, Open and Save, and
// nothing else; Godot's docks, scene tabs, bottom panel and toolbars are put away; "Your game" lists the levels and what is in the open
// one in plain words. Ctrl+Shift+F12 brings the full editor (v1) back, and again goes back to the simple one.
//   node tests/godot-v2-simple-test.mjs        (temp folders only)
import { godot } from '../app/studio/godot.mjs'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const exe = process.env.WORKSTATION_GODOT || path.join(HERE, '..', 'tools', 'engine', 'WorkstationEngine.exe')
if (!fs.existsSync(exe)) { console.log('skipped: Workstation Engine is not built (engine\\build-engine.cmd)'); process.exit(0) }
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'godot-v2-'))
const g = godot({ data, exe, say: () => {}, toast: () => {}, hand: () => ({ on: false }) })
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms))
const ev = async code => { const r = await g.call('godot_eval', { code }); try { const v = JSON.parse(r.text).result; return typeof v === 'string' ? JSON.parse(v) : v } catch { return { raw: r.text } } }

/* what is on screen: the bar's buttons, Godot's parts, the docks, and "Your game" */
const LOOK = `var base = EditorInterface.get_base_control()
var bar = base.find_child("WorkstationBar", true, false)
var shown = func(n): return n != null and n.is_visible_in_tree()
var btns = []
for b in bar.find_children("*", "BaseButton", true, false):
	if b.is_visible_in_tree():
		btns.append(b.text if b.text != "" else b.tooltip_text)
var first = func(cls): var l = base.find_children("*", cls, true, false); return l[0] if l.size() else null
var toolbar = func(cls):
	var e = first.call(cls)
	if e == null: return null
	for c in e.get_children(true):
		if c is MarginContainer: return c
		if c is BoxContainer: return c.get_child(0, true)
	return null
var dm = {}
for name in ["Scene", "FileSystem", "Inspector", "Signals", "Import"]:
	var d = first.call("SceneTreeDock") if name == "Scene" else base.find_child(name, true, false)
	dm[name] = bool(shown.call(d))
var game = base.find_child("YourGame", true, false)
var rows = []
if game != null:
	for l in game.find_children("*", "Label", true, false):
		if l.is_visible_in_tree(): rows.append(l.text)
return JSON.stringify({"buttons": btns, "scene_tabs": shown.call(first.call("EditorSceneTabs")), "bottom": shown.call(first.call("EditorBottomPanel")),
	"tool2d": shown.call(toolbar.call("CanvasItemEditor")), "tool3d": shown.call(toolbar.call("Node3DEditor")), "toolgame": shown.call(toolbar.call("GameView")),
	"docks": dm, "game": shown.call(game), "rows": rows})`

try {
  const made = await g.call('godot_new', { name: 'Simple', invisible: true })
  check('the project opens invisibly', !made.bad, made.text)
  await g.call('godot_edit', { ops: [{ op: 'new_scene', type: 'Node2D', path: 'res://level_2.tscn', main: false }, { op: 'open_scene', path: 'res://main.tscn' },
    { op: 'add', parent: '.', type: 'CharacterBody2D', name: 'Player' }, { op: 'add', parent: 'Player', type: 'CollisionShape2D', name: 'Shape', props: { shape: { new: 'RectangleShape2D' } } },
    { op: 'add', parent: '.', type: 'StaticBody2D', name: 'Floor' }, { op: 'add', parent: '.', type: 'Label', name: 'Score', props: { text: '0' } }] })
  await g.call('godot_save')
  await nap(4000) /* "Your game" checks the levels every few seconds */
  let s = await ev(LOOK)
  const want = ['2D', '3D', 'Script', 'Game', 'Open', 'Save']
  check('the bar shows only the view switch, Open and Save', JSON.stringify([...(s.buttons ?? [])].sort()) === JSON.stringify([...want].sort()), JSON.stringify(s.buttons))
  check('no scene tabs, no bottom panel (Output, Debugger...)', s.scene_tabs === false && s.bottom === false, JSON.stringify(s))
  check('no toolbars in the 2D, 3D and Game views', s.tool2d === false && s.tool3d === false && s.toolgame === false, JSON.stringify(s))
  check('Godot\'s docks are put away (Scene, FileSystem, Inspector, Signals, Import)', Object.values(s.docks ?? {}).every(v => v === false), JSON.stringify(s.docks))
  check('"Your game" is there', s.game === true, JSON.stringify(s))
  const rows = s.rows ?? []
  check('it lists the levels by plain names', rows.includes('Main') && rows.includes('Level 2'), JSON.stringify(rows))
  check('it says what each thing is in plain words', rows.includes('Player') && rows.includes('a character that moves') && rows.includes('something solid (floor, wall)') && rows.includes('words on screen'), JSON.stringify(rows))
  check('the touch shape is folded away', !rows.includes('Shape'), JSON.stringify(rows))

  /* Ctrl+Shift+F12: the full editor */
  const key = `var e = InputEventKey.new()\ne.keycode = KEY_F12\ne.ctrl_pressed = true\ne.shift_pressed = true\ne.pressed = true\nInput.parse_input_event(e)\nvar u = e.duplicate()\nu.pressed = false\nInput.parse_input_event(u)`
  await ev(key); await nap(1500)
  s = await ev(LOOK)
  check('Ctrl+Shift+F12: the full editor is back (Play and the menu, scene tabs, toolbars, Scene and Inspector)', (s.buttons ?? []).includes('Play') && s.scene_tabs === true && s.tool2d === true && s.docks?.Scene === true && s.docks?.Inspector === true && s.game === false, JSON.stringify(s))
  const kept = await ev('return EditorInterface.get_editor_settings().get_setting("workstation/ui/simple")')
  check('the choice is kept in the editor settings', kept === false, JSON.stringify(kept))
  await ev(key); await nap(1500)
  s = await ev(LOOK)
  check('and again: back to the simple editor', JSON.stringify([...(s.buttons ?? [])].sort()) === JSON.stringify([...want].sort()) && s.docks?.Inspector === false && s.game === true, JSON.stringify(s))
} catch (e) { check('no exception', false, e.stack) }
await g.quit(); await nap(1500)
try { fs.rmSync(data, { recursive: true, force: true }) } catch {}
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
