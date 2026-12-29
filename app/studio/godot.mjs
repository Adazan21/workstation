// Studio: Godot 4, the free game engine, with Tiffany building inside it live.
// The editor runs our own small plugin (studio/godot/addons/tiffany_link), which listens on 127.0.0.1 behind a one-time token and writes
// its port and token to a link file this module reads. Chats reach it through the godot_* tools on the desktop's private pipe (engine.mjs door).
// The editor is the person's app once it is open: it is started on its own (not as a child the engine ends), so their work survives an engine restart,
// and a new engine finds it again through the link file.
import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import crypto from 'node:crypto'
import { spawn as spawnReal } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ME = path.dirname(fileURLToPath(import.meta.url)), ADDON = path.join(ME, 'godot', 'addons', 'tiffany_link'), TEMPLATE = path.join(ME, 'godot', 'template')
const fn = (name, description, properties = {}, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } })
const S = { type: 'string' }
export const TOOLS = [
  fn('godot_new', 'Makes a new Godot 4 game project and opens the Godot editor on it, docked beside the desktop, so the person watches you build. It starts with main.tscn (a Node2D called Main) as the main scene. Then use godot_edit, godot_script, godot_snapshot and godot_run.', { name: { ...S, description: 'The game\'s name' }, folder: { ...S, description: 'Optional parent folder; usually leave it out' } }, ['name']),
  fn('godot_open', 'Opens an existing Godot 4 project (its folder or its project.godot) in the editor, with Tiffany\'s link added, docked beside the desktop.', { path: { ...S, description: 'Project folder or project.godot' } }, ['path']),
  fn('godot_scene', 'Lists the scene open in the Godot editor: every node\'s path, type, script and main properties.'),
  fn('godot_edit', 'Changes the scene open in the Godot editor, live and undoable (Ctrl+Z). ops run in order; each is one of: {op:"add", parent:".", type:"ColorRect", name:"Player", props:{...}} (or scene:"res://x.tscn" instead of type), {op:"set", node:"Player", props:{...}}, {op:"attach", node:"Player", script:"res://player.gd"}, {op:"rename", node, name}, {op:"remove", node}, {op:"new_scene", type:"Node2D", path:"res://level.tscn"}, {op:"open_scene", path}, {op:"main_scene", path}. Node paths are relative to the scene root ("." is the root). Values: numbers, strings, [x,y] for vectors, "#ff8800" or [r,g,b,a] for colours, Godot literals like "Vector2(10, 20)", "res://..." to load a resource, {new:"RectangleShape2D", size:[32,32]} to make one.', { ops: { type: 'array', items: { type: 'object' } } }, ['ops']),
  fn('godot_script', 'Writes or replaces a script file (GDScript, or any text file) in the open Godot project; the editor reloads it and shows it. Give attach to put the script on a node.', { path: { ...S, description: 'e.g. res://player.gd' }, code: { ...S, description: 'The whole file' }, attach: { ...S, description: 'Optional node path to attach it to' } }, ['path', 'code']),
  fn('godot_save', 'Saves the scene open in the Godot editor.', { path: { ...S, description: 'Only for a scene never saved: where to save it' } }),
  fn('godot_run', 'Plays the game from the Godot editor (the main scene, or the scene given).', { scene: { ...S, description: 'Optional res:// scene to play instead' } }),
  fn('godot_stop', 'Stops the game playing from the Godot editor.'),
  fn('godot_snapshot', 'A picture of Godot: the whole editor, its 2D or 3D view, or the running game. Look at it to check your work.', { what: { type: 'string', enum: ['auto', 'editor', '2d', '3d', 'game'], description: 'auto: the game while it plays, else the editor' } }),
  fn('godot_press', 'Holds an input action in the running game for a moment (e.g. ui_right), to test controls; take a game snapshot after.', { action: S, seconds: { type: 'number' } }, ['action']),
  fn('godot_eval', 'Runs a short GDScript snippet inside the Godot editor for anything the other tools do not do. It is the body of a function: use `root` (the edited scene), `editor` (EditorInterface) and `plugin`; `return` a value to see it. print() output and errors come back in log.', { code: S }, ['code']),
]
const NAMES = new Set(TOOLS.map(t => t.function.name))

export const patchProject = text => {
  let t = text.replace(/\r\n/g, '\n')
  const PLUG = '"res://addons/tiffany_link/plugin.cfg"'
  if (!t.includes(PLUG)) {
    const m = /^\[editor_plugins\][^[]*?^enabled=PackedStringArray\(([^)]*)\)/ms.exec(t)
    if (m) t = t.slice(0, m.index) + m[0].replace(/PackedStringArray\(([^)]*)\)/, (_, a) => `PackedStringArray(${a.trim() ? a.trim() + ', ' : ''}${PLUG})`) + t.slice(m.index + m[0].length)
    else t = t.replace(/\n*$/, '\n\n[editor_plugins]\n\nenabled=PackedStringArray(' + PLUG + ')\n')
  }
  if (!/^TiffanyGame=/m.test(t)) {
    const line = 'TiffanyGame="*res://addons/tiffany_link/game.gd"'
    if (/^\[autoload\]$/m.test(t)) t = t.replace(/^\[autoload\]\n\n?/m, s => s + line + '\n')
    else t = t.replace(/\n*$/, '\n\n[autoload]\n\n' + line + '\n')
  }
  return t
}
export const folderName = n => String(n ?? '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 60) || 'My Game'
const alive = pid => { if (!(pid > 0)) return false; try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
/* Workstation Engine (our own stripped-down Godot 4.8 with the Workstation shell, built by engine\build-engine.cmd) comes first; the official Godot is the fallback */
const findEngine = dirs => { for (const d of dirs) { const f = path.join(d, 'WorkstationEngine.exe'); if (fs.existsSync(f)) return f } return null }
const findExe = dirs => { for (const d of dirs) { try { const f = fs.readdirSync(d).find(f => /^Godot_v4.*_win64\.exe$/i.test(f) && !/console/i.test(f)); if (f) return path.join(d, f) } catch {} } return null }

/* Tiffany's hand in Godot: for each step, the node it works on and a few words for the person, sent with the command as hand (the plugin selects
   and frames that node and draws her ring on it). "." is the scene's root; an added node is shown on its parent first, then on itself */
const leaf = p => String(p ?? '').split('/').pop() || 'the scene', who = p => !p || p === '.' ? 'the scene' : leaf(p)
export function aimOp(o = {}) {
  const k = String(o.op ?? ''), keys = Object.keys(o.props ?? {}), file = p => String(p ?? '').replace(/^res:\/\//, '').split('/').pop()
  const say = k === 'add' ? `Adding ${o.name ?? o.type ?? leaf(o.scene) ?? 'a node'}` + (o.parent && o.parent !== '.' ? ' to ' + leaf(o.parent) : '') : k === 'set' ? `Changing ${who(o.node)}` + (keys.length && keys.length < 3 ? ' ' + keys.join(' and ').replace(/_/g, ' ') : '')
    : k === 'attach' ? `Putting ${file(o.script)} on ${who(o.node)}` : k === 'rename' ? `Renaming ${who(o.node)} to ${o.name}` : k === 'remove' ? `Removing ${who(o.node)}` : k === 'new_scene' ? `Making ${file(o.path) || 'a new scene'}` : k === 'open_scene' ? `Opening ${file(o.path)}` : k === 'main_scene' ? `Making ${file(o.path)} the main scene` : 'Building the scene'
  return { node: k === 'add' ? String(o.parent ?? '.') : /^(new_scene|open_scene|main_scene)$/.test(k) ? null : String(o.node ?? '.'), say: say.slice(0, 64) }
}
const stepsOf = a => (Array.isArray(a) ? a : []).slice(-30).map(s => ({ label: String(s?.label ?? ''), state: ['run', 'ok', 'bad'].includes(s?.state) ? s.state : 'run' }))

/* ask(text, onUpdate): Godot's own Tiffany conversation (the dock inside the editor); onUpdate({ text, steps:[{label, state}], done }) streams the answer.
   openChat(): optional, shows that conversation on the desktop when the dock's "Open in the desktop" is pressed (a studio.ai.open event is said either way). */
/* hand(): { on, calm } for Tiffany's hand (off: none is sent; calm, for Less motion: it jumps and the view stays put) */
export function godot({ data, here, say = () => {}, toast = () => {}, env = e => ({ ...process.env, ...e }), exe, spawn = spawnReal, waitMs = 120e3, ask = null, openChat = null, pollMs = 700, relinkMs = 4e3, hand = () => ({ on: true }) }) {
  const ROOT = path.join(data, 'studio'), GAMES = path.join(ROOT, 'games'), LINKS = path.join(ROOT, 'godot'), SHOTS = path.join(ROOT, 'shots')
  const godotExe = () => exe ?? process.env.WORKSTATION_GODOT ?? findEngine([path.join(here ?? ME, '..', 'tools', 'engine'), path.join(ME, '..', '..', 'tools', 'engine')]) ?? findExe([path.join(here ?? ME, '..', 'tools', 'godot'), path.join(ME, '..', '..', 'tools', 'godot')])
  const linkOf = dir => path.join(LINKS, 'link-' + crypto.createHash('sha1').update(path.resolve(dir).toLowerCase()).digest('hex').slice(0, 12) + '.json')
  let cur = null, n = 0, off = null, relinking = false, opening = 0
  const busy = on => { clearTimeout(off); if (on) say({ t: 'studio.busy', app: 'godot', on: true, text: 'Tiffany is building…' }); else off = setTimeout(() => say({ t: 'studio.busy', app: 'godot', on: false }), 1500) }

  function addLink(dir) {
    fs.cpSync(ADDON, path.join(dir, 'addons', 'tiffany_link'), { recursive: true, force: true })
    const p = path.join(dir, 'project.godot'), was = fs.readFileSync(p, 'utf8'), now = patchProject(was)
    if (now !== was.replace(/\r\n/g, '\n')) fs.writeFileSync(p, now)
  }
  function make(name, parent) {
    const base = path.resolve(parent || GAMES), nice = folderName(name); fs.mkdirSync(base, { recursive: true })
    let dir = path.join(base, nice); for (let i = 2; fs.existsSync(dir); i++) dir = path.join(base, nice + ' ' + i)
    fs.cpSync(TEMPLATE, dir, { recursive: true })
    const p = path.join(dir, 'project.godot'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('config/name="NAME"', 'config/name=' + JSON.stringify(String(name || nice))))
    return dir
  }
  const projectDir = t => { let d = path.resolve(String(t ?? '')); if (/project\.godot$/i.test(d)) d = path.dirname(d); if (!fs.existsSync(path.join(d, 'project.godot'))) throw Error('There is no Godot project (project.godot) at ' + d); return d }

  function connect(dir, link) {
    return new Promise((ok, no) => {
      const s = net.connect({ host: '127.0.0.1', port: link.port }), pend = new Map(); let buf = ''
      const c = { dir, pid: link.pid, token: link.token, s, pend, version: link.version, up: false }
      s.setEncoding('utf8'); s.setNoDelay(true)
      s.on('connect', () => { c.up = true; ok(c) })
      s.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let r; try { r = JSON.parse(l) } catch { continue } const w = pend.get(r.id); if (w) { pend.delete(r.id); clearTimeout(w.t); w.ok(r) } } })
      const end = e => { c.up = false; clearInterval(c.poll); for (const w of pend.values()) { clearTimeout(w.t); w.no(Error('Godot closed the link' + (e ? ': ' + e.message : '.'))) } pend.clear(); if (cur === c) cur = null; no(e ?? Error('closed')) }
      s.on('error', end); s.on('close', () => end())
    })
  }
  const send = (c, cmd, args = {}, ms = 30e3) => new Promise((ok, no) => { const id = ++n, t = setTimeout(() => { c.pend.delete(id); no(Error('Godot did not answer in time (' + cmd + ').')) }, ms); c.pend.set(id, { ok, no, t }); c.s.write(JSON.stringify({ token: c.token, id, cmd, ...args }) + '\n') })
  const readLink = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')) } catch { return null } }

  /* the dock inside Godot: while linked, collect what was typed there about every pollMs, ask Tiffany, and stream her reply and steps back.
     Without ask nothing is collected, and the dock itself says to use the desktop's chat when nobody picks a prompt up. */
  function watch(c) {
    clearInterval(c.poll); c.queue = Promise.resolve()
    if (typeof ask !== 'function') return
    c.poll = setInterval(() => {
      if (!c.up || cur !== c) return clearInterval(c.poll)
      if (c.polling) return
      c.polling = true
      send(c, 'inbox', {}, 5e3).then(r => { for (const m of Array.isArray(r?.items) ? r.items : []) take(c, m) }).catch(() => {}).finally(() => { c.polling = false })
    }, pollMs)
    c.poll.unref?.()
  }
  function take(c, m) {
    if (m?.open) { try { openChat?.() } catch {} say({ t: 'studio.ai.open', app: 'godot' }); return }
    const text = String(m?.text ?? '').trim(); if (!text) return
    const reply = o => { if (c.up) send(c, 'reply', o, 10e3).catch(() => {}) }
    c.queue = c.queue.then(() => new Promise(fin => {
      let last = null, timer = null, at = 0, over = false
      const push = () => { timer = null; at = Date.now(); if (last) reply(last) }
      const cap = setTimeout(() => up({ done: true }), 15 * 60e3); cap.unref?.()
      const up = u => {
        if (over) return
        last = { text: String(u?.text ?? last?.text ?? ''), steps: stepsOf(u?.steps ?? last?.steps), done: !!u?.done }
        if (last.done) { over = true; clearTimeout(timer); clearTimeout(cap); push(); fin() } else if (!timer) { timer = setTimeout(push, Math.max(0, 150 - (Date.now() - at))); timer.unref?.() }
      }
      Promise.resolve().then(() => ask(text, up)).then(r => up({ ...(typeof r === 'string' ? { text: r } : r && typeof r === 'object' ? r : {}), done: true }), e => up({ text: 'That did not work: ' + String(e?.message ?? e), done: true }))
    }))
  }
  async function attach(dir, link) {
    const c = await connect(dir, link)
    try { const hi = await send(c, 'hello'); c.version = hi.version; c.pid = hi.pid ?? c.pid } catch (e) { c.s.destroy(); throw e }
    cur = c; watch(c); return c
  }
  /* after an engine restart, quietly link again to a Godot that is still open (no new window, no docking), so its dock keeps working */
  async function relink() {
    if (cur?.up || relinking || opening) return
    relinking = true
    try { for (const f of fs.existsSync(LINKS) ? fs.readdirSync(LINKS) : []) { const l = readLink(path.join(LINKS, f)); if (l?.project && l.port && alive(l.pid)) { try { await attach(l.project, l); return } catch {} } } } finally { relinking = false }
  }
  if (typeof ask === 'function' && relinkMs > 0) { const t = setInterval(() => { if (!cur?.up) relink().catch(() => {}) }, relinkMs); t.unref?.() }

  async function open(target, opt) { opening++; try { return await opening1(target, opt) } finally { opening-- } }
  async function opening1(target, { mode = 'side' } = {}) {
    const dir = projectDir(target); addLink(dir)
    if (cur?.up && path.resolve(cur.dir).toLowerCase() === dir.toLowerCase()) { say({ t: 'dock.ask', pid: cur.pid, mode, name: 'Godot' }); return cur }
    const f = linkOf(dir); fs.mkdirSync(LINKS, { recursive: true })
    let link = readLink(f), c = null
    if (link && alive(link.pid)) c = await connect(dir, link).catch(() => null)
    if (!c) {
      const x = godotExe(); if (!x || !fs.existsSync(x)) throw Error('Godot is not installed (looked in tools\\engine and tools\\godot).')
      fs.rmSync(f, { force: true })
      const p = spawn(x, ['--editor', '--path', dir], { env: env({ TIFFANY_LINK: f }), detached: true, stdio: 'ignore' }); p.on?.('error', e => toast('Godot did not start: ' + e.message)); p.unref?.()
      const until = Date.now() + waitMs
      while (!(link = readLink(f))) { if (Date.now() > until) throw Error('Godot started but its link did not come up.'); if (p.exitCode != null) throw Error('Godot closed while starting.'); await new Promise(r => setTimeout(r, 250)) }
      c = await connect(dir, link)
    }
    const hi = await send(c, 'hello'); c.version = hi.version; c.pid = hi.pid ?? c.pid; cur = c; watch(c)
    say({ t: 'dock.ask', pid: c.pid, mode, name: 'Godot' })
    return c
  }
  async function live() {
    if (cur?.up) return cur
    for (const f of fs.existsSync(LINKS) ? fs.readdirSync(LINKS) : []) { const l = readLink(path.join(LINKS, f)); if (l?.project && alive(l.pid)) { try { return await open(l.project) } catch {} } }
    throw Error('No Godot project is open. Call godot_new or godot_open first.')
  }
  const short = r => { const o = { ...r }; delete o.id; delete o.ok; return JSON.stringify(o) }
  const sceneText = r => !r.nodes ? (r.note ?? 'No scene is open.') : 'Scene ' + (r.scene || '(not saved yet)') + (r.playing ? ' (the game is playing)' : '') + ', main scene ' + (r.main || 'none') + ':\n' + r.nodes.map(x => '  '.repeat(x.depth) + x.path + ' (' + x.type + ')' + (x.script ? ' script ' + x.script : '') + (x.instance ? ' instance of ' + x.instance : '') + (Object.keys(x.props ?? {}).length ? ' ' + JSON.stringify(x.props) : '')).join('\n') + (r.log?.length ? '\nlog:\n' + r.log.join('\n') : '')

  /* what a command carries for Tiffany's hand, unless it is switched off; a plugin from before the hand just ignores it */
  const aim = o => { const h = { on: true, ...(hand() ?? {}) }; return h.on ? { hand: { calm: !!h.calm, ...o } } : {} }
  async function call(name, q = {}) {
    busy(true)
    try {
      if (name === 'godot_new') { const dir = make(q.name, q.folder); const c = await open(dir); return { text: `Made "${q.name}" in ${dir} and opened it in Godot ${c.version}. It has main.tscn (a Node2D called Main) as the main scene, open in the editor.` } }
      if (name === 'godot_open') { const c = await open(q.path); return { text: `Opened ${c.dir} in Godot ${c.version}.` } }
      const c = await live()
      if (name === 'godot_scene') { const r = await send(c, 'scene', aim({ say: 'Reading the scene', press: false })); return { text: sceneText(r), bad: !r.ok } }
      if (name === 'godot_edit') { const ops = Array.isArray(q.ops) ? q.ops : [], r = await send(c, 'edit', { ops, ...aim({ steps: ops.map(o => aimOp(o)) }) }); return { text: (r.ok ? 'Done. ' : 'Stopped at a problem. ') + short(r), bad: !r.ok } }
      if (name === 'godot_script') { const r = await send(c, 'script', { path: q.path, code: q.code, ...(q.attach ? { attach: q.attach } : {}), ...aim({ node: q.attach ? String(q.attach) : null, say: ('Writing ' + String(q.path ?? 'a script').replace(/^res:\/\//, '').split('/').pop()).slice(0, 64), press: !!q.attach }) }); return { text: (r.ok ? 'Written and reloaded. ' : '') + short(r), bad: !r.ok } }
      if (name === 'godot_save') { const r = await send(c, 'save', { ...(q.path ? { path: q.path } : {}), ...aim({ say: 'Saving the scene', press: false }) }); return { text: (r.ok ? 'Saved. ' : '') + short(r), bad: !r.ok } }
      if (name === 'godot_run') { const r = await send(c, 'run', { ...(q.scene ? { scene: q.scene } : {}), ...aim({ say: 'Playing the game', press: false }) }, 20e3); return { text: r.ok ? 'The game is playing.' + (r.log?.length ? ' log: ' + r.log.join(' | ') : '') : 'The game did not start. ' + short(r), bad: !r.ok } }
      if (name === 'godot_stop') { await send(c, 'stop'); return { text: 'Stopped the game.' } }
      if (name === 'godot_press') { const r = await send(c, 'press', { action: q.action, seconds: +q.seconds || 0.5 }, 20e3); return { text: r.ok ? `Held ${q.action}.` : short(r), bad: !r.ok } }
      if (name === 'godot_eval') { const r = await send(c, 'eval', { code: String(q.code ?? '') }, 30e3); return { text: short(r), bad: !r.ok } }
      if (name === 'godot_snapshot') {
        const r = await send(c, 'shot', { what: q.what || 'auto' }, 20e3); if (!r.ok) return { bad: true, text: short(r) }
        fs.mkdirSync(SHOTS, { recursive: true }); const file = path.join(SHOTS, 'godot-' + new Date().toISOString().replace(/[:.]/g, '-') + '.png'); fs.writeFileSync(file, Buffer.from(r.png, 'base64'))
        return { text: `Godot ${r.what}, ${r.w}x${r.h}, saved as ${file}`, image: r.png, file }
      }
      return { bad: true, text: 'There is no such tool.' }
    } catch (e) { return { bad: true, text: String(e.message) } } finally { busy(false) }
  }
  const recent = () => { try { return fs.readdirSync(GAMES).map(d => path.join(GAMES, d)).filter(d => fs.existsSync(path.join(d, 'project.godot'))).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] } catch { return null } }
  const act = {
    /* the bar ("godot", "make a game") and Files (project.godot): the given project, else the one open, else the newest, else a new one */
    'godot.stop': async () => { const c = cur; if (c?.up) await send(c, 'quit', {}, 5e3).catch(() => {}) }, /* the dock's close: Godot quits as if you closed it, asking to save if needed */
    'godot.open': async ({ path: p }) => { try { const to = p || cur?.dir || recent() || make('My Game'); const c = await open(to); toast('Workstation Engine is open: ' + path.basename(c.dir) + '. Ask Tiffany to build something in it.') } catch (e) { toast(String(e.message)) } },
  }
  return { tools: TOOLS, has: n => NAMES.has(n), call, act, open, make, quit: async () => { const c = cur; if (c?.up) await send(c, 'quit', {}, 5e3).catch(() => {}) }, state: () => cur && { dir: cur.dir, pid: cur.pid, up: cur.up, version: cur.version } }
}
