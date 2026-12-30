// One Steam, many accounts. Steam remembers the login of every account you ticked "Remember me" for, but plays as one at a time.
// This picks who plays: it closes Steam politely, tells it whose turn it is, and opens it again straight into the game.
// It only changes which remembered account is next. It never reads, copies or types a password or a saved login.
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { vdf, ID64 } from './games.mjs'
const nap = ms => new Promise(r => setTimeout(r, ms)), read = f => { try { return fs.readFileSync(f, 'utf8') } catch { return '' } }, q = s => "'" + String(s).replace(/'/g, "''") + "'"
const ps = s => new Promise(ok => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$ErrorActionPreference="SilentlyContinue";' + s], { windowsHide: true, timeout: 20000 }, (e, o) => ok(String(o ?? '').trim())))

/// loginusers.vdf with another account next in line. Everything else in it stays letter for letter.
export function nextUp(text, sid) {
  let found = false; const out = text.replace(/"(\d{17})"(\s*)\{([^{}]*)\}/g, (_, id, gap, body) => { const on = id === sid ? '1' : '0'; if (id === sid) found = true; return `"${id}"${gap}{${body.replace(/("(?:AutoLogin|MostRecent)"\s+)"[01]"/gi, `$1"${on}"`)}}` })
  if (!found) throw Error('Steam does not know that account.'); return out
}
// Steam opens its own window whenever it is asked something, even an update. This remembers how its windows and yours stood, says "ready", and for the next few seconds puts them back the moment Steam comes forward: minimised again, closed to its icon by the clock again, or behind what you were doing.
const CALM = `Add-Type @'
using System;using System.Text;using System.Collections.Generic;using System.Threading;using System.Diagnostics;using System.Runtime.InteropServices;
public static class Calm{delegate bool E(IntPtr h,IntPtr l);const string U="user32";
[DllImport(U)]static extern bool EnumWindows(E e,IntPtr l);[DllImport(U)]static extern bool IsWindowVisible(IntPtr h);[DllImport(U)]static extern bool IsIconic(IntPtr h);[DllImport(U)]static extern bool ShowWindow(IntPtr h,int c);[DllImport(U)]static extern IntPtr GetForegroundWindow();[DllImport(U)]static extern bool SetForegroundWindow(IntPtr h);[DllImport(U)]static extern bool PostMessage(IntPtr h,uint m,IntPtr a,IntPtr b);[DllImport(U)]static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);[DllImport(U)]static extern bool AttachThreadInput(uint a,uint b,bool on);[DllImport("kernel32")]static extern uint GetCurrentThreadId();[DllImport(U,CharSet=CharSet.Unicode)]static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
static Dictionary<IntPtr,bool> Look(){var ids=new HashSet<uint>();foreach(var p in Process.GetProcessesByName("steamwebhelper"))using(p)ids.Add((uint)p.Id);var r=new Dictionary<IntPtr,bool>();EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);if(ids.Contains(p)&&IsWindowVisible(h)){var s=new StringBuilder(64);GetWindowText(h,s,64);if(s.ToString()=="Steam")r[h]=IsIconic(h);}return true;},IntPtr.Zero);return r;}
public static void Run(){var was=Look();var mine=GetForegroundWindow();bool low;var here=was.TryGetValue(mine,out low);Console.WriteLine("ready");if(here&&!low)return;var w=Stopwatch.StartNew();long until=8000;var shut=new HashSet<IntPtr>();while(w.ElapsedMilliseconds<until){foreach(var k in Look()){bool min;if(k.Value)continue;if(!was.TryGetValue(k.Key,out min)){if(shut.Add(k.Key)){PostMessage(k.Key,0x10,IntPtr.Zero,IntPtr.Zero);until=Math.Min(until,w.ElapsedMilliseconds+2500);}}else if(min){ShowWindow(k.Key,6);until=Math.Min(until,w.ElapsedMilliseconds+2500);}else if(GetForegroundWindow()==k.Key)until=Math.Min(until,w.ElapsedMilliseconds+2500);
if(!here&&(GetForegroundWindow()==k.Key||GetForegroundWindow()==IntPtr.Zero)){uint x,me=GetCurrentThreadId(),o=GetWindowThreadProcessId(GetForegroundWindow(),out x);var tie=o!=0&&o!=me&&AttachThreadInput(me,o,true);SetForegroundWindow(mine);if(tie)AttachThreadInput(me,o,false);}}Thread.Sleep(15);}}}
'@
[Calm]::Run()`
const calm = () => new Promise(ok => { const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(CALM, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }), t = setTimeout(ok, 6000), go = () => { clearTimeout(t); ok() }; p.stdout.once('data', go); p.on('error', go); p.on('exit', go) })
const windows = steam => { const exe = path.join(steam, 'steam.exe'), K = "'HKCU:\\Software\\Valve\\Steam'"; return {
  pid: async () => +(await ps(`(gps steam|?{$_.Path -eq ${q(exe)}}|select -First 1).Id`)) || 0,
  app: async () => +(await ps(`(gp ${K}).RunningAppID`)) || 0,
  next: login => ps(`sp ${K} AutoLoginUser ${q(login)};sp ${K} RememberPassword 1 -Type DWord;(gp ${K}).AutoLoginUser`),
  calm,
} }
const UPDATE = /^steam:\/\/validate\//
export function oneSteam({ steam, env = () => process.env, spawnIt = spawn, sys = windows(steam), wait = 400, tries = 150 }) {
  const exe = path.join(steam, 'steam.exe'), users = path.join(steam, 'config/loginusers.vdf'), log = path.join(steam, 'logs/connection_log.txt'), login = path.join(steam, 'logs/steamui_login.txt'); let line = Promise.resolve()
  const go = args => { const p = spawnIt(exe, args, { cwd: steam, env: env(), detached: true, stdio: 'ignore' }); p.on('error', () => {}); p.unref() }, size = f => { try { return fs.statSync(f).size } catch { return 0 } }
  const now = () => { const u = vdf(read(users)).users ?? {}, e = Object.entries(u).find(([, a]) => a.autologin === '1' || a.mostrecent === '1'); return e ? Number(BigInt(e[0]) - 76561197960265728n) : null }
  const quiet = args => args[0] === '-applaunch' || UPDATE.test(args[0]) ? ['-silent', ...args] : args // a game starts, or updates, without Steam's own window coming up
  /// Follows one game from Steam's own notes: started(pid) when it opens, ended() when it has closed. Call it before starting the game.
  function follow(app, { started = () => {}, ended = () => {}, late = () => {} }) {
    const f = path.join(steam, 'logs/gameprocess_log.txt'); let from = size(f), rest = '', up = false; const t0 = Date.now(), stop = () => clearInterval(t), t = setInterval(() => {
      const n = size(f); if (n < from) from = 0; if (n > from) { const b = Buffer.alloc(n - from), h = fs.openSync(f, 'r'); try { fs.readSync(h, b, 0, b.length, from) } finally { fs.closeSync(h) } from = n; const l = (rest + b).split('\n'); rest = l.pop()
        for (const x of l) { const p = new RegExp(`AppID ${app} adding PID (\\d+)`).exec(x); if (p) { up = true; started(+p[1]) } else if (up && x.includes(`Remove ${app} from running list`)) { stop(); return ended() } } }
      if (!up && Date.now() - t0 > 180 * wait * 2.5) { stop(); late() } }, wait); return stop
  }
  /// Starts something as this account. step tells the screen what is going on. Resolves to 'on', or 'ask' when Steam wants the password.
  function as(a, args, { name = String, step = () => {} } = {}) {
    const job = line.then(async () => {
      if (a == null || a.id === now()) { if (UPDATE.test(args[0])) await sys.calm?.(); go(quiet(args)); return 'on' }
      const app = await sys.app(); if (app) throw Error(`${name(app)} is still open. Close it first, then ${a.name} can play.`)
      if (await sys.pid()) { step(`Handing Steam over to ${a.name}`); go(['-shutdown']); let left = 1; for (let i = 0; i < 75 && left; i++) { await nap(wait); left = await sys.pid() } if (left) throw Error('Steam did not close, so nothing was changed. It may be asking something.') }
      const old = read(users), text = nextUp(old, ID64(a.id)); if (!fs.existsSync(users + '.before-game-mode')) fs.writeFileSync(users + '.before-game-mode', old); fs.writeFileSync(users + '.ws', text); fs.renameSync(users + '.ws', users); if (await sys.next(a.login) !== a.login) { fs.writeFileSync(users, old); go(['-silent']); throw Error('Windows did not save the choice, so Steam stays as it was.') }
      const l1 = size(log), l2 = size(login), since = (f, n) => { const t = read(f); return t.length >= n ? t.slice(n) : t }; step(`Opening Steam as ${a.name}`); go(quiet(args))
      for (let i = 0; i < tries; i++) { await nap(wait); if (new RegExp(`\\[Logged On[^\\]]*\\] \\[U:1:${a.id}\\]`).test(since(log, l1))) return 'on'; if (/WaitingForCredentials/.test(since(login, l2).split('SetLoginState').at(-1))) return 'ask' } return 'ask'
    }); line = job.catch(() => {}); return job
  }
  return { as, now, follow, playing: () => sys.app() }
}
