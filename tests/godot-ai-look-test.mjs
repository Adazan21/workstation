// godot_look against the real Workstation Engine: builds test scenes (Camera2D zoom, offset, anchors, limits and rotation, canvas layers,
// z order, y-sort, hidden and off-screen nodes, sprites, tiles, UI, a perspective and an orthographic Camera3D, 2D over 3D), reads each
// one in the editor (worked out) and in the running game (exact), checks the two agree, and checks the game's boxes against the pixels
// of a game snapshot. The editor runs invisibly. node tests/godot-ai-look-test.mjs [data folder]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { godot } from '../app/studio/godot.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
if (!fs.existsSync(path.join(ROOT, 'tools', 'engine', 'WorkstationEngine.exe'))) { console.log('skip: tools/engine/WorkstationEngine.exe is not built'); process.exit(0) }

const temp = !process.argv[2], data = process.argv[2] ? path.resolve(process.argv[2]) : fs.mkdtempSync(path.join(os.tmpdir(), 'godot-ai-look-'))
let passed = 0, failed = 0
const check = (name, cond, info) => { if (cond) { passed++; console.log('pass', name) } else { failed++; console.log('FAIL', name, info === undefined ? '' : '\n   ' + String(info).slice(0, 900)) } }
const nap = ms => new Promise(r => setTimeout(r, ms))

/* the scenes, built inside the editor so they are real saved scenes (res://look_<kind>.tscn) */
const BUILD = String.raw`@tool
extends RefCounted
## Builds the godot_look test scenes and saves them as res://look_<name>.tscn.

static var _m: Node

static func _add(p: Node, n: Node, nm: String, props := {}) -> Node:
	n.name = nm
	for k in props:
		n.set(k, props[k])
	p.add_child(n)
	n.owner = _m
	return n

static func tex(c: Color, w: int, h: int) -> ImageTexture:
	var img := Image.create_empty(w, h, false, Image.FORMAT_RGBA8)
	img.fill(c)
	return ImageTexture.create_from_image(img)

static func rect(p: Node, nm: String, pos: Vector2, size: Vector2, col: String, props := {}) -> Node:
	var r := ColorRect.new()
	props.merge({"position": pos, "size": size, "color": Color(col)})
	return _add(p, r, nm, props)

static func flat(c: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return m

static func world2d(m: Node) -> void:
	rect(m, "Bg", Vector2(-500, -500), Vector2(3000, 2000), "#202040", {"z_index": -10})
	rect(m, "Red", Vector2(300, 200), Vector2(100, 60), "#ff0000")
	var tri := Polygon2D.new()
	_add(m, tri, "Tri", {"position": Vector2(420, 260), "polygon": PackedVector2Array([Vector2(0, 0), Vector2(60, 0), Vector2(30, 50)]), "color": Color("#00ff00")})
	_add(m, Sprite2D.new(), "Spr", {"position": Vector2(380, 330), "texture": tex(Color("#ffff00"), 32, 32)})
	var sf := SpriteFrames.new()
	sf.add_frame("default", tex(Color("#ff00ff"), 24, 24))
	_add(m, AnimatedSprite2D.new(), "Anim", {"position": Vector2(450, 330), "sprite_frames": sf})
	_add(m, Label.new(), "Txt", {"position": Vector2(300, 150), "text": "Score 42"})
	var ts := TileSet.new()
	ts.tile_size = Vector2i(16, 16)
	var src := TileSetAtlasSource.new()
	src.texture = tex(Color("#00ffff"), 32, 32)
	src.texture_region_size = Vector2i(16, 16)
	src.create_tile(Vector2i(0, 0))
	ts.add_source(src, 0)
	var tl := TileMapLayer.new()
	_add(m, tl, "Tiles", {"tile_set": ts})
	for x in range(32, 36):
		for y in range(22, 24):
			tl.set_cell(Vector2i(x, y), 0, Vector2i(0, 0))
	# z: ZKid is 3 + 1 = 4 and covers Over (z 0, later in the tree); ZAbs is -2 (not relative), under ZBelow (z 0)
	rect(m, "Cover", Vector2(310, 390), Vector2(40, 40), "#602020", {"z_index": 1})
	var zg := _add(m, Node2D.new(), "ZGroup", {"z_index": 3})
	rect(zg, "ZKid", Vector2(520, 200), Vector2(60, 60), "#0000ff", {"z_index": 1})
	rect(zg, "ZAbs", Vector2(600, 380), Vector2(40, 40), "#ff8000", {"z_index": -2, "z_as_relative": false})
	# under a plain Node the z chain starts again: HoldKid is z 0, under Cover (z 1)
	var hold := _add(zg, Node.new(), "Holder")
	rect(hold, "HoldKid", Vector2(300, 380), Vector2(40, 40), "#c0c0c0")
	rect(m, "Over", Vector2(530, 210), Vector2(40, 40), "#ffffff")
	rect(m, "ZBelow", Vector2(590, 370), Vector2(40, 40), "#808080")
	rect(m, "Hidden", Vector2(300, 300), Vector2(40, 40), "#ff0000", {"visible": false})
	var hg := _add(m, Node2D.new(), "HiddenGroup", {"visible": false})
	rect(hg, "HKid", Vector2(320, 300), Vector2(40, 40), "#ff0000")
	rect(m, "Far", Vector2(5000, 5000), Vector2(40, 40), "#ff0000")
	# y-sort: YB (y 290) first, then YA (y 300) on top, against tree order
	var ys := _add(m, Node2D.new(), "Sorted", {"y_sort_enabled": true})
	rect(ys, "YA", Vector2(650, 300), Vector2(40, 40), "#ff4040")
	rect(ys, "YB", Vector2(660, 290), Vector2(40, 40), "#4040ff")
	var back := _add(m, CanvasLayer.new(), "Back", {"layer": -1})
	rect(back, "Behind", Vector2(900, 500), Vector2(100, 100), "#8000ff")
	var hud := _add(m, CanvasLayer.new(), "Hud", {"layer": 1})
	rect(hud, "Bar", Vector2(10, 10), Vector2(200, 20), "#ff0080")
	var hud2 := _add(m, CanvasLayer.new(), "Hud2", {"layer": 2, "offset": Vector2(100, 500), "scale": Vector2(2, 2)})
	rect(hud2, "Badge", Vector2(0, 0), Vector2(20, 10), "#80ff00")
	var fol := _add(m, CanvasLayer.new(), "Follow", {"layer": 1, "follow_viewport_enabled": true})
	rect(fol, "FollowRect", Vector2(700, 180), Vector2(30, 30), "#00ff80")
	var gone := _add(m, CanvasLayer.new(), "Gone", {"layer": 3, "visible": false})
	rect(gone, "GoneRect", Vector2(0, 0), Vector2(1152, 648), "#ff0000")

static func world3d(p: Node, ortho: bool) -> void:
	var cam := Camera3D.new()
	_add(p, cam, "Cam3", {"position": Vector3(0, 3, 8), "fov": 60.0, "cull_mask": 1})
	if ortho:
		cam.projection = Camera3D.PROJECTION_ORTHOGONAL
		cam.size = 8.0
	cam.look_at_from_position(Vector3(0, 3, 8), Vector3(0, 0, 0))
	var box := BoxMesh.new()
	box.material = flat(Color("#ff0000"))
	_add(p, MeshInstance3D.new(), "RedBox", {"mesh": box, "position": Vector3(0, 0.5, 0)})
	var ball := SphereMesh.new()
	ball.material = flat(Color("#0000ff"))
	_add(p, MeshInstance3D.new(), "BlueBall", {"mesh": ball, "position": Vector3(2.5, 0.5, -2)})
	var ground := PlaneMesh.new()
	ground.size = Vector2(40, 40)
	_add(p, MeshInstance3D.new(), "Ground", {"mesh": ground, "material_override": flat(Color("#00a000"))})
	_add(p, MeshInstance3D.new(), "HiddenBox", {"mesh": box, "position": Vector3(-2, 0.5, 0), "visible": false})
	_add(p, MeshInstance3D.new(), "BehindBox", {"mesh": box, "position": Vector3(0, 3, 20)})
	_add(p, MeshInstance3D.new(), "CullBox", {"mesh": box, "position": Vector3(-2.5, 0.5, -1), "layers": 2})
	_add(p, DirectionalLight3D.new(), "Sun", {"rotation": Vector3(-1, 0.5, 0)})

static func ui() -> void:
	_m = Control.new()
	_m.name = "Main"
	_m.set_anchors_preset(Control.PRESET_FULL_RECT)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color("#303060")
	var card := _add(_m, Panel.new(), "Card", {"position": Vector2(100, 100), "size": Vector2(300, 200)})
	card.add_theme_stylebox_override("panel", sb)
	var menu := _add(_m, VBoxContainer.new(), "Menu", {"position": Vector2(500, 100), "size": Vector2(200, 300)})
	_add(menu, Button.new(), "Play", {"text": "Play"})
	_add(menu, Button.new(), "Quit", {"text": "Quit", "disabled": true})
	var ls := LabelSettings.new()
	ls.font_color = Color("#ffcc00")
	_add(menu, Label.new(), "Title", {"text": "My Game", "label_settings": ls})
	_add(menu, ProgressBar.new(), "Health", {"value": 40.0})
	_add(_m, TextureRect.new(), "Pic", {"position": Vector2(800, 100), "texture": tex(Color("#00ff00"), 50, 50)})
	var corner := Label.new()
	corner.text = "v1"
	_add(_m, corner, "Corner")
	corner.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)

static func misc() -> void:
	_m = Node2D.new()
	_m.name = "Main"
	_add(_m, Sprite2D.new(), "Sheet", {"position": Vector2(60, 60), "texture": tex(Color("#ff8800"), 64, 16), "hframes": 4, "frame": 2, "flip_h": true})
	var front := rect(_m, "Front", Vector2(100, 100), Vector2(60, 60), "#ff0000")
	rect(front, "BackKid", Vector2(10, 10), Vector2(40, 40), "#0000ff", {"show_behind_parent": true})
	var mover := _add(_m, Node2D.new(), "Mover", {"position": Vector2(300, 0)})
	rect(mover, "Free", Vector2(300, 300), Vector2(40, 40), "#00ff00", {"top_level": true})
	var gd := GDScript.new()
	gd.source_code = "extends Node2D\nfunc _draw():\n\tdraw_rect(Rect2(0, 0, 50, 50), Color(1, 0.5, 0))\n"
	gd.reload()
	var drawer := Node2D.new()
	drawer.set_script(gd)
	_add(_m, drawer, "Drawer", {"position": Vector2(500, 100)})
	var svc := _add(_m, SubViewportContainer.new(), "Screen", {"position": Vector2(700, 100), "size": Vector2(100, 100)})
	var sv := _add(svc, SubViewport.new(), "View", {"size": Vector2i(100, 100)})
	rect(sv, "Inside", Vector2(0, 0), Vector2(100, 100), "#00ffff")
	_add(_m, Line2D.new(), "Path", {"points": PackedVector2Array([Vector2(100, 400), Vector2(300, 450)]), "default_color": Color("#ffffff"), "width": 6.0})
	_add(_m, CPUParticles2D.new(), "Sparks", {"position": Vector2(900, 500)})
	var cam := Camera2D.new()
	_add(_m, cam, "Cam", {"anchor_mode": Camera2D.ANCHOR_MODE_FIXED_TOP_LEFT})
	# an instanced scene is drawn too: its parts show by their path
	var pl: Node2D = load("res://look_player.tscn").instantiate()
	pl.position = Vector2(800, 300)
	_m.add_child(pl)
	pl.owner = _m

## kind: 2d_a .. 2d_e (cameras), 3d_persp, 3d_ortho, mixed
static func build(kind: String) -> String:
	if kind.begins_with("2d"):
		_m = Node2D.new()
		_m.name = "Main"
		world2d(_m)
		var cam := Camera2D.new()
		match kind:
			"2d_a":
				_add(_m, cam, "Cam", {"position": Vector2(500, 300), "zoom": Vector2(2, 2), "offset": Vector2(20, 10)})
			"2d_b":
				_add(_m, cam, "Cam", {"position": Vector2(-200, -100), "zoom": Vector2(0.5, 0.5), "anchor_mode": Camera2D.ANCHOR_MODE_FIXED_TOP_LEFT, "limit_left": 0, "limit_top": 0, "limit_right": 3000, "limit_bottom": 2000})
			"2d_c":
				_add(_m, cam, "Cam", {"position": Vector2(100, 100), "limit_left": 0, "limit_top": 0, "limit_right": 1000, "limit_bottom": 600})
			"2d_d":
				_add(_m, cam, "Cam", {"position": Vector2(500, 300), "zoom": Vector2(1.5, 1.5), "ignore_rotation": false, "rotation": 0.2})
			"2d_f":
				_add(_m, cam, "Cam", {"position": Vector2(450, 300), "limit_left": 0, "limit_top": 0, "limit_right": 800, "limit_bottom": 500, "anchor_mode": Camera2D.ANCHOR_MODE_FIXED_TOP_LEFT})
			_:
				cam.free()
	elif kind == "ui":
		ui()
	elif kind == "misc":
		misc()
	elif kind == "player":
		_m = Node2D.new()
		_m.name = "Player"
		_add(_m, Sprite2D.new(), "Body", {"texture": tex(Color("#40ff40"), 30, 50)})
	elif kind == "many":
		_m = Node2D.new()
		_m.name = "Main"
		for i in 280:
			rect(_m, "R%d" % i, Vector2((i % 25) * 40, (i / 25) * 40 + (2000 if i >= 250 else 0)), Vector2(30, 30), "#ffffff")
	elif kind == "autohud":
		_m = CanvasLayer.new()
		_m.name = "AutoHud"
		rect(_m, "HudRect", Vector2(1000, 20), Vector2(100, 30), "#ff00ff")
	elif kind.begins_with("3d"):
		_m = Node3D.new()
		_m.name = "Main"
		world3d(_m, kind == "3d_ortho")
	else:
		_m = Node.new()
		_m.name = "Main"
		var w := _add(_m, Node3D.new(), "World")
		world3d(w, false)
		rect(_m, "OverBox", Vector2(560, 380), Vector2(30, 30), "#ffff00")
		_add(_m, Sprite2D.new(), "Mark", {"position": Vector2(100, 100), "texture": tex(Color("#ff00ff"), 40, 40)})
		var hud := _add(_m, CanvasLayer.new(), "Hud")
		rect(hud, "Bar", Vector2(10, 10), Vector2(200, 20), "#ff0080")
	var ps := PackedScene.new()
	var e := ps.pack(_m)
	_m.free()
	if e != OK:
		return "pack failed %d" % e
	return "saved %d" % ResourceSaver.save(ps, "res://look_%s.tscn" % kind)
`

/* a PNG (8-bit RGB or RGBA, as Godot saves a viewport) to pixels */
function png(b64) {
  const b = Buffer.from(b64, 'base64'), idat = []; let o = 8, w = 0, h = 0, ct = 6
  while (o < b.length) { const n = b.readUInt32BE(o), t = b.toString('ascii', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + n); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9] } if (t === 'IDAT') idat.push(d); o += 12 + n }
  const raw = zlib.inflateSync(Buffer.concat(idat)), bpp = ct === 6 ? 4 : 3, st = w * bpp, px = Buffer.alloc(h * st)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (st + 1)], s = raw.subarray(y * (st + 1) + 1, (y + 1) * (st + 1))
    for (let x = 0; x < st; x++) {
      const a = x >= bpp ? px[y * st + x - bpp] : 0, u = y ? px[(y - 1) * st + x] : 0, c = x >= bpp && y ? px[(y - 1) * st + x - bpp] : 0; let v = s[x]
      if (f === 1) v += a; else if (f === 2) v += u; else if (f === 3) v += (a + u) >> 1; else if (f === 4) { const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? u : c }
      px[y * st + x] = v & 255
    }
  }
  return { w, h, at: (x, y) => { const i = (Math.min(h - 1, Math.max(0, Math.floor(y))) * w + Math.min(w - 1, Math.max(0, Math.floor(x)))) * bpp; return [px[i], px[i + 1], px[i + 2]] } }
}
const rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('')
/* the solid colour each test node shows (textures are made of one colour) */
const TEXTURED = { Spr: '#ffff00', Anim: '#ff00ff', Tiles: '#00ffff', Sheet: '#ff8800', Pic: '#00ff00', Mark: '#ff00ff', 'Player/Body': '#40ff40' }
const colourOf = it => TEXTURED[it.path] ?? TEXTURED[it.path.replace(/^World\//, '')] ?? (/^(?:colour|polygon|panel) (#[0-9a-f]{6})\b/.exec(it.what)?.[1]) ?? (/^mesh \w+, (#[0-9a-f]{6})/.exec(it.what)?.[1]) ?? null
const inside = (b, x, y) => x >= b[0] && x < b[0] + b[2] && y >= b[1] && y < b[1] + b[3]
const near = (a, b, d = 1) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= d)

/* each box centre in the snapshot shows what is on top there: the last thing in the list whose box covers it */
function pixels(kind, look, im, skip = []) {
  const items = look.back_to_front, sx = im.w / look.view.w, sy = im.h / look.view.h, bad = []; let n = 0
  for (const it of items) {
    if (skip.includes(it.path) || it.box[2] < 4 || it.box[3] < 4) continue
    const x = it.box[0] + it.box[2] / 2, y = it.box[1] + it.box[3] / 2
    const top = items.filter(o => inside(o.box, x, y)).at(-1)
    const want = top && colourOf(top); if (!want) continue
    const got = im.at(x * sx, y * sy); n++
    if (!rgb(want).every((v, i) => Math.abs(v - got[i]) <= 24)) bad.push(`${it.path} at ${Math.round(x)},${Math.round(y)}: ${hex(got)}, expected ${want} (${top.path})`)
  }
  check(`${kind}: ${n} box centres in the game snapshot show the expected colour`, n > 0 && !bad.length, bad.join('\n   '))
}

/* the editor's worked-out view and the game's exact one must say the same (the game also draws autoloads, named ../Name) */
function agree(kind, ed, gm) {
  const a = ed.back_to_front, b = gm.back_to_front.filter(i => !i.path.startsWith('../')), off = []
  check(`${kind}: editor and game list the same things in the same order`, a.map(i => i.path).join() === b.map(i => i.path).join(), `editor ${a.map(i => i.path)}\n   game   ${b.map(i => i.path)}`)
  for (const i of a) { const j = b.find(x => x.path === i.path); if (!j || !near(i.box, j.box) || i.z !== j.z || i.layer !== j.layer || Math.abs((i.dist ?? 0) - (j.dist ?? 0)) > 0.1 || i.what !== j.what) off.push(`${i.path}: editor ${JSON.stringify(i)} game ${JSON.stringify(j)}`) }
  check(`${kind}: editor and game boxes match within 1 px`, !off.length, off.join('\n   '))
  check(`${kind}: editor and game agree on the camera, what it sees, hidden and off screen`, ed.view.camera === gm.view.camera && JSON.stringify(ed.view.sees) === JSON.stringify(gm.view.sees) && String(ed.hidden) === String(gm.hidden) && String(ed.off_screen) === String(gm.off_screen), JSON.stringify([ed.view, gm.view, ed.hidden, gm.hidden, ed.off_screen, gm.off_screen]))
}

const g = godot({ data, say: () => {}, toast: () => {}, hand: () => ({ on: false }) })
const by = (l, p) => l.back_to_front.find(i => i.path === p)
async function scene(kind, expect, { skip = [] } = {}) {
  const b = await g.call('godot_eval', { code: `return load("res://build_look.gd").build("${kind}")` })
  if (!/saved 0/.test(b.text)) return check(`${kind}: scene built`, false, b.text)
  await g.call('godot_edit', { ops: [{ op: 'open_scene', path: `res://look_${kind}.tscn` }] })
  const e = await g.call('godot_look', { where: 'editor' })
  check(`${kind}: editor look answers`, !e.bad && e.data?.where === 'editor', e.text)
  const run = await g.call('godot_run', { scene: `res://look_${kind}.tscn` }); if (run.bad) return check(`${kind}: game runs`, false, run.text)
  let gm = null
  for (let i = 0; i < 40 && !(gm && !gm.bad && gm.data?.back_to_front?.length); i++) { await nap(300); gm = await g.call('godot_look', { where: 'game' }) }
  await nap(400); gm = await g.call('godot_look') /* auto: the game while it plays */
  check(`${kind}: game look answers (where auto picks the game)`, !gm.bad && gm.data?.where === 'game', gm.text)
  if (!e.bad && !gm.bad) {
    agree(kind, e.data, gm.data)
    try { expect?.(e.data, gm.data, e.text) } catch (err) { check(`${kind}: expectations`, false, err.stack) }
    const sh = await g.call('godot_snapshot', { what: 'game' })
    if (sh.bad) check(`${kind}: game snapshot`, false, sh.text); else pixels(kind, gm.data, png(sh.image), skip)
  }
  await g.call('godot_stop'); await nap(600)
  return { e, gm }
}

try {
  const dir = g.make('Look Test'); fs.writeFileSync(path.join(dir, 'build_look.gd'), BUILD)
  const o = await g.call('godot_open', { path: dir, invisible: true }); check('the editor opens', !o.bad, o.text)

  const empty = await g.call('godot_look'); check('an empty scene: nothing drawn, said in one short line', !empty.bad && /Nothing is drawn on screen\.$/.test(empty.text) && empty.text.length < 90, empty.text)
  const idle = await g.call('godot_look', { where: 'game' }); check('the game look before the game runs says to start it', idle.bad && /godot_run/.test(idle.text), idle.text)

  const twoD = (e, gm, text) => {
    check('2d_a: zoom 2 and offset: Red at its exact pixels', near(by(e, 'Red').box, [136, 104, 200, 120]), JSON.stringify(by(e, 'Red')))
    check('2d_a: the camera sees the world rect zoom and offset give', near(e.view.sees, [232, 148, 576, 324]), JSON.stringify(e.view))
    check('2d_a: z_index adds up through parents (ZKid 3+1)', by(e, 'ZGroup/ZKid').z === 4)
    check('2d_a: z_as_relative off keeps its own z (ZAbs -2)', by(e, 'ZGroup/ZAbs').z === -2)
    check('2d_a: z starts again under a plain Node (HoldKid has no z)', by(e, 'ZGroup/Holder/HoldKid').z === undefined)
    check('2d_a: a layer -1 CanvasLayer is drawn first', e.back_to_front[0].path === 'Back/Behind' && e.back_to_front[0].layer === -1)
    check('2d_a: CanvasLayer UI ignores the camera, with its offset and scale', near(by(e, 'Hud/Bar').box, [10, 10, 200, 20]) && near(by(e, 'Hud2/Badge').box, [100, 500, 40, 20]) && by(e, 'Hud2/Badge').layer === 2)
    check('2d_a: a CanvasLayer that follows the viewport moves with the camera', near(by(e, 'Follow/FollowRect').box, [936, 64, 60, 60]))
    const order = e.back_to_front.map(i => i.path)
    check('2d_a: y-sort draws YB (higher up) before YA', order.indexOf('Sorted/YB') < order.indexOf('Sorted/YA'))
    check('2d_a: hidden nodes and layers are named, their children are not', String(e.hidden) === 'Hidden,HiddenGroup,Gone', e.hidden)
    check('2d_a: an off-screen node is named', String(e.off_screen) === 'Far', e.off_screen)
    check('2d_a: sprite, animated sprite, label, tiles and polygon say what they are', /^sprite ImageTexture/.test(by(e, 'Spr').what) && /^animated sprite "default" frame 0 of 1/.test(by(e, 'Anim').what) && by(e, 'Txt').what === 'text "Score 42"' && by(e, 'Tiles').what === '8 tiles of 16x16' && by(e, 'Tri').what === 'polygon #00ff00, 3 points', JSON.stringify(e.back_to_front.slice(3, 10)))
    check('2d_a: tiles box is the used cells', near(by(e, 'Tiles').box, [560, 408, 128, 64]))
    const line = text.split('\n').find(l => l.startsWith('Red: '))
    check('2d_a: one short line per thing, no fields that are always the same', line === 'Red: colour #ff0000 136,104 200x120' && !/z=0|layer=0|"ok"|"id"/.test(text) && !/\[\]/.test(JSON.stringify(e)), line)
  }
  await scene('2d_a', twoD, { skip: ['Txt'] })
  await scene('2d_b', e => {
    check('2d_b: top-left anchor, zoom 0.5, clamped by the limits to 0,0', near(e.view.sees, [0, 0, 2304, 1296]) && near(by(e, 'Red').box, [150, 100, 50, 30]), JSON.stringify([e.view, by(e, 'Red')]))
  }, { skip: ['Txt'] })
  await scene('2d_c', e => check('2d_c: drag-centre camera pushed back inside its limits', near(e.view.sees, [-76, -24, 1152, 648]) && near(by(e, 'Red').box, [376, 224, 100, 60]), JSON.stringify(e.view)), { skip: ['Txt'] })
  await scene('2d_d', e => check('2d_d: a rotating camera turns the world (Red is a turned box)', near(by(e, 'Red').box, [252, 207, 165, 118], 2), JSON.stringify(by(e, 'Red'))), { skip: ['Txt'] })
  await scene('2d_f', e => check('2d_f: top-left anchor with limits, Godot quirk and all', near(e.view.sees, [450, 300, 1152, 648]) && e.off_screen.includes('Red'), JSON.stringify([e.view, e.off_screen])), { skip: ['Txt'] })
  await scene('3d_persp', (e, gm) => {
    check('3d_persp: meshes with colour, mesh kind and depth', /^mesh BoxMesh, #ff0000 unshaded$/.test(by(e, 'RedBox').what) && by(e, 'RedBox').dist > 7 && by(e, 'RedBox').dist < 10, JSON.stringify(by(e, 'RedBox')))
    check('3d_persp: the floor comes first (back to front), the box last', e.back_to_front[0].path === 'Ground' && e.back_to_front.at(-1).path === 'RedBox', e.back_to_front.map(i => i.path))
    check('3d_persp: a floor running under the camera is cut at the screen', near(by(e, 'Ground').box, [0, 179, 1152, 469], 2), JSON.stringify(by(e, 'Ground')))
    check('3d_persp: hidden, outside the cull mask, and behind the camera', String(e.hidden) === "HiddenBox,CullBox (not in the camera's cull mask)" && String(e.off_screen) === 'BehindBox', JSON.stringify([e.hidden, e.off_screen]))
  })
  await scene('3d_ortho', e => check('3d_ortho: orthographic boxes are the same size near and far', by(e, 'RedBox').box[3] === by(e, 'BlueBall').box[3], JSON.stringify(e.back_to_front)))
  await scene('mixed', e => {
    const p = e.back_to_front.map(i => i.path)
    check('mixed: 3D first, then the 2D canvas, then the CanvasLayer', p.join() === 'World/Ground,World/BlueBall,World/RedBox,OverBox,Mark,Hud/Bar', p)
  })
  await scene('ui', e => {
    check('ui: buttons, label colour, bar, panel colour and image; containers left out', by(e, 'Menu/Play')?.what === 'button "Play"' && by(e, 'Menu/Quit')?.what === 'button "Quit", disabled' && by(e, 'Menu/Title')?.what === 'text "My Game", #ffcc00' && by(e, 'Menu/Health')?.what === 'bar 40 of 100' && by(e, 'Card')?.what === 'panel #303060' && !by(e, 'Menu') && !by(e, '.'), JSON.stringify(e.back_to_front))
    check('ui: an anchored label sits in the bottom-right corner', by(e, 'Corner').box[0] + by(e, 'Corner').box[2] === 1152 && by(e, 'Corner').box[1] + by(e, 'Corner').box[3] === 648, JSON.stringify(by(e, 'Corner')))
  }, { skip: ['Menu/Play', 'Menu/Quit', 'Menu/Title', 'Menu/Health', 'Corner'] })
  await scene('many', e => check('many: 200 listed (the front-most), the rest counted; long name lists are cut', e.back_to_front.length === 200 && e.more_behind === 50 && e.back_to_front.at(-1).path === 'R249' && e.off_screen.length === 21 && e.off_screen[20] === '+10 more', JSON.stringify([e.more_behind, e.off_screen])))
  await g.call('godot_eval', { code: 'return load("res://build_look.gd").build("player")' })
  const auto = await g.call('godot_eval', { code: 'load("res://build_look.gd").build("autohud")\nProjectSettings.set_setting("autoload/AutoHud", "*res://look_autohud.tscn")\nreturn ProjectSettings.save()' }); check('an autoload HUD is set up', !auto.bad, auto.text)
  await scene('misc', (e, gm) => {
    const p = e.back_to_front.map(i => i.path)
    check('misc: show_behind_parent draws the child first', p.indexOf('Front/BackKid') < p.indexOf('Front'), p)
    check('misc: a sprite sheet frame and flip', by(e, 'Sheet').what === 'sprite ImageTexture, frame 2 of 4, flipped h' && near(by(e, 'Sheet').box, [52, 52, 16, 16]), JSON.stringify(by(e, 'Sheet')))
    check('misc: top_level ignores its parent', near(by(e, 'Mover/Free').box, [300, 300, 40, 40]))
    check('misc: a script that draws is listed where it is', /drawn by its script \(size unknown\)$/.test(by(e, 'Drawer')?.what ?? '') && near(by(e, 'Drawer').box, [500, 100, 0, 0]), JSON.stringify(by(e, 'Drawer')))
    check('misc: a SubViewport shows as its container, not its insides', by(e, 'Screen')?.what === "a SubViewport's picture" && !p.some(x => x.includes('Inside')), p)
    check('misc: an instanced scene is looked inside', near(by(e, 'Player/Body')?.box ?? [], [785, 275, 30, 50]), JSON.stringify(by(e, 'Player/Body')))
    check('misc: the game also shows the autoload HUD, on top', gm.back_to_front.at(-1).path === '../AutoHud/HudRect' && gm.back_to_front.at(-1).layer === 1, gm.back_to_front.map(i => i.path))
  }, { skip: ['Front/BackKid', 'Drawer', 'Sparks'] })
  const st = await g.call('godot_eval', { code: 'ProjectSettings.set_setting("display/window/stretch/mode", "canvas_items")\nProjectSettings.set_setting("display/window/size/window_width_override", 800)\nProjectSettings.set_setting("display/window/size/window_height_override", 450)\nreturn ProjectSettings.save()' })
  check('stretch settings saved', !st.bad, st.text)
  const s = await scene('2d_a', null, { skip: ['Txt'] })
  check('stretch: the game says the window is 800x450 while boxes stay in 1152x648', JSON.stringify(s?.gm?.data?.view?.window) === '[800,450]' && /stretched to a 800x450 window/.test(s.gm.text), s?.gm?.text?.split('\n')[0])
} catch (e) { check('no crash', false, e.stack) } finally { await g.quit(); await nap(500); if (temp) try { fs.rmSync(data, { recursive: true, force: true }) } catch {} }
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
