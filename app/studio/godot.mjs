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
  fn('godot_new', 'Makes a new Godot 4 game project and opens the Godot editor on it, docked beside the desktop, so the person watches you build. It starts with main.tscn (a Node2D called Main) as the main scene. Then use godot_edit, godot_script, godot_snapshot and godot_run.', { name: { ...S, description: 'The game\'s name' }, folder: { ...S, description: 'Optional parent folder; usually leave it out' }, invisible: { type: 'boolean', description: 'true: work without showing the editor on the person\'s screen (nothing appears, no focus is taken; it still renders, so snapshots and godot_look work; games you run are invisible and muted). godot_show lets them watch.' } }, ['name']),
  fn('godot_open', 'Opens an existing Godot 4 project (its folder or its project.godot) in the editor, with Tiffany\'s link added, docked beside the desktop.', { path: { ...S, description: 'Project folder or project.godot' }, invisible: { type: 'boolean', description: 'true: work without showing the editor on the person\'s screen (nothing appears, no focus is taken; it still renders, so snapshots and godot_look work; games you run are invisible and muted). godot_show lets them watch.' } }, ['path']),
  fn('godot_show', 'Shows the Godot editor you are working in invisibly, docked beside the desktop so the person can watch (show:true, the default), or hides it again and keeps working (show:false).', { show: { type: 'boolean' } }),
  fn('godot_scene', 'Lists the scene open in the Godot editor: every node\'s path, type, script and main properties.'),
  fn('godot_edit', 'Changes the scene open in the Godot editor, live and undoable (Ctrl+Z). ops run in order; each is one of: {op:"add", parent:".", type:"ColorRect", name:"Player", props:{...}} (or scene:"res://x.tscn" instead of type), {op:"set", node:"Player", props:{...}}, {op:"attach", node:"Player", script:"res://player.gd"}, {op:"rename", node, name}, {op:"remove", node}, {op:"new_scene", type:"Node2D", path:"res://level.tscn"}, {op:"open_scene", path}, {op:"main_scene", path}. Node paths are relative to the scene root ("." is the root). Values: numbers, strings, [x,y] for vectors, "#ff8800" or [r,g,b,a] for colours, Godot literals like "Vector2(10, 20)", "res://..." to load a resource, {new:"RectangleShape2D", size:[32,32]} to make one.', { ops: { type: 'array', items: { type: 'object' } } }, ['ops']),
  fn('godot_script', 'Writes or replaces a script file (GDScript, or any text file) in the open Godot project; the editor reloads it and shows it. Give attach to put the script on a node.', { path: { ...S, description: 'e.g. res://player.gd' }, code: { ...S, description: 'The whole file' }, attach: { ...S, description: 'Optional node path to attach it to' } }, ['path', 'code']),
  fn('godot_save', 'Saves the scene open in the Godot editor.', { path: { ...S, description: 'Only for a scene never saved: where to save it' } }),
  fn('godot_run', 'Plays the game from the Godot editor (the main scene, or the scene given).', { scene: { ...S, description: 'Optional res:// scene to play instead' } }),
  fn('godot_stop', 'Stops the game playing from the Godot editor.'),
  fn('godot_snapshot', 'A picture of Godot: the whole editor, its 2D or 3D view, or the running game. Use it to judge how something looks; to check what is where or that it works, the text tools are exact and cheaper (godot_inspect, godot_look, godot_game_state, godot_watch).', { what: { type: 'string', enum: ['auto', 'editor', '2d', '3d', 'game'], description: 'auto: the game while it plays, else the editor' } }),
  fn('godot_press', 'Holds an input action in the running game for a moment (e.g. ui_right), to test controls; take a game snapshot after.', { action: S, seconds: { type: 'number' } }, ['action']),
  fn('godot_eval', 'Runs a short GDScript snippet inside the Godot editor for anything the other tools do not do. It is the body of a function: use `root` (the edited scene), `editor` (EditorInterface) and `plugin`; `return` a value to see it. print() output and errors come back in log.', { code: S }, ['code']),
  /* Tiffany's text view of the engine: understand the scene, the running game and the project without a picture */
  fn('godot_inspect', 'The scene open in the editor, fully, as compact text, one line per node: path, type, class_name, the scene it is an instance of, script, groups, saved signal connections (flags, binds, and a warning when the method is missing), every property that differs from Godot\'s defaults (script exports against their declared defaults; Controls as position, size and anchors; angles in degrees; resources made in the scene as {new:"Class",...}), its box in the world and where it lands on the game\'s screen through the scene\'s camera. Use this instead of a snapshot to understand a scene. A big scene is capped (max, default 300 nodes): runs of alike siblings show a few, and "+N more" lines count the rest by type.', { node: { ...S, description: 'Optional node path to start from ("." is the root)' }, all: { type: 'boolean', description: 'true: every stored property, not only changed ones' }, depth: { type: 'number', description: 'Optional: how many levels down (0 is just that node)' }, max: { type: 'number', description: 'Optional: most nodes to list (10 to 3000, default 300)' } }),
  fn('godot_look', 'What the game\'s camera sees, as text, one line per thing drawn, back to front (later lines cover earlier ones): its node path, how it looks (colour, sprite and frame, text, mesh and colour, tiles, tint), its box on screen in pixels as x,y wxh (top-left and size), then z=, layer= (CanvasLayer) when not 0, or dist= (depth from the camera) for 3D, which is drawn before all 2D (among 3D things the nearer surface wins). Then the hidden and off-screen nodes by name. The header gives the screen size, the camera and, for a Camera2D, the part of the 2D world it sees. In the running game it is exact and includes autoloads (as ../Name); in the editor it is worked out from the scene\'s own cameras and canvas layers the way the game starts.', { where: { type: 'string', enum: ['auto', 'editor', 'game'], description: 'auto: the game while it plays, else the editor' } }),
  fn('godot_game_state', 'The running game\'s live state as text. Without get: its node tree (nodes made while it runs included), each node with type, script, changed properties and script variables (non-exported too), live facts (on_floor, velocity, hit; an area\'s or ray\'s touching/hit; a timer\'s time_left; the animation playing, at, length; freeing), world_at or world box, and screen box (left out when it equals world). Nothing is said twice: position is left out when it equals world_at. Past children per node the rest is one {path:"X/…", more, types} line; past depth a node shows children:N; not_shown counts what max cut. Also the autoloads\' variables, and clock (fps, frame, paused, time_scale). get reads only those values, cheaply: "Player:velocity", "Player:position:x", "Player:stats:luck", ":score" (scene root), "Global:coins" (autoload), "Player:is_on_floor" (a method with no arguments is called), "Player" (all its changed values and live facts). A bad path gives {error} saying what is there instead.', { get: { type: 'array', items: S, description: 'Paths to read; the tree is left out unless node or tree:true is given' }, node: { ...S, description: 'Start the tree here (default the scene root)' }, depth: { type: 'number', description: 'Levels below node (0: only node)' }, max: { type: 'number', description: 'Most nodes listed (default 200, up to 1000)' }, children: { type: 'number', description: 'Most children listed per node (default 20)' }, brief: { type: 'boolean', description: 'No properties, only types, places and live facts' }, tree: { type: 'boolean' } }),
  fn('godot_watch', 'Records values in the running game over game time while inputs play, to check behaviour from numbers instead of pictures. E.g. get ["Player:position:y", "Player:is_on_floor"], seconds 1.5, inputs [{action:"jump", at:0.2, hold:0.1}], until "Player:is_on_floor == true". Answer: cols ["t", ...get] and rows [[t, ...values]], one row every `every` seconds; a row equal to the one before is left out (unchanged counts them; the value held), and the last row is always the end. A row at t is the game after t seconds of physics steps. An input at t is first felt by the step starting at t (is_action_pressed and is_action_just_pressed, like a real key), rounded up to a step; events lists each press and release, and inputs still held at the end are released. A value that cannot be read is null, with the reason in errors (e.g. a node freed mid-watch). until stops early once it holds, checked every step after the last input starts. A paused game (or time_scale 0) runs for the watch and is frozen again after; slow motion works but stops at a real-time limit (stopped says so). Up to 30 s and 400 rows (every is raised to fit).', { get: { type: 'array', items: S, description: 'Node:property paths, e.g. "Player:velocity:y" or a no-argument method like "Player:is_on_floor"' }, seconds: { type: 'number', description: 'Game seconds, up to 30 (default 2)' }, every: { type: 'number', description: 'Game seconds between rows (default 0.1; 0 = every physics step)' }, inputs: { type: 'array', items: { type: 'object', properties: { action: S, at: { type: 'number' }, hold: { type: 'number' } } }, description: '[{action, at (s, default 0), hold (s, default 0.1)}]' }, until: { ...S, description: 'Optional: path op value, e.g. "Player:position:y >= 384" (ops == != < <= > >=; value as JSON)' }, unpause: { type: 'boolean', description: 'Default true: run a paused game for the watch, then pause it again' } }, ['get']),
  fn('godot_errors', 'Errors and warnings new since you last asked, from the editor (parse errors in scripts you wrote, imports, your edits) and from this run of the game (runtime errors, push_error, push_warning): each with file, line, function and the calling frames (stack); n is how often it repeated. Says when the debugger is holding the game stopped at an error. prints:true adds the game\'s printed lines (newest 40; how many were dropped is reported).', { since: { type: 'string', enum: ['last', 'all'], description: 'last (default): only new ones; all: every one kept' }, prints: { type: 'boolean' }, clear: { type: 'boolean', description: 'Default true: next call shows only newer ones' }, resume: { type: 'boolean', description: 'Let a game the debugger stopped at an error go on' } }),
  fn('godot_check', 'Checks a GDScript compiles without writing it: every error with line and column, and warnings. Give code (with path too, to check it as that file), or just path for a file already in the project. godot_script runs this check by itself.', { code: S, path: S }),
  fn('godot_project', 'The whole project at a glance as short text, folder by folder: each scene with its root node (type or the scene it instances), script and node count; each script with class_name, extends and length; other files (big folders as counts by extension); addons; input actions with their keys, mouse and joypad buttons; autoloads; main scene, window size and every setting the project changed. Use it first in a project you do not know.', { all: { type: 'boolean', description: 'Also list the built-in ui_* actions the project did not change' } }),
  fn('godot_api', 'The engine\'s own reference for a class, in plain text: what it does, its inheritance chain, then one line per property (name: type = default), method (signature), signal and enum. member gives one member\'s full description and is searched through everything the class inherits (e.g. class CharacterBody2D, member move_and_slide; "Node2D.position" works too). Also takes global functions and constants as the class (lerp, randf_range, move_toward, PI, Key), your scripts\' class_name or a res:// script path, and suggests names when one is unknown.', { class: { ...S, description: 'A class, built-in type (Vector2), global function or constant, script class_name, or res:// script' }, member: { ...S, description: 'One property, method, signal, constant or enum; part of a name lists the members containing it' }, inherited: { type: 'boolean', description: 'Also list what it inherits, as names per ancestor' } }, ['class']),
  fn('godot_time', 'Controls time in the running game for repeatable tests. pause:true stops every node\'s _process and _physics_process (and physics bodies), except nodes set to process mode Always, which the answer lists; pause:false resumes. step:N (up to 600) runs exactly N physics frames of the paused game, then leaves it paused; the answer says how many ran (stepped) and the game time they covered. scale sets the speed (1 normal, 0.25 quarter speed, 0 freezes game time while frames still run; up to 10). get reads values afterwards, like godot_game_state. With nothing given it just reports the state. Every answer says paused, time_scale and seconds (real time since the game started). godot_watch runs the game while it records, then puts the pause back.', { pause: { type: 'boolean' }, step: { type: 'number', description: 'Physics frames to run, 1 to 600' }, scale: { type: 'number', description: 'Speed: 1 normal, 0 to 10' }, get: { type: 'array', items: S, description: 'e.g. ["Player:position", "Player:hits"]' } }),
  /* Workstation Engine only (its built-in link): orientation, the person's hand edits, undo, performance */
  fn('godot_context', 'One look at where things stand in the Godot editor: the project, open and main scenes, the scene\'s root and node count, which view is showing, what the person has selected, whether the game is playing, unsaved work, new undo steps since you last looked, and recent errors. Start here when you come back to a project.'),
  fn('godot_changes', 'What changed in the open scene since you last asked: each undo step with who made it (you or the person), steps undone, what the person has selected now and which view they are in. Use it to follow what the person did by hand, and to know what "this" means.', { since: { type: 'string', enum: ['last', 'all'] } }),
  fn('godot_undo', 'Undoes (or with redo:true, redoes) steps in the open scene, yours or the person\'s; says which.', { steps: { type: 'number', description: 'How many (default 1)' }, redo: { type: 'boolean' } }),
  fn('godot_perf', 'The engine\'s performance numbers: fps, process and physics frame times in ms, draw calls, objects drawn, video and static memory, object and node counts, orphan nodes. In the running game while it plays, else the editor.', { where: { type: 'string', enum: ['auto', 'editor', 'game'] } }),
  fn('godot_batch', 'Runs several godot_* tools in one go, in order, and returns all their answers: e.g. steps [{tool:"godot_edit", args:{ops:[...]}}, {tool:"godot_save"}, {tool:"godot_run"}, {tool:"godot_look", args:{where:"game"}}]. Stops at the first failure unless keep_going is true.', { steps: { type: 'array', items: { type: 'object' } }, keep_going: { type: 'boolean' } }, ['steps']),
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
/* The reverse, for Workstation Engine (its link is built in): takes out only what patchProject put in, and a section it leaves empty */
export const unpatchProject = text => {
  const PLUG = '"res://addons/tiffany_link/plugin.cfg"'
  let t = text.replace(/\r\n/g, '\n')
  t = t.replace(/^(enabled=PackedStringArray\()([^)]*)\)$/m, (m, head, list) => head + list.split(',').map(s => s.trim()).filter(s => s && s !== PLUG).join(', ') + ')')
  t = t.replace(/^TiffanyGame=.*(\n|$)/m, '')
  t = t.replace(/\[editor_plugins\]\n+enabled=PackedStringArray\(\)\n*/, '')
  t = t.replace(/\[autoload\]\n+(?=\[|$)/, '')
  return t.replace(/\n{3,}/g, '\n\n').replace(/\n*$/, '\n')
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

/* godot_inspect as text: one line per node, each fact once. About half the tokens of the JSON for an AI reader, nothing dropped but repeats
   (screen when it equals world, at when it equals position). Values are written the way godot_edit takes them, keys unquoted where they can be */
const lit = v => v == null ? 'null' : Array.isArray(v) ? '[' + v.map(lit).join(',') + ']' : typeof v === 'object' ? '{' + Object.entries(v).sort(([a], [b]) => (b === 'new') - (a === 'new')).map(([k, x]) => (/^[A-Za-z_]\w*$/.test(k) ? k : JSON.stringify(k)) + ':' + lit(x)).join(',') + '}' : typeof v === 'string' ? JSON.stringify(v) : String(v)
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export function inspectText(r) {
  const nodes = Array.isArray(r?.nodes) ? r.nodes : [], s = r?.screen ?? {}, count = n => n + (n === 1 ? ' node' : ' nodes')
  const head = [`Scene ${r?.scene || '(not saved yet)'}${r?.scene && r.scene === r.main ? ' (the main scene)' : ', main scene ' + (r?.main || 'none')}${r?.playing ? ', the game is playing' : ''}. Game screen ${s.w}x${s.h}, camera ${s.camera ?? 'none'}. ${count(r?.total ?? nodes.length)}` + (r?.capped ? `, ${r.shown} shown; "+N more" and "below" count what was left out (inspect that path with node, or pass a bigger max).` : '.'),
    'Line: path Type facts | properties that differ from defaults (angles in degrees). world= global box [x,y,w,h] (3D [x,y,z,w,h,d]); at= global position when not the same as position; screen= / screen_at= game-window pixels when not the same as world / at; facing= forward direction.']
  const lines = nodes.map(x => {
    if (x.more) return `${x.path === '.' ? '' : x.path + '/'}… +${x.more} more (${count(x.nodes)}): ` + Object.entries(x.kinds ?? {}).map(([k, n]) => `${k} x${n}`).join(', ')
    const p = x.props ?? {}, own = p.position ?? (x.world_at?.length === 3 ? [0, 0, 0] : [0, 0]), f = []
    if (x.class) f.push('class=' + x.class)
    if (x.instance) f.push('scene=' + x.instance + (x.inside ? ` (${x.inside} nodes inside)` : ''))
    if (x.script) f.push('script=' + x.script)
    if (x.hidden) f.push('hidden')
    if (x.groups) f.push('groups=' + x.groups.join(','))
    if (x.signals) f.push('signals=[' + x.signals.join('; ') + ']')
    const w = x.world ?? x.world_box
    if (w) f.push('world=' + lit(w))
    if (x.screen !== undefined && !eq(x.screen, w)) f.push('screen=' + lit(x.screen))
    if (x.world_at && !eq(x.world_at, own)) f.push('at=' + lit(x.world_at))
    if (x.screen_at !== undefined && !eq(x.screen_at, x.world_at)) f.push('screen_at=' + lit(x.screen_at))
    if (x.facing) f.push('facing=' + lit(x.facing))
    if (x.below) f.push(`+${count(x.below)} below (depth limit)`)
    if (x.live) f.push('now ' + Object.entries(x.live).map(([k, v]) => k + '=' + lit(v)).join(' '))
    const props = Object.entries(p).map(([k, v]) => k + '=' + lit(v)).join(' ')
    return `${x.path} ${x.type}` + (f.length ? ' ' + f.join(' ') : '') + (props ? ' | ' + props : '')
  })
  return head.concat(lines).join('\n')
}

/* ask(text, onUpdate): Godot's own Tiffany conversation (the dock inside the editor); onUpdate({ text, steps:[{label, state}], done }) streams the answer.
   openChat(): optional, shows that conversation on the desktop when the dock's "Open in the desktop" is pressed (a studio.ai.open event is said either way). */
/* hand(): { on, calm } for Tiffany's hand (off: none is sent; calm, for Less motion: it jumps and the view stays put) */
export function godot({ data, here, say = () => {}, toast = () => {}, env = e => ({ ...process.env, ...e }), exe, native = process.env.WORKSTATION_NATIVE_LINK !== '0', spawn = spawnReal, waitMs = 120e3, ask = null, openChat = null, pollMs = 700, relinkMs = 4e3, hand = () => ({ on: true }) }) {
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
  /* Workstation Engine: no addon in the project and nothing of ours in project.godot (a project Tiffany worked on before gets both back clean) */
  function removeLink(dir) {
    fs.rmSync(path.join(dir, 'addons', 'tiffany_link'), { recursive: true, force: true })
    try { if (fs.readdirSync(path.join(dir, 'addons')).length === 0) fs.rmdirSync(path.join(dir, 'addons')) } catch {}
    const p = path.join(dir, 'project.godot'), was = fs.readFileSync(p, 'utf8'), now = unpatchProject(was)
    if (now !== was.replace(/\r\n/g, '\n')) fs.writeFileSync(p, now)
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
    try { const hi = await send(c, 'hello'); c.version = hi.version; c.pid = hi.pid ?? c.pid; c.invisible = !!hi.invisible } catch (e) { c.s.destroy(); throw e }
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
  /* invisible: true starts the editor cloaked (Workstation Engine only; an editor already on screen stays there); otherwise it is put on screen and docked.
     keep: leave it as it is, hidden or not (reconnecting after the desktop restarted) */
  const reveal = async (c, mode) => { if (c.invisible) { const r = await send(c, 'window', { invisible: false }, 10e3).catch(() => null); c.invisible = !!r?.invisible } if (!c.invisible) say({ t: 'dock.ask', pid: c.pid, mode, name: 'Godot' }) }
  async function opening1(target, { mode = 'side', invisible = false, keep = false } = {}) {
    /* Workstation Engine has Tiffany's link built in (native): the project gets no addon and no changes to project.godot */
    const x0 = godotExe(), builtIn = native && /WorkstationEngine[^\\/]*\.exe$/i.test(x0 ?? '')
    const dir = projectDir(target); if (builtIn) removeLink(dir); else addLink(dir)
    if (cur?.up && path.resolve(cur.dir).toLowerCase() === dir.toLowerCase()) { if (!keep && (!invisible || !cur.invisible)) await reveal(cur, mode); return cur }
    const f = linkOf(dir); fs.mkdirSync(LINKS, { recursive: true })
    let link = readLink(f), c = null
    if (link && alive(link.pid)) c = await connect(dir, link).catch(() => null)
    if (!c) {
      const x = godotExe(); if (!x || !fs.existsSync(x)) throw Error('Godot is not installed (looked in tools\\engine and tools\\godot).')
      fs.rmSync(f, { force: true })
      const p = spawn(x, ['--editor', '--path', dir], { env: env({ TIFFANY_LINK: f, WORKSTATION_INVISIBLE: invisible ? '1' : '0', WORKSTATION_NATIVE_LINK: builtIn ? '1' : '0' }), detached: true, stdio: 'ignore' }); p.on?.('error', e => toast('Godot did not start: ' + e.message)); p.unref?.()
      const until = Date.now() + waitMs
      while (!(link = readLink(f))) { if (Date.now() > until) throw Error('Godot started but its link did not come up.'); if (p.exitCode != null) throw Error('Godot closed while starting.'); await new Promise(r => setTimeout(r, 250)) }
      c = await connect(dir, link)
    }
    const hi = await send(c, 'hello'); c.version = hi.version; c.pid = hi.pid ?? c.pid; c.invisible = !!hi.invisible; cur = c; watch(c)
    if (!keep && (!invisible || !c.invisible)) await reveal(c, mode) /* an engine that cannot hide is docked as before */
    return c
  }
  async function live() {
    if (cur?.up) return cur
    for (const f of fs.existsSync(LINKS) ? fs.readdirSync(LINKS) : []) { const l = readLink(path.join(LINKS, f)); if (l?.project && alive(l.pid)) { try { const c = await open(l.project, { keep: true }); if (!c.invisible) say({ t: 'dock.ask', pid: c.pid, mode: 'side', name: 'Godot' }); return c } catch {} } }
    throw Error('No Godot project is open. Call godot_new or godot_open first.')
  }
  const short = r => { const o = { ...r }; delete o.id; delete o.ok; return JSON.stringify(o) }
  const sceneText = r => !r.nodes ? (r.note ?? 'No scene is open.') : 'Scene ' + (r.scene || '(not saved yet)') + (r.playing ? ' (the game is playing)' : '') + ', main scene ' + (r.main || 'none') + ':\n' + r.nodes.map(x => '  '.repeat(x.depth) + x.path + ' (' + x.type + ')' + (x.script ? ' script ' + x.script : '') + (x.instance ? ' instance of ' + x.instance : '') + (Object.keys(x.props ?? {}).length ? ' ' + JSON.stringify(x.props) : '')).join('\n') + (r.log?.length ? '\nlog:\n' + r.log.join('\n') : '')

  /* what a command carries for Tiffany's hand, unless it is switched off; a plugin from before the hand just ignores it */
  const aim = o => { const h = { on: true, ...(hand() ?? {}) }; return h.on && !cur?.invisible ? { hand: { calm: !!h.calm, ...o } } : {} } /* no hand in an editor nobody can see */
  async function call(name, q = {}) {
    busy(true)
    try {
      if (name === 'godot_batch') {
        const steps = (Array.isArray(q.steps) ? q.steps : []).slice(0, 25), out = []; let image = null, file = null, bad = false
        for (const [k, s] of steps.entries()) {
          const tool = String(s?.tool ?? ''), known = NAMES.has(tool) && tool !== 'godot_batch'
          const r = known ? await call(tool, s.args && typeof s.args === 'object' ? s.args : {}) : { bad: true, text: 'there is no such tool' }
          out.push(`${k + 1}. ${tool || '?'}${r.bad && known ? ' (failed)' : ''}: ${r.text}`); if (r.image) { image = r.image; file = r.file }
          if (r.bad) { bad = true; if (!q.keep_going) { if (k + 1 < steps.length) out.push(`(stopped; ${steps.length - k - 1} step(s) not run)`); break } }
        }
        return { text: out.join('\n'), bad, ...(image ? { image, file } : {}) }
      }
      if (name === 'godot_new') { const dir = make(q.name, q.folder); const c = await open(dir, { invisible: !!q.invisible }); return { text: `Made "${q.name}" in ${dir} and opened it in Godot ${c.version}${c.invisible ? ', invisibly (not on the person\'s screen)' : q.invisible ? ' (this engine cannot hide its window, so it is on screen)' : ''}. It has main.tscn (a Node2D called Main) as the main scene, open in the editor.` } }
      if (name === 'godot_open') { const c = await open(q.path, { invisible: !!q.invisible }); return { text: `Opened ${c.dir} in Godot ${c.version}${c.invisible ? ', invisibly (not on the person\'s screen)' : q.invisible ? ' (this engine cannot hide its window, so it is on screen)' : ''}.` } }
      if (name === 'godot_show') { const c = await live(); const show = q.show !== false; if (show) await reveal(c, 'side'); else { const r = await send(c, 'window', { invisible: true }, 10e3); c.invisible = !!r.invisible } return { text: c.invisible ? 'The editor is invisible; you keep working in it.' : show ? 'The editor is on screen, docked beside the desktop.' : 'This engine cannot hide its window.', bad: !show && !c.invisible } }
      const c = await live()
      if (name === 'godot_scene') { const r = await send(c, 'scene', aim({ say: 'Reading the scene', press: false })); return { text: sceneText(r), bad: !r.ok } }
      if (name === 'godot_edit') { const ops = Array.isArray(q.ops) ? q.ops : [], r = await send(c, 'edit', { ops, ...aim({ steps: ops.map(o => aimOp(o)) }) }); return { text: (r.ok ? 'Done. ' : 'Stopped at a problem. ') + short(r), bad: !r.ok } }
      if (name === 'godot_script') { const r = await send(c, 'script', { path: q.path, code: q.code, ...(q.attach ? { attach: q.attach } : {}), ...aim({ node: q.attach ? String(q.attach) : null, say: ('Writing ' + String(q.path ?? 'a script').replace(/^res:\/\//, '').split('/').pop()).slice(0, 64), press: !!q.attach }) }); if (r.errors && Array.isArray(r.log)) { r.log = r.log.filter(l => !/^(PARSE ERROR|COMPILE ERROR|ERROR: Failed to load script)/.test(l)); if (!r.log.length) delete r.log } /* the check's errors already say it */ return { text: (r.ok ? 'Written and reloaded. ' : '') + short(r), bad: !r.ok } }
      if (name === 'godot_save') { const r = await send(c, 'save', { ...(q.path ? { path: q.path } : {}), ...aim({ say: 'Saving the scene', press: false }) }); return { text: (r.ok ? 'Saved. ' : '') + short(r), bad: !r.ok } }
      if (name === 'godot_run') { const r = await send(c, 'run', { ...(q.scene ? { scene: q.scene } : {}), ...aim({ say: 'Playing the game', press: false }) }, 20e3); return { text: r.ok ? 'The game is playing.' + (r.log?.length ? ' log: ' + r.log.join(' | ') : '') : 'The game did not start. ' + short(r), bad: !r.ok } }
      if (name === 'godot_stop') { await send(c, 'stop'); return { text: 'Stopped the game.' } }
      if (name === 'godot_press') { const r = await send(c, 'press', { action: q.action, seconds: +q.seconds || 0.5 }, 20e3); return { text: r.ok ? `Held ${q.action}.` : short(r), bad: !r.ok } }
      if (name === 'godot_inspect') { const num = k => q[k] !== null && q[k] !== '' && Number.isFinite(+q[k]) ? { [k]: +q[k] } : {}; const r = await send(c, 'inspect', { ...(q.node ? { node: String(q.node) } : {}), ...(q.all ? { all: true } : {}), ...num('depth'), ...num('max') }, 30e3); return { text: r.ok ? inspectText(r) : short(r), bad: !r.ok } } /* depth 0 is a real ask: just that node */
      if (name === 'godot_look') { const r = await send(c, 'look', { where: q.where || 'auto' }, 30e3); if (!r.ok) return { text: short(r), bad: true }; const v = r.view ?? {}, box = b => b[0] + ',' + b[1] + ' ' + b[2] + 'x' + b[3], all = r.back_to_front ?? []; /* plain lines, not JSON: far fewer tokens for the same facts */ return { text: (r.where === 'game' ? 'Game' : 'Editor (worked out)') + ' view ' + v.w + 'x' + v.h + (v.camera ? ', camera ' + v.camera : ', no camera') + (v.sees ? ', sees world ' + box(v.sees) : '') + (v.window ? ' (stretched to a ' + v.window.join('x') + ' window)' : '') + (all.length ? '. Back to front:\n' + all.map(i => i.path + ': ' + i.what + ' ' + box(i.box) + (i.z ? ' z=' + i.z : '') + (i.layer ? ' layer=' + i.layer : '') + (i.dist != null ? ' dist=' + Math.round(i.dist * 10) / 10 : '')).join('\n') : '. Nothing is drawn on screen.') + (r.more_behind ? '\n(' + r.more_behind + ' more behind these, not listed)' : '') + (r.hidden ? '\nHidden: ' + r.hidden.join(', ') : '') + (r.off_screen ? '\nOff screen: ' + r.off_screen.join(', ') : ''), data: r } }
      if (name === 'godot_game_state') { const num = k => Number.isFinite(+q[k]) && q[k] !== null && q[k] !== '' ? { [k]: +q[k] } : {}, get = Array.isArray(q.get) ? q.get : typeof q.get === 'string' && q.get ? [q.get] : null; const args = { ...(q.node ? { node: String(q.node) } : {}), ...(get ? { get: get.map(String) } : {}), ...num('depth'), ...num('max'), ...num('children'), ...(q.brief ? { brief: true } : {}), ...(q.tree !== undefined ? { tree: !!q.tree } : {}) }; const r = await send(c, 'game_state', { args }, 30e3); return { text: short(r), bad: !r.ok || !!r.error } } /* short: no id or ok, every character counts */
      if (name === 'godot_watch') { const secs = Math.min(30, Math.max(0.05, +q.seconds || 2)), args = { get: (Array.isArray(q.get) ? q.get : q.get != null ? [q.get] : []).map(String), seconds: +q.seconds || 2, ...(q.every != null && isFinite(+q.every) ? { every: +q.every } : {}), ...(Array.isArray(q.inputs) ? { inputs: q.inputs } : q.inputs && typeof q.inputs === 'object' ? { inputs: [q.inputs] } : {}), ...(q.until ? { until: String(q.until) } : {}), ...(q.unpause === false ? { unpause: false } : {}) }; const r = await send(c, 'watch', { args }, (Math.min(secs * 20 + 5, 120) + 30) * 1e3); return { text: short(r), bad: !r.ok } } /* the game stops itself after min(secs*20+5, 120) real seconds; plugin.gd waits 10 s more, this 30 s more */
      if (name === 'godot_errors') { const r = await send(c, 'errors', { since: q.since === 'all' ? 'all' : 'last', ...(q.prints ? { prints: true } : {}), ...(q.clear === false ? { clear: false } : {}), ...(q.resume ? { resume: true } : {}) }, 15e3); const { id, ok, playing, ...rest } = r; return { text: (Object.keys(rest).length ? '' : 'No new errors or warnings. ') + (!playing ? 'The game is not running.' : rest.stopped ? 'The game is stopped.' : 'The game is running.') + (Object.keys(rest).length ? ' ' + JSON.stringify(rest) : ''), bad: !ok } }
      if (name === 'godot_check') { const r = await send(c, 'check', { ...(q.code ? { code: String(q.code) } : {}), ...(q.path ? { path: String(q.path) } : {}) }, 20e3); const t = short(r); return { text: r.error ? r.error : (r.ok ? 'It compiles.' : 'It does not compile.') + (t === '{}' ? '' : ' ' + t), bad: !!r.error } } /* a script with mistakes is a good answer, not a failed call */
      if (name === 'godot_project') { const r = await send(c, 'project', { ...(q.all ? { all: true } : {}) }, 30e3); return { text: r.ok ? String(r.text ?? JSON.stringify(r)) : short(r), bad: !r.ok } } /* plain text: a tree reads in far fewer tokens than JSON */
      if (name === 'godot_api') { const r = await send(c, 'api', { class: String(q.class ?? ''), ...(q.member ? { member: String(q.member) } : {}), ...(q.inherited ? { inherited: true } : {}) }, 30e3); const { id, ok, ...o } = r; return { text: JSON.stringify(o), bad: !ok } } /* the class reference can take a few seconds to load after the editor starts */
      if (name === 'godot_time') {
        /* a model may send "false" or "3" as strings; a bad value is refused rather than guessed */
        const pause = q.pause === undefined || q.pause === null ? undefined : q.pause === true || q.pause === 'true' ? true : q.pause === false || q.pause === 'false' ? false : null
        const step = q.step === undefined || q.step === null || q.step === 0 ? 0 : Math.round(+q.step), scale = q.scale === undefined || q.scale === null ? undefined : +q.scale
        if (pause === null) return { bad: true, text: 'pause must be true or false.' }
        if (!Number.isFinite(step) || step < 0) return { bad: true, text: 'step must be a whole number of physics frames, 1 to 600.' }
        if (scale !== undefined && !(Number.isFinite(scale) && scale >= 0)) return { bad: true, text: 'scale must be a number from 0 to 10 (1 is normal speed).' }
        const get = Array.isArray(q.get) ? q.get.map(String) : typeof q.get === 'string' && q.get ? [q.get] : null
        const args = { ...(pause !== undefined ? { pause } : {}), ...(step ? { step } : {}), ...(scale !== undefined ? { scale } : {}), ...(get ? { get } : {}) }
        /* the editor gives up first (32 s for a step, 8 s otherwise), with a clearer message than this timeout */
        const r = await send(c, 'time', { args }, step ? 45e3 : 20e3); return { text: short(r), bad: !r.ok }
      }
      if (/^godot_(context|changes|undo|perf)$/.test(name)) {
        const cmd = name.slice(6), args = name === 'godot_changes' ? { since: q.since || 'last' } : name === 'godot_undo' ? { steps: +q.steps || 1, ...(q.redo ? { redo: true } : {}) } : name === 'godot_perf' ? { where: q.where || 'auto' } : {}
        const r = await send(c, cmd, args, 15e3)
        if (/^Unknown command/.test(String(r.error ?? ''))) return { bad: true, text: name + ' needs Workstation Engine with its built-in link.' }
        const o = { ...r }; delete o.id; return { text: JSON.stringify(o), bad: r.ok === false }
      }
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
    'godot.open': async ({ path: p }) => { try { const to = p || cur?.dir || recent() || make('My Game'); const c = await open(to, { invisible: false }); toast('Workstation Engine is open: ' + path.basename(c.dir) + '. Ask Tiffany to build something in it.') } catch (e) { toast(String(e.message)) } },
  }
  return { tools: TOOLS, has: n => NAMES.has(n), call, act, open, make, quit: async () => { const c = cur; if (c?.up) await send(c, 'quit', {}, 5e3).catch(() => {}) }, state: () => cur && { dir: cur.dir, pid: cur.pid, up: cur.up, version: cur.version, invisible: !!cur.invisible } }
}
