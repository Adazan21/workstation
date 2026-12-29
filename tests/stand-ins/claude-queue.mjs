// Stand-in for Claude Code that queues as the real one does (checked against claude 2.1.353 with --replay-user-messages and haiku):
// a message is 'queued' at once, and is echoed and 'started' only when a turn takes it in: at the running turn's next tool step, or as a turn of its own.
// cancel_async_message withdraws one still waiting; interrupt with cancel_queued cancels what waits; a foreground helper is a task that stop_task stops on its own.
// "slow ..." runs one tool step, "helper ..." sends a helper (long, many), "... die" ends the process mid-step.
import readline from 'node:readline'
import crypto from 'node:crypto'
const A = process.argv.slice(2), arg = n => A[A.indexOf(n) + 1], o = x => process.stdout.write(JSON.stringify(x) + '\n'), nap = ms => new Promise(r => setTimeout(r, ms))
const session = 'q-' + crypto.randomUUID(), queue = [], words = m => typeof m.message.content === 'string' ? m.message.content : m.message.content.filter(x => x.type === 'text').map(x => x.text).join('')
const life = (u, state) => o({ type: 'command_lifecycle', command_uuid: u, state, uuid: crypto.randomUUID(), session_id: session })
const echo = m => o({ type: 'user', message: { role: 'user', content: m.message.content }, session_id: session, parent_tool_use_id: null, uuid: m.uuid, isReplay: true })
let turn = null
// waits; true when the turn (or, inside a helper, the helper) was stopped first
const pause = (ms, helper) => new Promise(r => { if (turn.stopped || helper && turn.helperStopped) return r(true); const t = setTimeout(() => done(false), ms), done = v => { clearTimeout(t); turn.wake = null; r(v) }; turn.wake = h => { if (!h || helper) done(true) } })
async function run(first) {
  turn = { taken: [first] }; life(first.uuid, 'started'); o({ type: 'system', subtype: 'init', session_id: session, model: arg('--model') }); echo(first)
  const q = words(first), intake = () => { while (queue.length) { const m = queue.shift(); turn.taken.push(m); echo(m); life(m.uuid, 'started') } }
  const step = async (id, name, input, ms) => { o({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }); if (/die/.test(q)) { await nap(900); process.exit(3) } const cut = await pause(ms); o({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: cut ? 'stopped' : 'fine', is_error: cut }] } }); return cut }
  let text
  if (/^slow/.test(q)) { if (await step('t1', 'Bash', { command: 'sleep 2', description: 'Wait a moment' }, /long/.test(q) ? 20000 : 1500)) return end(true); intake() }
  else if (/^helper/.test(q)) {
    const ag = 'ag-' + crypto.randomUUID().slice(0, 8), sub = x => o({ ...x, parent_tool_use_id: ag }); turn.task = 'task-' + crypto.randomUUID().slice(0, 8)
    o({ type: 'assistant', message: { content: [{ type: 'tool_use', id: ag, name: 'Agent', input: { description: 'Check the links', subagent_type: 'general-purpose', prompt: 'Look at every link in the notes and say which are broken.' } }] } })
    o({ type: 'system', subtype: 'task_started', task_id: turn.task, tool_use_id: ag, description: 'Check the links', task_type: 'local_agent', is_backgrounded: false })
    sub({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Look at every link in the notes and say which are broken.' }] } })
    for (const w of ['Reading the notes ', 'first, then ', 'trying each link.']) { sub({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: w } } }); await nap(40) }
    sub({ type: 'assistant', message: { content: [{ type: 'text', text: 'Reading the notes first, then trying each link.' }] } })
    const hstep = async (id, name, input, ms, bad) => { sub({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }); const cut = await pause(ms, true); sub({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: cut ? 'stopped' : bad ? 'Error: that page is gone (404)' : 'ok', is_error: cut || !!bad }] } }); return cut }
    const plan = [['Read', { file_path: 'C:\\notes\\links.md' }], ['Grep', { pattern: 'https?://' }], ['WebFetch', { url: 'https://example.com/a' }], ['WebFetch', { url: 'https://example.com/gone' }, true], ['Bash', { command: 'curl -I https://example.com/b', description: 'Check one more link' }]]
    if (/many/.test(q)) for (let k = 0; k < 47; k++) plan.push(['Read', { file_path: 'C:\\notes\\page-' + k + '-' + 'x'.repeat(200) + '.md' }])
    let cut = false, k = 0; for (const [n, input, bad] of plan) if (!cut) cut = await hstep('s' + ++k, n, input, /many/.test(q) ? 5 : 90, bad)
    if (!cut) cut = await hstep('s' + ++k, 'Bash', { command: 'sleep 30', description: 'Wait for a slow site' }, /long/.test(q) ? 20000 : 200)
    o({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: ag, content: cut ? '[Request interrupted by user for tool use]' : 'Two links are broken: /gone and /old.', is_error: cut }] } })
    if (turn.stopped) return end(true); text = cut ? 'The helper was stopped before it finished.' : 'The helper found two broken links.'
  }
  if (turn.stopped) return end(true)
  text ??= 'heard: ' + turn.taken.map(words).join(' + '); o({ type: 'assistant', message: { content: [{ type: 'text', text }] } }); end(false, text)
}
function end(stopped, text) { const t = turn; turn = null; o({ type: 'result', subtype: stopped ? 'error_during_execution' : 'success', is_error: stopped, result: text ?? '' }); for (const m of t.taken) life(m.uuid, stopped ? 'cancelled' : 'completed'); if (queue.length) run(queue.shift()) /* what still waits runs as a turn of its own */ }
const answer = (m, response = {}) => o({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } })
readline.createInterface({ input: process.stdin }).on('line', l => { const m = JSON.parse(l), r = m.request ?? {}
  if (m.type === 'control_request') {
    if (r.subtype === 'cancel_async_message') { const n = queue.findIndex(x => x.uuid === r.message_uuid); if (n >= 0) { queue.splice(n, 1); life(r.message_uuid, 'cancelled') } return answer(m, { cancelled: n >= 0, message_uuid: r.message_uuid }) }
    if (r.subtype === 'interrupt') { const gone = r.cancel_queued ? queue.splice(0) : []; for (const x of gone) life(x.uuid, 'cancelled'); answer(m, { still_queued: queue.map(x => x.uuid), ...(r.cancel_queued ? { cancelled: gone.map(x => x.uuid) } : {}) }); if (turn) { turn.stopped = true; turn.wake?.() } return }
    if (r.subtype === 'stop_task') { if (turn?.task === r.task_id && !turn.helperStopped) { turn.helperStopped = true; o({ type: 'system', subtype: 'task_updated', task_id: r.task_id, patch: { status: 'killed' } }); o({ type: 'system', subtype: 'task_notification', task_id: r.task_id, status: 'stopped' }); turn.wake?.(true) } return answer(m) }
    return answer(m)
  }
  if (m.type !== 'user') return; life(m.uuid, 'queued'); if (turn) queue.push(m); else run(m)
}).on('close', () => setInterval(() => { if (!turn && !queue.length) process.exit(0) }, 50))
