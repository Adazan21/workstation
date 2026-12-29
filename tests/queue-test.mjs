// Messages sent while Claude works, and helpers at work, with the real engine and a stand-in Claude that queues as the real one does (stand-ins/claude-queue.mjs).
// A waiting message joins the chat only when Claude takes it in; it can be taken back, words and pictures; Stop gives it back; it is never left stuck.
// A helper's own steps go into its card, kept short, and one helper can be stopped on its own.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ENGINE = process.env.ENGINE || path.join(HERE, '../app/engine.mjs')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'queue-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data'); fs.mkdirSync(work); fs.mkdirSync(data)
const env = { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude-queue.mjs'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp }
let E, log = [], ears = new Set(), errs = ''
const start = () => { E = spawn(process.execPath, [ENGINE], { env, stdio: ['pipe', 'pipe', 'pipe'] }); log = []; E.stderr.on('data', d => { errs += d }); readline.createInterface({ input: E.stdout }).on('line', l => { const m = JSON.parse(l); if (m.t !== 'snap' && m.t !== 'tok') log.push(m); for (const f of ears) f(m) }) }
const tell = o => E.stdin.write(JSON.stringify(o) + '\n'), nap = ms => new Promise(r => setTimeout(r, ms))
const wait = (f, what, ms = 15000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 600))) }
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', THUMB = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
const send = (id, text, more = {}) => tell({ t: 'chat.send', id, text, cwd: work, mode: 'default', ...more })
const items = id => { const l = []; for (const m of log) if (m.t === 'chat.item' && m.id === id) l[m.i] = m.item; return l }
const metaOf = id => log.filter(m => m.t === 'chat.meta' && m.chat.id === id).at(-1)?.chat
const idle = id => wait(m => m.t === 'chat.meta' && m.chat.id === id && !m.chat.busy && !m.chat.queue, 'the end of ' + id, 20000)
const working = id => wait(m => m.t === 'chat.item' && m.id === id && m.item.k === 'tool' && m.item.state === 'run' && m.item.name === 'Bash', 'Claude at work in ' + id)
const queued = (id, text) => wait(m => m.t === 'chat.meta' && m.chat.id === id && m.chat.queue?.some(q => q.text === text), text + ' waiting')
const said = id => items(id).filter(i => i.k === 'text').map(i => i.text).join('\n'), you = id => items(id).filter(i => i.k === 'user').map(i => i.text)
try {
  start(); const hello = wait(m => m.t === 'team' && m.models.some(x => x.id === 'claude-opus' && x.ready), 'the team'); tell({ t: 'hello' }); await hello; tell({ t: 'team.lead', id: 'claude-opus' }); await wait(m => m.t === 'team' && m.lead === 'claude-opus', 'Claude leading')

  // ---- sent while Claude works: it waits, then joins the chat where Claude read it
  { let w = working('q1'); send('q1', 'slow one'); await w; const q = queued('q1', 'also two'); send('q1', 'also two'); await q
    check('a message sent while Claude works waits, and is not in the chat yet', !you('q1').includes('also two'), JSON.stringify(you('q1')))
    const open = wait(m => m.t === 'chat.all' && m.chat.id === 'q1', 'the chat again'); tell({ t: 'chat.open', id: 'q1' }); const a = await open; check('a screen that reloads sees it still waiting', a.chat.queue?.[0]?.text === 'also two' && !a.items.some(i => i.text === 'also two'), JSON.stringify(a.chat.queue))
    const landed = wait(m => m.t === 'chat.item' && m.id === 'q1' && m.item.k === 'user' && m.item.text === 'also two', 'it landing'); const l = await landed; await idle('q1')
    const it = items('q1'), bash = it.findIndex(i => i.k === 'tool' && i.name === 'Bash')
    check('once Claude takes it in, it joins the chat after the step Claude was on', l.i > bash && it[l.i].u, JSON.stringify(it.map(i => i.k + ':' + (i.text ?? i.name))))
    check('and Claude read both', said('q1') === 'heard: slow one + also two', said('q1'))
    check('nothing is left waiting', !metaOf('q1').queue && !metaOf('q1').busy, JSON.stringify(metaOf('q1'))) }

  // ---- take back: its words and pictures go back to the box, and Claude never sees it
  { const w = working('q2'); send('q2', 'slow three'); await w; const q = queued('q2', 'take me back'); send('q2', 'take me back', { pics: [{ type: 'image/png', data: PNG, thumb: THUMB }] }); const m = await q
    check('a waiting message shows its small pictures', JSON.stringify(m.chat.queue[0].pics) === JSON.stringify([THUMB]), JSON.stringify(m.chat.queue))
    const back = wait(x => x.t === 'chat.takeback' && x.id === 'q2', 'it coming back'); tell({ t: 'chat.unsend', id: 'q2', u: m.chat.queue[0].u }); const b = await back
    check('taken back, the words come back to the box', b.text === 'take me back', JSON.stringify(b))
    check('with the whole pictures, not just the small ones', b.pics?.[0]?.data === PNG && b.pics[0].type === 'image/png' && b.had === 1, JSON.stringify(b.pics?.map(p => p.type)))
    await idle('q2'); check('Claude never read it, and it never joined the chat', said('q2') === 'heard: slow three' && !you('q2').includes('take me back'), said('q2') + ' ' + JSON.stringify(you('q2')))
    tell({ t: 'chat.unsend', id: 'q2', u: m.chat.queue[0].u }); await nap(300); check('taking back twice does nothing', !log.slice(-5).some(x => x.t === 'chat.takeback'), JSON.stringify(log.slice(-3))) }

  // ---- read already: it cannot be taken back, so it stays put
  { const w = working('q3'); send('q3', 'slow four'); await w; const done = idle('q3'); const q = queued('q3', 'too late'); send('q3', 'too late'); const m = await q; await wait(x => x.t === 'chat.item' && x.id === 'q3' && x.item.text === 'too late', 'it landing')
    tell({ t: 'chat.unsend', id: 'q3', u: m.chat.queue[0].u }); await nap(300); check('a message Claude already read stays put', you('q3').includes('too late') && !log.some(x => x.t === 'chat.takeback' && x.id === 'q3'), JSON.stringify(you('q3'))); await done }

  // ---- Stop: what waits comes back to the box, and nothing runs after the Stop
  { const w = working('q4'); send('q4', 'slow long five'); await w; const q = queued('q4', 'after stop'); send('q4', 'after stop'); await q
    const back = wait(x => x.t === 'chat.takeback' && x.id === 'q4', 'it coming back'); tell({ t: 'chat.stop', id: 'q4' }); const b = await back; await idle('q4'); await nap(600)
    check('Stop gives a waiting message back to the box', b.text === 'after stop', JSON.stringify(b))
    check('and nothing runs after the Stop', !said('q4').includes('after stop') && !you('q4').includes('after stop') && !metaOf('q4').busy, said('q4') + JSON.stringify(you('q4'))) }

  // ---- Claude ends first: never stuck, it waits as not sent and can still be taken back
  { const w = working('q5'); send('q5', 'slow die six'); await w; const q = queued('q5', 'orphan'); send('q5', 'orphan'); const m = await q
    const lost = await wait(x => x.t === 'chat.meta' && x.chat.id === 'q5' && x.chat.queue?.[0]?.lost && !x.chat.busy, 'it marked not sent')
    check('if Claude ends before reading it, it is marked not sent, not left waiting', lost.chat.queue.length === 1 && lost.chat.queue[0].text === 'orphan')
    const back = wait(x => x.t === 'chat.takeback' && x.id === 'q5', 'it coming back'); tell({ t: 'chat.unsend', id: 'q5', u: m.chat.queue[0].u }); check('and it can still be taken back', (await back).text === 'orphan')
    await wait(x => x.t === 'chat.meta' && x.chat.id === 'q5' && !x.chat.queue, 'the queue gone') }

  // ---- a helper's card: its steps, what it says, kept short and shown at most a few times a second
  { const ag = () => items('h1').find(i => i.k === 'tool' && i.name === 'Agent'), subs = []; ears.add(m => { if (m.t === 'chat.sub' && m.id === 'h1') subs.push(m.text) })
    const n0 = log.length; send('h1', 'helper go'); await idle('h1'); const i = ag(), shown = log.slice(n0).filter(m => m.t === 'chat.item' && m.id === 'h1' && m.item.name === 'Agent').length
    check('a helper\'s steps go into its card, one short line each', i?.steps?.length === 6 && i.stepsN === 6 && i.steps.map(s => s.n).join() === 'Read,Grep,WebFetch,WebFetch,Bash,Bash' && i.steps[1].s === 'https?://' && i.steps[4].s === 'Check one more link', JSON.stringify(i?.steps))
    check('each with how it went, and a failed one says why', i.steps.filter(s => s.st === 'ok').length === 5 && i.steps[3].st === 'bad' && /404/.test(i.steps[3].e) && i.steps.every(s => !s.id), JSON.stringify(i.steps))
    check('what the helper says is kept, and its words stream to the card as it writes', i.said === 'Reading the notes first, then trying each link.' && subs.some(t => /^Reading the notes/.test(t)) && subs.at(-1) === '', JSON.stringify([i.said, subs]))
    check('its card knows the helper\'s task, so it can be stopped on its own', /^task-/.test(i.task), i.task)
    check('the card is redrawn a few times, not once per step', shown >= 2 && shown < 13, shown)
    check('and its report and the lead\'s answer still come back', i.state === 'ok' && /Two links are broken/.test(i.out) && said('h1') === 'The helper found two broken links.', JSON.stringify([i.state, i.out, said('h1')]))
    check('the chat carries on as before: one step of its own for the helper', items('h1').filter(i => i.k === 'tool').length === 1, JSON.stringify(items('h1').map(i => i.k + ':' + i.name))) }

  // ---- Stop on one helper: just that helper stops, and the lead carries on
  { const ready = wait(m => m.t === 'chat.item' && m.id === 'h2' && m.item.name === 'Agent' && m.item.task && m.item.steps?.some(s => s.s === 'Wait for a slow site'), 'the helper waiting on a slow site'); send('h2', 'helper long'); const m = await ready
    tell({ t: 'chat.task.stop', id: 'h2', task: m.item.task }); await idle('h2'); const i = items('h2').find(i => i.name === 'Agent')
    check('Stop on a helper stops just that helper', i.state === 'stopped' && i.steps.at(-1).st === 'stopped' && !i.steps.at(-1).e, JSON.stringify([i.state, i.steps.at(-1)]))
    check('and the lead carries on to its answer', said('h2') === 'The helper was stopped before it finished.' && !log.some(x => x.t === 'chat.item' && x.id === 'h2' && x.item.k === 'err'), said('h2')) }

  // ---- a busy helper: only its last 40 steps are kept, each one short, so chats.json stays small
  { send('h3', 'helper many'); await idle('h3'); const i = items('h3').find(i => i.name === 'Agent')
    check('only the last 40 steps are kept, and it knows how many there were', i.steps.length === 40 && i.stepsN === 53 && i.steps.at(-1).s === 'Wait for a slow site', JSON.stringify([i.steps.length, i.stepsN]))
    await nap(1200); const kept = JSON.parse(fs.readFileSync(path.join(data, 'chats.json'), 'utf8')).find(c => c.id === 'h3').items.find(i => i.name === 'Agent')
    check('and saved that way, each step under 100 letters', kept.steps.length === 40 && kept.steps.every(s => s.s.length <= 100) && JSON.stringify(kept.steps).length < 7000, JSON.stringify(kept.steps).length) }

  // ---- the desktop closes while a message waits: when it starts again, the message waits as not sent
  { const w = working('q6'); send('q6', 'slow long seven'); await w; const q = queued('q6', 'over a restart'); send('q6', 'over a restart'); await q; await nap(1200)
    E.stdin.end(); await new Promise(ok => { E.on('exit', ok); setTimeout(ok, 5000) }); start(); const h = wait(m => m.t === 'engine', 'hello again'); tell({ t: 'hello' }); const c = (await h).chats.find(c => c.id === 'q6')
    check('a message waiting when the desktop closed is not sent, and waits to be taken back', c?.queue?.length === 1 && c.queue[0].text === 'over a restart' && c.queue[0].lost === true && !c.busy, JSON.stringify(c?.queue))
    const back = wait(x => x.t === 'chat.takeback' && x.id === 'q6', 'it coming back'); tell({ t: 'chat.unsend', id: 'q6', u: c.queue[0].u }); check('and comes back to the box when you take it', (await back).text === 'over a restart') }
} catch (e) { check(e.message, false, JSON.stringify(log.slice(-6))) }
if (/TypeError|ReferenceError|SyntaxError/.test(errs)) check('the engine wrote no errors', false, errs)
E.stdin.end(); await new Promise(ok => { E.on('exit', ok); setTimeout(ok, 4000) }); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
