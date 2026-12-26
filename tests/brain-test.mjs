// The shared brain: its folders, the guard that keeps reading and writing inside it, and when the nightly tidy runs. No AI is started.   node tests/brain-test.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { brain, night, ruleOf, argsOf, tidyArgs, how } from '../app/brain.mjs'
let good = 0, bad = 0; const is = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 300))) }
const T = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'brain test ')), dir = path.join(T, 'brain'), data = path.join(T, 'data'); fs.mkdirSync(data); fs.writeFileSync(path.join(T, 'secret.md'), 'outside')
const said = [], state = { on: true, busy: false, runs: [], fail: false }
const run = async (args, cwd) => { state.runs.push({ args, cwd }); if (state.fail) throw Error('no connection'); if (state.idle) return JSON.stringify({ is_error: false, result: 'I could not open the notes.' }); fs.writeFileSync(path.join(cwd, 'wiki', 'games.md'), '# Games\n\nOne Steam for everyone. See [[index]]. ' + state.runs.length + '\n'); return JSON.stringify({ is_error: false, result: 'merged' }) }
const make = (o = {}) => brain({ dir, data, say: m => said.push(m), on: () => state.on, busy: () => state.busy, run, every: 1e9, ...o }), last = t => said.filter(m => m.t === t).at(-1), refused = f => { try { f(); return false } catch { return true } }
const B = make(), note = (n, text = 'a fact') => fs.writeFileSync(path.join(dir, 'raw', n), text), log = () => { try { return fs.readFileSync(path.join(data, 'brain.log'), 'utf8').trim().split('\n') } catch { return [] } }

// ---- the folder
is('the folders and the map are made', ['raw', 'raw/.kept', 'wiki', 'done'].every(d => fs.statSync(path.join(dir, d)).isDirectory()) && fs.existsSync(path.join(dir, 'wiki/index.md')))
fs.writeFileSync(path.join(dir, 'wiki/index.md'), '# My map\n\n- [[games]]: how games run\n'); B.make(); is('a map that is there is left alone', fs.readFileSync(path.join(dir, 'wiki/index.md'), 'utf8').startsWith('# My map'))
fs.mkdirSync(path.join(dir, '.obsidian')); fs.writeFileSync(path.join(dir, '.obsidian/app.json'), '{}'); fs.writeFileSync(path.join(dir, 'done/site.md'), '# The site\n\nShipped.'); fs.writeFileSync(path.join(dir, 'wiki/pic.png'), 'x')
B.tell(); let v = last('brain'); is('pages are listed with their title, size and links', v.pages.length === 2 && v.pages[0].path === 'wiki/index.md' && v.pages[0].title === 'My map' && v.pages[0].links.join() === 'games' && v.pages[0].words > 3 && v.pages[1].kind === 'done', JSON.stringify(v.pages))

// ---- the guard
const out = ['../secret.md', '..\\secret.md', 'wiki/../../secret.md', path.join(T, 'secret.md'), '/secret.md', 'C:\\Windows\\win.md', '\\\\server\\share\\a.md', 'wiki/a.md:stream', '', null, 'wiki', '.']
is('paths outside the folder are refused', out.every(p => refused(() => B.inside(p))), out.filter(p => !refused(() => B.inside(p))).join(' | '))
is('only notes open', refused(() => B.inside('.obsidian/app.json')) && refused(() => B.inside('wiki/pic.png')))
is('paths inside are fine', B.inside('wiki/index.md') === path.join(dir, 'wiki', 'index.md') && B.inside('wiki\\sub\\new.md') === path.join(dir, 'wiki', 'sub', 'new.md'))
let linked = false; try { fs.symlinkSync(T, path.join(dir, 'wiki', 'way-out'), 'junction'); linked = true } catch {}
is('a link that leads out of the folder is refused', !linked || refused(() => B.inside('wiki/way-out/secret.md'))); if (linked) fs.rmSync(path.join(dir, 'wiki', 'way-out'), { recursive: false, force: true })
is('reading outside throws, nothing is sent', refused(() => B.act['brain.read']({ path: '../secret.md' })) && !JSON.stringify(said).includes('outside'))
is('writing outside throws, nothing is written', refused(() => B.act['brain.write']({ path: '../secret.md', text: 'changed' })) && fs.readFileSync(path.join(T, 'secret.md'), 'utf8') === 'outside')
B.act['brain.read']({ path: 'wiki/index.md' }); const pg = last('brain.page'); is('a page is read', pg.path === 'wiki/index.md' && pg.text.startsWith('# My map'))
B.act['brain.write']({ path: 'wiki/index.md', text: pg.text + '\nmore\n', at: pg.at }); is('and saved', last('brain.saved').ok && fs.readFileSync(path.join(dir, 'wiki/index.md'), 'utf8').endsWith('more\n'))
B.act['brain.write']({ path: 'wiki/index.md', text: 'old copy', at: pg.at - 5000 }); is('a page changed meanwhile is not overwritten', last('brain.saved').ok === false && !fs.readFileSync(path.join(dir, 'wiki/index.md'), 'utf8').includes('old copy'))
B.act['brain.write']({ path: 'wiki/index.md', text: 'no stamp' }); is('nor without knowing which version was opened', last('brain.saved').ok === false)

// ---- what a chat is started with
const a = argsOf(dir), rules = JSON.parse(a[3]).permissions.allow
is('a chat gets the folder and leave to write in it', a[0] === '--add-dir' && a[1] === dir && a[2] === '--settings' && rules.some(r => r.startsWith('Edit(//')) && rules.every(r => r.endsWith('/brain/**)') && !r.includes('\\')), a.join(' '))
is('the rule names the drive the way Claude Code does', process.platform !== 'win32' || ruleOf('D:\\Workstation\\brain') === '//d/Workstation/brain')
is('chats are told how to use it, and never to store secrets', B.how === how(dir) && /wiki\/index\.md/.test(B.how) && /raw\//.test(B.how) && /passwords, keys, card numbers/.test(B.how) && B.how.includes(dir))
is('the tidy has file tools only and stays in the folder', (() => { const t = tidyArgs(['a.md']); return t.includes('--restricted') && t[t.indexOf('--tools') + 1] === 'Read,Write,Edit,Glob,Grep' && t[t.indexOf('--model') + 1] === 'sonnet' && t[1].includes('- raw/a.md') && !/Bash|PowerShell/.test(t.join(' ')) })())

// ---- the nightly tidy
const at = (d, h, m = 0) => +new Date(2026, 11, d, h, m) // December 2026
is('the night is the last 3 o\'clock', night(at(26, 2, 59)) === at(25, 3) && night(at(26, 3)) === at(26, 3) && night(at(26, 23)) === at(26, 3))
is('no new notes: nothing runs', B.tick(at(20, 9)).due === 'none' && state.runs.length === 0)
note('2026-12-20-steam.md'); is('a note written during the day waits for the night', B.tick(at(20, 15)).due === 'done' && B.tick(at(21, 2, 50)).due === 'done' && state.runs.length === 0)
state.busy = true; is('not while a chat is working', B.tick(at(21, 3, 5)).due === 'wait' && state.runs.length === 0); state.busy = false
let r = B.tick(at(21, 3, 10)); is('after 3 at night it runs', r.due === 'go' && B.tick(at(21, 3, 10)).due === 'wait'); await r.run
is('once, in the folder, on the cheap model', state.runs.length === 1 && state.runs[0].cwd === dir && state.runs[0].args.includes('sonnet') && state.runs[0].args[1].includes('raw/2026-12-20-steam.md'))
is('the notes it read are put away', B.notes().length === 0 && fs.existsSync(path.join(dir, 'raw/.kept/2026-12-20-steam.md')))
is('the result is one line in the log', log().length === 1 && /tidied 1 note into 1 page in \d+s$/.test(log()[0]), log().join(' / '))
v = last('brain'); is('the screen hears of the new page', v.pages.some(p => p.path === 'wiki/games.md') && v.raw === 0 && v.tidied > 0 && /tidied 1 note/.test(v.last))
note('2026-12-21-later.md'); is('not twice in one night', B.tick(at(21, 4)).due === 'done' && B.tick(at(22, 2)).due === 'done' && state.runs.length === 1)
const B2 = make(); is('a night the desktop missed is made up for when it next runs', B2.tick(at(24, 11)).due === 'go'); await new Promise(ok => setTimeout(ok, 50)); is('and that is remembered across restarts', make().tick(at(24, 12)).due === 'done' && state.runs.length === 2 && log().length === 2)
note('2026-12-25-a.md'); note('2026-12-25-b.md'); state.fail = true; r = B.tick(at(26, 3, 30)); await r.run
is('a tidy that fails keeps the notes and says so in one line', r.due === 'go' && B.notes().length === 2 && log().length === 3 && /tidy failed.*no connection/.test(log()[2]), log().join(' / '))
is('it waits an hour before trying again', B.tick(at(26, 3, 40)).due === 'wait' && B.tick(at(26, 4, 31)).due === 'go'); state.fail = false; await new Promise(ok => setTimeout(ok, 50))
state.idle = true; r = B.tick(at(26, 6)); await r.run; state.idle = false; is('a tidy that merged nothing keeps the notes too', r.due === 'go' && B.notes().length === 2 && /tidy failed.*nothing was merged. I could not open/.test(log().at(-1)), log().at(-1))
note('2026-12-27-c.md'); state.on = false; is('switched off: it never runs', B.tick(at(28, 4)).due === 'off' && B.view().on === false); state.on = true
is('without a Claude to run, it never runs', make({ run: null }).tick(at(28, 4)).due === 'off')

// ---- tidy now: the same tidy at once, from the Brain screen
const why = f => { try { f(); return '' } catch (e) { return e.message } }; let n0 = state.runs.length
state.busy = true; is('tidy now is refused while a chat works, and says so', /chat is working/.test(why(() => B.tidyNow(at(28, 10)))) && state.runs.length === n0 && B.notes().length === 3); state.busy = false
state.on = false; is('and while the brain is switched off', /off in Settings/.test(why(() => B.tidyNow(at(28, 10)))) && state.runs.length === n0); state.on = true
is('and without a Claude to run', /not available/.test(why(() => make({ run: null }).tidyNow())))
const going = B.tidyNow(at(28, 10)); is('it starts at once, in the middle of the day, and the screen hears it is going', state.runs.length === n0 + 1 && last('brain').going === true && /Already tidying/.test(why(() => B.tidyNow())))
const line = await going; is('it puts the notes away and answers with the result line', B.notes().length === 0 && /^tidied 3 notes into 1 page in \d+s$/.test(line) && last('brain.tidy').line === line && last('brain').going === false && last('brain').last === line, line)
is('with no new notes it says so and starts nothing', /No new notes/.test(why(() => B.tidyNow())) && state.runs.length === n0 + 1)
// ---- recently saved
note('2026-12-29-new.md'); fs.utimesSync(path.join(dir, 'raw/2026-12-29-new.md'), new Date(Date.now() + 5000), new Date(Date.now() + 5000)); v = B.view()
is('the newest notes are listed, waiting ones and tidied ones, newest first', v.recent.length === 6 && v.recent[0].path === 'raw/2026-12-29-new.md' && v.recent[0].kept === false && v.recent[0].name === '2026-12-29-new' && v.recent.slice(1).every(r => r.kept && r.path.startsWith('raw/.kept/')) && v.recent.every((r, i) => !i || r.at <= v.recent[i - 1].at), JSON.stringify(v.recent))
B.act['brain.read']({ path: v.recent[1].path }); is('a tidied note opens in the viewer', last('brain.page').path === v.recent[1].path && last('brain.page').text === 'a fact')
// ---- another folder
const B3 = make({ usual: dir }), other = path.join(T, 'other brain'); is('the usual folder is marked as such', B3.view().usual === true && B3.view().can === true)
const no = ['', 'notes', null, path.parse(T).root, os.homedir()]; is('a whole drive, the home folder or a loose name is refused', no.every(p => why(() => B3.move(p))) && B3.dir === dir, no.filter(p => !why(() => B3.move(p))).join(' | '))
const to = B3.move(other); v = last('brain'); is('another folder is used from now on, and made ready', to === fs.realpathSync.native(other) && B3.dir === to && v.dir === to && v.usual === false && fs.existsSync(path.join(other, 'wiki/index.md')) && fs.existsSync(path.join(other, 'raw/.kept')) && v.pages.length === 1 && v.raw === 0)
is('nothing is moved: the old folder keeps its notes', fs.existsSync(path.join(dir, 'wiki/games.md')) && fs.existsSync(path.join(dir, 'raw/2026-12-29-new.md')) && !fs.existsSync(path.join(other, 'wiki/games.md')))
is('chats are sent to the new folder', B3.how.includes(to) && !B3.how.includes(dir + '.') && B3.args()[1] === to && JSON.parse(B3.args()[3]).permissions.allow.every(r => r.includes('/other brain/')))
is('the guard follows: the old folder is now outside', B3.inside('wiki/index.md') === path.join(to, 'wiki', 'index.md') && refused(() => B3.inside('../brain/wiki/index.md')))
B3.move(dir); is('and back again', B3.dir === dir && B3.view().usual === true && B3.view().pages.length > 1); B3.close()
B.close(); B2.close(); fs.rmSync(T, { recursive: true, force: true, maxRetries: 5 }); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
