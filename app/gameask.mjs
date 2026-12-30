// GameAsk: the in-game question overlay (src/GameAsk.cs). It waits near the clock and opens on its hotkey.
// Its input is held open for as long as the engine runs; when that closes, however the engine ended, it quits by itself.
// Its settings are the desktop's own (Settings, GameAsk: looks/shared/gameask.js). They are written to data/gameask.ini, and "reload" makes it read them again.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'

const KEY = /^(?:(?:Ctrl|Alt|Shift)\+)*(?:F(?:[1-9]|1\d|2[0-4])|[A-Z]|D\d|NumPad\d|Space|Pause|Scroll|Insert|Delete|Home|End|PageUp|PageDown|Oemtilde|Oem[1567]|OemMinus|Oemplus|OemOpenBrackets|Oemcomma|OemPeriod|OemQuestion|Up|Down|Left|Right)$/
/* a key you type with would stop working everywhere, so it needs Ctrl or Alt beside it */
export const goodKey = k => typeof k === 'string' && KEY.test(k) && (/^(?:Shift\+)?(?:F\d+|Pause|Scroll|Insert)$/.test(k) || /(?:Ctrl|Alt)\+/.test(k))
const MODELS = ['sonnet', 'haiku', 'opus']

export function gameask({ here, data, env, say, prefs, off = false }) {
  const exe = path.join(here, 'GameAsk.exe'), ini = path.join(data, 'gameask.ini'), has = process.platform === 'win32' && fs.existsSync(exe)
  let was = {}; try { was = Object.fromEntries(fs.readFileSync(ini, 'utf8').split(/\r?\n/).map(l => /^(\w+)\s*=\s*(.*?)\s*$/.exec(l)).filter(Boolean).map(m => [m[1], m[2]])) } catch {} /* chosen in the file, before Settings had this */
  let proc = null, key = null, crashes = 0, again = null, closed = false, held = null
  const pick = () => { const p = prefs() ?? {}, k = p.gameaskKey ?? was.hotkey, m = p.gameaskModel ?? was.model, d = +(p.gameaskDim ?? was.dim ?? 60)
    return { on: p.gameask !== false, key: goodKey(k) ? k : 'F7', model: MODELS.includes(m) ? m : 'sonnet', search: p.gameaskSearch ?? was.search !== 'off', dim: d >= 0 && d <= 90 ? Math.round(d) : 60 } }
  const tell = () => say({ t: 'gameask.state', has, ...pick(), running: !!proc, state: proc ? key : null })
  const write = () => { const o = pick(); try { fs.writeFileSync(ini + '.tmp', `# Written by Workstation. Change these in Settings, GameAsk.\nhotkey=${o.key}\nmodel=${o.model}\nsearch=${o.search ? 'on' : 'off'}\ndim=${o.dim}\n`); fs.renameSync(ini + '.tmp', ini); return true } catch { return false } }
  /* the file can be busy for a moment (GameAsk reading the last change, a virus scanner), so it is tried again rather than lost */
  let late = null; const apply = (n = 0) => { clearTimeout(late); if (write()) proc?.stdin.write('reload\n'); else if (n < 20) { late = setTimeout(() => apply(n + 1), 100); late.unref?.() } else console.error('gameask', 'its settings could not be saved') }
  function start() {
    clearTimeout(again); if (off || !has || closed || proc || !pick().on) return tell()
    try { fs.rmSync(path.join(here, 'GameAsk.old.exe'), { force: true }) } catch {} /* left by an update while it was running */
    const saved = write(); key = null
    const p = proc = spawn(exe, ['--hosted', ini], { env: env(), stdio: ['pipe', 'pipe', 'ignore'] })
    p.stdin.on('error', () => {})
    readline.createInterface({ input: p.stdout }).on('line', l => { try { key = JSON.parse(l).key; tell() } catch {} })
    const gone = code => { if (proc !== p) return; proc = null; tell()
      if (code === 0 || closed) return /* Quit from its own menu: it stays closed until the next start, or Start in Settings */
      if (code === 3) again = setTimeout(start, 30e3) /* a copy opened by hand is running */
      else if (++crashes <= 3) again = setTimeout(start, 5e3)
      again?.unref?.() }
    p.on('error', e => { console.error('gameask', e.message); gone(1) }); p.on('exit', gone)
    if (!saved) apply()
    tell()
  }
  const stop = () => { clearTimeout(again); const p = proc; proc = null; p?.stdin.end(); tell() }
  /* Settings is waiting for a new key: GameAsk lets go of its own, and takes it back after, also if the page goes away without a word */
  const wait = on => { clearTimeout(held); proc?.stdin.write(on ? 'pause\n' : 'resume\n'); if (on) { held = setTimeout(() => wait(false), 25e3); held.unref?.() } }
  return { start, tell, wait, close: () => { closed = true; stop() },
    changed(p) { if (!Object.keys(p).some(k => k.startsWith('gameask'))) return
      if (!pick().on) return stop(); if (!proc) { crashes = 0; return start() } apply(); tell() } }
}