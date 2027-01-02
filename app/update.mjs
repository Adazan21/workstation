// Updates: looks for a newer release on GitHub, and on your say-so puts the new program files in place (putInPlace).
// The desktop's live updating then reloads the screen and restarts the engine by itself, once nothing is busy.
// One update for both editions, one version (version.json): the release's workstation-app zip holds the whole app folder, the
// whole-desktop edition's shell core (WorkstationShell.exe) included.
import fs from 'node:fs'
import path from 'node:path'
import { execFile, spawnSync } from 'node:child_process'
export const REPO = process.env.WORKSTATION_REPO || 'Adazan21/win.lumen'
const newer = (a, b) => { const p = s => String(s).replace(/^v/, '').split('.').map(n => +n || 0); const x = p(a), y = p(b); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false }
export { newer }
const CORE = 'WorkstationShell.exe', STAGED = ['Workstation.exe', 'Hands.exe', 'Sensors.exe', 'Share.exe']
/// What goes where. Files that are the same are left alone (a running program's own files can't be written, even with the same bytes).
/// Workstation.exe and its helpers always wait beside the running ones as X.new.exe and go in at their next start (Workstation.cs Staged).
/// The whole desktop's shell core goes in directly when it isn't running (the Alongside edition); while it is (the whole-desktop edition)
/// it waits as WorkstationShell.new.exe and goes in at the next sign-in, where the old core still stands by in case the new one fails
/// (src/shell/Core.cs Updated). A new core must start (--status) before anything is touched, and if any other changed file is in use,
/// nothing is changed at all. src: the unpacked app folder; here: the installed one. Returns { restart: [...], signin, changed }.
export function putInPlace(src, here) {
  const list = [], walk = (d, rel = '') => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? path.join(rel, e.name) : e.name; if (e.isDirectory()) walk(path.join(d, e.name), r); else list.push(r) } }
  walk(src)
  if (fs.existsSync(path.join(here, CORE)) && !list.includes(CORE)) throw Error('that update is missing the desktop\'s shell (' + CORE + ')')
  const same = (a, b) => { try { return fs.statSync(a).size === fs.statSync(b).size && fs.readFileSync(a).equals(fs.readFileSync(b)) } catch { return false } }
  const inUse = f => { try { fs.closeSync(fs.openSync(f, 'r+')); return false } catch (e) { return e.code !== 'ENOENT' } }
  const changed = list.filter(r => !same(path.join(src, r), path.join(here, r)))
  const wait = changed.filter(r => STAGED.includes(r) && fs.existsSync(path.join(here, r))), core = changed.includes(CORE), coreBusy = core && inUse(path.join(here, CORE))
  const plain = changed.filter(r => !wait.includes(r) && r !== CORE), busy = plain.filter(r => inUse(path.join(here, r)))
  if (busy.length) throw Error(busy.slice(0, 3).join(', ') + (busy.length > 1 ? ' are' : ' is') + ' in use')
  if (core) {
    const next = path.join(here, 'WorkstationShell.new.exe'); fs.copyFileSync(path.join(src, CORE), next)
    const r = spawnSync(next, ['--status'], { encoding: 'utf8', timeout: 20000, windowsHide: true }); let ok = false; try { ok = r.status === 0 && 'shell' in JSON.parse(r.stdout) } catch { }
    if (!ok) { fs.rmSync(next, { force: true }); throw Error('the new desktop shell did not start') }
    if (!coreBusy) fs.renameSync(next, path.join(here, CORE))
  }
  for (const r of plain) { fs.mkdirSync(path.dirname(path.join(here, r)), { recursive: true }); fs.copyFileSync(path.join(src, r), path.join(here, r)) }
  for (const r of wait) fs.copyFileSync(path.join(src, r), path.join(here, r.replace(/\.exe$/, '.new.exe'))) /* running programs can't be replaced; the new ones wait beside them */
  return { restart: wait.filter(e => e !== 'Sensors.exe') /* a new Sensors.exe goes in by itself when the engine starts again (collector.mjs) */, signin: !!coreBusy, changed: changed.length }
}
/// o: here (the app folder), data, say(message), toast(text), auto() -> false when the person turned the automatic checks off
export function updater(o) {
  const mine = () => { try { return JSON.parse(fs.readFileSync(path.join(o.here, 'version.json'), 'utf8')).version } catch { return '0.0.0' } }
  const dev = fs.existsSync(path.join(o.here, '..', '.git')) /* a working copy is updated with git, never over the top */
  const auto = () => o.auto?.() !== false
  let state = { t: 'update', version: mine(), text: auto() ? 'Looking for updates…' : 'Automatic update checks are off.' }, busy = false
  const tell = s => { state = { t: 'update', version: mine(), ...s }; o.say(state) }
  async function check() {
    try { const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'Workstation-updater', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) })
      if (r.status === 404) return tell({ text: 'No releases published yet.' }); if (!r.ok) return tell({ text: 'Could not check for updates right now.' })
      const j = await r.json(), asset = j.assets?.find(a => /^workstation-app.*\.zip$/i.test(a.name))
      if (!newer(j.tag_name, mine()) || !asset) return tell({ text: 'You have the newest version.' })
      tell({ text: `Version ${String(j.tag_name).replace(/^v/, '')} is ready${j.name ? ': ' + j.name : ''}.` + (dev ? ' This is a working copy, so update it with git.' : ''), ready: !dev, url: asset.browser_download_url, tag: j.tag_name })
    } catch { tell({ text: 'Could not check for updates right now.' }) } }
  async function apply() {
    if (!state.ready || busy || dev) return; busy = true; const dir = path.join(o.data, 'update'), zip = path.join(dir, 'app.zip'), out = path.join(dir, 'x')
    try { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); tell({ ...state, text: 'Downloading the update…', ready: false })
      const r = await fetch(state.url, { headers: { 'User-Agent': 'Workstation-updater' }, signal: AbortSignal.timeout(300000) }); if (!r.ok) throw Error('download failed')
      fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()))
      await new Promise((ok, no) => execFile('powershell.exe', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${out}' -Force`], { windowsHide: true }, e => e ? no(e) : ok()))
      const src = fs.existsSync(path.join(out, 'app')) ? path.join(out, 'app') : out; if (!fs.existsSync(path.join(src, 'engine.mjs'))) throw Error('that update does not look right')
      const put = putInPlace(src, o.here)
      tell({ text: 'Updated to ' + mine() + '.' + (put.restart.length ? ' Restart Workstation to finish.' : ' The screen refreshes by itself.') + (put.signin ? ' The desktop\'s shell finishes updating when you next sign in.' : '') }); o.toast('Workstation updated')
    } catch (e) { tell({ ...state, text: 'The update did not work: ' + e.message + '. Nothing was changed.', ready: true }) } finally { busy = false } }
  const timers = [setTimeout(() => { if (auto()) check() }, 20e3), setInterval(() => { if (auto()) check() }, 6 * 3600e3)]; timers.forEach(t => t.unref?.()) /* by hand (update.check) it always looks */
  return { check, apply, view: () => state, close: () => timers.forEach(clearTimeout), act: { 'update.check': check, 'update.apply': apply } }
}
