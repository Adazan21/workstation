// Tiffany's dock and Tiffany's hand, built into Workstation Engine (native link: the project has no addon). The real engine, opened
// invisibly. The dock is driven the way a person would (typing, the chips, "Open in the desktop") through godot_eval, and read back
// the same way; godot.mjs's ask() gets the prompt and its streamed reply shows in the dock. The hand rides a command's "hand" (sent
// raw: godot.mjs sends no hand to an editor nobody can see) and native edit's steps; pictures of the whole window show her ring.
//   node tests/godot-native-dock-test.mjs          (WORKSTATION_GODOT=<exe> tests another build; skipped if no engine is built)
import { godot, aimOp } from '../app/studio/godot.mjs'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import zlib from 'node:zlib'; import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const exe = process.env.WORKSTATION_GODOT ?? path.join(HERE, '..', 'tools', 'engine', 'WorkstationEngine.exe')
if (!fs.existsSync(exe)) { console.log('skipped: Workstation Engine is not built (engine\\build-engine.cmd)'); process.exit(0) }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'godot-native-dock-')), data = path.join(tmp, 'data'), dir = path.join(tmp, 'Dock Game')
fs.cpSync(path.join(HERE, '..', 'app', 'studio', 'godot', 'template'), dir, { recursive: true })
fs.writeFileSync(path.join(dir, 'project.godot'), fs.readFileSync(path.join(dir, 'project.godot'), 'utf8').replace('config/name="NAME"', 'config/name="Dock Game"'))
fs.writeFileSync(path.join(dir, 'main.tscn'), '[gd_scene format=3]\n\n[node name="Main" type="Node2D"]\n\n[node name="Box" type="ColorRect" parent="."]\noffset_left = 400.0\noffset_top = 200.0\noffset_right = 600.0\noffset_bottom = 400.0\ncolor = Color(1, 0.533, 0, 1)\n\n[node name="Player" type="Node2D" parent="."]\nposition = Vector2(150, 120)\n')

let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 8000) => { const t = Date.now() + ms; while (!(await f())) { if (Date.now() > t) return false; await nap(100) } return true }

/* PNG (8-bit RGB or RGBA, not interlaced, as Godot saves them) into pixels, to look for her ring */
function png(b64) {
  const b = Buffer.from(b64, 'base64'); let i = 8, w = 0, h = 0, type = 0; const idat = []
  while (i < b.length) { const len = b.readUInt32BE(i), t = b.toString('ascii', i + 4, i + 8), d = b.subarray(i + 8, i + 8 + len); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); type = d[9] } else if (t === 'IDAT') idat.push(d); i += 12 + len }
  const raw = zlib.inflateSync(Buffer.concat(idat)), bpp = type === 6 ? 4 : 3, stride = w * bpp, px = Buffer.alloc(h * stride)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), o = y * stride
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[o + x - bpp] : 0, u = y > 0 ? px[o - stride + x] : 0, c = x >= bpp && y > 0 ? px[o - stride + x - bpp] : 0
      const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c)
      px[o + x] = (src[x] + [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][f]) & 255
    }
  }
  return { w, h, at: (x, y) => { const k = (Math.round(y) * w + Math.round(x)) * bpp; return [px[k], px[k + 1], px[k + 2]] } }
}
/* her ring around a spot, over a node of one colour: pixels far from that colour within 18 px, and the caption's dark plate to the right */
const far = ([r, g, b], [R, G, B]) => Math.abs(r - R) + Math.abs(g - G) + Math.abs(b - B) > 60
function ring(img, [cx, cy], under, k = 1) {
  let marks = 0, plate = 0
  for (let y = cy - 18; y <= cy + 18; y++) for (let x = cx - 18; x <= cx + 18; x++) if (far(img.at(x * k, y * k), under)) marks++
  for (let y = cy - 6; y <= cy + 6; y++) for (let x = cx + 30; x <= cx + 80; x++) { const [r, g, b] = img.at(x * k, y * k); if (r < 60 && g < 60 && b < 60) plate++ }
  return { marks, plate }
}
/* what changed around a spot between two pictures */
function changed(a, b, [cx, cy]) {
  let n = 0
  for (let y = cy - 18; y <= cy + 18; y++) for (let x = cx - 18; x <= cx + 18; x++) if (far(a.at(x, y), b.at(x, y))) n++
  return n
}
const ORANGE = [255, 136, 0], SKY = [51, 204, 255]

const said = [], asks = [], opened = []
const ask = async (text, up) => {
  asks.push(text)
  up({ text: 'On it', steps: [{ label: 'Adding a jump', state: 'run' }] })
  await nap(1800)
  return { text: 'The player **jumps** with `Space`.\n- one\n- two', steps: [{ label: 'Adding a jump', state: 'ok' }, { label: 'Tried a double jump', state: 'bad' }] }
}
/* first without ask: nobody collects what is typed in the dock */
const g0 = godot({ data, exe, native: true, say: m => said.push(m), toast: () => {}, hand: () => ({ on: false }) })
await g0.open(dir, { invisible: true })
const linkFile = path.join(data, 'studio', 'godot', 'link-' + crypto.createHash('sha1').update(path.resolve(dir).toLowerCase()).digest('hex').slice(0, 12) + '.json')
const link = JSON.parse(fs.readFileSync(linkFile, 'utf8').replace(/^\uFEFF/, ''))
const sock = net.connect({ host: '127.0.0.1', port: link.port }); await new Promise(r => sock.on('connect', r)); sock.setEncoding('utf8')
let buf = '', ids = 0; const pend = new Map()
sock.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const r = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); pend.get(r.id)?.(r); pend.delete(r.id) } })
const raw = (cmd, args = {}) => new Promise(ok => { const id = 't' + (++ids); pend.set(id, ok); sock.write(JSON.stringify({ token: link.token, id, cmd, ...args }) + '\n') })
const ev = async code => { const r = await raw('eval', { code }); if (!r.ok) console.log('  (eval said: ' + JSON.stringify(r).slice(0, 300) + ')'); return r.result }
const evj = async code => { const v = await ev(code); try { return JSON.parse(v) } catch { return {} } }

const FIND = 'var d = null\nfor n in editor.get_base_control().find_children("Tiffany", "PanelContainer", true, false):\n\tif not n.find_children("*", "LineEdit", true, false).is_empty():\n\t\td = n\n'
const dock = () => evj(FIND + 'if d == null:\n\treturn "{}"\nvar ls = []\nfor l in d.find_children("*", "Label", true, false):\n\tif l.is_visible_in_tree():\n\t\tls.append(l.text)\n' +
  'var input = d.find_children("*", "LineEdit", true, false)[0]\nvar send = null\nfor b in d.find_children("*", "Button", true, false):\n\tif b.text == "Send":\n\t\tsend = b\n' +
  'var box = d.get_parent()\nvar insp = EditorInterface.get_inspector()\nreturn JSON.stringify({"title": box.title, "key": box.layout_key, "color": box.title_color.to_html(false), "shown": d.is_visible_in_tree(), "labels": ls, ' +
  '"reply": d.find_children("*", "RichTextLabel", true, false)[0].text, "placeholder": input.placeholder_text, "editable": input.editable, "send_off": send.disabled, ' +
  '"dock": [d.global_position.x, d.global_position.y, d.size.x, d.size.y], "inspector": [insp.global_position.x, insp.global_position.y, insp.size.x, insp.size.y], ' +
  '"once": EditorInterface.get_editor_settings().get_project_metadata("tiffany", "dock_shown", false), ' +
  /* v2 (the simple editor, the engine's default): which editor it is, whether the Inspector is out, whether the idea chips show, the window width */
  '"simple": not EditorInterface.get_editor_settings().has_setting("workstation/ui/simple") or EditorInterface.get_editor_settings().get_setting("workstation/ui/simple"), ' +
  '"inspector_open": insp.is_visible_in_tree(), "ideas_shown": d.find_children("*", "HFlowContainer", true, false)[0].is_visible_in_tree(), "width": editor.get_base_control().size.x})')
const type = t => ev(FIND + `var input = d.find_children("*", "LineEdit", true, false)[0]\ninput.text = ${JSON.stringify(t)}\ninput.text_submitted.emit(input.text)`)
const press = t => ev(FIND + `for b in d.find_children("*", "Button", true, false):\n\tif b.text.begins_with(${JSON.stringify(t)}):\n\t\tb.pressed.emit()`)
const window = async () => png(await ev('return Marshalls.raw_to_base64(editor.get_base_control().get_viewport().get_texture().get_image().save_png_to_buffer())'))
const spot = p => evj(`var n = root.get_node_or_null(${JSON.stringify(p)})\nvar vp = editor.get_editor_viewport_2d()\nvar at = vp.get_parent().global_position + vp.global_canvas_transform * (n.get_global_rect().get_center() if n is Control else n.global_position)\nreturn JSON.stringify([int(at.x), int(at.y)])`)
const selected = () => evj('var s = []\nfor n in editor.get_selection().get_selected_nodes():\n\ts.append(str(n.name))\nreturn JSON.stringify(s)')

try {
  const hi = await raw('hello')
  check('the engine has the link built in, and the project got no addon', hi.native === true && !fs.existsSync(path.join(dir, 'addons', 'tiffany_link')), JSON.stringify(hi))
  await nap(2500)
  let d = await dock()
  check('Tiffany\'s dock is there: titled Tiffany, layout key tiffany, title colour #8fb9ff, shown once for this project', d.title === 'Tiffany' && d.key === 'tiffany' && d.color === '8fb9ff' && d.shown && d.once === true, JSON.stringify(d))
  if (d.simple) {
    /* v2, the simple editor: the conversation alone on the right, the Inspector put away, just the message box (Enter sends) */
    check('simple editor: it is on the right, on its own, and the Inspector is put away', d.dock && d.dock[0] > d.width / 2 && !d.inspector_open, JSON.stringify([d.dock, d.width, d.inspector_open]))
    check('simple editor: it greets, says it waits for the desktop, and shows only the message box', d.labels?.includes('What should we build?') && d.labels?.includes('Waiting for the desktop') && d.placeholder === 'Tell Tiffany what to build…' && d.editable && !d.ideas_shown, JSON.stringify(d))
  } else {
    check('it sits under the Inspector, in its own place', d.dock && d.inspector && Math.abs(d.dock[0] - d.inspector[0]) < 40 && d.dock[1] >= d.inspector[1] + d.inspector[3] - 2, JSON.stringify([d.dock, d.inspector]))
    check('it greets, offers ideas and says it waits for the desktop', d.labels?.includes('What should we build?') && d.labels?.includes('Waiting for the desktop') && d.placeholder === 'Ask Tiffany…' && d.editable && !d.send_off && d.ideas_shown, JSON.stringify(d))
  }

  await press('Open in the desktop')
  d = await dock()
  check('"Open in the desktop" while nothing is linked says so', d.labels?.includes('The desktop is not linked yet. Open Tiffany on the desktop.'), JSON.stringify(d.labels))
  await type('Make the player jump')
  d = await dock()
  check('a typed prompt shows as hers to answer, and the dock is busy', d.labels?.includes('Make the player jump') && /Waiting for the desktop…/.test(d.reply) && d.placeholder === 'Tiffany is building…' && !d.editable && d.send_off, JSON.stringify(d))
  await nap(4600)
  d = await dock()
  check('nobody collected it within 4 s: the dock says to use the desktop\'s chat, and is free again', d.reply === "Open the desktop's chat to talk to Tiffany." && d.editable && !d.send_off, JSON.stringify(d))
  const box0 = await raw('inbox')
  check('the stale prompt left the inbox', box0.ok && Array.isArray(box0.items) && box0.items.length === 0, JSON.stringify(box0))

  const r1 = await raw('reply', { text: 'Working: **two** steps', steps: [{ label: 'Adding a jump', state: 'run' }, { label: 'Wrote player.gd', state: 'ok' }, { label: 'Tried a double jump', state: 'bad' }, 'junk'], done: false })
  d = await dock()
  check('reply on its own answers ok (without a log) and shows the text and its steps, busy while not done', r1.ok && !('log' in r1) && d.reply === 'Working: [b]two[/b] steps' && ['Adding a jump', 'Wrote player.gd', 'Tried a double jump'].every(s => d.labels.includes(s)) && d.send_off, JSON.stringify(r1) + ' ' + JSON.stringify(d))
  await raw('reply', { text: '', steps: [], done: true })
  d = await dock()
  check('a done reply with no text keeps the last text, clears the steps and frees the input', d.reply === 'Working: [b]two[/b] steps' && !d.labels.includes('Adding a jump') && d.editable, JSON.stringify(d))

  /* now the desktop listens: godot.mjs with ask() polls the inbox */
  const g = godot({ data, exe, native: true, say: m => said.push(m), toast: () => {}, hand: () => ({ on: false }), ask, openChat: () => opened.push(1), pollMs: 150 })
  await g.open(dir, { invisible: true })
  check('linked: the dock says so', await until(async () => (await dock()).labels?.includes('Linked to the desktop'), 5000))
  await type('  Make the player jump ')
  check('a prompt typed in the dock reaches ask, trimmed', await until(() => asks.length === 1, 5000) && asks[0] === 'Make the player jump', JSON.stringify(asks))
  check('her streamed answer shows while she works (a running step, busy)', await until(async () => { const x = await dock(); return x.reply === 'On it' && x.labels.includes('Adding a jump') && x.send_off }, 3000), JSON.stringify(await dock()))
  check('her final answer shows, Markdown made rich, and the dock is free again', await until(async () => { const x = await dock(); return /The player \[b\]jumps\[\/b\] with \[color=#a9c8ff\]\[code\]Space\[\/code\]\[\/color\]\.\n  •  one\n  •  two/.test(x.reply) && x.labels.includes('Tried a double jump') && x.editable && !x.send_off }, 5000), JSON.stringify(await dock()))
  await press('Add a score label')
  check('a suggestion chip asks too', await until(() => asks.length === 2, 5000) && asks[1] === 'Add a score label', JSON.stringify(asks))
  await until(async () => (await dock()).editable, 5000)
  await press('Open in the desktop')
  check('"Open in the desktop" opens that conversation on the desktop', await until(() => opened.length === 1, 3000) && said.some(m => m.t === 'studio.ai.open' && m.app === 'godot'), JSON.stringify(said.slice(-3)))
  d = await dock()
  check('and the dock says it is opening it', d.labels?.includes('Opening it in the desktop…'), JSON.stringify(d.labels))

  /* the hand (in the 2D view: a new project opens on 3D) */
  await ev('EditorInterface.set_main_screen_editor("2D")'); await nap(600)
  const at = await spot('Box')
  const bare = ring(await window(), at, ORANGE)
  const s1 = await raw('save', { hand: { node: 'Box', say: 'Saving', press: true } })
  await nap(700)
  const sel = await selected(), atBox = await spot('Box'), w1 = await window(), on = ring(w1, atBox, ORANGE)
  check('a command\'s hand selects its node (and the command still runs)', s1.ok && sel.length === 1 && sel[0] === 'Box', JSON.stringify(s1) + ' ' + JSON.stringify(sel))
  check('her ring and caption are drawn on that node in the 2D view', on.marks > 60 && on.plate > 150 && bare.marks < 5, JSON.stringify({ on, bare, at, atBox }))
  const shot = await g.call('godot_snapshot', { what: 'editor' }), si = shot.image ? png(shot.image) : null
  check('godot_snapshot of the editor leaves her hand out', !shot.bad && si && ring(si, atBox, ORANGE, si.w / w1.w).marks < 5, shot.text + ' ' + JSON.stringify(si && ring(si, atBox, ORANGE, si.w / w1.w)))
  check('right after the picture the hand is back', ring(await window(), atBox, ORANGE).marks > 60)

  const t0 = Date.now()
  const ops = [{ op: 'set', node: 'Player', props: { position: [300, 150] } }, { op: 'add', parent: '.', type: 'ColorRect', name: 'Star', props: { position: [700, 100], size: [80, 80], color: '#33ccff' } }]
  const e1 = await raw('edit', { ops, hand: { calm: false, steps: ops.map(o => aimOp(o)) } })
  const took = Date.now() - t0
  check('native edit waits for her hand to glide to each node (0.4 s each move)', e1.ok && took >= 750, took + ' ms ' + JSON.stringify(e1))
  await nap(300)
  const sel2 = await selected(), atStar = await spot('Star'), star = ring(await window(), atStar, SKY)
  check('after adding, the hand rests on the new node, selected', sel2[0] === 'Star' && star.marks > 60, JSON.stringify(sel2) + ' ' + JSON.stringify(star))
  const t1 = Date.now()
  const e2 = await raw('edit', { ops: [{ op: 'set', node: 'Box', props: { color: '#00ff00' } }, { op: 'set', node: 'Player', props: { position: [320, 150] } }], hand: { calm: true, steps: [aimOp({ op: 'set', node: 'Box', props: { color: 1 } }), aimOp({ op: 'set', node: 'Player', props: { position: 1 } })] } })
  check('calm (Less motion): the hand jumps, nothing waits', e2.ok && Date.now() - t1 < 500, (Date.now() - t1) + ' ms')
  await nap(300)
  const atPlayer = await spot('Player'), wa = await window()
  await nap(4800)
  const wb = await window()
  check('a few seconds after her last step the hand is gone', changed(wa, wb, atPlayer) > 40 && changed(wb, await window(), atPlayer) === 0, changed(wa, wb, atPlayer))
  await g.quit()
} catch (e) { check('no crash', false, e.stack) }
sock.destroy(); await nap(1500)
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
