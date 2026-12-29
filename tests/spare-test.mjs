// The spare-time list the chats fill, and the staging copies spare tasks work in. Made-up reports, temporary git repos and folders, stand-in chats; no AI is started.   node tests/spare-test.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'
import { leftovers, risky, alike, merge, promptOf, CHECK, alreadyDone, stage, changes, push, unstage, spareKeeper, tasksIn } from '../app/spare.mjs'
const { actionsFor, groupOf } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(new URL('../app/looks/shared/spare.js', import.meta.url), 'utf8')))
let good = 0, bad = 0; const is = (n, ok, got) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok || got === undefined ? '' : '  ' + JSON.stringify(got).slice(0, 300))) }
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'spare-'))), at = (...p) => path.join(tmp, ...p), nap = ms => new Promise(r => setTimeout(r, ms))
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const txt = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n') /* git may check files out with Windows line ends */
const repo = name => { const d = at(name); fs.mkdirSync(d, { recursive: true }); git(d, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(d, 'app.js'), 'one\ntwo\nthree\n'); git(d, 'add', '-A'); git(d, 'commit', '-q', '-m', 'start'); return d }

// ---- what is left, in the usual report shapes
let f = leftovers("Done. The pace keeper works.\n\n## What's left\n- The gauges don't show the pace message yet\n- The Settings section hasn't been rendered on the real GPU\n\n## Tests\n- 39 passed, 0 failed")
is('a "What\'s left" list', f.items.length === 2 && /gauges don't show/.test(f.items[0]) && !f.items.some(x => /39 passed/.test(x)), f.items)
f = leftovers('All tests pass.\n\n**Not done:** the gauges don\'t show the pace yet (left to the gauge helper), and the Settings section hasn\'t been rendered on screen.')
is('a bold "Not done:" line', f.items.length === 1 && /gauges/.test(f.items[0]), f.items)
f = leftovers('Known issues:\n1. The dock flickers when the window is resized\n2. Video export ignores the second audio track\n\nEverything else is in place.')
is('a numbered "Known issues" list ends at the next paragraph', f.items.length === 2 && /audio track/.test(f.items[1]), f.items)
f = leftovers('### Left undone\n- Undo for layer moves\n  in the photo studio\n- Blender snapshots on a second monitor')
is('a wrapped bullet stays one task', f.items.length === 2 && /Undo for layer moves in the photo studio/.test(f.items[0]), f.items)
f = leftovers('I fixed the crash on start. The undo button is not yet implemented for layers. Tests pass.')
is('a sentence saying something is not done yet', f.items.length === 1 && /undo button/.test(f.items[0]) && f.part.length < 120, f)
f = leftovers('All done, tests pass.\n\n```js\n// TODO: not yet implemented, still needs work\n```'); is('nothing left: nothing found (and code is never read)', !f.items.length && !f.part, f)
f = leftovers("## What's left\n- Want me to add a dark mode too?\n- Restart Workstation to load the change"); is('questions and things for you are found, then kept off by the guard', f.items.every(x => risky(x)), f.items.map(risky))
is('only the few lines it came from are what a model would see', leftovers("Long story.\n".repeat(50) + "## Not done\n- Hook the badge to the dock").part === "## Not done\n- Hook the badge to the dock")
is('the model\'s answer is a list of tasks, possibly none', tasksIn('[]').length === 0 && tasksIn('Here: ["Fix the dock flicker", " "]').join() === 'Fix the dock flicker')

// ---- what may never go on the list
const no = { 'Buy a domain for the portfolio site': 'buying or paying', 'Push the spare branch to GitHub': 'publishing or pushing', 'Publish the new site build': 'publishing or pushing', 'Delete the old chat archive files': 'deleting data', 'Email the client the finished build': 'sending or posting', 'Rotate the API key stored in .env': 'passwords or keys', 'Install ffmpeg so exports work': 'installing software', 'Tidy the Artifact session chat': 'your Claude-app chats or scheduled jobs', 'Restart the engine to load it': 'something only you can do' }
is('buying, pushing, publishing, deleting, sending, passwords, installing, your app chats, things for you: kept off', Object.entries(no).every(([t, why]) => risky(t) === why), Object.keys(no).map(t => [t, risky(t)]))
const fine = ['Fix the dock flicker when the window is resized', 'Add undo for layer moves in the photo studio', 'Write tests for the video export', 'Remove dead code from the router', 'Make the send button glow while sending']
is('ordinary work is fine', fine.every(t => !risky(t)), fine.map(t => [t, risky(t)]))

// ---- the same task twice, and the cap
is('the same task in other words', alike('Fix the dock flicker on resize', 'fix dock flickering when resizing') && !alike('Fix the dock flicker on resize', 'Write tests for the video export'))
const mk = (n, by) => ({ key: 'k' + n, text: `Task number ${n} about the ${['dock', 'gauges', 'router', 'video', 'photo', 'blender', 'godot', 'brain', 'voice', 'tiles'][n % 10]} part ${n}`, by, at: n })
let m = merge([mk(1, 'tiffany')], [{ key: 'n', text: 'task number 1 about the gauges part 1 again', by: 'tiffany' }, { key: 'n2', text: 'Fix the dock flicker on resize', by: 'tiffany' }], { recent: [{ text: 'fix dock flickering when resizing' }] })
is('nothing twice: not what is on the list, not what was done lately', !m.added.length && m.skipped.length === 2, m)
const full = [...Array.from({ length: 5 }, (_, i) => mk(i)), ...Array.from({ length: 20 }, (_, i) => mk(i + 5, 'tiffany'))]
m = merge(full, [{ key: 'new1', text: 'Write the missing tests for the spare list', by: 'tiffany' }, { key: 'new2', text: 'Make the photo studio remember its zoom level', by: 'tiffany' }])
is('at most 25: the oldest added by chats go first, never yours', m.list.length === 25 && m.dropped.map(x => x.key).join() === 'k5,k6' && m.list.filter(x => !x.by).length === 5 && m.added.length === 2)
m = merge(Array.from({ length: 25 }, (_, i) => mk(i)), [{ key: 'x', text: 'Write the missing tests for the spare list', by: 'tiffany' }]); is('a list full of your own: nothing is pushed off', m.list.length === 25 && !m.added.length && !m.dropped.length)

// ---- the start and the "already done" end
is('a spare task starts with the check', promptOf({ text: 'Fix the dock flicker', from: { title: 'Dock work', at: Date.now() } }, { kind: 'git', dir: 'D:\\s', branch: 'spare/x', project: 'D:\\p' }).startsWith(CHECK + '\n\nThe task: Fix the dock flicker\n(Left over from the chat "Dock work"'))
is('"already done" in one line counts; a long report does not', alreadyDone('This is already done: the dock no longer flickers.') && alreadyDone('No longer needed, the old dock was replaced.') && !alreadyDone('Fixed the flicker. ' + 'Details. '.repeat(80)) && !alreadyDone('Fixed the flicker in dock.js.'))

// ---- staging: git
const P = repo('proj'), root = at('data', 'spare')
let s = stage(root, P, 'Fix the dock flicker'); is('a git project gets a worktree on its own spare/ branch', s.kind === 'git' && fs.existsSync(path.join(s.dir, 'app.js')) && /^spare\/fix-dock-flicker-/.test(s.branch) && git(P, 'branch', '--list', s.branch).includes(s.branch) && s.dir.startsWith(path.join(root, 'proj')))
fs.writeFileSync(path.join(s.dir, 'app.js'), 'one\nTWO\nthree\nfour\n'); fs.writeFileSync(path.join(s.dir, 'new.js'), 'x\n')
is('the real project is untouched until the push', txt(path.join(P, 'app.js')) === 'one\ntwo\nthree\n' && !fs.existsSync(path.join(P, 'new.js')) && git(P, 'branch', '--show-current') === 'main')
let ch = changes(s, 'Fix the dock flicker'); is('what it changed, line by line, committed on its branch', ch.length === 2 && ch.find(x => x.path === 'app.js')?.plus === 2 && ch.find(x => x.path === 'app.js')?.minus === 1 && git(s.dir, 'status', '--porcelain') === '', ch)
fs.writeFileSync(path.join(P, 'notes.txt'), 'untracked is fine\n'); fs.writeFileSync(path.join(P, 'app.js'), 'one\ntwo\nthree\nmine\n')
let p = push(s); is('your uncommitted work is never merged over', !p.ok && /not committed/.test(p.why) && txt(path.join(P, 'app.js')) === 'one\ntwo\nthree\nmine\n', p)
git(P, 'checkout', '--', 'app.js'); p = push(s); is('push merges its branch into the branch you are on', p.ok && p.done && txt(path.join(P, 'app.js')) === 'one\nTWO\nthree\nfour\n' && fs.existsSync(path.join(P, 'new.js')) && git(P, 'branch', '--show-current') === 'main', p)
is('and the worktree and branch are cleaned up', unstage(s) && !fs.existsSync(s.dir) && !git(P, 'branch', '--list', s.branch) && !git(P, 'worktree', 'list').includes(s.dir))
s = stage(root, P, 'Change line two'); fs.writeFileSync(path.join(s.dir, 'app.js'), 'one\nSPARE\nthree\nfour\n'); fs.writeFileSync(path.join(P, 'app.js'), 'one\nMINE\nthree\nfour\n'); git(P, 'commit', '-qam', 'my change')
p = push(s); is('a clash stays waiting, and your project is left as it was', !p.ok && p.conflicts?.includes('app.js') && txt(path.join(P, 'app.js')) === 'one\nMINE\nthree\nfour\n' && !fs.existsSync(path.join(P, '.git', 'MERGE_HEAD')) && fs.existsSync(s.dir), p)
is('discard throws the staging copy away', unstage(s) && !fs.existsSync(s.dir) && !git(P, 'branch', '--list', s.branch) && txt(path.join(P, 'app.js')) === 'one\nMINE\nthree\nfour\n')

// ---- staging: a plain folder
const F = at('plain'); fs.mkdirSync(path.join(F, 'node_modules', 'x'), { recursive: true }); for (const [n, t] of [['a.txt', 'a\n'], ['b.txt', 'b\n'], ['gone.txt', 'g\n'], ['node_modules/x/big.js', 'skip\n'], ['clip.mp4', 'video']]) fs.writeFileSync(path.join(F, n), t)
s = stage(root, F, 'Tidy the notes'); is('a plain folder is copied, without node_modules or big media, each file fingerprinted', s.kind === 'copy' && fs.existsSync(path.join(s.dir, 'a.txt')) && !fs.existsSync(path.join(s.dir, 'node_modules')) && !fs.existsSync(path.join(s.dir, 'clip.mp4')) && Object.keys(s.hashes).length === 3 && Object.values(s.hashes).every(h => /^[0-9a-f]{40}$/.test(h)))
fs.writeFileSync(path.join(s.dir, 'a.txt'), 'a2\n'); fs.writeFileSync(path.join(s.dir, 'b.txt'), 'b2\n'); fs.writeFileSync(path.join(s.dir, 'c.txt'), 'c\n'); fs.rmSync(path.join(s.dir, 'gone.txt')); fs.writeFileSync(path.join(F, 'b.txt'), 'b by you\n')
p = push(s); is('a copy pushes only where your file is as it was; one you changed meanwhile waits', !p.ok && p.conflicts.join() === 'b.txt' && fs.readFileSync(path.join(F, 'a.txt'), 'utf8') === 'a2\n' && fs.readFileSync(path.join(F, 'c.txt'), 'utf8') === 'c\n' && fs.readFileSync(path.join(F, 'b.txt'), 'utf8') === 'b by you\n', p)
is('nothing is ever removed from your folder by a push', fs.existsSync(path.join(F, 'gone.txt')))
is('what still waits is only the clash (and the removal, which is left to you)', changes(s).map(x => x.path + ':' + x.state).sort().join() === 'b.txt:changed,gone.txt:gone', changes(s))
is('discard throws the copy away', unstage(s) && !fs.existsSync(s.dir) && fs.readFileSync(path.join(F, 'b.txt'), 'utf8') === 'b by you\n')

// ---- the keeper, with stand-in chats
function rig({ prefs = {}, refine = null, may = c => !c.see } = {}) {
  const r = { prefs: { spare: [], ...prefs }, chats: new Map(), said: [], toasts: [], stops: [], shown: [], closes: 0, t: Date.now() }
  r.k = spareKeeper({ root, now: () => r.t, prefs: () => r.prefs, setList: l => { r.prefs = { ...r.prefs, spare: l } }, say: m => r.said.push(m), toast: t => r.toasts.push(t), chats: () => r.chats.values(), chat: id => r.chats.get(id), may, refine,
    send: ({ text, cwd, title }) => { const id = 'c' + r.chats.size; r.chats.set(id, { id, title, cwd, busy: true, items: [{ k: 'user', text }] }); return id }, close: async () => { r.closes++ }, stop: c => r.stops.push(c.id), show: f => r.shown.push(f) })
  r.end = (id, text) => { const c = r.chats.get(id); c.items.push({ k: 'text', text }); c.busy = false; r.k.turn(c) }; return r }
const report = "Fixed the flicker.\n\n## What's left\n- Hook the ready badge to the dock\n- Buy a code signing certificate\n- Write tests for the video export"
let r = rig({ prefs: { spareAuto: false } }); await r.k.heard({ id: 'a', title: 'Dock work', cwd: P, items: [] }, report); is('the switch off: nothing is added', !r.prefs.spare.length)
r = rig(); await r.k.heard({ id: 'a', see: true, title: 'App chat', cwd: P, items: [] }, report); is('a chat from the Claude app (or a job\'s): nothing is added', !r.prefs.spare.length)
r = rig(); await r.k.heard({ id: 'a', title: 'Dock work', cwd: P, items: [] }, report)
is('a finished chat adds its leftovers at once, no approving, the purchase kept off', r.prefs.spare.map(x => x.text).join('|') === 'Hook the ready badge to the dock|Write tests for the video export', r.prefs.spare)
is('each with its folder, its source and "added by Tiffany"', r.prefs.spare.every(x => x.cwd === P && x.by === 'tiffany' && x.from.title === 'Dock work' && x.from.at && x.key) && r.k.view().today.added === 2)
await r.k.heard({ id: 'b', title: 'Again', cwd: P, items: [] }, report); is('the same report again adds nothing', r.prefs.spare.length === 2 && r.k.view().today.added === 2)
r = rig({ refine: async part => /What's left/.test(part) ? ['Connect the ready badge on the home screen to the dock', 'Send the build to the client'] : [] }); await r.k.heard({ id: 'a', title: 'Dock', cwd: P, items: [] }, report)
is('a model may word them better, and the guard still applies to its words', r.prefs.spare.map(x => x.text).join('|') === 'Connect the ready badge on the home screen to the dock', r.prefs.spare)
r = rig({ refine: async () => { throw Error('no model') } }); await r.k.heard({ id: 'a', title: 'Dock', cwd: P, items: [] }, report); is('no model to ask: the lines themselves', r.prefs.spare.length === 2)
r = rig({ refine: async () => { throw Error('should not be asked') } }); let asked = 0; r.k = r.k; await r.k.heard({ id: 'a', title: 'Dock', cwd: P, items: [] }, 'All done, tests pass.'); is('a report with nothing left costs nothing', !r.prefs.spare.length)

r = rig(); let id = r.k.start({ key: 'q1', text: 'Fix the dock flicker', cwd: P, from: { title: 'Dock', at: r.t } }); let c = r.chats.get(id)
is('a spare task starts in its own staging copy, never the real project', c.cwd.startsWith(root) && c.spareStage.kind === 'git' && c.items[0].text.startsWith(CHECK) && c.title === 'Fix the dock flicker')
r.end(id, 'This is already done: the dock no longer flickers.'); await nap(50)
is('"already done": marked done, dropped, its staging copy thrown away', !r.k.view().ready.length && r.k.view().gone.some(g => g.how === 'already' && g.key === 'q1') && r.k.view().today.done === 1 && !fs.existsSync(c.spareStage.dir) && r.closes === 1)
id = r.k.start({ key: 'q2', text: 'Add a fourth line', cwd: P }); c = r.chats.get(id); fs.writeFileSync(path.join(c.cwd, 'app.js'), 'one\nMINE\nthree\nfour\nfive\n'); r.end(id, 'Added the fifth line in app.js.')
let v = r.k.view(); is('a finished task is ready to push: task, project, summary, files', v.ready.length === 1 && v.ready[0].key === 'q2' && v.ready[0].project === 'proj' && v.ready[0].files[0].path === 'app.js' && v.ready[0].plus === 1 && /fifth line/.test(v.ready[0].summary) && r.toasts.some(t => /ready to push/.test(t)), v.ready)
is('and nothing reached the project yet', txt(path.join(P, 'app.js')) === 'one\nMINE\nthree\nfour\n')
const fv = r.k.view_changes('q2'); is('View changes writes the diff and opens it', r.shown[0] === fv && /\+five/.test(fs.readFileSync(fv, 'utf8')))
p = await r.k.push('q2'); await nap(50); is('Approve pushes it into the project and cleans up', p.ok && txt(path.join(P, 'app.js')) === 'one\nMINE\nthree\nfour\nfive\n' && !r.k.view().ready.length && r.k.view().gone.some(g => g.how === 'pushed') && !fs.existsSync(c.spareStage.dir))
id = r.k.start({ key: 'q3', text: 'Rename the helper', cwd: P }); c = r.chats.get(id); fs.writeFileSync(path.join(c.cwd, 'x.js'), 'x\n'); r.end(id, 'Renamed it.'); r.k.discard('q3'); await nap(50)
is('Remove after it is done discards the staging copy; the project never sees it', !r.k.view().ready.length && !fs.existsSync(c.spareStage.dir) && !fs.existsSync(path.join(P, 'x.js')) && r.k.view().gone.some(g => g.key === 'q3' && g.how === 'discarded'))
id = r.k.start({ key: 'q4', text: 'Long task', cwd: P }); c = r.chats.get(id); r.k.discard('q4'); is('Remove while it runs stops its chat', r.stops.includes(id) && fs.existsSync(c.spareStage.dir))
r.end(id, 'Stopped.'); await nap(50); is('and its staging copy goes once it has stopped', !fs.existsSync(c.spareStage.dir) && !r.k.view().ready.length && !r.k.view().running.length)
r.prefs.spare = [{ key: 'q5', text: 'Queued task here', cwd: P }]; r.k.discard('q5'); is('Remove before it starts takes it off the list', !r.prefs.spare.length)

// ---- the conversation list's buttons
const A = k => actionsFor(k, { key: 'z', id: 'c9' }).map(a => a.label + ':' + (a.msg?.t ?? 'open')).join()
is('queued: Remove', A('queued') === 'Remove:spare.discard')
is('running: Stop and remove', A('running') === 'Stop:spare.discard')
is('ready: Approve pushes, View changes, Remove discards', A('ready') === 'Approve:spare.push,View changes:spare.view,Remove:spare.discard')
is('the heading leaves finished ones to their own section', groupOf({ queued: [{}], running: [], ready: [{}, {}], gone: [] }).title === 'Spare time · 1 waiting' && groupOf({ queued: [], running: [], ready: [{}], gone: [] }).rows === 0 && groupOf({ queued: [{}], running: [{}], ready: [], gone: [] }).title === 'Spare time · 1 running' && groupOf({ queued: [], running: [], ready: [], gone: [] }).rows === 0)

fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
