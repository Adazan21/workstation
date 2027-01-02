// Workstation's Game Bar (Win+G) against a test-mode shell core: the keys, reading the graphics card's numbers from Sensors.exe's
// line, the helpers starting and stopping with it (nothing left running while it is closed), the sound list (read only), clips proved
// through the real encoder on a made-up moving picture (never the screen), and pictures of the overlay drawn into files (never shown).
//   node tests/shell-gamebar-test.mjs           (pictures go to shots\gamebar-*.png; VERBOSE=1 prints every check)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID || 'gamebar'
const SHOTS = path.join(root, 'shots'); fs.mkdirSync(SHOTS, { recursive: true })
let good = 0, bad = 0; const is = (n, ok, x = '') => { ok ? good++ : bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 700))) }
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id } }); process.on('exit', () => { try { core.kill() } catch { } })
await new Promise((r, j) => { const t = setTimeout(() => j(Error('the test core did not start')), 15000); readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); r() } }) })
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise(r => sock.once('connect', r))
const waiting = new Map(); let n = 0; readline.createInterface({ input: sock }).on('line', l => { const o = JSON.parse(l); if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } })
const ask = (q, ms = 90000) => new Promise(r => { const i = ++n; const t = setTimeout(() => { waiting.delete(i); r({ ok: false, error: 'no answer' }) }, ms); waiting.set(i, o => { clearTimeout(t); r(o) }); sock.write(JSON.stringify({ id: i, ...q }) + '\n') })

// ---- the part and test mode doing nothing
let a = await ask({ do: 'hello' }); is('the Game Bar part is loaded', a.ok && a.data.parts.includes('gamebar'), a)
a = await ask({ do: 'gamebar.set', on: true, calm: false }); a = await ask({ do: 'gamebar.get' }); is('Win+G is ours by default', a.ok && a.data.on === true, a)
a = await ask({ do: 'gamebar.toggle' }); is('test mode never shows the overlay: it only says it would', a.ok && a.data.would === 'overlay', a)
a = await ask({ do: 'gamebar.open' }); is('  nor does "open"', a.ok && a.data.would === 'overlay', a)
a = await ask({ do: 'gamebar.record' }); is('test mode never records the screen', a.ok && a.data.would === 'record', a)
a = await ask({ do: 'gamebar.volume', pid: 4, level: 0.1 }); is('test mode never changes anyone\'s volume', a.ok && a.data.would === 'volume', a)
a = await ask({ do: 'keys.do', action: 'gamebar' }); is('Win+G in test mode says what it would do', a.ok && a.data.would === 'gamebar', a)
a = await ask({ do: 'gamebar.state' }); is('closed: no timer running and no helper program', a.ok && a.data.open === false && a.data.timers === false && a.data.helpers === 0, a)
a = await ask({ do: 'gamebar.set', on: false }); a = await ask({ do: 'gamebar.get' }); is('Win+G can be left to Windows', a.data.on === false, a)
a = await ask({ do: 'gamebar.set', on: true }); is('  and taken back', a.data.on === true, a)

// ---- the graphics card's numbers, from Sensors.exe's line
const parse = async line => (await ask({ do: 'gamebar.test.parse', line: JSON.stringify(line) })).data
let p = await parse({ cards: [], v: 2, gpus: [{ name: 'Intel(R) UHD Graphics 770', vendor: 'intel', ded: 134217728, pct3d: 3 }, { name: 'NVIDIA GeForce RTX 4070', vendor: 'nvidia', ded: 12878610432, pct: 97, temp: 68, vramUsed: 7516192768, vramTotal: 12878610432, src: 'nvml' }] })
is('NVIDIA: the separate card, not the built-in one; its use, temperature and memory', p.gpu === 97 && p.gpuTemp === 68 && p.vramTotal === 12878610432 && p.name === 'GeForce RTX 4070', p)
p = await parse({ cards: [{ name: 'AMD Radeon RX 9060 XT', s: { 8: 61, 19: 88, 27: 74 } }, { name: 'AMD Radeon(TM) Graphics', s: { 29: 55 } }], v: 2, gpus: [{ name: 'AMD Radeon RX 9060 XT', vendor: 'amd', ded: 17095983104, dedUsed: 6442450944, pct3d: 80 }, { name: 'AMD Radeon(TM) Graphics', vendor: 'amd', ded: 536870912 }] })
is('AMD: the driver\'s own numbers for the card (use 88%, 61°C)', p.gpu === 88 && p.gpuTemp === 61 && p.name === 'Radeon RX 9060 XT', p)
is('  and the processor\'s temperature from the chip\'s own sensor', p.cpuTemp === 55, p)
is('  its memory from Windows\' counters', p.vramUsed === 6442450944 && p.vramTotal === 17095983104, p)
p = await parse({ cards: [], v: 2, gpus: [{ name: 'Intel(R) Arc(TM) A770 Graphics', vendor: 'intel', ded: 17079205888, pct3d: 41 }, { name: 'Intel(R) UHD Graphics', vendor: 'intel', ded: 0, pct3d: 2 }] })
is('Intel Arc: a separate card even though Intel made both; no temperature rather than a made-up one', p.gpu === 41 && p.gpuTemp === -1, p)
p = await parse({ not: 'json' }); is('a line it doesn\'t know leaves the numbers empty', p.gpu === -1 && p.gpuTemp === -1, p)
a = await ask({ do: 'gamebar.test.parse', line: '{{{' }); is('  as does a broken one', a.ok && a.data.gpu === -1, a)

// ---- no graphics card for capture (Windows Sandbox's stand-in graphics): said plainly, not as ffmpeg's words
a = await ask({ do: 'gamebar.test.nogpu', err: '[D3D11VA @ 000001e4da211780] Failed to create Direct3D device (8007000e)\r\n[Parsed_gfxcapture_0 @ 000001e4da216c40] Failed to create D3D11VA device.' })
is('ffmpeg\'s "Failed to create Direct3D device (8007000e)" becomes a plain message about the graphics card', a.ok && /graphics card/.test(a.data.plain) && !/D3D11VA|8007000e/.test(a.data.plain), a)
a = await ask({ do: 'gamebar.test.nogpu', err: 'Unknown encoder \'h264_nvenc\'' }); is('  and any other failure is left as it is', a.ok && a.data.plain == null, a)

// ---- helpers only while open: Sensors.exe starts, gives a line, and is gone when it closes
if (fs.existsSync(path.join(root, 'app', 'Sensors.exe'))) {
  a = await ask({ do: 'gamebar.test.sensors' }); is(`Sensors.exe gives its first line (${a.data?.ms} ms) and the card is read (${a.data?.name}: ${a.data?.gpu}%, ${a.data?.gpuTemp}°C)`, a.ok && a.data.line && a.data.name !== '', a)
  is('  and once told to stop, it has stopped', a.data?.stopped === true, a)
  a = await ask({ do: 'gamebar.test.cycle' }); is('opening starts the reader, closing ends it: nothing left running', a.ok && a.data.during === true && a.data.gone === true, a)
} else console.log('note  no app\\Sensors.exe here: the reader checks are skipped')

// ---- sound (read only)
a = await ask({ do: 'gamebar.test.sound' }); is(`the speakers and the apps playing sound are read (${a.data?.apps} apps)`, a.ok && typeof a.data.master === 'number', a)

// ---- clips: the real encoder, on a made-up moving picture
a = await ask({ do: 'gamebar.test.encoders' })
if (a.data?.ffmpeg) {
  is(`an encoder is found that works here: ${a.data.chosen} (tried ${a.data.tried.map(t => t.encoder + (t.ok ? ' ok' : ' no')).join(', ')} in ${a.data.ms} ms)`, a.ok && !!a.data.chosen && a.data.tried.some(t => t.ok && t.encoder === a.data.chosen), a)
  is('  the graphics card\'s own encoder when it has one (not the processor)', a.data.chosen !== 'libx264' || !a.data.tried.slice(0, 3).some(t => t.ok), a)
  const c = await ask({ do: 'gamebar.test.clip', seconds: 2 })
  is(`a 2 s clip records through it (${c.data?.encoder}, started in ${c.data?.startMs} ms, ${Math.round((c.data?.bytes ?? 0) / 1024)} KB)`, c.ok && c.data.bytes > 20000, c)
  const st = c.data?.probe?.streams?.[0]; is('  and it is a proper H.264 video of the right size and length', st && st.codec_name === 'h264' && st.width === 1280 && st.height === 720 && Math.abs(parseFloat(c.data.probe.format.duration) - (c.data.startMs / 1000 + 2)) < 1, c.data) /* it records from the moment it starts; the first 1.5 s it is also being watched to be sure it works */
  is('  named after the game, with the date and time (as Windows\' Game Bar does)', /Test game \d+\.mp4$/.test(c.data?.path ?? ''), c.data?.path)
  try { fs.rmSync(path.dirname(c.data.path), { recursive: true, force: true }) } catch { }
  const x = await ask({ do: 'gamebar.test.clip', seconds: 1, encoder: 'libx264' }); is('the processor\'s encoder works too, for a PC without a graphics card\'s', x.ok && x.data.bytes > 10000, x)
} else console.log('note  no ffmpeg here: the clip checks are skipped')

// ---- pictures (looked at, and checked for where things landed)
const shot = async (name, q) => { const o = path.join(SHOTS, `gamebar-${name}.png`); const x = await ask({ do: 'gamebar.test.render', out: o, ...q }); is(`picture: ${name}`, x.ok && fs.existsSync(o), x); return x.data }
const inside = (a, b, e = 0.5) => a.x >= b.x - e && a.y >= b.y - e && a.x + a.w <= b.x + b.w + e && a.y + a.h <= b.y + b.h + e
const apart = l => l.every((x, i) => l.every((y, j) => i === j || x.x + x.w <= y.x || y.x + y.w <= x.x || x.y + x.h <= y.y || y.y + y.h <= x.y))
let d = await shot('open', {})
is('the four cards and the way back are on the screen, none over another', [d.top, d.capture, d.perf, d.sound, d.hint].every(r => inside(r, { x: 0, y: 0, w: d.w, h: d.h })) && apart([d.top, d.capture, d.perf, d.sound, d.hint]), d)
is('  with a close button, the screenshot and record buttons, and a slider and mute for each app and the speakers', ['close', 'shot', 'record'].every(k => d.spots.some(s => s.kind === k)) && d.spots.filter(s => s.kind === 'slider').length === d.apps + 1 && d.spots.filter(s => s.kind === 'mute').length === d.apps + 1, d.spots)
is('  the middle of the screen left clear, so the game shows', d.capture.x + d.capture.w < d.w * 0.3 && d.sound.x > d.w * 0.7, d)
d = await shot('recording', { recording: true, recSeconds: 74, saved: 'Screenshot saved', hover: 'record' })
await shot('hover-slider', { hover: 'slider101' }); await shot('press-shot', { press: 'shot', hover: 'shot' })
await shot('no-game', { game: '', fps: -1, note: 'no game in front', apps: [] })
d = await shot('no-ffmpeg', { ffmpeg: false, fps: -1, note: 'needs ffmpeg (tools\\ffmpeg)' })
await shot('hot', { cpu: 97, gpu: 99, cpuTemp: 92, gpuTemp: 88, vram: [15.4, 16], ram: [30.1, 32] })
await shot('long-name', { game: 'The Elder Scrolls V: Skyrim Special Edition — Anniversary Upgrade with every creation installed', gpuName: 'GeForce RTX 4090 Laptop GPU' })
d = await shot('many-apps', { apps: [{ name: 'Cyberpunk 2077', level: 1, game: true }, { name: 'Discord', exe: 'C:\\Windows\\System32\\mmc.exe', level: 0.4 }, { name: 'Spotify', level: 0.25, muted: true }, { name: 'Steam', level: 0.8 }, { name: 'Google Chrome', level: 0.6 }, { name: 'OBS Studio', level: 0.9 }, { name: 'Microsoft Teams', level: 0.5 }, { name: 'System sounds', level: 1 }] })
is('eight apps still fit on a 1920×1080 screen', inside(d.sound, { x: 0, y: 0, w: 1920, h: 1080 }), d.sound)
d = await shot('opening', { t: 70 }); is('opening at 70 ms: fading in, the cards still sliding in from the sides', d.alpha < 1 && d.capture.x < d.placed.x - 1, d)
d = await shot('going', { out_ms: 60 }); is('going back: fading as the cards draw back a touch', d.alpha < 0.8, d)
d = await shot('calm', { t: 10, calm: true }); is('Less motion: there at once, in place', d.alpha === 1 && Math.abs(d.capture.x - d.placed.x) < 0.5, d)
d = await shot('150', { scale: 1.5 }); is('at 150% (2880×1620) the cards are half as big again and still fit', d.w === 2880 && inside(d.sound, { x: 0, y: 0, w: d.w, h: d.h }), d)
d = await shot('4k-200', { scale: 2, w: 3840, h: 2160 }); is('4K at 200%', inside(d.perf, { x: 0, y: 0, w: d.w, h: d.h }) && inside(d.sound, { x: 0, y: 0, w: d.w, h: d.h }), d)
d = await shot('ultrawide', { w: 3440, h: 1440 }); is('an ultrawide screen: cards at the sides, the game clear in the middle', d.sound.x > 2800 && inside(d.hint, { x: 0, y: 0, w: d.w, h: d.h }), d)
d = await shot('1366', { w: 1366, h: 768 }); is('a small 1366×768 screen: everything still on it', [d.top, d.capture, d.perf, d.sound].every(r => inside(r, { x: 0, y: 0, w: d.w, h: d.h })), d)
await shot('chip', { chip: true, recSeconds: 12, t: 0, out_ms: 120 })
d = (await ask({ do: 'gamebar.test.render', frames: 30 })).data; is(`one moment of the overlay draws in ${d.ms.toFixed(1)} ms (60 frames a second needs under 16.7)`, d.ms < 16.7, d.ms)
d = (await ask({ do: 'gamebar.test.render', frames: 30, t: 60 })).data; is(`  while the cards slide in: ${d.ms.toFixed(1)} ms`, d.ms < 16.7, d.ms)
console.log(`gamebar: ${good} passed, ${bad} failed`)
await ask({ do: 'quit' }).catch(() => {}); process.exit(bad ? 1 : 0)
