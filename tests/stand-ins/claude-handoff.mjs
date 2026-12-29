// Stand-in for Claude Code for the Fresh chat test (handoff-test.mjs). Queues as claude-queue.mjs does (a message sent while it works waits, is taken
// in at the next tool step or as a turn of its own, and cancel_async_message withdraws one still waiting), and also:
// side_question answers on the side and never joins the conversation; "fill N" reports N% of a 200,000 token memory; "compact me" sums up first;
// "edit <path>" edits a file; "plan" keeps a checklist; "ask old: <q>" (and "ask old twice: <q>") calls ask_previous_chat through the real bridge.
// A session's flags live in its id, so they hold when it is resumed: "noside" (side questions fail), "emptyside" (they come back empty).
// Started with --no-session-persistence it is the small model: a prompt with TIDYOK gets a proper handoff note back, anything else a plain echo.
// HANDOFF_LOG=<folder>: each session writes what it heard there, one JSON line each: { k: 'user' | 'side', text }.
// HANDOFF_RECORDS=1: each answer is also written to the session's record under %USERPROFILE%\.claude\projects, as Claude Code does: 3,000 tokens read and 1,000 + 37 × (its length mod 50) written.
import readline from 'node:readline'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
const A = process.argv.slice(2), arg = n => A[A.indexOf(n) + 1], has = n => A.includes(n), o = x => process.stdout.write(JSON.stringify(x) + '\n'), nap = ms => new Promise(r => setTimeout(r, ms))
const words = m => typeof m.message.content === 'string' ? m.message.content : m.message.content.filter(x => x.type === 'text').map(x => x.text).join('')

// ---- the small model: one answer, then gone
if (has('--no-session-persistence')) {
  readline.createInterface({ input: process.stdin }).on('line', l => { const m = JSON.parse(l); if (m.type !== 'user') return; const q = words(m)
    const text = /TIDYOK/.test(q) ? '## Goal\n\nShip the tidy settings page.\n\n## Done\n\n- Moved the buttons\n\n## Next steps\n\n1. Check the narrow layout\n\nKey sk-ant-api03-TIDYSECRETabcdefghijklmnop' : 'heard: ' + q.slice(0, 80)
    o({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } }); o({ type: 'result', subtype: 'success', is_error: false, result: text, total_cost_usd: 0.001, usage: { output_tokens: 40 } }) }).on('close', () => process.exit(0))
} else {
  let session = has('--resume') ? arg('--resume') : null, turn = null; const queue = [], log = (k, text) => { const d = process.env.HANDOFF_LOG; if (d && session) try { fs.appendFileSync(path.join(d, session + '.jsonl'), JSON.stringify({ k, text }) + '\n') } catch {} }
  const life = (u, state) => o({ type: 'command_lifecycle', command_uuid: u, state, uuid: crypto.randomUUID(), session_id: session })
  const echo = m => o({ type: 'user', message: { role: 'user', content: m.message.content }, session_id: session, parent_tool_use_id: null, uuid: m.uuid, isReplay: true })
  const mcp = has('--mcp-config') && JSON.parse(arg('--mcp-config')).mcpServers.team
  /* the team tools, as Claude Code reaches them: through the bridge, over MCP */
  async function askOld(qs) { const p = spawn(mcp.command, mcp.args), L = readline.createInterface({ input: p.stdout })[Symbol.asyncIterator](); let id = 0; const call = async (method, params) => { p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n'); return JSON.parse((await L.next()).value) }
    await call('initialize', { protocolVersion: '2025-06-18' }); const t = await call('tools/list'), tool = t.result.tools.find(x => x.name === 'ask_previous_chat'), out = []
    for (const question of qs) { const r = await call('tools/call', { name: 'ask_previous_chat', arguments: { question } }); out.push({ bad: !!r.result?.isError, text: r.result?.content?.[0]?.text ?? r.error?.message }) }
    p.stdin.end(); return { listed: !!tool, about: tool?.description ?? '', out } }
  /* a record as Claude Code keeps one: its folder named after the project (a made-up one: the token count leaves out anything under a temp folder), the first message, then each answer with what it used */
  const CWD = 'C:\\handoff-records\\work', file = () => { const d = path.join(process.env.USERPROFILE, '.claude', 'projects', CWD.replace(/[^A-Za-z0-9]/g, '-')); fs.mkdirSync(d, { recursive: true }); return path.join(d, session + '.jsonl') }
  const record = (text, first) => { if (!process.env.HANDOFF_RECORDS || !session) return; const f = file(); if (!fs.existsSync(f)) fs.appendFileSync(f, JSON.stringify({ type: 'user', sessionId: session, cwd: CWD, timestamp: new Date().toISOString(), message: { role: 'user', content: first } }) + '\n'); fs.appendFileSync(f, JSON.stringify({ type: 'assistant', sessionId: session, cwd: CWD, timestamp: new Date().toISOString(), message: { id: 'msg_' + crypto.randomUUID(), role: 'assistant', model: 'claude-opus-4-5', content: [{ type: 'text', text }], usage: { input_tokens: 3000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1000 + 37 * (text.length % 50) } } }) + '\n') }
  const pause = ms => new Promise(r => { if (turn.stopped) return r(true); const t = setTimeout(() => { turn.wake = null; r(false) }, ms); turn.wake = () => { clearTimeout(t); turn.wake = null; r(true) } })
  async function run(first) {
    turn = { taken: [first] }; life(first.uuid, 'started'); const q = words(first)
    if (!session) session = (/noside/.test(q) ? 'noside-' : /emptyside/.test(q) ? 'emptyside-' : 'hs-') + crypto.randomUUID().slice(0, 8)
    o({ type: 'system', subtype: 'init', session_id: session, model: arg('--model'), permissionMode: arg('--permission-mode') }); echo(first); log('user', q)
    const intake = () => { while (queue.length) { const m = queue.shift(); turn.taken.push(m); echo(m); life(m.uuid, 'started'); log('user', words(m)) } }
    const step = async (id, name, input, ms) => { o({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }); const cut = await pause(ms); o({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: cut ? 'stopped' : 'fine', is_error: cut }] } }); return cut }
    let text = null, used = 1000
    if (/^slow/.test(q)) { if (await step('t1', 'Bash', { command: 'sleep 2', description: 'Wait a moment' }, /long/.test(q) ? 20000 : 1500)) return end(true); intake() }
    if (/compact me/.test(q)) o({ type: 'system', subtype: 'compact_boundary', session_id: session, compact_metadata: { trigger: 'auto', pre_tokens: 180000 } })
    const f = /fill (\d+)/.exec(q); if (f) used = Math.round(+f[1] / 100 * 200000)
    const e = /edit (.+?\.txt)/.exec(q); if (e) { o({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'e1', name: 'Edit', input: { file_path: e[1], old_string: 'a\nb', new_string: 'a\nc\nd' } }] } }); o({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'e1', content: 'ok' }] } }) }
    if (/\bplan\b/.test(q)) o({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'p1', name: 'TodoWrite', input: { todos: [{ content: 'Move the buttons', status: 'completed' }, { content: 'Fix the narrow layout', status: 'in_progress' }, { content: 'Write the tests', status: 'pending' }] } }] } })
    const a = /^ask old( twice)?: (.*)$/.exec(q); if (a && mcp) { o({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a1', name: 'mcp__team__ask_previous_chat', input: { question: a[2] } }] } }); const r = await askOld(a[1] ? [a[2], a[2] + ' again'] : [a[2]]); o({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'a1', content: 'done' }] } }); text = JSON.stringify(r) }
    if (q === 'how were you started') text = JSON.stringify({ args: A, session })
    if (turn.stopped) return end(true)
    text ??= 'heard: ' + turn.taken.map(words).join(' + '); o({ type: 'assistant', message: { model: 'claude-opus-9', content: [{ type: 'text', text }], usage: { input_tokens: used - 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 200 } } }); record(text, q); end(false, text)
  }
  function end(stopped, text) { const t = turn; turn = null; o({ type: 'result', subtype: stopped ? 'error_during_execution' : 'success', is_error: stopped, result: text ?? '', modelUsage: { 'claude-opus-9': { contextWindow: 200000 } } }); for (const m of t.taken) life(m.uuid, stopped ? 'cancelled' : 'completed'); if (queue.length) run(queue.shift()) }
  const answer = (m, response = {}) => o({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } })
  const NOTE = s => `# Handoff\n\n## Goal\n\nTidy the settings page (session ${s}).\n\n## Done\n\n- Moved the buttons\n\n## Decisions and preferences\n\n- Keep the old colours. The test key is sk-ant-api03-SIDESECRETabcdefghijklmnop and password: hunter22\n\n## Next steps\n\n1. Check the narrow layout`
  readline.createInterface({ input: process.stdin }).on('line', async l => { const m = JSON.parse(l), r = m.request ?? {}
    if (m.type === 'control_request') {
      if (r.subtype === 'initialize') return answer(m, { commands: [], models: [{ value: 'opus', supportedEffortLevels: ['low', 'medium', 'high'] }] })
      if (r.subtype === 'side_question') { log('side', r.question); if (/^noside/.test(session ?? '')) return o({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: 'side questions are not available' } }); await nap(150); if (/^emptyside/.test(session ?? '')) return answer(m, { response: '' })
        return answer(m, { response: /^Write a handoff note/.test(r.question) ? NOTE(session) : `answer from ${session}: the port is 8774` }) }
      if (r.subtype === 'rename_session') { log('rename', r.title); if (process.env.HANDOFF_RECORDS && session) fs.appendFileSync(file(), JSON.stringify({ type: 'custom-title', customTitle: r.title, sessionId: session }) + '\n'); return answer(m) }
      if (r.subtype === 'cancel_async_message') { const n = queue.findIndex(x => x.uuid === r.message_uuid); if (n >= 0) { queue.splice(n, 1); life(r.message_uuid, 'cancelled') } return answer(m, { cancelled: n >= 0, message_uuid: r.message_uuid }) }
      if (r.subtype === 'interrupt') { const gone = r.cancel_queued ? queue.splice(0) : []; for (const x of gone) life(x.uuid, 'cancelled'); answer(m, { still_queued: queue.map(x => x.uuid) }); if (turn) { turn.stopped = true; turn.wake?.() } return }
      return answer(m)
    }
    if (m.type !== 'user') return; life(m.uuid, 'queued'); if (turn) queue.push(m); else run(m)
  }).on('close', () => setInterval(() => { if (!turn && !queue.length) process.exit(0) }, 50))
}
