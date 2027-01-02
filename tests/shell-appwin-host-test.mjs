// The app windows (src/AppWindow.cs): the host's side of Files (and Settings, Calculator, Clock...) as normal windows of their own in the
// whole-desktop edition, checked without Workstation.exe (its running copy is never touched). A stand-in (tests/shell/AppWinPoke.cs)
// compiles the very same window class and the very same shell link (src/Shell.cs), places the window far off every screen, never lets it
// take the keyboard and gives it a hidden owner, so it has no taskbar button and nothing shows on the person's screen.
// Checks: a normal app window for the taskbar and Alt+Tab (caption, resize frame, minimise and maximise boxes, system menu; never a tool
// window), with Windows' title bar replaced by its own (the client reaches the top; Windows' invisible borders kept left, right and below),
// what Windows is told is under the mouse (drag, the top resize edge and corners, the buttons, Windows' own borders), its buttons, the
// page's requests about its window (title, icon, minimise, maximise, close), which news it hears, where a new window opens (remembered,
// kept on a screen, stepped from one already there), the page under the title bar, snapping by its visible frame (Win+arrows), page points
// to screen points, links going out, and on the bar: the shell link names it as its app with its own icon, never as Workstation.exe, and
// never takes it for the desktop itself. Then the real Files page in it (a test copy of the shell core listing a temp folder), pictured.
//   node tests/shell-appwin-host-test.mjs           (temp folders only)
//   node tests/shell-appwin-host-test.mjs --shots   (also saves pictures of the real window in shots\: title bar and Files, normal and small)
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app'), SHOTS = process.argv.includes('--shots') ? path.join(ROOT, 'shots') : null
const TID = process.env.WS_SHELL_TEST_ID || 'appwin'
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-appwin-host-'))), kids = [], shots = []
const CSC = ['C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\Roslyn\\csc.exe', 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'].find(f => fs.existsSync(f))
const PIPE = 'workstation-shell-test-' + TID + '-link' + process.pid
// a picture for app.icon: a small amber PNG, as a page draws one
const PNG = (() => { const w = 16, raw = Buffer.alloc((w * 4 + 1) * w); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) raw.set([245, 180, 58, 255], y * (w * 4 + 1) + 1 + x * 4)
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([l, td, c]) }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(w, 4); ih[8] = 8; ih[9] = 6
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64') })()

function poke(args, env = {}) {
  const p = spawn(path.join(tmp, 'AppWinPoke.exe'), args, { windowsHide: true, env: { ...process.env, ...env } }); kids.push(p)
  const seen = [], waiters = []; readline.createInterface({ input: p.stdout }).on('line', l => { seen.push(l); for (const w of [...waiters]) if (w.f(l)) { waiters.splice(waiters.indexOf(w), 1); w.r(l) } })
  const next = (f, ms = 15000) => new Promise(r => { const i = seen.findIndex(f); if (i >= 0) return r(seen.splice(i, 1)[0]); const w = { f, r: l => { seen.splice(seen.indexOf(l), 1); r(l) } }; waiters.push(w); setTimeout(() => { const j = waiters.indexOf(w); if (j >= 0) { waiters.splice(j, 1); r(null) } }, ms) })
  const ask = (cmd, start, ms) => { p.stdin.write(cmd + '\n'); return next(l => l.startsWith(start), ms) }
  return { p, next, ask, seen }
}

// --glass (inside Windows Sandbox only, tests/sandbox/glass-run.ps1): Files as a real window on the Sandbox's screen, in front and not, over
// a bright wallpaper, a dark one and a busy window, pictured from the screen itself (what DWM really shows), with the same page without the
// glass beside it, and what a frame costs in each while the marble moves (the hand over the window).
const CUR = { P: null, ask: null }
const GLASS = process.argv.includes('--glass') && os.userInfo().username === 'WDAGUtilityAccount', GLASSDIR = process.env.WS_GLASS_SHOTS || path.join(ROOT, 'shots')
async function glassShots(T) {
  fs.mkdirSync(GLASSDIR, { recursive: true })
  const one = async (app, tag) => {
    const G = poke([path.join(tmp, 'page-' + tag), path.join(APP, 'looks'), 'shared/app.html?app=files&look=jarvis&n=1'], { WS_APPWIN_SHOW: '1', WS_APPWIN_APP: app })
    readline.createInterface({ input: G.p.stdout }).on('line', l => {
      if (l.startsWith('note  ')) console.log(l)
      if (!l.startsWith('heard H')) return; const q = JSON.parse(l.slice(7))
      if (q.t === 'ready') { G.p.stdin.write('post ' + JSON.stringify({ t: 'shell', on: true, apps: true, appwin: 'files' }) + '\n'); G.p.stdin.write('post ' + JSON.stringify({ t: 'app.args', args: { target: { path: T('Holiday') }, select: null } }) + '\n') }
      else if (q.t === 'shell.do') CUR.ask(q)
    })
    CUR.P = G
    await G.next(l => l.startsWith('hwnd') || l.startsWith('error'), 30000); await nap(2500)
    const gl = await G.ask('glass', 'glass'); console.log('note  ' + tag + ': ' + gl)
    if (tag === 'glass') check('on the Sandbox\'s screen with no Explorer, Files\' window is clear glass (no Acrylic, nothing frosted) and a see-through page', gl?.includes('True backdrop=1') && gl.includes('pageback=0,'), gl)
    await G.ask('shot ' + path.join(GLASSDIR, `glass-${tag}-alone.png`), 'shot ')
    for (const mode of ['bright', 'dark', 'busy']) {
      console.log('note  ' + await G.ask('behind ' + mode, 'behind')); console.log('note  ' + await G.ask('front', 'front')); await nap(1200)
      const a = await G.ask('shot ' + path.join(GLASSDIR, `glass-${tag}-${mode}-front.png`), 'shot '); console.log(`note  ${tag} ${mode} in front: title, corner, side ${a}`)
      await G.ask('away', 'away'); await nap(900)
      const b = await G.ask('shot ' + path.join(GLASSDIR, `glass-${tag}-${mode}-back.png`), 'shot '); console.log(`note  ${tag} ${mode} not in front: ${b}`)
      shots.push(`glass-${tag}-${mode}-front.png / -back.png  Files (${tag}) over a ${mode} background, in front and not`)
    }
    await G.ask('behind busy', 'behind'); await G.ask('front', 'front'); await nap(800)
    /* what a frame costs while the hand moves over it (the marble turns): 4 seconds of frames */
    await G.ask(`page window.__fr = null; (async () => { const w = document.querySelector('.fw'), r = w.getBoundingClientRect(), t = []; let last = performance.now(), i = 0; const end = last + 4000; await new Promise(ok => { const f = now => { t.push(now - last); last = now; i++; w.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.left + r.width * (0.5 + 0.45 * Math.sin(i / 20)), clientY: r.top + r.height * (0.5 + 0.4 * Math.cos(i / 27)) })); if (now < end) requestAnimationFrame(f); else ok() }; requestAnimationFrame(f) }); t.shift(); t.sort((a, b) => a - b); const q = p => t[Math.min(t.length - 1, Math.floor(t.length * p))].toFixed(1); return t.length + ' frames, median ' + q(.5) + ' ms, 95% ' + q(.95) + ' ms, worst ' + t[t.length - 1].toFixed(1) + ' ms, over 20 ms: ' + t.filter(x => x > 20).length })().then(v => { window.__fr = v }); true`, 'ran')
    let ms = null; for (let i = 0; i < 40 && !ms; i++) { await nap(250); const v = await G.ask('page window.__fr', 'ran'); if (v && v !== 'ran null') ms = v.slice(4) }
    console.log(`note  ${tag} frames with the marble moving: ${ms}`)
    if (tag === 'glass') await maxAndMenus(G)
    if (tag === 'glass') {
      const mn = await G.ask('menu', 'menu', 8000); check('its system menu still shows on a right-click on the title bar (Windows\' own menu, shown by the window)', /shown=1 seen=True sysmenustyle=False/.test(mn ?? ''), mn)
      const af = await G.ask('altf4', 'altf4', 8000); check('and Alt+F4 still closes it', af === 'altf4 closed=True', af)
    }
    G.p.stdin.end(); await nap(800); try { G.p.kill() } catch {}
  }
  await one('files', 'glass'); await one('filesplain', 'plain')
}
/* Files maximised ("full screen", as the shell core opens it: src/shell/Fill.cs) and right-clicked with the real mouse, on the Sandbox's
   screen: no light line at the screen's edges or under the title bar, and its own right-click menus open, stay open and read over a bright
   and a dark background, with no browser menu anywhere in Files. Pictures at 1:1 in shots\ (max-*, menu-*). */
async function maxAndMenus(G) {
  const val = async js => { const r = await G.ask('page ' + js, 'ran', 8000); try { return JSON.parse(r.slice(4)) } catch { return r } }
  const shotTo = n => path.join(GLASSDIR, n)
  await G.ask('behind dark', 'behind'); await G.ask('front', 'front')
  const was = (await G.ask('frame', 'frame'))?.split(' ').slice(1, 5).map(Number) ?? [] /* the window before: where its edges and buttons were */
  const mx = await G.ask('maxwin 1', 'maxwin', 10000); console.log('note  ' + mx)
  const num = (s, k) => (s?.match(new RegExp(k + '=(-?\\d+) (-?\\d+) (-?\\d+) (-?\\d+)')) ?? []).slice(1).map(Number)
  const cl = num(mx, 'client'), sc = num(mx, 'work')
  check('maximised (as the shell core opens it full screen), Files fills the screen exactly: nothing of it past the screen\'s edges, no strip of frame showing', /zoomed=True/.test(mx ?? '') && cl.join(' ') === sc.join(' '), mx)
  check('and its page is told it is maximised', await val(`document.body.classList.contains('max')`) === true)
  const W = sc[2] - sc[0], H = sc[3] - sc[1]
  for (const mode of ['dark', 'bright']) {
    await G.ask('behind ' + mode, 'behind'); await G.ask('front', 'front'); await nap(900)
    const e = await G.ask('edges', 'edges', 10000); console.log(`note  maximised over ${mode}: ${e}`)
    const v = Object.fromEntries((e ?? '').split(' ').slice(1).map(x => { const [k, a] = x.split('='); return [k, (a ?? '').split(',').map(Number)] }))
    /* a light line: an outer row or column, or a row at the title bar's foot, clearly brighter than the rows just inside it */
    const lines = []; const cmp = (a, b) => { if (v[a] && v[b] && v[a][0] - v[b][0] > 18) lines.push(`${a} ${v[a][0]} vs ${b} ${v[b][0]}`) }
    cmp('top0', 'top3'); cmp('top1', 'top3'); cmp('left0', 'left4'); cmp('right0', 'right4'); cmp('bottom0', 'bottom4'); cmp('left1', 'left4'); cmp('right1', 'right4'); cmp('bottom1', 'bottom4')
    for (const k of ['cap-1', 'cap+0', 'cap+1']) cmp(k, 'cap-3'), cmp(k, 'cap+3')
    if (mode === 'dark') check('maximised over a dark background: no light line along any screen edge or under the title bar', lines.length === 0, lines.join('; ') + ' | ' + e)
    /* where the window's edges were before it was maximised (its right and bottom edge, inside the list now): never a line left there */
    if (was.length === 4) {
      const [L, T, R, B] = was, lum = async (...a) => +(await G.ask('lum ' + a.join(' '), 'lum'))?.split(' ')[1]
      const col = await lum(R - 5, T + 60, R - 5, B - 60), colBy = await lum(R + 12, T + 60, R + 12, B - 60), row = await lum(L + 260, B - 5, R - 260, B - 5), rowBy = await lum(L + 260, B + 12, R - 260, B + 12)
      const ghost = `column at the old right edge ${col} vs beside it ${colBy}; row at the old bottom edge ${row} vs below it ${rowBy}`; console.log(`note  maximised over ${mode}: ${ghost}`)
      check(`maximised over a ${mode} background: nothing left of the window as it was (no light line where its edges were)`, Math.abs(col - colBy) <= 14 && Math.abs(row - rowBy) <= 14, ghost)
    }
    else console.log('note  bright: rows brighter than their neighbours: ' + (lines.join('; ') || 'none'))
    await G.ask(`grab ${shotTo(`max-${mode}-top-left.png`)} 0 0 ${Math.min(W, 520)} 110`, 'grab'); await G.ask(`grab ${shotTo(`max-${mode}-top-right.png`)} ${W - Math.min(W, 520)} 0 ${Math.min(W, 520)} 110`, 'grab')
    await G.ask(`grab ${shotTo(`max-${mode}-bottom-left.png`)} 0 ${H - 110} ${Math.min(W, 520)} 110`, 'grab'); await G.ask(`grab ${shotTo(`max-${mode}-bottom-right.png`)} ${W - Math.min(W, 520)} ${H - 110} ${Math.min(W, 520)} 110`, 'grab')
    await G.ask(`grab ${shotTo(`max-${mode}-full.png`)} 0 0 ${W} ${H}`, 'grab')
    shots.push(`max-${mode}-*.png  Files maximised over a ${mode} background: its corners and edges at 1:1, and the whole screen`)
  }
  /* the right-click menus, with the real mouse, maximised and not */
  const where = async js => { const p = await val(`(() => { const e = ${js}; if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left + Math.min(90, r.width / 2)), Math.round(r.top + r.height / 2)] })()`); return Array.isArray(p) ? p : null }
  const menuState = () => val(`(() => { const m = document.querySelector('.fw-menu'); if (!m) return { open: false }; const r = m.getBoundingClientRect(), s = getComputedStyle(m); return { open: true, items: m.querySelectorAll('.fw-mi').length, first: m.querySelector('.fw-mt')?.textContent, bg: s.backgroundColor, blur: s.backdropFilter, op: s.opacity, vis: s.visibility, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], fits: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, focus: !!document.activeElement?.closest('.fw-menu') } })()`)
  const tryAt = async (name, js, wantMenu, picture) => {
    await G.ask('esc', 'esc'); await nap(300)
    const p = await where(js); if (!p) { check(`right-click ${name}: found it on the page`, false, js); return }
    const r = await G.ask(`rclick ${p[0]} ${p[1]}`, 'rclick', 10000); const m = await menuState()
    const browserMenu = ((r ?? '').split('new windows=[')[1]?.split(']')[0] ?? '').split('; ').some(x => { const n = x.split(' '), w = +n[3] - +n[1], h = +n[4] - +n[2]; return /msedgewebview2|Chrome_WidgetWin|#32768/.test(x) && w > 120 && h > 60 }) /* a menu, not a tooltip (a title shown by the mouse) */
    console.log(`note  right-click ${name}: ${r} | menu ${JSON.stringify(m)}`)
    if (wantMenu) check(`right-click ${name}: Files' own menu opens there and stays open, with the keyboard in it, fully on the screen, and no other menu with it`, m?.open && m.items >= 2 && m.fits && m.focus && /active=True/.test(r ?? '') && !browserMenu, JSON.stringify(m) + ' | ' + r)
    else check(`right-click ${name}: never the browser's own menu (Back, Reload, Inspect...)`, !browserMenu, r)
    if (wantMenu && m?.open) {
      const [bl, bt, bw, bh] = m.bg.match(/[\d.]+/g)?.map(Number) ?? []; check(`and the menu is readable on clear glass: a dark tinted back at least as strong as the pills' (${m.bg})`, (bh ?? 1) >= .68, m.bg)
    }
    if (picture) { const s = await G.ask(`shot ${shotTo(picture)}`, 'shot '); shots.push(`${picture}  right-click ${name}`) }
  }
  const file = `[...document.querySelectorAll('.fw-it')].find(x => x.textContent.includes('beach'))`
  for (const mode of ['bright', 'dark']) { await G.ask('behind ' + mode, 'behind'); await G.ask('front', 'front'); await nap(700); await tryAt(`on a file, maximised, over ${mode}`, file, true, `menu-max-${mode}.png`) }
  await tryAt('on the empty part of the folder', `document.querySelector('.fw-list')`, true, null)
  await tryAt('on the side (Home)', `[...document.querySelectorAll('.fw-side *')].find(x => x.children.length === 0 && x.textContent.trim() === 'Home')`, false, null)
  await tryAt('on the top bar (the address)', `document.querySelector('.fw-crumbs')`, false, null)
  await tryAt('on the status line', `document.querySelector('.fw-foot')`, false, null)
  await G.ask('esc', 'esc')
  /* a real drag of a file onto a folder, maximised over bright, held there: pictured, and nothing wider than the file area drawn for it */
  await G.ask('behind bright', 'behind'); await G.ask('front', 'front'); await nap(600)
  await val(`(() => { const fa = document.querySelector('.fw-list').getBoundingClientRect(); window.__wideBefore = new Set([...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().width > fa.width + 4)); return true })()`)
  const fp = await where(file), dp = await where(`[...document.querySelectorAll('.fw-it')].find(x => x.textContent.includes('Day one'))`)
  if (fp && dp) {
    await G.ask(`ldown ${fp[0]} ${fp[1]}`, 'ldown'); await G.ask(`lmove ${fp[0] + 30} ${fp[1] + 12}`, 'lmove'); await G.ask(`lmove ${dp[0] + 40} ${dp[1]}`, 'lmove'); await nap(300)
    const wide = await val(`(() => { const fa = document.querySelector('.fw-list').getBoundingClientRect(), before = window.__wideBefore ?? new Set(); return [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); if (r.width <= fa.width + 4 || before.has(e)) return false; const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; return s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.backgroundImage !== 'none' || s.boxShadow !== 'none' || parseFloat(s.borderTopWidth) > 0 }).map(e => e.tagName + '.' + e.className) })()`)
    const drg = await val(`({ dragging: window.__files?.state?.dragging, ghost: document.querySelector('.fw-ghost')?.textContent })`)
    await G.ask(`shot ${shotTo('drag-max-bright.png')}`, 'shot '); shots.push('drag-max-bright.png  a file dragged onto a folder with the real mouse, maximised, over bright (held)')
    console.log('note  drag held over Day one: ' + JSON.stringify(drg) + ' wide: ' + JSON.stringify(wide))
    check('maximised, a real drag of a file onto a folder shows the card and lights the folder, with nothing drawn wider than the file area (no long box across the screen)', drg?.dragging === true && /Day one/.test(drg.ghost ?? '') && Array.isArray(wide) && wide.length === 0, JSON.stringify({ drg, wide }))
    await G.ask(`lmove ${fp[0]} ${fp[1]}`, 'lmove'); await G.ask('lup', 'lup'); await nap(900) /* let go on the file itself: nothing is moved */
  } else check('maximised drag: found the file and the folder', false, JSON.stringify({ fp, dp }))
  const rs = await G.ask('maxwin 0', 'maxwin', 10000); console.log('note  restored: ' + rs)
  await G.ask('behind bright', 'behind'); await G.ask('front', 'front'); await nap(700)
  await tryAt('on a file, in a normal window, over bright', file, true, 'menu-normal-bright.png')
  await G.ask('esc', 'esc')
}

try {
  execFileSync(CSC, ['-nologo', '-target:winexe', '-platform:x86', '-out:' + path.join(tmp, 'AppWinPoke.exe'), '-r:' + path.join(APP, 'Microsoft.Web.WebView2.Core.dll'), '-r:System.Web.Extensions.dll', '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', path.join(HERE, 'shell', 'AppWinPoke.cs'), path.join(ROOT, 'src', 'AppWindow.cs'), path.join(ROOT, 'src', 'Shell.cs')])
  for (const f of ['Microsoft.Web.WebView2.Core.dll', 'WebView2Loader.dll']) fs.copyFileSync(path.join(APP, f), path.join(tmp, f))
  check('AppWindow.cs and Shell.cs compile on their own (as build.cmd builds them into Workstation.exe)', fs.existsSync(path.join(tmp, 'AppWinPoke.exe')))

  // ---- the stand-in shell core on its own pipe: it answers the link's hello and "windows", and sends what we tell it
  const coreSocks = []; let coreLines = []
  const core = net.createServer(s => { coreSocks.push(s); readline.createInterface({ input: s }).on('line', l => { const m = JSON.parse(l); coreLines.push(m); if (m.do === 'hello') s.write(JSON.stringify({ id: m.id, ok: true, data: { pid: 4321 } }) + '\n'); else if (m.do === 'windows') s.write(JSON.stringify({ id: m.id, ok: true, data: [{ hwnd: me, exe: 'C:\\Program Files\\Workstation\\app\\Workstation.exe', title: 'Files', pid: 1 }, { hwnd: 4242, exe: 'C:\\Windows\\notepad.exe', title: 'notes - Notepad', pid: 2 }] }) + '\n') }) }).listen('\\\\.\\pipe\\' + PIPE)
  const coreSay = m => { for (const s of coreSocks) s.write(JSON.stringify(m) + '\n') }

  const dir = path.join(tmp, 'page'); fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'index.html'), `<!doctype html><html><body style="margin:0;background:#2a6fd6"><script>window.__got = []; chrome.webview.addEventListener('message', e => __got.push(e.data)); chrome.webview.postMessage('H' + JSON.stringify({ t: 'ready', hear: ['apps'] }))</script></body></html>`)
  const P = poke([dir], { WS_SHELL_PIPE: PIPE }), { ask, next } = P
  const hw = await next(l => l.startsWith('hwnd') || l.startsWith('error'), 30000); var me = +hw?.split(' ')[1]
  check('the window and its page start', hw?.startsWith('hwnd'), hw)
  check('its page says it is ready, naming the news it wants', !!(await next(l => l.startsWith('heard H') && l.includes('"ready"'), 15000)))

  // ---- what Windows sees
  const st = (await ask('style', 'style'))?.split(' ')
  check('a normal window: title bar style, resize frame, minimise and maximise boxes (so Windows snaps it, maximises it to the work area, Alt+F4)', st?.slice(1, 5).every(x => x === 'True'), st?.join(' '))
  check('Files (true glass) has no system menu style, so DWM draws no second set of buttons behind its title bar (its system menu is shown by the window itself: checked in the Sandbox with --glass)', st?.[5] === 'False', st?.join(' '))
  check('never a tool window, and shown without taking the keyboard here', st?.[6] === 'False' && st[7] === 'True', st?.join(' '))
  check('Workstation.exe\'s own app windows are app windows: on the taskbar (the shell core lists them, the 3D bar shows them) and in Alt+Tab', st?.[10] === 'True' && st[11] === 'False', st?.join(' '))
  const fr = (await ask('frame', 'frame'))?.split(' ').slice(1).map(Number) ?? [], [wL, wT, wR, wB, cL, cT, cR, cB, vL, vT, vR, vB] = fr
  check('Windows\' title bar is gone: the client area reaches the window\'s top (its own title bar is drawn there)', cT === wT, fr.join(' '))
  check('Windows\' own resize borders are kept left, right and below (invisible, as on every Windows 11 window)', cL > wL && cR < wR && cB < wB && cL - wL <= 16 && wR - cR <= 16 && wB - cB <= 16, fr.join(' '))
  check('the visible frame Windows draws (rounded corners, shadow) is the window less those borders, from its very top', vT === wT && vL >= wL && vR <= wR && vB <= wB && vR - vL >= cR - cL - 2, fr.join(' '))
  const W = cR - cL, cap = +(await ask('screen 0 0', 'screen'))?.split('cap=')[1]?.split(' ')[0]
  const hit = async (x, y) => +(await ask(`hit ${x} ${y}`, 'hit'))?.split(' ')[1]
  check('its title bar is a caption to Windows: dragging, double-click to maximise, right-click for the system menu, dragging to an edge to snap', await hit(Math.round(W / 3), Math.round(cap / 2)) === 2 && await hit(60, cap - 2) === 2)
  check('its top few pixels resize it (top, top-left and top-right corners)', await hit(Math.round(W / 2), 1) === 12 && await hit(2, 1) === 13 && await hit(W - 3, 1) === 14)
  check('its buttons are its own to press (not Windows\' caption)', await hit(W - 20, Math.round(cap / 2)) === 1 && await hit(W - 70, Math.round(cap / 2)) === 1 && await hit(W - 120, Math.round(cap / 2)) === 1)
  check('below the title bar is the page', await hit(Math.round(W / 2), cap + 40) === 1)
  check('Windows\' own borders still resize it: left, right, bottom', await hit(-3, 200) === 10 && await hit(W + 2, 200) === 11 && await hit(Math.round(W / 2), cB - cT + 2) === 15)
  check('maximised, its top is where the screen starts (Windows pushes the frame off it), never cut off', +(await ask('ctop 100 1 8', 'ctop'))?.split(' ')[1] === 108 && +(await ask('ctop 100 0 8', 'ctop'))?.split(' ')[1] === 100)

  // ---- its buttons and the page's requests
  let r = await ask('press 0', 'did'); check('its minimise button minimises it', r?.startsWith('did min '), r)
  r = await ask('press 1', 'did'); check('its maximise button maximises it', r?.startsWith('did max '), r)
  r = await ask('does ' + JSON.stringify({ t: 'app.title', text: 'Downloads - Files' }), 'does'); check('the page names what it shows: the window\'s title (Alt+Tab, the bar\'s key) and its title bar', r?.includes('title=Downloads - Files text=Downloads - Files'), r)
  r = await ask('does ' + JSON.stringify({ t: 'app.title', text: '' }), 'does'); check('an empty title is the app\'s name', r?.includes('title=Files text=Files'), r)
  r = await ask('does ' + JSON.stringify({ t: 'app.icon', png: 'data:text/html,<b>x</b>' }), 'does'); check('an icon that is not a PNG is refused', r?.includes('icon=False'), r)
  r = await ask('does ' + JSON.stringify({ t: 'app.icon', png: PNG }), 'does'); check('the page\'s icon (a PNG it drew) is the window\'s', r?.includes('icon=True'), r)
  r = await ask('does ' + JSON.stringify({ t: 'app.min' }), 'does'); check('the page can minimise its window', r?.includes('did=min'), r)
  r = await ask('does ' + JSON.stringify({ t: 'app.max', on: false }), 'does'); check('and restore it', r?.includes('did=restore'), r)
  const fr0 = (await ask('frame', 'frame'))?.split(' ').slice(1).map(Number)
  r = await ask('does ' + JSON.stringify({ t: 'app.size', w: 620, h: 560 }), 'does'); const fr1 = (await ask('frame', 'frame'))?.split(' ').slice(1).map(Number)
  check('the page can ask for a new size (Calculator\'s modes): the page area becomes exactly that, under the title bar', r?.includes('did=size') && fr1[6] - fr1[4] === 620 && fr1[7] - fr1[5] === 560 + +cap, JSON.stringify([fr0, fr1]))
  r = await ask('does ' + JSON.stringify({ t: 'app.size', w: 20, h: 20 }), 'does'); check('but never a silly one', !r?.includes('did=size') || (await ask('frame', 'frame')) === 'frame ' + fr1.join(' '), r)
  await ask('size 1180 740', 'area')
  r = await ask('does ' + JSON.stringify({ t: 'shell.do', do: 'windows' }), 'does'); check('anything else is not the window\'s business (it goes on to Workstation.cs)', r?.startsWith('does False'), r)
  r = await ask('own me', 'own'); check('it is known as one of Workstation\'s app windows, with its name and icon', r === 'own Files True mine=True', r)
  r = await ask('own other', 'own'); check('another window of the program (the desktop) is not', r === 'own none mine=False', r)
  const wants = async l => (await ask('wants ' + l, 'wants')) === 'wants True'
  check('it hears the usual news: settings, the shell core\'s link and events, power', await wants('{"t":"engine","prefs":{}}') && await wants('{"t":"prefs.sync","prefs":{}}') && await wants('{"t":"shell","on":true}') && await wants('{"t":"shell.ev","ev":"files.job"}') && await wants('{"t":"power"}'))
  check('and what its page asked for when it was ready (apps)', await wants('{"t":"apps","apps":[]}'))
  check('never another page\'s answers, the desktop\'s toasts, or anything it did not ask for (chats)', !(await wants('{"t":"shell.re","id":3}')) && !(await wants('{"t":"toast","text":"x"}')) && !(await wants('{"t":"chat","id":"a"}')) && !(await wants('nonsense')))
  await ask('hear ["toast","shell.re","voices"]', 'ok'); check('a page cannot ask for those either', !(await wants('{"t":"toast","text":"x"}')) && !(await wants('{"t":"shell.re","id":3}')) && await wants('{"t":"voices","list":[]}'))

  // ---- where a new window opens
  const place = async q => (await ask('place ' + JSON.stringify({ min: [520, 360], step: 28, taken: [], ...q }), 'place'))?.split(' ').slice(1).map(Number)
  const MAIN = [0, 0, 1920, 1032], SIDE = [1920, 0, 2560, 1400]
  let pl = await place({ want: [1180, 740], works: [MAIN] }); check('the first one: the app\'s own size, in the middle of the main screen\'s work area', pl?.join(' ') === '370 146 1180 740', pl)
  pl = await place({ saved: [100, 80, 900, 600], want: [1180, 740], works: [MAIN] }); check('then where the last one of that app was, its size kept', pl?.join(' ') === '100 80 900 600', pl)
  pl = await place({ saved: [2500, 200, 900, 600], want: [1180, 740], works: [MAIN, SIDE] }); check('on the second screen if it was there', pl?.join(' ') === '2500 200 900 600', pl)
  pl = await place({ saved: [2500, 200, 900, 600], want: [1180, 740], works: [MAIN] }); check('back on the main screen if that screen has gone', pl?.join(' ') === '370 146 1180 740', pl)
  pl = await place({ saved: [1700, 900, 900, 600], want: [1180, 740], works: [MAIN] }); check('half off the screen: moved back fully onto it', pl?.join(' ') === '1020 432 900 600', pl)
  pl = await place({ want: [3000, 2000], works: [MAIN] }); check('never bigger than nine tenths of the screen', pl?.[2] === 1728 && pl[3] === 928, pl)
  pl = await place({ saved: [100, 80, 200, 100], want: [1180, 740], works: [MAIN] }); check('never smaller than the app\'s smallest size', pl?.[2] === 520 && pl[3] === 360, pl)
  pl = await place({ saved: [100, 80, 900, 600], want: [1180, 740], works: [MAIN], taken: [[100, 80, 900, 600]] }); check('a step down and right of a window of the app already there (as Explorer does)', pl?.join(' ') === '128 108 900 600', pl)
  pl = await place({ saved: [100, 80, 900, 600], want: [1180, 740], works: [MAIN], taken: [[100, 80, 900, 600], [128, 108, 900, 600], [156, 136, 900, 600]] }); check('and another step for each one there', pl?.join(' ') === '184 164 900 600', pl)
  pl = await place({ saved: [1010, 420, 900, 600], want: [1180, 740], works: [MAIN], taken: [[1010, 420, 900, 600]] }); check('stepping off the screen goes back to its top left', pl && pl[0] + pl[2] <= 1920 && pl[1] + pl[3] <= 1032 && pl[0] < 200, pl)

  // ---- the page under the title bar, and the screen
  r = (await ask('size 900 600', 'area'))?.split(' '); check('the page fills the window under its title bar, and follows a resize', +r?.[2] === +cap && +r[5] === +r[3] && +r[6] === +r[4], r?.join(' '))
  r = (await ask('size 1180 740', 'area'))?.split(' '); check('and back', +r?.[3] === +r?.[5])
  const sp = (await ask('screen 100 50', 'screen'))?.split(' ')
  check('page points become screen points under the title bar (a right-click menu\'s place, for the shell core)', +sp?.[1] === +sp[4] + 100 && +sp[2] === +sp[5] + +cap + 50, sp?.join(' '))
  r = (await ask('snap -6200 -6000 -5240 -4968', 'visible'))?.split(' ').slice(1).map(Number)
  check('snapped by its visible frame (as Win+arrows place windows, allowing for Windows 11\'s invisible borders): exactly the half asked for', r?.join(' ') === '-6200 -6000 -5240 -4968', r)
  await ask('snap -6000 -6000 -4820 -5260', 'visible')
  const pic = (await ask('pic ' + path.join(tmp, 'win.png'), 'pic'))?.split(' ')
  const gl = (await ask('glass', 'glass'))?.split(' ')
  check('Files is clear glass: no Acrylic or Mica behind it, what is behind shows through (the system backdrop, DWM\'s: no Explorer needed), in dark mode, and its page is see-through (the browser\'s background fully clear)', gl?.[1] === 'True' && gl[2] === 'backdrop=1' && gl[3] === 'dark=1' && gl[4]?.startsWith('pageback=0,'), gl?.join(' '))
  const darkish = c => (c ?? '').split(',').length === 3 && c.split(',').every(v => +v <= 90) /* Windows' own picture of it (PrintWindow) shows Acrylic as its plain dark colour, with the tint on it */
  check('its title bar is the glass\'s dark tint (one surface with the page\'s top), and the page shows under it', darkish(pic?.[1]) && pic[2] === '42,111,214', pic?.join(' '))
  r = await ask('post {"t":"app.args","args":{"x":1}}', 'posted'); r = await ask('page JSON.stringify(__got)', 'ran'); check('lines for the page reach it once it said it is ready', r?.includes('app.args'), r)

  // ---- links never open in it
  await ask(`page location.href = 'https://example.com/elsewhere'`, 'ran'); const lk = await next(l => l.startsWith('link '), 5000)
  check('a link on its page never opens in it: it goes out to where the desktop opens links', lk === 'link https://example.com/elsewhere', lk)
  await ask(`page window.open('https://example.com/new')`, 'ran'); check('nor does a new window', (await next(l => l.startsWith('link '), 5000)) === 'link https://example.com/new')

  // ---- on the bar, through the real shell link
  const linked = await next(l => l.startsWith('page ') && l.includes('"t":"shell","on":true'), 10000); check('the shell link connects (to the stand-in core)', !!linked, linked)
  const other = +(await ask('other', 'other'))?.split(' ')[1]
  coreSay({ ev: 'win.add', data: { hwnd: me, exe: 'C:\\Program Files\\Workstation\\app\\Workstation.exe', title: 'Downloads - Files', pid: 1 } })
  let ln = await next(l => l.startsWith('page ') && l.includes('"win.add"') && l.includes('"hwnd":' + me), 5000), d = ln && JSON.parse(ln.slice(5)).data
  check('the core\'s new window is Files on the bar: its app\'s name and its own icon, never Workstation.exe\'s', d?.app === 'Files' && d.exe === '' && d.icon === PNG, ln)
  coreSay({ ev: 'win.add', data: { hwnd: 4242, exe: 'C:\\Windows\\notepad.exe', title: 'notes - Notepad', pid: 2 } })
  ln = await next(l => l.startsWith('page ') && l.includes('notepad.exe') && (l.includes('"win.add"') || l.includes('"win.icon"')), 5000)
  check('another program\'s window is dressed as before (its program\'s icon)', !!ln && !ln.includes('"app":"Files"'), ln)
  coreSay({ ev: 'win.active', data: { hwnd: me } }); ln = await next(l => l.startsWith('page ') && l.includes('"win.active"'), 5000)
  check('Files in front is an app in front (its key lights), not "the desktop itself"', ln?.includes('"desk":false'), ln)
  coreSay({ ev: 'win.active', data: { hwnd: other } }); ln = await next(l => l.startsWith('page ') && l.includes('"win.active"'), 5000)
  check('the desktop\'s own window in front still is "the desktop itself"', ln?.includes('"desk":true'), ln)
  coreSay({ ev: 'win.change', data: { hwnd: me, title: 'Pictures - Files', exe: 'C:\\Program Files\\Workstation\\app\\Workstation.exe' } }); ln = await next(l => l.startsWith('page ') && l.includes('"win.change"'), 5000)
  check('its title changing keeps it Files with its icon', ln?.includes('"app":"Files"') && ln.includes(PNG), ln)
  ln = await ask('ask {"t":"shell.do","id":"w1","do":"windows"}', 'page {"t":"shell.re"'); const list = ln && JSON.parse(ln.slice(5)).data
  check('the list of open windows names it the same way', list?.find(x => x.hwnd === me)?.app === 'Files' && list.find(x => x.hwnd === me).icon === PNG && list.find(x => x.hwnd === 4242)?.app !== 'Files', ln)
  r = await ask('press 2', 'closed', 5000); check('its close button closes it', r === 'closed', r)
  core.close()
  P.p.stdin.end(); await nap(500)

  // ---- the real Files page in it, with a test copy of the shell core listing a temp folder
  const T = (...p) => path.join(tmp, 'files', ...p); fs.mkdirSync(T('Holiday', 'Day one'), { recursive: true }); fs.mkdirSync(T('Holiday', 'Day two'))
  for (const n of ['beach.txt', 'plan for the trip.md', 'budget.csv', 'tickets.txt', 'packing list.txt', 'hotel booking.txt']) fs.writeFileSync(T('Holiday', n), n.repeat(40))
  const exe = path.join(APP, 'WorkstationShell.exe'); check('the shell core is built', fs.existsSync(exe))
  const sc = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: TID } }); kids.push(sc)
  await new Promise(r => { const t = setTimeout(r, 8000); readline.createInterface({ input: sc.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); r() } }) })
  const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + TID); await new Promise((r, j) => { sock.once('connect', r); sock.once('error', j) })
  const Q = poke([path.join(tmp, 'page2'), path.join(APP, 'looks'), 'shared/app.html?app=files&look=jarvis&n=1'])
  const pend = new Map(); let seq = 0
  readline.createInterface({ input: sock }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } const to = CUR.P ?? Q; if (m.ev) { if (m.ev.startsWith('files.')) to.p.stdin.write('post ' + JSON.stringify({ t: 'shell.ev', ev: m.ev, data: m.data }) + '\n'); return } const id = pend.get(m.id); if (id !== undefined) { pend.delete(m.id); to.p.stdin.write('post ' + JSON.stringify({ t: 'shell.re', id, ok: m.ok, data: m.data, error: m.error }) + '\n') } })
  CUR.ask = q => { const n = ++seq; pend.set(n, q.id); const s = { ...q }; delete s.t; s.id = n; if (s.at) { s.x = s.at[0]; s.y = s.at[1]; delete s.at } sock.write(JSON.stringify(s) + '\n') } /* a page's request to the test copy of the shell core (the --glass window's too) */
  const titles = []
  readline.createInterface({ input: Q.p.stdout }).on('line', l => {
    if (!l.startsWith('heard H')) return; const q = JSON.parse(l.slice(7))
    if (q.t === 'ready') { Q.p.stdin.write('post ' + JSON.stringify({ t: 'shell', on: true, apps: true, appwin: 'files' }) + '\n'); Q.p.stdin.write('post ' + JSON.stringify({ t: 'app.args', args: { target: { path: T('Holiday') }, select: null } }) + '\n') }
    else if (q.t === 'app.title') titles.push(q.text)
    else if (q.t === 'shell.do') { const n = ++seq; pend.set(n, q.id); const s = { ...q }; delete s.t; s.id = n; if (s.at) { s.x = s.at[0]; s.y = s.at[1]; delete s.at } sock.write(JSON.stringify(s) + '\n') }
  })
  check('the real page starts in it', (await Q.next(l => l.startsWith('hwnd') || l.startsWith('error'), 30000))?.startsWith('hwnd'))
  const until = async (js, ms = 15000) => { for (let i = 0; i < ms / 200; i++) { const v = await Q.ask('page ' + js, 'ran'); if (v === 'ran true') return true; await nap(200) } return false }
  check('Files opens the folder it was given, filling the window under the title bar', await until(`!!window.__files?.state?.open && window.__files.state.cur?.path === ${JSON.stringify(T('Holiday'))} && window.__files.state.shown === 8`), await Q.ask('page JSON.stringify(window.__files?.state ?? null)', 'ran'))
  await nap(600)
  check('and names it for the title bar: "Holiday - Files"', titles.includes('Holiday - Files'), titles.join(' | '))
  const pic2 = (await Q.ask('pic ' + path.join(tmp, 'files.png'), 'pic'))?.split(' ')
  check('the window draws its title bar and the page (a real picture of it, from Windows)', darkish(pic2?.[1]) && pic2[2], pic2?.join(' '))
  check('the real Files page is told it is glass, and its own back is clear (the Acrylic shows through; Files\' tint, marble and panels lie on it)', await until(`document.body.classList.contains('glass') && getComputedStyle(document.documentElement).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(document.body).backgroundColor === 'rgba(0, 0, 0, 0)' && !!document.querySelector('.fw-alone .fw-swirl')`, 5000), await Q.ask('page getComputedStyle(document.body).backgroundColor + " " + document.body.className', 'ran'))
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true })
    fs.copyFileSync(path.join(tmp, 'files.png'), path.join(SHOTS, 'appwin-host-files.png')); shots.push('appwin-host-files.png  the real window (Windows\' own picture of it): its title bar with Files\' icon, title and buttons, Files under it')
    await Q.ask('size 600 420', 'area'); await nap(700); await Q.ask('pic ' + path.join(SHOTS, 'appwin-host-files-small.png'), 'pic'); shots.push('appwin-host-files-small.png  the same window made small (600 by 420)')
  }
  Q.p.stdin.end()
  if (GLASS) await glassShots(T)
  sock.end()
} catch (e) { check('the checks ran without an error', false, e.stack) }
finally { for (const k of kids) try { k.stdin?.end(); k.kill() } catch {} await nap(600); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
if (shots.length) console.log('\nshots:\n  ' + shots.join('\n  '))
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
