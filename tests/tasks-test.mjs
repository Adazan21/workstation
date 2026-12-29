/* tasks.mjs (the task manager) against a made-up helper and made-up process lists. The only process ever ended is a sleeper this test starts itself. */
import { tasks } from '../app/tasks.mjs'
import { spawn } from 'node:child_process'; import path from 'node:path'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), nap = ms => new Promise(r => setTimeout(r, ms))
let good = 0, bad = 0; const check = (t, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + t + (ok ? '' : '  ' + String(more).slice(0, 400))) }
const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
// 1. the helper runs only while asked for
{ const said = []; const tm = tasks({ here: HERE, say: o => said.push(o), exe: process.execPath, args: [path.join(HERE, 'stand-ins/procs.mjs')], lease: 900 })
  tm.act['procs.on'](); const pid = tm.pid(); check('procs.on starts the helper', tm.running() && alive(pid))
  await nap(600); check('its reading reaches the screen as procs', said.some(o => o.t === 'procs' && o.groups[0]?.name === 'fake'), JSON.stringify(said).slice(0, 300))
  tm.act['procs.on'](); tm.act['procs.on'](); check('repeated procs.on (heartbeats) keep one helper', tm.pid() === pid)
  tm.act['procs.off'](); await nap(700); check('procs.off stops it', !tm.running() && !alive(pid))
  tm.act['procs.on'](); const p2 = tm.pid(); await nap(1800); check('it stops by itself when the heartbeats stop', !tm.running() && !alive(p2)) }
// 2. what may and may not be ended
const sleeper = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' }); await nap(300)
const T0 = Date.now(), H = 3600e3, row = (pid, ppid, name, cpu = 0, o = {}) => [pid, ppid, name, cpu, o.mem ?? 50e6, o.gpu ?? 0, 0, o.start ?? T0 - H, o.cpuMs ?? Math.round(cpu / 100 * H * 8), o.flags ?? 0, o.exe ?? -1]
const base = () => [row(4, 0, 'System'), row(300, 4, 'csrss.exe'), row(400, 1, 'explorer.exe', 0, { flags: 1 }), row(100, 400, 'Workstation.exe', 1, { flags: 1 }), row(200, 100, 'node.exe'), row(201, 200, 'claude.exe'), row(202, 100, 'msedgewebview2.exe'),
  row(sleeper.pid, 400, 'node.exe', 0, { start: T0 - H }), row(500, 400, 'Spotify.exe', 1, { flags: 1, exe: 0 }), row(501, 500, 'Spotify.exe', 0, { exe: 0 })]
{ const said = [], killed = []; const tm = tasks({ here: HERE, say: o => said.push(o), self: 200, parent: 100, kill: pid => { if (pid !== sleeper.pid) { killed.push(pid); throw Object.assign(new Error('not in a test'), { code: 'EPERM' }) } process.kill(pid) } })
  tm.feed(JSON.stringify({ t: 'exe', id: 0, path: 'C:\\Apps\\Spotify.exe', name: 'Spotify', icon: 'data:image/png;base64,AA==' }))
  tm.feed(JSON.stringify({ t: 'tick', at: T0, n: 8, fg: 0, prev: 0, shell: 400, p: base(), w: {} }))
  const last = () => said.filter(o => o.t === 'procs.ended').at(-1), G = () => said.filter(o => o.t === 'procs').at(-1).groups, g = n => G().find(x => x.name === n)
  check('icons are sent once, by path', said.filter(o => o.t === 'procs.icons').length === 1 && said.find(o => o.t === 'procs.icons').icons['C:\\Apps\\Spotify.exe'])
  check('Spotify is one app of two processes', g('Spotify')?.n === 2 && !g('Spotify').guard)
  check('the desktop, its engine and its chats are marked', g('Workstation')?.guard === 'Part of this desktop' && G().find(x => x.k === 'node.exe').ps.find(p => p[0] === 200)[6] === 'Part of this desktop' && g('claude')?.guard === 'A chat this desktop is running', JSON.stringify(G().map(x => [x.name, x.guard])))
  check('Windows and the shell are marked', g('csrss')?.guard === 'Windows needs this to run' && g('explorer')?.guard === 'Your taskbar and desktop' && g('System')?.guard)
  for (const [what, m] of [['Workstation.exe', { pid: 100, name: 'Workstation.exe' }], ['the engine', { pid: 200, name: 'node.exe' }], ['its claude.exe', { pid: 201, name: 'claude.exe' }], ['its WebView', { pid: 202, name: 'msedgewebview2.exe' }], ['csrss', { pid: 300, name: 'csrss.exe' }], ['the shell', { pid: 400, name: 'explorer.exe' }], ['System', { pid: 4 }]]) { tm.act['procs.end'](m); check('refuses to end ' + what, last()?.ok === false && !killed.length, JSON.stringify(last())) }
  tm.act['procs.end']({ pid: 99999 }); check('refuses an unknown PID', last()?.ok === false && /closed/.test(last().text) && !killed.length)
  tm.act['procs.end']({ pid: sleeper.pid, name: 'chrome.exe' }); check('refuses a PID whose name does not match (reused PID)', last()?.ok === false && alive(sleeper.pid))
  tm.act['procs.end']({ key: 'node.exe' }); check('ending the node app skips the engine and ends only the test sleeper', last()?.ok === true && !killed.length && last().pids.length === 1 && last().pids[0] === sleeper.pid, JSON.stringify(last()))
  await nap(400); check('the test sleeper is gone', !alive(sleeper.pid)) }
// 3. smart order
{ const said = []; const tm = tasks({ here: HERE, say: o => said.push(o), self: 200, parent: 100, kill: () => { throw new Error('no') } })
  let at = T0; const order = () => said.filter(o => o.t === 'procs').at(-1).groups.map(x => x.name), top = () => said.filter(o => o.t === 'procs').at(-1).groups
  const tick = (spikeC, j = 0) => { at += 1500; tm.feed(JSON.stringify({ t: 'tick', at, n: 8, fg: 0, prev: 0, shell: 400, w: {}, p: [...base().slice(0, 7),
    row(600, 400, 'Frozen.exe', 0.5, { flags: 3 }), row(700, 400, 'Steady.exe', 40 + j, { flags: 1 }), row(800, 400, 'Spiky.exe', spikeC ? 35 + j : 2 + j / 4, { flags: 1, cpuMs: Math.round(.02 * H * 8) }), row(900, 400, 'Quiet.exe', 0, { flags: 1 }), row(901, 400, 'Backgroundy.exe', 0.3)] })) }
  for (let i = 0; i < 16; i++) tick(false, i % 2 ? .4 : -.4)
  check('a hung app ranks first, with "Not responding"', order()[0] === 'Frozen' && top()[0].why === 'Not responding', order().join(','))
  check('steady heavy use is "Heavy on CPU"', top().find(x => x.name === 'Steady').why === 'Heavy on CPU')
  for (let i = 0; i < 4; i++) tick(true)
  const o = order(); check('a spike outranks steady heavy use', o.indexOf('Spiky') === 1 && o.indexOf('Steady') === 2 && top().find(x => x.name === 'Spiky').why === 'Spiking CPU', o.join(','))
  check('apps with windows come before background processes', o.indexOf('Quiet') < o.indexOf('Backgroundy'), o.join(','))
  const seen = new Set(); for (let i = 0; i < 12; i++) { tick(true, (i % 3) - 1); seen.add(order().join(',')) } check('the order stays put while values jitter', seen.size === 1, [...seen].join(' | '))
  at += 1500; tm.feed(JSON.stringify({ t: 'tick', at, n: 8, fg: 0, prev: 900, shell: 400, w: {}, p: [...base().slice(0, 7), row(900, 400, 'Quiet.exe', 0, { flags: 1 })] })); for (let i = 0; i < 3; i++) { at += 1500; tm.feed(JSON.stringify({ t: 'tick', at, n: 8, fg: 0, prev: 900, shell: 400, w: {}, p: [...base().slice(0, 7), row(900, 400, 'Quiet.exe', 0, { flags: 1 })] })) }
  check('the app you were just in says so', top().find(x => x.name === 'Quiet').why === 'You were just in it' && order()[0] === 'Quiet', order().join(',')) }
try { sleeper.kill() } catch {}
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
