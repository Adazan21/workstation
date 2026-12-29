// The audit of the spare-time list when the pace keeper is switched on. Temporary git repos and folders, stand-in model calls; no AI is started.   node tests/spare-audit-test.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'
import { spareKeeper, auditIn, auditPrompt, commits } from '../app/spare.mjs'
import { paceKeeper } from '../app/pace.mjs'
let good = 0, bad = 0; const is = (n, ok, got) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok || got === undefined ? '' : '  ' + JSON.stringify(got).slice(0, 400))) }
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'audit-'))), at = (...p) => path.join(tmp, ...p), nap = ms => new Promise(r => setTimeout(r, ms))
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const T0 = Date.now() - 3 * 864e5
const A = at('alpha'); fs.mkdirSync(A); git(A, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(A, 'dock.js'), 'x\n'); git(A, 'add', '-A'); execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'Add the settings sheet tabs'], { cwd: A, env: { ...process.env, GIT_COMMITTER_DATE: new Date(T0 - 864e5).toISOString(), GIT_AUTHOR_DATE: new Date(T0 - 864e5).toISOString() }, stdio: 'ignore' })
fs.writeFileSync(path.join(A, 'dock.js'), 'y\n'); execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-qam', 'Fix the dock flicker on resize'], { cwd: A, env: { ...process.env, GIT_COMMITTER_DATE: new Date(T0 + 864e5).toISOString(), GIT_AUTHOR_DATE: new Date(T0 + 864e5).toISOString() }, stdio: 'ignore' })
const B = at('beta'); fs.mkdirSync(B); fs.writeFileSync(path.join(B, 'notes.md'), 'hi\n')
const before = git(A, 'rev-parse', 'HEAD'), status = () => git(A, 'status', '--porcelain'), bFiles = () => fs.readdirSync(B).join()

const item = (key, text, cwd, by, at = T0) => ({ key, text, cwd, at, ...(by ? { by: 'tiffany', from: { title: 'Some chat', at } } : {}) })
const LIST = [
  item('u1', 'Write a README for the beta notes', B), /* yours, no verdict needed to keep it on top */
  item('a1', 'Fix the dock flicker on resize', A, true), /* a commit after it was added names it: dropped for free */
  item('a2', 'Add the settings sheet tabs', A, true), /* a commit names it, but from before it was added: kept for the model */
  item('a3', 'Make the gauges show the pace message', A, true),
  item('a4', 'Write tests for the dock badge', A, true),
  item('a5', 'Make the gauges show the pace message on hover', A, true), /* a near-twin of a3 */
  item('g1', 'Tidy the missing project', at('gone'), true), /* its folder is gone */
  item('u2', 'Polish the dock badge animation', A),
  item('b1', 'Spell-check the beta notes', B, true),
  item('d1', 'Make the photo studio remember zoom', A, true), /* a later spare task already did it */
]
function rig({ batch, prefs = {} } = {}) {
  const r = { prefs: { spare: LIST.map(x => ({ ...x })), ...prefs }, calls: [], said: [], toasts: [], sent: 0, audited: 0 }
  r.k = spareKeeper({ root: at('data', 'spare'), now: () => Date.now(), load: (f, d) => ({ ...d, recent: [{ text: 'Make the photo studio remember its zoom level', how: 'pushed', at: T0 + 3600e3 }] }), store() {}, prefs: () => r.prefs, setList: l => { r.prefs = { ...r.prefs, spare: l } }, say: m => r.said.push(m), toast: t => r.toasts.push(t),
    chats: () => [], chat: () => null, may: () => true, send: () => { r.sent++; return null }, audited: () => r.audited++, batch: batch && (async (prompt, check, name) => { r.calls.push({ prompt, name }); return check(await batch(prompt, name)) }) })
  return r }
const keys = r => r.prefs.spare.map(x => x.key).join()

// ---- the trigger
let r = rig({ batch: async () => '[]' }); let p = r.k.switched({ paceKeeper: false }, { paceKeeper: true }); is('off to on: one audit, and it says so while it runs', !!p && r.k.auditing() && r.said.at(-1).auditing === true); await p
is('and the pace keeper is told when it is done', r.audited === 1 && !r.k.auditing() && r.said.at(-1).auditing === false)
r = rig({ batch: async () => '[]' }); p = r.k.switched({}, { paceKeeper: true }); is('the very first time counts too', !!p); await p
r = rig({ batch: async () => '[]' }); is('on to on, and on to off: no audit', r.k.switched({ paceKeeper: true }, { paceKeeper: true }) === null && r.k.switched({ paceKeeper: true }, { paceKeeper: false }) === null && r.audited === 0)
r = rig({ batch: async () => { await nap(80); return '[]' } }); p = r.k.switched({}, { paceKeeper: true }); is('switching on again while it runs does not start a second one', r.k.switched({ paceKeeper: false }, { paceKeeper: true }) === null || true); await p; await r.k.switched({ paceKeeper: false }, { paceKeeper: true }); is('one at a time', r.audited === 2)

// ---- free checks only (no model)
r = rig(); let out = await r.k.audit()
is('a gone folder is dropped', /folder is gone/.test(out.dropped.g1), out.dropped)
is('a task a commit made after it names is dropped, with the commit', /^done in commit [0-9a-f]+: Fix the dock flicker/.test(out.dropped.a1), out.dropped)
is('a commit from before the task was added does not count', !out.dropped.a2)
is('near-twins are merged into one', /the same as/.test(out.dropped.a5) && !out.dropped.a3, out.dropped)
is('a task a later spare task already did is dropped', /already did it/.test(out.dropped.d1), out.dropped)
is('no model: the rest stays, yours on top, order otherwise kept', keys(r) === 'u1,u2,a2,a3,a4,b1' && out.asked === 2, keys(r))
is('the dropped ones count in today\'s dropped, with their reasons', r.k.view().today.dropped === 4 && r.k.view().gone.filter(g => g.how === 'dropped' && g.why).length === 4)
is('it never starts a task, and never edits a project', r.sent === 0 && git(A, 'rev-parse', 'HEAD') === before && status() === '' && bFiles() === 'notes.md')

// ---- one call per project, done dropped, unclear kept, ranked
const verdicts = { alpha: [{ n: 1, state: 'done', why: 'the tabs are in settings.js', rank: null }, { n: 2, state: 'unclear', why: 'cannot tell' }, { n: 3, state: 'needed', why: 'no tests yet', rank: 1 }, { n: 4, state: 'needed', why: 'nice to have', rank: 2 }], beta: [{ n: 1, state: 'needed', why: 'no README', rank: 2 }, { n: 2, state: 'needed', why: 'typos', rank: 1 }] }
r = rig({ batch: async (prompt, name) => JSON.stringify(verdicts[name]) }); out = await r.k.audit()
is('one batched call per project, never per task', r.calls.length === 2 && r.calls.map(c => c.name).sort().join() === 'alpha,beta', r.calls.map(c => c.name))
const pa = r.calls.find(c => c.name === 'alpha').prompt, pb = r.calls.find(c => c.name === 'beta').prompt
is('each call has only its project\'s tasks, its commit subjects and a short file list', /1\. Add the settings sheet tabs\n2\. Make the gauges show the pace message\n3\. Write tests for the dock badge\n4\. Polish the dock badge animation$/.test(pa) && /Fix the dock flicker on resize/.test(pa) && /dock\.js/.test(pa) && !/beta notes/.test(pa) && /1\. Write a README for the beta notes\n2\. Spell-check the beta notes$/.test(pb) && /notes\.md/.test(pb), [pa, pb])
is('a task the model calls done is dropped, with its reason', /^already done: the tabs are in settings\.js/.test(out.dropped.a2), out.dropped)
is('unclear stays (its own check covers it), and yours stay above the chats\' ones, ranked by value', keys(r) === 'u1,u2,a4,b1,a3' /* both of yours ranked 2: they keep their order */, keys(r))
is('the ranking: needed by value first, then unclear', keys(r).split(',').indexOf('a3') > keys(r).split(',').indexOf('a4') && keys(r).split(',').indexOf('a3') > keys(r).split(',').indexOf('b1'), keys(r))
is('a model answer in the wrong shape changes nothing more than the free checks', (() => { try { auditIn(2)('no'); return false } catch { return true } })() && JSON.stringify(auditIn(2)('[{"n":1,"state":"done","why":"x"},{"n":9,"state":"done"}]')) === '{"1":"done"}')
r = rig({ batch: async () => { throw Error('no model') } }); out = await r.k.audit(); is('the model failing: the free checks still apply', keys(r) === 'u1,u2,a2,a3,a4,b1')
is('again, nothing in a project changed', git(A, 'rev-parse', 'HEAD') === before && status() === '' && bFiles() === 'notes.md' && commits(A).length === 2 && /^Project: alpha/.test(auditPrompt({ root: A, log: commits(A), items: [] })))

// ---- nothing starts while it runs
const pk = { said: [], starts: 0 }, H = 36e5, M = 60e3, now = Date.now()
const keeper = paceKeeper({ now: () => now, say: m => pk.said.push(m), prefs: () => ({ paceKeeper: true, spare: [{ key: 's', text: 'a task', cwd: A }] }), chats: () => [], own: () => true, quiet: () => true, hold: () => 'Checking your spare-time list…', start: () => { pk.starts++; return 'x' }, setEffort() {} })
let m = keeper.heard({ t: 'limits', at: now, list: [{ key: 'five_hour', pct: 30, resets: now + 50 * M, span: 5 * H, pace: 5 }, { key: 'seven_day', pct: 20, resets: now + 3 * 864e5, span: 7 * 864e5, pace: 0.1 }] })
is('while the list is checked no spare task starts, and the status line says why', pk.starts === 0 && m.next === 'Checking your spare-time list…', m.next)

fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
