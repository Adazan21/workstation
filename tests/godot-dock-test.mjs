// Tiffany's dock inside Godot, against a fake plugin: no Godot is started. The fake keeps an inbox like the real plugin does;
// godot.mjs must poll it only while linked, hand each prompt to ask(), and push the streamed reply back. node tests/godot-dock-test.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import { godot } from '../app/studio/godot.mjs'

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'godot-dock-test-')), dir = path.join(data, 'Game'), token = 'tok-dock'
fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'project.godot'), 'config_version=5\n\n[application]\n\nconfig/name="Game"\n')
const exe = path.join(data, 'Godot_v4.8-stable_win64.exe'); fs.writeFileSync(exe, '')
const LINKS = path.join(data, 'studio', 'godot'), linkFile = path.join(LINKS, 'link-' + crypto.createHash('sha1').update(path.resolve(dir).toLowerCase()).digest('hex').slice(0, 12) + '.json')
const got = [], socks = new Set(); let box = []
const server = net.createServer(s => { socks.add(s); s.on('close', () => socks.delete(s)); s.on('error', () => {}); let b = ''; s.setEncoding('utf8'); s.on('data', d => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const q = JSON.parse(b.slice(0, i)); b = b.slice(i + 1); if (q.token !== token) { s.destroy(); continue } got.push(q); const r = q.cmd === 'hello' ? { ok: true, version: '4.8-fake', pid: process.pid } : q.cmd === 'inbox' ? { ok: true, items: box.splice(0) } : { ok: true }; s.write(JSON.stringify({ id: q.id, ...r }) + '\n') } }) })
await new Promise(r => server.listen(0, '127.0.0.1', r))
const writeLink = () => { fs.mkdirSync(LINKS, { recursive: true }); fs.writeFileSync(linkFile, JSON.stringify({ port: server.address().port, token, pid: process.pid, project: dir })) }
const wait = ms => new Promise(r => setTimeout(r, ms)), count = cmd => got.filter(q => q.cmd === cmd).length
const until = async (f, ms = 3000) => { const t = Date.now() + ms; while (!f()) { if (Date.now() > t) throw Error('timed out waiting'); await wait(20) } }
const seen = [], asks = [], opened = []
let script = async (text, up) => { up({ text: 'On it', steps: [{ label: 'Adding a jump', state: 'run' }] }); for (let i = 0; i < 25; i++) { up({ text: 'On it ' + i, steps: [{ label: 'Adding a jump', state: 'run' }] }); await wait(4) } await wait(60); up({ text: 'The player jumps with Space.', steps: [{ label: 'Adding a jump', state: 'ok' }, { label: 'Tried a double jump', state: 'bad' }, { label: 'odd', state: 'weird' }], done: true }) }
const ask = (text, up) => { asks.push(text); return script(text, up) }
const g = godot({ data, exe, say: m => seen.push(m), spawn: () => { throw Error('must not start Godot') }, ask, openChat: () => opened.push(1), pollMs: 100, relinkMs: 300 })
let n = 0; const ok = (name, f) => f().then(() => { n++; console.log('ok  ', name) }, e => { console.log('FAIL', name, '\n', e); process.exitCode = 1 })

await ok('not linked: nothing is polled', async () => { await wait(700); assert.equal(got.length, 0); assert.equal(g.state(), null) })
await ok('linked: the inbox is polled about every pollMs, with the token', async () => {
  writeLink(); await g.open(dir); const a = count('inbox'); await wait(650); const b = count('inbox')
  assert.ok(b - a >= 4 && b - a <= 8, 'polls in 650 ms: ' + (b - a)); assert.ok(got.every(q => q.token === token))
  assert.equal(seen.filter(m => m.t === 'dock.ask').length, 1)
})
await ok('a prompt typed in the dock goes to ask, and the streamed reply comes back, throttled, ending with done', async () => {
  const r0 = count('reply'); box.push({ text: '  Make the player jump ' })
  await until(() => got.some(q => q.cmd === 'reply' && q.done)); assert.deepEqual(asks, ['Make the player jump'])
  const rs = got.filter(q => q.cmd === 'reply').slice(r0), last = rs.at(-1)
  assert.ok(rs.length >= 2 && rs.length <= 8, 'replies pushed: ' + rs.length + ' for 27 updates')
  assert.ok(rs.slice(0, -1).every(q => q.done === false && q.steps[0].state === 'run'))
  assert.equal(last.text, 'The player jumps with Space.'); assert.equal(last.done, true)
  assert.deepEqual(last.steps, [{ label: 'Adding a jump', state: 'ok' }, { label: 'Tried a double jump', state: 'bad' }, { label: 'odd', state: 'run' }])
  assert.equal(count('reply') - r0, rs.length)
})
await ok('ask that only returns a string still ends the reply', async () => {
  script = async () => 'Added a score label.'; const r0 = count('reply'); box.push({ text: 'Add a score label' })
  await until(() => got.filter(q => q.cmd === 'reply').slice(r0).some(q => q.done))
  const last = got.filter(q => q.cmd === 'reply').at(-1); assert.equal(last.text, 'Added a score label.'); assert.equal(last.done, true); assert.deepEqual(last.steps, [])
})
await ok('a failing ask ends the reply with what went wrong', async () => {
  script = async () => { throw Error('no model') }; const r0 = count('reply'); box.push({ text: 'Add enemies that chase me' })
  await until(() => got.filter(q => q.cmd === 'reply').slice(r0).some(q => q.done))
  const last = got.filter(q => q.cmd === 'reply').at(-1); assert.match(last.text, /no model/); assert.equal(last.done, true)
})
await ok('prompts are answered one at a time, in order', async () => {
  const order = []; script = async (text, up) => { order.push('start ' + text); await wait(150); order.push('end ' + text); up({ text: 'ok ' + text, done: true }) }
  box.push({ text: 'one' }, { text: 'two' }); await until(() => order.length === 4)
  assert.deepEqual(order, ['start one', 'end one', 'start two', 'end two'])
})
await ok('"Open in the desktop" opens that conversation', async () => {
  box.push({ open: true }); await until(() => opened.length === 1); assert.ok(seen.some(m => m.t === 'studio.ai.open' && m.app === 'godot'))
})
await ok('when the link drops, polling stops', async () => {
  fs.rmSync(linkFile); for (const s of socks) s.destroy(); await until(() => g.state() === null)
  const a = got.length; await wait(800); assert.equal(got.length, a, 'commands after the drop: ' + (got.length - a))
})
await ok('a Godot still open is found again quietly (no docking), and polling resumes', async () => {
  const docks = seen.filter(m => m.t === 'dock.ask').length, h = count('hello'); writeLink()
  await until(() => count('hello') > h && g.state()?.up, 3000); const a = count('inbox'); await wait(400); assert.ok(count('inbox') - a >= 2)
  assert.equal(seen.filter(m => m.t === 'dock.ask').length, docks)
})
await ok('without ask nothing is polled (the dock itself says to use the desktop\'s chat)', async () => {
  fs.rmSync(linkFile, { force: true }); for (const s of socks) s.destroy(); await until(() => g.state() === null)
  const data2 = fs.mkdtempSync(path.join(os.tmpdir(), 'godot-dock-test-')), l2 = path.join(data2, 'studio', 'godot', 'link-' + crypto.createHash('sha1').update(path.resolve(dir).toLowerCase()).digest('hex').slice(0, 12) + '.json')
  fs.mkdirSync(path.dirname(l2), { recursive: true }); fs.writeFileSync(l2, JSON.stringify({ port: server.address().port, token, pid: process.pid, project: dir }))
  const quiet = godot({ data: data2, exe, spawn: () => { throw Error('must not start Godot') }, pollMs: 100 })
  const h = count('hello'), a = count('inbox'); await quiet.open(dir); assert.equal(count('hello'), h + 1); await wait(600)
  assert.equal(count('inbox'), a); assert.ok(quiet.state().up)
  for (const s of socks) s.destroy()
})

server.close(); console.log('\n' + n + ' passed'); setTimeout(() => process.exit(), 50)
