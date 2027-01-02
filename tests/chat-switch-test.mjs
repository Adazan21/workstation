// A chat can start on Claude, Codex or Grok, switch to another of those, and be deleted. Real engine, temp data, stand-ins.
//   node tests/chat-switch-test.mjs
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-switch-')), work = path.join(tmp, 'work'), data = path.join(tmp, 'data')
fs.mkdirSync(work); fs.mkdirSync(data)
fs.mkdirSync(path.join(tmp, 'npm/node_modules/@openai/codex/bin'), { recursive: true }); fs.copyFileSync(path.join(HERE, 'stand-ins/codex.js'), path.join(tmp, 'npm/node_modules/@openai/codex/bin/codex.js'))
const E = spawn(process.execPath, [path.join(HERE, '../app/engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_GROK: path.join(HERE, 'stand-ins/grok.js'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
const log = [], ears = new Set(); E.stderr.on('data', d => { if (!/ExperimentalWarning|--trace-warnings/.test(d)) console.log('engine:', String(d).slice(0, 400)) })
readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t !== 'snap' && m.t !== 'tok') log.push(m); for (const f of ears) f(m) })
const tell = o => E.stdin.write(JSON.stringify(o) + '\n')
const wait = (f, what, ms = 15000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
const nap = ms => new Promise(r => setTimeout(r, ms))
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 500))) }
const meta = id => log.filter(m => m.t === 'chat.meta' && m.chat.id === id).at(-1)?.chat
const said = id => log.filter(m => m.t === 'chat.item' && m.id === id && m.item.k === 'text').map(m => m.item.text).join('\n')
const lastSaid = id => log.filter(m => m.t === 'chat.item' && m.id === id && m.item.k === 'text').at(-1)?.item.text ?? ''
const turn = async (id, text, model) => { const done = wait(m => m.t === 'chat.meta' && m.chat.id === id && !m.chat.busy, 'the end of: ' + text); tell({ t: 'chat.send', id, text, cwd: work, mode: 'default', ...(model ? { model } : {}) }); await done }
const pick = async (id, model) => { const sw = wait(m => m.t === 'chat.model' && m.id === id, 'the switch to ' + model), mt = wait(m => m.t === 'chat.meta' && m.chat.id === id && m.chat.chosen === model, 'the pick on ' + id); tell({ t: 'chat.model', id, model }); const s = await sw; await mt; return s }
try {
  const first = wait(m => m.t === 'team' && m.models.find(x => x.id === 'claude-opus')?.ready && m.models.find(x => x.id === 'codex')?.ready && m.models.find(x => x.id === 'grok')?.ready, 'the team'); tell({ t: 'hello' }); await first
  check('Claude, Codex and Grok are ready', true)

  await turn('g1', 'hello from grok', 'grok')
  check('a new chat can start on Grok', meta('g1')?.chosen === 'grok' && meta('g1')?.lead === 'grok' && /grok\(/.test(said('g1')), JSON.stringify([meta('g1'), said('g1')]))

  await turn('x1', 'hello from codex', 'codex')
  check('a new chat can start on Codex', meta('x1')?.chosen === 'codex' && /codex\(/.test(said('x1')), JSON.stringify([meta('x1'), said('x1')]))

  await turn('c1', 'hello from claude')
  check('a chat with no model named starts on the lead', /\[opus\] heard: hello from claude/.test(said('c1')), said('c1'))

  let s = await pick('c1', 'grok')
  check('dropping a Claude chat onto Grok picks Grok for the next message', s.now === false && meta('c1').chosen === 'grok' && meta('c1').lead === 'grok', JSON.stringify([s, meta('c1')]))
  await turn('c1', 'now grok')
  check('the next message is answered by Grok', /grok\(/.test(lastSaid('c1')) && /now grok/.test(lastSaid('c1')), lastSaid('c1'))

  s = await pick('g1', 'codex')
  check('a Grok chat can switch to Codex', meta('g1').chosen === 'codex', JSON.stringify([s, meta('g1')]))
  await turn('g1', 'now codex')
  check('the next message is answered by Codex', /codex\(/.test(lastSaid('g1')) && /now codex/.test(lastSaid('g1')), lastSaid('g1'))

  s = await pick('x1', 'claude-opus')
  check('a Codex chat can switch to Claude', meta('x1').chosen === 'claude-opus', JSON.stringify([s, meta('x1')]))
  await turn('x1', 'now claude')
  check('the next message is answered by Claude', /\[opus\]/.test(lastSaid('x1')) && /now claude/.test(lastSaid('x1')), lastSaid('x1'))

  const busy = turn('c1', 'fail please'); await wait(m => m.t === 'chat.meta' && m.chat.id === 'c1' && m.chat.busy, 'c1 busy').catch(() => {})
  tell({ t: 'chat.model', id: 'c1', model: 'codex' }); await nap(200)
  check('a busy chat is not switched', meta('c1').chosen === 'grok', JSON.stringify(meta('c1')))
  await busy.catch(() => {}); await wait(m => m.t === 'chat.meta' && m.chat.id === 'c1' && !m.chat.busy, 'c1 idle').catch(() => {})

  tell({ t: 'chat.model', id: 'c1', model: 'lm-nothing' }); tell({ t: 'chat.model', id: 'nope', model: 'grok' }); await nap(300)
  check('unknown models, and chats that are not there, are ignored', meta('c1').chosen === 'grok')

  const gone = wait(m => m.t === 'chat.gone' && m.id === 'x1', 'delete')
  tell({ t: 'chat.forget', id: 'x1' }); await gone; await nap(1000)
  check('Delete removes the chat from this desktop', !JSON.parse(fs.readFileSync(path.join(data, 'chats.json'), 'utf8')).some(c => c.id === 'x1'))
} catch (e) { check(e.message, false, JSON.stringify(log.slice(-8))) }
E.kill(); console.log(`\n${good} passed, ${bad} failed`); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} process.exit(bad ? 1 : 0)
