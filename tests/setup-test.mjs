// The first-run setup: only a new person gets it by itself (prefs.setupDone), someone already using the desktop never does, and finishing it is kept.
// Also checks the setup's script (app/looks/setup/script.json): every line has its voice, every choice is a real setting with safe defaults, and nothing turns buying on.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '../app'), ENGINE = process.env.ENGINE || path.join(APP, 'engine.mjs'), SETUP = path.join(APP, 'looks/setup')
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 600))) }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'setup-')), nap = ms => new Promise(r => setTimeout(r, ms))
// starts the engine on its own data folder, says hello, and returns the prefs it announces (and a way to talk to it)
async function start(name, prefs) {
  const data = path.join(tmp, name); fs.mkdirSync(data, { recursive: true }); if (prefs) fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify(prefs))
  const env = { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude.mjs'), WORKSTATION_BRAIN: path.join(tmp, name + '-brain'), APPDATA: tmp }
  const E = spawn(process.execPath, [ENGINE], { env, stdio: ['pipe', 'pipe', 'pipe'] }); let errs = ''; E.stderr.on('data', d => { errs += d })
  const hello = new Promise((ok, no) => { const t = setTimeout(() => no(Error('no hello from the engine: ' + errs.slice(-400))), 20000); readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t === 'engine' && m.prefs) { clearTimeout(t); ok(m.prefs) } }) })
  await nap(800); E.stdin.write(JSON.stringify({ t: 'hello' }) + '\n')
  const p = await hello; return { p, data, tell: o => E.stdin.write(JSON.stringify(o) + '\n'), stop: async () => { E.kill(); await nap(400) }, saved: () => JSON.parse(fs.readFileSync(path.join(data, 'prefs.json'), 'utf8').replace(/^\uFEFF/, '')) }
}
try {
  // a new person: no prefs at all
  let e = await start('new'); check('a new person is not set up yet', e.p.setupDone !== true, JSON.stringify(e.p))
  check('a new person still starts with phone and buying off', e.p.phone !== true && e.p.buying !== true, JSON.stringify(e.p))
  check('their prefs are at version 3', e.p.v === 3 && e.saved().v === 3, JSON.stringify(e.saved()))
  e.tell({ t: 'prefs', prefs: { gfx: 'light' } }); await nap(300); await e.stop()
  e = await start('new'); check('a choice made half way through does not count as finishing', e.p.setupDone !== true && e.p.gfx === 'light', JSON.stringify(e.p))
  e.tell({ t: 'prefs', prefs: { setupDone: true } }); await nap(300); check('finishing (or skipping) is saved', e.saved().setupDone === true, JSON.stringify(e.saved())); await e.stop()
  e = await start('new'); check('and it stays finished after a restart', e.p.setupDone === true); await e.stop()
  // someone already using the desktop
  e = await start('old2', { v: 2, oled: false, mode: 'acceptEdits', phone: false }); check('an existing person (prefs v2) is never sent through it', e.p.setupDone === true, JSON.stringify(e.p))
  check('and keeps every setting they had', e.p.oled === false && e.p.mode === 'acceptEdits' && e.p.phone === false && e.p.v === 3, JSON.stringify(e.p)); await e.stop()
  e = await start('old1', { gfx: 'full' }); check('an existing person from before versions is set up too', e.p.setupDone === true && e.p.gfx === 'full', JSON.stringify(e.p))
  check('and keeps what they had before (phone and buying as they were)', e.p.phone === true && e.p.buying === true, JSON.stringify(e.p)); await e.stop()
  e = await start('v2empty', { v: 2 }); check('a person who only ever had the version mark is still new', e.p.setupDone !== true, JSON.stringify(e.p)); await e.stop()
} catch (x) { check('the engine part ran to the end', false, x.message) }

// ---- the script
const SHOW = new Set(['look', 'graphics', 'oled', 'bar3d', 'voice', 'chats', 'permissions', 'effort', 'home-tasks', 'conversations', 'brain', 'spare-time', 'studio', 'games', 'spotify', 'rgb', 'phone', 'browser', 'discord', 'notifications', 'privacy', 'finale', 'connect', 'pc'])
let J = null; try { J = JSON.parse(fs.readFileSync(path.join(SETUP, 'script.json'), 'utf8')) } catch (x) { check('script.json reads', false, x.message) }
if (J) {
  const steps = J.chapters.flatMap(c => c.steps), choices = steps.flatMap(s => (s.choices ?? []).map(c => [s, c])), src = ['settings.js', 'browser.js', 'app.js', 'chatctl.js'].map(f => fs.readFileSync(path.join(APP, 'looks/shared', f), 'utf8')).join('\n')
  check('Tiffany speaks with af_heart', J.voice === 'af_heart')
  check('it starts by asking about the mic', steps[0].mic === true && steps[0].pref === 'voice' && steps[0].choices.some(c => c.value === true) && steps[0].choices.some(c => c.value === false), JSON.stringify(steps[0]).slice(0, 300))
  check('step ids are unique', new Set(steps.map(s => s.id)).size === steps.length)
  check('every step shows something the scene knows', steps.every(s => SHOW.has(s.showcase)), steps.filter(s => !SHOW.has(s.showcase)).map(s => s.id + ':' + s.showcase))
  check('every showcase is used', [...SHOW].every(k => steps.some(s => s.showcase === k)), [...SHOW].filter(k => !steps.some(s => s.showcase === k)))
  const voiced = x => typeof x.audio === 'string' && x.secs > 0.3 && fs.existsSync(path.join(SETUP, x.audio))
  check('every line has its recording and its real length', steps.every(voiced), steps.filter(s => !voiced(s)).map(s => s.id))
  check('every spoken reply has its recording too', choices.every(([, c]) => !c.say || voiced(c)), choices.filter(([, c]) => c.say && !voiced(c)).map(([s, c]) => s.id + '/' + c.label))
  check('every line is short', steps.every(s => s.say.split(/\s+/).length <= 26), steps.filter(s => s.say.split(/\s+/).length > 26).map(s => s.id))
  check('every choice can be said out loud', choices.every(([, c]) => Array.isArray(c.hear) && c.hear.length && c.hear.every(h => h === h.toLowerCase())), choices.filter(([, c]) => !c.hear?.length).map(([s, c]) => s.id + '/' + c.label))
  const prefs = [...new Set(steps.filter(s => s.pref).map(s => s.pref))]
  check('every setting is a real pref the code uses', prefs.every(k => new RegExp('\\b(p|prefs|S\\.prefs\\??)\\.' + k + '\\b|\\{ ' + k + ':').test(src)), prefs.filter(k => !new RegExp('\\b(p|prefs|S\\.prefs\\??)\\.' + k + '\\b|\\{ ' + k + ':').test(src)))
  check('a step with a setting has its default among its choices', steps.filter(s => s.pref).every(s => 'default' in s && s.choices.some(c => c.value === s.default)), steps.filter(s => s.pref && !s.choices.some(c => c.value === s.default)).map(s => s.id))
  check('nothing here turns buying on', !steps.some(s => s.pref === 'buying') && !choices.some(([, c]) => JSON.stringify(c.action ?? {}).includes('buying')))
  const d = k => steps.find(s => s.pref === k)?.default
  check('safe defaults: phone off, asks before changes', d('phone') === false && d('mode') === 'default', JSON.stringify({ phone: d('phone'), mode: d('mode') }))
  const MSG = { engine: ['signin', 'spotify.login', 'voice.install', 'voice.use', 'local.scan', 'local.install'] /* voice.*: the local voice engine; local.*: set up a local model (local.mjs) */, host: ['discord', 'autostart'], look: ['games'], settings: ['Browser'], app: ['brain.folder'] }
  check('every connect button sends a message the desktop knows', choices.filter(([, c]) => c.action).every(([, c]) => MSG[c.action.to ?? 'engine']?.includes(c.action.t)), choices.filter(([, c]) => c.action && !MSG[c.action.to ?? 'engine']?.includes(c.action.t)).map(([s]) => s.id))
  check('a choice is either a setting or a button, never both', choices.every(([, c]) => !(c.action && 'value' in c)))
  check('the Connections tab is covered: Claude, Spotify, Steam, Discord, the phone and the brain folder', ['connect-claude', 'connect-spotify', 'connect-steam', 'connect-discord', 'connect-phone', 'connect-brain'].every(id => steps.some(s => s.id === id)))
  check('a "when" names a step shown earlier', steps.every((s, i) => !s.when || steps.slice(0, i).some(t => t.pref === s.when.pref)))
  console.log(`info  ${J.chapters.length} chapters, ${steps.length} steps, ${choices.length} choices, ${steps.reduce((a, s) => a + s.secs, 0).toFixed(1)} s of narration`)
}
console.log(`\n${good} passed, ${bad} failed`); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(bad ? 1 : 0)
