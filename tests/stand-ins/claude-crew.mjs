// Stand-in for Claude Code for the checklist test: helpers the lead sends, shaped like the real one (checked against claude 2.1.353 with haiku).
// A helper is an Agent tool_use, then system/task_started (task_type local_agent, is_backgrounded), its own events with parent_tool_use_id, and its tool_result.
// In the foreground the tool_result is its report. In the background it comes at once ("Async agent launched successfully"), the lead's turn ends, the helper
// works on, and its end is told by task_updated and task_notification (completed, failed or stopped), then background_tasks_changed, then a woken turn.
// Messages: "fg", "fg fail", "plan", "tasks", "big list", "many", "bg quick", "bg hold <name>", "step <name>", "finish <name>", "fail <name>", "die", anything else.
import readline from 'node:readline'
import crypto from 'node:crypto'
const A = process.argv.slice(2), arg = n => A[A.indexOf(n) + 1], o = x => process.stdout.write(JSON.stringify(x) + '\n'), nap = ms => new Promise(r => setTimeout(r, ms))
const session = 'crew-' + crypto.randomUUID(), held = new Map() /* name -> a background helper still at work */, id = p => p + '-' + crypto.randomUUID().slice(0, 8)
const say = text => o({ type: 'assistant', message: { model: 'claude-test', content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: session })
const use = (tid, name, input, parent = null) => o({ type: 'assistant', message: { content: [{ type: 'tool_use', id: tid, name, input }] }, parent_tool_use_id: parent, session_id: session })
const result = (tid, content, parent = null, is_error = false, more = {}) => o({ type: 'user', message: { role: 'user', content: [{ tool_use_id: tid, type: 'tool_result', content, is_error }] }, parent_tool_use_id: parent, session_id: session, ...more })
const todos = (ag, list) => { const t = id('tw'); use(t, 'TodoWrite', { todos: list.map(([content, status]) => ({ content, status, activeForm: content })) }, ag); result(t, 'Todos have been modified successfully.', ag) }
const listed = () => o({ type: 'system', subtype: 'background_tasks_changed', tasks: [...held.values()].map(h => ({ task_id: h.task, task_type: 'local_agent', description: h.what, start_time: h.at })), session_id: session })
function send(what, prompt, bg, input = {}) { /* a helper sent by the lead: its call and its task */
  const ag = id('toolu'), task = id('a'); use(ag, 'Agent', { description: what, subagent_type: 'general-purpose', prompt, ...input })
  o({ type: 'system', subtype: 'task_started', task_id: task, run_id: id('run'), tool_use_id: ag, description: what, subagent_type: 'general-purpose', is_backgrounded: bg, spawn_depth: 1, task_type: 'local_agent', prompt, session_id: session })
  return { ag, task, what, at: Date.now() } }
const launched = h => result(h.ag, [{ type: 'text', text: `Async agent launched successfully. (This tool result is internal metadata.)\nagentId: ${h.task} (internal ID)\nThe agent is working in the background.` }])
function ended(h, status) { held.delete(h.name); o({ type: 'system', subtype: 'task_updated', task_id: h.task, patch: { status: status === 'stopped' ? 'killed' : status, end_time: Date.now() }, session_id: session }); o({ type: 'system', subtype: 'task_notification', task_id: h.task, tool_use_id: h.ag, status, output_file: '', summary: h.what, session_id: session }); listed() }
const woken = text => { o({ type: 'system', subtype: 'init', session_id: session, model: arg('--model') }); say(text); o({ type: 'result', subtype: 'success', is_error: false, result: text, session_id: session }) }
let chain = Promise.resolve()
async function turn(q) {
  o({ type: 'system', subtype: 'init', session_id: session, model: arg('--model') }); let text = 'heard: ' + q, after = null
  if (q === 'fg' || q === 'fg fail') { const h = send('Check the links', 'Look at every link in the notes and say which are broken.', false, { run_in_background: false })
    todos(h.ag, [['Read the notes', 'in_progress'], ['Try each link', 'pending']]); await nap(150); todos(h.ag, [['Read the notes', 'completed'], ['Try each link', 'in_progress']]); await nap(150)
    if (q === 'fg fail') { result(h.ag, 'Error: the helper could not reach the notes folder', null, true); text = 'The helper failed.' } else { todos(h.ag, [['Read the notes', 'completed'], ['Try each link', 'completed']]); result(h.ag, 'Two links are broken.'); text = 'The helper found two broken links.' } }
  else if (q === 'plan') { const tw = id('tw'); use(tw, 'TodoWrite', { todos: [{ content: 'Look around', status: 'in_progress' }, { content: 'Fix it', status: 'pending' }, { content: 'Check it', status: 'pending' }] }); result(tw, 'ok')
    const h = send('Search the old styles', 'Find every old CSS rule.', false); await nap(150)
    const tw2 = id('tw'); use(tw2, 'TodoWrite', { todos: [{ content: 'Look around', status: 'completed' }, { content: 'Fix it', status: 'in_progress' }, { content: 'Check it', status: 'pending' }] }); result(tw2, 'ok'); await nap(150)
    result(h.ag, 'Found three.'); const tw3 = id('tw'); use(tw3, 'TodoWrite', { todos: [{ content: 'Look around', status: 'completed' }, { content: 'Fix it', status: 'completed' }, { content: 'Check it', status: 'in_progress' }] }); result(tw3, 'ok'); text = 'Planned and helped.' }
  else if (q === 'tasks') { const h = send('Sort the photos', 'Sort the photos by year.', false), c1 = id('tc'), c2 = id('tc')
    use(c1, 'TaskCreate', { subject: 'List the photos', description: 'x' }, h.ag); result(c1, 'Task #1 created successfully: List the photos', h.ag)
    use(c2, 'TaskCreate', { subject: 'Move them by year', description: 'x' }, h.ag); result(c2, 'Task #2 created successfully: Move them by year', h.ag); await nap(150)
    const u1 = id('tu'); use(u1, 'TaskUpdate', { taskId: '1', status: 'completed' }, h.ag); result(u1, 'Updated task #1 status', h.ag)
    const u2 = id('tu'); use(u2, 'TaskUpdate', { taskId: '2', status: 'in_progress', subject: 'Move them into year folders' }, h.ag); result(u2, 'Updated task #2', h.ag); await nap(150)
    result(h.ag, 'Sorted.'); text = 'Sorted.' }
  else if (q === 'big list') { const h = send('A long job', 'Do twenty things.', false); todos(h.ag, Array.from({ length: 20 }, (_, k) => ['Thing ' + (k + 1), k < 9 ? 'completed' : k === 9 ? 'in_progress' : 'pending'])); await nap(150); result(h.ag, 'Done all twenty.'); text = 'Long job done.' }
  else if (q === 'many') { for (let k = 1; k <= 25; k++) { const h = send('Small job ' + k, 'Do small job ' + k + '.', false); result(h.ag, 'done ' + k) } text = 'Twenty-five small jobs done.' }
  else if (q === 'bg quick') { const h = { ...send('Count the words', 'Count the words in the book.', true, { run_in_background: true }), name: 'quick' }; held.set('quick', h); listed(); launched(h); text = 'launched'
    after = async () => { await nap(500); todos(h.ag, [['Open the book', 'completed'], ['Count', 'in_progress']]); await nap(200); ended(h, 'completed'); woken('finished') } }
  else if (/^bg hold \w+$/.test(q)) { const name = q.split(' ')[2], h = { ...send('Watch the ' + name + ' folder', 'Watch the ' + name + ' folder for new files and report them.', true), name }; held.set(name, h); listed(); launched(h); text = 'launched ' + name } /* no run_in_background: background is the default */
  else if (/^step \w+$/.test(q)) { const h = held.get(q.split(' ')[1]); if (h) todos(h.ag, [['Look at the folder', 'completed'], ['Report new files', 'in_progress']]); text = 'stepped' }
  else if (/^(finish|fail) \w+$/.test(q)) { const [how, name] = q.split(' '), h = held.get(name); if (h) ended(h, how === 'finish' ? 'completed' : 'failed'); text = how + 'ed ' + name }
  else if (q === 'die') { say('going'); await nap(200); process.exit(3) }
  say(text); o({ type: 'result', subtype: 'success', is_error: false, result: text, session_id: session })
  if (after) chain = chain.then(after)
}
readline.createInterface({ input: process.stdin }).on('line', l => { const m = JSON.parse(l), r = m.request ?? {}
  if (m.type === 'control_request') { if (r.subtype === 'stop_task') { const h = [...held.values()].find(h => h.task === r.task_id); if (h) ended(h, 'stopped') } return o({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {} } }) }
  if (m.type !== 'user') return; const q = typeof m.message.content === 'string' ? m.message.content : m.message.content.map(x => x.text ?? '').join('')
  chain = chain.then(() => turn(q)) }).on('close', () => setInterval(() => { if (!held.size) chain.then(() => process.exit(0)) }, 50))
