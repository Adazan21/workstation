// One-off tasks from the home screen: a hidden Tiffany chat that keeps nothing (no record on disk, never in chats.json), sends its answer back once, then is gone.
// A real chat beside it is still kept as before.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ENGINE = process.env.ENGINE || path.join(HERE, '../app/engine.mjs')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oneoff-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data'); fs.mkdirSync(work); fs.mkdirSync(data)
const env = { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp }
const E = spawn(process.execPath, [ENGINE], { env, stdio: ['pipe', 'pipe', 'pipe'] }), log = [], ears = new Set(); let errs = ''
E.stderr.on('data', d => { errs += d }); readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t !== 'snap' && m.t !== 'tok') log.push(m); for (const f of ears) f(m) })
const tell = o => E.stdin.write(JSON.stringify(o) + '\n'), nap = ms => new Promise(r => setTimeout(r, ms))
const wait = (f, what, ms = 15000) => new Promise((ok, no) => { const old = log.find(f); if (old) return ok(old); const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 600))) }
try {
  await nap(1500)
  const id = 'quick-' + crypto.randomUUID()
  tell({ t: 'chat.send', id, text: 'how were you started', cwd: work, mode: 'default', quick: true })
  const m = await wait(x => x.t === 'chat.meta' && x.chat.id === id, 'the task to start')
  check('the screen is told it is a one-off', m.chat.quick === true)
  const d = await wait(x => x.t === 'quick.done' && x.id === id, 'the answer')
  const has = w => d.text.includes(w)
  check('Claude keeps no record of it', has('--no-session-persistence'), d.text)
  check('it is given its brief', has('--append-system-prompt') && d.text.length > 1400 /* the brief is long; the start of the answer is the arguments */, d.text.slice(0, 300))
  check('it gets the desktop tools, as Tiffany', has('--mcp-config'))
  check('it runs on the fast model, thinking little', has('"--model","sonnet"') && has('"--effort","low"'), d.text.slice(0, 400))
  check('the answer says what was asked', d.ask === 'how were you started' && !d.bad, JSON.stringify(d).slice(0, 200))
  await wait(x => x.t === 'chat.gone' && x.id === id, 'the chat to go')
  check('the chat is gone afterwards', true)
  const gone = log.findIndex(x => x.t === 'chat.gone' && x.id === id)
  check('nothing brings it back after it went', !log.slice(gone + 1).some(x => x.t === 'chat.meta' && x.chat.id === id))
  check('the answer is sent once', log.filter(x => x.t === 'quick.done' && x.id === id).length === 1)
  tell({ t: 'chat.send', id, text: 'again', cwd: work, mode: 'default', quick: true }); await nap(800)
  check('the same task id is never reused', !log.slice(gone + 1).some(x => x.t === 'chat.meta' && x.chat.id === id))
  tell({ t: 'chat.send', id: 'not-quick-' + crypto.randomUUID(), text: 'hi', cwd: work, mode: 'default', quick: true }); await nap(500)
  check('a one-off needs a one-off id', !log.some(x => x.t === 'chat.meta' && x.chat.id.startsWith('not-quick-')))
  // a real chat beside it
  const real = crypto.randomUUID(); tell({ t: 'chat.send', id: real, text: 'how were you started', cwd: work, mode: 'default' })
  await wait(x => x.t === 'chat.meta' && x.chat.id === real && !x.chat.busy && x.chat.last, 'the real chat to finish')
  const items = log.filter(x => x.t === 'chat.item' && x.id === real && x.item.k === 'text').map(x => x.item.text).join('')
  check('a real chat keeps the lead model', items.includes('"--model","opus"') && !items.includes('"--effort","low"'), items.slice(0, 400))
  check('a real chat still keeps its record', !items.includes('--no-session-persistence') && !items.includes('one-off task'), items.slice(0, 200))
  check('a real chat sends no one-off answer', !log.some(x => x.t === 'quick.done' && x.id === real))
  await nap(1500)
  const saved = JSON.parse(fs.readFileSync(path.join(data, 'chats.json'), 'utf8'))
  check('chats.json keeps the real chat', saved.some(c => c.id === real))
  check('chats.json never has the one-off', !saved.some(c => c.quick || c.id === id), JSON.stringify(saved.map(c => c.id)))
  // a large task: Tiffany starts a real project and does none of it herself
  const id3 = 'quick-' + crypto.randomUUID(); tell({ t: 'chat.send', id: id3, text: 'start project: build me a snake game', cwd: work, mode: 'default', quick: true })
  const d3 = await wait(x => x.t === 'quick.done' && x.id === id3, 'the project hand-off')
  check('a home-screen task can start a project', /start_project/.test(d3.text) && /Started the project "Test project"/.test(d3.text), d3.text.slice(0, 300))
  const p = await wait(x => x.t === 'chat.meta' && !x.chat.quick && x.chat.title === 'Test project', 'the new project')
  check('the project is a real conversation, not a one-off', !p.chat.quick && !/^quick-/.test(p.chat.id))
  check('the project gets the whole task', log.some(x => x.t === 'chat.item' && x.id === p.chat.id && x.item.k === 'user' && x.item.text === 'build me a snake game'))
  await wait(x => x.t === 'chat.gone' && x.id === id3, 'the hand-off chat to go'); await nap(1500)
  check('the project is kept in chats.json', JSON.parse(fs.readFileSync(path.join(data, 'chats.json'), 'utf8')).some(c => c.id === p.chat.id))
  const real2 = crypto.randomUUID(); tell({ t: 'chat.send', id: real2, text: 'start project: nope', cwd: work, mode: 'default' })
  await wait(x => x.t === 'chat.meta' && x.chat.id === real2 && !x.chat.busy && x.chat.last, 'a real chat trying it')
  const t2 = log.filter(x => x.t === 'chat.item' && x.id === real2 && x.item.k === 'text').map(x => x.item.text).join('')
  check('only home-screen tasks have start_project', !/start_project/.test(t2.split('|')[0]) && !/Started the project/.test(t2), t2.slice(0, 300))
  // stopped half-way: still cleared away, and says so
  const id2 = 'quick-' + crypto.randomUUID(); tell({ t: 'chat.send', id: id2, text: 'how were you started', cwd: work, mode: 'default', quick: true }); tell({ t: 'chat.stop', id: id2 })
  const d2 = await wait(x => x.t === 'quick.done' && x.id === id2, 'a stopped task to end'); await wait(x => x.t === 'chat.gone' && x.id === id2, 'a stopped task to go')
  check('a stopped task is also cleared away', true, d2.text)
} catch (e) { check('ran to the end', false, e.message + '\n' + errs.slice(-800)) }
E.kill(); console.log(`\n${good} passed, ${bad} failed`); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(bad ? 1 : 0)
