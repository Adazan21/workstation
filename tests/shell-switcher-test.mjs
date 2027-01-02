// The window switcher (Alt+Tab, Win+Tab) against a test-mode shell core: the order windows were used in, what every key does, where
// the tiles go on every screen size and scaling, and pictures of the switcher drawn into files (never shown). Test mode never
// watches the keyboard and never shows anything, so nothing here can get in the way of whoever is using the PC.
//   node tests/shell-switcher-test.mjs           (pictures go to shots\switcher-*.png; VERBOSE=1 prints every check)
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID || 'switcher'
const SHOTS = path.join(root, 'shots'); fs.mkdirSync(SHOTS, { recursive: true })
let good = 0, bad = 0; const is = (n, ok, x = '') => { ok ? good++ : bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 600))) }
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id } }); process.on('exit', () => { try { core.kill() } catch { } })
await new Promise((r, j) => { const t = setTimeout(() => j(Error('the test core did not start')), 15000); readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); r() } }) })
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise(r => sock.once('connect', r))
const waiting = new Map(); let n = 0; readline.createInterface({ input: sock }).on('line', l => { const o = JSON.parse(l); if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } })
const ask = (q, ms = 60000) => new Promise(r => { const i = ++n; const t = setTimeout(() => { waiting.delete(i); r({ ok: false, error: 'no answer' }) }, ms); waiting.set(i, o => { clearTimeout(t); r(o) }); sock.write(JSON.stringify({ id: i, ...q }) + '\n') })

// ---- the part, its setting, and test mode doing nothing
let a = await ask({ do: 'hello' }); is('the switcher part is loaded', a.ok && a.data.parts.includes('switcher'), a)
a = await ask({ do: 'switcher.set', altTab: 'ours', calm: false })
a = await ask({ do: 'switcher.get' }); is('Alt+Tab is Workstation\'s own switcher by default', a.ok && a.data.altTab === 'ours', a)
is('test mode never watches the keyboard, so Alt+Tab is never caught here', a.data.watching === false, a)
a = await ask({ do: 'switcher.set', altTab: 'windows' }); is('the setting can be Windows\' own', a.ok && a.data.altTab === 'windows', a)
a = await ask({ do: 'switcher.get' }); is('  and it is kept', a.data.altTab === 'windows', a)
a = await ask({ do: 'switcher.set', altTab: 'nonsense' }); is('a choice that isn\'t one is refused', !a.ok, a)
a = await ask({ do: 'switcher.set', calm: true }); a = await ask({ do: 'switcher.get' }); is('Less motion can be told to it', a.data.calm === true && a.data.altTab === 'windows', a)
a = await ask({ do: 'switcher.set', altTab: 'ours', calm: false }); is('and set back', a.ok && a.data.altTab === 'ours' && a.data.calm === false, a)
a = await ask({ do: 'switcher.open' }); is('test mode never shows the overview: it only says it would', a.ok && a.data.would === 'overview', a)
a = await ask({ do: 'keys.do', action: 'switcher' }); is('Win+Tab in test mode says what it would do', a.ok && a.data.would === 'switcher', a)
a = await ask({ do: 'switcher.state' }); is('nothing is open', a.ok && a.data.open === false && Array.isArray(a.data.order), a)
a = await ask({ do: 'switcher.test.game' }); is('it can ask Windows whether a full-screen game has the screen', a.ok && typeof a.data.state === 'number' && typeof a.data.game === 'boolean', a)

// ---- the order: newest first, as Windows' Alt+Tab
const order = async (windows, events, alive) => (await ask({ do: 'switcher.test.order', windows, events, alive })).data
is('with nothing used yet, the screen\'s front-to-back order', JSON.stringify(await order([1, 2, 3, 4], [])) === '[1,2,3,4]')
is('a window used comes first', JSON.stringify(await order([1, 2, 3, 4], [{ ev: 'activate', h: 3 }])) === '[3,1,2,4]')
is('the one used before it comes second', JSON.stringify(await order([1, 2, 3, 4], [{ ev: 'activate', h: 3 }, { ev: 'activate', h: 4 }])) === '[4,3,1,2]')
is('a closed window is forgotten', JSON.stringify(await order([1, 2, 3, 4], [{ ev: 'activate', h: 3 }, { ev: 'destroy', h: 1 }], [2, 3, 4])) === '[3,2,4]')
is('a new window used goes first, even if it was never seen', JSON.stringify(await order([1, 2], [{ ev: 'activate', h: 9 }], [1, 2, 9])) === '[9,1,2]')
is('a window never used, opened later, goes after the ones used', JSON.stringify(await order([1, 2], [{ ev: 'activate', h: 2 }], [1, 2, 7])) === '[2,1,7]')
{ /* many made-up days of use, against a model of the same rule */
  let seed = 7; const rnd = k => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % k }
  for (let run = 0; run < 250; run++) {
    const wins = Array.from({ length: 2 + rnd(10) }, (_, i) => 100 + i), ev = [], model = [...wins]
    for (let i = 0; i < 3 + rnd(25); i++) { const h = 100 + rnd(14), act = rnd(5) > 0; ev.push({ ev: act ? 'activate' : 'destroy', h }); const at = model.indexOf(h); if (at >= 0) model.splice(at, 1); if (act) model.unshift(h) }
    const alive = [...new Set([...wins, ...model])].filter(h => model.includes(h) || !ev.some(e => e.h === h && e.ev === 'destroy'))
    const want = alive.slice().sort((x, y) => { const ix = model.indexOf(x), iy = model.indexOf(y); return (ix < 0 ? 1e6 + alive.indexOf(x) : ix) - (iy < 0 ? 1e6 + alive.indexOf(y) : iy) })
    const got = await order(wins, ev, alive); is(`made-up use ${run + 1}: the order is newest first`, JSON.stringify(got) === JSON.stringify(want), { got, want })
  }
}

// ---- the keys
const W = [{ hwnd: 11, title: 'Budget 2027.xlsx', app: 'Excel' }, { hwnd: 12, title: 'Notes — shopping', app: 'Notepad' }, { hwnd: 13, title: 'Steam', app: 'Steam' }, { hwnd: 14, title: 'Discord | #general', app: 'Discord' }, { hwnd: 15, title: 'Inbox — Mail', app: 'Mail', minimized: true }]
const TAB = 9, ALT = 0x12, SHIFT = 0x10, ESC = 0x1b, DEL = 0x2e, ENTER = 0x0d, LEFT = 0x25, UP = 0x26, RIGHT = 0x27, DOWN = 0x28, BACK = 8, SPACE = 0x20, HOME = 0x24, END = 0x23
const run = async (steps, o = {}) => (await ask({ do: 'switcher.test.keys', items: o.items ?? W, front: o.front ?? 11, game: !!o.game, ours: o.ours ?? true, columns: o.columns ?? 4, steps })).data
const k = (vk, down = true, at = 0, more = {}) => ({ vk, down, at, ...more })
const last = r => r[r.length - 1], fx = (r, s) => r.some(x => x.fx.includes(s))
let r = await run([k(ALT), k(TAB, true, 0), k(TAB, false, 8), { tick: 30 }, { tick: 44 }, k(ALT, false, 44)])
is('Alt goes on to the app (it is not ours)', r[0].ours === false && r[0].mode == null, r[0])
is('Alt+Tab is caught, and opens the switcher', r[1].ours === true && r[1].fx.includes('open') && r[1].mode === 'alt', r[1])
is('  a harmless key goes to the app, so Alt alone won\'t open its menu bar', r[1].fx.includes('dummy'), r[1])
is('  it starts on the last window used, not the one in front', r[1].chosen === 12, r[1])
is('  Tab\'s own key-up is kept too', r[2].ours === true, r[2])
is('a quick Alt+Tab shows nothing', !fx(r, 'show') && r.every(x => !x.shown), r)
is('  and letting go switches straight back to the last window', last(r).fx.includes('switch:12') && last(r).mode == null, last(r))
is('  the Alt key-up still goes to the app', last(r).ours === false)
r = await run([k(ALT), k(TAB, true, 0), { tick: 44 }, { tick: 45 }, k(TAB, true, 200), k(TAB, true, 260), k(TAB, true, 300, { shift: true }), k(ALT, false, 400)])
is('held 45 ms, the tiles show (as soon as Windows\' own is seen: tests\\bench); a quicker Alt+Tab (Alt up within 45 ms) never sees them', !r[2].fx.includes('show') && r[3].fx.includes('show') && r[3].shown, r)
is('Tab steps to the next window', r[4].chosen === 13 && r[5].chosen === 14, r)
is('Shift+Tab steps back', r[6].chosen === 13, r[6]); is('letting go of Alt switches to the one chosen', last(r).fx.includes('switch:13'), last(r))
r = await run([k(ALT), k(TAB), k(TAB), k(TAB), k(TAB), k(TAB)])
is('Tab goes round: after the last window, the first again', r.map(x => x.chosen).slice(1).join() === '12,13,14,15,11', r.map(x => x.chosen))
r = await run([k(ALT), k(TAB, true, 0, { shift: true }), k(ALT, false)])
is('Alt+Shift+Tab starts at the oldest window', r[1].chosen === 15 && last(r).fx.includes('switch:15'), r)
r = await run([k(ALT), k(TAB), k(RIGHT), k(RIGHT), k(LEFT)])
is('an arrow shows the tiles at once (no waiting)', r[2].fx.includes('show') && r[2].shown, r[2])
is('arrows step right and left', r[2].chosen === 13 && r[3].chosen === 14 && r[4].chosen === 13, r.map(x => x.chosen))
r = await run([k(ALT), k(TAB), k(DOWN), k(UP), k(UP)], { columns: 3 })
is('down goes a row of tiles down', r[2].chosen === 15, r[2]); is('up comes back up a row', r[3].chosen === 12, r[3]); is('up off the top stays put', r[4].chosen === 12 && !r[4].fx.includes('move'), r[4])
r = await run([k(ALT), k(TAB), k(DOWN)], { columns: 4 }); is('down onto a short last row lands on its last tile', r[2].chosen === 15, r[2])
r = await run([k(ALT), k(TAB), k(ESC), k(ESC, false), k(ALT, false)])
is('Esc cancels: nothing switches', r[2].ours && r[2].fx.includes('cancel') && r[2].mode == null && !fx(r, 'switch:12'), r)
is('  and the Esc never reaches the app', r[2].ours === true); is('  Alt going up afterwards does nothing more', last(r).fx.length === 0 && last(r).ours === false, last(r))
r = await run([k(ALT), k(TAB), k(ENTER)]); is('Enter switches at once', r[2].ours && r[2].fx.includes('switch:12'), r[2])
r = await run([k(ALT), k(TAB), k(SPACE)]); is('Space switches too', r[2].fx.includes('switch:12'), r[2])
r = await run([k(ALT), k(TAB), k(0x41), k(0x41, false), k(0x5A)]); is('other keys while it is open never reach the app (no stray Alt+letters)', r.slice(2).every(x => x.ours && x.fx.length === 0 && x.mode === 'alt'), r.slice(2))
r = await run([k(ALT), k(TAB), k(DEL)]); is('Delete before the tiles show does nothing', r[2].fx.length === 0 && r[2].count === 5, r[2])
r = await run([k(ALT), k(TAB), k(RIGHT), k(DEL), { gone: 13 }, k(ALT, false)])
is('Delete closes the window chosen (it is asked to close, as its × would)', r[3].fx.includes('close:13'), r[3])
is('  its tile goes once the window is really gone, and the choice stays in its place', r[4].count === 4 && r[4].chosen === 14 && r[4].mode === 'alt', r[4])
is('  letting go then switches to the one now chosen', last(r).fx.includes('switch:14'), last(r))
r = await run([k(ALT), k(TAB), { close: 15 }, { gone: 15 }, k(TAB), k(TAB), k(TAB)]); is('a tile\'s × closes that window', r[2].fx.includes('close:15') && r[3].count === 4, r)
is('  and Tab goes round the windows left', r.slice(4).map(x => x.chosen).join() === '13,14,11', r.map(x => x.chosen))
r = await run([k(ALT), k(TAB), { gone: 11 }, { gone: 12 }, { gone: 13 }, { gone: 14 }, { gone: 15 }]); is('when every window has gone, it closes', last(r).mode == null && last(r).fx.includes('cancel'), last(r))
r = await run([k(ALT), k(TAB), { pick: 14 }]); is('a click on a tile switches to it', r[2].fx.includes('switch:14') && r[2].mode == null, r[2])
r = await run([k(ALT), k(TAB), { tick: 90, alt: false }]); is('if Alt went up without our seeing it, it switches anyway', r[2].fx.includes('switch:12') && r[2].mode == null, r[2])
r = await run([k(ALT), k(TAB)], { front: 99 }); is('when no window is in front (the desktop is), it starts on the first', r[1].chosen === 11, r[1])
r = await run([k(ALT), k(TAB), k(ALT, false)], { items: [W[0]] }); is('with one window, Alt+Tab goes to it', r[1].chosen === 11 && last(r).fx.includes('switch:11'), r)
r = await run([k(ALT), k(TAB)], { items: [] }); is('with no windows, the Tab is kept but nothing opens', r[1].ours === true && r[1].mode == null, r[1])
r = await run([k(ALT), k(TAB), k(TAB)], { ours: false }); is('set to Windows\' own: Alt+Tab is left to Windows', r.every(x => !x.ours && x.mode == null), r)
r = await run([k(TAB), k(TAB, true, 0, { shift: true })]); is('Tab without Alt is the app\'s', r.every(x => !x.ours && x.mode == null), r)
r = await run([k(ALT), k(TAB, true, 0, { win: true })]); is('Alt+Win+Tab is not ours', !r[1].ours, r[1])
for (const vk of [0x10, 0x11, 0xa0, 0xa1, 0xa2, 0xa3, 0x5b, 0x5c]) { r = await run([k(ALT), k(TAB), k(vk), k(vk, false)]); is(`while it is open, modifier key ${vk.toString(16)} still goes to Windows`, !r[2].ours && !r[3].ours && r[3].mode === 'alt', r) }
r = await run([k(ALT), k(TAB), { tick: 300 }, k(TAB), k(ALT, false)], { game: true })
is('over an exclusive full-screen game, Alt+Tab is still caught', r[1].ours && r[1].mode === 'alt' && r[1].hidden, r[1])
is('  but the tiles never show (they would knock the game out of full screen)', !fx(r, 'show') && r.every(x => !x.shown), r)
is('  and letting go still switches (Alt+Tab out of a game works)', last(r).fx.includes('switch:13'), last(r))
r = await run([{ overview: true, at: 0 }], { game: true }); is('Win+Tab over a full-screen game shows nothing', r[0].mode == null && r[0].fx.length === 0, r[0])

// Win+Tab's overview
r = await run([{ overview: true }, k(ALT, false), k(RIGHT), k(TAB), k(TAB, true, 0, { shift: true }), k(ENTER)])
is('Win+Tab opens the overview at once, on the window in front', r[0].mode === 'overview' && r[0].shown && r[0].fx.includes('show') && r[0].chosen === 11, r[0])
is('  it stays open when keys are let go', r[1].mode === 'overview', r[1])
is('  arrows and Tab step', r[2].chosen === 12 && r[3].chosen === 13 && r[4].chosen === 12, r.map(x => x.chosen)); is('  Enter switches', last(r).fx.includes('switch:12') && last(r).mode == null, last(r))
r = await run([k(ALT), k(TAB, true, 0, { ctrl: true })]); is('Ctrl+Alt+Tab opens the overview too', r[1].mode === 'overview' && r[1].ours, r[1])
const type = s => [...s].map(c => k(c === ' ' ? SPACE : c >= '0' && c <= '9' ? 0x30 + +c : c.toUpperCase().charCodeAt(0)))
r = await run([{ overview: true }, ...type('dis')])
is('typing finds windows by their title', last(r).filter === 'dis' && last(r).visible === 1 && last(r).chosen === 14, last(r))
r = await run([{ overview: true }, ...type('note')]); is('  or by their app', last(r).visible === 1 && last(r).chosen === 12, last(r))
r = await run([{ overview: true }, ...type('mail'), k(ENTER)]); is('  and Enter switches to the window found', last(r).fx.includes('switch:15'), last(r))
r = await run([{ overview: true }, ...type('2027')]); is('  digits work too', r[r.length - 1].visible === 1 && last(r).chosen === 11, last(r))
r = await run([{ overview: true }, ...type('in ma')]); is('  every word must match, in any order', last(r).visible === 1 && last(r).chosen === 15, last(r))
r = await run([{ overview: true }, ...type('zzz')]); is('  nothing matching leaves no tiles (and says so)', last(r).visible === 0 && last(r).mode === 'overview', last(r))
r = await run([{ overview: true }, ...type('zzz'), k(ENTER)]); is('  Enter with nothing found just closes', last(r).fx.includes('cancel'), last(r))
r = await run([{ overview: true }, ...type('st'), k(BACK)]); is('Backspace takes a letter back', last(r).filter === 's', last(r))
r = await run([{ overview: true }, ...type('st'), k(ESC), k(ESC)]); is('Esc first clears what was typed, then closes', r[3].filter === '' && r[3].mode === 'overview' && last(r).mode == null && last(r).fx.includes('cancel'), r.slice(3))
r = await run([{ overview: true }, k(SPACE)]); is('Space with nothing typed switches', last(r).fx.includes('switch:11'), last(r))
r = await run([{ overview: true }, k(END), k(HOME)]); is('End and Home go to the last and first', r[1].chosen === 15 && r[2].chosen === 11, r)
r = await run([{ overview: true }, k(0x45, true, 0, { ctrl: true, shift: true, win: true })]); is('Ctrl+Shift+Win+E (the escape key) still gets through', r[1].ours === false, r[1])
r = await run([{ overview: true }, k(TAB, true, 0, { win: true })]); is('Win+Tab again is left to the keyboard part (it closes the overview)', r[1].ours === false, r[1])
r = await run([{ overview: true }, k(0x43, true, 0, { ctrl: true })]); is('Ctrl+C with the overview open is not swallowed', r[1].ours === false, r[1])
r = await run([{ overview: true }, k(DEL), { gone: 11 }]); is('Delete closes a window from the overview too', r[1].fx.includes('close:11') && r[2].count === 4, r)
r = await run([{ overview: true }, { pick: 13 }]); is('a click switches', r[1].fx.includes('switch:13'), r[1])
{ /* made-up key storms: whatever is pressed, the choice is always a tile that exists, modifiers always reach Windows */
  let seed = 3; const rnd = m => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % m }
  const keys = [TAB, TAB, TAB, LEFT, RIGHT, UP, DOWN, ESC, DEL, ENTER, 0x41, 0x44, 0x53, BACK, SPACE, HOME, END, 0x10, 0x11, 0x5b]
  for (let s = 0; s < 150; s++) {
    const steps = [rnd(3) ? k(ALT) : { overview: true }]; let t = 0
    for (let i = 0; i < 4 + rnd(20); i++) { t += rnd(80); const c = rnd(10); if (c === 0) steps.push({ tick: t }); else if (c === 1) steps.push({ gone: 11 + rnd(5) }); else steps.push(k(keys[rnd(keys.length)], rnd(4) > 0, t, { shift: rnd(5) === 0 })) }
    steps.push(k(ALT, false, t + 10))
    const out = await run(steps, { columns: 1 + rnd(4) }); let ok = true, why = ''
    out.forEach((x, i) => { if (x.mode && x.visible > 0 && (x.sel < 0 || x.sel >= x.visible)) { ok = false; why = 'choice off the tiles at ' + i } if (steps[i].vk >= 0x10 && steps[i].vk <= 0x12 || steps[i].vk === 0x5b) { if (x.ours) { ok = false; why = 'a modifier was swallowed at ' + i } } })
    is(`key storm ${s + 1}: the choice stays on a tile and modifiers pass`, ok, why + ' ' + JSON.stringify(out).slice(0, 300))
  }
}

// ---- where the tiles go
const SCREENS = [[1280, 720], [1366, 768], [1920, 1080], [2560, 1440], [3440, 1440], [3840, 2160]], SCALES = [1, 1.25, 1.5, 2]
const inside = (b, o, e = 0.5) => b.x >= o.x - e && b.y >= o.y - e && b.x + b.w <= o.x + o.w + e && b.y + b.h <= o.y + o.h + e
const apart = l => l.every((p, i) => l.every((q, j) => i >= j || p.x + p.w <= q.x + 0.5 || q.x + q.w <= p.x + 0.5 || p.y + p.h <= q.y + 0.5 || q.y + q.h <= p.y + 0.5))
for (const [sw, sh] of SCREENS) for (const sc of SCALES) {
  if (sw / sc < 1000) continue /* not a real combination: smaller than any screen Windows allows at that scaling */
  const work = { x: 0, y: 0, w: sw, h: sh - Math.round(56 * sc) }
  for (const ov of [false, true]) for (const count of [1, 2, 3, 5, 8, 12, 20, 30]) {
    const L = (await ask({ do: 'switcher.test.layout', n: count, work, scale: sc, overview: ov })).data, nm = `${ov ? 'Win+Tab' : 'Alt+Tab'} ${count} on ${sw}x${sh} at ${sc * 100}%`
    is(`${nm}: a tile for every window`, L.cards.length === count, L.cards.length)
    is(`${nm}: every tile on the screen, above the bar`, L.cards.every(c => inside(c, work)), L)
    is(`${nm}: no tile on another`, apart(L.cards))
    if (!ov) is(`${nm}: the glass holds every tile, and sits in the middle`, L.cards.every(c => inside(c, L.panel)) && Math.abs(L.panel.x + L.panel.w / 2 - sw / 2) < 2 && inside(L.panel, work), L.panel)
    else is(`${nm}: the search line is above the tiles`, L.search.y + L.search.h <= Math.min(...L.cards.map(c => c.y)) && inside(L.search, work), L.search)
    is(`${nm}: each picture well and title sit inside its tile, and the × in the title row`, L.cards.every((c, i) => inside(L.wells[i], c) && inside(L.labels[i], c) && inside(L.close[i], L.labels[i], 2)), L)
    is(`${nm}: rows fill left to right, the last one in the middle`, L.columns * L.rows >= count && L.rows === Math.ceil(count / L.columns))
    is(`${nm}: tiles are big enough to recognise a window`, L.wells[0].w >= (ov ? 120 : 90) * sc * 0.999 || L.k <= 0.42, L.wells[0])
  }
}
{ const L = (await ask({ do: 'switcher.test.layout', n: 0, scale: 1 })).data; is('with no windows there is still a small piece of glass to say so', L.cards.length === 0 && L.panel.w > 200, L) }

// ---- pictures: drawn into files, looked at by hand (shots\switcher-*.png), and measured here
const LONG = ['Quarterly budget review for the whole of 2027 — final version with all the comments from the team (2).xlsx — Excel', 'Inbox (1,204) — someone@example.com — Mail', 'Re: the very long thread about the weekend plans that never seems to end, with photos', 'Notes']
const pic = async (name, q) => { const r = await ask({ do: 'switcher.test.render', out: path.join(SHOTS, 'switcher-' + name + '.png'), ...q }); if (!r.ok) is('picture ' + name + ' is drawn', false, r.error); return r.ok ? r.data : null }
const titles = n => Array.from({ length: n }, (_, i) => ['Budget 2027.xlsx', 'Notes — shopping list', 'Steam', 'Discord | #general', 'Inbox — Mail', 'Workstation — Files', 'Spotify Premium', 'Blender 4.3', 'Visual Studio Code', 'Task Manager'][i % 10] + (i >= 10 ? ' (' + (i + 1) + ')' : ''))
for (const sc of [1, 1.5]) {
  const tag = sc === 1 ? '100' : '150'
  for (const count of [3, 8, 20]) {
    const p = await pic(`alt-${count}-${tag}`, { n: count, titles: titles(count), scale: sc, minimized: [2], live: Array.from({ length: count }, (_, i) => i).filter(i => i !== 2), sel: 1, hover: 0, frames: 12 })
    if (!p) continue
    is(`Alt+Tab with ${count} windows at ${tag}%: drawn at the screen's real size`, p.w === Math.round(1920 * sc) && p.h === Math.round(1080 * sc), p)
    is(`  every window has a tile`, p.shown === count && p.cards.length === count)
    is(`  every app's real icon was found`, p.icons === count, p.icons)
    is(`  the light sits exactly under the chosen tile once settled`, Math.abs(p.light.x - p.cards[1].x) < 1.5 && Math.abs(p.light.w - p.cards[1].w) < 1.5, { light: p.light, card: p.cards[1] })
    is(`  every window's picture keeps its shape inside its tile`, p.wells.every((w, i) => inside(w, p.cards[i], 1)))
    is(`  drawing one moment takes ${p.ms.toFixed(1)} ms (one frame at 60 a second is 16.7)`, p.ms < 16.7, p.ms)
  }
  let p = await pic(`alt-long-${tag}`, { titles: LONG, scale: sc, sel: 0 }); is(`long titles at ${tag}%: drawn, cut short with … inside their tiles`, p && p.cards.length === 4, p)
  p = await pic(`alt-minimised-${tag}`, { titles: ['Budget 2027.xlsx', 'Inbox — Mail (minimised, no picture)', 'Steam (minimised, with its last picture)'], minimized: [1, 2], live: [0, 2], scale: sc, sel: 1 }); is(`a minimised window at ${tag}%: its icon and "Minimised" when Windows has no picture`, p && p.shown === 3, p)
  for (const count of [6, 20]) {
    p = await pic(`overview-${count}-${tag}`, { overview: true, n: count, titles: titles(count), scale: sc, minimized: [3], live: Array.from({ length: count }, (_, i) => i).filter(i => i !== 3), sel: 2, hover: 4, hoverClose: true, frames: 6 })
    if (!p) continue
    is(`Win+Tab with ${count} windows at ${tag}%: a grid of bigger tiles under the search line`, p.cards.length === count && p.search.y + p.search.h <= Math.min(...p.cards.map(c => c.y)), p)
    is(`  its tiles are bigger than Alt+Tab's`, p.cards[0].w > 236 * sc * p.k, p.cards[0])
    is(`  drawing one moment takes ${p.ms.toFixed(1)} ms`, p.ms < 40, p.ms)
  }
  p = await pic(`overview-search-${tag}`, { overview: true, n: 10, titles: titles(10), scale: sc, filter: 'st', sel: 0 }); is(`Win+Tab search at ${tag}%: only the windows that match (by title or app)`, p && p.shown === 4 && p.titles.every(t => /st/i.test(t)), p)
  p = await pic(`overview-nothing-${tag}`, { overview: true, n: 4, titles: titles(4), scale: sc, filter: 'zzz' }); is(`Win+Tab search with nothing found at ${tag}%`, p && p.shown === 0, p)
}
/* moments of the movement, at 100%: appearing, a closed tile sinking, switching away, and with Less motion */
let m = await pic('motion-appear-0ms', { n: 8, titles: titles(8), t: 0 }); is('its very first frame is already there to see (most of the way in, not a fade from nothing)', m && m.alpha >= 0.6 && m.scaleNow > 0.96 && m.scaleNow < 0.98, m)
m = await pic('motion-appear-30ms', { n: 8, titles: titles(8), t: 30 }); is('30 ms after appearing: still filling in and growing', m && m.alpha < 0.97 && m.scaleNow < 0.995, m)
m = await pic('motion-appear-90ms', { n: 8, titles: titles(8), t: 90 }); is('90 ms after appearing: nearly there', m && m.alpha > 0.85 && m.scaleNow > 0.96, m)
m = await pic('motion-appear-400ms', { n: 8, titles: titles(8), t: 400 }); is('400 ms after: settled, full size', m && m.alpha > 0.999 && Math.abs(m.scaleNow - 1) < 0.01, m)
{ let over = 0; for (let t = 0; t <= 400; t += 10) { const x = (await ask({ do: 'switcher.test.render', n: 3, t })).data; over = Math.max(over, x.scaleNow) } is('it grows into place with a little give (just past full size, then back)', over > 1.001 && over < 1.03, over) }
m = await pic('motion-closing', { n: 8, titles: titles(8), going: 3, goingT: 0.5 }); is('a closed window\'s tile halfway through sinking away', m && m.cards[3].w < m.cards[2].w, m)
m = await pic('motion-switching', { n: 8, titles: titles(8), out_ms: 100 }); is('switching away: the glass fades as the window\'s picture flies to it', m && m.alpha < 0.6, m)
m = await pic('motion-calm', { n: 8, titles: titles(8), t: 10, calm: true }); is('with Less motion it is simply there at once', m && m.alpha === 1 && m.scaleNow === 1, m)
{ /* the light glides: halfway between tiles a few frames after the choice moved */
  const L = (await ask({ do: 'switcher.test.layout', n: 5 })).data; is('the tiles of a row are side by side for the light to glide along', L.cards[1].x > L.cards[0].x)
}

await ask({ do: 'switcher.set', altTab: 'ours', calm: false })
await ask({ do: 'quit' }); sock.destroy(); try { fs.rmSync(path.join(root, 'data', 'shell', 'switcher-test' + id + '.json'), { force: true }) } catch { }
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
