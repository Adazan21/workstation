// Workstation's own stand-ins for Windows apps that need Explorer: the screen snip (src/shell/Snip.cs, SnipView.cs), the clock's
// alarms and timers (Clock.cs, ClockCard.cs), the launcher's entries for them (OwnApps.cs) and the calculator's maths (calc.js), checked
// against the test-mode shell core. Test mode never shows the overlay or the alarm card, never plays a sound, never touches the clipboard
// and never writes into your Pictures: snips and clock.json go to a temp folder (WS_TOOLS_DIR). Nothing opens on the screen or takes the
// keyboard. Pictures of the overlay and the card are drawn straight into files.
//   node tests/shell-tools-test.mjs            (temp folders only)
//   node tests/shell-tools-test.mjs --shots    (also saves the pictures in shots\, named tools-*)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID || 'tools'
const SHOTS = process.argv.includes('--shots') ? path.join(root, 'shots') : null
let good = 0, bad = 0; const is = (n, ok, x = '') => { ok ? good++ : bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-tools-'))), tools = path.join(tmp, 'tools')
const kids = []; process.on('exit', () => { for (const k of kids) try { k.kill() } catch { } })

// ---- the calculator's maths first (pure; no core needed)
try { const { calcChecks } = await import('./shell-tools-calc.mjs'); await calcChecks(is) } catch (e) { is('the calculator checks load', false, e.stack) }

// ---- a test-mode core of our own, with its own temp folder
async function startCore() {
  const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id, WS_TOOLS_DIR: tools } }); kids.push(core)
  await new Promise((r, j) => { const t = setTimeout(() => j(Error('the test core did not start')), 15000); readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); r() } }) })
  const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise((r, j) => { sock.once('connect', r); sock.once('error', j) })
  const waiting = new Map(), events = []; let n = 0
  readline.createInterface({ input: sock }).on('line', l => { const o = JSON.parse(l); if (o.ev) events.push(o); else if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } })
  const ask = (q, ms = 20000) => new Promise(r => { const i = ++n; const t = setTimeout(() => { waiting.delete(i); r({ ok: false, error: 'no answer' }) }, ms); waiting.set(i, o => { clearTimeout(t); r(o) }); sock.write(JSON.stringify({ id: i, ...q }) + '\n') })
  const heard = async (ev, f = () => true, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { const e = events.find(x => x.ev === ev && f(x.data)); if (e) { events.splice(events.indexOf(e), 1); return e.data } await nap(30) } return null }
  return { core, sock, ask, heard, events, quit: async () => { await ask({ do: 'quit' }); sock.destroy(); await new Promise(r => { if (core.exitCode != null) r(); else core.once('exit', r); setTimeout(r, 4000) }) } }
}
let C = await startCore(); let { ask, heard } = C

let a = await ask({ do: 'hello' }); is('the snip and clock parts are loaded', a.ok && a.data.parts.includes('snip') && a.data.parts.includes('clock'), a)

// ================= the screen snip
a = await ask({ do: 'snip.start', from: 'keys' }); is('test mode never shows the overlay: it only says it would', a.ok && a.data.would === 'overlay' && a.data.from === 'keys', a)
a = await ask({ do: 'keys.do', action: 'screenclip' }); is('Win+Shift+S in test mode says what it would do', a.ok && a.data.would === 'screenclip', a)
a = await ask({ do: 'snip.folder' }); is('snips go to Pictures\\Screenshots; in test mode a temp folder of its own', a.ok && a.data.folder === path.join(tools, 'Screenshots'), a)
a = await ask({ do: 'snip.test.capture' })
is('the real screens can be captured into memory (nothing saved, nothing shown)', a.ok && a.data.w > 100 && a.data.h > 100 && a.data.screens.length >= 1, a)
if (a.ok) {
  const v = a.data.virt, S = a.data.screens
  is('the picture is exactly as big as all the screens together, in real pixels', a.data.w === v.R - v.L && a.data.h === v.B - v.T, a.data)
  is('every screen lies inside it', S.every(s => s.rect.L >= v.L && s.rect.T >= v.T && s.rect.R <= v.R && s.rect.B <= v.B), S)
  is('one screen is the main one', S.filter(s => s.Primary).length === 1, S)
  is('each screen knows its own scaling (100% or more)', S.every(s => s.Scale >= 1 && s.Scale <= 5), S)
  is('the captured picture is not blank', a.data.lit === true)
}
// cutting: a made-up picture whose every pixel says where it was (red = x, green = y, blue = the 256s), cut the way a snip cuts
const px = (x, y) => [x & 255, y & 255, (((x >> 8) & 15) << 4) | ((y >> 8) & 15)]
const crop = async (virt, sel) => (await ask({ do: 'snip.test.crop', virt, sel })).data
const VIRTS = [{ x: 0, y: 0, w: 1920, h: 1080 }, { x: -1280, y: -200, w: 4480, h: 1640 }, { x: 0, y: -1440, w: 2560, h: 2520 }, { x: -3840, y: 0, w: 7680, h: 2160 }]
for (const v of VIRTS) {
  for (const [L, T, w, h] of [[10, 10, 300, 200], [0, 0, 1, 1], [500, 400, 1024, 768], [1700, 900, 220, 180], [-50, -50, 120, 90], [100, 300, 2, 600]]) {
    const sel = { L: v.x + L, T: v.y + T, R: v.x + L + w, B: v.y + T + h }, c = await crop(v, sel)
    const l = Math.max(0, L), t = Math.max(0, T), r = Math.min(v.w, L + w), b = Math.min(v.h, T + h)
    if (r <= l || b <= t) { is(`a snip off every screen gives nothing (screens at ${v.x},${v.y})`, c == null, c); continue }
    is(`a ${w}x${h} snip at ${L},${T} on screens starting at ${v.x},${v.y} is cut to the right size`, c && c.w === r - l && c.h === b - t, c)
    is(`  and its corners are the right pixels`, c && JSON.stringify(c.tl) === JSON.stringify(px(l, t)) && JSON.stringify(c.br) === JSON.stringify(px(r - 1, b - 1)), JSON.stringify(c) + ' want ' + JSON.stringify([px(l, t), px(r - 1, b - 1)]))
  }
  is(`a snip entirely off the screens (starting at ${v.x},${v.y}) gives nothing`, await crop(v, { L: v.x + v.w + 10, T: v.y, R: v.x + v.w + 60, B: v.y + 50 }) == null)
}
// names never write over another file
const names = (await ask({ do: 'snip.test.save', dir: path.join(tmp, 'names'), n: 4 })).data ?? []
is('snips are named as Windows names them, the date and time', names[0] === 'Screenshot 2026-12-29 103015.png', names)
is('a second snip in the same second gets " (2)", then " (3)"...', JSON.stringify(names.slice(1)) === JSON.stringify(['Screenshot 2026-12-29 103015 (2).png', 'Screenshot 2026-12-29 103015 (3).png', 'Screenshot 2026-12-29 103015 (4).png']), names)
fs.writeFileSync(path.join(tmp, 'names', 'Screenshot 2026-12-29 103015 (5).png'), 'mine')
const more = (await ask({ do: 'snip.test.save', dir: path.join(tmp, 'names'), n: 2 })).data ?? []
is('a name you already have is skipped, and your file is left exactly as it was', JSON.stringify(more) === JSON.stringify(['Screenshot 2026-12-29 103015 (6).png', 'Screenshot 2026-12-29 103015 (7).png']) && fs.readFileSync(path.join(tmp, 'names', 'Screenshot 2026-12-29 103015 (5).png'), 'utf8') === 'mine', more)
is('every saved snip is a real picture', fs.readdirSync(path.join(tmp, 'names')).filter(f => f !== 'Screenshot 2026-12-29 103015 (5).png').every(f => fs.readFileSync(path.join(tmp, 'names', f)).subarray(1, 4).toString() === 'PNG'))
// the window under the hand
const WINS = [{ L: 100, T: 100, R: 600, B: 500, title: 'top' }, { L: 300, T: 300, R: 900, B: 800, title: 'under' }, { L: -800, T: 0, R: -10, B: 600, title: 'left screen' }]
for (const [x, y, want] of [[150, 150, 0], [400, 400, 0], [700, 700, 1], [899, 799, 1], [900, 800, -1], [50, 50, -1], [-400, 300, 2], [-10, 300, -1], [599, 499, 0], [600, 499, 1]])
  is(`the window under ${x},${y} is ${want < 0 ? 'none' : WINS[want].title}`, (await ask({ do: 'snip.test.pick', wins: WINS, x, y })).data === want)
// pictures of the overlay, drawn into files (never shown)
const pic = name => path.join(SHOTS ?? path.join(tmp, 'shots'), 'tools-' + name + '.png')
const render = async (name, q) => { const r = await ask({ do: 'snip.test.render', out: pic(name), ...q }); return r.ok ? r.data : (is('the overlay picture ' + name + ' is drawn', false, r.error), null) }
const inside = (r, o) => r.L >= o.L - .5 && r.T >= o.T - .5 && r.R <= o.R + .5 && r.B <= o.B + .5
const apart = l => l.every((x, i) => l.every((y, j) => i >= j || x.R <= y.L + .5 || y.R <= x.L + .5))
const CASES = [
  ['snip-area', { mode: 'area', sel: { L: 300, T: 240, R: 1100, B: 700 }, dragging: true, mouse: { x: 1100, y: 700 } }],
  ['snip-start', { mode: 'area', mouse: { x: 900, y: 500 } }],
  ['snip-window', { mode: 'window', mouse: { x: 1300, y: 600 } }],
  ['snip-screen', { mode: 'screen', mouse: { x: 900, y: 500 }, hot: 3 }],
  ['snip-area-150', { mode: 'area', sel: { L: 200, T: 200, R: 900, B: 640 }, dragging: true, scale: 1.5, mouse: { x: 900, y: 640 } }],
  ['snip-two-screens', { mode: 'area', two: true, sel: { L: 1500, T: 300, R: 2700, B: 900 }, dragging: true, mouse: { x: 2700, y: 900 } }],
  ['snip-two-second', { mode: 'window', two: true, mouse: { x: 2600, y: 700 } }],
  ['snip-small', { mode: 'area', sel: { L: 1800, T: 1000, R: 1840, B: 1060 }, dragging: true, mouse: { x: 1840, y: 1060 } }],
]
for (const [name, q] of CASES) {
  const r = await render(name, q); if (!r) continue
  is(`overlay picture ${name}: drawn at the size of all the screens`, r.w >= 1920 && r.h >= 1080 && fs.existsSync(pic(name)), r)
  is(`  its four choices sit inside the bar, none on another`, r.buttons.length === 4 && r.buttons.every(b => inside(b, r.bar)) && apart(r.buttons), r)
  is(`  the bar stands at the top of its screen, on it`, r.bar.T >= 10 && r.bar.T < 80 * (q.scale ?? (q.two && r.bar.L > 1920 ? 1.5 : 1)) + 40, r.bar)
  if (r.hint) is(`  the hint stands under the bar, not on it`, r.hint.T >= r.bar.B && r.hint.L >= r.bar.L - 400, r)
  if (q.dragging) is(`  while dragging the hint steps aside`, r.hint == null, r)
  if (q.mode === 'window') is(`  in Window mode the window under the hand is lit`, r.lit != null && r.lit.R - r.lit.L > 300, r.lit)
  if (q.mode === 'screen') is(`  in Screen mode the screen under the hand is lit`, r.lit != null && r.lit.L === 0 && r.lit.R === 1920, r.lit)
}
{ const r = await render('snip-real', { mode: 'area', real: true, sel: { L: 120, T: 120, R: 820, B: 520 }, dragging: true }); is('the overlay can be drawn over the real screens too (into a file only)', !!r && r.w > 100, r) }

// a whole-screen snip (Print Screen): in test mode only into a temp folder, never the clipboard
C.events.length = 0
a = await ask({ do: 'snip.screen', from: 'keys', dir: path.join(tools, 'Screenshots') })
is('Print Screen in test mode captures every screen into the temp folder, and never the clipboard', a.ok && a.data.path && fs.existsSync(a.data.path) && a.data.clipboard === false && a.data.path.startsWith(tools), a)
let ev = await heard('snip.done'); const shotPath = a.data?.path
is('and the screen is told: snip.done with the file, its size and a small picture', ev && ev.path === shotPath && ev.kind === 'all' && ev.w === a.data.w && ev.test === true && /^data:image\/png;base64,/.test(ev.thumb ?? '') && ev.clipboard === false, ev && { ...ev, thumb: ev.thumb?.slice(0, 40) })
is('the small picture is small', ev && ev.thumb.length < 400000, ev?.thumb?.length)
a = await ask({ do: 'snip.screen', from: 'keys' }); is('without a folder, test mode keeps it in memory only', a.ok && a.data.path == null && a.data.w > 0, a)
a = await ask({ do: 'snip.picture', path: shotPath }); is('a saved snip can be shown on the screen (snip.picture)', a.ok && /^data:image\/png;base64,/.test(a.data.png) && a.data.w > 100, a.error)
a = await ask({ do: 'snip.picture', path: path.join(root, 'README.txt') }); is('any other file is refused', !a.ok && /isn't one of your snips/.test(a.error), a)
a = await ask({ do: 'snip.picture', path: path.join(tools, 'Screenshots', '..', '..', 'x.png') }); is('a path that climbs out of the folder is refused', !a.ok, a)
const tiny = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mP8z8DwnwEJMDGgAUYGBgAo8AMBmRvDfQAAAABJRU5ErkJggg=='
a = await ask({ do: 'snip.save', png: tiny, near: shotPath }); const m1 = a.data?.path
is('a marked-up copy is saved beside the snip as "(marked up)"', a.ok && m1 && path.dirname(m1) === path.dirname(shotPath) && m1.endsWith(path.basename(shotPath, '.png') + ' (marked up).png') && fs.existsSync(shotPath), a)
a = await ask({ do: 'snip.save', png: tiny, near: shotPath }); is('a second marked-up copy never writes over the first', a.ok && a.data.path.endsWith(' (marked up) (2).png') && fs.existsSync(m1), a)
ev = await heard('snip.done', d => d.kind === 'markup'); is('and the screen hears of it (kind markup)', !!ev)
a = await ask({ do: 'snip.save', png: 'data:text/plain;base64,aGk=', near: shotPath }); is('something that is not a picture is refused', !a.ok, a)
a = await ask({ do: 'snip.save', png: tiny, near: path.join(root, 'README.txt') }); is('a marked-up copy can only go beside a snip', !a.ok, a)

// Print Screen and its neighbours
const dk = async (o) => (await ask({ do: 'keys.decide', vk: 0x2C, ...o })).data
is('Print Screen copies and saves every screen when Windows\' "Print Screen opens screen capture" is off', await dk({}) === 'screenshot')
is('Print Screen opens the snip overlay when that setting is on', await dk({ printSnips: true }) === 'screenclip')
is('Win+Print Screen copies and saves every screen', await dk({ win: true }) === 'screenshot' && await dk({ win: true, printSnips: true }) === 'screenshot')
is('Alt+Print Screen (the window in front) is left to Windows, which still does it', await dk({ alt: true }) === null && await dk({ alt: true, printSnips: true }) === null)
is('Ctrl+Print Screen and Shift+Print Screen are left alone', await dk({ ctrl: true }) === null && await dk({ shift: true }) === null && await dk({ win: true, ctrl: true }) === null)
is('Win+Shift+S is the snip overlay', (await ask({ do: 'keys.decide', vk: 0x53, win: true, shift: true })).data === 'screenclip')
a = await ask({ do: 'keys.printsnips' }); is('Windows\' Print Screen setting can be read (on or off)', a.ok && typeof a.data === 'boolean', a)

// ================= the launcher's own entries
a = await ask({ do: 'apps.list' }, 60000); const apps = a.data?.apps ?? []
for (const [sp, name] of [['calc', /^Calculator$/], ['clock', /^(Clock|Alarms & Clock)$/], ['snip', /^Screen snip$/]]) {
  const x = apps.filter(p => p.special === sp)
  is(`the launcher's list has a ${sp} that opens ours`, x.length === 1 && name.test(x[0].name), x)
}
is('ours stand in only where Windows\' own is missing (never two calculators)', apps.filter(p => /calculator/i.test(p.name)).length <= 1, apps.filter(p => /calculator/i.test(p.name)))
for (const sp of ['calc', 'clock', 'snip']) {
  const x = apps.find(p => p.special === sp); if (!x) continue
  a = await ask({ do: 'apps.launch', app: x.id }); is(`opening ${x.name} from the launcher answers "handled: ${sp}" (the screen opens it; nothing starts)`, a.ok && a.data.handled === sp && a.data.pid === 0, a)
  a = await ask({ do: 'apps.icon', app: x.id }); is(`${x.name} has a picture`, a.ok && /^data:image\/png;base64,/.test(a.data.png ?? ''), a)
}

// ================= the clock
const H = 3600e3, MIN = 60e3
a = await ask({ do: 'clock.state' }); is('the clock starts empty in a fresh folder', a.ok && a.data.alarms.length === 0 && a.data.timers.length === 0 && a.data.ringing.length === 0 && a.data.test === true, a)
is('it lists the alarm sounds Windows has', a.data?.sounds?.length === 10 && a.data.sounds[0].id === 'Alarm01' && a.data.sounds[0].name === 'Alarm 1')
// when an alarm rings next: against a plain reference, in UTC, for many times and days
const next = async (time, days, from, tz = 'UTC') => (await ask({ do: 'clock.next', time, days, from, tz })).data?.next
const ref = (time, days, from) => { const [h, m] = time.split(':').map(Number), d = new Date(from); for (let i = 0; i <= 8; i++) { const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + i, h, m); if (days.length && !days.includes(new Date(t).getUTCDay())) continue; if (t > from) return t } return 0 }
const BASE = Date.UTC(2026, 11, 29, 6, 0) /* a Tuesday */
let agree = 0, total = 0, firstBad = null
for (const time of ['00:00', '06:00', '06:01', '07:30', '12:00', '23:59']) for (const days of [[], [1], [2], [0, 6], [1, 2, 3, 4, 5], [3, 5], [0, 1, 2, 3, 4, 5, 6]]) for (const off of [0, 1, 59 * MIN, 90 * MIN, 18 * H, 30 * H, 4 * 24 * H + 7 * MIN]) {
  const from = BASE + off, got = await next(time, days, from), want = ref(time, days, from); total++; if (got === want) agree++; else firstBad ??= { time, days, from, got, want }
}
is(`the next ring is right for ${total} times, days and moments (UTC)`, agree === total, firstBad)
is('a once-only alarm rings at the next such time', await next('07:30', [], BASE) === Date.UTC(2026, 11, 29, 7, 30))
is('one already past today rings tomorrow', await next('05:00', [], BASE) === Date.UTC(2026, 11, 30, 5, 0))
is('an alarm exactly now rings tomorrow, never twice', await next('06:00', [], BASE) === Date.UTC(2026, 11, 30, 6, 0))
is('Mondays only, from a Tuesday: next Monday', await next('07:30', [1], BASE) === Date.UTC(2027, 0, 4, 7, 30))
is('in your own time zone: 7:30 in Los Angeles in winter is 15:30 UTC', await next('07:30', [], BASE, 'Pacific Standard Time') === Date.UTC(2026, 11, 29, 15, 30))
is('the morning the clocks go forward, 2:30 (which never happens) rings at 3:30', await next('02:30', [], Date.UTC(2027, 2, 14, 8, 0), 'Pacific Standard Time') === Date.UTC(2027, 2, 14, 10, 30))
is('the night the clocks go back, 1:30 (which happens twice) rings the first time', await next('01:30', [], Date.UTC(2026, 10, 1, 7, 0), 'Pacific Standard Time') === Date.UTC(2026, 10, 1, 8, 30))
is('in summer it follows summer time (7:30 is 14:30 UTC)', await next('07:30', [], Date.UTC(2027, 6, 1, 0, 0), 'Pacific Standard Time') === Date.UTC(2027, 6, 1, 14, 30))
is('Tokyo has no summer time: 7:30 is 22:30 UTC the day before', await next('07:30', [], Date.UTC(2026, 11, 29, 0, 0), 'Tokyo Standard Time') === Date.UTC(2026, 11, 29, 22, 30))
for (const bad of ['7', '24:00', '12:60', 'noon', '', '1:2']) { const r = await ask({ do: 'clock.next', time: bad, days: [], from: BASE }); is(`"${bad}" is not a time`, !r.ok, r) }
// saving alarms
for (const bad of ['25:00', 'seven', '7:5', '']) { const r = await ask({ do: 'clock.alarm.save', alarm: { time: bad } }); is(`an alarm at "${bad}" is refused plainly`, !r.ok && /isn't a time/.test(r.error), r) }
a = await ask({ do: 'clock.alarm.save', alarm: { time: '7:05', label: 'x'.repeat(200), days: [1, 1, 3, 9, -1, 5], sound: 'Alarm03', snooze: 99 } }); const A1 = a.data?.alarm
is('an alarm is saved with its time written 07:05', a.ok && A1.time === '07:05', a)
is('  its days are kept once each, in order, and impossible ones left out', JSON.stringify(A1?.days) === '[1,3,5]', A1)
is('  a long label is cut to 80 letters, the sound kept, the snooze kept between 1 and 60 minutes', A1?.label.length === 80 && A1.sound === 'Alarm03' && A1.snooze === 60, A1)
is('  it is on, and knows when it rings next', A1?.on === true && A1.next > Date.now(), A1)
ev = await heard('clock.changed'); is('every change is told to the screen (clock.changed) with the whole state', ev && ev.alarms.length === 1)
a = await ask({ do: 'clock.alarm.save', alarm: { id: A1?.id, time: '08:15', label: 'Gym', days: [], sound: 'nonsense' } }); is('saving with its id changes that alarm, not a new one', a.ok && a.data.alarms.length === 1 && a.data.alarm.time === '08:15' && a.data.alarm.label === 'Gym' && a.data.alarm.sound === 'Alarm03', a)
a = await ask({ do: 'clock.alarm.on', alarm: A1?.id, on: false }); is('switching it off clears when it rings', a.ok && a.data.alarms[0].on === false && a.data.alarms[0].next === 0, a)
a = await ask({ do: 'clock.alarm.on', alarm: A1?.id, on: true }); is('and on again sets it', a.ok && a.data.alarms[0].next > Date.now())
a = await ask({ do: 'clock.alarm.on', alarm: 'nope', on: true }); is('an alarm that isn\'t there is said plainly', !a.ok && /no alarm/.test(a.error))
// ringing, snoozing, stopping (pretend time; never heard, never shown)
const at = async ms => (await ask({ do: 'clock.test.now', ms })).data
let s = (await ask({ do: 'clock.state' })).data, nx = s.alarms[0].next
C.events.length = 0; s = await at(nx + 2000)
is('when its time comes it rings', s.ringing.length === 1 && s.ringing[0].id === A1?.id && s.ringing[0].kind === 'alarm' && s.ringing[0].label === 'Gym', s.ringing)
ev = await heard('clock.ringing'); is('  and the screen is told (clock.ringing)', ev && ev.id === A1?.id && ev.time === '08:15', ev)
is('  a once-only alarm is off once it has rung', s.alarms[0].on === false && s.alarms[0].next === 0, s.alarms[0])
s = (await ask({ do: 'clock.snooze', ring: A1?.id })).data; const until = s.ringing[0]?.until
is('Snooze quiets it for its snooze time (60 minutes here)', until && Math.abs(until - (nx + 2000 + 60 * MIN)) < 3000, s.ringing)
ev = await heard('clock.done', d => d.how === 'snoozed'); is('  told as snoozed', !!ev)
s = await at(until - 5000); is('  it stays quiet until then', s.ringing[0].until === until)
s = await at(until + 1500); is('  then rings again', s.ringing[0].until === 0 && s.ringing[0].snoozes === 1, s.ringing)
ev = await heard('clock.ringing'); is('  told again', !!ev)
s = (await ask({ do: 'clock.stop', ring: A1?.id })).data; is('Stop ends it', s.ringing.length === 0)
ev = await heard('clock.done', d => d.how === 'stopped'); is('  told as stopped', ev && ev.id === A1?.id)
a = await ask({ do: 'clock.stop', ring: A1?.id }); is('stopping again does nothing and is no error', a.ok && a.data.ringing.length === 0)
a = await ask({ do: 'clock.snooze', ring: A1?.id }); is('snoozing what isn\'t ringing is said plainly', !a.ok && /nothing is ringing/.test(a.error))
// a repeating alarm, missed while the PC slept, and ringing that nobody answers
a = await ask({ do: 'clock.alarm.save', alarm: { time: '06:30', label: 'Weekdays', days: [1, 2, 3, 4, 5] } }); const A2 = a.data.alarm
s = await at(A2.next + 20 * MIN); ev = await heard('clock.done', d => d.id === A2.id)
is('an alarm found more than 15 minutes late (the PC was asleep) is told as missed, not rung hours late', ev && ev.how === 'missed' && !s.ringing.some(r => r.id === A2.id), ev)
const a2 = s.alarms.find(x => x.id === A2.id); is('  a repeating alarm stays on and moves to its next day', a2.on && a2.next > A2.next + 20 * MIN && a2.next - A2.next <= 4 * 24 * H, a2)
s = await at(a2.next + 30 * 1000); is('a repeating alarm rings on its day', s.ringing.some(r => r.id === A2.id))
s = await at(a2.next + 11 * MIN); ev = await heard('clock.done', d => d.id === A2.id && d.how === 'missed')
is('ringing that nobody answers stops by itself after 10 minutes, told as missed', ev && !s.ringing.some(r => r.id === A2.id), ev)
a = await ask({ do: 'clock.alarm.delete', alarm: A2.id }); is('an alarm can be deleted', a.ok && !a.data.alarms.some(x => x.id === A2.id))
// timers
const T0 = Date.now() + 1000 * H; await at(T0)
for (const bad of [0, 999, 100 * H]) { const r = await ask({ do: 'clock.timer.save', timer: { ms: bad } }); is(`a timer of ${bad} ms is refused plainly`, !r.ok && /from 1 second/.test(r.error), r) }
a = await ask({ do: 'clock.timer.save', timer: { label: 'Tea', ms: 3 * MIN } }); const T1 = a.data.timer
is('a timer is saved, ready to start, with all its time left', a.ok && T1.ms === 3 * MIN && T1.left === 3 * MIN && !T1.running, T1)
s = (await ask({ do: 'clock.timer.start', timer: T1.id })).data; let t1 = s.timers[0]
is('starting it sets when it ends', t1.running && Math.abs(t1.endsAt - (T0 + 3 * MIN)) < 3000, t1)
s = await at(T0 + MIN); t1 = s.timers[0]; is('a minute later two minutes are left', Math.abs(t1.left - 2 * MIN) < 3000, t1)
s = (await ask({ do: 'clock.timer.pause', timer: T1.id })).data; t1 = s.timers[0]; is('pausing keeps what is left', !t1.running && Math.abs(t1.left - 2 * MIN) < 3000 && t1.endsAt === 0, t1)
s = await at(T0 + 10 * MIN); is('a paused timer never rings', s.ringing.length === 0 && Math.abs(s.timers[0].left - 2 * MIN) < 3000)
s = (await ask({ do: 'clock.timer.start', timer: T1.id })).data; t1 = s.timers[0]; is('starting again goes on from there', t1.running && Math.abs(t1.endsAt - (T0 + 12 * MIN)) < 3000, t1)
C.events.length = 0; s = await at(T0 + 12 * MIN + 1200)
is('when it ends it rings', s.ringing.some(r => r.id === T1.id && r.kind === 'timer' && r.label === 'Tea'), s.ringing)
is('  and is ready to go again with its full time', !s.timers[0].running && s.timers[0].left === 3 * MIN)
s = (await ask({ do: 'clock.snooze', ring: T1.id })).data; is('a timer\'s snooze is a minute', Math.abs(s.ringing[0].until - (T0 + 13 * MIN + 1200)) < 3000, s.ringing)
s = (await ask({ do: 'clock.timer.reset', timer: T1.id })).data; is('resetting it ends the ringing too', s.ringing.length === 0)
a = await ask({ do: 'clock.timer.save', timer: { id: T1.id, label: 'Eggs', ms: 7 * MIN } }); is('a timer can be changed', a.ok && a.data.timer.label === 'Eggs' && a.data.timer.ms === 7 * MIN && a.data.timer.left === 7 * MIN)
// the stopwatch
await at(T0 + 20 * MIN); s = (await ask({ do: 'clock.watch', action: 'start' })).data; is('the stopwatch starts', s.watch.running && s.watch.elapsed < 2000)
await at(T0 + 20 * MIN + 5000); s = (await ask({ do: 'clock.watch', action: 'lap' })).data; is('a lap keeps the time at that moment', s.watch.laps.length === 1 && Math.abs(s.watch.laps[0] - 5000) < 1500, s.watch)
await at(T0 + 20 * MIN + 12000); s = (await ask({ do: 'clock.watch', action: 'lap' })).data; is('a second lap', s.watch.laps.length === 2 && Math.abs(s.watch.laps[1] - 12000) < 1500, s.watch)
s = (await ask({ do: 'clock.watch', action: 'pause' })).data; const held = s.watch.elapsed; is('pausing keeps the time', !s.watch.running && Math.abs(held - 12000) < 1500)
await at(T0 + 25 * MIN); s = (await ask({ do: 'clock.state' })).data; is('  and it stays still while paused', s.watch.elapsed === held)
s = (await ask({ do: 'clock.watch', action: 'lap' })).data; is('no lap while paused', s.watch.laps.length === 2)
s = (await ask({ do: 'clock.watch', action: 'start' })).data; await at(T0 + 25 * MIN + 3000); s = (await ask({ do: 'clock.state' })).data
is('starting again carries on from there', s.watch.running && Math.abs(s.watch.elapsed - held - 3000) < 1500, s.watch)
a = await ask({ do: 'clock.watch', action: 'explode' }); is('an unknown stopwatch action is refused', !a.ok)
// world clocks
a = await ask({ do: 'clock.zones', zones: [{ tz: 'Asia/Tokyo', name: 'Tokyo' }, { tz: 'America/Argentina/Buenos_Aires', name: 'Buenos Aires' }, { tz: 'Etc/GMT+5', name: 'GMT+5' }, { tz: 'not a zone!', name: 'Bad' }, { tz: '../x', name: 'Bad too' }] })
is('world clocks are kept; names that aren\'t time zones are left out', a.ok && a.data.zones.map(z => z.name).join() === 'Tokyo,Buenos Aires,GMT+5' && a.data.zones.every(z => z.id), a.data?.zones)
// test mode is silent
a = await ask({ do: 'clock.preview', sound: 'Alarm05' }); is('test mode never plays a sound (preview says what it would play)', a.ok && a.data.would === 'Alarm05', a)
// pictures of the ringing card (never shown)
for (const [name, q] of [['card-alarm', { kind: 'alarm', time: '07:30', label: 'Gym before work', snooze: 10 }], ['card-timer', { kind: 'timer', label: 'Tea' }], ['card-long', { kind: 'alarm', time: '23:45', label: 'Take the bins out and bring the washing in before it rains — and call Mum back about Sunday lunch', snooze: 15, hot: 1 }], ['card-150', { kind: 'alarm', time: '06:00', label: 'Flight to Lisbon', scale: 1.5, hot: 0 }]]) {
  const r = await ask({ do: 'clock.card.render', out: pic(name), ...q })
  is(`the ringing card picture ${name} is drawn`, r.ok && fs.existsSync(pic(name)), r)
  if (r.ok) is(`  its Snooze and Stop buttons sit side by side inside it`, r.data.buttons.length === 2 && r.data.buttons[0].R < r.data.buttons[1].L && r.data.buttons[1].R <= r.data.w && r.data.buttons.every(b => b.B <= r.data.h), r.data)
}
a = await ask({ do: 'clock.alarm.save', alarm: { time: '09:00', label: 'Survives' } }); const A3 = a.data.alarm
s = await at(A3.next + 1000); is('one more ringing before the restart', s.ringing.some(r => r.id === A3.id))

// ================= everything survives a restart
const saved = JSON.parse(fs.readFileSync(path.join(tools, 'clock.json'), 'utf8'))
is('the clock is kept in a file of its own (data\\clock.json; the temp folder in test mode)', saved.alarms.length >= 2 && saved.timers.length === 1)
await C.quit(); C = await startCore(); ({ ask, heard } = C)
s = (await ask({ do: 'clock.state' })).data
is('after a restart the alarms are all still there', s.alarms.length === saved.alarms.length && s.alarms.some(x => x.label === 'Gym') && s.alarms.some(x => x.id === A3.id))
is('  so are the timers and the world clocks', s.timers.length === 1 && s.timers[0].label === 'Eggs' && s.zones.length === 3)
is('  and the stopwatch, still counting', s.watch.running && s.watch.laps.length === 2)
is('  and what was ringing still rings', s.ringing.some(r => r.id === A3.id && r.until === 0))
fs.writeFileSync(path.join(tools, 'clock.json'), '{ broken')
await C.quit(); C = await startCore(); ({ ask, heard } = C)
s = (await ask({ do: 'clock.state' })).data; is('a damaged clock file starts fresh, and the damaged one is kept aside', s.alarms.length === 0 && fs.existsSync(path.join(tools, 'clock.json.bad')))

await C.quit(); console.log(`${good} passed, ${bad} failed`); if (SHOTS) console.log('pictures in ' + SHOTS); process.exit(bad ? 1 : 0)
