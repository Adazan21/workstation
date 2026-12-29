// The scene commands (scene, edit, script, save, run, stop, shot, press, eval) built into Workstation Engine (engine\module\workstation\
// ws_cmd_scene.cpp), against the GDScript addon they replace. The same calls run twice, each in its own invisible editor: natively (the
// built-in link, WORKSTATION_NATIVE_LINK=1, no addon in the project) and through the addon (tools\engine, which the addon still drives).
// Both must pass the same checks, and their replies must have the same keys and value shapes (and, where nothing varies, the same values).
//   node tests/godot-native-scene-test.mjs            exe: WORKSTATION_GODOT, else engine\out-scene\WorkstationEngine.exe
//   ONLY=native | ONLY=addon                          one side only (no comparison)
import fs from 'node:fs'
import os from 'node:os'
import net from 'node:net'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { godot } from '../app/studio/godot.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const NATIVE_EXE = process.env.WORKSTATION_GODOT || path.join(ROOT, 'engine', 'out-scene', 'WorkstationEngine.exe')
const ADDON_EXE = path.join(ROOT, 'tools', 'engine', 'WorkstationEngine.exe')
const sides = (process.env.ONLY ? [process.env.ONLY] : ['native', 'addon']).filter(s => fs.existsSync(s === 'native' ? NATIVE_EXE : ADDON_EXE))
if (!sides.length) { console.log('skip: no engine built (' + NATIVE_EXE + ')'); process.exit(0) }
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'godot-native-scene-'))
let passed = 0, failed = 0
const check = (name, cond, info) => { if (cond) { passed++; console.log('pass', name) } else { failed++; console.log('FAIL', name, info === undefined ? '' : '\n   ' + (typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 900)) } }
const wait = ms => new Promise(r => setTimeout(r, ms))
const gone = async pid => { for (let i = 0; i < 100; i++) { try { process.kill(pid, 0) } catch { return } await wait(200) } }

/* A PNG, decoded far enough to see whether something was really drawn: many colours, not one flat fill. */
function pixels(b64) {
  const b = Buffer.from(b64, 'base64'); let p = 8, w = 0, h = 0, ct = 0; const idat = []
  while (p < b.length) { const len = b.readUInt32BE(p), type = b.toString('ascii', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + len); if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9] } else if (type === 'IDAT') idat.push(d); else if (type === 'IEND') break; p += 12 + len }
  const bpp = { 0: 1, 2: 3, 4: 2, 6: 4 }[ct], stride = w * bpp, raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(h * stride)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), cur = out.subarray(y * stride, (y + 1) * stride), prev = y ? out.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride)
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, up = prev[x], c = x >= bpp ? prev[x - bpp] : 0
      const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c)
      cur[x] = (line[x] + [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][f]) & 255
    }
  }
  const seen = new Map(); let n = 0
  for (let i = 0; i < w * h; i += 7) { const o = i * bpp, k = (out[o] >> 4) + ',' + (out[o + 1] >> 4) + ',' + (out[o + 2] >> 4); seen.set(k, (seen.get(k) ?? 0) + 1); n++ }
  return { w, h, colours: seen.size, flat: Math.max(...seen.values()) / n, px: out, bpp }
}
/* how many pixels of two same-sized pictures clearly differ */
const differ = (a, b) => { let n = 0; for (let i = 0; i < a.w * a.h; i++) { const o = i * a.bpp, q = i * b.bpp; if (Math.abs(a.px[o] - b.px[q]) + Math.abs(a.px[o + 1] - b.px[q + 1]) + Math.abs(a.px[o + 2] - b.px[q + 2]) > 40) n++ } return n }
const drawn = r => { try { const p = pixels(r.png); return p.w === r.w && p.h === r.h && p.colours >= 6 && p.flat < 0.97 ? p : null } catch { return null } }

/* Tiffany's link as godot.mjs speaks it, but raw, so every reply can be compared whole. */
async function rawLink(dir) {
  const f = fs.readdirSync(dir).find(n => /^link-.*\.json$/.test(n)), l = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, ''))
  const s = net.connect({ host: '127.0.0.1', port: l.port }), pend = new Map(); let buf = '', n = 0
  await new Promise((ok, no) => { s.once('connect', ok); s.once('error', no) })
  s.setEncoding('utf8')
  s.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const r = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); const w = pend.get(r.id); if (w) { pend.delete(r.id); w(r) } } })
  const send = (cmd, args = {}, ms = 30e3) => new Promise((ok, no) => { const id = 'q' + ++n, t = setTimeout(() => { pend.delete(id); no(Error('no answer in time: ' + cmd)) }, ms); pend.set(id, r => { clearTimeout(t); ok(r) }); s.write(JSON.stringify({ token: l.token, id, cmd, ...args }) + '\n') })
  return { send, close: () => s.destroy(), native: !!l.native }
}

const PLAYER = 'extends Sprite2D\nvar speed = 5\nfunc _ready():\n\tprint("player ready")\n'
const BROKEN = 'extends Node\nfunc _ready():\n\tvar x = \n\tprint(1)\n'
const WARN = 'extends Node\nfunc f():\n\tvar unused = 2\n'
/* every coercion: Vector2 text, arrays, #colour, a colour array, float to int, text with brackets kept, a NodePath, {new}, {res}, res:// */
const ADDS = [
  { op: 'add', type: 'Sprite2D', name: 'Player', props: { position: 'Vector2(10, 20)', modulate: '#ff0000', scale: [2, 3], texture: 'res://grad.tres' } },
  { op: 'add', type: 'Label', name: 'Score', props: { text: 'Hi (there)', position: [5, 6], size: 'Vector2(100, 30)', z_index: 3.7 } },
  { op: 'add', type: 'ColorRect', name: 'Box', props: { color: [0, 1, 0], size: [300, 200], position: [200, 120] } },
  { op: 'add', type: 'Sprite2D', name: 'Tex', props: { texture: { new: 'GradientTexture2D', width: 32, height: 16 }, position: [300, 200] } },
  { op: 'add', type: 'Sprite2D', name: 'Res', props: { texture: { res: 'res://grad.tres' }, self_modulate: [0.5, 0.25, 1, 0.5] } },
  { op: 'add', type: 'Node2D', name: 'Kid', parent: 'Player' },
  { op: 'add', type: 'AnimationPlayer', name: 'RT', props: { root_node: '../Player' } },
]
const COERCED = 'var p = root.get_node("Player"); var s = root.get_node("Score"); var b = root.get_node("Box"); var t = root.get_node("Tex"); var r = root.get_node("Res"); var rt = root.get_node("RT")\n' +
  'return JSON.stringify([p.position, p.modulate, p.scale, p.texture.resource_path, s.text, s.position, s.size, s.z_index, typeof(s.z_index), b.color, b.size, t.texture.get_class(), t.texture.width, t.texture.height, r.texture.resource_path, r.self_modulate, rt.root_node, typeof(rt.root_node), root.get_node("Player/Kid").owner == root].map(func(x): return var_to_str(x)))'
const COERCED_WANT = ['Vector2(10, 20)', 'Color(1, 0, 0, 1)', 'Vector2(2, 3)', '"res://grad.tres"', '"Hi (there)"', 'Vector2(5, 6)', 'Vector2(100, 30)', '3', '2', 'Color(0, 1, 0, 1)', 'Vector2(300, 200)', '"GradientTexture2D"', '32', '16', '"res://grad.tres"', 'Color(0.5, 0.25, 1, 0.5)', 'NodePath("../Player")', '22', 'true']
const UNDO = 'var ur = plugin.get_undo_redo()\nreturn ur.get_history_undo_redo(ur.get_object_history_id(root)).undo()'
const REDO = 'var ur = plugin.get_undo_redo()\nreturn ur.get_history_undo_redo(ur.get_object_history_id(root)).redo()'
const paths = r => (r.nodes ?? []).map(n => n.path)

/* One side: open a project invisibly, make the same calls, keep every reply by name. */
async function side(mode) {
  const exe = mode === 'native' ? NATIVE_EXE : ADDON_EXE, dir = path.join(data, mode), rec = {}
  const g = godot({ data: dir, exe, native: mode === 'native', say: () => {}, toast: () => {}, hand: () => ({ on: false }) })
  const ok = (n, c, i) => check(mode + ': ' + n, c, i)
  let pid = null, link = null
  try {
    const o = await g.call('godot_new', { name: 'Scene Test', invisible: true }); ok('the project opens invisibly', !o.bad && /invisibly/.test(o.text), o.text); pid = g.state()?.pid
    if (o.bad) return rec
    link = await rawLink(path.join(dir, 'studio', 'godot'))
    ok('the link is ' + (mode === 'native' ? 'built in' : 'the addon'), link.native === (mode === 'native'))
    const call = async (name, cmd, args = {}, ms) => { const r = await link.send(cmd, args, ms); rec[name] = r; return r }
    const ev = async (name, code) => (await call(name, 'eval', { code })).result

    let r = await call('scene_start', 'scene')
    ok('scene: the template main scene', r.ok && r.scene === 'res://main.tscn' && r.main === 'res://main.tscn' && r.playing === false && r.nodes?.[0]?.path === '.' && r.nodes[0].type === 'Node2D' && Array.isArray(r.open), r)
    await ev('eval_grad', 'return ResourceSaver.save(GradientTexture2D.new(), "res://grad.tres")')

    /* every edit op */
    r = await call('edit_add', 'edit', { ops: ADDS })
    ok('edit add: every node added, with its path', r.ok && r.done?.length === ADDS.length && r.done.every(d => d.op === 'add' && typeof d.path === 'string') && r.done[5].path === 'Player/Kid', r)
    r = await call('eval_coerced', 'eval', { code: COERCED })
    let got = null; try { got = JSON.parse(r.result) } catch {}
    ok('coercion: every value became what its property wants', JSON.stringify(got) === JSON.stringify(COERCED_WANT), { got, want: COERCED_WANT, r })
    r = await call('scene_added', 'scene')
    const player = r.nodes?.find(n => n.path === 'Player')
    ok('scene: nodes with type, depth and props', paths(r).join() === '.,Player,Player/Kid,Score,Box,Tex,Res,RT' && player?.type === 'Sprite2D' && player.depth === 1 && player.props.position === 'Vector2(10, 20)' && player.props.texture === 'res://grad.tres' && player.props.visible === true && r.nodes.find(n => n.path === 'Tex').props.texture === 'GradientTexture2D', r)

    r = await call('edit_set', 'edit', { ops: [{ op: 'set', node: 'Player', props: { position: [30, 40], rotation_degrees: 45 } }] })
    ok('edit set', r.ok && r.done?.[0]?.op === 'set' && r.done[0].path === 'Player', r)
    ok('set took', await ev('eval_set', 'return root.get_node("Player").position') === 'Vector2(30, 40)')
    r = await call('eval_undo', 'eval', { code: UNDO })
    ok('undo (eval through the editor\'s history)', r.ok && r.result === true, r)
    ok('undo put the position back', await ev('eval_undone', 'return root.get_node("Player").position') === 'Vector2(10, 20)')
    await ev('eval_redo', REDO)
    ok('and redo again', await ev('eval_redone', 'return root.get_node("Player").position') === 'Vector2(30, 40)')

    r = await call('edit_rename', 'edit', { ops: [{ op: 'rename', node: 'Player/Kid', name: 'Child' }] })
    ok('edit rename: the new path', r.ok && r.done?.[0]?.path === 'Player/Child', r)
    r = await call('edit_remove', 'edit', { ops: [{ op: 'remove', node: 'Box' }] })
    ok('edit remove', r.ok && r.done?.[0]?.op === 'remove' && Object.keys(r.done[0]).join() === 'op', r)
    r = await call('scene_removed', 'scene')
    ok('scene after rename and remove', paths(r).join() === '.,Player,Player/Child,Score,Tex,Res,RT', paths(r))
    await call('eval_undo_remove', 'eval', { code: UNDO })
    r = await call('scene_unremoved', 'scene')
    ok('undoing remove puts it back where it was, in the scene (owned)', paths(r).join() === '.,Player,Player/Child,Score,Box,Tex,Res,RT', paths(r))
    await call('eval_undo_rename', 'eval', { code: UNDO })
    r = await call('scene_unrenamed', 'scene')
    ok('undoing rename', paths(r).join() === '.,Player,Player/Kid,Score,Box,Tex,Res,RT', paths(r))
    r = await call('edit_add_temp', 'edit', { ops: [{ op: 'add', type: 'Node2D', name: 'Temp', parent: 'Player' }] })
    ok('edit add one more', r.ok && r.done?.[0]?.path === 'Player/Temp', r)
    await call('eval_undo_add', 'eval', { code: UNDO })
    r = await call('scene_unadded', 'scene')
    ok('undoing add takes it away', !paths(r).includes('Player/Temp'), paths(r))
    await call('eval_redo_add', 'eval', { code: REDO })
    r = await call('scene_readded', 'scene')
    ok('redoing add brings it back, owned by the scene', paths(r).includes('Player/Temp'), paths(r))
    await call('edit_remove_temp', 'edit', { ops: [{ op: 'remove', node: 'Player/Temp' }] })

    /* errors, each as the addon says it */
    const bad = [
      ['root', { op: 'remove', node: '.' }, /the scene's root cannot be removed/],
      ['no_node', { op: 'set', node: 'Nope', props: { visible: false } }, /^no node at Nope$/],
      ['no_parent', { op: 'add', type: 'Node2D', parent: 'Nope' }, /^no node at Nope$/],
      ['not_node', { op: 'add', type: 'Vector2' }, /^Vector2 is not a node type$/],
      ['not_class', { op: 'new_scene', type: 'Resource' }, /^Resource is not a node type$/],
      ['no_scene', { op: 'open_scene', path: 'res://none.tscn' }, /^no scene at res:\/\/none.tscn$/],
      ['no_script', { op: 'attach', node: 'Player', script: 'res://none.gd' }, /^no script at res:\/\/none.gd$/],
      ['not_scene', { op: 'add', scene: 'res://grad.tres' }, /^not a scene: res:\/\/grad.tres$/],
      ['unknown', { op: 'bogus' }, /^unknown op bogus \(use new_scene/],
    ]
    for (const [n, op, want] of bad) { r = await call('edit_err_' + n, 'edit', { ops: [op] }); ok('edit error: ' + n, r.ok === false && r.done?.length === 1 && want.test(r.done[0].error ?? ''), r) }
    r = await call('edit_partial', 'edit', { ops: [{ op: 'set', node: 'Score', props: { text: 'One' } }, { op: 'set', node: 'Nope' }, { op: 'set', node: 'Score', props: { text: 'Three' } }, 'not an op'] })
    ok('edit stops at the first error', r.ok === false && r.done?.length === 2 && !r.done[0].error && r.done[1].error, r)
    ok('the ops before it stay done', await ev('eval_partial', 'return root.get_node("Score").text') === 'One')
    r = await call('edit_hand', 'edit', { ops: ['skipped', { op: 'set', node: 'Score', props: { text: 'Led' } }, { op: 'add', type: 'Node2D', name: 'Led' }], hand: { calm: true, steps: [null, { node: 'Score', say: 'Changing Score' }, { node: '.', say: 'Adding Led' }] } })
    ok('edit with Tiffany\'s hand leading each step', r.ok && r.done?.length === 2 && r.done[1].path === 'Led', r)
    let t0 = Date.now()
    r = await call('edit_hand_glide', 'edit', { ops: [{ op: 'set', node: 'Score', props: { text: 'A' } }, { op: 'set', node: 'Tex', props: { visible: true } }, { op: 'remove', node: 'Led' }], hand: { steps: [{ node: 'Score', say: 'Score' }, { node: 'Tex', say: 'Tex' }, { node: 'Led', say: 'Removing Led' }] } })
    ok('edit with the hand gliding between nodes (waits for it, then lands every op)', r.ok && r.done?.length === 3 && r.done[2].op === 'remove', r)
    console.log('     (' + mode + ': the gliding hand took ' + (Date.now() - t0) + ' ms)')

    /* scripts */
    r = await call('script_attach', 'script', { path: 'res://player.gd', code: PLAYER, attach: 'Player' })
    ok('script written, reloaded and attached', r.ok && r.path === 'res://player.gd' && r.attach?.op === 'attach' && r.attach.path === 'Player' && !r.errors, r)
    ok('the script is on the node', await ev('eval_script', 'return root.get_node("Player").get_script().resource_path') === 'res://player.gd')
    r = await call('script_broken', 'script', { path: 'res://broken.gd', code: BROKEN })
    ok('a broken script: not ok, with the checker\'s errors', r.ok === false && r.errors?.[0]?.line === 3 && /does not compile/.test(r.error), r)
    r = await call('script_warn', 'script', { path: 'res://warn.gd', code: WARN })
    ok('a script with a warning', r.ok && r.warnings?.[0]?.code === 'UNUSED_VARIABLE' && !r.errors, r)
    r = await call('script_empty', 'script', { path: '', code: '' })
    ok('script without path or code', r.ok === false && r.error === 'path and code are needed', r)
    r = await call('script_attach_bad', 'script', { path: 'res://p2.gd', code: 'extends Node2D\n', attach: 'Nope' })
    ok('script attached to no node', r.ok === false && r.attach?.error === 'no node at Nope', r)
    r = await call('script_res', 'script', { path: 'scripts\\sub\\thing.gd', code: 'extends Node\n', show: false })
    ok('script path made res:// (folders made)', r.ok && r.path === 'res://scripts/sub/thing.gd' && fs.existsSync(path.join(g.state().dir, 'scripts', 'sub', 'thing.gd')), r)

    /* save */
    r = await call('save', 'save')
    ok('save', r.ok && r.scene === 'res://main.tscn' && 'error' in r && r.error === null, r)
    ok('saved to disk', /Player/.test(fs.readFileSync(path.join(g.state().dir, 'main.tscn'), 'utf8')))

    /* pictures of the editor */
    r = await call('shot_editor', 'shot', { what: 'editor' })
    let px = r.ok && drawn(r); ok('shot editor: a real picture of the editor', !!px && r.what === 'editor' && r.w <= 1280, { ...r, png: r.png?.length, px: px || (r.png && pixels(r.png)) })
    r = await call('shot_2d', 'shot', { what: '2d' })
    await ev('eval_hide', 'for n in root.get_children():\n\tif n is CanvasItem: n.visible = false')
    await wait(400)
    const bare = await call('shot_2d_hidden', 'shot', { what: '2d' })
    await ev('eval_unhide', 'for n in root.get_children():\n\tif n is CanvasItem: n.visible = true')
    px = r.ok && pixels(r.png); const was = bare.ok && pixels(bare.png), changed = px && was && px.w === was.w && px.h === was.h ? differ(px, was) : -1
    ok('shot 2d: the 2D view, drawn with the new nodes in it', r.what === '2d' && px?.w === r.w && px.colours >= 6 && changed > 2000, { ...r, png: r.png?.length, colours: px?.colours, changed })
    r = await call('shot_max', 'shot', { what: '2d', max: 320 })
    ok('shot max: resized to fit', r.ok && r.w === 320 && pixels(r.png).w === 320, { ...r, png: r.png?.length })
    r = await call('shot_auto', 'shot')
    ok('shot auto when nothing plays: the editor', r.ok && r.what === 'editor', { ...r, png: r.png?.length })

    /* a 3D scene, made, filled and pictured */
    r = await call('edit_new_scene', 'edit', { ops: [{ op: 'new_scene', type: 'Node3D', path: 'res://world.tscn', main: false }, { op: 'add', type: 'MeshInstance3D', name: 'Cube', props: { mesh: { new: 'BoxMesh', size: [2, 2, 2] } } }, { op: 'add', type: 'DirectionalLight3D', name: 'Sun', props: { rotation_degrees: [-45, 30, 0] } }, { op: 'add', type: 'Camera3D', name: 'Cam', props: { position: [0, 1, 5] } }] })
    ok('new_scene and 3D adds', r.ok && r.done?.[0]?.scene === 'res://world.tscn' && r.done.length === 4, r)
    ok('the main scene is kept (main:false)', await ev('eval_main', 'return ProjectSettings.get_setting("application/run/main_scene")') === 'res://main.tscn')
    ok('vector3 coerced', await ev('eval_cam', 'return root.get_node("Cam").position') === 'Vector3(0, 1, 5)')
    await call('save_world', 'save')
    await wait(500)
    r = await call('shot_3d', 'shot', { what: '3d' })
    px = r.ok && drawn(r); ok('shot 3d: the 3D view, drawn', !!px && r.what === '3d', { ...r, png: r.png?.length, px: px || (r.png && pixels(r.png)) })
    r = await call('edit_open', 'edit', { ops: [{ op: 'open_scene', path: 'main.tscn' }, { op: 'add', scene: 'res://world.tscn' }, { op: 'main_scene', path: 'res://main.tscn' }] })
    ok('open_scene, an instanced scene and main_scene', r.ok && r.done?.[0]?.scene === 'res://main.tscn' && r.done[1].path === 'World' && Object.keys(r.done[2]).join() === 'op', r)
    r = await call('scene_instanced', 'scene')
    const world = r.nodes?.find(n => n.path === 'World')
    ok('scene: an instanced scene is one entry, with its file', world?.instance === 'res://world.tscn' && !paths(r).includes('World/Cube') && r.open?.includes('res://world.tscn'), r)
    await call('save_main', 'save')

    /* eval */
    r = await call('eval_value', 'eval', { code: 'return 1 + 2' }); ok('eval returns a value', r.ok && r.result === 3, r)
    r = await call('eval_name', 'eval', { code: 'return root.name' }); ok('eval: root is the edited scene (StringName as text)', r.result === 'Main', r)
    r = await call('eval_vec', 'eval', { code: 'return [Vector2(1, 2), 3]' }); ok('eval: other values as var_to_str text', r.result === '[Vector2(1, 2), 3]', r)
    r = await call('eval_obj', 'eval', { code: 'return root' }); ok('eval: an object as its class', r.result === 'Node2D', r)
    r = await call('eval_null', 'eval', { code: 'print("said from a snippet")' }); ok('eval: nothing returned is null, and prints come back in log', r.ok && r.result === null && r.log?.some(l => /said from a snippet/.test(l)), r)
    r = await call('eval_spaces', 'eval', { code: 'if true:\n    return "spaces"' }); ok('eval indented with spaces', r.result === 'spaces', r)
    r = await call('eval_editor', 'eval', { code: 'return editor.get_edited_scene_root() == root and plugin != null' }); ok('eval: editor and plugin are set', r.result === true, r)
    t0 = Date.now()
    r = await call('eval_await', 'eval', { code: 'await editor.get_base_control().get_tree().create_timer(0.4).timeout\nreturn "waited"' })
    ok('eval with await answers when it is done', r.ok && r.result === 'waited' && Date.now() - t0 >= 350, { r, ms: Date.now() - t0 })
    r = await call('eval_await2', 'eval', { code: 'var t = editor.get_base_control().get_tree()\nawait t.process_frame\nawait t.create_timer(0.2).timeout\nawait t.process_frame\nreturn Vector2i(4, 5)' })
    ok('eval awaiting three times', r.ok && r.result === 'Vector2i(4, 5)', r)
    r = await call('eval_syntax', 'eval', { code: 'return (' }); ok('eval with a syntax error', r.ok === false && /^The snippet has a mistake \(error \d+\)\. See log\.$/.test(r.error), r)

    /* play */
    r = await call('run', 'run', {}, 25e3); ok('run: answers once the game plays', r.ok && r.playing === true, r)
    r = await call('scene_playing', 'scene'); ok('scene says it plays', r.playing === true, r.playing)
    await wait(1500)
    t0 = Date.now(); r = await call('shot_game', 'shot', { what: 'game' }, 25e3)
    const gameShot = r.ok ? drawn(r) : null
    if (mode === 'native' && !r.ok) ok('shot game fails cleanly (the game runtime is not native yet)', r.error === 'The game is not running, or did not answer.', r)
    else ok('shot game: the game\'s picture', !!gameShot && r.what === 'game', { ...r, png: r.png?.length })
    r = await call('press', 'press', { action: 'ui_right', seconds: 0.2 }, 25e3)
    if (mode === 'native' && !r.ok) ok('press fails cleanly (the game runtime is not native yet)', r.error === 'The game is not running, or did not answer.', r)
    else ok('press holds an action', r.ok && r.error === null, r)
    r = await call('press_bad', 'press', { action: 'no_such_action', seconds: 0.1 }, 25e3)
    if (mode === 'native' && r.error === 'The game is not running, or did not answer.') ok('press (bad action) fails cleanly', true)
    else ok('press with an unknown action', r.ok === false && r.error === 'No input action named no_such_action', r)
    r = await call('run_again', 'run', { scene: 'res://world.tscn' }, 25e3); ok('run again (a given scene) stops the last run first', r.ok && r.playing === true, r)
    r = await call('stop', 'stop'); ok('stop', r.ok && r.playing === false, r)
    await wait(1000)
    r = await call('scene_stopped', 'scene'); ok('stopped', r.playing === false, r.playing)
    r = await call('shot_game_off', 'shot', { what: 'game' }, 25e3); ok('shot game with nothing playing', r.ok === false && r.error === 'The game is not running, or did not answer.', r)

    /* the same through godot.mjs's tools */
    const s = await g.call('godot_scene'); ok('godot_scene reads it', !s.bad && /World/.test(s.text) && /Player/.test(s.text), s.text)
    const e = await g.call('godot_edit', { ops: [{ op: 'set', node: 'Score', props: { text: 'Tool' } }] }); ok('godot_edit', !e.bad && /^Done\./.test(e.text), e.text)
    const sn = await g.call('godot_snapshot', { what: '2d' }); ok('godot_snapshot saves the picture', !sn.bad && fs.existsSync(sn.file) && fs.statSync(sn.file).size > 1000, sn.text)
    const ex = await g.call('godot_eval', { code: 'return root.get_node("Score").text' }); ok('godot_eval', !ex.bad && /"result":"Tool"/.test(ex.text), ex.text)
    return rec
  } catch (e) {
    ok('no exception', false, e.stack)
    return rec
  } finally {
    link?.close(); await g.quit(); if (pid) await gone(pid)
  }
}

/* keys and value shapes, deep; arrays by their items' shapes */
const shape = v => v === null ? 'null' : Array.isArray(v) ? [...new Set(v.map(x => JSON.stringify(shape(x))))].map(s => JSON.parse(s)) : typeof v === 'object' ? Object.fromEntries(Object.keys(v).filter(k => k !== 'id' && k !== 'log').sort().map(k => [k, shape(v[k])])) : typeof v
const strip = v => Array.isArray(v) ? v.map(strip) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).filter(k => k !== 'id' && k !== 'log' && k !== 'png').sort().map(k => [k, strip(v[k])])) : v
/* replies whose values depend on the run (pictures, timings) are compared by shape only */
const BY_SHAPE = /^(shot_|eval_await)/
/* the game runtime (ws_game.cpp) is another port: until it lands, the native game shot and press fail cleanly instead */
const GAME_SIDE = /^(shot_game$|press)/

const recs = {}
for (const s of sides) recs[s] = await side(s)
if (recs.native && recs.addon) {
  const names = [...new Set([...Object.keys(recs.native), ...Object.keys(recs.addon)])]
  for (const n of names) {
    const a = recs.native[n], b = recs.addon[n]
    if (!a || !b) { check('compare ' + n + ': on both sides', false, { native: !!a, addon: !!b }); continue }
    if (GAME_SIDE.test(n) && a.error === 'The game is not running, or did not answer.' && b.error !== a.error) { console.log('note compare ' + n + ': native ' + JSON.stringify(strip(a)) + ', addon ' + JSON.stringify(strip(b)).slice(0, 200)); continue }
    const sa = JSON.stringify(shape(a)), sb = JSON.stringify(shape(b))
    check('compare ' + n + ': same keys and shapes', sa === sb, { native: sa, addon: sb })
    if (!BY_SHAPE.test(n) && sa === sb) { const va = JSON.stringify(strip(a)), vb = JSON.stringify(strip(b)); check('compare ' + n + ': same values', va === vb, { native: va, addon: vb }) }
  }
}
console.log(`\n${passed} passed, ${failed} failed (${sides.join(' and ')})`)
try { fs.rmSync(data, { recursive: true, force: true, maxRetries: 10 }) } catch {}
process.exitCode = failed ? 1 : 0
