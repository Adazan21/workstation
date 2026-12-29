// Updates: looks for a newer release on GitHub, and on your say-so puts the new program files in place.
// The desktop's live updating then reloads the screen and restarts the engine by itself, once nothing is busy.
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
export const REPO = process.env.WORKSTATION_REPO || 'Adazan21/workstation'
const newer = (a, b) => { const p = s => String(s).replace(/^v/, '').split('.').map(n => +n || 0); const x = p(a), y = p(b); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false }
export { newer }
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
      const exe = ['Workstation.exe', 'Hands.exe', 'Sensors.exe', 'Share.exe'].filter(f => fs.existsSync(path.join(src, f)) && fs.existsSync(path.join(o.here, f)) && !fs.readFileSync(path.join(src, f)).equals(fs.readFileSync(path.join(o.here, f))))
      fs.cpSync(src, o.here, { recursive: true, force: true, filter: f => !exe.some(e => f.endsWith(path.sep + e)) }) /* running programs can't be replaced; the new ones wait beside them */
      for (const e of exe) fs.copyFileSync(path.join(src, e), path.join(o.here, e.replace(/\.exe$/, '.new.exe')))
      tell({ text: 'Updated to ' + mine() + '.' + (exe.some(e => e !== 'Sensors.exe') ? ' Restart Workstation to finish.' : ' The screen refreshes by itself.') /* a new Sensors.exe goes in by itself when the engine starts again (collector.mjs) */ }); o.toast('Workstation updated')
    } catch (e) { tell({ ...state, text: 'The update did not work: ' + e.message + '. Nothing was changed.', ready: true }) } finally { busy = false } }
  const timers = [setTimeout(() => { if (auto()) check() }, 20e3), setInterval(() => { if (auto()) check() }, 6 * 3600e3)]; timers.forEach(t => t.unref?.()) /* by hand (update.check) it always looks */
  return { check, apply, view: () => state, close: () => timers.forEach(clearTimeout), act: { 'update.check': check, 'update.apply': apply } }
}
