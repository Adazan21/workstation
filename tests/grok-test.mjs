// Grok Build as a Workstation AI: finding it, reading whoami, mapping the chat's permission menu, and running one ACP turn against a stand-in.
//   node tests/grok-test.mjs
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findGrok, grokSignedIn } from '../app/models.mjs'
import { grokPermission, grokLaunch, grokTool, grokAsk, grokAllow, grokChunk, grokOption, runGrok } from '../app/agents.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), STAND = path.join(HERE, 'stand-ins/grok.js')
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 400))) }
const eq = (n, a, b) => check(n, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' != ' + JSON.stringify(b))

const home = 'C:\\Users\\pat', grokExe = path.join(home, '.grok', 'bin', 'grok.exe'), pathExe = 'C:\\Tools\\grok.exe'
const exists = (...ps) => p => ps.includes(p)
eq('hides Grok when tests say none', findGrok({ WORKSTATION_GROK: 'none', PATH: 'C:\\Tools' }, exists(grokExe, pathExe), home, 'win32'), null)
eq('hides Grok when tests say 0', findGrok({ WORKSTATION_GROK: '0' }, exists(grokExe), home, 'win32'), null)
eq('a named stand-in script is run with node', findGrok({ WORKSTATION_GROK: STAND }, p => p === STAND, home, 'win32'), { exe: process.execPath, pre: [STAND] })
eq('a named grok.exe is used as it is', findGrok({ WORKSTATION_GROK: pathExe }, exists(pathExe), home, 'win32'), { exe: pathExe, pre: [] })
eq('a named path that is missing hides the real one', findGrok({ WORKSTATION_GROK: 'C:\\missing\\grok.exe', PATH: 'C:\\Tools' }, exists(grokExe, pathExe), home, 'win32'), null)
eq('the installer folder is found', findGrok({ PATH: '' }, exists(grokExe), home, 'win32'), { exe: grokExe, pre: [] })
eq('PATH is used when the installer folder is empty', findGrok({ PATH: 'C:\\Tools;rel' }, exists(pathExe), home, 'win32'), { exe: pathExe, pre: [] })
eq('nothing found', findGrok({ PATH: 'C:\\Tools' }, () => false, home, 'win32'), null)
eq('unix looks for grok, not grok.exe', findGrok({ PATH: '' }, exists(path.join(home, '.grok', 'bin', 'grok')), home, 'linux'), { exe: path.join(home, '.grok', 'bin', 'grok'), pre: [] })

check('whoami JSON signed in', grokSignedIn({ ok: true, out: JSON.stringify({ status: 'authenticated', isAuthenticated: true }) }))
check('whoami JSON signed out', !grokSignedIn({ ok: true, out: JSON.stringify({ status: 'unauthenticated', isAuthenticated: false }) }))
check('whoami not logged in', !grokSignedIn({ ok: false, out: '', err: 'not logged in' }))
check('whoami plain logged in', grokSignedIn({ ok: true, out: 'logged in as pat' }))
check('whoami missing', !grokSignedIn(null))

eq('plan maps to plan', grokPermission('plan'), { args: ['--permission-mode', 'plan'], modeId: 'plan', yolo: false, edits: false })
eq('ask before changes maps to default', grokPermission('default').args, ['--permission-mode', 'default'])
eq('accept edits keeps default ACP mode and allows edits', grokPermission('acceptEdits'), { args: ['--permission-mode', 'acceptEdits'], modeId: 'default', yolo: false, edits: true })
eq('fully auto uses always-approve', grokPermission('auto'), { args: ['--always-approve'], modeId: 'default', yolo: true, edits: false })
eq('an unknown mode is ask-before-changes', grokPermission('turbo').args, ['--permission-mode', 'default'])
eq('launch is ACP stdio on grok-4.7 without the shared leader', grokLaunch('default', 'grok-4.7'), ['--permission-mode', 'default', 'agent', '--no-leader', '--model', 'grok-4.7', 'stdio'])
eq('auto launch still names the model', grokLaunch('auto'), ['--always-approve', 'agent', '--no-leader', '--model', 'grok-4.7', 'stdio'])

eq('a write tool is an Edit', grokTool({ kind: 'edit', title: 'Write g.txt', rawInput: { file_path: 'D:\\work\\g.txt' }, _meta: { 'x.ai/tool': { name: 'write', kind: 'write', input: { path: 'D:\\work\\g.txt' } } } }), ['Edit', { file_path: 'D:\\work\\g.txt', description: 'Write g.txt' }])
eq('a read tool is a Read', grokTool({ kind: 'read', title: 'Read a.txt', rawInput: { path: 'a.txt' } })[0], 'Read')
eq('a read keeps the file, not the bare tool name', grokTool({ kind: 'read', title: 'read_file', rawInput: { target_file: 'D:\\work\\a.txt' } }), ['Read', { file_path: 'D:\\work\\a.txt' }])
eq('todo_write is a Plan, not an Edit', grokTool({ kind: 'other', title: 'todo_write', rawInput: { todos: [{ content: 'Read the notes', status: 'in_progress' }] }, _meta: { 'x.ai/tool': { name: 'todo_write', input: { todos: [{ content: 'Read the notes', status: 'in_progress' }] } } } }), ['Plan', { todos: [{ content: 'Read the notes', status: 'in_progress' }] }])
eq('grep is a Search', grokTool({ kind: 'search', title: 'grep', rawInput: { pattern: 'apple' } }), ['Search', { pattern: 'apple' }])
eq('a shell tool is Bash', grokTool({ kind: 'execute', title: 'Run dir', rawInput: { command: 'dir' } }), ['Bash', { command: 'dir', description: 'Run dir' }])
eq('permission params use the tool call', grokAsk({ toolCall: { kind: 'edit', rawInput: { file_path: 'g.txt' }, title: 'Write' } })[0], 'Edit')
eq('message chunks are the reply text', grokChunk({ sessionUpdate: 'agent_message_chunk', content: { text: 'hello' } }), 'hello')
eq('thought chunks are not the reply', grokChunk({ sessionUpdate: 'agent_thought_chunk', content: { text: 'hm' } }), '')
eq('yes picks allow once', grokOption([{ optionId: 'allow-edits-session', kind: 'allow_always' }, { optionId: 'allow-once', kind: 'allow_once' }, { optionId: 'reject-once', kind: 'reject_once' }], true).optionId, 'allow-once')
eq('no picks reject once', grokOption([{ optionId: 'allow-once', kind: 'allow_once' }, { optionId: 'reject-once', kind: 'reject_once' }], false).optionId, 'reject-once')

const cwd = 'D:\\work'
check('auto allows every tool', grokAllow('auto', 'Bash', { command: 'dir' }, cwd) === true)
check('plan refuses edits', grokAllow('plan', 'Edit', { file_path: 'g.txt' }, cwd) === false)
check('plan mode allows a checklist update', grokAllow('plan', 'Plan', { todos: [] }, cwd) === true)
check('accept edits allows a write in the folder', grokAllow('acceptEdits', 'Edit', { file_path: path.join(cwd, 'g.txt') }, cwd) === true)
check('accept edits does not allow a write outside', grokAllow('acceptEdits', 'Write', { file_path: 'D:\\elsewhere\\g.txt' }, cwd) === false)
check('ask before changes leaves the question to you', grokAllow('default', 'Edit', { file_path: 'g.txt' }, cwd) === null)

const teamJs = fs.readFileSync(path.join(HERE, '../app/looks/shared/team.js'), 'utf8')
check('Grok has its own tint', /grok:\s*\[\.42,\s*\.92,\s*\.78\]/.test(teamJs))
check('Grok has its own octahedron', /grok:\s*i\s*=>/.test(teamJs) && /i % 8/.test(teamJs))
check('the team dialog can sign in to Grok', teamJs.includes('Sign in to Grok'))
check('the team dialog shows the Grok install command from xAI\'s own guide', teamJs.includes('irm https://x.ai/cli/install.ps1 | iex'))

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-')), work = path.join(tmp, 'work'); fs.mkdirSync(work); fs.writeFileSync(path.join(work, 'a.txt'), 'apple\nbanana')
const grok = { exe: process.execPath, pre: [STAND] }, kill = p => { try { p.kill() } catch {} }, track = p => p, clean = extra => ({ ...process.env, ...extra })
const run = (more = {}) => runGrok({ grok, model: 'grok-4.7', prompt: 'hello', cwd: work, mode: 'default', signal: new AbortController().signal, ask: async () => true, step: () => () => {}, words() {}, clean, kill, track, ...more })
try {
  let live = '', steps = []
  const first = await run({ words: t => { live = t }, step: (name, input) => { steps.push({ name, input }); return () => {} } })
  check('a turn streams a reply', /grok\(grok-4.7/.test(first.text) && /heard: hello/.test(first.text) && first.id === 'grok-1', JSON.stringify(first) + ' live=' + live)
  check('a turn reports a tool step', steps.some(s => s.name === 'Read'), JSON.stringify(steps))
  const second = await run({ prompt: 'again', session: first.id })
  check('the next turn resumes the session', /resumed grok-1/.test(second.text) && /heard: again/.test(second.text), second.text)
  let asked = 0
  const denied = await run({ prompt: 'write please', session: first.id, ask: async () => { asked++; return false } })
  check('ask before changes waits for you, and no means no file', asked === 1 && !fs.existsSync(path.join(work, 'g.txt')), denied.text + ' asked=' + asked)
  asked = 0
  await run({ prompt: 'write please', session: first.id, ask: async () => { asked++; return true } })
  check('yes writes the file', asked === 1 && fs.readFileSync(path.join(work, 'g.txt'), 'utf8') === 'ok')
  fs.rmSync(path.join(work, 'g.txt'))
  asked = 0
  await run({ prompt: 'write please', mode: 'acceptEdits', session: first.id, ask: async () => { asked++; return false } })
  check('accept edits writes in the folder without asking', asked === 0 && fs.readFileSync(path.join(work, 'g.txt'), 'utf8') === 'ok')
  fs.rmSync(path.join(work, 'g.txt'))
  asked = 0
  await run({ prompt: 'write please', mode: 'auto', session: first.id, ask: async () => { asked++; return false } })
  check('fully auto writes without asking', asked === 0 && fs.readFileSync(path.join(work, 'g.txt'), 'utf8') === 'ok')
  fs.rmSync(path.join(work, 'g.txt'))
  asked = 0
  await run({ prompt: 'write please', mode: 'plan', session: first.id, ask: async () => { asked++; return true } })
  check('plan does not write', asked === 0 && !fs.existsSync(path.join(work, 'g.txt')))
  let err = ''
  try { await run({ prompt: 'fail please', session: first.id }) } catch (e) { err = e.message }
  check('an error from Grok is shown', /usage limit/.test(err), err)
} catch (e) { check(e.message, false) }
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
