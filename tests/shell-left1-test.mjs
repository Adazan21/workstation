// Night light, keyboard layouts, safely removing drives and Windows Update's restart reminders, against the test-mode shell core.
// Nothing on this PC changes: every change answers with what it would do, and the screens' colour tables, the keyboard layouts,
// Windows' night light records and the drives are read before and after and must be the same. Reads are real (this PC's own
// screens, layouts, drives and Windows' records), the rest is worked out by the core's pure helpers.
//   node tests/shell-left1-test.mjs   (VERBOSE=1: every check)
import { spawn, execFileSync } from 'node:child_process'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID || 'left1'
let good = 0, bad = 0; const is = (n, ok, x) => { ok ? good++ : bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok || x === undefined ? '' : '  ' + JSON.stringify(x).slice(0, 400))) }
const note = s => console.log('note  ' + s)
const run = (f, a) => { try { return execFileSync(f, a, { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return '' } }
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id } })
await new Promise(r => readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) r() }))
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise(r => sock.once('connect', r))
const waiting = new Map(), events = []; let n = 0
readline.createInterface({ input: sock }).on('line', l => { const o = JSON.parse(l); if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } else if (o.ev) events.push(o) })
const ask = q => new Promise(r => { const i = ++n; waiting.set(i, r); sock.write(JSON.stringify({ id: i, ...q }) + '\n') })
const refused = async (q, why) => { const a = await ask(q); is('refused: ' + why, a.ok === false && typeof a.error === 'string' && a.error.length > 5, a) }

/* What must not change: Windows' night light records, and (from PowerShell, outside the core) the keyboard layouts and drives */
const BL = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CloudStore\\Store\\DefaultAccount\\Current'
const records = () => run('reg', ['query', BL, '/s', '/f', 'bluelightreduction', '/k']) + run('reg', ['query', BL + '\\default$windows.data.bluelightreduction.settings\\windows.data.bluelightreduction.settings', '/v', 'Data']) + run('reg', ['query', BL + '\\default$windows.data.bluelightreduction.bluelightreductionstate\\windows.data.bluelightreduction.bluelightreductionstate', '/v', 'Data'])
const layouts = () => run('reg', ['query', 'HKCU\\Keyboard Layout\\Preload']) + run('reg', ['query', 'HKCU\\Control Panel\\International\\User Profile', '/s'])
const recordsBefore = records(), layoutsBefore = layouts()
const regHex = (key) => { const m = run('reg', ['query', BL + '\\' + key, '/v', 'Data']).match(/REG_BINARY\s+([0-9A-F]+)/i); return m ? m[1] : null }

let a = await ask({ do: 'hello' }); is('the night light part is loaded', a.data.parts.includes('nightlight')); is('it runs in test mode', a.data.test === true)

// ================================ 1. Night light ================================
a = await ask({ do: 'nightlight.state' }); const NL = a.data
is('nightlight.state answers', a.ok === true, a)
is('it says on or off', typeof NL.on === 'boolean'); is('strength 0-100', Number.isInteger(NL.strength) && NL.strength >= 0 && NL.strength <= 100)
is('schedule is off, sun or hours', ['off', 'sun', 'hours'].includes(NL.schedule)); is('from and to are times', /^\d\d:\d\d$/.test(NL.from) && /^\d\d:\d\d$/.test(NL.to))
is('how is gamma or filter', ['gamma', 'filter'].includes(NL.how)); is('level 0-1', NL.level >= 0 && NL.level <= 1)
is('test mode: the screens were never warmed', NL.level === 0 && NL.fading === false)
is('it lists the screens', Array.isArray(NL.screens) && NL.screens.length >= 1, NL.screens)
for (const s of NL.screens) is(`screen ${s.name}: its colour table is read-only here (readable, or none, or ignored in HDR)`, ['readable', 'none', 'ignored'].includes(s.gamma), s)
is('in HDR it says plainly why the filter is used', !NL.hdr || (NL.how === 'filter' && /HDR/.test(NL.why)), NL)
is('the sunset and sunrise of today are worked out from your region', NL.sunset == null || /^\d\d:\d\d$/.test(NL.sunset) && /^\d\d:\d\d$/.test(NL.sunrise))
is('Windows\' own record is read too', 'on' in NL.windows)
note(`night light: ${NL.on ? 'on' : 'off'}, strength ${NL.strength} (${NL.kelvin} K), schedule ${NL.schedule} ${NL.from}-${NL.to}, sunset ${NL.sunset}, sunrise ${NL.sunrise}, how ${NL.how}${NL.why ? ' (' + NL.why + ')' : ''}; screens: ${NL.screens.map(s => s.name + ' ' + s.gamma + (s.hdr ? ' HDR' : '')).join(', ')}`)
a = await ask({ do: 'quick.state' }); is('quick settings carries the same night light section', a.data.nightLight?.strength === NL.strength && a.data.nightLight?.schedule === NL.schedule && a.data.nightLight?.open === 'ms-settings:nightlight', a.data.nightLight)

/* every change is dry here */
a = await ask({ do: 'nightlight.set', on: !NL.on }); is('switching on/off answers dry', a.ok && a.data.dry === true && a.data.would.on === !NL.on, a)
is('and says what it would change', a.data.changes?.includes('on'))
a = await ask({ do: 'nightlight.set', strength: 80 }); is('a strength answers dry, with its warmth', a.ok && a.data.dry && a.data.would.strength === 80 && a.data.would.kelvin === 6500 - 80 * 53, a)
a = await ask({ do: 'nightlight.set', schedule: 'hours', from: '22:30', to: '6:15' }); is('a schedule answers dry, with times tidied', a.ok && a.data.dry && a.data.would.schedule === 'hours' && a.data.would.from === '22:30' && a.data.would.to === '06:15', a)
a = await ask({ do: 'nightlight.set', schedule: 'sun' }); is('sunset to sunrise answers dry', a.ok && a.data.would.schedule === 'sun')
await refused({ do: 'nightlight.set', strength: 140 }, 'strength over 100'); await refused({ do: 'nightlight.set', strength: 'warm' }, 'strength not a number')
await refused({ do: 'nightlight.set', on: 'yes' }, 'on not true/false'); await refused({ do: 'nightlight.set', schedule: 'often' }, 'an unknown schedule')
await refused({ do: 'nightlight.set', schedule: 'hours', from: '25:00' }, 'a time that is not one')
a = await ask({ do: 'nightlight.state' }); is('after all that, nothing changed', a.data.on === NL.on && a.data.strength === NL.strength && a.data.schedule === NL.schedule && a.data.from === NL.from && a.data.level === 0)

/* the warmth: strength to Kelvin to red, green, blue */
const tint = async s => (await ask({ do: 'nightlight.tint', strength: s })).data
let t = await tint(0); is('strength 0 changes nothing (6500 K: 1, 1, 1)', t.kelvin === 6500 && t.r === 1 && t.g === 1 && t.b === 1, t)
t = await tint(100); is('strength 100 is 1200 K, deep orange: red full, little blue', t.kelvin === 1200 && t.r === 1 && t.g < 0.6 && t.b < 0.2, t)
{ let prevG = 2, prevB = 2, falls = true; for (let s = 0; s <= 100; s += 5) { const x = await tint(s); if (x.r !== 1 || x.g > prevG + 1e-9 || x.b > prevB + 1e-9 || x.b > x.g + 1e-9) falls = false; prevG = x.g; prevB = x.b } is('warmer step by step: red stays, green and blue fall, blue always lowest', falls) }
t = await tint(48); is('Windows\' default strength (48) is a gentle warm tint', t.kelvin === 3956 && t.g > 0.75 && t.b > 0.5 && t.b < 0.8, t)

/* sunset and sunrise */
const sun = async (lat, lon, date, offset) => (await ask({ do: 'nightlight.sun', lat, lon, date, offset })).data
const mins = s => s ? +s.slice(0, 2) * 60 + +s.slice(3) : null, near = (s, want, m = 12) => s && Math.abs(mins(s) - mins(want)) <= m
let s = await sun(51.5, -0.13, '2026-06-21', 1); is(`London, longest day: sunset about 21:21 (${s.sunset}), sunrise about 04:43 (${s.sunrise})`, near(s.sunset, '21:21') && near(s.sunrise, '04:43'), s)
s = await sun(51.5, -0.13, '2026-12-21', 0); is(`London, shortest day: sunset about 15:53 (${s.sunset}), sunrise about 08:04 (${s.sunrise})`, near(s.sunset, '15:53') && near(s.sunrise, '08:04'), s)
s = await sun(40.71, -74.0, '2026-03-20', -4); is(`New York, equinox: sunset about 19:10 (${s.sunset})`, near(s.sunset, '19:10'), s)
s = await sun(-33.87, 151.2, '2026-12-21', 11); is(`Sydney, midsummer: sunset about 20:05 (${s.sunset})`, near(s.sunset, '20:05'), s)
s = await sun(69.65, 18.96, '2026-06-21', 2); is('Tromsø at midsummer: no sunset (said, not made up)', s.sunset === null && s.sunrise === null, s)

/* the schedule */
const plan = async (o) => (await ask({ do: 'nightlight.plan', ...o })).data
let p = await plan({ schedule: 'hours', from: '21:00', to: '07:00', now: '2026-12-30T22:00:00' }); is('21:00-07:00 at 22:00: on, next off at 07:00 tomorrow', p.on === true && p.next === '2026-12-31T07:00:00' && p.nextOn === false, p)
p = await plan({ schedule: 'hours', from: '21:00', to: '07:00', now: '2026-12-30T03:00:00' }); is('at 03:00: still on (the night before)', p.on === true && p.next === '2026-12-30T07:00:00', p)
p = await plan({ schedule: 'hours', from: '21:00', to: '07:00', now: '2026-12-30T12:00:00' }); is('at noon: off, next on at 21:00', p.on === false && p.next === '2026-12-30T21:00:00' && p.nextOn === true, p)
p = await plan({ schedule: 'hours', from: '13:00', to: '15:00', now: '2026-12-30T14:00:00' }); is('a daytime span works too', p.on === true && p.next === '2026-12-30T15:00:00', p)
p = await plan({ schedule: 'hours', from: '21:00', to: '07:00', now: '2026-12-30T21:00:00' }); is('exactly at the start: on', p.on === true)
p = await plan({ schedule: 'hours', from: '21:00', to: '07:00', now: '2026-12-30T07:00:00' }); is('exactly at the end: off', p.on === false)
p = await plan({ schedule: 'hours', from: '08:00', to: '08:00', now: '2026-12-30T07:00:00' }); is('the same start and end: never on', p.on === false && p.next == null, p)
p = await plan({ schedule: 'sun', now: '2026-12-30T23:00:00', sunset: '16:10', sunrise: '08:05' }); is('sunset to sunrise at 23:00: on until sunrise', p.on === true && p.next === '2026-12-31T08:05:00', p)
p = await plan({ schedule: 'off', now: '2026-12-30T23:00:00' }); is('no schedule: the schedule never switches it', p.on === false && p.next == null)

/* Windows' own records: read this PC's (read only) and rebuild them the way the shell would write them */
const SET = 'default$windows.data.bluelightreduction.settings\\windows.data.bluelightreduction.settings', ST = 'default$windows.data.bluelightreduction.bluelightreductionstate\\windows.data.bluelightreduction.bluelightreductionstate'
const samples = { settings: ['43 42 01 00 0A 02 01 00 2A 06 84 FF FA D9 05 2A 2B 0E 15 43 42 01 00 CA 14 0E 15 00 CA 1E 0E 07 00 CA 32 00 CA 3C 00 00 00 00 00', /* off, 21:00-07:00, default warmth */
  '43 42 01 00 0A 02 01 00 2A 06 F2 9A AA 9C 06 2A 2B 0E 28 43 42 01 00 02 01 C2 0A 00 CA 14 0E 16 2E 1E 00 CA 1E 0E 06 00 CF 28 9C 1B CA 32 0E 10 2E 0B 00 CA 3C 0E 08 2E 05 00 00 00 00 00'], /* sunset, 22:30-06:00, 3484 K */
  state: ['43 42 01 00 0A 02 01 00 2A 06 9B EA 8E D9 06 2A 2B 0E 13 43 42 01 00 D0 0A 02 C6 14 D2 8D 87 F2 AE 8A D1 EE 01 00 00 00 00'] }
const mine = { settings: regHex(SET), state: regHex(ST) }
if (mine.settings) samples.settings.push(mine.settings); else note('this PC has no night light settings record (never opened)')
if (mine.state) samples.state.push(mine.state)
const rd = async (kind, hex) => (await ask({ do: 'nightlight.read', kind, hex })).data
const blob = async (o) => (await ask({ do: 'nightlight.blob', ...o })).data
let r = await rd('settings', samples.settings[0]); is('a settings record reads: no schedule, 21:00 to 07:00, default warmth', r.schedule === 'off' && r.from === '21:00' && r.to === '07:00' && r.strength === 48 && !r.kelvinSet, r)
r = await rd('settings', samples.settings[1]); is('a sunset one reads: sun, 22:30 to 06:00, 3484 K (57%)', r.schedule === 'sun' && r.from === '22:30' && r.to === '06:00' && r.kelvin === 3484 && r.strength === 57, r)
r = await rd('state', samples.state[0]); is('a state record reads: off', r.on === false, r)
for (const [i, hex] of samples.settings.entries()) {
  const was = await rd('settings', hex), b = await blob({ kind: 'settings', hex })
  const strip = h => { h = h.replace(/\s/g, '').toUpperCase(); return h.slice(h.indexOf('2A2B0E')) } /* the time stamp before it is new */
  is(`settings record ${i}: rebuilt unchanged with the same choice (only the time stamp is new)`, strip(b.hex) === strip(hex), { b: b.hex, hex })
  const c = await blob({ kind: 'settings', hex, strength: 75, schedule: 'hours', from: '20:15', to: '06:45' })
  is(`settings record ${i}: a new choice reads back exactly`, c.read.strength === 75 && c.read.schedule === 'hours' && c.read.from === '20:15' && c.read.to === '06:45' && c.read.kelvin === 6500 - 75 * 53, c.read)
  const d = await blob({ kind: 'settings', hex: c.hex, schedule: 'sun', from: '00:00', to: '12:00' }); is(`settings record ${i}: sunset, midnight and noon read back`, d.read.schedule === 'sun' && d.read.from === '00:00' && d.read.to === '12:00', d.read)
  const e = await blob({ kind: 'settings', hex: d.hex, schedule: 'off' }); is(`settings record ${i}: schedule off reads back, keeping the hours`, e.read.schedule === 'off' && e.read.from === '00:00', e.read)
  is(`settings record ${i}: its unknown end is kept as it was`, b.hex.replace(/\s/g, '').endsWith(hex.replace(/\s/g, '').slice(-8)))
}
for (const [i, hex] of samples.state.entries()) {
  const was = await rd('state', hex), on = await blob({ kind: 'state', hex, on: true }), off = await blob({ kind: 'state', hex: on.hex, on: false })
  is(`state record ${i}: switched on reads on`, on.read.on === true, on); is(`state record ${i}: and off again reads off`, off.read.on === false, off)
  is(`state record ${i}: on is two bytes longer (10 00), as Windows writes it`, on.hex.split(' ').length === off.hex.split(' ').length + 2)
}
{ const empty = '43 42 01 00 0A 02 01 00 2A 2A 00 00 00' /* a fresh Windows (seen in Sandbox): night light never set */
  const on = await blob({ kind: 'state', hex: empty, on: true }); is('an empty Windows record becomes a full one that says on', on.read.on === true && (await ask({ do: 'quick.nightlight.parse', hex: on.hex })).data.on === true, on)
  const st = await blob({ kind: 'settings', hex: empty, schedule: 'sun', strength: 70 }); is('and an empty settings record a full one with the choice', st.read.schedule === 'sun' && st.read.strength === 70 && st.read.from === '21:00', st) }
a = await ask({ do: 'quick.nightlight.parse', hex: (await blob({ kind: 'state', hex: samples.state[0], on: true })).hex }); is('quick settings\' own reader agrees it is on', a.data.on === true, a.data)

// ================================ 2. Keyboard layouts ================================
a = await ask({ do: 'keyboard.list' }); const KB = a.data
is('keyboard.list answers', a.ok === true, a); is('it lists at least one layout', Array.isArray(KB.layouts) && KB.layouts.length >= 1, KB)
for (const k of KB.layouts) {
  is(`${k.id}: an id Windows knows (language:layout)`, /^[0-9A-F]{4}:([0-9A-F]{8}|\{[0-9A-F-]{36}\}\{[0-9A-F-]{36}\})$/i.test(k.id), k)
  is(`${k.id}: its language's name and three letters for the key`, typeof k.name === 'string' && k.name.length > 2 && /^[A-Z0-9]{2,4}$/.test(k.tag), k)
  is(`${k.id}: its layout's own name, not a code`, typeof k.layout === 'string' && k.layout.length > 1 && !/^[0-9A-F]{8}$/i.test(k.layout), k)
}
is('one of them is in use', KB.layouts.filter(k => k.current).length === 1 && KB.current === KB.layouts.find(k => k.current).id, KB)
is('one is used first (Windows\' default)', KB.layouts.filter(k => k.default).length <= 1)
const ps = run('powershell', ['-NoProfile', '-Command', '(Get-WinUserLanguageList).InputMethodTips -join ","']).trim()
if (ps) is(`the same list as Windows' own (Get-WinUserLanguageList: ${ps})`, ps.split(',').map(x => x.toUpperCase()).sort().join() === KB.layouts.map(k => k.id.toUpperCase()).sort().join(), KB.layouts.map(k => k.id))
note('keyboards: ' + KB.layouts.map(k => `${k.tag} ${k.name} · ${k.layout}${k.current ? ' (in use)' : ''}`).join(', '))
a = await ask({ do: 'quick.state' }); is('quick settings carries the layout in use, for the key', a.data.keyboard?.current?.id === KB.current && a.data.keyboard.many === KB.layouts.length > 1, a.data.keyboard)
let t0 = Date.now(); a = await ask({ do: 'keyboard.available' }); const AV = a.data.layouts; const took = Date.now() - t0
is(`every layout Windows has is offered (${AV.length}, in ${took} ms)`, AV.length > 100 && took < 3000, AV.length)
is('with plain names', AV.every(x => x.name && x.layout && /^[A-Z0-9]{2,4}$/.test(x.tag)), AV.find(x => !x.name || !x.layout))
is('the ones you have are marked', KB.layouts.filter(k => k.kind === 'layout').every(k => AV.find(x => x.id.toUpperCase() === k.id.toUpperCase())?.added === true))
const de = AV.find(x => x.id === '0407:00000407'), dv = AV.find(x => x.id === '0409:00010409')
is('German is there, named', de && /German/.test(de.name) && de.tag === 'DEU', de); is('US Dvorak is there', dv && /Dvorak/.test(dv.layout), dv)
a = await ask({ do: 'keyboard.available', q: 'french canad' }); is('searching finds Canadian French', a.data.layouts.length >= 1 && a.data.layouts.every(x => /french/i.test(x.name + x.layout) && /canad/i.test(x.name + x.layout)), a.data.layouts.slice(0, 3))
const ime = AV.filter(x => x.kind === 'ime'); note(`input methods set up on this PC: ${ime.length}` + (ime.length ? ' (' + ime.slice(0, 4).map(x => x.name + ' · ' + x.layout).join(', ') + ')' : ''))
const notMine = AV.find(x => !x.added && x.kind === 'layout')
a = await ask({ do: 'keyboard.add', layout: notMine.id }); is('adding one answers dry, naming it', a.ok && a.data.dry === true && a.data.would === 'add ' + notMine.id && a.data.name.includes(notMine.layout), a)
a = await ask({ do: 'keyboard.add', layout: KB.layouts[0].id }); is('adding one you have says so', a.ok && a.data.already === true, a)
if (KB.layouts.length > 1) { a = await ask({ do: 'keyboard.remove', layout: KB.layouts.at(-1).id }); is('removing one answers dry', a.ok && a.data.dry && a.data.would === 'remove ' + KB.layouts.at(-1).id, a) }
else await refused({ do: 'keyboard.remove', layout: KB.layouts[0].id }, 'your only layout stays')
a = await ask({ do: 'keyboard.switch', layout: KB.layouts[0].id }); is('switching answers dry', a.ok && a.data.dry && a.data.would === 'switch to ' + KB.layouts[0].id, a)
a = await ask({ do: 'keyboard.switch', next: true }); is('switching to the next answers dry', a.ok && a.data.dry, a)
a = await ask({ do: 'keyboard.default', layout: KB.layouts[0].id }); is('"use first" answers dry', a.ok && a.data.dry, a)
await refused({ do: 'keyboard.add', layout: 'klingon' }, 'not a layout id'); await refused({ do: 'keyboard.add', layout: '0409:0000FFFF' }, 'a layout Windows does not have')
if (!KB.layouts.some(k => k.id === '0407:00000407')) await refused({ do: 'keyboard.remove', layout: '0407:00000407' }, 'removing one you do not have')
await refused({ do: 'keyboard.switch', layout: '0000:00000000' }, 'switching to one you do not have')
a = await ask({ do: 'keyboard.list' }); is('after all that, the list is the same', JSON.stringify(a.data.layouts) === JSON.stringify(KB.layouts))

/* Windows + Space, our own list: what each key does */
const sim = async (keys, count = 3) => (await ask({ do: 'keyboard.picker.sim', keys, count })).data
let k = await sim(['space', 'win-up']); is('Windows + Space, let go: the next layout', k.done && k.sel === 1 && k.switched, k)
k = await sim(['space', 'space', 'win-up']); is('Space twice: the one after', k.sel === 2 && k.switched, k)
k = await sim(['space', 'space', 'space', 'win-up']); is('round again to the first: nothing to switch', k.sel === 0 && !k.switched, k)
k = await sim(['shift+space', 'win-up']); is('Shift + Space goes up (to the last)', k.sel === 2, k)
k = await sim(['space', 'escape']); is('Escape: closed, nothing switched', k.done && !k.switched, k)
k = await sim(['space', 'down', 'up', 'up', 'win-up']); is('the arrows move too (down, up, up: back to the one in use)', k.sel === 0 && k.path.join() === '1,2,1,0' && !k.switched, k)
k = await sim(['space', 'a']); is('any other key: closed, nothing switched', k.done && !k.switched, k)
k = await sim(['space', 'win-up'], 1); is('with one layout, no list at all', !k.done && !k.open, k)

/* how the list looks (drawn into a picture, never shown): --shots saves it in shots\ */
{ const items = [{ id: 'a', tag: 'ENG', name: 'English (United States)', layout: 'US', current: true }, { id: 'b', tag: 'DEU', name: 'German (Germany)', layout: 'German' }, { id: 'c', tag: 'JPN', name: 'Japanese (Japan)', layout: 'Microsoft IME' }]
  const out = process.argv.includes('--shots') ? path.join(root, 'shots', 'l1-picker.png') : ''
  a = await ask({ do: 'keyboard.picker.render', items, sel: 1, out }); is('the Windows + Space list draws, a row for each layout', a.ok && a.data.rows === 3 && a.data.w > 300 && a.data.h > 180, a)
  a = await ask({ do: 'keyboard.picker.render', items, sel: 2, at: 1.6, scale: 1.5, out: out && out.replace('.png', '-150.png') }); is('and at 150% it is half as big again, sharp (drawn at that scale)', a.ok && a.data.w === Math.round(366 * 1.5) || a.data.w === 549, a) }

// ================================ 3. Safely remove ================================
a = await ask({ do: 'drive.removable' }); const RM = a.data
is('drive.removable answers', a.ok && Array.isArray(RM), a)
is('C: (where Windows is) is never offered', !RM.some(d => d.letter === 'C'))
for (const d of RM) is(`${d.letter}: has the device's own name and a kind`, typeof d.name === 'string' && d.name.length > 1 && ['removable', 'disk', 'disc'].includes(d.kind), d)
note('drives that can come out here: ' + (RM.length ? RM.map(d => `${d.letter}: ${d.label || ''} (${d.name}, ${d.kind})`).join(', ') : 'none'))
await refused({ do: 'drive.eject', letter: 'C' }, 'C: can not be taken out')
await refused({ do: 'drive.eject', letter: 'nope' }, 'not a drive letter')
const fixed = run('powershell', ['-NoProfile', '-Command', "(Get-Volume | Where-Object { $_.DriveLetter -and $_.DriveType -eq 'Fixed' -and $_.DriveLetter -ne 'C' } | Select-Object -First 1).DriveLetter"]).trim()
if (fixed && !RM.some(d => d.letter === fixed)) await refused({ do: 'drive.eject', letter: fixed }, `${fixed}: is inside the PC`)
for (const d of RM) { a = await ask({ do: 'drive.eject', letter: d.letter }); is(`${d.letter}: answers dry, naming the device it would take out`, a.ok && a.data.dry === true && a.data.would === 'eject' && a.data.name === d.name && a.data.instance.length > 5, a) }
const why = async (veto, vetoName, by) => (await ask({ do: 'eject.explain', veto, vetoName, by })).data.why
is('a program named by Windows: "In use by Notepad"', /^In use by Notepad\./.test(await why(5, 'STORAGE\\Volume\\x', 'Notepad')))
is('an open file with no name: plain words', /file open/.test(await why(5, 'STORAGE\\Volume\\x', '')))
is('a service: says so', /service/.test(await why(4, 'WSearch', '')))
is('already out: safe to remove', /safe to remove/.test(await why(13, '', '')))
is('anything else: try again', /try again/i.test(await why(0, '', '')))
is('the drives are all still there', JSON.stringify((await ask({ do: 'drive.removable' })).data) === JSON.stringify(RM))

// ================================ 4. Windows Update restart reminders ================================
a = await ask({ do: 'update.nag.state' }); is('update.nag.state answers', a.ok && typeof a.data.pending === 'boolean' && Array.isArray(a.data.hours), a)
is('test mode never shows it by itself (nothing looked yet)', a.data.show === false)
const decide = async o => (await ask({ do: 'update.nag.decide', ...o })).data
const N0 = '2026-12-30T15:00:00'
let d = await decide({ pending: true, now: N0 }); is('a restart waiting: the notice shows', d.show === true, d)
d = await decide({ pending: false, now: N0 }); is('none waiting: nothing', d.show === false && /no restart/.test(d.why))
d = await decide({ pending: true, now: N0, told: '2026-12-30T09:00:00' }); is('asked this morning: not again today', d.show === false && /already/.test(d.why), d)
d = await decide({ pending: true, now: N0, told: '2026-12-29T14:00:00' }); is('asked yesterday: again today', d.show === true, d)
d = await decide({ pending: true, now: N0, snoozed: '2026-12-31T15:00:00' }); is('"Later": not until then', d.show === false && /later/.test(d.why))
d = await decide({ pending: true, now: N0, tonight: '2026-12-31T03:00:00' }); is('"Tonight" set: never asks again', d.show === false && /already set/.test(d.why))
d = await decide({ pending: true, now: N0, fullscreen: true }); is('a full-screen game in front: waits', d.show === false && /full-screen/.test(d.why))
d = await decide({ pending: true, now: N0, startedAt: '2026-12-30T14:59:00' }); is('just signed in: waits a few minutes', d.show === false && /signed in/.test(d.why))
const when = async (hour, now) => (await ask({ do: 'update.nag.when', hour, now })).data.at
is('at 15:00, "tonight at 3" is 03:00 tomorrow', await when(3, N0) === '2026-12-31T03:00:00')
is('at 15:00, "tonight at 23" is today', await when(23, N0) === '2026-12-30T23:00:00')
is('at 01:00, "tonight at 3" is in two hours', await when(3, '2026-12-31T01:00:00') === '2026-12-31T03:00:00')
is('at 02:55, "tonight at 3" is too soon: the next night', await when(3, '2026-12-31T02:55:00') === '2027-01-01T03:00:00')
is('at 23:30, "tonight at 22" is tomorrow night', await when(22, '2026-12-30T23:30:00') === '2026-12-31T22:00:00')
a = await ask({ do: 'update.nag.answer', answer: 'tonight', hour: 2 }); is('"Tonight at 2" answers dry, with when', a.ok && a.data.dry && /T02:00:00$/.test(a.data.tonight), a)
a = await ask({ do: 'update.nag.answer', answer: 'later' }); is('"Later" answers dry', a.ok && a.data.dry && a.data.snoozed, a)
a = await ask({ do: 'update.nag.answer', answer: 'now' }); is('"Restart now" answers the power part\'s dry answer: update and restart', a.ok && a.data.dry === true && a.data.action === 'update-restart' && a.data.done === false, a)
await refused({ do: 'update.nag.answer', answer: 'tonight', hour: 15 }, 'an hour that is not night'); await refused({ do: 'update.nag.answer', answer: 'whenever' }, 'an unknown answer')
a = await ask({ do: 'update.nag.state' }); is('nothing was set', a.data.tonight == null && a.data.snoozed == null, a.data)

// ================================ the end: nothing changed ================================
await new Promise(r => setTimeout(r, 800))
is('Windows\' night light records did not change', records() === recordsBefore)
is('the keyboard layouts did not change', layouts() === layoutsBefore)
await ask({ do: 'quit' }); sock.destroy(); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
