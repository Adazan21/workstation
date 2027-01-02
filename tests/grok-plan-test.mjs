// Grok's todo_write becomes the chat checklist, and tool sums name the file. Real engine, temp data, stand-in Grok.
//   node tests/grok-plan-test.mjs
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-plan-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data')
fs.mkdirSync(work); fs.mkdirSync(data); fs.writeFileSync(path.join(work, 'a.txt'), 'apple\n')
const E = spawn(process.execPath, [path.join(HERE, '../app/engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_GROK: path.join(HERE, 'stand-ins/grok.js'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
const log = [], ears = new Set(); let errs = ''
E.stderr.on('data', d => { errs += d })
readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t !== 'snap' && m.t !== 'tok') log.push(m); for (const f of ears) f(m) })
const tell = o => E.stdin.write(JSON.stringify(o) + '\n'), nap = ms => new Promise(r => setTimeout(r, ms))
const wait = (f, what, ms = 20000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what + ' ' + errs.slice(-300))) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 600))) }
const items = id => { const l = []; for (const m of log) if (m.t === 'chat.item' && m.id === id) l[m.i] = m.item; return l }
const metas = id => log.filter(m => m.t === 'chat.meta' && m.chat.id === id).map(m => m.chat)
const metaOf = id => metas(id).at(-1)
try {
  const hello = wait(m => m.t === 'team' && m.models.find(x => x.id === 'grok')?.ready, 'Grok'); tell({ t: 'hello' }); await hello
  const sawPlan = wait(m => m.t === 'chat.meta' && m.chat.id === 'p1' && m.chat.todo?.[0]?.s === 'on', 'the checklist while it works')
  tell({ t: 'chat.send', id: 'p1', text: 'slow plan', cwd: work, mode: 'auto', model: 'grok' })
  const mid = await sawPlan
  check('Grok\'s todo_write fills the checklist', mid.chat.todo?.[0]?.t === 'Read the notes' && mid.chat.todo[0].s === 'on' && mid.chat.todo[1].s === 'todo', JSON.stringify(mid.chat.todo))
  check('the checklist belongs to this turn', mid.chat.todoTurn === mid.chat.turns, JSON.stringify({ todoTurn: mid.chat.todoTurn, turns: mid.chat.turns }))
  await wait(m => m.t === 'chat.meta' && m.chat.id === 'p1' && !m.chat.busy, 'the end of the plan', 25000)
  const done = metaOf('p1'), tools = items('p1').filter(i => i.k === 'tool')
  check('finishing the tasks marks them done', done.todo?.every(x => x.s === 'done') && done.todo.length === 2, JSON.stringify(done.todo))
  check('todo_write is a Plan row, not an Edit', tools.some(i => i.name === 'Plan') && !tools.some(i => i.sum === 'todo_write'), JSON.stringify(tools.map(i => i.name + ':' + i.sum)))
  check('a read names the file', tools.some(i => i.name === 'Read' && i.sum === 'a.txt'), JSON.stringify(tools.filter(i => i.name === 'Read')))
  check('a search names the pattern', tools.some(i => i.name === 'Search' && i.sum === 'apple'), JSON.stringify(tools.filter(i => i.name === 'Search')))
} catch (e) { check(e.message, false, errs.slice(-400)) }
E.stdin.end(); await nap(300); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) } catch {}
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
