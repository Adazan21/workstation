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
const windows = steam => { const exe = path.join(steam, 'steam.exe'), K = "'HKCU:\\Software\\Valve\\Steam'"; return {
  pid: async () => +(await ps(`(gps steam|?{$_.Path -eq ${q(exe)}}|select -First 1).Id`)) || 0,
  app: async () => +(await ps(`(gp ${K}).RunningAppID`)) || 0,
  next: login => ps(`sp ${K} AutoLoginUser ${q(login)};sp ${K} RememberPassword 1 -Type DWord;(gp ${K}).AutoLoginUser`),
} }
export function oneSteam({ steam, env = () => process.env, spawnIt = spawn, sys = windows(steam), wait = 400, tries = 150 }) {
  const exe = path.join(steam, 'steam.exe'), users = path.join(steam, 'config/loginusers.vdf'), log = path.join(steam, 'logs/connection_log.txt'), login = path.join(steam, 'logs/steamui_login.txt'); let line = Promise.resolve()
  const go = args => { const p = spawnIt(exe, args, { cwd: steam, env: env(), detached: true, stdio: 'ignore' }); p.on('error', () => {}); p.unref() }, size = f => { try { return fs.statSync(f).size } catch { return 0 } }
  const now = () => { const u = vdf(read(users)).users ?? {}, e = Object.entries(u).find(([, a]) => a.autologin === '1' || a.mostrecent === '1'); return e ? Number(BigInt(e[0]) - 76561197960265728n) : null }
  const quiet = args => args[0] === '-applaunch' ? ['-silent', ...args] : args // a game starts without Steam's own window coming up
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
      if (a == null || a.id === now()) { go(quiet(args)); return 'on' }
      const app = await sys.app(); if (app) throw Error(`${name(app)} is still open. Close it first, then ${a.name} can play.`)
      if (await sys.pid()) { step(`Handing Steam over to ${a.name}`); go(['-shutdown']); let left = 1; for (let i = 0; i < 75 && left; i++) { await nap(wait); left = await sys.pid() } if (left) throw Error('Steam did not close, so nothing was changed. It may be asking something.') }
      const old = read(users), text = nextUp(old, ID64(a.id)); if (!fs.existsSync(users + '.before-game-mode')) fs.writeFileSync(users + '.before-game-mode', old); fs.writeFileSync(users + '.ws', text); fs.renameSync(users + '.ws', users); if (await sys.next(a.login) !== a.login) { fs.writeFileSync(users, old); go(['-silent']); throw Error('Windows did not save the choice, so Steam stays as it was.') }
      const l1 = size(log), l2 = size(login), since = (f, n) => { const t = read(f); return t.length >= n ? t.slice(n) : t }; step(`Opening Steam as ${a.name}`); go(quiet(args))
      for (let i = 0; i < tries; i++) { await nap(wait); if (new RegExp(`\\[Logged On[^\\]]*\\] \\[U:1:${a.id}\\]`).test(since(log, l1))) return 'on'; if (/WaitingForCredentials/.test(since(login, l2).split('SetLoginState').at(-1))) return 'ask' } return 'ask'
    }); line = job.catch(() => {}); return job
  }
  return { as, now, follow }
}
