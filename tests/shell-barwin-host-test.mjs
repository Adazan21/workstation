// The bar's own window (src/BarWindow.cs), the host's side of the whole-desktop edition's split, checked without Workstation.exe (its running
// copy is never touched): a stand-in (tests/shell/BarPoke.cs) compiles the very same class, places it far off every screen and never lets it
// take the keyboard. Checks: an always-on-top tool window with no picture of its own (see-through, out of Alt+Tab and the bar's list), a
// see-through page, shaped exactly to the zone the page sends (so clicks elsewhere reach the apps), no shape at all for nothing to show or
// game mode, page points to screen points, and the keyboard taken for a panel and given back when the last panel closes.
//   node tests/shell-barwin-host-test.mjs
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app')
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 600))) }
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-barwin-host-'))), kids = []
const CSC = ['C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\Roslyn\\csc.exe', 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'].find(f => fs.existsSync(f))
try {
  execFileSync(CSC, ['-nologo', '-target:winexe', '-platform:x86', '-out:' + path.join(tmp, 'BarPoke.exe'), '-r:' + path.join(APP, 'Microsoft.Web.WebView2.Core.dll'), '-r:System.Web.Extensions.dll', '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', path.join(HERE, 'shell', 'BarPoke.cs'), path.join(ROOT, 'src', 'BarWindow.cs')])
  for (const f of ['Microsoft.Web.WebView2.Core.dll', 'WebView2Loader.dll']) fs.copyFileSync(path.join(APP, f), path.join(tmp, f))
  check('BarWindow.cs compiles on its own (as build.cmd builds it into Workstation.exe)', fs.existsSync(path.join(tmp, 'BarPoke.exe')))
  const p = spawn(path.join(tmp, 'BarPoke.exe'), [path.join(tmp, 'page')], { windowsHide: true }); kids.push(p)
  const seen = [], waiters = []; readline.createInterface({ input: p.stdout }).on('line', l => { seen.push(l); for (const w of [...waiters]) if (w.f(l)) { waiters.splice(waiters.indexOf(w), 1); w.r(l) } })
  const next = (f, ms = 15000) => new Promise(r => { const i = seen.findIndex(f); if (i >= 0) return r(seen.splice(i, 1)[0]); const w = { f, r: l => { seen.splice(seen.indexOf(l), 1); r(l) } }; waiters.push(w); setTimeout(() => { const j = waiters.indexOf(w); if (j >= 0) { waiters.splice(j, 1); r(null) } }, ms) })
  const ask = (cmd, start) => { p.stdin.write(cmd + '\n'); return next(l => l.startsWith(start)) }
  const hw = await next(l => l.startsWith('hwnd') || l.startsWith('error'), 30000)
  check('the window and its page start', hw?.startsWith('hwnd'), hw)
  check('the page talks to the host as the desktop\'s does', !!(await next(l => l.startsWith('heard H') && l.includes('"ready"'), 15000)))
  const st = (await ask('style', 'style'))?.split(' ')
  check('always on top, a tool window (out of Alt+Tab and the bar\'s list), with no picture of its own (see-through)', st?.[2] === 'True' && st[3] === 'True' && st[4] === 'True', st?.join(' '))
  check('shown, without taking the keyboard', st?.[5] === 'True')
  let s = await ask('zone [] 0', 'shape'); check('before the page says what it draws, it has no shape: nothing to see, nothing to click', s?.includes('empty=True') && s.includes('keys=False'), s)
  const pic = (await ask('pic ' + path.join(tmp, 'page.png'), 'pic'))?.split(' ')
  check('its page is see-through where it draws nothing, and solid where it draws', pic?.[1] === '0' && pic[2] === '255', pic?.join(' '))
  const sc = +(await ask('screen 0 0', 'screen'))?.split('scale=')[1] || 1, px = v => Math.round(v * sc)
  s = await ask('zone [[80,580,520,680],[300,300,500,400]] 0', 'shape')
  const rects = s?.split(' ').slice(2).filter(x => /^-?\d+,/.test(x)).map(x => x.split(',').map(Number)) ?? []
  const has = r => rects.some(q => q[0] <= r[0] && q[1] <= r[1] && q[2] >= r[2] && q[3] >= r[3])
  check('shaped to the zone the page sends (two rectangles), in window pixels', has([px(80), px(580), px(520), px(680)]) && has([px(300), px(300), px(500), px(400)]) && !has([0, 0, 50, 50]), s)
  check('and nothing more: the rest of the screen is the apps\'', rects.reduce((t, r) => t + (r[2] - r[0]) * (r[3] - r[1]), 0) === px(440) * px(100) + px(200) * px(100), s)
  s = await ask('zone [[-50,-50,10000,10000]] 0', 'shape'); check('a zone past the edges is kept inside the window', /shape \d 0,0,\d+,\d+/.test(s) && !s.includes('-'), s)
  s = await ask('away 1', 'shape'); check('game mode: no shape at all', s?.includes('empty=True'), s)
  s = await ask('away 0', 'shape'); check('and back after', s?.includes('empty=False'), s)
  s = await ask('zone [] 0', 'shape'); check('nothing to show (a full-screen game): no shape, and the window stays shown so its page can answer the Win key at once', s?.includes('empty=True') && (await ask('style', 'style'))?.endsWith('True'), s)
  const sp = (await ask('screen 100 50', 'screen'))?.split(' ')
  check('page points become screen points (bar.set, tray.rects, a tray app\'s menu)', +sp?.[1] === -6000 + px(100) && +sp[2] === -6000 + px(50), sp?.join(' '))
  await ask('fg 4242', 'ok')
  s = await ask('zone [[80,580,520,680]] 1', 'shape'); check('a panel that takes the keyboard opens (the Win key): the window comes forward with it', s?.includes('keys=True') && s.includes('raised=1'), s)
  s = await ask('zone [[80,580,520,680],[100,100,600,500]] 1', 'shape'); check('a second panel while one is open does not raise it again', s?.includes('raised=1'), s)
  s = await ask('zone [[80,580,520,680]] 0', 'shape'); check('the last panel closes: the keyboard would go back where it was (only if this window still has it, which it never does here)', s?.includes('keys=False') && s.includes('gaveback=0'), s)
  await ask(`page location.href = 'https://example.com/elsewhere'`, 'ran'); const lk = await next(l => l.startsWith('link '), 5000)
  check('a link clicked on the bar\'s page never opens in it: it goes out to where the desktop opens links', lk === 'link https://example.com/elsewhere' && (await ask('page location.host', 'ran')) === 'ran "barpoke.local"', lk)
  await ask(`page window.open('https://example.com/new')`, 'ran'); check('nor does a new window', (await next(l => l.startsWith('link '), 5000)) === 'link https://example.com/new')
} catch (e) { check('the checks ran without an error', false, e.stack) }
finally { for (const k of kids) try { k.stdin.end(); k.kill() } catch {} await new Promise(r => setTimeout(r, 600)); try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
