// Checks Review changes (app/review.mjs): a git folder and a plain one, the diffs, the one message the comments make, taking back one part and Undo,
// refusing anything outside the chat's folder (links and junctions too), and that git is only ever asked to read or to apply. Last, the real engine answers review.open.
// Everything happens in a temporary folder. ONLY=<word> runs only the parts whose name has that word; NOENGINE=1 skips the engine part.
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { reviewer, compose, diffLines, hunksOf, inside, git, CAP } from '../app/review.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ONLY = process.env.ONLY ?? ''
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'review-'))), at = (...p) => path.join(tmp, ...p)
const sh = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
const write = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t) }, read = p => fs.readFileSync(p, 'utf8'), nap = ms => new Promise(r => setTimeout(r, ms))
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 600))) }
const part = async (name, f) => { if (ONLY && !name.includes(ONLY)) return; console.log('\n-- ' + name); try { await f() } catch (e) { check(name + ': ' + e.message, false, e.stack) } }
const L = (n, f = i => 'line ' + i) => Array.from({ length: n }, (_, i) => f(i + 1)).join('\n') + '\n'
// a chat, the screen (what it is told) and the chat's usual way in (send puts the message in the chat, as chat.send does)
function bench(cwd, items, record) { const c = { id: 'c1', cwd, items: items.map(f => ({ k: 'tool', name: 'Edit', file: f, state: 'ok' })) }, chats = new Map([[c.id, c]]), said = [], sent = [], store = {}
  const r = reviewer({ chats, say: m => said.push(m), toast: t => said.push({ t: 'toast', text: t }), load: (f, d) => store[f] ?? d, store: (f, v) => { store[f] = JSON.parse(JSON.stringify(v)) }, send: m => { sent.push(m); c.items.push({ k: 'user', text: m.text }) }, record: () => record })
  const last = t => said.filter(m => m.t === t).at(-1), open = async o => { await r.act['review.open']({ id: c.id, ...o }); return last('review') }
  return { c, chats, said, sent, store, r, last, open, file: (s, k) => s.files.find(f => f.key.endsWith(k)) } }

try {
  await part('diff and hunks (no git)', async () => {
    let fine = true
    for (let n = 0; n < 300; n++) { const a = Array.from({ length: n % 40 }, () => 'x' + Math.floor(Math.random() * 6)), b = a.filter(() => Math.random() > .3).flatMap(x => Math.random() > .8 ? [x, 'y' + Math.floor(Math.random() * 4)] : [x]); if (n % 7 === 0) b.unshift('top'); const o = diffLines(a, b)
      const A = o.filter(x => x[0] !== '+').map(x => a[x[1]]), B = o.filter(x => x[0] !== '-').map(x => x[0] === '+' ? b[x[2]] : a[x[1]]); if (A.join() !== a.join() || B.join() !== b.join()) { fine = false; break } }
    check('the line diff always rebuilds both sides (300 random cases)', fine)
    const a = L(30).trimEnd().split('\n'), b = [...a]; b[1] = 'two'; b[24] = 'twenty-five'; b.splice(10, 0, 'new'); const h = hunksOf('f', diffLines(a, b), a, b)
    check('changes far apart are separate parts, each with 3 lines around it', h.length === 3 && h[0].a === 1 && h[0].lines.length === 6 && h[1].lines[3][0] === '+' && h[1].lines[3][2] === 11, JSON.stringify(h.map(x => [x.a, x.an, x.b, x.bn])))
    check('line numbers on both sides', h[2].lines.find(l => l[0] === '-')[1] === 25 && h[2].lines.find(l => l[0] === '+')[2] === 26, JSON.stringify(h[2].lines))
  })

  await part('message', async () => {
    const t = compose([{ file: 'src\\b.js', line: 9, side: '+', quote: 'const b = 2;   ', text: 'Why two?' }, { file: 'src\\a.js', line: 4, side: ' ', quote: '', text: '  Keep this blank.  ' }, { file: 'src\\a.js', line: 12, side: '-', quote: 'old()', text: 'Bring this back.' }],
      [{ file: 'src\\c.js', line: 3, lines: [[' ', 'ctx'], ['-', 'was'], ['+', 'now']] }])
    const want = ['3 comments on your changes:', '', 'src\\a.js:4', '> (an empty line)', 'Keep this blank.', '', 'src\\a.js (a line you removed, was line 12)', '> old()', 'Bring this back.', '', 'src\\b.js:9', '> const b = 2;', 'Why two?', '', 'I rejected one of your changes, so the file no longer has it:', '', 'src\\c.js:3', '```diff', '-was', '+now', '```'].join('\n')
    check('one message: file:line, the quoted line and the comment, in file order, then what was taken back', t === want, '\n' + t)
    check('nothing to say makes no message', compose([], []) === '')
    check('a line without a number is named by its file alone', compose([{ file: 'a.txt', line: 0, side: '+', quote: 'x', text: 'y' }, { file: 'b.txt', line: 0, side: '-', quote: 'z', text: 'w' }]).includes('\na.txt\n> x\ny\n\nb.txt (a line you removed)\n'))
    check('a very long line is cut in the quote', compose([{ file: 'a', line: 1, quote: 'x'.repeat(1000), text: 'hm' }]).includes('x'.repeat(CAP.quote) + '\n'))
  })

  // ---- a git folder: two changes in one file, a new file, a big one, a binary one, and a change the chat did not make
  const repo = at('repo'), A = path.join(repo, 'src', 'app.js'), U = path.join(repo, 'src', 'util.js'), N = path.join(repo, 'src', 'new.js'), BIG = path.join(repo, 'big.txt'), BIN = path.join(repo, 'pic.bin'), DEL = path.join(repo, 'gone.txt')
  fs.mkdirSync(repo); sh(repo, 'init', '-q'); for (const [k, v] of [['user.email', 't@t'], ['user.name', 't'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) sh(repo, 'config', k, v)
  write(A, L(30)); write(U, L(10)); write(BIG, L(6000)); write(BIN, Buffer.from([0, 1, 2, 3, 0, 5])); write(DEL, 'bye\nfor now\n'); sh(repo, 'add', '.'); sh(repo, 'commit', '-qm', 'start')
  const appNow = L(30).replace('line 2\n', 'line TWO\n').replace('line 25\n', 'line 25\nadded after 25\n'); write(A, appNow); write(U, L(10).replace('line 5', 'line five')); write(N, 'export const n = 1\nexport const m = 2\n'); write(BIG, L(6000, i => 'changed ' + i)); write(BIN, Buffer.from([0, 9, 9, 9])); fs.rmSync(DEL)
  const g = bench(repo, [A, N, BIG, BIN, DEL])

  await part('git: what the chat changed', async () => {
    const s = await g.open(); check('it is a git folder', s.git === true && !s.why, JSON.stringify(s).slice(0, 300))
    check('only the files this chat touched, not util.js', s.files.length === 5 && !g.file(s, 'util.js'), s.files.map(f => f.key).join())
    const a = g.file(s, 'app.js'); check('two separate parts in app.js', a?.hunks?.length === 2 && a.plus === 2 && a.minus === 1 && a.st === 'M', JSON.stringify(a))
    check('context lines and both line numbers', a.hunks[0].lines[0][0] === ' ' && a.hunks[0].lines.some(l => l[0] === '-' && l[1] === 2 && l[3] === 'line 2') && a.hunks[0].lines.some(l => l[0] === '+' && l[2] === 2 && l[3] === 'line TWO') && a.hunks[1].lines.some(l => l[0] === '+' && l[2] === 26), JSON.stringify(a.hunks.map(h => h.lines)))
    check('it knows how long the file is now (for the gaps between parts)', a.len === 31, a.len)
    const n = g.file(s, 'new.js'); check('a new file git does not know yet is shown whole', n?.st === 'U' && n.hunks[0].lines.length === 2 && n.hunks[0].lines.every(l => l[0] === '+'), JSON.stringify(n))
    check('a big file says so instead of a diff', g.file(s, 'big.txt')?.big === 1 && !g.file(s, 'big.txt').hunks, JSON.stringify(g.file(s, 'big.txt')))
    check('a binary file says so', g.file(s, 'pic.bin')?.bin === 1, JSON.stringify(g.file(s, 'pic.bin')))
    check('a deleted file is all removed lines', g.file(s, 'gone.txt')?.st === 'D' && g.file(s, 'gone.txt').hunks[0].lines.every(l => l[0] === '-'), JSON.stringify(g.file(s, 'gone.txt')))
    const s2 = await g.open({ all: true }); check('"All changes in this folder" adds util.js', s2.all === true && !!g.file(s2, 'util.js') && s2.files.length === 6, s2.files.map(f => f.key).join())
    const s3 = await g.open({ sig: s.sig }); check('asking again with nothing changed answers "same"', s3.same === true, JSON.stringify(s3))
    write(A, appNow + 'typed in an editor\n'); const s4 = await g.open({ sig: s.sig }); check('a change made elsewhere (an editor) comes through on the next look', !s4.same && g.file(s4, 'app.js').plus === 3, JSON.stringify(s4).slice(0, 200)); write(A, appNow)
    const cap = CAP.total; CAP.total = 4; const s5 = await g.open(); CAP.total = cap; const later = s5.files.find(f => f.later); check('past the limit, a file waits to be asked for instead of freezing the screen', !!later && !later.hunks, JSON.stringify(s5.files.map(f => [f.key, f.later])))
    if (later) { await g.r.act['review.file']({ id: 'c1', key: later.key }); const one = g.last('review.file'); check('and comes when asked', one.file?.key === later.key && one.file.hunks?.length > 0, JSON.stringify(one).slice(0, 200)) }
    await g.r.act['review.lines']({ id: 'c1', key: 'src/app.js', from: 6, to: 9 }); check('more lines between parts come from the file as it is now', JSON.stringify(g.last('review.lines').lines) === JSON.stringify(['line 6', 'line 7', 'line 8', 'line 9']), JSON.stringify(g.last('review.lines')))
  })

  await part('git: comments go as one message', async () => {
    const s = await g.open(), a = g.file(s, 'app.js'), l = a.hunks[0].lines.find(l => l[0] === '+')
    await g.r.act['review.note']({ id: 'c1', note: { file: a.rel, fkey: a.key, line: l[2], side: '+', quote: l[3], text: 'Use words, not capitals.' } })
    await g.r.act['review.note']({ id: 'c1', note: { file: a.rel, fkey: a.key, line: 26, side: '+', quote: 'added after 25', text: 'Is this needed?' } })
    const n = g.last('review.notes'); check('comments are kept by the engine', n.notes.length === 2 && g.store['review.json'].c1.notes.length === 2, JSON.stringify(n))
    const again = bench(repo, [A], null); Object.assign(again.store, g.store); const r2 = reviewer({ chats: again.chats, say: m => again.said.push(m), load: (f, d) => g.store[f] ?? d, store: () => {}, send: () => {} }); await r2.act['review.notes']({ id: 'c1' })
    check('and are still there after the pane (or the engine) starts over', again.said.at(-1)?.notes?.length === 2, JSON.stringify(again.said.at(-1)))
    await g.r.act['review.note']({ id: 'c1', note: { key: n.notes[1].key, text: 'Is this line needed?' } }); check('a comment can be changed', g.last('review.notes').notes[1].text === 'Is this line needed?')
    await g.r.act['review.send']({ id: 'c1' }); const m = g.sent.at(-1)
    check('one message to that chat, through its usual way in', g.sent.length === 1 && m.id === 'c1', JSON.stringify(g.sent))
    check('with file:line, the quoted line and the comment', m.text.includes(path.join('src', 'app.js') + ':2\n> line TWO\nUse words, not capitals.') && m.text.includes(':26\n> added after 25\nIs this line needed?'), m.text)
    check('the comments are cleared once sent', g.last('review.notes').notes.length === 0 && g.last('review.sent').ok === true, JSON.stringify(g.last('review.sent')))
    await g.r.act['review.send']({ id: 'c1' }); check('nothing to send says how to add one', g.sent.length === 1 && g.last('review.sent').ok === false && /click a line/.test(g.last('review.sent').why), JSON.stringify(g.last('review.sent')))
  })

  await part('git: reject one part, then Undo', async () => {
    let s = await g.open(), a = g.file(s, 'app.js'), h2 = a.hunks[1]
    const ok = await g.r.act['review.reject']({ id: 'c1', key: a.key, sig: h2.sig }), d = g.last('review.done'); check('the second part is taken back', ok && d.ok && d.token && read(A) === L(30).replace('line 2\n', 'line TWO\n'), read(A))
    s = await g.open(); a = g.file(s, 'app.js'); check('the first part is still there, alone', a.hunks.length === 1 && a.hunks[0].sig === s.files.find(f => f.key === a.key).hunks[0].sig && a.plus === 1, JSON.stringify(a.hunks))
    check('what was taken back waits for the next message', g.last('review.notes').undone.length === 1)
    await g.r.act['review.note']({ id: 'c1', note: { file: a.rel, line: 2, side: '+', quote: 'line TWO', text: 'Fine.' } }); await g.r.act['review.send']({ id: 'c1' })
    check('and is in it', /I rejected one of your changes[\s\S]*```diff\n\+added after 25\n```/.test(g.sent.at(-1).text), g.sent.at(-1).text)
    const s4 = await g.open(), h = g.file(s4, 'app.js').hunks[0]; await g.r.act['review.reject']({ id: 'c1', key: 'src/app.js', sig: h.sig }); const tok = g.last('review.done').token
    check('rejecting the other part leaves the file as it was', read(A) === L(30), read(A))
    await g.r.act['review.undo']({ id: 'c1', token: tok }); check('Undo puts it back exactly', g.last('review.done').ok && read(A) === L(30).replace('line 2\n', 'line TWO\n'), read(A))
    check('and it is no longer listed as taken back', g.last('review.notes').undone.length === 0, JSON.stringify(g.last('review.notes')))
    await g.r.act['review.undo']({ id: 'c1', token: tok }); check('the same Undo twice does nothing', g.last('review.done').ok === false, JSON.stringify(g.last('review.done')))
    await g.r.act['review.reject']({ id: 'c1', key: 'src/app.js', sig: 'not-a-part' }); check('a part that changed since is refused in plain words', !g.last('review.done').ok && /changed since/.test(g.last('review.done').why), JSON.stringify(g.last('review.done')))
    s = await g.open(); const n = g.file(s, 'new.js'); await g.r.act['review.reject']({ id: 'c1', key: n.key, sig: n.hunks[0].sig }); const t2 = g.last('review.done').token
    check('rejecting a new file takes it away', g.last('review.done').ok && !fs.existsSync(N), JSON.stringify(g.last('review.done')))
    await g.r.act['review.undo']({ id: 'c1', token: t2 }); check('and Undo brings it back', fs.existsSync(N) && read(N) === 'export const n = 1\nexport const m = 2\n')
    s = await g.open(); const gone = g.file(s, 'gone.txt'); await g.r.act['review.reject']({ id: 'c1', key: gone.key, sig: gone.hunks[0].sig }); check('rejecting a deletion brings the file back', fs.existsSync(DEL) && read(DEL) === 'bye\nfor now\n', JSON.stringify(g.last('review.done')))
    s = await g.open(); a = g.file(s, 'app.js'); const tA = (await g.r.act['review.reject']({ id: 'c1', key: a.key, sig: a.hunks[0].sig }), g.last('review.done').token); write(A, read(A) + 'typed meanwhile\n'); await g.r.act['review.undo']({ id: 'c1', token: tA })
    check('Undo leaves a file alone if it changed since', !g.last('review.done').ok && /changed since/.test(g.last('review.done').why) && read(A).endsWith('typed meanwhile\n'), JSON.stringify(g.last('review.done')))
    write(A, appNow)
  })

  await part('git: accept folds a part away and is remembered', async () => {
    const s = await g.open(), a = g.file(s, 'app.js'); await g.r.act['review.accept']({ id: 'c1', sig: a.hunks[0].sig })
    const s2 = await g.open(); check('an accepted part comes back marked', g.file(s2, 'app.js').hunks[0].ok === 1 && !g.file(s2, 'app.js').hunks[1].ok, JSON.stringify(g.file(s2, 'app.js').hunks.map(h => h.ok)))
    check('and nothing was staged or committed', sh(repo, 'diff', '--cached', '--name-only') === '' && sh(repo, 'rev-list', '--count', 'HEAD').trim() === '1')
    await g.r.act['review.accept']({ id: 'c1', sig: a.hunks[0].sig, on: false }); check('it can be unmarked', !g.file(await g.open(), 'app.js').hunks[0].ok)
  })

  await part('git: line endings stay as the file had them', async () => {
    const r2 = at('crlf'); fs.mkdirSync(r2); sh(r2, 'init', '-q'); for (const [k, v] of [['user.email', 't@t'], ['user.name', 't'], ['core.autocrlf', 'true'], ['commit.gpgsign', 'false']]) sh(r2, 'config', k, v)
    const F = path.join(r2, 'lf.txt'), W = path.join(r2, 'win.txt'); write(F, L(12)); write(W, L(12).replace(/\n/g, '\r\n')); sh(r2, 'add', '.'); sh(r2, 'commit', '-qm', 'x')
    write(F, L(12).replace('line 3', 'line three').replace('line 11', 'line eleven')); write(W, L(12).replace('line 3', 'line three').replace('line 11', 'line eleven').replace(/\n/g, '\r\n'))
    const b = bench(r2, [F, W]), s = await b.open()
    for (const [k, eol] of [['lf.txt', '\n'], ['win.txt', '\r\n']]) { const f = b.file(s, k); await b.r.act['review.reject']({ id: 'c1', key: f.key, sig: f.hunks[1].sig }); const t = read(path.join(r2, k))
      check(`${k}: one part taken back, every line still ends ${eol === '\n' ? 'LF' : 'CRLF'}`, b.last('review.done').ok && t === L(12).replace('line 3', 'line three').replace(/\n/g, eol), JSON.stringify(t.slice(0, 80))) }
  })

  await part('outside the folder is refused', async () => {
    const out = at('outside'); write(path.join(out, 'secret.txt'), 'keep me\n'); write(path.join(repo, 'sub', 'keep.txt'), 'x')
    check('a path that climbs out', !inside(repo, '../outside/secret.txt') && !inside(repo, path.join(out, 'secret.txt')) && inside(repo, 'src/app.js') && inside(repo, 'src/not-yet.js'), '')
    check('the folder itself is not "inside" it', !inside(repo, '.') && !inside(repo, repo))
    let link = false; try { fs.symlinkSync(out, path.join(repo, 'sub', 'link'), 'junction'); link = true } catch (e) { console.log('      (no junction here: ' + e.code + ')') }
    if (link) { check('a junction that leads out', !inside(repo, 'sub/link/secret.txt') && !inside(repo, 'sub/link/new.txt'), '')
      const s = await g.open({ all: true }); check('nothing through it is listed, even with All changes', !s.files.some(f => /secret/.test(f.key)), s.files.map(f => f.key).join()) }
    try { fs.symlinkSync(path.join(out, 'secret.txt'), path.join(repo, 'sub', 'file-link.txt'), 'file'); check('a file link that leads out', !inside(repo, 'sub/file-link.txt')) } catch (e) { console.log('      (no file link here: ' + e.code + ')') }
    for (const key of ['../outside/secret.txt', path.join(out, 'secret.txt'), ...(link ? ['sub/link/secret.txt'] : [])]) { await g.r.act['review.reject']({ id: 'c1', key, sig: 'x' }); check('reject refuses ' + key, !g.last('review.done').ok && /outside/.test(g.last('review.done').why), JSON.stringify(g.last('review.done')))
      await g.r.act['review.lines']({ id: 'c1', key, from: 1, to: 5 }); check('reading more lines refuses it too', g.last('review.lines').lines === null, JSON.stringify(g.last('review.lines'))) }
    check('and the file out there is untouched', read(path.join(out, 'secret.txt')) === 'keep me\n')
    let no = 0; for (const a of [['commit', '-m', 'x'], ['reset', '--hard'], ['checkout', '.'], ['stash'], ['clean', '-fd'], ['apply', '--index', '-'], ['apply', '--cached', '-'], ['push']]) await git(repo, a).then(() => {}, () => no++)
    check('git is never asked to commit, reset, check out, stash, clean, push or touch the index', no === 8, no)
    fs.rmSync(path.join(repo, 'sub'), { recursive: true, force: true })
  })

  // ---- a folder without git: the chat's record says what each file held before, and what it did
  await part('no git: from the chat\'s own record', async () => {
    const dir = at('plain'), P = path.join(dir, 'app.txt'), NEW = path.join(dir, 'made.txt'), DUP = path.join(dir, 'dup.txt'), rec = at('record.jsonl'), orig = L(20)
    write(P, orig.replace('line 2\n', 'line TWO\n').replace('line 17\n', 'line SEVENTEEN\n')); write(NEW, 'hello\nthere\n'); write(DUP, 'same\nmiddle\nsame\n')
    const use = (id, name, input) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }), res = (id, r, err) => JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok', ...(err ? { is_error: true } : {}) }] }, ...(r ? { toolUseResult: r } : {}) })
    write(rec, [use('e1', 'Edit', { file_path: P, old_string: 'line 2', new_string: 'line TWO' }), res('e1', { filePath: P, oldString: 'line 2', newString: 'line TWO', originalFile: orig.replace(/\n/g, '\r\n') }),
      use('e2', 'Edit', { file_path: P, old_string: 'line 17', new_string: 'line SEVENTEEN' }), res('e2', { filePath: P, oldString: 'line 17', newString: 'line SEVENTEEN', originalFile: 'not used: the first one counts' }),
      use('e3', 'Edit', { file_path: P, old_string: 'line 9', new_string: 'line NINE' }), res('e3', null, true),
      use('w1', 'Write', { file_path: NEW, content: 'hello\nthere\n' }), res('w1', { type: 'create', filePath: NEW, content: 'hello\nthere\n', originalFile: null }),
      use('e4', 'Edit', { file_path: DUP, old_string: 'one', new_string: 'same', replace_all: true }), res('e4', { filePath: DUP, oldString: 'one', newString: 'same', replaceAll: true }),
      use('e5', 'Edit', { file_path: path.join(tmp, 'elsewhere.txt'), old_string: 'a', new_string: 'b' }), res('e5', {})].join('\n') + '\n')
    const p = bench(dir, [], rec), s = await p.open(); check('not a git folder', s.git === false && !s.why, JSON.stringify(s).slice(0, 300))
    check('the files the record says it changed, in this folder only', s.files.map(f => f.key).join() === 'app.txt,dup.txt,made.txt' && s.away === 1, JSON.stringify(s.files.map(f => f.key)) + ' away ' + s.away)
    const a = p.file(s, 'app.txt'); check('real diffs against the file before the first edit, with context and numbers', a.hunks.length === 2 && a.plus === 2 && a.minus === 2 && a.hunks[0].lines.some(l => l[0] === '-' && l[1] === 2 && l[3] === 'line 2') && a.hunks[1].lines.some(l => l[0] === '+' && l[2] === 17), JSON.stringify(a))
    check('a failed edit is left out', !JSON.stringify(a).includes('NINE'))
    check('a file it made is new, all added', p.file(s, 'made.txt').st === 'A' && p.file(s, 'made.txt').hunks[0].lines.every(l => l[0] === '+'), JSON.stringify(p.file(s, 'made.txt')))
    await p.r.act['review.reject']({ id: 'c1', key: 'app.txt', sig: a.hunks[0].sig }); const tok = p.last('review.done').token
    check('reject swaps that part back, exactly, and nothing else', p.last('review.done').ok && read(P) === orig.replace('line 17\n', 'line SEVENTEEN\n'), read(P))
    await p.r.act['review.undo']({ id: 'c1', token: tok }); check('Undo puts it back', read(P) === orig.replace('line 2\n', 'line TWO\n').replace('line 17\n', 'line SEVENTEEN\n'), read(P))
    const d = p.file(s, 'dup.txt'); check('without a record of the start, each edit shows on its own', d.loose === 1 && d.hunks.length === 1, JSON.stringify(d))
    await p.r.act['review.reject']({ id: 'c1', key: 'dup.txt', sig: d.hunks[0].sig }); check('text that appears more than once is refused in plain words', !p.last('review.done').ok && /more than once/.test(p.last('review.done').why) && read(DUP) === 'same\nmiddle\nsame\n', JSON.stringify(p.last('review.done')))
    write(P, read(P).replace('line 5\n', 'line 4\n')); const s2 = await p.open(), a2 = p.file(s2, 'app.txt'), h5 = a2.hunks.find(h => h.lines.some(l => l[0] === '+' && l[3] === 'line 4'))
    write(P, read(P).replace('line 6\n', 'line 3\nline 4\nline 4\nline 7\n')); await p.r.act['review.reject']({ id: 'c1', key: 'app.txt', sig: h5?.sig ?? 'x' }); check('a part whose text is now in the file twice is refused, not guessed', !p.last('review.done').ok, JSON.stringify(p.last('review.done')))
    const m = p.file(await p.open(), 'made.txt'); await p.r.act['review.reject']({ id: 'c1', key: 'made.txt', sig: m.hunks[0].sig }); const t3 = p.last('review.done').token; check('rejecting a file it made takes it away', !fs.existsSync(NEW), JSON.stringify(p.last('review.done')))
    await p.r.act['review.undo']({ id: 'c1', token: t3 }); check('and Undo brings it back', read(NEW) === 'hello\nthere\n')
    await p.r.act['review.reject']({ id: 'c1', key: '../repo/src/app.js', sig: 'x' }); check('a path out of the folder is refused here too', /outside/.test(p.last('review.done').why))
    const s3 = await p.open({ all: true }); check('"All changes" needs git: it stays the chat\'s files', s3.all === false && s3.files.length === 3)
  })

  // ---- the real engine: review.open is wired in and answers
  if (!process.env.NOENGINE) await part('engine', async () => {
    const data = at('data'), home = at('home'); for (const d of [data, path.join(home, '.claude', 'projects'), path.join(home, 'Desktop')]) fs.mkdirSync(d, { recursive: true })
    fs.writeFileSync(path.join(data, 'chats.json'), JSON.stringify([{ id: 'c9', title: 'Review me', cwd: repo, mode: 'default', at: Date.now(), items: [{ k: 'user', text: 'go' }, { k: 'tool', id: 't1', name: 'Edit', file: A, state: 'ok' }] }]))
    fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, phone: false, buying: false, updateCheck: false, spotify: false, music: false }))
    const env = { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins', 'claude.mjs'), WORKSTATION_BRAIN: at('brain'), APPDATA: tmp, USERPROFILE: home, ProgramData: at('pd') }
    const E = spawn(process.execPath, [path.join(HERE, '..', 'app', 'engine.mjs')], { env, stdio: ['pipe', 'pipe', 'pipe'] }), ears = new Set(); let errs = ''
    E.stderr.on('data', d => { errs += d }); readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } for (const f of ears) f(m) }); const tell = o => E.stdin.write(JSON.stringify(o) + '\n')
    const wait = (f, what, ms = 20000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
    try { const hi = wait(m => m.t === 'engine', 'hello'); tell({ t: 'hello' }); await hi
      const r = wait(m => m.t === 'review' && m.id === 'c9', 'review'); tell({ t: 'review.open', id: 'c9' }); const m = await r
      check('the engine answers review.open with the chat\'s files', m.git === true && m.files.length === 1 && m.files[0].key === 'src/app.js' && m.files[0].hunks.length === 2, JSON.stringify(m).slice(0, 400))
      const n = wait(m => m.t === 'review.notes' && m.id === 'c9' && m.notes.length === 1, 'notes'); tell({ t: 'review.note', id: 'c9', note: { file: 'src\\app.js', line: 2, side: '+', quote: 'line TWO', text: 'ok?' } }); await n
      check('and keeps comments in its data folder', JSON.parse(fs.readFileSync(path.join(data, 'review.json'), 'utf8')).c9.notes.length === 1)
    } finally { E.stdin.end(); await new Promise(ok => { E.on('exit', ok); setTimeout(ok, 6000) }) }
    if (/review/i.test(errs)) console.log('engine said:', errs.slice(0, 800))
  })
} catch (e) { check(e.message, false, e.stack) }
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
