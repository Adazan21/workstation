// Runs the real engine with a stand-in Claude Code (stand-ins/claude-ctl.mjs) and checks the chat controls: the permission mode read back from Claude Code,
// a plan's ways to go and more planning with notes, no with a reason, always allow, a model for one chat (and its effort levels), and the Windows notes.
// Uses its own data folder; nothing real is touched. ENGINE=<path to engine.mjs> runs it against another copy.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ENGINE = process.env.ENGINE || path.join(HERE, '../app/engine.mjs'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ctl-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data')
fs.mkdirSync(work); fs.mkdirSync(data)
const E = spawn(process.execPath, [ENGINE], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude-ctl.mjs'), WORKSTATION_IDLE_MS: '3000', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp }, stdio: ['pipe', 'pipe', 'pipe'] }), log = [], ears = new Set()
E.stderr.on('data', d => { if (!/ExperimentalWarning|--trace-warnings/.test(d)) console.log('engine:', String(d).slice(0, 400)) })
readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t !== 'snap' && m.t !== 'tok') log.push(m); for (const f of ears) f(m) }); const tell = o => E.stdin.write(JSON.stringify(o) + '\n')
const wait = (f, what, ms = 15000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
const nap = ms => new Promise(r => setTimeout(r, ms))
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 500))) }
const turn = async (id, text, { mode = 'default', onAsk } = {}) => { const items = {}, h = m => { if (m.t === 'chat.item' && m.id === id) { items[m.i] = m.item; if (m.item.k === 'ask' && !m.item.done && onAsk) onAsk(m.item) } }; ears.add(h); const done = wait(m => m.t === 'chat.meta' && m.chat.id === id && !m.chat.busy, 'the end of: ' + text); tell({ t: 'chat.send', id, text, cwd: work, mode }); await done; ears.delete(h); return Object.values(items) }
const said = l => l.filter(i => i.k === 'text').map(i => i.text).join('\n'), ans = r => JSON.parse(said(r).replace(/^answer /, '')), flag = (A, n) => A.includes(n) ? A[A.indexOf(n) + 1] : undefined
const meta = id => log.filter(m => m.t === 'chat.meta' && m.chat.id === id).at(-1)?.chat, started = async id => JSON.parse(said(await turn(id, 'how were you started')))
const answer = (id, x) => i => tell({ t: 'chat.answer', id, rid: i.rid, ...x }), notes = id => log.filter(m => m.t === 'notify' && m.id === id)
const pick = async (id, model) => { const sw = wait(m => m.t === 'chat.model' && m.id === id, 'the switch to ' + model), mt = wait(m => m.t === 'chat.meta' && m.chat.id === id && m.chat.chosen === model, 'the pick on ' + id); tell({ t: 'chat.model', id, model }); const s = await sw; await mt; return s }
try {
  const first = wait(m => m.t === 'team' && m.models.some(x => x.id === 'claude-opus' && x.ready), 'the team'); tell({ t: 'hello' }); await first

  // ---- 1. the mode Claude Code is really in: the header and the next start of the process follow it
  let r = await turn('m1', 'leave plan', { mode: 'plan' }); check('Claude leaving plan mode by itself shows in the chat', meta('m1').mode === 'default' && /left plan mode/.test(said(r)), JSON.stringify(meta('m1')))
  await nap(1100); check('and is saved with the chat', JSON.parse(fs.readFileSync(path.join(data, 'chats.json'), 'utf8')).find(x => x.id === 'm1')?.mode === 'default')
  tell({ t: 'chat.effort', id: 'm1', effort: 'low' }); await wait(m => m.t === 'chat.meta' && m.chat.id === 'm1' && m.chat.effort === 'low', 'effort low')
  let A = await started('m1'); check('a process started again starts in that mode, not in plan mode', flag(A.args, '--permission-mode') === 'default' && A.mode === 'default', JSON.stringify(A))
  tell({ t: 'chat.mode', id: 'm1', mode: 'acceptEdits' }); await wait(m => m.t === 'chat.meta' && m.chat.id === 'm1' && m.chat.mode === 'acceptEdits', 'mode from the header'); await nap(300)
  check('a mode picked in the header still goes to Claude Code, and its answer agrees', meta('m1').mode === 'acceptEdits' && !log.some(m => m.t === 'chat.item' && m.id === 'm1' && m.item.k === 'note'))

  // ---- 2. a plan: three ways to go, or keep planning with notes
  let card = null; r = await turn('p1', 'plan please', { mode: 'plan', onAsk: i => { card = i; answer('p1', { ok: true, plan: 'acceptEdits' })(i) } })
  check('the plan card has the plan, and knows fully auto is open', card?.tool === 'ExitPlanMode' && /hello\.txt/.test(card.input.plan) && card.auto === true, JSON.stringify(card))
  check('"Go, accept edits" goes as setMode acceptEdits for the session', /went ahead in acceptEdits with \[\{"type":"setMode","mode":"acceptEdits","destination":"session"\}\]$/.test(said(r)), said(r))
  check('and the header shows Edits files freely', meta('p1').mode === 'acceptEdits')
  let done = r.findLast(i => i.k === 'ask'); check('the card keeps what was chosen', done.done === 'yes' && done.chose === 'acceptEdits', JSON.stringify(done))
  r = await turn('p5', 'plan please', { mode: 'plan', onAsk: answer('p5', { ok: true, plan: 'default' }) }); check('"Go, ask before changes" goes as setMode default', /went ahead in default with \[\{"type":"setMode","mode":"default"/.test(said(r)) && meta('p5').mode === 'default', said(r))
  r = await turn('p2', 'plan please', { mode: 'plan', onAsk: answer('p2', { ok: false, note: 'Add a step that runs the tests' }) })
  check('"Keep planning" sends your notes back as the no', /^revising: Keep planning, do not start yet\. The person wants these changes to the plan: Add a step that runs the tests$/.test(said(r)), said(r))
  done = r.findLast(i => i.k === 'ask'); check('it stays in plan mode, and the card keeps your notes', meta('p2').mode === 'plan' && done.done === 'no' && done.note === 'Add a step that runs the tests', JSON.stringify([meta('p2'), done]))
  r = await turn('p6', 'plan please', { mode: 'plan', onAsk: answer('p6', { ok: false }) }); check('"Keep planning" with no notes still says keep planning', /^revising: Keep planning, do not start yet\. Ask the person/.test(said(r)), said(r))
  r = await turn('p3', 'plan noauto', { mode: 'plan', onAsk: answer('p3', { ok: true, plan: 'auto' }) })
  check('fully auto that is not open falls back, and a note says so', meta('p3').mode === 'default' && r.some(i => i.k === 'note' && /^Fully auto is not available in this chat\. Claude asks before changes\.$/.test(i.text)), JSON.stringify([meta('p3'), r.filter(i => i.k === 'note')]))
  r = await turn('p4', 'plan please', { mode: 'plan', onAsk: answer('p4', { ok: true }) }); check('a plain yes (voice, the home screen) leaves plan mode as Claude Code decides', meta('p4').mode === 'default' && /went ahead in default with null$/.test(said(r)), said(r))

  // ---- 3. no, and say why
  r = await turn('d1', 'run cmd', { onAsk: i => { card = i; answer('d1', { ok: false, note: 'Not there. Use D:\\tmp instead' })(i) } }); let a = ans(r)
  check('the card has Claude Code\'s reason and its description', card.why === 'mkdir is not on your allow list' && card.said === 'Make a folder' && card.more === true, JSON.stringify(card))
  check('your reason goes back word for word', a.behavior === 'deny' && a.message === 'The person said no to this. Their reason: Not there. Use D:\\tmp instead', JSON.stringify(a))
  r = await turn('d1', 'run cmd', { onAsk: answer('d1', { ok: false }) }); check('a plain No is as before', ans(r).message === 'The user said no to this.', said(r))

  // ---- 4. always allow
  r = await turn('a1', 'run cmd', { onAsk: answer('a1', { ok: true, keep: true }) }); a = ans(r)
  check('"Always allow" saves the rule in this project’s own settings', a.behavior === 'allow' && JSON.stringify(a.updatedPermissions?.[0]) === JSON.stringify({ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'mkdir x *' }], behavior: 'allow', destination: 'localSettings' }), JSON.stringify(a))
  check('the folder it offered is for this conversation only, and the chat\'s mode is left alone', a.updatedPermissions.length === 2 && a.updatedPermissions[1].type === 'addDirectories' && a.updatedPermissions[1].destination === 'session' && !a.updatedPermissions.some(p => p.type === 'setMode'), JSON.stringify(a.updatedPermissions))
  done = r.findLast(i => i.k === 'ask'); check('the card says what is always allowed', done.kept === 'Bash(mkdir x *)', JSON.stringify(done))
  r = await turn('a1', 'run cmd', { onAsk: answer('a1', { ok: true, always: true }) }); a = ans(r); check('"Allow for this conversation" still keeps all of it to this conversation', a.updatedPermissions.length === 3 && a.updatedPermissions.every(p => p.destination === 'session'), JSON.stringify(a))

  // ---- 5. a model for one chat; your lead stays the default
  A = await started('q1'); check('a chat starts on your lead', flag(A.args, '--model') === 'opus', A.args.join(' '))
  let s = await pick('q1', 'claude-sonnet')
  check('picked while its process is there and idle, it switches at once', s.now === true && s.name === 'Claude Sonnet', JSON.stringify(s))
  let B = await started('q1'); check('the same process now answers as Sonnet (set_model)', B.pid === A.pid && B.model === 'sonnet' && meta('q1').chosen === 'claude-sonnet' && meta('q1').lead === 'claude-sonnet', JSON.stringify([B, meta('q1')]))
  check('your lead stays the default for new chats', flag((await started('q2')).args, '--model') === 'opus' && log.filter(m => m.t === 'team').at(-1).lead === 'claude-opus')
  tell({ t: 'chat.effort', id: 'q1', effort: 'max' }); await wait(m => m.t === 'chat.meta' && m.chat.id === 'q1' && m.chat.effort === 'max', 'effort max')
  s = await pick('q1', 'claude-haiku')
  check('an effort the new model does not offer goes back to Default', meta('q1').effort == null && meta('q1').chosen === 'claude-haiku' && s.now === false, JSON.stringify([s, meta('q1')]))
  let C = await started('q1'); check('the next message starts it on Haiku, without that effort', flag(C.args, '--model') === 'haiku' && !C.args.includes('--effort') && C.pid !== B.pid, C.args.join(' '))
  check('each model\'s effort levels reach the screen', JSON.stringify(log.filter(m => m.t === 'can').at(-1)?.can.models?.haiku) === '["low","medium"]', JSON.stringify(log.filter(m => m.t === 'can').at(-1)))
  await nap(3600) /* its process closes when idle */
  s = await pick('q1', 'claude-fable'); check('picked while no process is there, it says from your next message', s.now === false, JSON.stringify(s))
  const D = await started('q1'); check('and the next message runs on Fable', flag(D.args, '--model') === 'fable' && D.pid !== C.pid, D.args.join(' '))
  tell({ t: 'chat.model', id: 'q1', model: 'lm-nothing' }); tell({ t: 'chat.model', id: 'nope', model: 'claude-opus' }); await nap(300); check('unknown models, and chats that are not there, are ignored', meta('q1').chosen === 'claude-fable')

  // ---- 6. Windows notes: one per chat per run, and none when you stop it or switch them off
  check('a finished chat sends one note per run, with its title and last words', notes('m1').length === 2 && notes('m1').every(n => n.kind === 'done' && n.title === 'leave plan' && n.text) && notes('q2').length === 1, JSON.stringify(notes('m1')))
  check('waiting for you sends "needs", once, and after you answer the end is told too', JSON.stringify(notes('d1').map(n => n.kind)) === '["needs","done","needs","done"]' && /Waiting for your answer/.test(notes('d1')[0].text), JSON.stringify(notes('d1')))
  const ran = turn('s1', 'take your time'); await wait(m => m.t === 'chat.meta' && m.chat.id === 's1' && m.chat.busy, 's1 busy'); tell({ t: 'chat.stop', id: 's1' }); await ran; await nap(200); check('stopping it yourself brings no note', notes('s1').length === 0, JSON.stringify(notes('s1')))
  tell({ t: 'prefs', prefs: { notify: false } }); await turn('n1', 'hello'); await nap(200); check('switched off, no notes', notes('n1').length === 0); tell({ t: 'prefs', prefs: { notify: true } })
  await turn('n1', 'hello again'); await nap(200); check('switched on again, they come back', notes('n1').length === 1)

  // ---- 7. the same answers for a chat open in the Claude app (its question comes through the PermissionRequest hook, approvals.mjs)
  { const { approvals } = await import('../app/approvals.mjs'), net = await import('node:net'), hd = path.join(tmp, 'hook'); fs.mkdirSync(hd); const held = []
    const box = approvals({ data: hd, wanted: () => true, added: h => held.push(h.item), gone: () => {} }); await nap(300); const door = JSON.parse(fs.readFileSync(path.join(hd, 'doors', process.pid + '.json'), 'utf8'))
    const hook = (tool_name, tool_input, extra = {}) => new Promise(ok => { const s = net.connect(door.pipe); let b = ''; s.setEncoding('utf8'); s.on('connect', () => s.write(JSON.stringify({ token: door.token, ask: { session_id: 'app-1', tool_name, tool_input, ...extra } }) + '\n')); s.on('data', d => { b += d }); s.on('end', () => ok(JSON.parse(b).answer?.hookSpecificOutput?.decision)) })
    const ask = async (tool, input, extra, how) => { const n = held.length, p = hook(tool, input, extra); for (let k = 0; k < 50 && held.length === n; k++) await nap(20); const i = held.at(-1); box.answer({ rid: i.rid, ...how }); return [await p, i] }
    let [dc, it] = await ask('ExitPlanMode', { plan: '# P' }, {}, { ok: true, plan: 'acceptEdits' }); check('Claude app: a plan\'s way to go becomes the mode', JSON.stringify(dc.updatedPermissions) === '[{"type":"setMode","mode":"acceptEdits","destination":"session"}]' && it.chose === 'acceptEdits', JSON.stringify(dc))
    ;[dc, it] = await ask('ExitPlanMode', { plan: '# P' }, {}, { ok: false, note: 'Smaller steps' }); check('Claude app: keep planning sends the notes', dc.behavior === 'deny' && /Smaller steps$/.test(dc.message) && it.note === 'Smaller steps', JSON.stringify(dc))
    ;[dc] = await ask('Bash', { command: 'mkdir x' }, {}, { ok: false, note: 'Not now' }); check('Claude app: no with a reason', dc.message === 'The person said no to this. Their reason: Not now', JSON.stringify(dc))
    ;[dc] = await ask('Bash', { command: 'mkdir x' }, {}, { ok: false }); check('Claude app: a plain No is as before', dc.message === 'The user said no to this, on their desktop.', JSON.stringify(dc))
    ;[dc, it] = await ask('Bash', { command: 'mkdir x' }, { permission_suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'mkdir x *' }], behavior: 'allow', destination: 'localSettings' }, { type: 'setMode', mode: 'acceptEdits', destination: 'session' }] }, { ok: true, keep: true })
    check('Claude app: always allow saves the rule in your settings, and never the mode', JSON.stringify(dc.updatedPermissions) === '[{"type":"addRules","rules":[{"toolName":"Bash","ruleContent":"mkdir x *"}],"behavior":"allow","destination":"localSettings"}]' && it.kept === 'Bash(mkdir x *)' && !('updatedInput' in dc), JSON.stringify(dc))
    box.close() }
} catch (e) { check(e.message, false, JSON.stringify(log.slice(-6))) }
E.stdin.end(); await new Promise(ok => { E.on('exit', ok); setTimeout(ok, 4000) }); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
