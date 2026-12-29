// Workstation Engine's native-only tools, on the real engine (tools\engine\WorkstationEngine.exe, or WORKSTATION_GODOT; skipped if it
// is not built), its built-in link, invisibly: godot_changes tells Tiffany's steps from the person's and follows the person's
// selection; godot_undo steps back and forward and says whose step it was; godot_context gives her bearings; godot_perf answers in the
// editor and in the game; godot_batch runs steps in order, stops at a failure unless asked to keep going, and returns the last picture.
//   node tests/godot-native-extras-test.mjs        (temp folders only)
import { godot } from '../app/studio/godot.mjs'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const exe = process.env.WORKSTATION_GODOT || path.join(HERE, '..', 'tools', 'engine', 'WorkstationEngine.exe')
if (!fs.existsSync(exe)) { console.log('skipped: Workstation Engine is not built (engine\\build-engine.cmd)'); process.exit(0) }
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'godot-extras-'))
const g = godot({ data, exe, native: true, say: () => {}, toast: () => {}, hand: () => ({ on: false }) })
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
const J = r => { try { return JSON.parse(r.text) } catch { return {} } }
const nap = ms => new Promise(r => setTimeout(r, ms))
try {
  const made = await g.call('godot_new', { name: 'Extras', invisible: true })
  check('the project opens natively and invisibly', !made.bad && g.state()?.invisible === true, made.text)
  await g.call('godot_changes', { since: 'all' }) /* start from here */
  await g.call('godot_edit', { ops: [{ op: 'add', parent: '.', type: 'ColorRect', name: 'Box', props: { size: [40, 40] } }, { op: 'set', node: 'Box', props: { position: [100, 50] } }] })
  /* the person's own step: an undo action not named by Tiffany, as the editor makes when they drag something */
  await g.call('godot_eval', { code: 'var ur = plugin.get_undo_redo()\nvar b = root.get_node("Box")\nur.create_action("Move Box")\nur.add_do_property(b, "position", Vector2(300, 200))\nur.add_undo_property(b, "position", b.position)\nur.commit_action()\nEditorInterface.get_selection().clear()\nEditorInterface.get_selection().add_node(b)' })
  let c = J(await g.call('godot_changes'))
  const steps = c.steps ?? []
  check('godot_changes lists the new steps in order with who made them', steps.length === 3 && steps[0].by === 'tiffany' && steps[1].by === 'tiffany' && steps[2].by === 'person' && steps[2].step === 'Move Box', JSON.stringify(c))
  check('godot_changes says what the person selected and that work is unsaved', JSON.stringify(c.selected) === '["Box"]' && c.unsaved === true, JSON.stringify(c))
  c = J(await g.call('godot_changes'))
  check('asked again, only newer steps (none)', Array.isArray(c.steps) && c.steps.length === 0, JSON.stringify(c))

  let u = await g.call('godot_undo')
  check('godot_undo takes back the person\'s move and says it was theirs', !u.bad && /Move Box \(the person's\)/.test(u.text), u.text)
  const pos = J(await g.call('godot_eval', { code: 'return root.get_node("Box").position' }))
  check('the box is back where Tiffany put it', /100, 50/.test(String(pos.result)), JSON.stringify(pos))
  c = J(await g.call('godot_changes'))
  check('godot_changes reports the step undone since she looked', c.undone === 1 && c.can_redo === true, JSON.stringify(c))
  u = await g.call('godot_undo', { redo: true })
  check('redo brings it back', !u.bad && /Move Box/.test(u.text), u.text)
  u = await g.call('godot_undo', { steps: 10 })
  check('undo many stops when there is nothing left and lists each step', !u.bad && (J(u).undone ?? []).length === 3, u.text)
  u = await g.call('godot_undo')
  check('nothing left to undo says so', u.bad && /Nothing to undo/.test(u.text), u.text)
  await g.call('godot_undo', { redo: true, steps: 3 })

  const ctx = J(await g.call('godot_context'))
  check('godot_context: project, scene, root, node count, view, selection, invisible, not playing', ctx.project === 'Extras' && /main\.tscn$/.test(ctx.scene ?? '') && ctx.nodes === 2 && /Main/.test(ctx.root ?? '') && typeof ctx.view === 'string' && ctx.invisible === true && ctx.playing === false, JSON.stringify(ctx))
  const pe = J(await g.call('godot_perf'))
  check('godot_perf in the editor gives the monitors', pe.where === 'editor' && typeof pe.fps === 'number' && pe.nodes > 0 && typeof pe.memory_mb === 'number', JSON.stringify(pe))

  await g.call('godot_save')
  const b1 = await g.call('godot_batch', { steps: [{ tool: 'godot_run' }, { tool: 'godot_perf', args: { where: 'game' } }, { tool: 'godot_snapshot', args: { what: 'game' } }, { tool: 'godot_stop' }] })
  check('godot_batch runs each step in order and numbers them', /^1\. godot_run/m.test(b1.text) && /^2\. godot_perf/m.test(b1.text) && /^4\. godot_stop/m.test(b1.text), b1.text)
  check('godot_perf answers from the running game inside the batch', /"where":"game"/.test(b1.text) && /"fps"/.test(b1.text), b1.text)
  check('the batch returns the picture it took', !!b1.image && b1.image.length > 3000, b1.text)
  const b2 = await g.call('godot_batch', { steps: [{ tool: 'godot_context' }, { tool: 'godot_nope' }, { tool: 'godot_perf' }] })
  check('a bad step stops the batch and says how many were not run', b2.bad && /no such tool/.test(b2.text) && /1 step\(s\) not run/.test(b2.text) && !/^3\./m.test(b2.text), b2.text)
  const b3 = await g.call('godot_batch', { steps: [{ tool: 'godot_context' }, { tool: 'godot_nope' }, { tool: 'godot_perf' }], keep_going: true })
  check('keep_going runs past it', b3.bad && /^3\. godot_perf/m.test(b3.text), b3.text)
} catch (e) { check('no exception', false, e.stack) }
await g.quit(); await nap(1500)
try { fs.rmSync(data, { recursive: true, force: true }) } catch {}
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
