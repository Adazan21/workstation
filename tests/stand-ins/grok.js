// Stand-in for Grok Build: whoami, and ACP over stdio (initialize, session, prompt, permission).
const fs = require('node:fs'), path = require('node:path'), readline = require('node:readline')
const A = process.argv.slice(2), out = x => process.stdout.write(JSON.stringify(x) + '\n')
if (A[0] === 'whoami') { console.log(JSON.stringify({ status: 'authenticated', isAuthenticated: true })); process.exit(0) }
if (A[0] === 'login') process.exit(0)
const auto = A.includes('--always-approve'), perm = A.includes('--permission-mode') ? A[A.indexOf('--permission-mode') + 1] : 'default', model = A.includes('--model') ? A[A.indexOf('--model') + 1] : 'grok-4.7'
let cwd = process.cwd(), session = 'grok-1', resumed = false, team = false, wait = null, hold = null
const reply = (id, result) => out({ jsonrpc: '2.0', id, result }), fail = (id, message) => out({ jsonrpc: '2.0', id, error: { code: -32000, message } })
const note = (method, params) => out({ jsonrpc: '2.0', method, params })
const ask = params => new Promise(ok => { wait = ok; out({ jsonrpc: '2.0', id: 90, method: 'session/request_permission', params }) })
readline.createInterface({ input: process.stdin }).on('line', async line => {
  let m; try { m = JSON.parse(line) } catch { return }
  if (m.id != null && !m.method) { if (wait) { const w = wait; wait = null; w(m) } return }
  if (m.method === 'initialize') return reply(m.id, { protocolVersion: 1, agentCapabilities: {} })
  if (m.method === 'authenticate') return reply(m.id, {})
  if (m.method === 'session/new') { cwd = m.params?.cwd || cwd; team = !!(m.params?.mcpServers ?? []).length; session = 'grok-1'; return reply(m.id, { sessionId: session }) }
  if (m.method === 'session/resume') { if (m.params?.sessionId !== 'grok-1') return fail(m.id, 'unknown session'); cwd = m.params?.cwd || cwd; team = !!(m.params?.mcpServers ?? []).length; session = m.params.sessionId; resumed = true; return reply(m.id, { sessionId: session }) }
  if (m.method === 'session/set_mode' || m.method === 'session/set_config_option') return reply(m.id, {})
  if (m.method === 'session/cancel') { if (hold) { clearTimeout(hold.t); const id = hold.id; hold = null; reply(id, { stopReason: 'cancelled' }) } return }
  if (m.method !== 'session/prompt') return fail(m.id, 'unknown method')
  const text = (m.params?.prompt ?? []).map(p => p.text ?? '').join('')
  const answer = async () => {
    if (/fail please/.test(text)) return fail(m.id, 'usage limit reached')
    const file = path.join(cwd, 'g.txt')
    if (/slow plan|plan please|stack please/.test(text)) {
      const todos = (a, b) => ({ type: 'Todo', TodosUpdated: { todos: [{ content: 'Read the notes', status: a }, { content: 'Fix the file', status: b }] } })
      const plan = (id, status, list) => { note('session/update', { sessionId: session, update: { sessionUpdate: 'tool_call', toolCallId: id, kind: 'other', title: 'todo_write', rawInput: { todos: list }, _meta: { 'x.ai/tool': { name: 'todo_write', kind: 'plan', label: 'Plan', input: { todos: list } } }, status: 'pending' } }); note('session/update', { sessionId: session, update: { sessionUpdate: 'tool_call_update', toolCallId: id, status: 'completed', rawOutput: todos(status[0], status[1]) } }) }
      plan('p1', ['in_progress', 'pending'], [{ content: 'Read the notes', status: 'in_progress' }, { content: 'Fix the file', status: 'pending' }])
      note('session/update', { sessionId: session, update: { sessionUpdate: 'tool_call', toolCallId: 'r1', kind: 'read', title: 'read_file', rawInput: { path: path.join(cwd, 'a.txt') }, _meta: { 'x.ai/tool': { name: 'read_file', kind: 'read', input: { path: path.join(cwd, 'a.txt') } } }, status: 'pending' } })
      note('session/update', { sessionId: session, update: { sessionUpdate: 'tool_call_update', toolCallId: 'r1', status: 'completed', rawOutput: 'apple' } })
      note('session/update', { sessionId: session, update: { sessionUpdate: 'tool_call', toolCallId: 'g1', kind: 'search', title: 'grep', rawInput: { pattern: 'apple' }, _meta: { 'x.ai/tool': { name: 'grep', kind: 'search', input: { pattern: 'apple' } } }, status: 'pending' } })
      note('session/update', { sessionId: session, update: { sessionUpdate: 'tool_call_update', toolCallId: 'g1', status: 'completed', rawOutput: 'a.txt:1:apple' } })
      if (/slow plan/.test(text)) await new Promise(r => setTimeout(r, 2200))
      plan('p2', ['completed', 'completed'], [{ content: 'Read the notes', status: 'completed' }, { content: 'Fix the file', status: 'completed' }])
    } else if (/write please/.test(text)) {
      const call = { toolCallId: 't1', kind: 'edit', title: 'Write g.txt', rawInput: { variant: 'Write', file_path: file, content: 'ok' }, _meta: { 'x.ai/tool': { name: 'write', kind: 'write', label: 'Write', input: { path: file } } } }
      note('session/update', { sessionId: session, update: { sessionUpdate: 'tool_call', ...call, status: 'pending' } })
      let yes = auto
      if (!auto) { const ans = await ask({ sessionId: session, toolCall: call, options: [{ optionId: 'allow-edits-session', name: 'Yes, for this session', kind: 'allow_always' }, { optionId: 'allow-once', name: 'Yes', kind: 'allow_once' }, { optionId: 'reject-once', name: 'No', kind: 'reject_once' }] }); yes = ans?.result?.outcome?.optionId === 'allow-once' || ans?.result?.outcome?.optionId === 'allow-edits-session' }
      if (yes) { fs.writeFileSync(file, 'ok'); note('session/update', { sessionId: session, update: { sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'completed', rawOutput: 'wrote g.txt' } }) }
      else note('session/update', { sessionId: session, update: { sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'failed', rawOutput: 'The user said no to this.' } })
    } else {
      note('session/update', { sessionId: session, update: { sessionUpdate: 'tool_call', toolCallId: 't0', kind: 'read', title: 'Read a.txt', rawInput: { path: path.join(cwd, 'a.txt') }, _meta: { 'x.ai/tool': { name: 'read', kind: 'read', label: 'Read', input: { path: path.join(cwd, 'a.txt') } } }, status: 'pending' } })
      note('session/update', { sessionId: session, update: { sessionUpdate: 'tool_call_update', toolCallId: 't0', status: 'completed', rawOutput: 'apple' } })
    }
    const said = `grok(${model}${perm && perm !== 'default' ? ' ' + perm : ''}${auto ? ' auto' : ''}${resumed ? ' resumed ' + session : ''}${team ? ' team' : ''}) heard: ${text}`
    note('session/update', { sessionId: session, update: { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'hm' } } })
    note('session/update', { sessionId: session, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: said.slice(0, 12) } } })
    note('session/update', { sessionId: session, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: said.slice(12) } } })
    reply(m.id, { stopReason: 'end_turn' })
  }
  if (/slow/.test(text)) { hold = { id: m.id, t: setTimeout(() => { hold = null; answer() }, /long/.test(text) ? 20000 : 1800) }; return }
  return answer()
}).on('close', () => process.exit(0))
