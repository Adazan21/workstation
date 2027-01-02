// The island's Discord call row, engine side (app/discordrpc.mjs), against stand-ins: a stand-in Discord on a named pipe of its own (never
// the real discord-ipc pipes) and a stand-in token server, with a made-up secret; the real engine (temp data). Nothing touches the real
// Discord, the real Credential Manager or the network. Checks: the handshake, no sign-in box until Connect, AUTHORIZE then the token
// exchange (a form post with the client ID, the secret, the code and the redirect), AUTHENTICATE, the call and its people, speaking and
// muted changes, following to no channel, your mute / deafen / leave as exactly one command each, and that the secret is never written
// anywhere (the data folder, the engine's output).
//   node tests/island-discord-rpc-test.mjs
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app')
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'island-rpc-'))), data = path.join(tmp, 'data')
fs.mkdirSync(data, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true, phone: false, buying: false, updateCheck: false, island: true }))
const SECRET = 'made-up-secret-' + Math.random().toString(36).slice(2), PIPE = '\\\\.\\pipe\\ws-check-discord-' + process.pid + '-'

// ---- the stand-in Discord: frames of [op int32 LE][len int32 LE][json]
const got = [], subs = []; let conn = null, buf = Buffer.alloc(0)
const send = (op, o) => { const j = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(8); h.writeInt32LE(op, 0); h.writeInt32LE(j.length, 4); conn?.write(Buffer.concat([h, j])) }
const VS = (id, name, o = {}) => ({ nick: name, mute: false, volume: 100, pan: { left: 1, right: 1 }, voice_state: { mute: false, deaf: false, self_mute: false, self_deaf: false, suppress: false, ...o }, user: { id, username: name, discriminator: '0', avatar: id === '101' ? 'abc123' : null, bot: false } })
const server = net.createServer(s => {
  conn = s
  s.on('data', d => {
    buf = Buffer.concat([buf, d])
    while (buf.length >= 8) {
      const op = buf.readInt32LE(0), len = buf.readInt32LE(4); if (buf.length < 8 + len) break; const m = JSON.parse(buf.subarray(8, 8 + len).toString()); buf = buf.subarray(8 + len); got.push({ op, ...m })
      if (op === 0) { send(1, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1, user: { id: '100', username: 'you' } } }); continue }
      const reply = data => send(1, { cmd: m.cmd, data, evt: null, nonce: m.nonce })
      if (m.cmd === 'AUTHORIZE') reply({ code: 'made-up-code' })
      else if (m.cmd === 'AUTHENTICATE') reply(m.args.access_token === 'made-up-access' ? { user: { id: '100', username: 'you' }, scopes: ['rpc', 'rpc.voice.read', 'rpc.voice.write'], expires: new Date(Date.now() + 6e8).toISOString(), application: { id: '1', name: 'Workstation' } } : null)
      else if (m.cmd === 'SUBSCRIBE') { subs.push(m.evt + ':' + (m.args.channel_id ?? '')); reply({ evt: m.evt }) }
      else if (m.cmd === 'UNSUBSCRIBE') reply({ evt: m.evt })
      else if (m.cmd === 'GET_SELECTED_VOICE_CHANNEL') reply({ id: '900', name: 'late night', type: 2, voice_states: [VS('100', 'you'), VS('101', 'mia'), VS('102', 'leo', { self_mute: true })] })
      else reply({})
    }
  })
}).listen(PIPE + '0')
// ---- the stand-in token server
const posts = []
const tokens = http.createServer((q, s) => { let b = ''; q.on('data', d => { b += d }); q.on('end', () => { const f = Object.fromEntries(new URLSearchParams(b)); posts.push({ url: q.url, type: q.headers['content-type'], f }); const ok = f.client_secret === SECRET && (f.grant_type === 'authorization_code' ? f.code === 'made-up-code' : f.refresh_token === 'made-up-refresh'); s.writeHead(ok ? 200 : 400, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(ok ? { access_token: 'made-up-access', token_type: 'Bearer', expires_in: 604800, refresh_token: 'made-up-refresh', scope: 'rpc rpc.voice.read rpc.voice.write' } : { error: 'invalid_grant' })) }) }).listen(0, '127.0.0.1')
await new Promise(r => tokens.once('listening', r))

const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, USERPROFILE: path.join(tmp, 'home'), WORKSTATION_DISCORD_PIPE: PIPE, WORKSTATION_DISCORD_API: `http://127.0.0.1:${tokens.address().port}`, WORKSTATION_DISCORD_SECRET: SECRET }, stdio: ['pipe', 'pipe', 'pipe'] })
let out = '', errs = ''; const heard = []; E.stderr.on('data', d => { errs += d })
readline.createInterface({ input: E.stdout }).on('line', l => { out += l + '\n'; try { heard.push(JSON.parse(l)) } catch { } })
const engine = m => E.stdin.write(JSON.stringify(m) + '\n')
const last = t => heard.filter(m => m.t === t).at(-1)
const until = async (f, ms = 8000) => { for (let i = 0; i < ms / 50; i++) { if (f()) return true; await nap(50) } return false }

try {
  engine({ t: 'hello' })
  await until(() => got.some(m => m.op === 0), 10000)
  const hs = got.find(m => m.op === 0)
  check('the engine opens the Discord app\'s pipe and says hello with the app\'s client ID', hs?.v === 1 && hs?.client_id === '1588643452508176567', JSON.stringify(hs))
  await until(() => last('discord.rpc')?.state === 'setup')
  check('with no sign-in kept, it waits for Connect: no "authorise" box by itself', last('discord.rpc')?.state === 'setup' && !got.some(m => m.cmd === 'AUTHORIZE'), JSON.stringify(last('discord.rpc')))
  engine({ t: 'discord.rpc.connect' })
  await until(() => last('discord.call')?.on === true, 10000)
  const az = got.find(m => m.cmd === 'AUTHORIZE')
  check('Connect: AUTHORIZE with the client ID and the scopes rpc, rpc.voice.read, rpc.voice.write', az?.args?.client_id === '1588643452508176567' && ['rpc', 'rpc.voice.read', 'rpc.voice.write'].every(s => az.args.scopes.includes(s)), JSON.stringify(az))
  const p = posts[0]
  check('the code is exchanged by a form post with the client ID, the secret, the code and the redirect', p?.url === '/oauth2/token' && /x-www-form-urlencoded/.test(p.type) && p.f.grant_type === 'authorization_code' && p.f.code === 'made-up-code' && p.f.client_id === '1588643452508176567' && p.f.redirect_uri === 'http://127.0.0.1', JSON.stringify(p))
  check('then AUTHENTICATE with the token, and it is connected', got.some(m => m.cmd === 'AUTHENTICATE' && m.args.access_token === 'made-up-access') && heard.some(m => m.t === 'discord.rpc' && m.state === 'ready'))
  check('it follows you between channels (VOICE_CHANNEL_SELECT) and watches the call\'s people and speaking', subs.includes('VOICE_CHANNEL_SELECT:') && ['VOICE_STATE_CREATE', 'VOICE_STATE_UPDATE', 'VOICE_STATE_DELETE', 'SPEAKING_START', 'SPEAKING_STOP'].every(e => subs.includes(e + ':900')), subs.join())
  const c = last('discord.call')
  check('the call told to the pages: the channel and its three people, avatars and muted', c.on && c.channel?.name === 'late night' && c.people.length === 3 && c.people.find(x => x.id === '101')?.avatar === 'https://cdn.discordapp.com/avatars/101/abc123.png?size=64' && /embed\/avatars\/\d\.png$/.test(c.people.find(x => x.id === '100')?.avatar) && c.people.find(x => x.id === '102')?.mute === true && c.me === '100', JSON.stringify(c).slice(0, 400))
  send(1, { cmd: 'DISPATCH', evt: 'SPEAKING_START', data: { user_id: '101' } }); await until(() => last('discord.call')?.people.find(x => x.id === '101')?.speaking)
  check('SPEAKING_START: that face gets its green ring', last('discord.call').people.find(x => x.id === '101')?.speaking === true)
  send(1, { cmd: 'DISPATCH', evt: 'SPEAKING_STOP', data: { user_id: '101' } }); send(1, { cmd: 'DISPATCH', evt: 'VOICE_STATE_CREATE', data: VS('103', 'sam', { self_deaf: true }) }); await nap(300)
  check('SPEAKING_STOP clears it; someone joining (deafened) shows', last('discord.call').people.find(x => x.id === '101')?.speaking === false && last('discord.call').people.find(x => x.id === '103')?.deaf === true && last('discord.call').people.length === 4)
  send(1, { cmd: 'DISPATCH', evt: 'VOICE_STATE_DELETE', data: VS('103', 'sam') }); await nap(300)
  check('and leaving goes', last('discord.call').people.length === 3)
  const n0 = got.length
  engine({ t: 'discord.rpc.mute', on: true }); await nap(300)
  engine({ t: 'discord.rpc.deaf', on: true }); await nap(300)
  engine({ t: 'discord.rpc.leave' }); await nap(300)
  const sent = got.slice(n0)
  check('your mute and deafen: exactly one SET_VOICE_SETTINGS each', sent.filter(m => m.cmd === 'SET_VOICE_SETTINGS').length === 2 && sent.some(m => m.cmd === 'SET_VOICE_SETTINGS' && m.args.mute === true) && sent.some(m => m.cmd === 'SET_VOICE_SETTINGS' && m.args.deaf === true), JSON.stringify(sent))
  check('leave: exactly one SELECT_VOICE_CHANNEL with no channel', sent.filter(m => m.cmd === 'SELECT_VOICE_CHANNEL').length === 1 && sent.find(m => m.cmd === 'SELECT_VOICE_CHANNEL').args.channel_id === null)
  check('nothing else was sent by itself (no messages, no joining)', !got.some(m => /SEND|JOIN|SELECT_TEXT|ACTIVITY|SET_USER_VOICE/.test(m.cmd || '')) && got.filter(m => m.cmd === 'SELECT_VOICE_CHANNEL').length === 1)
  send(1, { cmd: 'DISPATCH', evt: 'VOICE_CHANNEL_SELECT', data: { channel_id: null, guild_id: null } }); await until(() => last('discord.call')?.on === false)
  check('out of the call: the pages are told, and the channel is no longer watched', last('discord.call')?.on === false && got.some(m => m.cmd === 'UNSUBSCRIBE' && m.args.channel_id === '900'))
  conn?.destroy(); await until(() => last('discord.rpc')?.state === 'noapp')
  check('Discord closing: it says so in one line', last('discord.rpc')?.state === 'noapp')
  const files = []; const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else files.push(p) } }; walk(data)
  check('the secret is never written anywhere: not in the data folder, not in the engine\'s output', !files.some(f => { try { return fs.readFileSync(f, 'utf8').includes(SECRET) } catch { return false } }) && !out.includes(SECRET) && !errs.includes(SECRET) && !out.includes('made-up-refresh'))
  check('the engine threw no error', !/Error|at .*\.mjs/.test(errs.replace(/ExperimentalWarning.*\n?/g, '')), errs.slice(-600))
} catch (e) { check('the checks ran without an error', false, e.stack) }
finally { try { E.kill() } catch { } server.close(); tokens.close(); await nap(300); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { } }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
