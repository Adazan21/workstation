// godot_errors and godot_check against the real Workstation Engine: opens a project invisibly (nothing on the person's screen),
// writes broken scripts (the editor's parse errors must come back with file and line, also inside godot_script's own answer),
// checks code with and without a path and with class_name, then plays a game that calls push_error and push_warning, floods
// 1000 prints a frame and hits a null access (file, line, function and stack; the debugger stops the game and resume lets it
// go on). since:last, since:all and clear are checked along the way. FALLBACK=1 also runs the official Godot (kept off screen;
// it cannot hide), whose checker compiles a copy instead. node tests/godot-ai-errors-test.mjs [data folder]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn as spawnReal } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { godot } from '../app/studio/godot.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ENGINE = path.join(ROOT, 'tools', 'engine', 'WorkstationEngine.exe'), OFFICIAL = path.join(ROOT, 'tools', 'godot', 'Godot_v4.8-stable_win64.exe')
if (!fs.existsSync(ENGINE)) { console.log('skip: tools/engine/WorkstationEngine.exe is not built'); process.exit(0) }

const temp = !process.argv[2], data = process.argv[2] ? path.resolve(process.argv[2]) : fs.mkdtempSync(path.join(os.tmpdir(), 'godot-ai-errors-'))
let passed = 0, failed = 0
const check = (name, cond, info) => { if (cond) { passed++; console.log('pass', name) } else { failed++; console.log('FAIL', name, info === undefined ? '' : '\n   ' + String(info).slice(0, 900)) } }
const gone = async pid => { for (let i = 0; i < 100; i++) { try { process.kill(pid, 0) } catch { return } await new Promise(r => setTimeout(r, 200)) } }
const wait = ms => new Promise(r => setTimeout(r, ms))
/* the JSON part of a tool's text (after its plain-English opening) */
const json = t => { const i = t.indexOf('{'); try { return i < 0 ? {} : JSON.parse(t.slice(i)) } catch { return {} } }
/* nothing empty or repeated for nothing: no [], {}, "" or null values */
const lean = t => !/(:\[\]|:\{\}|:""|:null)/.test(t)

const BROKEN = 'extends Node\nfunc _ready():\n\tvar x = \n\tprint(1)\n'
const BROKEN2 = 'extends Node\nfunc _ready():\n\tprint(\n'
const FOO = 'class_name Foo\nextends Node\nfunc f():\n\treturn 1\n'
/* the game: errors and prints at known lines and frames; the flood's cost is measured and reported as a warning */
const GAME = `extends Node2D
var n = 0
var t0 = 0
func _ready():
	push_error("boom err")
	push_warning("careful warn")
	print("hello print")
func _process(_d):
	n += 1
	if n == 19:
		t0 = Time.get_ticks_msec()
	if n >= 20 and n < 23:
		for i in 1000: print("flood ", n, " ", i)
	if n == 23:
		push_warning("flood took %d ms" % (Time.get_ticks_msec() - t0))
	if n >= 30 and n < 40:
		push_error("again")
	if n == 60:
		deep()
	if n == 90:
		push_warning("after resume")
func deep():
	var o = null
	o.call_me()
`

/* one engine: open, run the checks, quit and wait for it to be gone */
async function session(name, opts, body) {
  const g = godot({ data: path.join(data, name), say: () => {}, toast: () => {}, hand: () => ({ on: false }), ...opts })
  let pid = null
  try {
    const o = await g.call('godot_new', { name: 'Errors ' + name, invisible: true }); check(name + ': the project opens', !o.bad, o.text); pid = g.state()?.pid
    if (o.bad) return
    /* the addon's own scripts compile (Workstation Engine with its built-in link puts no addon in the project) */
    if (fs.existsSync(path.join(g.state()?.dir ?? '', 'addons', 'tiffany_link'))) for (const f of ['plugin', 'logger', 'game_logger', 'debugger', 'game']) { const r = await g.call('godot_check', { path: `res://addons/tiffany_link/${f}.gd` }); check(`${name}: ${f}.gd compiles`, /^It compiles/.test(r.text), r.text) }
    const errs = async (q = {}) => { const r = await g.call('godot_errors', q); if (process.env.DUMP) console.log('  errors', JSON.stringify(q), r.text.slice(0, 1500)); return { ...r, j: json(r.text) } }
    await body(g, errs, (n, c, i) => check(name + ': ' + n, c, i))
  } finally {
    await g.quit(); if (pid) await gone(pid)
  }
}

/* what both engines must do in the editor: parse errors reach godot_errors, the check works and stays out of godot_errors */
async function editorChecks(g, errs, ok) {
  const live = await g.call('godot_eval', { code: 'return plugin._log != null' })
  ok('the editor logger is installed', /true/.test(live.text), live.text)
  await errs({ since: 'all' })
  let r = await errs()
  ok('since:last right after reading: nothing new', !r.bad && /^No new errors/.test(r.text), r.text)

  const s = await g.call('godot_script', { path: 'res://broken.gd', code: BROKEN })
  ok('godot_script reports the parse error with line and column', s.bad && json(s.text).errors?.[0]?.line === 3 && /Expected expression/.test(s.text), s.text)
  ok('godot_script does not repeat it in its log', !/PARSE ERROR/.test(s.text), s.text)
  r = await errs()
  const pe = r.j.editor?.find(e => e.type === 'parse error')
  ok('godot_errors has the editor parse error with file and line', pe?.file === 'res://broken.gd' && pe?.line === 3 && /Expected expression/.test(pe?.message), r.text)
  ok('the link\'s own frames are left out', !/tiffany_link/.test(r.text), r.text)
  ok('only the parse error, not its "Failed to load" echo', !/Failed to load script/.test(r.text), r.text)
  ok('no empty fields', lean(r.text), r.text)
  r = await errs()
  ok('since:last shows it once', /^No new errors/.test(r.text), r.text)
  r = await errs({ since: 'all' })
  ok('since:all shows it again', r.j.editor?.some(e => e.file === 'res://broken.gd'), r.text)

  await g.call('godot_script', { path: 'res://broken2.gd', code: BROKEN2 })
  r = await errs({ clear: false })
  ok('clear:false shows the new one', r.j.editor?.some(e => e.file === 'res://broken2.gd') && !r.j.editor?.some(e => e.file === 'res://broken.gd'), r.text)
  r = await errs()
  ok('and leaves it to show again', r.j.editor?.some(e => e.file === 'res://broken2.gd'), r.text)
  r = await errs()
  ok('until a call clears it', /^No new errors/.test(r.text), r.text)

  await g.call('godot_script', { path: 'res://broken.gd', code: BROKEN })
  await g.call('godot_script', { path: 'res://broken.gd', code: BROKEN })
  r = await errs()
  const rep = (r.j.editor ?? []).filter(e => e.type === 'parse error' && e.file === 'res://broken.gd')
  ok('a repeated error is listed once and counted', rep.length === 1 && rep[0].n >= 2, r.text)

  await g.call('godot_eval', { code: 'push_error("from a snippet")' })
  r = await errs()
  ok('an error from a godot_eval snippet says snippet', r.j.editor?.some(e => e.message === 'from a snippet' && e.file === 'snippet'), r.text)

  r = await g.call('godot_check', { path: 'res://broken.gd' })
  ok('check by path finds the error with line and column', !r.bad && /^It does not compile/.test(r.text) && json(r.text).errors?.[0]?.line === 3, r.text)
  r = await g.call('godot_check', { code: 'extends Node\nfunc f():\n\treturn 1\n' })
  ok('good code compiles, with nothing else said', !r.bad && /^It compiles\.( \{"checker":"[^"]+"\})?$/.test(r.text), r.text)
  r = await g.call('godot_check', { code: 'extends Node\nfunc f():\n\treturn nope\n' })
  ok('code with an unknown name does not compile', !r.bad && json(r.text).errors?.some(e => e.line === 3 && /nope/.test(e.message)), r.text)
  const w = await g.call('godot_script', { path: 'res://foo.gd', code: FOO })
  ok('a good script is written', !w.bad, w.text)
  r = await g.call('godot_check', { code: FOO.replace('return 1', 'return 2') })
  ok('code with an existing class_name does not clash with its own file', !r.bad && /^It compiles/.test(r.text), r.text)
  r = await g.call('godot_check', { code: 'class_name Foo extends Node\nfunc f():\n\treturn nope\n' })
  ok('class_name on the extends line: errors keep their line', json(r.text).errors?.some(e => e.line === 3), r.text)
  r = await g.call('godot_check', { path: 'res://nothing.gd' })
  ok('a missing file is a clear error', r.bad && /No file/.test(r.text), r.text)
  r = await g.call('godot_check', { path: 'res://main.tscn' })
  ok('a scene is not checked as a script', r.bad && /Only GDScript/.test(r.text), r.text)
  r = await errs()
  ok('checking adds nothing to godot_errors', /^No new errors/.test(r.text), r.text)
}

try {
  await session('engine', {}, async (g, errs, ok) => {
    await editorChecks(g, errs, ok)
    let r = await g.call('godot_check', { code: 'extends Node\nfunc f():\n\tvar unused = 2\n' })
    ok('check gives warnings', /^It compiles/.test(r.text) && json(r.text).warnings?.[0]?.code === 'UNUSED_VARIABLE', r.text)
    ok('and no function list or empty fields', !/functions/.test(r.text) && lean(r.text), r.text)

    /* the game */
    const s = await g.call('godot_script', { path: 'res://game.gd', code: GAME, attach: '.' })
    ok('the game script is written and attached, no warnings', !s.bad && !/warnings/.test(s.text), s.text)
    await g.call('godot_save')
    const run = await g.call('godot_run'); ok('the game plays', !run.bad, run.text)
    await errs()
    let j = {}
    /* an invisible editor's game is not held at a script error (Workstation Engine: nobody could see it stopped); on screen the debugger holds it */
    const held = !g.state()?.invisible
    for (let i = 0; i < 40 && !(held ? j.stopped : (j.game ?? []).some(e => e.type === 'script error')); i++) { await wait(250); j = (await errs({ prints: true, clear: false })).j }
    r = await errs({ prints: true })
    j = r.j
    const game = j.game ?? []
    const at = m => game.find(e => e.message === m)
    ok('push_error: file, line and function', at('boom err')?.type === 'error' && at('boom err')?.file === 'res://game.gd' && at('boom err')?.line === 5 && at('boom err')?.function === '_ready', r.text)
    ok('push_warning is a warning at its line', at('careful warn')?.type === 'warning' && at('careful warn')?.line === 6, r.text)
    const nul = game.find(e => e.type === 'script error')
    ok('the null access: file, line, function and stack', nul?.file === 'res://game.gd' && nul?.line === 24 && nul?.function === 'deep' && nul?.stack?.[0] === 'res://game.gd:19 _process()' && /Nil/.test(nul?.message), r.text)
    ok('an error repeated every frame is listed once, counted', game.filter(e => e.message === 'again').length === 1 && at('again')?.n === 10, r.text)
    const took = game.find(e => /^flood took/.test(e.message ?? ''))
    ok('3000 prints in three frames do not freeze the game', took && +took.message.match(/\d+/)[0] < 1500, took?.message)
    ok('prints come batched and capped, the drop reported', game.filter(e => e.print).length <= 40 && j.prints_dropped > 2000, JSON.stringify({ prints: game.filter(e => e.print).length, dropped: j.prints_dropped }))
    if (held) ok('the debugger stopping the game is said', /^The game is stopped/.test(r.text) && /debugger is holding the game stopped/.test(j.stopped ?? ''), r.text)
    else ok('an invisible game is not held at the script error', !j.stopped && !/^The game is stopped/.test(r.text), r.text)
    ok('the game answer stays small and lean', r.text.length < 6000 && lean(r.text), r.text.length)
    r = await errs()
    ok('after reading, nothing repeats', !r.j.game, r.text)
    if (held) { r = await errs({ resume: true }); ok('resume lets it go on', r.j.resumed === true, r.text) }
    j = {}
    /* held: new entries come only after resume. Not held: the game went straight on, so its later warning may already have been read above: look at the whole run */
    if (held) for (let i = 0; i < 40 && !j.game; i++) { await wait(250); j = (await errs()).j }
    else for (let i = 0; i < 40 && !j.game?.some(e => e.message === 'after resume'); i++) { await wait(250); j = (await errs({ since: 'all', clear: false })).j }
    ok(held ? 'it runs on after resume' : 'it runs on by itself after the error', j.game?.some(e => e.message === 'after resume') && !j.stopped, JSON.stringify(j))
    r = await errs()
    ok('the prints are counted, not listed, without prints:true', !r.j.game || r.j.game.every(e => !e.print), r.text)
    r = await errs({ since: 'all' })
    ok('since:all has the whole run again', r.j.game?.some(e => e.message === 'boom err') && r.j.game?.some(e => e.type === 'script error') && r.j.editor?.length > 0, r.text)
    await g.call('godot_stop')

    /* a new run starts clean */
    await g.call('godot_script', { path: 'res://game.gd', code: 'extends Node2D\nfunc _ready():\n\tprint("clean")\n' })
    await g.call('godot_save'); await g.call('godot_run')
    for (let i = 0; i < 20; i++) { await wait(250); j = (await errs({ since: 'all', clear: false })).j; if (j.prints) break }
    ok('a new run forgets the last run\'s errors', !j.game && j.prints >= 1, JSON.stringify(j))
    await g.call('godot_stop')
  })

  /* the official Godot cannot hide its window, so it is started far off screen instead */
  if (process.env.FALLBACK === '1' && fs.existsSync(OFFICIAL)) {
    await session('official', { exe: OFFICIAL, spawn: (e, a, o) => spawnReal(e, [...a, '--position', '-4000,-4000'], o) }, async (g, errs, ok) => {
      await editorChecks(g, errs, ok)
      const r = await g.call('godot_check', { code: BROKEN })
      ok('the fallback checker says what it is', /plain Godot/.test(r.text), r.text)
    })
  } else console.log('note: FALLBACK=1 also checks the official Godot (it shows a window off screen)')
} finally {
  if (temp) try { fs.rmSync(data, { recursive: true, force: true }) } catch {}
}
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
