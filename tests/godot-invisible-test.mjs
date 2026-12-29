// Invisible mode, on the real engine (tools\\engine\\WorkstationEngine.exe; skipped if it is not built). Tiffany opens a project with
// invisible:true and works in it: every window of the editor and of the game it runs is cloaked (rendered, never on screen), out of
// the taskbar and Alt-Tab, and never takes focus from the person; snapshots, godot_look and godot_game_state still work; nothing asks
// to be docked. godot_show then puts the editor and the playing game on screen and docks it; show:false hides it again.
// Window facts come from Windows itself (EnumWindows, DWMWA_CLOAKED, the extended style, the foreground window).
//   node tests/godot-invisible-test.mjs        (temp folders only)
import { godot } from '../app/studio/godot.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url))
if (!fs.existsSync(path.join(HERE, '..', 'tools', 'engine', 'WorkstationEngine.exe'))) { console.log('skipped: Workstation Engine is not built (engine\\build-engine.cmd)'); process.exit(0) }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'godot-invisible-')), helper = path.join(tmp, 'wincheck.ps1')
fs.writeFileSync(helper, String.raw`param([string]$Pids = "", [switch]$Foreground)
# Lists the visible top-level windows of the given processes: cloaked or not, taskbar style, and whether one has focus.
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices; using System.Text; using System.Collections.Generic;
public static class WinCheck {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int s);
  public static List<string> List(uint[] pids) {
    var o = new List<string>(); var fg = GetForegroundWindow();
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (Array.IndexOf(pids, p) < 0 || !IsWindowVisible(h)) return true;
      var sb = new StringBuilder(200); GetWindowText(h, sb, 200); int c; DwmGetWindowAttribute(h, 14, out c, 4); long ex = (long)GetWindowLongPtr(h, -20);
      o.Add(String.Format("{{\"pid\":{0},\"title\":\"{1}\",\"cloaked\":{2},\"tool\":{3},\"app\":{4},\"focus\":{5}}}", p, sb.ToString().Replace("\"", "'"), c != 0 ? "true" : "false", (ex & 0x80) != 0 ? "true" : "false", (ex & 0x40000) != 0 ? "true" : "false", h == fg ? "true" : "false"));
      return true; }, IntPtr.Zero);
    return o;
  }
  public static string Fg() { var h = GetForegroundWindow(); uint p; GetWindowThreadProcessId(h, out p); var sb = new StringBuilder(200); GetWindowText(h, sb, 200); return p + " " + sb.ToString(); }
}
"@
if ($Foreground) { [WinCheck]::Fg(); return }
$ids = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -like "WorkstationEngine*" -and ($Pids -eq "" -or ($Pids -split ",") -contains "$($_.ProcessId)" -or ($Pids -split ",") -contains "$($_.ParentProcessId)") } | ForEach-Object { [uint32]$_.ProcessId })
"[" + ([WinCheck]::List($ids) -join ",") + "]"
`)
const ps = args => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', helper, ...args], { encoding: 'utf8' }).trim()
const wins = pid => JSON.parse(ps(['-Pids', String(pid)]) || '[]')
const fg = () => ps(['-Foreground'])
const docks = []
const g = godot({ data: path.join(tmp, 'data'), say: m => m.t === 'dock.ask' && docks.push(m), toast: () => {}, hand: () => ({ on: true }) })
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
const step = async (n, q = {}) => { const r = await g.call(n, q); if (r.bad) console.log('  (' + n + ' said: ' + String(r.text).slice(0, 300) + ')'); return r }
const nap = ms => new Promise(r => setTimeout(r, ms))

const before = fg()
const made = await step('godot_new', { name: 'Ghost', invisible: true })
const pid = g.state()?.pid
check('it opens invisibly and says so', /invisibly/.test(made.text) && g.state()?.invisible === true, made.text)
check('no docking was asked for', docks.length === 0, JSON.stringify(docks))
await nap(1500)
let w = wins(pid)
check('the editor has windows, and every one is cloaked', w.length > 0 && w.every(x => x.cloaked), JSON.stringify(w))
check('none is in the taskbar or Alt-Tab', w.every(x => x.tool && !x.app), JSON.stringify(w))
check('none took focus (the person\'s window kept it)', w.every(x => !x.focus) && fg() === before, fg() + ' vs ' + before)

await step('godot_edit', { ops: [{ op: 'add', parent: '.', type: 'ColorRect', name: 'Box', props: { size: [200, 200], position: [400, 200], color: '#ff8800' } }] })
const shot = await step('godot_snapshot', { what: '2d' })
check('it still renders while invisible (a 2D snapshot comes back)', !shot.bad && shot.image?.length > 5000, shot.text)
const look = await step('godot_look')
check('godot_look works while invisible', /Box/.test(look.text) && /ff8800/.test(look.text), look.text)

await step('godot_save')
const ran = await step('godot_run')
check('the game runs', !ran.bad, ran.text)
await nap(2500)
w = wins(pid)
const game = w.filter(x => x.pid !== pid)
check('the game opened a window of its own, cloaked, out of the taskbar, without focus', game.length > 0 && game.every(x => x.cloaked && x.tool && !x.focus), JSON.stringify(w))
check('focus still where the person left it', fg() === before, fg())
const st = await step('godot_game_state', { get: ['Box:color'] })
check('the invisible game answers godot_game_state', /ff8800/.test(st.text), st.text)
const gs = await step('godot_snapshot', { what: 'game' })
check('a picture of the invisible game comes back', !gs.bad && gs.image?.length > 3000, gs.text)

const shown = await step('godot_show')
await nap(1200)
w = wins(pid)
check('godot_show puts the editor on screen (uncloaked, back in the taskbar) and docks it', w.filter(x => x.pid === pid).some(x => !x.cloaked && x.app) && docks.length === 1 && g.state()?.invisible === false, JSON.stringify(w) + ' ' + JSON.stringify(docks) + ' ' + shown.text)
check('the playing game comes on screen with it', w.filter(x => x.pid !== pid).every(x => !x.cloaked), JSON.stringify(w))
await step('godot_stop')
const hid = await step('godot_show', { show: false })
await nap(800)
w = wins(pid)
check('godot_show show:false hides it again', w.length > 0 && w.every(x => x.cloaked && !x.app) && g.state()?.invisible === true, JSON.stringify(w) + ' ' + hid.text)
await g.quit(); await nap(1500)
check('it closes cleanly', wins(pid).length === 0)
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
