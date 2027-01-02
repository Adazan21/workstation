// Windows settings checks against the test-mode shell core (src/shell/WinSettings.cs and its areas): every reading is complete and
// agrees with what Windows itself says, and every change only answers with what it would do. Nothing on this PC changes: the screens,
// theme, accent, wallpaper, apps, startup switches and Windows Update are read before and after and must be the same.
//   node tests/shell-winsettings-test.mjs  (VERBOSE=1: every check)
import { spawn, execFileSync } from 'node:child_process'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID || 'winsettings'
let good = 0, bad = 0; const is = (n, ok, x = '') => { ok ? good++ : bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(x).slice(0, 400))) }
const note = s => console.log('note  ' + s)
const run = (f, a) => { try { return execFileSync(f, a, { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return '' } }
const ps = s => run('powershell', ['-NoProfile', '-NonInteractive', '-Command', s]).trim()
const reg = (k, v) => { const o = run('reg', ['query', k, '/v', v]); const m = o.match(/REG_\w+\s+(.*)$/m); return m ? m[1].trim() : null }
const nap = ms => new Promise(r => setTimeout(r, ms))
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id } })
await new Promise(r => readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) r() }))
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise(r => sock.once('connect', r))
const waiting = new Map(), events = []; let n = 0
readline.createInterface({ input: sock }).on('line', l => { const o = JSON.parse(l); if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } else if (o.ev) events.push(o) })
const ask = (q, ms = 90000) => new Promise(r => { const i = ++n; waiting.set(i, r); sock.write(JSON.stringify({ id: i, ...q }) + '\n'); setTimeout(() => { if (waiting.delete(i)) r({ ok: false, error: 'no answer in ' + ms + ' ms' }) }, ms) })
const waitEv = async (name, f = () => true, ms = 5000) => { for (let i = 0; i < ms / 50; i++) { const e = events.find(e => e.ev === name && f(e.data)); if (e) return e; await nap(50) } return null }
const bool = v => typeof v === 'boolean', str = v => typeof v === 'string', int = v => Number.isInteger(v), hex = v => /^#[0-9A-F]{6}$/i.test(v)
const dry = (a, name) => { is(name + ': answers', a.ok === true, a.error); is(name + ': only says what it would do (dry)', a.ok && a.data?.dry === true, JSON.stringify(a.data)) }
const refused = (a, name, re) => is(name, a.ok === false && str(a.error) && (!re || re.test(a.error)), JSON.stringify(a))

let a = await ask({ do: 'hello' }); is('the Windows settings part is loaded', a.data.parts.includes('winsettings')); is('it runs in test mode', a.data.test === true)
a = await ask({ do: 'win.nothing' }); refused(a, 'an unknown win. request is refused plainly', /unknown request/)

/* ---- Display */
let t0 = Date.now(); a = await ask({ do: 'win.display' }); const D = a.data
is('win.display answers', a.ok === true, a.error); is(`and quickly (${Date.now() - t0} ms)`, Date.now() - t0 < 3000); is('it says it is the test copy', D.test === true)
is('there is at least one screen', Array.isArray(D.screens) && D.screens.length > 0)
is('exactly one main screen, at 0,0', D.screens.filter(s => s.main).length === 1 && D.screens.find(s => s.main).x === 0 && D.screens.find(s => s.main).y === 0)
is('the main screen comes first', D.screens[0].main === true)
is('screens are numbered 1, 2, 3...', D.screens.every((s, i) => s.number === i + 1))
is('ids are all different', new Set(D.screens.map(s => s.id)).size === D.screens.length)
for (const s of D.screens) {
  const w = 'screen ' + s.number + ' (' + s.name + ')'
  is(w + ' has a name', str(s.name) && s.name.length > 0); is(w + ' has a device name', /^\\\\\.\\DISPLAY\d+$/.test(s.device))
  is(w + ' has a size and refresh rate', int(s.width) && s.width > 0 && int(s.height) && s.height > 0 && int(s.hz) && s.hz > 0)
  is(w + ' says which way up (0, 90, 180, 270)', [0, 90, 180, 270].includes(s.orientation))
  is(w + ' lists its sizes', Array.isArray(s.sizes) && s.sizes.length > 0)
  is(w + ': its own size is in its list, with its refresh rate', s.sizes.some(z => z.width === s.width && z.height === s.height && z.hz.includes(s.hz)), JSON.stringify(s.sizes.slice(0, 3)))
  is(w + ': sizes are widest first, each once', s.sizes.every((z, i) => !i || s.sizes[i - 1].width > z.width || (s.sizes[i - 1].width === z.width && s.sizes[i - 1].height > z.height)))
  is(w + ': refresh rates fastest first', s.sizes.every(z => z.hz.every((h, i) => !i || z.hz[i - 1] > h)))
  is(w + ': at most one recommended size', s.sizes.filter(z => z.native).length <= 1)
  is(w + ': its scale is one Windows has', [100, 125, 150, 175, 200, 225, 250, 300, 350, 400, 450, 500].includes(s.scale) && s.scales.includes(s.scale), s.scale + ' ' + s.scales)
  is(w + ': the recommended scale is offered', s.scales.includes(s.recommendedScale))
  is(w + ': scales go up in order', s.scales.every((p, i) => !i || s.scales[i - 1] < p))
  is(w + ': HDR says supported and on', bool(s.hdr?.supported) && bool(s.hdr?.on) && (s.hdr.supported || !s.hdr.on))
  is(w + ': built-in is true or false', bool(s.builtin))
  note(`${w}: ${s.width}x${s.height} at ${s.hz} Hz, scale ${s.scale}% (recommended ${s.recommendedScale}%), ${s.sizes.length} sizes, HDR ${s.hdr.supported ? (s.hdr.on ? 'on' : 'off') : 'no'}`)
}
const winScreens = +ps("Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Screen]::AllScreens.Count")
if (winScreens) is(`as many screens as Windows says (${winScreens})`, D.screens.length === winScreens || D.topology === 'clone')
const dpi = ps("Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class P{[DllImport(\"user32\")]public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);[DllImport(\"user32\")]public static extern IntPtr MonitorFromPoint(long p,uint f);[DllImport(\"shcore\")]public static extern int GetDpiForMonitor(IntPtr m,int t,out uint x,out uint y);public static uint Main(){SetThreadDpiAwarenessContext((IntPtr)(-4));uint x,y;GetDpiForMonitor(MonitorFromPoint(0,1),0,out x,out y);return x;}}'; [P]::Main()")
if (+dpi) is(`the main screen's scale matches Windows' own reading (${Math.round(+dpi / 96 * 100)}%)`, Math.round(+dpi / 96 * 100) === D.screens[0].scale, dpi)
const res = ps("Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class R{[DllImport(\"user32\")]public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);[DllImport(\"user32\")]public static extern int GetSystemMetrics(int i);public static string Main(){SetThreadDpiAwarenessContext((IntPtr)(-4));return GetSystemMetrics(0)+\"x\"+GetSystemMetrics(1);}}'; [R]::Main()")
if (/^\d+x\d+$/.test(res)) is(`the main screen's size matches Windows' (${res})`, res === D.screens[0].width + 'x' + D.screens[0].height, res)
is('how the screens are used is plain', ['extend', 'clone', 'internal', 'external', 'unknown'].includes(D.topology))
is('night light is read (on, off or unknown)', D.nightLight && (D.nightLight.on === null || bool(D.nightLight.on)))
is('no question is waiting at the start', D.keep === null)
const main = D.screens[0], other = main.sizes.find(z => !(z.width === main.width && z.height === main.height))
const before = JSON.stringify(D.screens)

if (other) {
  a = await ask({ do: 'win.display.set', screen: main.id, width: other.width, height: other.height })
  dry(a, 'a new size'); is('it says which size, for which screen', a.data?.would?.width === other.width && a.data.would.height === other.height && a.data.would.screen === main.id, JSON.stringify(a.data))
  is('the graphics driver was asked whether it could (it changes nothing)', bool(a.data?.works))
  is('and "keep these changes?" starts, 15 seconds', str(a.data?.keep?.token) && a.data.keep.seconds === 15)
  is('the event says so too', !!await waitEv('win.display.keep', d => d.token === a.data.keep.token && d.seconds === 15))
  a = await ask({ do: 'win.display' }); is('the display reading says a question is waiting', a.data.keep?.token === events.findLast(e => e.ev === 'win.display.keep').data.token && a.data.keep.left > 10 && a.data.keep.left <= 15, JSON.stringify(a.data.keep))
  const tok = a.data.keep.token
  a = await ask({ do: 'win.display.keep', token: 'k999', keep: true }); refused(a, 'an answer to the wrong question is refused', /already been answered/)
  a = await ask({ do: 'win.display.keep', token: tok, keep: true }); is('Keep: kept', a.ok && a.data.kept === true); is('the kept event comes', !!await waitEv('win.display.kept', d => d.token === tok))
  a = await ask({ do: 'win.display.keep', token: tok, keep: false }); refused(a, 'answering twice is refused', /already been answered/)
  a = await ask({ do: 'win.display.set', screen: main.id, width: other.width, height: other.height }); const t2 = a.data.keep.token
  a = await ask({ do: 'win.display.keep', token: t2, keep: false }); is('Go back: undone (dry in test mode)', a.ok && a.data.undone === true && a.data.dry === true)
  is('the undone event says it was asked', !!await waitEv('win.display.undone', d => d.token === t2 && d.why === 'asked'))
  a = await ask({ do: 'win.display.set', screen: main.id, width: other.width, height: other.height, seconds: 1 }); const t3 = a.data.keep.token
  is('the wait can be shortened in test mode', a.data.keep.seconds === 1)
  is('no answer: it goes back by itself when the time is up', !!await waitEv('win.display.undone', d => d.token === t3 && d.why === 'no-answer' && d.dry === true, 4000))
  a = await ask({ do: 'win.display' }); is('and no question is waiting any more', a.data.keep === null)
  a = await ask({ do: 'win.display.set', screen: main.id, width: other.width, height: other.height }); const t4 = a.data.keep.token
  a = await ask({ do: 'win.display.set', screen: main.id, hz: main.hz });
  a = await ask({ do: 'win.display.set', screen: main.id, orientation: 180 }); const t5 = a.data.keep.token
  is('a second change while one is waiting starts a new question', t5 !== t4)
  a = await ask({ do: 'win.display.keep', token: t4, keep: true }); refused(a, 'and the old one can\'t be answered')
  await ask({ do: 'win.display.keep', token: t5, keep: false })
} else note('only one size on the main screen: size questions not checked')
const hz2 = main.sizes.find(z => z.width === main.width && z.height === main.height).hz.find(h => h !== main.hz)
if (hz2) { a = await ask({ do: 'win.display.set', screen: main.id, hz: hz2 }); dry(a, 'a refresh rate'); is('it would set ' + hz2 + ' Hz, and asks to keep it', a.data?.would?.hz === hz2 && !!a.data.keep); await ask({ do: 'win.display.keep', token: a.data.keep.token, keep: false }) }
a = await ask({ do: 'win.display.set', screen: main.id, orientation: 90 }); dry(a, 'turning a screen'); is('it would turn it 90 degrees, and asks to keep it', a.data?.would?.orientation === 90 && !!a.data.keep); if (a.data?.keep) await ask({ do: 'win.display.keep', token: a.data.keep.token, keep: false })
const sc2 = main.scales.find(p => p !== main.scale)
if (sc2) { a = await ask({ do: 'win.display.set', screen: main.id, scale: sc2 }); dry(a, 'a scale'); is('it would set ' + sc2 + '% without asking to keep it (Windows doesn\'t either)', a.data?.would?.scale === sc2 && !a.data.keep) }
a = await ask({ do: 'win.display.set', screen: main.device, width: main.width, height: main.height }); is('the screen can be named by its device too; its own size changes nothing', a.ok && a.data.nothing === true, JSON.stringify(a))
a = await ask({ do: 'win.display.set', screen: main.id, width: 1234, height: 567 }); refused(a, 'a size the screen can\'t show is refused', /can't show 1234 × 567/)
a = await ask({ do: 'win.display.set', screen: main.id, hz: 7 }); refused(a, 'a refresh rate it can\'t do is refused', /7 times a second/)
a = await ask({ do: 'win.display.set', screen: main.id, scale: 137 }); refused(a, 'a scale Windows hasn\'t is refused', /scale can be/)
a = await ask({ do: 'win.display.set', screen: main.id, orientation: 45 }); refused(a, 'a slanted screen is refused', /0, 90, 180 or 270/)
a = await ask({ do: 'win.display.set', screen: 'no-such', width: 800, height: 600 }); refused(a, 'a screen that isn\'t there is refused', /no such screen/)
a = await ask({ do: 'win.display.set', screen: main.id, width: 'big' }); refused(a, 'a size that isn\'t a number is refused', /is a number/)
a = await ask({ do: 'win.display.set', topology: 'sideways' }); refused(a, 'a way of using the screens that doesn\'t exist is refused', /extend/)
a = await ask({ do: 'win.display.set', screen: main.id, place: 'left' }); refused(a, 'a place with no other screen is refused', /which other screen/)
if (!main.hdr.supported) { a = await ask({ do: 'win.display.set', screen: main.id, hdr: true }); refused(a, 'HDR on a screen without it is refused', /doesn't do HDR/) }
else { a = await ask({ do: 'win.display.set', screen: main.id, hdr: !main.hdr.on }); dry(a, 'HDR'); is('HDR needs no question', !a.data?.keep) }
if (D.screens.length === 1) { a = await ask({ do: 'win.display.set', screen: main.id, main: true }); is('the main screen is already main: nothing to do', a.ok && a.data.nothing === true) }
else {
  const s2 = D.screens[1]
  a = await ask({ do: 'win.display.set', screen: s2.id, main: true }); dry(a, 'another main screen'); is('it asks to keep it', !!a.data?.keep); await ask({ do: 'win.display.keep', token: a.data.keep.token, keep: false })
  a = await ask({ do: 'win.display.set', screen: s2.id, place: 'left', beside: main.id }); dry(a, 'screen 2 left of screen 1'); is('it stands its own width to the left, tops lined up', a.data?.would?.x === main.x - s2.width && a.data.would.y === main.y, JSON.stringify(a.data)); await ask({ do: 'win.display.keep', token: a.data.keep.token, keep: false })
  a = await ask({ do: 'win.display.set', screen: s2.id, place: 'below', beside: main.id }); is('below: the bottom of screen 1, left edges lined up', a.data?.would?.x === main.x && a.data.would.y === main.y + main.height); await ask({ do: 'win.display.keep', token: a.data.keep.token, keep: false })
  a = await ask({ do: 'win.display.set', topology: 'clone' }); dry(a, 'duplicate'); await ask({ do: 'win.display.keep', token: a.data.keep.token, keep: false })
}
await nap(300); a = await ask({ do: 'win.display' }); is('the screens are exactly as they were (nothing changed)', JSON.stringify(a.data.screens) === before)

/* ---- Personalisation */
a = await ask({ do: 'win.look' }); const L = a.data; is('win.look answers', a.ok === true, a.error)
for (const k of ['appsDark', 'windowsDark', 'transparency', 'accentAuto', 'accentOnBars']) is(`${k} is true or false`, bool(L[k]))
is('the accent is a colour', hex(L.accent)); is('Settings\' 48 accent colours are offered', L.accents?.length === 48 && L.accents.every(hex) && new Set(L.accents).size === 48)
const light = reg('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', 'AppsUseLightTheme')
if (light) is('apps light or dark matches the registry', L.appsDark === (parseInt(light, 16) === 0))
const sysLight = reg('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', 'SystemUsesLightTheme')
if (sysLight) is('Windows light or dark matches the registry', L.windowsDark === (parseInt(sysLight, 16) === 0))
const acc = reg('HKCU\\Software\\Microsoft\\Windows\\DWM', 'AccentColor')
if (acc) { const v = parseInt(acc, 16), want = '#' + [(v & 0xff), (v >> 8 & 0xff), (v >> 16 & 0xff)].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase(); is('the accent matches Windows\' own value (' + want + ')', L.accent === want, L.accent) }
const W = L.wallpaper; is('the wallpaper says how it is done', ['windows', 'own'].includes(W.how)); is('with Explorer running, Windows\' own wallpaper object is used', W.how === 'windows' || !ps("(Get-Process explorer -ErrorAction SilentlyContinue).Count"))
is('how it fits is one of the six', W.fits?.length === 6 && W.fits.includes(W.fit))
is('one wallpaper entry per screen', W.screens?.length === D.screens.length, W.screens?.length)
is('each says its picture (or none) and whether it is there', W.screens.every(s => (s.picture === null || str(s.picture)) && bool(s.exists) && str(s.id)))
const spi = reg('HKCU\\Control Panel\\Desktop', 'WallPaper')
if (spi && W.how === 'windows' && W.screens.length === 1) is('the main screen\'s picture is the one Windows says', W.screens[0].picture?.toLowerCase() === spi.toLowerCase() || !W.screens[0].picture, W.screens[0].picture + ' / ' + spi)
note(`look: apps ${L.appsDark ? 'dark' : 'light'}, Windows ${L.windowsDark ? 'dark' : 'light'}, accent ${L.accent}, wallpaper ${W.fit} (${W.how})`)
a = await ask({ do: 'win.look.pictures' }); is('pictures to pick are listed', a.ok && Array.isArray(a.data.pictures) && a.data.pictures.length > 0, a.error)
is('each with a small copy for the page', a.data.pictures.every(p => str(p.path) && str(p.name)) && a.data.pictures.filter(p => /^data:image\/jpeg;base64,/.test(p.thumb ?? '')).length >= Math.min(3, a.data.pictures.length))
is('none twice', new Set(a.data.pictures.map(p => p.path.toLowerCase())).size === a.data.pictures.length)
const pic = a.data.pictures.find(p => !/IrisService/.test(p.path))?.path ?? a.data.pictures[0].path
a = await ask({ do: 'win.look.set', picture: pic }); dry(a, 'a desktop picture'); is('for every screen unless one is named', a.data?.would?.screen === 'all' && a.data.would.picture === pic)
a = await ask({ do: 'win.look.set', picture: pic, screen: W.screens[0].id, fit: 'fit' }); dry(a, 'a picture for one screen, fitted'); is('it names that screen and the fit', a.data?.would?.screen === W.screens[0].id && a.data.would.fit === 'fit')
a = await ask({ do: 'win.look.set', appsDark: !L.appsDark, windowsDark: !L.windowsDark, transparency: !L.transparency, accentOnBars: !L.accentOnBars, accentAuto: !L.accentAuto, accent: '#e81123' }); dry(a, 'light/dark, see-through, accent')
is('every one is in the answer, the colour in capitals', a.data?.would && Object.keys(a.data.would).length === 6 && a.data.would.accent === '#E81123')
a = await ask({ do: 'win.look.set', accent: 'red' }); refused(a, 'an accent that isn\'t a colour is refused', /like #0078D4/)
a = await ask({ do: 'win.look.set', fit: 'squash' }); refused(a, 'a fit that doesn\'t exist is refused', /fit is one of/)
a = await ask({ do: 'win.look.set', picture: 'C:\\no\\such.jpg' }); refused(a, 'a picture that isn\'t there is refused', /isn't there/)
a = await ask({ do: 'win.look.set', picture: path.join(process.env.WINDIR, 'notepad.exe') }); refused(a, 'a file that isn\'t a picture is refused', /JPG, PNG/)
a = await ask({ do: 'win.look.set', picture: pic, screen: 'nope' }); refused(a, 'a screen that isn\'t there is refused', /no such screen/)
a = await ask({ do: 'win.look.set', appsDark: 'yes' }); refused(a, 'yes/no that isn\'t true or false is refused', /true or false/)
a = await ask({ do: 'win.look.set' }); refused(a, 'nothing to change is refused plainly', /Say what to change/)
a = await ask({ do: 'win.look.browse' }); dry(a, 'Windows\' picture box (it never opens in test mode)')
a = await ask({ do: 'win.look' }); is('the look is exactly as it was', JSON.stringify(a.data) === JSON.stringify(L))
a = await ask({ do: 'win.check.shades', accent: '#0078D4' }); const sh = a.data?.shades
is('accent shades: 8, light to dark, the colour itself in the middle', sh?.length === 8 && sh[3] === '#0078D4' && sh.every(hex), JSON.stringify(sh))
const lum = h => { const v = parseInt(h.slice(1), 16); return (v >> 16) * .3 + (v >> 8 & 255) * .59 + (v & 255) * .11 }
is('each shade darker than the one before', sh.every((h, i) => !i || lum(sh[i - 1]) >= lum(h)))
a = await ask({ do: 'win.check.place', w: 1000, h: 500, bw: 1920, bh: 1080, fit: 'fill' }); is('fill covers the screen, cropping', a.data.w >= 1920 && a.data.h === 1080 && a.data.x <= 0, JSON.stringify(a.data))
a = await ask({ do: 'win.check.place', w: 1000, h: 500, bw: 1920, bh: 1080, fit: 'fit' }); is('fit shows all of it, centred', a.data.w === 1920 && a.data.h === 960 && a.data.y === 60, JSON.stringify(a.data))
a = await ask({ do: 'win.check.place', w: 1000, h: 500, bw: 1920, bh: 1080, fit: 'center' }); is('centre keeps its size, in the middle', a.data.w === 1000 && a.data.x === 460 && a.data.y === 290)
a = await ask({ do: 'win.check.place', w: 1000, h: 500, bw: 1920, bh: 1080, fit: 'stretch' }); is('stretch fills exactly', a.data.w === 1920 && a.data.h === 1080 && a.data.x === 0)

/* ---- Apps */
t0 = Date.now(); a = await ask({ do: 'win.apps.list' }); const A = a.data?.apps ?? []
is('win.apps.list answers', a.ok === true, a.error); is(`in a few seconds (${Date.now() - t0} ms)`, Date.now() - t0 < 15000)
is('it lists apps', A.length > 5 && a.data.count === A.length)
is('ids are all different', new Set(A.map(x => x.id)).size === A.length)
is('every app has a name and a kind', A.every(x => str(x.name) && x.name.length && ['desktop', 'store'].includes(x.kind)))
is('sizes are bytes or unknown', A.every(x => x.size === null || (Number.isFinite(x.size) && x.size >= 0)))
is('install dates are yyyy-mm-dd or unknown', A.every(x => x.installed === null || /^\d{4}-\d\d-\d\d$/.test(x.installed)))
is('each says whether it can be removed', A.every(x => bool(x.canRemove)))
{ const plain = A.filter(x => /^[a-z]/i.test(x.name)).map(x => x.name.toLowerCase()), wrong = plain.filter((s, i) => i && plain[i - 1].localeCompare(s, 'en') > 0); is('by name (names starting with a plain letter)', wrong.length <= plain.length / 50, JSON.stringify(wrong.slice(0, 5))) }
is('Store apps are in it too', A.some(x => x.kind === 'store'))
is('Windows\' own frameworks are left out', !A.some(x => /^Microsoft\.(VCLibs|NET\.Native|UI\.Xaml)/.test(x.id.replace(/^pkg:/, ''))))
const known = ps("$k='HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall'; Get-ChildItem $k | ForEach-Object { $p = Get-ItemProperty $_.PSPath; if ($p.DisplayName -and $p.UninstallString -and -not $p.SystemComponent -and -not $p.ParentKeyName) { $p.DisplayName } } | Select-Object -First 5")
for (const nm of known.split(/\r?\n/).filter(Boolean)) is('an app Windows lists is here: ' + nm.trim(), A.some(x => x.name === nm.trim()), nm)
const updates = ps("$k='HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall'; Get-ChildItem $k | ForEach-Object { $p = Get-ItemProperty $_.PSPath; if ($p.DisplayName -and $p.SystemComponent -eq 1) { $p.DisplayName } } | Select-Object -First 3")
for (const nm of updates.split(/\r?\n/).filter(Boolean)) is('a part of Windows Settings hides is left out: ' + nm.trim(), !A.some(x => x.name === nm.trim() && x.kind === 'desktop'))
note(`apps: ${A.length} (${A.filter(x => x.kind === 'store').length} Store), ${A.filter(x => x.size !== null).length} with a size`)
const desk = A.find(x => x.kind === 'desktop' && x.canRemove), store = A.find(x => x.kind === 'store' && x.canRemove)
if (desk) { a = await ask({ do: 'win.apps.uninstall', app: desk.id }); dry(a, 'uninstalling ' + desk.name); is('it says the uninstaller it would run', a.data?.would?.how === 'run its own uninstaller' && str(a.data.would.run) && a.data.would.run.length > 3, JSON.stringify(a.data)) }
if (store) { a = await ask({ do: 'win.apps.uninstall', app: store.id }); dry(a, 'removing ' + store.name); is('it says the Store package it would remove', /remove the Store package/.test(a.data?.would?.how ?? '')) }
a = await ask({ do: 'win.apps.uninstall', app: 'reg:pc64:no-such-app' }); refused(a, 'an app that isn\'t there is refused', /isn't installed/)
a = await ask({ do: 'win.apps.list' }); is('nothing was uninstalled (the list is the same)', a.data.count === A.length && (!desk || a.data.apps.some(x => x.id === desk.id)) && (!store || a.data.apps.some(x => x.id === store.id)))
a = await ask({ do: 'win.check.uninstall', command: 'MsiExec.exe /I{23170F69-40C1-2702-1604-000001000000}' }); is('Windows Installer\'s change (/I) becomes remove (/X)', a.data.exe === 'MsiExec.exe' && a.data.args === '/X{23170F69-40C1-2702-1604-000001000000}', JSON.stringify(a.data))
a = await ask({ do: 'win.check.uninstall', command: '"C:\\Program Files\\App\\unins000.exe" /SILENT' }); is('a quoted uninstaller and its arguments', a.data.exe === 'C:\\Program Files\\App\\unins000.exe' && a.data.args === '/SILENT')
const sizesEv = await waitEv('win.apps.sizes', () => true, 1500); if (sizesEv) is('sizes measured afterwards come as an event', Object.values(sizesEv.data.sizes).every(v => Number.isFinite(v)))

/* ---- Startup apps */
a = await ask({ do: 'win.startup.list' }); const ST = a.data?.apps ?? []; is('win.startup.list answers', a.ok === true, a.error)
const raw = (await ask({ do: 'startup' })).data
is('the same entries the shell starts at sign-in', ST.length === raw.length)
is('each has an id, a name, on, and whether it can be switched', ST.every(x => str(x.id) && str(x.name) && bool(x.on) && bool(x.canSwitch)))
is('ids are all different', new Set(ST.map(x => x.id)).size === ST.length)
is('Workstation and run-once entries can\'t be switched', ST.every(x => x.canSwitch === (!x.ours && !x.once)))
const approved = () => run('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved', '/s']) + run('reg', ['query', 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved', '/s'])
const app0 = approved(), sw = ST.find(x => x.canSwitch)
if (sw) {
  a = await ask({ do: 'win.startup.set', app: sw.id, on: !sw.on }); dry(a, 'switching ' + sw.name)
  is('it says where Task Manager keeps that switch', ['Run', 'Run32', 'StartupFolder'].includes(a.data?.would?.key) && ['you', 'pc'].includes(a.data.would.where) && a.data.would.on === !sw.on)
  a = await ask({ do: 'win.startup.set', app: sw.id }); refused(a, 'on missing is refused', /on: true or false/)
}
a = await ask({ do: 'win.startup.set', app: 'Run|you|no-such', on: true }); refused(a, 'an entry that isn\'t there is refused', /isn't there/)
const ours = ST.find(x => x.ours); if (ours) { a = await ask({ do: 'win.startup.set', app: ours.id, on: false }); refused(a, 'Workstation itself is refused', /Workstation starts itself/) }
is('no startup switch changed', approved() === app0)
a = await ask({ do: 'win.check.startup', on: true }); is('Task Manager\'s "on": 02 and zeros', JSON.stringify(a.data.bytes) === JSON.stringify([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))
a = await ask({ do: 'win.check.startup', on: false }); is('its "off": 03, then when it was switched off', a.data.bytes[0] === 3 && a.data.bytes.length === 12 && a.data.bytes.slice(4).some(b => b))

/* ---- Default apps */
a = await ask({ do: 'win.defaults', types: ['.psd'] }); const K = a.data?.kinds ?? []; is('win.defaults answers', a.ok === true, a.error)
is('the usual kinds, then the one asked for', K.length === 9 && K[0].id === 'browser' && K.at(-1).id === '.psd')
is('each type says its app (or none) and whether it is a link', K.every(k => k.types.every(t => str(t.type) && (t.app === null || str(t.app)) && bool(t.link))))
is('http is a link, .pdf a file type', K[0].types.find(t => t.type === 'http')?.link === true && K.find(k => k.id === 'pdf').types[0].link === false)
const ftype = run('cmd', ['/c', 'assoc', '.txt']); if (/\.txt=/.test(ftype)) is('.txt has an app', !!K.find(k => k.id === 'text').types.find(t => t.type === '.txt').app)
a = await ask({ do: 'win.defaults', types: ['pdf; del'] }); refused(a, 'a made-up type is refused', /isn't a file type/)
a = await ask({ do: 'win.defaults.change', type: '.pdf' }); dry(a, 'Windows\' own chooser for .pdf (it never opens in test mode)')
a = await ask({ do: 'win.defaults.change', type: 'http' }); dry(a, 'the chooser for links')
a = await ask({ do: 'win.defaults.change', type: 'evil:thing' }); refused(a, 'a link kind that isn\'t one of ours is refused', /file type like .pdf/)

/* ---- Windows Update */
t0 = Date.now(); a = await ask({ do: 'win.update' }, 180000); const U = a.data; is('win.update answers', a.ok === true, a.error); note(`Windows Update read in ${Date.now() - t0} ms`)
if (U) {
  is('its status is plain', ['up-to-date', 'available', 'checking', 'installing', 'restart', 'paused'].includes(U.status), U.status)
  is('last looked is a time or never', U.lastCheck === null || !isNaN(Date.parse(U.lastCheck)))
  is('restart is true or false', bool(U.restart)); is('paused is null or a time', U.paused === null || !isNaN(Date.parse(U.paused.until)))
  is('updates is a list', Array.isArray(U.updates)); is('history is a list', Array.isArray(U.history))
  is('each history line has a title, a date and how it went', U.history.every(h => str(h.title) && bool(h.ok) && str(h.result)))
  is('no history line twice', new Set(U.history.map(h => h.title + h.date)).size === U.history.length)
  const pw = (await ask({ do: 'power.options' })).data
  is('"restart needed" agrees with the power menu\'s Update and restart', U.restart === !!pw.update?.pending)
  const pause = reg('HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings', 'PauseUpdatesExpiryTime')
  is('paused agrees with Windows\' own setting', (U.paused !== null) === (!!pause && Date.parse(pause) > Date.now()))
  note(`update: ${U.status}, last looked ${U.lastCheck}, ${U.updates.length} waiting, restart ${U.restart}`)
}
a = await ask({ do: 'win.update.check' }); dry(a, 'looking for updates (never in test mode)')
a = await ask({ do: 'win.update.install' }); dry(a, 'installing updates (never in test mode)')
a = await ask({ do: 'win.update.install', ids: ['11111111-1111-1111-1111-111111111111'] }); dry(a, 'installing one update')
a = await ask({ do: 'win.update.install', ids: ['not an id'] }); refused(a, 'an update id that isn\'t one is refused', /update ids/)
a = await ask({ do: 'win.update.pause', days: 14 }); dry(a, 'pausing for 2 weeks'); is('it says until when, two weeks on', Math.abs(Date.parse(a.data?.until) - Date.now() - 14 * 864e5) < 60e3)
a = await ask({ do: 'win.update.pause', days: 0 }); dry(a, 'starting updates again')
a = await ask({ do: 'win.update.pause', days: 40 }); refused(a, 'more than five weeks is refused', /1 to 35/)

/* ---- Storage, Time and language, Mouse and keyboard, Accounts, Privacy */
a = await ask({ do: 'win.storage' }); const SG = a.data; is('win.storage answers', a.ok === true, a.error)
is('it lists the drives, the Windows one marked', SG.drives.length > 0 && SG.drives.filter(d => d.system).length === 1 && SG.drives.every(d => d.total > 0 && d.free >= 0 && d.free <= d.total))
const sysFree = +ps("(Get-PSDrive ($env:SystemDrive.TrimEnd(':'))).Free"); if (sysFree) is('free space on the Windows drive matches Windows (within 1 GB)', Math.abs(SG.drives.find(d => d.system).free - sysFree) < 2 ** 30)
is('Storage Sense is on or off', ['on', 'off'].includes(SG.sense))
const sense = reg('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\StorageSense\\Parameters\\StoragePolicy', '01'); if (sense) is('Storage Sense matches the registry', (SG.sense === 'on') === (parseInt(sense, 16) === 1))
const kinds = await waitEv('win.storage.kinds', () => true, 70000); is('sizes by kind come afterwards', !!kinds && ['documents', 'pictures', 'videos', 'music', 'downloads', 'desktop', 'temp', 'bin'].every(k => Number.isFinite(kinds.data.kinds[k])), JSON.stringify(kinds?.data))
a = await ask({ do: 'win.storage' }); is('and the next reading has them at once', a.data.kinds && a.data.kinds.temp === kinds?.data.kinds.temp)
a = await ask({ do: 'win.storage.set', sense: SG.sense !== 'on' }); dry(a, 'Storage Sense')
for (const w of ['bin', 'temp', 'cleanup']) { a = await ask({ do: 'win.storage.clean', what: w }); dry(a, 'freeing space: ' + w) }
a = await ask({ do: 'win.storage.clean', what: 'everything' }); refused(a, 'an unknown clean-up is refused', /bin, temp or cleanup/)
a = await ask({ do: 'win.time' }); const TM = a.data; is('win.time answers', a.ok === true, a.error)
is('the time zone is Windows\' own', TM.zone.id === ps('(Get-TimeZone).Id'), TM.zone.id)
is('every time zone is offered, each once', TM.zones.length > 100 && new Set(TM.zones.map(z => z.id)).size === TM.zones.length && TM.zones.some(z => z.id === TM.zone.id))
is('set by itself: time and zone are true or false', bool(TM.auto.time) && bool(TM.auto.zone)); is('24 hours is true or false', bool(TM.hours24))
const sft = reg('HKCU\\Control Panel\\International', 'sShortTime'); if (sft) is('24 hours matches the Region setting (' + sft + ')', TM.hours24 === /H/.test(sft))
is('the keyboards are listed, one used first', TM.keyboards.length > 0 && TM.keyboards.filter(k => k.default).length === 1)
const other2 = TM.zones.find(z => z.id !== TM.zone.id)
a = await ask({ do: 'win.time.set', zone: other2.id }); dry(a, 'a time zone'); is('it names the zone', a.data?.would?.zone === other2.id)
a = await ask({ do: 'win.time.set', hours24: !TM.hours24, autoTime: !TM.auto.time, autoZone: !TM.auto.zone }); dry(a, '24 hours and setting by itself'); is('and says Windows would ask for permission', /permission/.test(a.data?.asks ?? ''))
a = await ask({ do: 'win.time.set', zone: 'Mars Standard Time' }); refused(a, 'a time zone that doesn\'t exist is refused', /time zones/)
a = await ask({ do: 'win.time.set' }); refused(a, 'nothing to change is refused', /Say what to change/)
a = await ask({ do: 'win.time' }); is('the time zone didn\'t change', a.data.zone.id === TM.zone.id && a.data.hours24 === TM.hours24)
a = await ask({ do: 'win.input' }); const IN = a.data; is('win.input answers', a.ok === true, a.error)
is('pointer speed 1-20, scrolling, double-click, key repeat', IN.pointerSpeed >= 1 && IN.pointerSpeed <= 20 && (IN.scrollLines === -1 || IN.scrollLines > 0) && IN.doubleClick > 0 && IN.repeatDelay >= 0 && IN.repeatDelay <= 3 && IN.repeatRate >= 0 && IN.repeatRate <= 31, JSON.stringify(IN))
const msp = reg('HKCU\\Control Panel\\Mouse', 'MouseSensitivity'); if (msp) is('pointer speed matches the registry', IN.pointerSpeed === +msp)
const dct = reg('HKCU\\Control Panel\\Mouse', 'DoubleClickSpeed'); if (dct) is('double-click speed matches the registry', IN.doubleClick === +dct)
const swp = reg('HKCU\\Control Panel\\Mouse', 'SwapMouseButtons'); if (swp) is('swapped buttons match the registry', IN.swap === (swp === '1'))
a = await ask({ do: 'win.input.set', pointerSpeed: IN.pointerSpeed === 20 ? 19 : IN.pointerSpeed + 1, swap: !IN.swap, precision: !IN.precision, scrollLines: -1, doubleClick: 600, repeatDelay: 2, repeatRate: 20 }); dry(a, 'every mouse and keyboard setting'); is('all seven in the answer', Object.keys(a.data?.would ?? {}).length === 7)
a = await ask({ do: 'win.input.set', pointerSpeed: 99 }); refused(a, 'a pointer speed past 20 is refused', /1 to 20/)
a = await ask({ do: 'win.input.set', scrollLines: 0 }); refused(a, 'scrolling 0 lines is refused', /1 or more/)
a = await ask({ do: 'win.input.set', swap: 'left' }); refused(a, 'swap that isn\'t true or false is refused', /true or false/)
a = await ask({ do: 'win.input' }); is('mouse and keyboard are exactly as they were', JSON.stringify(a.data) === JSON.stringify(IN))
a = await ask({ do: 'win.account' }); const AC = a.data; is('win.account answers', a.ok === true, a.error)
is('your user name is Windows\'', AC.user === process.env.USERNAME); is('the kind of account is plain', ['microsoft', 'local', 'work'].includes(AC.kind))
is('administrator is true or false', bool(AC.admin)); is('the picture is a picture or none', AC.picture === null || /^data:image\/(png|jpeg);base64,/.test(AC.picture))
is('how to change the password is said plainly', /Ctrl \+ Alt \+ Delete/.test(AC.howToChange))
const inAdmins = /S-1-5-32-544/.test(run(path.join(process.env.WINDIR, 'System32', 'whoami.exe'), ['/groups'])); is('administrator agrees with Windows\' own list of groups', AC.admin === inAdmins)
a = await ask({ do: 'win.privacy' }); const PV = a.data; is('win.privacy answers', a.ok === true, a.error)
is('camera, microphone and location', JSON.stringify(PV.kinds.map(k => k.id)) === '["webcam","microphone","location"]')
for (const k of PV.kinds) {
  is(k.label + ': the PC\'s and your switch are on or off', ['on', 'off'].includes(k.device) && ['on', 'off'].includes(k.you))
  const you = reg('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\' + k.id, 'Value'); if (you) is(k.label + ': your switch matches the registry', (k.you === 'on') === (you !== 'Deny'))
  is(k.label + ': each app has a name, ids and a switch', k.apps.every(x => str(x.name) && x.name.length && Array.isArray(x.ids) && x.ids.length > 0 && bool(x.on) && bool(x.inUse)))
  is(k.label + ': each app once', new Set(k.apps.map(x => x.name + x.packaged)).size === k.apps.length)
}
const pk = PV.kinds.find(k => k.apps.length)
if (pk) { const ap = pk.apps[0]; a = await ask({ do: 'win.privacy.set', kind: pk.id, app: ap.ids[0], on: !ap.on }); dry(a, 'one app\'s ' + pk.label.toLowerCase()) }
a = await ask({ do: 'win.privacy.set', kind: 'microphone', on: false }); dry(a, 'the microphone for every app')
a = await ask({ do: 'win.privacy.set', kind: 'webcam', app: '..\\..\\Run', on: false }); refused(a, 'a made-up app is refused (nothing outside the list is written)', /isn't an app on the list/)
a = await ask({ do: 'win.privacy.set', kind: 'webcam', app: 'no.such.app_123', on: false }); refused(a, 'an app that isn\'t listed is refused', /isn't an app on the list/)
a = await ask({ do: 'win.privacy.set', kind: 'thoughts', on: false }); refused(a, 'a kind that isn\'t one is refused', /webcam, microphone or location/)
a = await ask({ do: 'win.privacy.device', kind: 'location', on: true }); dry(a, 'location for the whole PC'); is('it says Windows would ask for permission', /permission/.test(a.data?.asks ?? ''))
a = await ask({ do: 'win.privacy' }); is('privacy is exactly as it was', JSON.stringify(a.data.kinds.map(k => [k.device, k.you, k.apps.map(x => x.on)])) === JSON.stringify(PV.kinds.map(k => [k.device, k.you, k.apps.map(x => x.on)])))
await nap(300)
is('no event said anything was really changed', !events.some(e => /^win\./.test(e.ev) && e.data && e.data.dry === false))
await ask({ do: 'quit' }); sock.end()
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
