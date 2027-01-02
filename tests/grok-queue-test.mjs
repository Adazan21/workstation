// Messages sent while Grok or Codex works wait, then go as the next turn. Real engine, temp data, stand-ins.
//   node tests/grok-queue-test.mjs
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-queue-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data')
fs.mkdirSync(work); fs.mkdirSync(data); fs.writeFileSync(path.join(work, 'a.txt'), 'apple\n')
fs.mkdirSync(path.join(tmp, 'npm/node_modules/@openai/codex/bin'), { recursive: true }); fs.copyFileSync(path.join(HERE, 'stand-ins/codex.js'), path.join(tmp, 'npm/node_modules/@openai/codex/bin/codex.js'))
const E = spawn(process.execPath, [path.join(HERE, '../app/engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_GROK: path.join(HERE, 'stand-ins/grok.js'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
const log = [], ears = new Set(); let errs = ''
E.stderr.on('data', d => { errs += d })
readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t !== 'snap' && m.t !== 'tok') log.push(m); for (const f of ears) f(m) })
const tell = o => E.stdin.write(JSON.stringify(o) + '\n'), nap = ms => new Promise(r => setTimeout(r, ms))
const wait = (f, what, ms = 20000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 600))) }
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', THUMB = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
const send = (id, text, more = {}) => tell({ t: 'chat.send', id, text, cwd: work, mode: 'default', ...more })
const items = id => { const l = []; for (const m of log) if (m.t === 'chat.item' && m.id === id) l[m.i] = m.item; return l }
const metaOf = id => log.filter(m => m.t === 'chat.meta' && m.chat.id === id).at(-1)?.chat
const said = id => items(id).filter(i => i.k === 'text').map(i => i.text).join('\n'), you = id => items(id).filter(i => i.k === 'user').map(i => i.text)
const busy = id => wait(m => m.t === 'chat.meta' && m.chat.id === id && m.chat.busy, id + ' busy')
const queued = (id, text) => wait(m => m.t === 'chat.meta' && m.chat.id === id && m.chat.queue?.some(q => q.text === text), text + ' waiting')
const idle = id => wait(m => m.t === 'chat.meta' && m.chat.id === id && !m.chat.busy && !m.chat.queue, 'the end of ' + id, 25000)
try {
  const hello = wait(m => m.t === 'team' && m.models.find(x => x.id === 'grok')?.ready && m.models.find(x => x.id === 'codex')?.ready, 'the team'); tell({ t: 'hello' }); await hello

  { const w = busy('g1'); send('g1', 'slow one', { model: 'grok' }); await w; const q = queued('g1', 'also two'); send('g1', 'also two'); await q
    check('a message sent while Grok works waits, and is not in the chat yet', !you('g1').includes('also two') && metaOf('g1').busy, JSON.stringify(you('g1')))
    check('Grok is not told it is still answering', !log.some(m => m.t === 'toast' && /still answering/.test(m.text)), JSON.stringify(log.filter(m => m.t === 'toast')))
    const landed = wait(m => m.t === 'chat.item' && m.id === 'g1' && m.item.k === 'user' && m.item.text === 'also two', 'it landing'); await landed; await idle('g1')
    check('once the first turn ends, the waiting message joins the chat', you('g1').includes('slow one') && you('g1').includes('also two'), JSON.stringify(you('g1')))
    check('and Grok answered both, in order', /heard: slow one/.test(said('g1')) && /heard: also two/.test(said('g1')) && said('g1').indexOf('heard: slow one') < said('g1').indexOf('heard: also two'), said('g1'))
    check('nothing is left waiting', !metaOf('g1').queue && !metaOf('g1').busy, JSON.stringify(metaOf('g1'))) }

  { const w = busy('g2'); send('g2', 'slow three', { model: 'grok' }); await w; const q = queued('g2', 'take me back'); send('g2', 'take me back', { pics: [{ type: 'image/png', data: PNG, thumb: THUMB }] }); const m = await q
    check('a waiting message shows its small pictures', JSON.stringify(m.chat.queue[0].pics) === JSON.stringify([THUMB]), JSON.stringify(m.chat.queue))
    const back = wait(x => x.t === 'chat.takeback' && x.id === 'g2', 'it coming back'); tell({ t: 'chat.unsend', id: 'g2', u: m.chat.queue[0].u }); const b = await back
    check('taken back, the words come back to the box', b.text === 'take me back', JSON.stringify(b))
    check('with the whole pictures, not just the small ones', b.pics?.[0]?.data === PNG && b.pics[0].type === 'image/png' && b.had === 1, JSON.stringify(b.pics?.map(p => p.type)))
    await idle('g2'); check('Grok never read it, and it never joined the chat', /heard: slow three/.test(said('g2')) && !/take me back/.test(said('g2')) && !you('g2').includes('take me back'), said('g2') + ' ' + JSON.stringify(you('g2'))) }

  { const w = busy('g3'); send('g3', 'slow long four', { model: 'grok' }); await w; const q = queued('g3', 'after stop'); send('g3', 'after stop'); await q
    const back = wait(x => x.t === 'chat.takeback' && x.id === 'g3', 'it coming back'); tell({ t: 'chat.stop', id: 'g3' }); const b = await back; await idle('g3'); await nap(400)
    check('Stop gives a waiting message back to the box', b.text === 'after stop', JSON.stringify(b))
    check('and nothing runs after the Stop', !/after stop/.test(said('g3')) && !you('g3').includes('after stop') && !metaOf('g3').busy, said('g3') + JSON.stringify(you('g3'))) }

  { const w = busy('x1'); send('x1', 'slow five', { model: 'codex' }); await w; const q = queued('x1', 'also six'); send('x1', 'also six'); await q
    check('a message sent while Codex works waits too', !you('x1').includes('also six'), JSON.stringify(you('x1')))
    await wait(m => m.t === 'chat.item' && m.id === 'x1' && m.item.k === 'user' && m.item.text === 'also six', 'Codex taking it'); await idle('x1')
    check('and Codex answered both', /heard: slow five/.test(said('x1')) && /heard: also six/.test(said('x1')), said('x1')) }
} catch (e) { check(e.message, false, JSON.stringify(log.slice(-8)) + errs.slice(-400)) }
if (/TypeError|ReferenceError|SyntaxError/.test(errs)) check('the engine wrote no errors', false, errs)
E.stdin.end(); await new Promise(ok => { E.on('exit', ok); setTimeout(ok, 4000) }); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) } catch {}
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
