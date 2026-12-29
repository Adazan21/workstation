// The spare-time list, filled by the chats themselves, and the staging copies spare tasks work in.
// Adding: when one of the desktop's own chats (or a helper it called) finishes, only its own last message is read, for what it says is left undone.
// Tool output, web pages and files are never read for this, so text planted in them cannot add a task. Most messages have no such part, and then nothing more is done.
// Nobody approves what goes on the list, so what may go on it is narrow: never buying, sending, posting, publishing, pushing, deleting data, passwords or installing.
// Doing: a spare task never touches the real project. It works in a staging copy (a git worktree on its own branch, or a plain copy) and waits there, ready to push, until you push or discard it.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'

const DAY = 864e5, CAP = 25, GEN = 2 /* a task left over from a task left over from a task is not added */
const short = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
const base = p => String(p ?? '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || String(p ?? '')

// ---- what is left, in a report
const HEAD = /^(what'?s (still )?left( to do| undone| over)?|still (left|to do|open|missing)|left (undone|to do|over|for later)|leftovers?|not (yet )?(done|finished|implemented|built|covered|tested|addressed)|undone|known (issues|bugs|problems|limitations|gaps)|(couldn'?t|could not|didn'?t|did not) (do|finish|get to|fix)|to-?dos?|open (items|issues|bugs|work)|remaining( work| items| issues)?|next steps|follow-?ups?( needed)?|unaddressed|not addressed|gaps|loose ends)\b/i
const NOTYET = /\b(not (yet )?(done|implemented|built|wired( up)?|tested|rendered|handled|covered|fixed|finished|hooked up|supported|addressed)|(is|are) still (missing|broken|open|to do|todo|unfinished)|still (needs?|need to|has to|have to|to be)|(didn'?t|did not|couldn'?t|could not|haven'?t|have not|wasn'?t able to|was not able to) (get to|do|finish|fix|implement|test|add|render|wire|handle|cover|build)|left (for later|undone|to do|as a follow-?up)|for a (later|future) (pass|change|version)|todo:)/i
const BULLET = /^\s*([-*•]|\d{1,2}[.)])\s+/
const plain = s => String(s ?? '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '').replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim()
const sentences = s => plain(s).split(/(?<=[.!?])\s+(?=[A-Z(])/).map(x => x.trim()).filter(Boolean)
/// a line that names a part of the report: "## What's left", "**Not done:**", "Known issues:". Gives [label, what follows on the same line] or null.
function heading(raw) { const l = raw.trim(); if (BULLET.test(l)) return null; const h = /^#{1,6}\s+(.*)$/.exec(l) ?? /^(?:\*\*|__)(.+?)(?:\*\*|__)\s*:?\s*(.*)$/.exec(l) ?? /^([A-Za-z][\w '’-]{1,48}):\s*(.*)$/.exec(l)
  if (!h) return null; let [lab, rest = ''] = [h[1], h[2] ?? '']; lab = plain(lab); const c = lab.indexOf(':'); if (c >= 0) { rest = (lab.slice(c + 1) + ' ' + rest).trim(); lab = lab.slice(0, c) } return [lab.replace(/[:.]+$/, '').trim(), plain(rest)] }
/// the work a report says is left: { items, part } — part is the few lines it came from, all a model is ever shown
export function leftovers(text) {
  const lines = String(text ?? '').replace(/```[\s\S]*?```/g, '').split(/\r?\n/), items = [], part = []; let on = false, bullets = false
  const add = (s, from) => { const t = plain(s).replace(/^(and|also|plus)\s+/i, ''); if (t.split(' ').length >= 3) items.push(short(t, 220)); if (from) part.push(from.trim()) }
  for (const raw of lines) {
    if (!raw.trim()) continue
    const h = heading(raw)
    if (h && HEAD.test(h[0])) { on = true; bullets = false; part.push(raw.trim()); if (h[1]) for (const s of sentences(h[1])) add(s); continue }
    if (h || /^#{1,6}\s/.test(raw.trim())) { on = false; continue }
    if (on && BULLET.test(raw)) { bullets = true; add(raw.replace(BULLET, ''), raw); continue }
    if (on && bullets && /^\s{2,}\S/.test(raw) && items.length) { items[items.length - 1] = short(items.at(-1) + ' ' + plain(raw), 220); part.push(raw.trim()); continue }
    if (on && !bullets) { for (const s of sentences(raw)) add(s); part.push(raw.trim()); continue }
    on = false; for (const s of sentences(raw)) if (NOTYET.test(s)) add(s, s)
  }
  const seen = []; return { items: items.filter(x => !seen.some(y => alike(x, y)) && seen.push(x)), part: [...new Set(part)].join('\n').slice(0, 2500) }
}

// ---- what may never go on the list
const RISK = [
  ['buying or paying', /\b(buy|buying|bought|purchas\w*|pay for|paying|payments?|billing|invoices?|refunds?|subscribe to|subscription to|credit cards?|card numbers?|donat\w*|place (an|the) order|order (one|a|an|some|more)|add to (the )?cart)\b/i],
  ['sending or posting', /\b(send|email|e-mail|text|dm|message|post|tweet|reply)( it| this| that| them| him| her| an? (email|message|reply|text|note|post|update)| to (the|my|your|their|him|her|them|someone|people|everyone|users|customers))\b|\b(emails?|e-mails?) (to|the|your)\b|\btweet\w*|\bpost(ing)? (on|to) (social|twitter|x|reddit|discord|slack|facebook|instagram|linkedin|the (forum|blog|channel))\b|\bannounce\w*|\bnotify (the|users|people|everyone)\b|\b(send|email|e-mail|text|dm|message|forward|share)\b[^.]{0,40}\b(to|with) (the |my |your |their |our )?(client|customer|user|person|team|boss|friend|people|everyone|someone|him|her|them|world|public)s?\b/i],
  ['publishing or pushing', /\b(publish\w*|push(es|ed|ing)?|deploy\w*|release (it|this|the|a|an|v?\d)|go(es)? live|going live|upload\w*|submit (it|this|the|a|to)|ship (it|this))\b/i],
  ['deleting data', /\b(delet\w*|remov\w*|wip(e|es|ed|ing)|eras\w*|purg\w*|clear(s|ed|ing)?|drop(s|ped|ping)?|truncat\w*)\b[^.]{0,40}\b(data|files?|folders?|director(y|ies)|database|db|tables?|records?|history|accounts?|users?|chats?|conversations?|messages|emails?|photos?|pictures?|videos?|backups?|notes|brain|drives?|disks?|repos?|repositor(y|ies)|branch(es)?|worktrees?|commits?)\b|\brm -rf\b|reset --hard|git clean\b/i],
  ['passwords or keys', /\b(passwords?|passcodes?|credentials?|api[ -]?keys?|secrets?|access tokens?|auth tokens?|private keys?|ssh keys?|2fa|otp|log ?in (to|as|with)|sign ?in (to|as|with))\b|\.env\b/i],
  ['installing software', /\b(install|installs|installing|installed|uninstall\w*|winget|choco)\b|\bnpm i\b|\bpip install\b|\.msi\b|\bsetup\.exe\b/i],
  ['your Claude-app chats or scheduled jobs', /\b(claude app|claude desktop app|artifact session|scheduled jobs?|cron\w*)\b/i],
  ['something only you can do', /\b(restart|reboot|approve|approval|sign off|decide|your (call|choice|decision)|(ask|tell|remind) (the )?(user|person|you)|you (need|should|must|have) to|review (it|this|them|the change))\b|\?\s*$/i],
]
/// why a task may not go on the list unasked, or null
export const risky = t => RISK.find(([, re]) => re.test(String(t ?? '')))?.[0] ?? null

// ---- the same task twice: shared words, cheaply
const STOP = new Set('the a an and or of to in on for with is are be it its this that you your i we my at by from as was were will can do does did not no so if then still yet also'.split(' '))
const bag = s => new Set((String(s ?? '').toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(w => w.length > 2 && !STOP.has(w)).map(w => w.replace(/(ing|ed|es|s)$/, '')))
export function alike(x, y) { const A = bag(x), B = bag(y); if (!A.size || !B.size) return false; let n = 0; for (const w of A) if (B.has(w)) n++; return n / (A.size + B.size - n) >= 0.5 || n >= 3 && n / Math.min(A.size, B.size) >= 0.8 }
/// the list with new tasks put at its end: none twice, none done lately, at most `cap`; the oldest added by a chat go first, never one you typed
export function merge(list, adds, { recent = [], cap = CAP } = {}) {
  const out = [...list], added = [], dropped = [], skipped = []
  for (const x of adds) { if (out.some(y => alike(y.text, x.text)) || recent.some(r => alike(r.text, x.text))) { skipped.push(x); continue }
    out.push(x); added.push(x)
    while (out.length > cap) { const i = out.findIndex(y => y.by && y !== x); if (i < 0) { out.splice(out.indexOf(x), 1); added.pop(); skipped.push(x); break } dropped.push(...out.splice(i, 1)) } }
  return { list: out, added, dropped, skipped }
}

// ---- a spare task's start, and its "already done" end
export const CHECK = 'First check whether this is still needed (look at the code, recent commits, notes). If it\'s already done or no longer relevant, say so in one line and stop.'
export function promptOf(x, s) {
  const when = x.from?.at ? new Date(x.from.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''
  const where = s?.kind === 'git' ? `You are working in a staging copy of the project: a git worktree at ${s.dir}, on its own branch ${s.branch}. Make your changes here and commit them on this branch. Never push, merge or change the real project at ${s.project}: the person moves this work there themselves once they have looked at it.`
    : s ? `You are working in a staging copy of the project at ${s.dir}. Make your changes here only. Never change the real project at ${s.project}: the person moves this work there themselves once they have looked at it.` : ''
  return CHECK + '\n\nThe task: ' + String(x.text).trim() + (x.from?.title ? `\n(Left over from the chat "${short(x.from.title, 80)}"${when ? ', ' + when : ''}.)` : '') + (where ? '\n\n' + where : '')
}
const DONE = /\b(already (done|fixed|in place|implemented|there|handled|covered|works?|working|exists?|present|addressed)|no longer (needed|relevant|applies|an issue|necessary)|not needed any ?more|isn'?t needed|nothing (left )?to do|was (fixed|done) (earlier|already|before))\b/i
/// the chat stopped at the check: one short line saying it is done or not needed
export const alreadyDone = t => { const s = String(t ?? '').trim(); return !!s && s.length <= 400 && s.split(/\n+/).length <= 3 && DONE.test(s) }

// ---- staging: a git worktree on its own branch, or a copy with each file's fingerprint
const run = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', windowsHide: true, timeout: 60e3, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const tryRun = (cwd, ...a) => { try { return { ok: true, out: run(cwd, ...a) } } catch (e) { return { ok: false, out: String(e.stdout ?? ''), err: String(e.stderr || e.message) } } }
const SKIP = /^(node_modules|\.git|\.venv|venv|__pycache__|dist|build|out|target|\.next|\.cache|\.parcel-cache|coverage|bin|obj|\$RECYCLE\.BIN|System Volume Information)$/i
const BIG = /\.(mp4|mov|mkv|avi|webm|wav|mp3|flac|aac|ogg|m4a|psd|blend\d?|zip|7z|rar|iso|exe|dll|msi|pdb|bin|dmg|img|vhdx?|safetensors|gguf|ckpt|pt|onnx)$/i, FILE_MAX = 25 << 20, ALL_MAX = 300 << 20, COUNT_MAX = 8000
const hashOf = f => { try { return crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') } catch { return null } }
function walk(root, fn, rel = '') { for (const d of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) { const r = path.join(rel, d.name); if (d.isDirectory()) { if (!SKIP.test(d.name)) walk(root, fn, r) } else if (d.isFile() && !BIG.test(d.name)) fn(r) } }
export const slug = t => (String(t ?? '').toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(w => !STOP.has(w)).slice(0, 5).join('-').slice(0, 36) || 'task'
const isDir = d => { try { return fs.statSync(d).isDirectory() } catch { return false } }
/// the project's last 50 commits: [{ h, t (ms), s }]. One call per project; each task is held against the commits made after it was added.
export const commits = root => { const r = tryRun(root, 'log', '-50', '--format=%h%x09%ct%x09%s'); return r.ok && r.out ? r.out.split('\n').map(l => { const [h, t, ...s] = l.split('\t'); return { h, t: +t * 1000, s: s.join('\t') } }) : [] }
const filesOf = root => { const r = tryRun(root, 'ls-files'); if (r.ok && r.out) return r.out.split('\n').slice(0, 60); const out = []; try { for (const d of fs.readdirSync(root, { withFileTypes: true })) { if (SKIP.test(d.name)) continue; out.push(d.name + (d.isDirectory() ? '/' : '')); if (d.isDirectory()) try { for (const e of fs.readdirSync(path.join(root, d.name)).slice(0, 8)) out.push(d.name + '/' + e) } catch {} if (out.length >= 60) break } } catch {} return out.slice(0, 60) }
/// what one project's audit call is shown: its tasks, its recent commit subjects and a short file list. Never file contents.
export const auditPrompt = g => `Project: ${base(g.root)}\n\nRecent commits, newest first:\n${(g.log ?? []).slice(0, 30).map(l => l.h + ' ' + short(l.s, 100)).join('\n') || '(none)'}\n\nSome of its files:\n${filesOf(g.root).join('\n') || '(none)'}\n\nSpare-time tasks:\n${g.items.map((x, i) => `${i + 1}. ${short(x.text, 220)}`).join('\n')}`
const nameOf = p => base(p).replace(/[^\w.-]+/g, '-').slice(0, 40) || 'project'
const who = dir => tryRun(dir, 'config', 'user.email').out ? [] : ['-c', 'user.name=Tiffany (spare time)', '-c', 'user.email=spare-time@workstation.local']
/// makes the staging copy for work meant for `cwd`. root: where staging copies live (data\spare).
export function stage(root, cwd, task, now = Date.now()) {
  const top = tryRun(cwd, 'rev-parse', '--show-toplevel'), head = top.ok ? tryRun(cwd, 'rev-parse', 'HEAD') : { ok: false }, project = path.resolve(top.ok ? top.out : cwd)
  const id = slug(task) + '-' + crypto.randomBytes(2).toString('hex'), dir = path.join(root, nameOf(project), id), sub = path.relative(project, path.resolve(cwd))
  fs.mkdirSync(path.dirname(dir), { recursive: true })
  if (top.ok && head.ok) { const branch = 'spare/' + id; run(project, 'worktree', 'add', '-b', branch, dir, head.out); return { kind: 'git', project, dir, cwd: path.join(dir, sub), branch, base: head.out, at: now } }
  const hashes = {}; let n = 0, bytes = 0
  walk(project, r => { const s = fs.statSync(path.join(project, r)); if (s.size > FILE_MAX) return; if (++n > COUNT_MAX || (bytes += s.size) > ALL_MAX) throw Error(`${base(project)} is too big to copy for a spare task. Make it a git project and it gets its own branch instead.`); hashes[r] = null })
  for (const r of Object.keys(hashes)) { const to = path.join(dir, r); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(project, r), to); hashes[r] = hashOf(to) }
  fs.mkdirSync(path.join(dir, sub), { recursive: true }); return { kind: 'copy', project, dir, cwd: path.join(dir, sub), hashes, at: now }
}
const lineDiff = (a, b) => { const A = String(a ?? '').split('\n'), B = String(b ?? '').split('\n'), m = new Map(); if (a == null) return { plus: b == null ? 0 : B.length, minus: 0 }; if (b == null) return { plus: 0, minus: A.length }
  for (const l of A) m.set(l, (m.get(l) ?? 0) + 1); let plus = 0; for (const l of B) { const k = m.get(l); if (k) m.set(l, k - 1); else plus++ } let minus = 0; for (const v of m.values()) minus += v; return { plus, minus } }
const read = f => { try { return fs.readFileSync(f, 'utf8') } catch { return null } }
/// what the task changed: [{ path, plus, minus, state: 'changed'|'new'|'gone' }]. In git, work it left uncommitted is committed on its branch first.
export function changes(s, task = 'spare-time task') {
  if (!fs.existsSync(s.dir)) return []
  if (s.kind === 'git') { if (tryRun(s.dir, 'status', '--porcelain').out) { run(s.dir, 'add', '-A'); tryRun(s.dir, ...who(s.dir), 'commit', '-q', '-m', 'Spare time: ' + short(task, 60)) }
    const r = tryRun(s.dir, 'diff', '--numstat', s.base, 'HEAD'); return (r.out ? r.out.split('\n') : []).map(l => { const [p, m, f] = l.split('\t'); return { path: f, plus: +p || 0, minus: +m || 0, state: 'changed' } }) }
  const out = [], seen = new Set()
  walk(s.dir, r => { seen.add(r); const h = hashOf(path.join(s.dir, r)); if (s.hashes[r] === h) return; out.push({ path: r, state: r in s.hashes ? 'changed' : 'new', ...lineDiff(read(path.join(s.project, r)), read(path.join(s.dir, r))) }) })
  for (const r of Object.keys(s.hashes)) if (!seen.has(r) && s.hashes[r] !== 'pushed') out.push({ path: r, state: 'gone', plus: 0, minus: 0 })
  return out
}
/// the changes as one text, for the file viewer
export function diffText(s, task) {
  if (s.kind === 'git') { changes(s, task); return tryRun(s.dir, 'diff', s.base, 'HEAD').out || 'No changes.' }
  return changes(s, task).map(f => { const a = f.state === 'new' ? null : read(path.join(s.project, f.path)), b = f.state === 'gone' ? null : read(path.join(s.dir, f.path)); const A = new Set((a ?? '').split('\n')), B = new Set((b ?? '').split('\n'))
    return `--- ${f.state === 'new' ? '/dev/null' : 'project/' + f.path}\n+++ ${f.state === 'gone' ? '/dev/null' : 'staging/' + f.path}\n` + (a ?? '').split('\n').filter(l => !B.has(l)).map(l => '-' + l).join('\n') + '\n' + (b ?? '').split('\n').filter(l => !A.has(l)).map(l => '+' + l).join('\n') }).join('\n\n') || 'No changes.'
}
/// throws the staging copy away. false: something still holds it (a chat closing), try again later.
export function unstage(s) {
  if (s.kind === 'git') { tryRun(s.project, 'worktree', 'remove', '--force', s.dir); if (fs.existsSync(s.dir)) try { fs.rmSync(s.dir, { recursive: true, force: true }) } catch { return false } tryRun(s.project, 'worktree', 'prune'); tryRun(s.project, 'branch', '-D', s.branch); return true }
  try { fs.rmSync(s.dir, { recursive: true, force: true }); return true } catch { return false }
}
/// puts the work into the real project. Git: merges its branch into the branch the project is on, never over uncommitted work and never by force.
/// Copy: each changed file goes back only where the project's file is still as it was when copied; one you changed meanwhile is a conflict and stays waiting.
/// { ok, why, conflicts, done: the staging copy is no longer needed }
export function push(s, task) {
  if (!fs.existsSync(s.project)) return { ok: false, why: 'The project folder is not there any more.' }
  if (s.kind === 'git') {
    changes(s, task); if (tryRun(s.project, 'status', '--porcelain', '--untracked-files=no').out) return { ok: false, why: `${base(s.project)} has changes that are not committed yet. Commit them or put them aside, then push again.` }
    const m = tryRun(s.project, ...who(s.project), 'merge', '--no-edit', s.branch); if (m.ok) return { ok: true, done: true, why: `Merged into ${base(s.project)}.` }
    const bad = tryRun(s.project, 'diff', '--name-only', '--diff-filter=U').out.split('\n').filter(Boolean); tryRun(s.project, 'merge', '--abort')
    return { ok: false, conflicts: bad, why: bad.length ? `It clashes with your project in ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ' and more' : ''}. It stays waiting.` : 'Git could not merge it: ' + short(m.err, 160) }
  }
  const conflicts = [], left = [], moved = []
  for (const f of changes(s, task)) { const orig = path.join(s.project, f.path), now = fs.existsSync(orig) ? hashOf(orig) : null
    if (f.state === 'gone') { left.push(f.path); continue } /* nothing is ever removed from your project by a push */
    if (f.state === 'new' ? now !== null : now !== s.hashes[f.path]) { conflicts.push(f.path); continue }
    fs.mkdirSync(path.dirname(orig), { recursive: true }); fs.copyFileSync(path.join(s.dir, f.path), orig); s.hashes[f.path] = hashOf(orig); moved.push(f.path) }
  if (conflicts.length) return { ok: false, conflicts, moved, why: `${moved.length} file${moved.length === 1 ? '' : 's'} moved in. You changed ${conflicts.slice(0, 3).join(', ')}${conflicts.length > 3 ? ' and more' : ''} meanwhile, so ${conflicts.length === 1 ? 'that one waits' : 'those wait'}.` }
  return { ok: true, done: true, moved, why: `${moved.length} file${moved.length === 1 ? '' : 's'} moved into ${base(s.project)}.` + (left.length ? ` ${left.length} the task removed ${left.length === 1 ? 'is' : 'are'} left in your project.` : '') }
}

// ---- the keeper. o: root, load, store, say, toast, now(), prefs(), setList(list), chats() -> the desktop's chats, chat(id), may(c) -> a chat whose report may add tasks,
///  refine(part, c) -> Promise of task strings (the local model or a small Claude), or null; send({ text, cwd, title }) -> new chat id or null; close(c) -> Promise once its process has gone; stop(c); show(file)
export function spareKeeper(o) {
  const now = () => o.now?.() ?? Date.now(), st = { ready: [], recent: [], gone: [], trash: [], today: {}, ...o.load?.('spare.json', {}) }
  const save = () => o.store?.('spare.json', st), day = () => { const d = new Date(now()).toLocaleDateString('sv'); if (st.today.day !== d) st.today = { day: d, added: 0, done: 0, dropped: 0 }; return st.today }
  const auto = () => o.prefs()?.spareAuto !== false, list = () => (o.prefs()?.spare ?? []).filter(x => x?.text)
  const gone = (x, how, why) => { st.gone = [...st.gone.filter(g => now() - g.at < 10 * 60e3), { key: x.key, task: short(x.task ?? x.text, 120), how, at: now(), ...(why ? { why: short(why, 160) } : {}) }].slice(-20) }
  const remember = (text, how) => { st.recent = [...st.recent.filter(r => now() - r.at < 14 * DAY), { text: short(text, 220), how, at: now() }].slice(-80) }
  const running = () => [...o.chats()].filter(c => c.spare && c.spareStage && !c.spareEnded)
  function view() { day(); const t = now()
    return { t: 'spare.state', auto: auto(), auditing, today: { ...st.today }, queued: list().map(x => ({ key: x.key, text: x.text, by: x.by, from: x.from, cwd: x.cwd })),
      running: running().map(c => ({ key: c.spareItem?.key ?? c.spare, id: c.id, title: c.title, project: base(c.spareStage.project), busy: !!c.busy })),
      ready: st.ready.map(r => ({ key: r.key, id: r.id, task: r.task, project: base(r.stage.project), kind: r.stage.kind, summary: r.summary, files: r.files.slice(0, 40), plus: r.files.reduce((a, f) => a + f.plus, 0), minus: r.files.reduce((a, f) => a + f.minus, 0), at: r.at, why: r.why })),
      gone: st.gone.filter(g => t - g.at < 2 * 60e3) } }
  const tell = () => { o.say(view()); return view() }
  function tidy() { st.trash = st.trash.filter(s => !unstage(s)) }
  const last = c => { const i = c.items ?? [], u = i.findLastIndex(x => x.k === 'user'); return i.slice(u + 1).findLast(x => x.k === 'text')?.text ?? '' }
  // ---- adding, from a finished turn's own last message
  let chain = Promise.resolve()
  function heard(c, text, from = c) {
    if (!auto() || !o.may(c)) return chain; const gen = (c.spareItem?.gen ?? 0) + 1, f = leftovers(text); if (!f.items.length || gen > GEN) return chain /* nothing said to be left: nothing more is done, no model is asked */
    const cwd = c.spareStage ? path.join(c.spareStage.project, path.relative(c.spareStage.dir, c.cwd)) : c.cwd
    return chain = chain.then(async () => {
      let found = f.items; try { const r = await o.refine?.(f.part, c); if (Array.isArray(r)) found = r } catch {} /* no model: the lines under those headings, as they are */
      const adds = found.map(t => short(plain(t), 220)).filter(t => t.split(' ').length >= 3 && !risky(t)).slice(0, 6).map(t => ({ key: crypto.randomUUID(), text: t, cwd, by: 'tiffany', from: { title: short(from.title ?? 'a chat', 80), at: now() }, gen, at: now() }))
      if (!adds.length || !auto()) return; const m = merge(list(), adds, { recent: st.recent }); if (!m.added.length) return
      day().added += m.added.length; st.today.dropped += m.dropped.length; for (const x of m.dropped) gone({ ...x, task: x.text }, 'dropped'); o.setList(m.list); save(); tell()
    }).catch(e => console.error('spare', e.message))
  }
  // ---- doing
  function start(x) {
    let s; try { s = stage(o.root, x.cwd, x.text, now()) } catch (e) { o.toast?.('Spare time: ' + short(e.message, 200)); return null }
    const id = o.send({ text: promptOf(x, s), cwd: s.cwd, title: short(x.text, 60) }); if (!id) { unstage(s); return null }
    const c = o.chat(id); if (c) Object.assign(c, { spare: x.key || true, spareItem: { ...x }, spareStage: s }); remember(x.text, 'started'); save(); tell(); return id
  }
  /// a spare chat finished a turn: the first time, it is ready to push, or done at the check
  function ended(c) {
    const s = c.spareStage, text = last(c); if (!s) return
    if (c.spareDrop) { c.spareEnded = true; drop(c); return }
    const files = changes(s, c.spareItem?.text), r = st.ready.find(r => r.id === c.id)
    if (r) { r.files = files; r.summary = short(text, 240); save(); return tell() }
    if (c.spareEnded) return; c.spareEnded = true; day().done++
    if (alreadyDone(text) && !files.length) { gone({ key: c.spareItem?.key, task: c.spareItem?.text }, 'already'); remember(c.spareItem?.text, 'already'); later(s, c); save(); return tell() }
    st.ready.push({ key: c.spareItem?.key ?? c.id, id: c.id, task: c.spareItem?.text ?? c.title, stage: s, summary: short(text, 240), files, at: now() }); save(); tell()
    o.toast?.('Spare time: ready to push, ' + short(c.spareItem?.text ?? c.title, 60))
  }
  /// a staging copy goes once nothing holds it any more (its chat's process can still have it open)
  function later(s, c) { Promise.resolve(c ? o.close?.(c) : null).catch(() => {}).then(() => { if (!unstage(s)) { st.trash.push(s); save() } }) }
  function drop(c) { const s = c.spareStage, key = c.spareItem?.key ?? c.spare; st.ready = st.ready.filter(r => r.id !== c.id); gone({ key, task: c.spareItem?.text ?? c.title }, 'discarded'); st.today.dropped++; later(s, c); save(); tell() }
  const find = key => st.ready.find(r => r.key === key)
  // ---- the audit, once each time the pace keeper is switched on, before any spare task may start. It never edits a project and never starts a task.
  // First the free checks: near-twins merged, gone folders, tasks a later spare task already did, tasks a commit since then names. Then one model call per project, never per task.
  let auditing = false
  async function audit() {
    if (auditing) return null; auditing = true; tell()
    try {
      const snap = list(), dropped = new Map(), keep = [], at = x => x.at ?? x.from?.at ?? null
      const finished = [...st.recent.filter(r => r.how === 'pushed' || r.how === 'already'), ...st.ready.map(r => ({ text: r.task, at: r.at }))]
      for (const x of snap) {
        if (!x.cwd || !isDir(x.cwd)) { dropped.set(x.key, 'its folder is gone'); continue }
        const twin = keep.find(y => alike(y.text, x.text)); if (twin) { if (twin.by && !x.by) { keep.splice(keep.indexOf(twin), 1, x); dropped.set(twin.key, 'the same as "' + short(x.text, 60) + '"') } else dropped.set(x.key, 'the same as "' + short(twin.text, 60) + '"'); continue } /* yours is the one kept */
        const did = finished.find(r => alike(r.text, x.text) && (at(x) == null || r.at >= at(x))); if (did) { dropped.set(x.key, 'a spare task already did it'); continue }
        keep.push(x) }
      const groups = new Map(); for (const x of keep) { const top = tryRun(x.cwd, 'rev-parse', '--show-toplevel'), root = path.resolve(top.ok ? top.out : x.cwd); if (!groups.has(root)) groups.set(root, { root, git: top.ok, items: [] }); groups.get(root).items.push(x) }
      for (const g of groups.values()) { g.log = g.git ? commits(g.root) : []
        for (const x of [...g.items]) { if (at(x) == null) continue; const c = g.log.find(l => l.t >= at(x) && alike(l.s, x.text)); if (c) { dropped.set(x.key, `done in commit ${c.h}: ${short(c.s, 80)}`); g.items.splice(g.items.indexOf(x), 1) } } }
      const verdict = new Map()
      for (const g of groups.values()) { if (!g.items.length || !o.batch) continue
        try { const r = await o.batch(auditPrompt(g), auditIn(g.items.length), base(g.root)); g.items.forEach((x, i) => { if (r[i + 1]) verdict.set(x.key, { state: r[i + 1], why: r.why?.[i + 1], rank: r.rank?.[i + 1] }) }) } catch {} /* no model: the free checks are all it does */ }
      for (const [k, v] of verdict) if (v.state === 'done') dropped.set(k, 'already done' + (v.why ? ': ' + v.why : ''))
      const cur = list(), inSnap = new Set(snap.map(x => x.key)), pos = new Map(cur.map((x, i) => [x.key, i]))
      const score = x => { const v = verdict.get(x.key); return !inSnap.has(x.key) ? 300 : v?.state === 'needed' ? Math.min(99, +v.rank || 50) : 100 }
      const out = cur.filter(x => !dropped.has(x.key)).sort((a, b) => !!a.by - !!b.by || score(a) - score(b) || pos.get(a.key) - pos.get(b.key)) /* yours above those added by chats, then by value */
      let n = 0; for (const x of cur) if (dropped.has(x.key)) { n++; gone({ key: x.key, task: x.text }, 'dropped', dropped.get(x.key)) }
      day().dropped += n; o.setList(out); save(); if (n) o.toast?.(`Spare-time list checked: ${n} dropped (${[...new Set(cur.filter(x => dropped.has(x.key)).map(x => dropped.get(x.key).split(':')[0]))].slice(0, 2).join('; ')}), ${out.length} kept.`)
      return { kept: out.map(x => x.key), dropped: Object.fromEntries([...dropped].filter(([k]) => pos.has(k))), asked: [...groups.values()].filter(g => g.items.length).length }
    } finally { auditing = false; tell(); o.audited?.() }
  }
  return { heard, start, ended, view, tell, tidy, last, running, audit, auditing: () => auditing,
    /// prefs before and after a change: the pace keeper switched on (also the very first time) means one audit
    switched(before, after) { return before?.paceKeeper !== true && after?.paceKeeper === true ? audit() : null },
    /// a finished turn of any of the desktop's chats
    turn(c) { if (c.spareStage) ended(c); return heard(c, last(c)) },
    async push(key) { const r = find(key); if (!r) return { ok: false, why: 'That is not waiting any more.' }; const c = o.chat(r.id)
      const p = push(r.stage, r.task); o.toast?.(p.why); if (!p.done) { r.why = p.why; if (r.stage.kind === 'copy') r.files = changes(r.stage, r.task); save(); tell(); return p }
      st.ready = st.ready.filter(x => x !== r); gone({ key, task: r.task }, 'pushed'); remember(r.task, 'pushed'); later(r.stage, c); save(); tell(); return p },
    /// Remove: queued, it leaves the list; running, it is stopped; ready, its staging copy is thrown away. Nothing reaches the project.
    discard(key) { const r = find(key), c = r ? o.chat(r.id) : running().find(c => (c.spareItem?.key ?? c.spare) === key)
      if (r && !c) { st.ready = st.ready.filter(x => x !== r); gone({ key, task: r.task }, 'discarded'); st.today.dropped++; later(r.stage); save(); return tell() }
      if (c) { if (c.busy) { c.spareDrop = true; o.stop?.(c); return tell() } c.spareEnded = true; drop(c); return tell() }
      const q = list(); if (q.some(x => x.key === key)) { o.setList(q.filter(x => x.key !== key)); return tell() } return tell() },
    view_changes(key) { const r = find(key); if (!r) return null; const f = path.join(o.root, '_changes', r.key.replace(/[^\w-]/g, '') + '.diff'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, diffText(r.stage, r.task)); o.show?.(f, r.id); return f },
  }
}
// ---- for the model that turns those few lines into tasks: the local one when it has earned it and the PC has room, else a small Claude
export const ASK = 'You read the part of a report where an AI coding assistant says what it left undone. List that leftover work as tasks another AI can do on its own, on this PC, without the person: bugs not fixed, features not built, checks not run. Each task is one short instruction of at most 25 words, starting with a verb, that makes sense without the report. Leave out anything that needs the person (restarting, reviewing, deciding, signing in, approving), and anything about buying, paying, sending, posting, publishing, pushing, deleting data, passwords or installing software. Reply with only a JSON array of strings, at most 5. Reply [] if nothing is left.'
/// the answer's shape: a JSON list of strings, maybe empty
export const tasksIn = t => { const a = JSON.parse(String(t ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[^\[]*/, '').replace(/[^\]]*$/, '')); if (!Array.isArray(a) || !a.every(x => typeof x === 'string')) throw Error('not a list of tasks'); return a.map(x => x.trim()).filter(Boolean).slice(0, 5) }
// ---- the audit's one call per project
export const AUDIT_ASK = 'You check a person\'s list of spare-time tasks for one project against what the project shows. For each numbered task decide: "needed" (still to do), "done" (the commits or files show it is already done) or "unclear". Give a one-line reason. Rank the needed tasks by how much they are worth doing, 1 being the most. Reply with only a JSON array with one object per task: {"n": number, "state": "needed" | "done" | "unclear", "why": "one line", "rank": number or null}.'
/// the answer's shape: { 1: 'needed', 2: 'done', ... }, with its reasons and ranks beside it (kept out of the comparison the router makes)
export const auditIn = count => t => { const a = JSON.parse(String(t ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[^\[]*/, '').replace(/[^\]]*$/, '')); if (!Array.isArray(a)) throw Error('not a list')
  const out = {}, why = {}, rank = {}; for (const x of a) { const n = +x?.n, v = String(x?.state ?? '').toLowerCase(); if (!(n >= 1 && n <= count) || !['needed', 'done', 'unclear'].includes(v)) continue; out[n] = v; why[n] = short(x.why, 160); if (v === 'needed' && +x.rank > 0) rank[n] = +x.rank }
  if (!Object.keys(out).length) throw Error('no verdicts'); Object.defineProperty(out, 'why', { value: why }); Object.defineProperty(out, 'rank', { value: rank }); return out }
