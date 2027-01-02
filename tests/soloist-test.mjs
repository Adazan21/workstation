/* Spotify Soloist (app/soloist.mjs) against a stand-in Soloist WebSocket API: events into media, the buttons into commands,
   the key only in the (stand-in) vault and never on disk or in a log, and the fallback to spot.mjs. Run: node tests/soloist-test.mjs */
import assert from 'node:assert/strict'
import net from 'node:net'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { soloist, toMedia } from '../app/soloist.mjs'

const KEY = 'SoloistTestKey-' + crypto.randomBytes(8).toString('hex')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if (f()) return; await sleep(20) } assert.fail('timed out') }

/* what the disk and the logs see while the test runs */
const wrote = [], logs = []
for (const k of ['writeFileSync', 'appendFileSync', 'writeSync']) { const o = fs[k]; fs[k] = function (...a) { wrote.push(String(a[1] ?? '')); return o.apply(this, a) } }
for (const k of ['writeFile', 'appendFile']) { const o = fs[k]; fs[k] = function (...a) { wrote.push(String(a[1] ?? '')); return o.apply(this, a) } }
for (const k of ['log', 'error', 'warn', 'info']) { const o = console[k]; console[k] = (...a) => { logs.push(a.map(String).join(' ')); o(...a) } }

/* the stand-in Soloist: the real API's messages (developer.spotify.com/personal/documentation/soloist/reference/websocket-api) */
const got = [], clients = new Set()
const sendTo = (s, o) => { const b = Buffer.from(JSON.stringify(o)), n = b.length; s.write(Buffer.concat([n < 126 ? Buffer.from([0x81, n]) : Buffer.from([0x81, 126, n >> 8, n & 255]), b])) }
const STATE = { type: 'playback_state', status: 'playing', item: { uri: 'spotify:track:1', entity_type: 'track', decorations: { identity: { name: 'My Song' }, playback: { duration_ms: 210000 }, creators: [{ entity: { decorations: { identity: { name: 'Artist A' } } } }, { entity: { decorations: { identity: { name: 'Artist B' } } } }], parent: { entity: { decorations: { identity: { name: 'The Album' } } } }, visual_identity: { cover: [{ size: 'small', url: 'https://i.scdn.co/image/small' }, { size: 'default', url: 'https://i.scdn.co/image/default' }] } } }, position: { position_ms: 45000, timestamp_ms: Date.now(), speed: 1 }, volume: 65, is_active: true, options: { shuffle: false, repeat: 'off' }, available_actions: { pause: {}, seek: {} } }
const server = net.createServer(s => {
  let buf = Buffer.alloc(0), up = false; clients.add(s); s.on('close', () => clients.delete(s)); s.on('error', () => { })
  s.on('data', d => {
    buf = Buffer.concat([buf, d])
    if (!up) { const i = buf.indexOf('\r\n\r\n'); if (i < 0) return; const k = /Sec-WebSocket-Key: (.+)\r\n/i.exec(buf.subarray(0, i).toString())[1].trim(); s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(k + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n'); up = true; buf = buf.subarray(i + 4); sendTo(s, { type: 'auth_state', logged_in: true, is_active: true, device_name: 'Workstation' }) }
    while (buf.length >= 6) { let n = buf[1] & 127, o = 2; if (n === 126) { n = buf.readUInt16BE(2); o = 4 } assert.ok(buf[1] & 0x80, 'client frames are masked'); if (buf.length < o + 4 + n) return; const m = buf.subarray(o, o + 4), b = Buffer.from(buf.subarray(o + 4, o + 4 + n)); for (let i = 0; i < n; i++) b[i] ^= m[i & 3]; buf = buf.subarray(o + 4 + n); const c = JSON.parse(b.toString()); got.push(c); if (c.command === 'get_state') sendTo(s, { ...STATE, position: { ...STATE.position, timestamp_ms: Date.now() } }); else sendTo(s, { type: 'command_result', command: c.command }) }
  })
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const url = 'ws://127.0.0.1:' + server.address().port

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'soloist-test-'))
const said = [], vaultCalls = [], spawned = []; let store = '', offs = 0
const vault = async (op, target, user, secret) => { vaultCalls.push({ op, target }); if (op === 'write') { store = secret; return 'True' } if (op === 'delete') { store = ''; return 'True' } return store ? Buffer.from(user || '').toString('base64') + '.' + Buffer.from(store).toString('base64') : '' }
const fetch = async u => ({ ok: true, headers: new Map([['content-type', 'image/jpeg']]), arrayBuffer: async () => Buffer.from('cover:' + u) })
const fakeSpawn = (exe, args) => { spawned.push({ exe, args }); return { on() { }, kill() { } } }

/* 1. not set up: no key, no soloist.exe, nothing running. It stays quiet, so spot.mjs keeps speaking */
{
  const s = soloist({ say: m => said.push(m), env: { LOCALAPPDATA: tmp }, dataDir: path.join(tmp, 'data'), vault, fetch, spawn: fakeSpawn, find: () => null, off: () => offs++ })
  await s.tick(); assert.equal(s.live(), false); assert.equal(s._t.state(), 'setup'); assert.equal(said.filter(m => m.t === 'media').length, 0, 'no media from Soloist while it is not set up'); assert.equal(spawned.length, 0); s.stop()
  await s.act['soloist.key']({ key: 'has a space' }); assert.equal(store, '', 'a bad key is refused')
}

/* 2. the key: pasted once, into the vault only; Soloist is started with it for the run */
{
  said.length = 0
  const s = soloist({ say: m => said.push(m), env: { LOCALAPPDATA: tmp }, dataDir: path.join(tmp, 'data'), vault, fetch, spawn: fakeSpawn, find: () => 'C:/x/soloist.exe' })
  await s.act['soloist.key']({ key: '  ' + KEY + '\n' }); await sleep(50)
  assert.equal(store, KEY, 'kept in the vault'); assert.ok(vaultCalls.some(c => c.op === 'write' && c.target === 'Workstation/Soloist'))
  assert.equal(spawned.length, 1); const a = spawned[0].args; assert.equal(a[a.indexOf('-k') + 1], KEY); assert.ok(a.includes('-w') && a[a.indexOf('-w') + 1] === '127.0.0.1:0', 'its API on this PC only')
  assert.ok(!JSON.stringify(said).includes(KEY), 'the key never goes to the pages'); s.stop()
}

/* 3. a running Soloist: its events become the same media events, and the buttons become its commands */
said.length = 0
const s = soloist({ say: m => said.push(m), env: { WORKSTATION_SOLOIST_WS: url, LOCALAPPDATA: tmp }, dataDir: path.join(tmp, 'data'), vault, fetch, spawn: fakeSpawn, off: () => offs++ })
await s.tick(); await until(() => s.live())
await until(() => said.some(m => m.t === 'media' && m.art))
const m = said.filter(x => x.t === 'media').at(-1)
assert.equal(m.title, 'My Song'); assert.equal(m.artist, 'Artist A, Artist B'); assert.equal(m.album, 'The Album'); assert.equal(m.playing, true); assert.equal(m.dur, 210); assert.ok(m.pos >= 45 && m.pos < 48, 'position ' + m.pos)
assert.equal(m.app, 'spotify', 'Spotify\'s logo shows'); assert.equal(m.source, 'Spotify'); assert.equal(m.vol, 0.65); assert.ok(m.art.startsWith('data:image/jpeg;base64,')); assert.ok(Buffer.from(m.art.split(',')[1], 'base64').toString().endsWith('/default'))
assert.ok(!('lyrics' in m))
for (const [w, v] of [['pause'], ['next'], ['prev'], ['seek', 30], ['vol', 0.5], ['toggle'], ['shuffle'], ['repeat'], ['bogus']]) s.do(w, v)
await until(() => got.filter(c => c.command !== 'get_state').length >= 9)
const cmds = got.filter(c => c.command !== 'get_state')
assert.deepEqual(cmds.slice(0, 7).map(c => c.command), ['pause', 'skip_next', 'skip_prev', 'seek', 'set_volume', 'pause', 'set_shuffle'])
assert.ok(cmds.every(c => c.type === 'command'))
assert.equal(cmds[3].position_ms, 30000); assert.equal(cmds[4].volume, 50); assert.equal(cmds[6].enabled, true)
assert.deepEqual(cmds.slice(7).map(c => [c.command, c.enabled]), [['set_repeat_track', false], ['set_repeat_context', true]])
/* updates from Soloist follow */
for (const c of clients) { sendTo(c, { type: 'playback_changed', status: 'paused' }); sendTo(c, { type: 'volume_changed', volume: 20 }) }
await until(() => { const x = said.filter(y => y.t === 'media').at(-1); return x.playing === false && x.vol === 0.2 })
assert.equal(toMedia({ status: 'idle', item: STATE.item }).on, false)

/* 4. fallback: another device takes over, or Soloist goes away: Soloist goes quiet and hands back (spot.hello in the engine) */
const before = offs
for (const c of clients) sendTo(c, { type: 'device_changed', is_active: false, device_name: 'Workstation' })
await until(() => !s.live()); assert.equal(offs, before + 1); const n = got.length; s.do('next'); await sleep(100); assert.equal(got.length, n, 'no commands once it is not the one playing')
for (const c of clients) sendTo(c, { type: 'device_changed', is_active: true }); await until(() => s.live())
for (const c of clients) c.destroy(); await until(() => !s.live()); assert.equal(offs, before + 2)
s.stop()

/* the engine hands the buttons to Soloist only while it plays, and lets spot.mjs speak otherwise */
const eng = fs.readFileSync(new URL('../app/engine.mjs', import.meta.url), 'utf8')
assert.ok(eng.includes("'media.do': m => solo.live() ? solo.do(m?.what, m?.v) : spotDo(m)")); assert.ok(eng.includes("if (m?.t === 'media') { spotLast = m; if (solo?.live()) return } say(m)")); assert.ok(eng.includes('off: () => spot.hello()'))

/* 5. the key was never written anywhere, nor logged */
const onDisk = dir => fs.readdirSync(dir, { recursive: true }).some(f => { try { return fs.readFileSync(path.join(dir, f), 'utf8').includes(KEY) } catch { return false } })
assert.ok(!wrote.some(w => w.includes(KEY)), 'no file write holds the key'); assert.ok(!logs.some(l => l.includes(KEY)), 'no log holds the key'); assert.ok(!onDisk(tmp))
server.close(); fs.rmSync(tmp, { recursive: true, force: true })
console.log('soloist-test: all passed (' + cmds.length + ' commands checked)')
process.exit(0)
