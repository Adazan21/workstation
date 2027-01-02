// godot_project against the real Workstation Engine: builds a rich project on disk (subfolders, 700+ files, an instanced scene,
// class_name and path extends, keys, mouse and joypad input, autoloads, a uid:// main scene, imported art, sound and a model),
// opens it in the editor invisibly (nothing on the person's screen) and checks what the AI is told. node tests/godot-ai-project-test.mjs [data folder]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { godot } from '../app/studio/godot.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
if (!fs.existsSync(path.join(ROOT, 'tools', 'engine', 'WorkstationEngine.exe'))) { console.log('skip: tools/engine/WorkstationEngine.exe is not built'); process.exit(0) }

const temp = !process.argv[2], data = process.argv[2] ? path.resolve(process.argv[2]) : fs.mkdtempSync(path.join(os.tmpdir(), 'godot-ai-project-'))
let passed = 0, failed = 0
const check = (name, cond, info) => { if (cond) { passed++; console.log('pass', name) } else { failed++; console.log('FAIL', name, info === undefined ? '' : '\n   ' + String(info).slice(0, 600)) } }

/* tiny but real assets, so the editor imports them and writes .import files beside them */
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c40000000049454e44ae426082', 'hex')
const wav = () => { const n = 64, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(22050, 24); b.writeUInt32LE(44100, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); return b }
const glb = () => { let j = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'Crate' }] }); while (j.length % 4) j += ' '; const b = Buffer.alloc(20 + j.length); b.write('glTF', 0); b.writeUInt32LE(2, 4); b.writeUInt32LE(b.length, 8); b.writeUInt32LE(j.length, 12); b.write('JSON', 16); b.write(j, 20); return b }
const key = (k, extra = '') => `Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":${extra === 'ctrl'},"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":${k},"key_label":0,"unicode":0,"location":0,"echo":false,"script":null)`
const mouse = i => `Object(InputEventMouseButton,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"button_mask":0,"position":Vector2(0, 0),"global_position":Vector2(0, 0),"factor":1.0,"button_index":${i},"canceled":false,"pressed":false,"double_click":false,"script":null)`
const joyB = i => `Object(InputEventJoypadButton,"resource_local_to_scene":false,"resource_name":"","device":-1,"button_index":${i},"pressure":0.0,"pressed":false,"script":null)`
const joyA = (a, v) => `Object(InputEventJoypadMotion,"resource_local_to_scene":false,"resource_name":"","device":-1,"axis":${a},"axis_value":${v},"script":null)`
const action = (name, evs) => `${name}={\n"deadzone": 0.2,\n"events": [${evs.join('\n, ')}]\n}`

function build(dir) {
  const w = (f, s) => { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s) }
  w('main.tscn', '[gd_scene format=3 uid="uid://cmainscene1"]\n\n[node name="Main" type="Node2D"]\n')
  w('scripts/base.gd', 'class_name Base extends Node\n\nvar hp := 3\n')
  w('scripts/enemy.gd', 'extends "res://scripts/base.gd"\n\nfunc _ready():\n\tpass\n')
  w('scripts/ai/brain.gd', '@tool\n## Thinks for enemies.\nclass_name Brain\nextends Base\n')
  w('scripts/globals.gd', 'extends Node\n\nvar score := 0\n')
  w('scripts/inner.gd', 'extends Node2D\n\nclass Helper extends RefCounted:\n\tpass\n')
  w('scenes/player.tscn', '[gd_scene load_steps=2 format=3 uid="uid://bplayerscn1"]\n\n[ext_resource type="Script" uid="uid://dbrainscr01" path="res://scripts/ai/brain.gd" id="1_br"]\n\n[node name="Player" type="CharacterBody2D" groups=["players"]]\nscript = ExtResource("1_br")\n\n[node name="Sprite" type="Sprite2D" parent="."]\n')
  w('scenes/levels/level1.tscn', '[gd_scene load_steps=2 format=3 uid="uid://clevelone01"]\n\n[ext_resource type="PackedScene" uid="uid://bplayerscn1" path="res://scenes/player.tscn" id="1_pl"]\n\n[node name="Level1" instance=ExtResource("1_pl")]\n\n[node name="Coin" type="Area2D" parent="."]\n')
  /* a stale path with a known uid: Godot follows the uid, and so must the listing */
  w('scenes/levels/level2.tscn', '[gd_scene load_steps=2 format=3 uid="uid://clevelone02"]\n\n[ext_resource type="PackedScene" uid="uid://bplayerscn1" path="res://old/player.tscn" id="1_pl"]\n\n[node name="Level2" instance=ExtResource("1_pl")]\n')
  w('scenes/odd.tscn', '[gd_scene load_steps=2 format=3]\r\n\r\n[sub_resource type="GDScript" id="GDScript_x"]\r\nscript/source = "extends Node\r\n"\r\n\r\n[node name="Say \\"hi\\"" type="Node" groups=["a", "b"]]\r\nscript = SubResource("GDScript_x")\r\n')
  w('scenes/hud.tscn', '[gd_scene format=3]\n\n[node name="Hud" type="CanvasLayer" unique_id=12345]\n\n[node name="Score" type="Label" parent="."]\ntext = "0"\n')
  w('art/hero.png', PNG); w('art/tiles/grass.png', PNG); w('audio/jump.wav', wav()); w('models/crate.glb', glb())
  w('themes/ui.tres', '[gd_resource type="Theme" format=3 uid="uid://cthemeui001"]\n\n[resource]\n')
  w('data/stats.tres', '[gd_resource type="Resource" script_class="Stats" load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://scripts/stats.gd" id="1"]\n\n[resource]\nscript = ExtResource("1")\n')
  w('scripts/stats.gd', 'class_name Stats\nextends Resource\n@export var hp := 1\n')
  w('addons/fancy/plugin.cfg', '[plugin]\n\nname="Fancy Tools"\ndescription=""\nauthor=""\nversion="1"\nscript="fancy.gd"\n')
  w('addons/fancy/fancy.gd', '@tool\nextends EditorPlugin\n'); w('addons/fancy/nodes/fancy_node.gd', 'class_name FancyNode\nextends Node2D\n'); w('addons/fancy/icons/a.png', PNG)
  w('raw/.gdignore', ''); w('raw/source.psd', 'x')
  w('notes.txt', 'design notes\n'); w('data/items.json', '{"sword": 3}\n')
  for (let i = 0; i < 420; i++) w(`data/bulk/a/f${i}.txt`, 'x')
  for (let i = 0; i < 320; i++) w(`data/bulk/b/f${i}.json`, '{}')
  for (let s = 0; s < 15; s++) for (let i = 0; i < 11; i++) w(`data/sets/s${s}/f${i}.txt`, 'x') /* 165 names: past the name budget */
  for (let s = 1; s <= 6; s++) for (let i = 0; i < (s === 1 ? 45 : 40); i++) w(`scripts/gen/g${s}/s${i}.gd`, 'extends Node\n') /* past 40 a folder and 250 in all */
  let p = fs.readFileSync(path.join(dir, 'project.godot'), 'utf8')
  p = p.replace('run/main_scene="res://main.tscn"', 'run/main_scene="uid://cmainscene1"')
  p = p.replace('[rendering]', '[game]\n\ndifficulty=3\n\n[editor]\n\nrun/main_run_args="--x"\n\n[dotnet]\n\nproject/assembly_name="Rich Project"\n\n[display]\n\nwindow/size/viewport_width=1280\nwindow/size/viewport_height=720\nwindow/stretch/mode="canvas_items"\n\n[physics]\n\n2d/default_gravity=500.0\n\n[input]\n\n'
    + [action('jump', [key(32), joyB(0)]), action('shoot', [mouse(1), key(70, 'ctrl')]), action('move_left', [key(65), joyA(0, -1.0)]), action('look', [mouse(2), joyA(3, 1.0)]), action('ui_accept', [key(4194309), key(32), joyB(0), key(69)])].join('\n') + '\n\n[rendering]')
  /* the project's own autoloads (beside Tiffany's game helper when the addon is there; Workstation Engine's built-in link adds none) */
  const mine = 'Globals="*res://scripts/globals.gd"\nMusic="res://scenes/hud.tscn"'
  p = /^\[autoload\]$/m.test(p) ? p.replace(/^\[autoload\]\n\n?/m, s => s + mine + '\n') : p.replace(/\n*$/, '\n\n[autoload]\n\n' + mine + '\n')
  fs.writeFileSync(path.join(dir, 'project.godot'), p)
}

const g = godot({ data, say: () => {}, toast: () => {}, hand: () => ({ on: false }) })
const gone = async pid => { for (let i = 0; i < 100; i++) { try { process.kill(pid, 0) } catch { return } await new Promise(r => setTimeout(r, 200)) } }
let pid = null
try {
  const dir = g.make('Rich Project'); build(dir)
  const o = await g.call('godot_open', { path: dir, invisible: true }); check('the rich project opens', !o.bad, o.text); pid = g.state()?.pid
  /* the addon's scripts compile (Workstation Engine's built-in link puts no addon in the project) */ if (fs.existsSync(path.join(g.state()?.dir ?? '', 'addons', 'tiffany_link'))) { const chk = await g.call('godot_check', { path: 'res://addons/tiffany_link/plugin.gd' }); check('plugin.gd compiles', /^It compiles/.test(chk.text), chk.text) }
  check('the editor is invisible', g.state()?.invisible === true, JSON.stringify(g.state()))
  const r = await g.call('godot_project'), t = String(r.text)
  if (process.env.DUMP) console.log(t)
  const has = (name, re) => check(name, re.test(t), t), hasnt = (name, re) => check(name, !re.test(t), t.match(re)?.[0])
  check('godot_project answers in plain text', !r.bad && t.startsWith('"Rich Project": '), t)
  has('the uid:// main scene is resolved to its res:// path', /^"Rich Project": main res:\/\/main\.tscn, 1280x720, forward_plus\. \d+ files: 6 scenes, 253 scripts\.$/m)
  has('the main scene is marked', /^  main\.tscn: Main \(Node2D\), 1 node \[main\]$/m)
  has('subfolders are listed', /^res:\/\/art\/tiles\/: grass\.png$/m)
  has('imported art is listed under other files', /^res:\/\/art\/: hero\.png$/m)
  has('imported sound is listed', /^res:\/\/audio\/: jump\.wav$/m)
  has('an imported model is listed', /^res:\/\/models\/: crate\.glb$/m)
  hasnt('no .import or .uid side files', /\.(import|uid)\b/)
  hasnt('.godot/ is left out', /\.godot\//)
  hasnt('Tiffany\'s own addon is left out', /tiffany_link|TiffanyGame/)
  hasnt('project.godot and dotfiles are left out', /project\.godot|\.gitignore/)
  has('a big folder is counted by extension', /^res:\/\/data\/bulk\/a\/: 420 files \(420 txt\)$/m)
  has('another big folder is counted', /^res:\/\/data\/bulk\/b\/: 320 files \(320 json\)$/m)
  has('small folders are listed by name', /^res:\/\/data\/sets\/s0\/: f0\.txt, f1\.txt, f2\.txt/m)
  has('past the name budget, folders are counted', /^res:\/\/data\/sets\/s14\/: 11 files \(11 txt\)$/m)
  has('it says the names were capped', /^\(capped: \d+ file names not listed; folders with over 12 other files, or past 150 names in all, are counted by extension\)$/m)
  has('it says descriptions were capped', /^\(capped: \d+ scenes, scripts and resources not described, past 40 in a folder or 250 in all/m)
  has('a run of alike scripts is one line', /^res:\/\/scripts\/gen\/g2\/s0\.gd … s39\.gd \(40 files\): extends Node, 1 line$/m)
  check('the whole answer stays small', t.length < 9000, t.length + ' characters')
  has('a scene root with its type, script and node count', /^  player\.tscn: Player \(CharacterBody2D\), script res:\/\/scripts\/ai\/brain\.gd, 2 nodes$/m)
  has('an instanced root names the scene it instances', /^  level1\.tscn: Level1 \(instance of res:\/\/scenes\/player\.tscn\), 2 nodes$/m)
  has('an instance with a stale path follows its uid', /^  level2\.tscn: Level2 \(instance of res:\/\/scenes\/player\.tscn\), 1 node$/m)
  has('CRLF, escaped names, groups and a built-in script', /^  odd\.tscn: Say "hi" \(Node\), script built-in, 1 node$/m)
  has('newer scene attributes (unique_id) and an autoload mark', /^  hud\.tscn: Hud \(CanvasLayer\), 2 nodes \[autoload Music\]$/m)
  has('class_name and extends on one line', /^  base\.gd: class Base extends Node, 3 lines$/m)
  has('extends "res://other.gd"', /^  enemy\.gd: extends res:\/\/scripts\/base\.gd, 4 lines$/m)
  has('@tool, a doc comment, then class_name and extends', /^res:\/\/scripts\/ai\/brain\.gd: @tool class Brain extends Base, 4 lines$/m)
  has('an inner class does not hide the script\'s own extends', /^  inner\.gd: extends Node2D, 4 lines$/m)
  has('text resources give their type and script class', /^  stats\.tres: Resource \(class Stats\)$/m)
  has('a resource alone in its folder is one line', /^res:\/\/themes\/ui\.tres: Theme$/m)
  has('another addon is one line with its classes', /^res:\/\/addons\/fancy\/: addon "Fancy Tools" \(not enabled\), 4 files \(2 gd, 1 cfg, 1 png\), classes FancyNode$/m)
  has('a .gdignore folder is noted, not walked', /^res:\/\/raw\/: ignored by Godot \(\.gdignore\)$/m); hasnt('nothing inside it', /source\.psd/)
  has('keys and a joypad button', /^  jump: Space \| Joypad button 0 \(Bottom Action\)$/m)
  has('mouse buttons and modifiers', /^  shoot: Left Mouse Button \| Ctrl\+F$/m)
  has('a joypad axis with its direction', /^  move_left: A \| Joypad axis 0 - \(Left Stick X-Axis\)$/m)
  has('another axis', /^  look: Right Mouse Button \| Joypad axis 3 \+ \(Right Stick Y-Axis\)$/m)
  has('a changed built-in action is shown', /^  ui_accept \(changed\): Enter \| Space \| Joypad button 0 \(Bottom Action\) \| E$/m)
  has('unchanged built-ins are only counted', /^Input actions \(\d+ built-in ui_\* unchanged; all:true lists them\):$/m); hasnt('no unchanged ui_ action listed', /^  ui_cancel/m)
  has('autoloads, with and without a global name', /^Autoloads: Globals = res:\/\/scripts\/globals\.gd; Music = res:\/\/scenes\/hud\.tscn \(no global name\)$/m)
  const set = t.slice(t.indexOf('Settings changed'))
  check('settings changed: what the project set', ['display/window/stretch/mode = canvas_items', 'physics/2d/default_gravity = 500', 'game/difficulty = 3', 'rendering/environment/defaults/default_clear_color = #0c0e13ff'].every(s => set.includes(s)), set)
  check('settings changed: not Godot\'s own or editor-only keys', !/config\/features|config\/name|main_scene|viewport_width|rendering_method|dotnet|editor\/run|editor_plugins|autoload\/|input\//.test(set), set)
  const all = await g.call('godot_project', { all: true })
  check('all:true lists the built-in actions too', /^  ui_cancel: Escape/m.test(all.text) && !/unchanged; all:true/.test(all.text), String(all.text).slice(String(all.text).indexOf('Input')))
  /* the editor imports art in the background: wait for its .import files, then they must still not be listed */
  for (let i = 0; i < 60 && !['art/hero.png', 'audio/jump.wav', 'models/crate.glb'].every(f => fs.existsSync(path.join(dir, f + '.import'))); i++) await new Promise(r => setTimeout(r, 500))
  check('the assets were imported', ['art/hero.png', 'audio/jump.wav', 'models/crate.glb'].every(f => fs.existsSync(path.join(dir, f + '.import'))))
  const again = String((await g.call('godot_project')).text)
  check('after importing, .import files are still not listed', !/\.import\b/.test(again) && /^res:\/\/models\/: crate\.glb$/m.test(again), again.match(/.*\.import.*/)?.[0])
} finally {
  await g.quit(); if (pid) await gone(pid)
  if (temp) try { fs.rmSync(data, { recursive: true, force: true, maxRetries: 4, retryDelay: 500 }) } catch { /* Windows can keep the new files locked a while after the editor exits: a detached helper removes them later */ spawn(process.execPath, ['-e', 'const fs = require("fs"); let n = 0; const t = setInterval(() => { try { fs.rmSync(process.argv[1], { recursive: true, force: true }); clearInterval(t) } catch { if (++n > 90) clearInterval(t) } }, 1000)', data], { detached: true, stdio: 'ignore', windowsHide: true }).unref() }
}
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
