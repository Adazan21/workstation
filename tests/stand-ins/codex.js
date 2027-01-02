// Stand-in for Codex: login, a small app server, and the older exec JSON lines.
const a = process.argv.slice(2), o = x => console.log(JSON.stringify(x)); if (a[0] === 'login') process.exit(0)
if (a.includes('app-server')) {
  const readline = require('node:readline'), team = a.some(x => String(x).startsWith('mcp_servers.team.command'))
  let sandbox = 'read-only', thread = 'th-1', resumed = false, hold = null
  const reply = (id, result) => o({ jsonrpc: '2.0', id, result })
  readline.createInterface({ input: process.stdin }).on('line', l => {
    let m; try { m = JSON.parse(l) } catch { return }
    if (m.method === 'initialize') return reply(m.id, { protocolVersion: 1 })
    if (m.method === 'initialized') return
    if (m.method === 'thread/start') { sandbox = m.params?.sandbox ?? sandbox; thread = 'th-1'; resumed = false; return reply(m.id, { thread: { id: thread } }) }
    if (m.method === 'thread/resume') { sandbox = m.params?.sandbox ?? sandbox; thread = m.params?.threadId ?? thread; resumed = true; return reply(m.id, { thread: { id: thread } }) }
    if (m.method === 'turn/interrupt') { if (hold) { clearTimeout(hold); hold = null; o({ jsonrpc: '2.0', method: 'turn/completed', params: { turn: { id: 'turn-1', status: 'interrupted' } } }) } return reply(m.id, {}) }
    if (m.method !== 'turn/start') { if (m.id != null && m.method) o({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'unknown' } }); return }
    const text = (m.params?.input ?? []).map(x => x.text ?? '').join('')
    reply(m.id, { turn: { id: 'turn-1' } })
    const finish = () => {
      if (/fail please/.test(text)) return o({ jsonrpc: '2.0', method: 'turn/completed', params: { turn: { id: 'turn-1', status: 'failed', error: { message: 'usage limit reached' } } } })
      o({ jsonrpc: '2.0', method: 'item/started', params: { item: { id: 'i1', type: 'commandExecution', command: 'ls', status: 'inProgress' } } })
      o({ jsonrpc: '2.0', method: 'item/completed', params: { item: { id: 'i1', type: 'commandExecution', command: 'ls', status: 'completed', exitCode: 0, aggregatedOutput: 'a.txt' } } })
      o({ jsonrpc: '2.0', method: 'item/completed', params: { item: { id: 'i2', type: 'agentMessage', text: `codex(${sandbox}${resumed ? ' resumed ' + thread : ''}${team ? ' team' : ''}) heard: ${text}` } } })
      o({ jsonrpc: '2.0', method: 'turn/completed', params: { turn: { id: 'turn-1', status: 'completed' } } })
    }
    if (/slow/.test(text)) { hold = setTimeout(() => { hold = null; finish() }, /long/.test(text) ? 20000 : 1800); return }
    finish()
  })
  return
}
let p = ''; process.stdin.on('data', d => { p += d }).on('end', () => { const s = a[a.indexOf('-s') + 1], re = a.includes('resume') ? a[a.indexOf('resume') + 1] : ''
  if (/fail please/.test(p)) { o({ type: 'turn.failed', error: { message: 'usage limit reached' } }); process.exit(1) }
  o({ type: 'thread.started', thread_id: 'th-1' }); o({ type: 'item.started', item: { id: 'i1', type: 'command_execution', command: 'ls', status: 'in_progress' } }); o({ type: 'item.completed', item: { id: 'i1', type: 'command_execution', command: 'ls', status: 'completed', exit_code: 0, aggregated_output: 'a.txt' } }); o({ type: 'item.completed', item: { id: 'i2', type: 'agent_message', text: `codex(${s}${re ? ' resumed ' + re : ''}${a.some(x => x.startsWith('mcp_servers.team.command')) ? ' team' : ''}) heard: ${p}` } }); o({ type: 'turn.completed', usage: {} }) })
