// Checks the engine fixes with stand-ins: broken files and backups, the archive, pictures with other leads, a chat closing as you send, files, the terminal.
// Nothing real is touched: the engine here gets its own home, Program Files and ProgramData folders inside a temporary folder, and no real delete is run (it would use this PC's Recycle Bin).
// ENGINE=<path to engine.mjs> runs it against another copy; ONLY=<word> runs only the parts whose name has that word.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ENGINE = process.env.ENGINE || path.join(HERE, '../app/engine.mjs'), ONLY = process.env.ONLY ?? ''
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'fix-'))), at = (...p) => path.join(tmp, ...p), data = at('data'), work = at('home', 'work'), PF = at('pf'), PD = at('pd')
for (const d of [data, work, PF, PD, at('home', 'Desktop'), at('home', '.claude', 'projects')]) fs.mkdirSync(d, { recursive: true })
fs.mkdirSync(at('npm/node_modules/@openai/codex/bin'), { recursive: true }); fs.copyFileSync(path.join(HERE, 'stand-ins/codex.js'), at('npm/node_modules/@openai/codex/bin/codex.js'))
// a Claude that takes 3 seconds to go once its input ends, as the real one can
const slow = at('slow-claude.mjs'), src = fs.readFileSync(path.join(HERE, 'stand-ins/claude.mjs'), 'utf8'), slowSrc = src.replace(".on('close', () => process.exit(0))", ".on('close', () => setTimeout(() => process.exit(0), 3000))"); if (slowSrc === src) throw Error('the stand-in changed'); fs.writeFileSync(slow, slowSrc)
// broken files: chats.json and prefs.json do not read; there are good backups beside them
const T0 = Date.now() - 60e3, conv = (n, items) => ({ id: 'c' + n, title: 'Chat ' + n, cwd: work, mode: 'default', at: T0 - n * 1000, items: items ?? [{ k: 'user', text: 'q' + n }, { k: 'text', text: 'a' + n }] })
const old = [conv(0, Array.from({ length: 305 }, (_, i) => ({ k: 'text', text: 't' + i }))), ...Array.from({ length: 61 }, (_, i) => conv(i + 1))]
fs.writeFileSync(path.join(data, 'chats.json'), '[{"id":"half wri'); fs.writeFileSync(path.join(data, 'chats.json.bak'), JSON.stringify(old))
fs.writeFileSync(path.join(data, 'prefs.json'), '{"v":2,'); fs.writeFileSync(path.join(data, 'prefs.json.bak'), '\uFEFF' + JSON.stringify({ v: 2, phone: false, buying: false, updateCheck: false }))
const env = { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: slow, WORKSTATION_IDLE_MS: '1500', WORKSTATION_BRAIN: at('brain'), APPDATA: tmp, USERPROFILE: at('home'), ProgramFiles: PF, ProgramW6432: PF, 'ProgramFiles(x86)': PF, ProgramData: PD }
const E = spawn(process.execPath, [ENGINE], { env, stdio: ['pipe', 'pipe', 'pipe'] }), log = [], ears = new Set(); let errs = ''
E.stderr.on('data', d => { errs += d }); readline.createInterface({ input: E.stdout }).on('line', l => { const m = JSON.parse(l); if (m.t !== 'snap' && m.t !== 'tok') log.push(m); for (const f of ears) f(m) }); const tell = o => E.stdin.write(JSON.stringify(o) + '\n')
const wait = (f, what, ms = 15000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
const nap = ms => new Promise(r => setTimeout(r, ms))
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 500))) }
const part = async (name, f) => { if (ONLY && !name.includes(ONLY)) return; try { await f() } catch (e) { check(name + ': ' + e.message, false, JSON.stringify(log.slice(-5))) } }
const turn = async (id, text, more = {}) => { const items = {}, h = m => { if (m.t === 'chat.item' && m.id === id) items[m.i] = m.item }; ears.add(h); const done = wait(m => m.t === 'chat.meta' && m.chat.id === id && !m.chat.busy, 'the end of: ' + text, 20000); tell({ t: 'chat.send', id, text, cwd: work, mode: 'default', ...more }); await done; ears.delete(h); return Object.values(items) }
const said = l => l.filter(i => i.k === 'text').map(i => i.text).join('\n'), json = f => JSON.parse(fs.readFileSync(path.join(data, f), 'utf8'))
const archive = () => fs.existsSync(path.join(data, 'chats-archive.jsonl')) ? fs.readFileSync(path.join(data, 'chats-archive.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)) : []
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', THUMB = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
try {
  const hello = wait(m => m.t === 'engine', 'hello'), upd = wait(m => m.t === 'update', 'the update state'); tell({ t: 'hello' }); const h = await hello, u = await upd
  await part('broken files', async () => {
    const bads = fs.readdirSync(data).filter(f => /^(chats|prefs)\.json\.bad-/.test(f)); check('a file that does not read is kept as .bad-<time>, word for word', bads.length === 2 && fs.readFileSync(path.join(data, bads.find(f => f.startsWith('chats'))), 'utf8') === '[{"id":"half wri', bads.join())
    check('and the last good copy is used instead', h.chats.length === 62 && h.prefs.updateCheck === false && h.prefs.phone === false, JSON.stringify({ n: h.chats.length, prefs: h.prefs }))
    check('with the update switch off, it says so', /checks are off/.test(u.text), u.text)
  })
  await part('archive', async () => {
    const toasts = () => log.filter(m => m.t === 'toast' && /archive/.test(m.text)).length
    tell({ t: 'chat.effort', id: 'c3', effort: 'high' }); await nap(1500)
    const kept = json('chats.json'), a = archive(), long = kept.find(c => c.id === 'c0')
    check('chats.json keeps the newest 60, and the last 300 items of each', kept.length === 60 && !kept.some(c => c.id === 'c60' || c.id === 'c61') && long.items.length === 300 && long.items[0].text === 't5', JSON.stringify({ n: kept.length, first: long?.items[0] }))
    check('what fell off is in the archive, once', a.length === 3 && JSON.stringify(a.find(x => x.chat.id === 'c0').items.map(i => i.text)) === JSON.stringify(['t0', 't1', 't2', 't3', 't4']) && a.filter(x => /^c6[01]$/.test(x.chat.id)).every(x => x.items.length === 2 && x.chat.title && !x.chat.items), JSON.stringify(a.map(x => [x.chat.id, x.items.length])))
    check('the first time, a toast says so', toasts() === 1, toasts())
    check('the backup was not made from the broken file', json('chats.json.bak').length === 62)
    tell({ t: 'chat.effort', id: 'c4', effort: 'high' }); await nap(1500)
    check('saving again adds nothing to the archive and no second toast', archive().length === 3 && toasts() === 1, archive().length + ' ' + toasts())
    check('the backup is now the last good chats.json', json('chats.json.bak').length === 60)
    const again = wait(m => m.t === 'engine', 'hello again'); tell({ t: 'hello' }); check('the screen still shows every conversation', (await again).chats.length === 62)
    tell({ t: 'prefs', prefs: { rgbSync: false } }); await nap(200); tell({ t: 'prefs', prefs: { rgbSync: true } }); await nap(200); check('prefs.json keeps a backup of the save before', json('prefs.json.bak').rgbSync === false && json('prefs.json').rgbSync === true)
  })
  await part('pictures', async () => {
    const ready = m => m.t === 'team' && m.models.find(x => x.id === 'codex')?.ready; if (!log.some(ready)) { const t = wait(ready, 'Codex'); tell({ t: 'team.look' }); await t } tell({ t: 'team.lead', id: 'codex' }); await wait(m => m.t === 'team' && m.lead === 'codex', 'Codex leading')
    const r = await turn('p1', 'what is this', { pics: [{ type: 'image/png', data: PNG, thumb: THUMB }] }), you = r.find(i => i.k === 'user'), back = said(r), f = /Pictures that go with this: (.+)$/m.exec(back)?.[1].trim()
    check('another lead gets the pictures, saved, with their paths', f && fs.existsSync(f) && fs.readFileSync(f).equals(Buffer.from(PNG, 'base64')) && f.startsWith(path.join(data, 'sent')), back)
    check('and the screen gets the words and the small pictures, as with Claude', you?.text === 'what is this' && JSON.stringify(you.pics) === JSON.stringify([THUMB]), JSON.stringify(you))
  })
  await part('race', async () => {
    tell({ t: 'team.lead', id: 'claude-opus' }); await wait(m => m.t === 'team' && m.lead === 'claude-opus', 'Claude leading')
    let r = await turn('r1', 'one'); check('Claude answers', /\[opus\] heard: one/.test(said(r)), said(r))
    await nap(2600) /* closed after 1.5 s unused; this Claude takes 3 s to go */
    r = await turn('r1', 'two'); check('sent while it closes, a fresh Claude answers', /\[opus resumed\] heard: two/.test(said(r)) && !r.some(i => i.k === 'err'), JSON.stringify(r))
    await nap(1500); check('and nothing says it stopped', !log.some(m => m.t === 'chat.item' && m.id === 'r1' && m.item.k === 'err'))
  })
  await part('files', async () => {
    const op = async (t, o) => { const d = wait(m => m.t === 'files.done', t, 30000); tell({ t, ...o }); return d }, listed = n => wait(m => m.t === 'files' && m.path === work && m.rows.some(r => r.name === n), 'the list with ' + n)
    let d = op('file.new', { dir: work, name: ' notes.txt ' }), l = listed('notes.txt'); d = await d; await l; check('a new empty file, and the folder is listed again', d.op === 'new' && d.ok && d.path === path.join(work, 'notes.txt') && fs.statSync(d.path).size === 0)
    d = await op('files.new', { dir: work, name: 'Sub', folder: true }); check('a new folder (files.new works too)', d.ok && fs.statSync(path.join(work, 'Sub')).isDirectory())
    for (const [n, w] of [['NOTES.TXT', /already there/], ['', /name/], ['a/b', /\\ or \//], ['a\\b', /\\ or \//], ['con', /allow/], ['what?', /allow/], ['end.', /allow/], ['..', /allow/]]) { d = await op('file.new', { dir: work, name: n }); check(`"${n}" is refused`, !d.ok && w.test(d.why), JSON.stringify(d)) }
    fs.mkdirSync(path.join(PF, 'App')); fs.writeFileSync(path.join(PD, 'kept.txt'), 'x')
    d = await op('file.new', { dir: path.join(PF, 'App'), name: 'x.txt' }); check('nothing new in a Windows folder (here, the stand-in Program Files)', !d.ok && /Windows' own/.test(d.why) && !fs.existsSync(path.join(PF, 'App', 'x.txt')), JSON.stringify(d))
    d = await op('file.new', { dir: path.join(work, 'gone'), name: 'x.txt' }); check('a folder that is not there', !d.ok && /not there/.test(d.why))
    d = await op('file.rename', { path: path.join(work, 'notes.txt'), name: 'b.txt' }); check('rename', d.op === 'rename' && d.ok && d.path === path.join(work, 'b.txt') && fs.existsSync(d.path) && !fs.existsSync(path.join(work, 'notes.txt')))
    d = await op('file.rename', { path: path.join(work, 'b.txt'), name: 'sub' }); check('never over another name', !d.ok && /already there/.test(d.why) && fs.existsSync(path.join(work, 'b.txt')))
    l = listed('B.txt'); d = await op('file.rename', { path: path.join(work, 'b.txt'), name: 'B.txt' }); await l; check('only the case changed is fine', d.ok && fs.readdirSync(work).includes('B.txt'))
    for (const [p, w] of [[PF, /Windows' own/], [path.join(PF, 'App'), /Windows' own/], [path.join(PD, 'kept.txt'), /Windows' own/], [at('home'), /left alone/], [data, /left alone/]]) { d = await op('file.rename', { path: p, name: 'zz' }); check('not renamed: ' + path.relative(tmp, p), !d.ok && w.test(d.why) && fs.existsSync(p), JSON.stringify(d)) }
    for (const [p, w] of [[path.join(PD, 'kept.txt'), /Windows' own/], [at('home'), /left alone/], [data, /left alone/]]) { d = await op('file.delete', { path: p }); check('not deleted: ' + path.relative(tmp, p), d.op === 'delete' && !d.ok && w.test(d.why) && fs.existsSync(p), JSON.stringify(d)) }
    d = await op('file.delete', { path: path.join(work, 'nothing.txt') }); check('something not there', !d.ok && /no longer there/.test(d.why))
  })
  await part('terminal', async () => {
    const run = async (text, steps = async () => {}, ms = 20000) => { const out = [], h = m => { if (m.t === 'term' && 'out' in m) out.push(m) }; ears.add(h); const end = wait(m => m.t === 'term' && 'end' in m, 'the end of ' + text, ms); tell({ t: 'term.run', text, cwd: work }); await wait(m => m.t === 'term' && m.start === text, 'the start'); await steps(out); const e = await end; ears.delete(h); return { out, end: e, text: out.filter(o => !o.err).map(o => o.out).join('\n'), errs: out.filter(o => o.err).map(o => o.out).join('\n') } }
    const seen = (out, re) => new Promise((ok, no) => { const t0 = Date.now(), i = setInterval(() => { if (out.some(o => re.test(o.out))) { clearInterval(i); ok() } else if (Date.now() - t0 > 10000) { clearInterval(i); no(Error('never saw ' + re)) } }, 50) })
    let r = await run("$n = Read-Host 'Your name'; $c = Read-Host -Prompt 'Colour'; \"Hello $n, $c\"", async out => { await seen(out, /^Your name: $/); tell({ t: 'term.in', text: 'Bob' }); await seen(out, /^Colour: $/); tell({ t: 'term.in', text: 'green' }) })
    check('Read-Host shows its question and gets the typed line', r.end.end === 0 && /^Your name: \nColour: \nHello Bob, green$/.test(r.text), JSON.stringify(r.out))
    r = await run('py -c "n=input(\'Name: \'); print(\'Hello\', n)"', async () => { await nap(1200); tell({ t: 'term.in', text: 'Ann' }) }); check('Python\'s input() gets the typed line', r.end.end === 0 && /Hello Ann/.test(r.text), JSON.stringify(r.out))
    r = await run("$s = Read-Host 'Secret' -AsSecureString; 'secure ' + $s.Length", async out => { await seen(out, /^Secret: $/); tell({ t: 'term.in', text: 'abc' }) }); check('Read-Host -AsSecureString too', /secure 3/.test(r.text), JSON.stringify(r.out))
    let pid = 0; const t0 = Date.now(); r = await run('py -c "import os,time; print(os.getpid(), flush=True); time.sleep(60)"', async out => { await seen(out, /^\d+$/); pid = +out.find(o => /^\d+$/.test(o.out)).out; tell({ t: 'term.stop' }) })
    await nap(500); let alive = true; try { process.kill(pid, 0) } catch { alive = false } check('term.stop ends the command and what it started, and the end is told', Date.now() - t0 < 15000 && r.end.end !== 0 && !alive, JSON.stringify({ end: r.end, pid, alive }))
    r = await run("function Ask { [CmdletBinding(SupportsShouldProcess, ConfirmImpact = 'High')] param() if ($PSCmdlet.ShouldProcess('the test')) { 'went ahead' } }; Ask", undefined, 15000); check('a confirm question still fails at once instead of waiting unseen', !/went ahead/.test(r.text) && /NonInteractive|Read and Prompt/i.test(r.errs), JSON.stringify(r.out))
    r = await run("Get-Item 'C:\\no\\such\\thing'"); check('errors are shown as plain words', /Cannot find path/.test(r.errs) && !/At line:|CLIXML|<S /.test(r.errs), r.errs)
    fs.mkdirSync(path.join(work, 'Deeper')); r = await run('cd Deeper'); check('the folder is still followed', r.end.cwd === path.join(work, 'Deeper'), r.end.cwd)
    tell({ t: 'term.in', text: 'nobody is listening' }); const ok = wait(m => m.t === 'engine', 'hello after a stray line'); tell({ t: 'hello' }); await ok; check('typing when nothing runs is ignored', true)
  })
} catch (e) { check(e.message, false, JSON.stringify(log.slice(-6))) }
if (/Error|uncaught/i.test(errs.replace(/watch looks.*\n?/g, ''))) console.log('engine said:', errs.slice(0, 1500))
E.stdin.end(); await new Promise(ok => { E.on('exit', ok); setTimeout(ok, 5000) }); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
