// The helpers in a chat's checklist, with the real engine and a stand-in Claude shaped like the real one (stand-ins/claude-crew.mjs), then crew.mjs on its own.
// A row for each helper the lead sends; in the foreground it ends with its tool result, in the background with Claude Code's task_notification.
// A helper's own todos become its short list; a TodoWrite never wipes the rows; running rows outlive a turn, finished ones go; the lists are capped; never saved.
// ENGINE=<path to engine.mjs> runs it against another copy.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import * as crew from '../app/crew.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ENGINE = process.env.ENGINE || path.join(HERE, '../app/engine.mjs')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'checklist-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data'); fs.mkdirSync(work); fs.mkdirSync(data)
const env = { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude-crew.mjs'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp }
let E, log = [], errs = ''; const ears = new Set()
const start = () => { E = spawn(process.execPath, [ENGINE], { env, stdio: ['pipe', 'pipe', 'pipe'] }); E.stderr.on('data', d => { errs += d }); readline.createInterface({ input: E.stdout }).on('line', l => { const m = JSON.parse(l); if (m.t !== 'snap' && m.t !== 'tok') log.push(m); for (const f of ears) f(m) }) }
const tell = o => E.stdin.write(JSON.stringify(o) + '\n'), nap = ms => new Promise(r => setTimeout(r, ms))
const wait = (f, what, ms = 15000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 600))) }
const metas = id => log.filter(m => m.t === 'chat.meta' && m.chat.id === id).map(m => m.chat), meta = id => metas(id).at(-1), rows = id => meta(id)?.helpers ?? []
const items = id => { const l = []; for (const m of log) if (m.t === 'chat.item' && m.id === id) l[m.i] = m.item; return l }, said = id => items(id).filter(i => i.k === 'text').map(i => i.text)
const J = x => JSON.stringify(x)
// one message, and the end of the turn it starts
const turn = async (id, text, end = m => !m.chat.busy) => { const n = log.length, done = wait(m => m.t === 'chat.meta' && m.chat.id === id && log.indexOf(m) >= n && end(m), 'the end of: ' + text, 20000); tell({ t: 'chat.send', id, text, cwd: work, mode: 'default' }); await done; await nap(120) }
const saidLast = (id, text) => m => !m.chat.busy && said(id).at(-1) === text

try {
  start(); const hello = wait(m => m.t === 'team' && m.models.some(x => x.id === 'claude-opus' && x.ready), 'the team'); tell({ t: 'hello' }); await hello; tell({ t: 'team.lead', id: 'claude-opus' }); await wait(m => m.t === 'team' && m.lead === 'claude-opus', 'Claude leading')

  // ---- a helper in the foreground: a row when it is sent, its own todos under it, done with its report
  { const n = log.length; await turn('f1', 'fg', saidLast('f1', 'The helper found two broken links.')); const seen = log.slice(n).filter(m => m.t === 'chat.meta' && m.chat.id === 'f1').map(m => m.chat.helpers).filter(Boolean)
    const first = seen[0]?.[0], r = rows('f1')[0]
    check('a row appears as soon as the lead sends a helper', seen.length > 0 && first?.s === 'on', J(seen[0]))
    check('it is named by the helper\'s short description', first?.t === 'Check the links', first?.t)
    check('it knows the helper\'s task id from task_started', seen.some(h => /^a-/.test(h[0]?.task ?? '')), J(seen.at(-1)))
    check('the helper\'s own TodoWrite becomes its short list', seen.some(h => J(h[0].sub) === J([{ t: 'Read the notes', s: 'on' }, { t: 'Try each link', s: 'todo' }])), J(seen.map(h => h[0].sub)))
    check('its list follows along as the helper ticks things off', seen.some(h => J(h[0].sub) === J([{ t: 'Read the notes', s: 'done' }, { t: 'Try each link', s: 'on' }])), J(seen.map(h => h[0].sub)))
    check('in the foreground it is working until its report comes', seen.filter(h => h[0].s === 'on').length >= 3, J(seen.map(h => h[0].s)))
    check('its report ends it: done', r?.s === 'done', J(r))
    check('with its own list all done', r?.sub?.every(x => x.s === 'done') && r.sub.length === 2, J(r?.sub))
    check('a foreground helper is not marked as in the background', !r?.bg, J(r))
    check('exactly one row for one helper', rows('f1').length === 1, J(rows('f1')))
    check('the helper\'s card in the chat is as before', items('f1').filter(i => i.k === 'tool' && i.name === 'Agent').length === 1 && items('f1').find(i => i.name === 'Agent').state === 'ok', J(items('f1').map(i => i.k + ':' + i.name + ':' + i.state)))
    check('the plan is left alone when the lead keeps none', meta('f1').todo === undefined, J(meta('f1').todo))
    await turn('f1', 'hello'); check('a new turn clears the finished rows, as a finished plan clears', meta('f1').helpers === undefined, J(meta('f1').helpers)) }

  // ---- a helper that fails
  { await turn('f2', 'fg fail', saidLast('f2', 'The helper failed.')); const r = rows('f2')[0]
    check('a helper whose report is an error shows as failed', r?.s === 'bad', J(r))
    check('and its list keeps where it got to', J(r?.sub) === J([{ t: 'Read the notes', s: 'done' }, { t: 'Try each link', s: 'on' }]), J(r?.sub)) }

  // ---- the lead's own plan: TodoWrite replaces it whole, and never wipes the helper rows
  { const n = log.length; await turn('p1', 'plan', saidLast('p1', 'Planned and helped.')); const ms = log.slice(n).filter(m => m.t === 'chat.meta' && m.chat.id === 'p1').map(m => m.chat)
    const after2 = ms.filter(m => m.todo?.[1]?.s === 'on')
    check('the lead\'s TodoWrite still makes the plan', J(meta('p1').todo?.map(x => x.t)) === J(['Look around', 'Fix it', 'Check it']), J(meta('p1').todo))
    check('a TodoWrite after a helper was sent keeps its row', after2.length > 0 && after2.every(m => m.helpers?.length === 1 && m.helpers[0].t === 'Search the old styles'), J(after2.map(m => m.helpers)))
    check('and the row is still working then', after2.some(m => m.helpers?.[0]?.s === 'on'), J(after2.map(m => m.helpers?.[0]?.s)))
    check('the last TodoWrite keeps it too, now done', rows('p1').length === 1 && rows('p1')[0].s === 'done' && meta('p1').todo?.[2]?.s === 'on', J([meta('p1').todo, rows('p1')]))
    check('plan steps and helper rows stay apart', !meta('p1').todo.some(x => x.t === 'Search the old styles') && !rows('p1').some(x => x.t === 'Look around'), J(meta('p1'))) }

  // ---- a helper's own TaskCreate and TaskUpdate
  { await turn('t1', 'tasks', saidLast('t1', 'Sorted.')); const sub = rows('t1')[0]?.sub
    check('a helper\'s TaskCreate adds to its list', sub?.length === 2, J(sub))
    check('its TaskUpdate finds the task by the number it was given', sub?.[0]?.s === 'done' && sub[0].id === '1', J(sub))
    check('and can rename one and set it working', sub?.[1]?.t === 'Move them into year folders' && sub[1].s === 'on' && sub[1].id === '2', J(sub))
    check('nothing half-made is left in the list', sub?.every(x => !x.by), J(sub)) }

  // ---- the caps
  { await turn('b1', 'big list', saidLast('b1', 'Long job done.')); const sub = rows('b1')[0]?.sub ?? []
    check('a helper\'s own list is capped at 12', sub.length === 12, sub.length)
    check('it keeps the step it is on and those still to come', sub.some(x => x.t === 'Thing 10' && x.s === 'on') && sub.at(-1).t === 'Thing 20', J(sub.map(x => x.t)))
    check('the oldest finished ones make room first', !sub.some(x => x.t === 'Thing 1') && sub[0].s === 'done', J(sub.map(x => x.t + ':' + x.s)))
    await turn('m1', 'many', saidLast('m1', 'Twenty-five small jobs done.')); const r = rows('m1')
    check('at most 20 helper rows', r.length === 20, r.length)
    check('the newest stay, the oldest finished go', r.at(-1)?.t === 'Small job 25' && !r.some(x => x.t === 'Small job 1') && r[0].t === 'Small job 6', J(r.map(x => x.t)))
    check('every row stays short', r.every(x => x.t.length <= 90 && !x.ask && !x.out), J(r[0])) }

  // ---- a helper in the background: launched is not done; it ends when Claude Code says so
  { const n = log.length; await turn('g1', 'bg quick', saidLast('g1', 'launched')); const r = rows('g1')[0]
    check('a background helper still shows working once it is launched', r?.s === 'on' && r.bg === true, J(r))
    check('while its card already reads as launched', items('g1').find(i => i.name === 'Agent')?.state === 'ok', J(items('g1').find(i => i.name === 'Agent')))
    check('the lead resting does not end it', !meta('g1').busy && rows('g1')[0]?.s === 'on', J(meta('g1')))
    await wait(m => m.t === 'chat.meta' && m.chat.id === 'g1' && m.chat.helpers?.[0]?.s === 'done', 'its task_notification', 10000); const ms = log.slice(n).filter(m => m.t === 'chat.meta' && m.chat.id === 'g1').map(m => m.chat)
    check('its own todos after the lead\'s turn still reach its list', ms.some(m => m.helpers?.[0]?.s === 'on' && m.helpers[0].sub?.length === 2), J(ms.map(m => m.helpers?.[0]?.sub)))
    check('task_notification completed marks it done', rows('g1')[0]?.s === 'done', J(rows('g1')))
    await wait(m => m.t === 'chat.meta' && m.chat.id === 'g1' && !m.chat.busy && said('g1').at(-1) === 'finished', 'the woken turn'); await nap(100)
    check('the turn it wakes keeps the row', rows('g1')[0]?.s === 'done' && rows('g1').length === 1, J(rows('g1'))) }

  // ---- background by default, across turns, failure, stop
  { await turn('g2', 'bg hold alpha', saidLast('g2', 'launched alpha')); let r = rows('g2')
    check('a helper Claude Code runs in the background by default is known by is_backgrounded', r[0]?.s === 'on' && r[0].bg === true, J(r))
    await turn('g2', 'hello'); check('a running helper outlives the next turn', rows('g2').length === 1 && rows('g2')[0].s === 'on', J(rows('g2')))
    await turn('g2', 'step alpha'); check('a background helper\'s own todos reach its list during another turn', J(rows('g2')[0]?.sub) === J([{ t: 'Look at the folder', s: 'done' }, { t: 'Report new files', s: 'on' }]), J(rows('g2')[0]))
    await turn('g2', 'bg hold beta'); check('two at once: two rows working', rows('g2').filter(x => x.s === 'on').length === 2, J(rows('g2')))
    await turn('g2', 'finish alpha'); r = rows('g2'); check('completed for one leaves the other working', r.find(x => x.t.includes('alpha'))?.s === 'done' && r.find(x => x.t.includes('beta'))?.s === 'on', J(r))
    await turn('g2', 'hello'); r = rows('g2'); check('a later turn drops the finished one from before and keeps the one still working', r.length === 1 && r[0].t.includes('beta') && r[0].s === 'on', J(r))
    await turn('g2', 'fail beta'); check('task_notification failed shows it failed', rows('g2')[0]?.s === 'bad', J(rows('g2')))
    await turn('g2', 'hello'); check('with nothing left working the rows clear', meta('g2').helpers === undefined, J(meta('g2').helpers)) }
  { await turn('g3', 'bg hold gamma', saidLast('g3', 'launched gamma')); await turn('g3', 'fg', saidLast('g3', 'The helper found two broken links.'))
    await turn('g3', 'hello'); let r = rows('g3')
    check('a turn after keeps what finished in the turn just ended while another still works', r.length === 2 && r.some(x => x.t === 'Check the links' && x.s === 'done') && r.some(x => x.t.includes('gamma') && x.s === 'on'), J(r))
    await turn('g3', 'hello'); r = rows('g3'); check('one more turn and only the working one is left', r.length === 1 && r[0].t.includes('gamma'), J(r))
    const open = wait(m => m.t === 'chat.all' && m.chat.id === 'g3', 'the chat again'); tell({ t: 'chat.open', id: 'g3' }); const a = await open
    check('a screen that reloads gets the rows too', a.chat.helpers?.[0]?.s === 'on' && a.chat.helpers[0].t.includes('gamma'), J(a.chat.helpers))
    const stopped = wait(m => m.t === 'chat.meta' && m.chat.id === 'g3' && m.chat.helpers?.[0]?.s === 'stopped', 'it stopped'); tell({ t: 'chat.task.stop', id: 'g3', task: r[0].task }); await stopped
    check('Stop on one helper: task_notification stopped shows it stopped', rows('g3')[0]?.s === 'stopped', J(rows('g3'))) }

  // ---- Claude Code closes with a helper at work: it stops with it
  { await turn('d1', 'bg hold delta', saidLast('d1', 'launched delta')); const gone = wait(m => m.t === 'chat.meta' && m.chat.id === 'd1' && m.chat.helpers?.[0]?.s === 'stopped', 'it stopped with Claude', 10000); tell({ t: 'chat.send', id: 'd1', text: 'die', cwd: work, mode: 'default' }); await gone
    check('when Claude Code closes, its helpers stop with it', rows('d1')[0]?.s === 'stopped', J(rows('d1'))) }

  // ---- never saved
  { await nap(1500); const saved = JSON.parse(fs.readFileSync(path.join(data, 'chats.json'), 'utf8'))
    check('chats.json leaves the helper rows out', saved.length >= 5 && saved.every(c => !('helpers' in c)), J(saved.map(c => Object.keys(c).includes('helpers'))))
    check('while the plan is still kept', saved.find(c => c.id === 'p1')?.todo?.length === 3, J(saved.find(c => c.id === 'p1')?.todo)) }
  check('the engine said nothing went wrong', !/chat event|TypeError|ReferenceError/.test(errs), errs.slice(-600))
} catch (e) { check('the engine run: ' + e.message, false, J(log.slice(-4))) } finally { E?.kill() }

// ---- crew.mjs on its own
{ const ev = (o, l) => crew.heard(c, o, l), c = { turns: 1 }, p1 = { p: 1 }, p2 = { p: 2 }
  const agent = (id, input = { description: 'Do a thing' }, parent) => ({ type: 'assistant', parent_tool_use_id: parent, message: { content: [{ type: 'tool_use', id, name: 'Agent', input }] } })
  const res = (id, content, more = {}, is_error = false) => ({ type: 'user', ...more, message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } })
  check('unit: an Agent call makes a row and says the rows changed', ev(agent('a1'), p1) === true && c.helpers.length === 1 && c.helpers[0].n === 1, J(c.helpers))
  check('unit: the same call twice makes one row', ev(agent('a1'), p1) === false && c.helpers.length === 1)
  check('unit: no description: the first sentence of what it was asked', crew.what({ prompt: 'Read the file. Then fix it.' }) === 'Read the file.' && crew.what({}) === 'Helping', crew.what({ prompt: 'Read the file. Then fix it.' }))
  check('unit: a long description is cut short', crew.what({ description: 'x'.repeat(200) }).length === 90)
  check('unit: an Agent call made by a helper is one of its steps, not a row', ev(agent('a9', undefined, 'a1'), p1) === false && c.helpers.length === 1, J(c.helpers))
  check('unit: a TodoWrite by the lead is not a helper row', ev({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tw', name: 'TodoWrite', input: { todos: [{ content: 'x', status: 'pending' }] } }] } }) === false && c.helpers.length === 1)
  check('unit: launched, by the tool_use_result status alone', ev(res('a1', 'ok', { tool_use_result: { status: 'async_launched' } })) === true && c.helpers[0].s === 'on' && c.helpers[0].bg, J(c.helpers[0]))
  check('unit: a bash task\'s notification is not a helper\'s', ev({ type: 'system', subtype: 'task_notification', task_id: 'b1', tool_use_id: 'toolu_bash', status: 'completed' }) === false && c.helpers[0].s === 'on')
  check('unit: a notification found by tool_use_id when there was no task_started', ev({ type: 'system', subtype: 'task_notification', task_id: 'zz', tool_use_id: 'a1', status: 'completed' }) === true && c.helpers[0].s === 'done')
  check('unit: the same news twice changes nothing', ev({ type: 'system', subtype: 'task_notification', task_id: 'zz', tool_use_id: 'a1', status: 'completed' }) === false)
  ev(agent('a2', { description: 'Two' }), p1); ev({ type: 'system', subtype: 'task_started', task_id: 'k2', tool_use_id: 'a2', task_type: 'local_agent', is_backgrounded: false })
  check('unit: task_updated killed is stopped', ev({ type: 'system', subtype: 'task_updated', task_id: 'k2', patch: { status: 'killed' } }) === true && c.helpers[1].s === 'stopped', J(c.helpers[1]))
  check('unit: a finished helper sent another message works again (task_started by its task id)', ev({ type: 'system', subtype: 'task_started', task_id: 'k2', tool_use_id: 'toolu_send', task_type: 'local_agent' }) === true && c.helpers[1].s === 'on', J(c.helpers[1]))
  check('unit: a bash task_started is not a helper', ev({ type: 'system', subtype: 'task_started', task_id: 'bb', tool_use_id: 'a1', task_type: 'local_bash' }) === false && c.helpers[0].s === 'done')
  ev(agent('a3', { description: 'Three' }), p1)
  check('unit: an interrupted report is stopped, not failed', ev(res('a3', '[Request interrupted by user for tool use]', {}, true)) === true && c.helpers[2].s === 'stopped', J(c.helpers[2]))
  ev(agent('a4', { description: 'Four' }), p1); check('unit: an error report after Stop is stopped', ev(res('a4', 'Error: gone', {}, true), { stopped: true }) && c.helpers[3].s === 'stopped')
  ev(agent('a5', { description: 'Five' }), p2)
  check('unit: a closing process stops only the helpers it ran', crew.over(c, p1) === true && c.helpers[1].s === 'stopped' && c.helpers[4].s === 'on', J(c.helpers.map(x => x.s)))
  check('unit: closing again changes nothing', crew.over(c, p1) === false)
  c.turns = 2; crew.turn(c); check('unit: a new turn keeps the working ones and those that finished in the turn just ended', c.helpers.length === 5, J(c.helpers.map(x => x.t + ':' + x.s + ':' + x.n)))
  c.turns = 3; crew.turn(c); check('unit: the turn after keeps only the working one', c.helpers.length === 1 && c.helpers[0].t === 'Five', J(c.helpers))
  const team = crew.begin(c, 'Second opinion on the parser '.repeat(9), 'Codex')
  check('unit: a helper from the team gets a row with its name', c.helpers.at(-1) === team && team.by === 'Codex' && team.s === 'on' && team.t.length <= 90, J(team))
  check('unit: and ends once', crew.end(team, 'done') === true && crew.end(team, 'bad') === false && team.s === 'done')
  check('unit: ending nothing is safe', crew.end(undefined, 'done') === false)
  const sub = crew.subNext([], { name: 'TodoWrite', input: { todos: Array.from({ length: 15 }, (_, k) => ({ content: 'T' + k, status: 'pending' })) } })
  check('unit: a long list with nothing done keeps its first 12', sub.length === 12 && sub[0].t === 'T0' && sub[11].t === 'T11', J(sub.map(x => x.t)))
  check('unit: TaskCreate after a list all done starts a fresh one', J(crew.subNext([{ t: 'old', s: 'done' }], { name: 'TaskCreate', id: 'x', input: { subject: 'new' } })) === J([{ t: 'new', s: 'todo', by: 'x' }]))
  check('unit: TaskUpdate deleted takes it off', crew.subNext([{ t: 'a', s: 'todo', id: '3' }], { name: 'TaskUpdate', input: { taskId: 3, status: 'deleted' } }).length === 0)
  const rc = { turns: 0 }; crew.heard(rc, agent('rm', { description: 'In the cloud', isolation: 'remote' }), p1)
  check('unit: a remote task_started does not hold a row open', crew.heard(rc, { type: 'system', subtype: 'task_started', task_id: 'r1', tool_use_id: 'rm', task_type: 'remote_agent', is_backgrounded: true }) === false && !rc.helpers[0].bg, J(rc.helpers))
  check('unit: a remote launch is handed off: done, never left working', crew.heard(rc, res('rm', 'Remote agent launched.', { tool_use_result: { status: 'remote_launched' } })) === true && rc.helpers[0].s === 'done', J(rc.helpers))
  const d = { turns: 0 }; for (let k = 0; k < 22; k++) crew.heard(d, agent('r' + k, { description: 'R' + k }), p1)
  check('unit: all 22 working: the 20 newest stay', d.helpers.length === 20 && d.helpers[0].t === 'R2', J(d.helpers.map(x => x.t))) }

console.log(`\n${good} passed, ${bad} failed`); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(bad ? 1 : 0)
