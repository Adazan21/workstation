// Stand-in for Claude Code for the chat controls test, shaped like the real one (2.1.353): system/init and system/status carry permissionMode,
// set_permission_mode answers { mode }, set_model answers { model } and holds from the next turn, ExitPlanMode is allowed with a setMode (or no mode:
// back to the mode from before the plan) or denied with a message, and a command's ask carries the suggestions Claude Code offers.
import readline from 'node:readline'
const A = process.argv.slice(2), arg = n => A[A.indexOf(n) + 1], has = n => A.includes(n), o = x => process.stdout.write(JSON.stringify(x) + '\n'), nap = ms => new Promise(r => setTimeout(r, ms))
const EFF = { opus: ['low', 'medium', 'high', 'xhigh', 'max'], sonnet: ['low', 'medium', 'high', 'xhigh', 'max'], haiku: ['low', 'medium'], fable: ['low', 'medium', 'high', 'xhigh', 'max'] }, full = m => 'claude-' + m + '-9'
let mode = arg('--permission-mode') ?? 'default', model = arg('--model'), before = mode === 'plan' ? 'default' : mode, n = 0, noauto = false
const waits = new Map(), ask = (tool_name, input, more = {}) => new Promise(ok => { const id = 'ask-' + ++n; waits.set(id, ok); o({ type: 'control_request', request_id: id, request: { subtype: 'can_use_tool', tool_name, display_name: tool_name, input, tool_use_id: 'tu' + n, ...more } }) })
const status = () => o({ type: 'system', subtype: 'status', status: null, permissionMode: mode, session_id: 'ctl-1' })
const SUG = [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'mkdir x *' }], behavior: 'allow', destination: 'localSettings' }, { type: 'addDirectories', directories: ['C:\\work'], destination: 'session' }, { type: 'setMode', mode: 'acceptEdits', destination: 'session' }]
let chain = Promise.resolve()
readline.createInterface({ input: process.stdin }).on('line', l => { const m = JSON.parse(l)
  if (m.type === 'control_response') { const w = waits.get(m.response.request_id); if (w) { waits.delete(m.response.request_id); w(m.response.response) } return }
  if (m.type === 'control_request') { const r = m.request; let res = {}
    if (r.subtype === 'initialize') res = { commands: [{ name: 'compact', description: 'Free up context' }], models: Object.keys(EFF).map(v => ({ value: v, displayName: v, supportedEffortLevels: EFF[v] })) }
    if (r.subtype === 'set_permission_mode') { mode = r.mode === 'auto' && noauto ? before : r.mode; if (mode !== 'plan') before = mode; res = { mode } }
    if (r.subtype === 'set_model') { model = r.model; res = { model: full(model) } }
    o({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: res } }); if (r.subtype === 'set_permission_mode') status(); return }
  if (m.type !== 'user') return
  chain = chain.then(() => turn(typeof m.message.content === 'string' ? m.message.content : m.message.content.map(x => x.text ?? '').join(''))) }).on('close', () => chain.then(() => process.exit(0)))
async function turn(q) {
  o({ type: 'system', subtype: 'init', session_id: 'ctl-1', model: full(model), permissionMode: mode }); let text
  if (q === 'how were you started') text = JSON.stringify({ args: A, pid: process.pid, mode, model })
  else if (/^plan (please|noauto)$/.test(q)) { noauto = q.endsWith('noauto'); const r = await ask('ExitPlanMode', { plan: '# Plan\n\n1. Write **hello.txt**\n2. Check it reads back' }, { auto_mode_offered: true })
    if (r.behavior === 'allow') { const s = (r.updatedPermissions ?? []).find(p => p.type === 'setMode'); mode = !s || s.mode === 'auto' && noauto ? before : s.mode; status(); text = 'went ahead in ' + mode + ' with ' + JSON.stringify(r.updatedPermissions ?? null) } else text = 'revising: ' + r.message }
  else if (q === 'leave plan') { mode = before; status(); text = 'left plan mode by itself' }
  else if (q === 'run cmd') { const r = await ask('Bash', { command: 'mkdir x', description: 'Make a folder' }, { description: 'Make a folder', decision_reason: 'mkdir is not on your allow list', permission_suggestions: SUG }); text = 'answer ' + JSON.stringify(r) }
  else if (q === 'take your time') { await nap(1500); text = 'took my time' }
  else text = `[${model}] heard: ${q}`
  o({ type: 'assistant', message: { model: full(model), content: [{ type: 'text', text }] } }); o({ type: 'result', subtype: 'success', is_error: false, result: text })
}
