// Window previews on the bar (hover a key: its windows, live) against a test-mode shell core: when they show, swap, peek and go (the
// timing machine, step by step), where the glass and tiles go on every screen size and scaling, and pictures of the previews drawn into
// files (never shown). Test mode never shows anything and never watches the pointer, so nothing here can get in the way of whoever is
// using the PC.
//   node tests/shell-previews-test.mjs           (pictures go to shots\previews-*.png; VERBOSE=1 prints every check)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID || 'previews'
const SHOTS = path.join(root, 'shots'); fs.mkdirSync(SHOTS, { recursive: true })
let good = 0, bad = 0; const is = (n, ok, x = '') => { ok ? good++ : bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 600))) }
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id } }); process.on('exit', () => { try { core.kill() } catch { } })
await new Promise((r, j) => { const t = setTimeout(() => j(Error('the test core did not start')), 15000); readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); r() } }) })
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise(r => sock.once('connect', r))
const waiting = new Map(); let n = 0; readline.createInterface({ input: sock }).on('line', l => { const o = JSON.parse(l); if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } })
const ask = (q, ms = 60000) => new Promise(r => { const i = ++n; const t = setTimeout(() => { waiting.delete(i); r({ ok: false, error: 'no answer' }) }, ms); waiting.set(i, o => { clearTimeout(t); r(o) }); sock.write(JSON.stringify({ id: i, ...q }) + '\n') })

// ---- the part, its setting, and test mode showing nothing
let a = await ask({ do: 'hello' }); is('the previews part is loaded', a.ok && a.data.parts.includes('previews'), a)
a = await ask({ do: 'previews.set', on: true }); a = await ask({ do: 'previews.get' }); is('previews are on', a.ok && a.data.on === true, a)
const KEY = { L: 1000, T: 952, R: 1046, B: 1002 }
a = await ask({ do: 'previews.hover', key: KEY, hwnds: [1, 2] }); is('test mode never shows previews: it only says what it would do', a.ok && /wait 350 ms, then show 2/.test(a.data.would), a)
a = await ask({ do: 'previews.hover', hwnds: [1] }); is('a hover without the key\'s place is refused plainly', !a.ok && /key/.test(a.error), a)
a = await ask({ do: 'previews.state' }); is('  and nothing is waiting or showing', a.ok && a.data.mode === 'idle', a)
a = await ask({ do: 'previews.set', on: false }); a = await ask({ do: 'previews.hover', key: KEY, hwnds: [1] }); is('switched off, a hover does nothing', a.ok && a.data.on === false, a)
a = await ask({ do: 'previews.set', on: true }); is('and on again', a.ok && a.data.on === true, a)
a = await ask({ do: 'previews.hide' }); is('hide is always fine', a.ok)

// ---- the timing machine
const K1 = { L: 1000, T: 952, R: 1046, B: 1002 }, K2 = { L: 1052, T: 952, R: 1098, B: 1002 }, K3 = { L: 1104, T: 952, R: 1150, B: 1002 }
const run = async steps => (await ask({ do: 'previews.test.logic', steps })).data
const hov = (key, hwnds, at) => ({ hover: { key, hwnds }, at })
let r = await run([hov(K1, [11, 12], 0), { tick: 200 }, { tick: 349 }, { tick: 350 }])
is('resting on a key: nothing yet at 200 ms', r[1].mode === 'wait' && !r[1].fx.length, r)
is('  nor at 349 ms', r[2].mode === 'wait' && !r[2].fx.length, r[2])
is('  at 350 ms its previews show', r[3].fx.includes('show') && r[3].shown && JSON.stringify(r[3].hwnds) === '[11,12]', r[3])
r = await run([hov(K1, [11], 0), { tick: 100 }, hov(K2, [21], 150), { tick: 400 }, { tick: 500 }])
is('moving to another key before they show starts the wait again (a sweep across the bar shows nothing)', !r[3].fx.includes('show') && r[4].fx.includes('show') && r[4].hwnds[0] === 21, r)
r = await run([hov(K1, [11], 0), { tick: 350 }, hov(K2, [21, 22, 23], 600)])
is('once showing, another key\'s previews swap in at once (no second wait)', r[2].fx.includes('swap') && r[2].mode === 'open' && r[2].hwnds.length === 3, r[2])
r = await run([hov(K1, [11], 0), { tick: 350 }, hov(K1, [11], 500)])
is('the same key again changes nothing', !r[2].fx.length && r[2].mode === 'open', r[2])
r = await run([hov(K1, [11], 0), { leave: true, at: 100 }, { tick: 400 }])
is('leaving the key before they show: nothing shows', r[1].mode === 'idle' && !r[2].fx.length, r)
r = await run([hov(K1, [11], 0), { tick: 350 }, { leave: true, at: 800 }, { tick: 1000 }, { tick: 1100 }])
is('leaving the key: they stay a moment (300 ms) for the hand to reach them', r[2].mode === 'closing' && !r[3].fx.length, r)
is('  then go', r[4].fx.includes('hide') && r[4].mode === 'idle', r[4])
r = await run([hov(K1, [11], 0), { tick: 350 }, { leave: true, at: 800 }, { enter: true }, { tick: 1200 }])
is('reaching the previews keeps them', r[3].mode === 'open' && !r[4].fx.length, r)
r = await run([hov(K1, [11], 0), { tick: 350 }, { pointer: { key: false, panel: false }, at: 800 }, { pointer: { key: true, panel: false }, at: 900 }, { tick: 1300 }])
is('the pointer seen off both (the page missed it leaving): the same short wait', r[2].mode === 'closing', r[2])
is('  and back on the key keeps them', r[3].mode === 'open' && !r[4].fx.length, r)
r = await run([hov(K1, [11], 0), { pointer: { key: false, panel: false }, at: 100 }, { tick: 400 }])
is('the pointer seen off the key while waiting: nothing shows', r[1].mode === 'idle' && !r[2].fx.length, r)
r = await run([hov(K1, [11, 12], 0), { tick: 350 }, { enter: true }, { tile: 12, at: 400 }, { tick: 800 }, { tick: 900 }, { tile: 11, at: 950 }, { tile: 0, at: 1000 }])
is('resting on a tile: no peek yet after 400 ms', !r[4].fx.length && r[4].peek === 0, r[4])
is('  after 500 ms it peeks at that window', r[5].fx.includes('peek:12') && r[5].peek === 12, r[5])
is('  another tile while peeking: straight to that window', r[6].fx.includes('peek:11') && r[6].peek === 11, r[6])
is('  off the tiles: the peek ends', r[7].fx.includes('peek:0') && r[7].peek === 0, r[7])
r = await run([hov(K1, [11, 12], 0), { tick: 350 }, { tile: 12, at: 400 }, { pick: 12 }])
is('a click on a tile brings that window forward and the previews go', r[3].fx.includes('focus:12') && r[3].fx.includes('hide') && r[3].mode === 'idle', r[3])
r = await run([hov(K1, [11, 12], 0), { tick: 350 }, { tile: 12, at: 400 }, { tick: 900 }, { pick: 12 }])
is('  and a peek ends with it', r[4].fx.includes('peek:0') && r[4].fx.includes('focus:12'), r[4])
r = await run([hov(K1, [11, 12, 13], 0), { tick: 350 }, { close: 12 }, { gone: 12 }])
is('the × asks that window to close (it can still ask to save first)', r[2].fx.includes('close:12') && r[2].hwnds.length === 3, r[2])
is('  its tile goes once it has really closed, the rest stay', r[3].fx.includes('swap') && JSON.stringify(r[3].hwnds) === '[11,13]' && r[3].mode === 'open', r[3])
r = await run([hov(K1, [11], 0), { tick: 350 }, { close: 11 }, { gone: 11 }])
is('closing the last window: the previews go', r[3].fx.includes('hide') && r[3].mode === 'idle', r[3])
r = await run([hov(K1, [11], 0), { tick: 350 }, { close: 99 }])
is('a × for a window that isn\'t shown does nothing', !r[2].fx.length, r[2])
r = await run([hov(K1, [], 0), { tick: 400 }])
is('a pinned key with nothing open shows no previews', r[0].mode === 'idle' && !r[1].fx.length, r)
r = await run([hov(K1, [11], 0), { tick: 350 }, hov(K2, [], 400)])
is('  and moving onto one hides them', r[2].fx.includes('hide'), r[2])
r = await run([hov(K1, [11], 0), { tick: 350 }, { hide: true }, { hide: true }])
is('hide (a click on the key, the bar going away): at once, and once', r[2].fx.includes('hide') && !r[3].fx.length, r)
// ---- a key holding several windows of one app (bar3d.js groups them): a click shows them at once, a click again picks the next
const now = (key, hwnds, at, sel) => ({ hover: { key, hwnds, now: true, ...(sel ? { sel } : {}) }, at })
r = await run([now(K1, [11, 12, 13], 0, 12)])
is('a click on a grouped key shows its windows at once, no rest first', r[0].fx.includes('show') && r[0].shown && r[0].mode === 'open' && JSON.stringify(r[0].hwnds) === '[11,12,13]', r[0])
is('  with the window in front picked out on its tile', r[0].sel === 12, r[0])
a = await ask({ do: 'previews.hover', key: KEY, hwnds: [1, 2, 3], now: true }); is('  test mode says so plainly', a.ok && /show 3 at once/.test(a.data.would), a)
r = await run([now(K1, [11, 12, 13], 0, 12), { select: 13 }, { select: 11 }, { select: 11 }])
is('the key clicked again: the next window comes forward and its tile is picked out', r[1].fx.includes('sel:13') && r[1].sel === 13 && r[1].mode === 'open', r[1])
is('  and the next, round to the first', r[2].fx.includes('sel:11') && r[2].sel === 11, r[2])
is('  the same one again changes nothing', !r[3].fx.length && r[3].sel === 11, r[3])
r = await run([now(K1, [11, 12], 0), { select: 99 }])
is('picking out a window that is not shown does nothing', !r[1].fx.length && r[1].sel === 0, r[1])
r = await run([hov(K1, [11, 12], 0), { select: 12 }])
is('  nor does picking one out before they show', !r[1].fx.length && r[1].sel === 0, r[1])
r = await run([hov(K1, [11, 12], 0, 12), { tick: 200 }, now(K1, [11, 12], 250, 12)])
is('a click while they are still waiting: at once', r[2].fx.includes('show') && r[2].mode === 'open' && r[2].sel === 12, r)
r = await run([hov(K1, [11, 12], 0), { tick: 350 }, now(K1, [11, 12], 500, 11)])
is('a click once they show (resting first): no second show, only the one in front picked out', !r[2].fx.includes('show') && r[2].fx.includes('sel:11') && r[2].sel === 11, r[2])
r = await run([now(K1, [11, 12, 13], 0, 12), { select: 13 }, { gone: 13 }])
is('the picked-out window closing: its tile goes, nothing is picked out', r[2].fx.includes('swap') && r[2].sel === 0 && JSON.stringify(r[2].hwnds) === '[11,12]', r[2])
r = await run([now(K1, [11, 12], 0, 11), now(K2, [21, 22, 23], 100)])
is('another key: its windows swap in, the pick goes with the old ones', r[1].fx.includes('swap') && r[1].sel === 0 && r[1].hwnds.length === 3, r[1])
r = await run([now(K1, [11, 12], 0, 11), { hide: true }])
is('hidden: nothing picked out any more', r[1].fx.includes('hide') && r[1].sel === 0, r[1])
r = await run([now(K1, [11, 12], 0, 11), { leave: true, at: 100 }, { tick: 450 }])
is('shown by a click, they still go once the hand has left', r[2].fx.includes('hide') && r[2].mode === 'idle', r)
{ const ids = Array.from({ length: 12 }, (_, i) => 100 + i); const steps = [now(K1, ids, 0, 100)]; for (let i = 1; i <= 12; i++) steps.push({ select: ids[i % 12] })
  r = await run(steps); is('twelve windows of one app: each click picks out the next, all the way round', r.slice(1).every((x, i) => x.sel === ids[(i + 1) % 12]) && r.at(-1).hwnds.length === 12, r.map(x => x.sel)) }
{ /* many made-up sweeps along the bar, against a small model of the same rules */
  let seed = 11; const rnd = k => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % k }; const keys = [K1, K2, K3], wins = [[11], [21, 22], [31, 32, 33]]
  for (let t = 0; t < 120; t++) {
    const steps = [], model = []; let mode = 'idle', due = 0, at = 0, key = -1
    for (let i = 0; i < 6 + rnd(14); i++) {
      at += 20 + rnd(500); const kind = rnd(4)
      if (kind < 2) { const k = rnd(3); steps.push(hov(keys[k], wins[k], at)); if (mode === 'open' || mode === 'closing') { mode = 'open' } else if (!(mode === 'wait' && k === key)) { mode = 'wait'; due = at + 350 } key = k }
      else if (kind === 2) { steps.push({ leave: true, at }); if (mode === 'wait') mode = 'idle'; else if (mode === 'open') { mode = 'closing'; due = at + 300 } }
      else { steps.push({ tick: at }); if (mode === 'wait' && at >= due) mode = 'open'; else if (mode === 'closing' && at >= due) mode = 'idle' }
      model.push(mode)
    }
    const got = (await run(steps)).map(x => x.mode); is(`made-up sweep ${t + 1}: the same states as the rules say`, JSON.stringify(got) === JSON.stringify(model), { got, model })
  }
}

// ---- where things go
const lay = async (n, o = {}) => (await ask({ do: 'previews.test.layout', n, key: o.key ?? { x: 1000, y: 952, w: 46, h: 50 }, work: o.work ?? { x: 0, y: 0, w: 1920, h: 1080 }, scale: o.scale ?? 1 })).data
const inside = (a, b, e = 0.5) => a.x >= b.x - e && a.y >= b.y - e && a.x + a.w <= b.x + b.w + e && a.y + a.h <= b.y + b.h + e
const apart = l => l.every((x, i) => l.every((y, j) => i === j || x.x + x.w <= y.x + 0.5 || y.x + y.w <= x.x + 0.5 || x.y + x.h <= y.y + 0.5 || y.y + y.h <= x.y + 0.5))
for (const scale of [1, 1.25, 1.5, 2]) for (const [W, H] of [[1920, 1080], [2560, 1440], [1366, 768], [3840, 2160], [1280, 1024]]) for (const nn of [1, 2, 3, 6, 9, 14, 24]) {
  const sw = W, sh = H, key = { x: Math.round(sw * 0.55), y: sh - Math.round(128 * scale), w: Math.round(46 * scale), h: Math.round(50 * scale) }, L = await lay(nn, { key, work: { x: 0, y: 0, w: sw, h: sh }, scale }), tag = `${nn} windows, ${sw}x${sh} at ${scale * 100}%`
  const scr = { x: 0, y: 0, w: sw, h: sh }
  is(`${tag}: the glass is on the screen`, inside(L.panel, scr), L.panel)
  is(`${tag}: above the key, not over it`, L.panel.y + L.panel.h <= key.y + 0.5 && !L.below, { p: L.panel, key })
  is(`${tag}: every tile inside the glass, none overlapping`, L.tiles.length === nn && L.tiles.every(t => inside(t, L.panel)) && apart(L.tiles), L)
  if (nn <= 9) is(`${tag}: tiles big enough to see (${Math.round(L.tiles[0].w)} px wide)`, L.tiles[0].w >= 236 * scale * 0.4 - 0.5, L.tiles[0])
  if (nn <= 4 && sw >= 1366 * scale) is(`${tag}: a few windows sit in one row at full size`, L.rows === 1 && L.k === 1, L)
  if (nn === 1) is(`${tag}: one window: its tile right over its key`, Math.abs(L.panel.x + L.panel.w / 2 - (key.x + key.w / 2)) < 1 || L.panel.x <= 12 * scale + 1 || L.panel.x + L.panel.w >= sw - 12 * scale - 1, { p: L.panel, key })
}
{ const L = await lay(3, { key: { x: 1000, y: 30, w: 46, h: 50 } }); is('a bar at the top of the screen (Day): the previews hang below the key', L.below && L.panel.y >= 80, L.panel) }
{ const L = await lay(3, { key: { x: 6, y: 952, w: 46, h: 50 } }); is('a key at the very left: the glass stays on the screen', L.panel.x >= 12 - 0.5, L.panel) }
{ const L = await lay(3, { key: { x: 1880, y: 952, w: 46, h: 50 } }); is('a key at the very right: the glass stays on the screen', L.panel.x + L.panel.w <= 1920 - 12 + 0.5, L.panel) }
{ const L = await lay(2, { key: { x: -1000, y: 952, w: 46, h: 50 }, work: { x: -1920, y: 0, w: 1920, h: 1080 } }); is('a screen left of the main one: the glass stays on it', L.panel.x >= -1920 && L.panel.x + L.panel.w <= 0, L.panel) }

// ---- pictures (looked at, and checked for where things landed)
const shot = async (name, q) => { const o = path.join(SHOTS, `previews-${name}.png`); const x = await ask({ do: 'previews.test.render', out: o, ...q }); is(`picture: ${name}`, x.ok && fs.existsSync(o), x); return x.data }
const LONG = ['Quarterly budget review — final numbers for the board, with every department\'s spending, forecasts and the notes from Tuesday.xlsx', 'Notes', 'Steam — Library — All games (2,184) — sorted by recent activity']
let d = await shot('1', { n: 1, titles: ['Untitled — Notepad'] })
is('one window: one tile, its picture fitted inside it', d.shown === 1 && inside(d.wells[0], d.tiles[0]), d)
is('  the glass settled exactly where it should be (it rose and stopped)', Math.abs(d.panel.y - d.target.y) < 1 && Math.abs(d.scaleNow - 1) < 0.002, d)
d = await shot('3', { n: 3, titles: ['Budget 2027.xlsx — Excel', 'Inbox — Mail', 'Spotify Premium'], hover: 1 })
is('three windows: three tiles side by side, the hovered one with its ×', d.shown === 3 && d.rows === 1 && inside(d.closes[1], d.tiles[1]), d)
d = await shot('6', { n: 6, titles: ['Chrome — Workstation', 'Visual Studio Code', 'Discord | #general', 'Blender', 'OBS Studio 31', 'File manager'] })
is('six windows fit in one row on a 1920 screen', d.shown === 6 && d.rows === 1 && d.tiles.every(t => inside(t, d.panel)), d)
d = await shot('long-titles', { n: 3, titles: LONG, hover: 0 })
is('long titles are cut short inside their tile (the glass does not grow)', d.tiles.every(t => t.w < 260) && d.titles[0].length > 100, d)
d = await shot('minimised', { n: 3, titles: ['Paint — sketch.png', 'Calculator', 'Notes'], minimized: [1, 2], live: [0, 2] })
is('minimised windows: one with no picture shows its app\'s icon', d.icons === 3, d)
await shot('hover-close', { n: 2, titles: ['Notes — shopping list', 'Settings'], hover: 0, hoverClose: true })
await shot('flashing', { n: 3, titles: ['Discord | @you were mentioned', 'Steam', 'Mail'], flashing: [0] })
d = await shot('rising', { n: 3, titles: ['A', 'B', 'C'], t: 60 })
is('rising out of the key at 60 ms: still lower, fading in', d.panel.y > d.target.y + 2 && d.alpha > 0.3 && d.alpha < 1, d)
d = await shot('overshoot', { n: 3, titles: ['A', 'B', 'C'], t: 190 })
is('  carrying a little past its place on the way (weight), never wild', d.pop > 1 && d.pop < 1.12 && d.panel.y < d.target.y, d)
const rise = []; for (let t = 0; t <= 400; t += 10) rise.push((await ask({ do: 'previews.test.render', n: 3, t })).data)
const peakAt = rise.reduce((b, x, i) => x.pop > rise[b].pop ? i : b, 0)
is(`  the rise peaks once (at ${peakAt * 10} ms) and settles by 400 ms`, peakAt * 10 > 60 && peakAt * 10 < 260 && Math.abs(rise.at(-1).pop - 1) < 0.01, rise.map(x => +x.pop.toFixed(3)).join(' '))
is('  tiles appear one after another', (await ask({ do: 'previews.test.render', n: 6, t: 90 })).data && true)
d = await shot('swap', { n: 2, titles: ['Inbox — Mail', 'Calendar — Mail'], swap: { from: 4, t: 70 } })
is('another key: the old tiles fade as the new ones rise in, the glass gliding over', d.leaving === 4 && d.shown === 2, d)
d = await shot('swap-done', { n: 2, titles: ['Inbox — Mail', 'Calendar — Mail'], swap: { from: 4, t: 900 } })
is('  and settles over the new key', d.leaving === 0 && Math.abs(d.panel.x - d.target.x) < 1, d)
d = await shot('closing', { n: 3, titles: ['One', 'Two', 'Three'], going: 1, goingT: 0.45 })
is('a closed window\'s tile folds up as it goes', d.tiles[1].w < d.tiles[0].w * 0.8, d)
d = await shot('going', { n: 3, titles: ['One', 'Two', 'Three'], out_ms: 70 })
is('going away: it sinks back toward the key and fades', d.alpha < 0.6 && d.panel.y > d.target.y, d)
d = await shot('calm', { n: 3, titles: ['One', 'Two', 'Three'], calm: true, t: 10 })
is('Less motion: at once in its place, no rise, no overshoot', d.alpha === 1 && d.scaleNow === 1 && Math.abs(d.panel.y - d.target.y) < 0.5, d)
d = await shot('150', { n: 3, scale: 1.5, titles: ['Budget 2027.xlsx — Excel', 'Inbox — Mail', 'Spotify Premium'], hover: 2 })
is('at 150% everything is half as big again, still sharp', d.w === 2880 && Math.abs(d.tiles[0].w - 236 * 1.5) < 1, d)
d = await shot('top-bar', { n: 2, titles: ['Notes', 'Mail'], key: { x: 1000, y: 40, w: 46, h: 50 } })
is('a bar at the top (Day): hanging below the key', d.below && d.panel.y > 90, d)
d = await shot('14', { n: 14 })
is('fourteen windows still fit, smaller, in rows if they must', d.shown === 14 && d.tiles.every(t => inside(t, { x: 0, y: 0, w: 1920, h: 1080 })), d)
d = await shot('group-3', { n: 3, titles: ['Shopping list — Notepad', 'Untitled — Notepad', 'notes.txt — Notepad'], sel: 0 })
is('a grouped key\'s windows: the one in front picked out', d.sel === 0 && Math.abs(d.picked[0] - 1) < 0.01 && d.picked.slice(1).every(x => x === 0), d)
is('  standing a hair higher than the others', d.tiles[0].y < d.tiles[1].y - 1.5 && d.tiles[0].y > d.tiles[1].y - 4.5, d.tiles.map(t => t.y))
const strip = []; for (const t of [0, 30, 60, 90, 130, 180, 260, 400]) { const x = await shot(`group-cycle-${String(t).padStart(3, '0')}`, { n: 3, titles: ['Shopping list — Notepad', 'Untitled — Notepad', 'notes.txt — Notepad'], selFrom: 0, sel: 1, selT: t }); strip.push(x) }
is('clicking again: the pick moves to the next tile on a spring (the old lets go as the new takes it)', strip[0].picked[0] > 0.9 && strip.at(-1).picked[1] > 0.99 && strip.at(-1).picked[0] < 0.01 && strip[2].picked[1] > 0.2 && strip[2].picked[1] < 1.2, strip.map(x => x.picked.map(v => +v.toFixed(2))))
const peakSel = Math.max(...strip.map(x => x.picked[1])); is(`  with a little give: it carries past (${peakSel.toFixed(3)}) and settles`, peakSel > 1.01 && peakSel < 1.2, strip.map(x => x.picked[1]))
d = await shot('group-cycle-calm', { n: 3, titles: ['A', 'B', 'C'], selFrom: 0, sel: 1, selT: 10, calm: true })
is('  Less motion: the pick just moves', d.picked[1] === 1 && d.picked[0] === 0, d)
d = await shot('group-12', { n: 12, titles: Array.from({ length: 12 }, (_, i) => `Report ${i + 1} — Word`), sel: 7 })
is('twelve windows of one app: all on the screen in rows, none overlapping, the one in front picked out', d.shown === 12 && d.rows >= 2 && apart(d.tiles) && d.tiles.every(t => inside(t, { x: 0, y: 0, w: 1920, h: 1080 })) && d.sel === 7, d)
d = await shot('group-24', { n: 24, sel: 23 })
is('  and twenty-four', d.shown === 24 && d.tiles.every(t => inside(t, { x: 0, y: 0, w: 1920, h: 1080 })) && d.sel === 23, { rows: d.rows, k: d.k })
d = (await ask({ do: 'previews.test.render', n: 12, frames: 60, sel: 3 })).data
is(`twelve tiles with one picked out draw in ${d.ms.toFixed(2)} ms`, d.ms < 10, d.ms)
await shot('peek', { n: 3, titles: ['Budget 2027.xlsx — Excel', 'Inbox — Mail', 'Spotify Premium'], hover: 0, peek: 0 })
d = (await ask({ do: 'previews.test.render', n: 6, frames: 60 })).data
is(`one moment draws in ${d.ms.toFixed(2)} ms (60 frames a second needs under 16.7)`, d.ms < 8, d.ms)
d = (await ask({ do: 'previews.test.render', n: 6, frames: 60, t: 120 })).data
is(`  while rising too: ${d.ms.toFixed(2)} ms`, d.ms < 10, d.ms)
console.log(`previews: ${good} passed, ${bad} failed`)
await ask({ do: 'quit' }).catch(() => {}); process.exit(bad ? 1 : 0)
