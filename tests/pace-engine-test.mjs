// The pace keeper inside the engine, with the stand-in Claude: switched off it does nothing; switched on it starts the spare-time task as a new chat,
// and the helper guidance reaches that chat's instructions. Nothing real is touched: its own home and data folders in a temporary folder.   node tests/pace-engine-test.mjs
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { RULE } from '../app/pace.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ENGINE = process.env.ENGINE || path.join(HERE, '../app/engine.mjs')
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pace-'))), at = (...p) => path.join(tmp, ...p), data = at('data'), work = at('home', 'work')
for (const d of [data, work, at('pf'), at('pd'), at('home', 'Desktop'), at('home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
const now = Date.now(), resets = now + 40 * 60e3
// the stand-in tells how it was started whenever that is asked, also inside a spare task's longer prompt
const fake = at('claude.mjs'), src = fs.readFileSync(path.join(HERE, 'stand-ins/claude.mjs'), 'utf8'), fakeSrc = src.replace("if (q === 'how were you started')", "if (String(q).includes('how were you started'))"); if (fakeSrc === src) throw Error('the stand-in changed'); fs.writeFileSync(fake, fakeSrc)
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, updateCheck: false, brain: false, paceKeeper: false, spare: [{ key: 'k1', text: 'how were you started', cwd: work }] }))
fs.writeFileSync(path.join(data, 'limits.json'), JSON.stringify({ at: now, plan: 'max', list: [{ key: 'five_hour', name: 'Five hours', pct: 20, resets, span: 5 * 36e5 }, { key: 'seven_day', name: 'This week', pct: 10, resets: now + 3 * 864e5, span: 7 * 864e5 }], hist: [[now - 12 * 60e3, 'five_hour', 19, resets], [now - 60e3, 'five_hour', 20, resets]] }))
const env = { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: fake, WORKSTATION_IDLE_MS: '1500', WORKSTATION_BRAIN: at('brain'), APPDATA: tmp, USERPROFILE: at('home'), ProgramFiles: at('pf'), ProgramW6432: at('pf'), 'ProgramFiles(x86)': at('pf'), ProgramData: at('pd') }
const E = spawn(process.execPath, [ENGINE], { env, stdio: ['pipe', 'pipe', 'pipe'] }), log = [], ears = new Set(); let errs = ''
E.stderr.on('data', d => { errs += d }); readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t !== 'tok') log.push(m); for (const f of ears) f(m) }); const tell = o => E.stdin.write(JSON.stringify(o) + '\n')
const wait = (f, what, ms = 15000) => new Promise((ok, no) => { const hit = log.find(f); if (hit) return ok(hit); const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
const nap = ms => new Promise(r => setTimeout(r, ms))
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 400))) }
const argsOf = id => { const t = log.filter(m => m.t === 'chat.item' && m.id === id && m.item.k === 'text').map(m => m.item.text).find(t => t.startsWith('[')); return t ? JSON.parse(t) : null }
const prompt = a => a?.[a.indexOf('--append-system-prompt') + 1] ?? ''
try {
  tell({ t: 'hello' }); await wait(m => m.t === 'engine', 'hello')
  const off = await wait(m => m.t === 'pace', 'the pace'); check('switched off, the screen still hears the pace', off.on === false && off.mode === 'spare' && off.line === 'Pace keeper off', JSON.stringify(off))
  await wait(m => m.t === 'snap', 'the first reading', 20000)
  tell({ t: 'chat.send', id: 'n1', text: 'how were you started', cwd: work, mode: 'default' }); await wait(m => m.t === 'chat.meta' && m.chat.id === 'n1' && !m.chat.busy && log.some(x => x.t === 'chat.item' && x.id === 'n1' && x.item.k === 'text'), 'the first chat', 20000)
  check('switched off: a chat gets no pace guidance', argsOf('n1') && !prompt(argsOf('n1')).includes('pace keeper'), prompt(argsOf('n1')).slice(-300))
  tell({ t: 'prefs', prefs: { paceKeeper: false } }); await nap(1500)
  check('switched off: no spare-time chat was started', !log.some(m => m.t === 'chat.meta' && m.chat.spare))
  tell({ t: 'prefs', prefs: { paceKeeper: true } })
  const on = await wait(m => m.t === 'pace' && m.on, 'the pace switched on'); check('switched on: spare, plainly said', on.mode === 'spare' && on.level === 3 && on.line === 'Spare usage: Extra high, parallel helpers encouraged' && typeof on.why === 'string', JSON.stringify(on))
  const audit = await wait(m => m.t === 'spare.state' && m.auditing === true, 'the audit of the list'); check('switched on: the list is checked first, and it says so', !!audit)
  await wait(m => m.t === 'spare.state' && m.auditing === false && log.indexOf(m) > log.indexOf(audit), 'the audit done')
  const meta = await wait(m => m.t === 'chat.meta' && m.chat.spare === 'k1', 'the spare-time chat', 10000); check('the spare-time task starts as a new chat of its own, in a staging copy of its folder', meta.chat.id !== 'n1' && meta.chat.cwd.startsWith(path.join(data, 'spare')) && fs.existsSync(path.join(meta.chat.cwd)), meta.chat.cwd)
  const gone = await wait(m => m.t === 'pace.spare' && !m.list.some(x => x.key === 'k1'), 'the list without it'); check('and leaves the list', Array.isArray(gone.list) && !gone.list.length)
  await wait(m => m.t === 'chat.item' && m.id === meta.chat.id && m.item.k === 'text', 'its answer', 20000); const p = prompt(argsOf(meta.chat.id))
  check('the helper guidance reaches that chat\'s instructions, with your-words-win rule', p.includes('pace keeper') && p.includes('in parallel') && p.includes(RULE), p.slice(-400))
  check('the first chat was not written into', log.filter(m => m.t === 'chat.item' && m.id === 'n1' && m.item.k === 'user').length === 1)
  // ---- the spare-time list in the engine: ready to push, removed, and filled by a chat's own report
  const ready = await wait(m => m.t === 'spare.state' && m.ready.some(r => r.key === 'k1'), 'the task ready to push', 20000); const stg = meta.chat.cwd
  check('a finished spare task waits, ready to push; the folder itself is untouched', ready.ready[0].project === 'work' && fs.readdirSync(work).length === 0, ready.ready)
  tell({ t: 'spare.discard', key: 'k1' }); const out = await wait(m => m.t === 'spare.state' && !m.ready.length && m.gone.some(g => g.key === 'k1' && g.how === 'discarded'), 'it removed')
  for (let i = 0; i < 40 && fs.existsSync(stg); i++) await nap(250); check('Remove throws its staging copy away', !!out && !fs.existsSync(stg))
  tell({ t: 'chat.send', id: 'n2', text: "please\n## What's left\n- Write tests for the dock badge\n- Buy a new domain for the site", cwd: work, mode: 'default' })
  const added = await wait(m => m.t === 'pace.spare' && m.list.some(x => x.text === 'Write tests for the dock badge'), 'the leftover on the list', 20000)
  check('a chat\'s own report fills the list by itself, the purchase kept off', added.list.some(x => x.by === 'tiffany' && x.cwd === work && x.from?.title) && !added.list.some(x => /domain/.test(x.text)), added.list)
  tell({ t: 'prefs', prefs: { spareAuto: false } }); const before = log.filter(m => m.t === 'pace.spare').length
  tell({ t: 'chat.send', id: 'n3', text: "and\n## Not done\n- Make the badge pulse less", cwd: work, mode: 'default' }); await wait(m => m.t === 'chat.meta' && m.chat.id === 'n3' && !m.chat.busy && log.some(x => x.t === 'chat.item' && x.id === 'n3' && x.item.k === 'text'), 'the third chat', 20000); await nap(500)
  check('with "Let chats add to this list" off, nothing is added', log.filter(m => m.t === 'pace.spare').length === before)
  tell({ t: 'prefs', prefs: { paceKeeper: true } }); await nap(800); check('on to on: no second audit', log.filter(m => m.t === 'spare.state' && m.auditing === true).length === 1)
  check('the engine said nothing went wrong', !/pace|spare|TypeError|ReferenceError/.test(errs), errs.slice(-400))
} catch (e) { check(e.message, false, errs.slice(-400)) }
finally { E.stdin.end(); await nap(1200); try { E.kill() } catch {} }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
