// Fresh chat: when a chat has grown long (its memory nearly full, summed up already, slow and costly), it carries on in a new chat that starts
// from a short handoff note. Claude writes the note from inside the old chat, on the side (side_question), so the old chat's own history stays as
// it was; when that cannot be done, the note is put together from what the chat shows. The note goes in the shared brain (raw/), with obvious
// secrets taken out, or in the app's data folder when the brain is off. The old chat stays and the two link to each other. Nothing is deleted.
// As a last resort the new chat may ask the old one one specific question (ask_previous_chat), on the side as well, at most once a turn and three times in all.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'

/// the note the engine puts in a chat when Claude Code summed it up (compact_boundary)
export const SUMMED = /summed up the earlier part/i
export const HEAD = { no: 'Not needed yet', soon: 'Worth it soon', yes: 'Recommended' }
/// turns that make a chat long even while its memory has room
export const MANY = 60
/// questions the new chat may ask the old one: in one turn, and in all
export const PER_TURN = 1, PER_CHAT = 3
const times = n => n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times'
const short = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }

// ---- is it needed yet?
/// how many times this chat was summed up to make room: counted as it happens, or from the notes it left
export const summedOf = c => Math.max(+c?.summed || 0, (c?.items ?? []).filter(i => i?.k === 'note' && SUMMED.test(i.text ?? '')).length)
/// how full its memory was after the last answer, 0 to 100, or null when not known
export const pctOf = c => { const u = c?.use; return u && u.of > 0 && u.n >= 0 ? Math.min(100, Math.round(u.n / u.of * 100)) : null }
/// yes: 70% full or more, summed up twice, or summed up once and half full again. soon: half full, or very many turns. no: anything else.
export function advice(c) {
  const pct = pctOf(c), s = summedOf(c), turns = +c?.turns || 0, full = pct == null ? '' : pct + '% full'; let level = 'no', why = ''
  if (s >= 2) { level = 'yes'; why = `summarised ${times(s)}, so replies are slower and cost more` }
  else if (s === 1 && pct >= 50) { level = 'yes'; why = `summarised once and ${full} again` }
  else if (pct >= 70) { level = 'yes'; why = `${full}, so it will soon summarise and lose detail` }
  else if (pct >= 50) { level = 'soon'; why = full }
  else if (turns >= MANY) { level = 'soon'; why = `${turns} turns long` }
  else why = [full, s === 1 ? 'summarised once' : ''].filter(Boolean).join(', ')
  return { level, head: HEAD[level], why: HEAD[level] + (why ? ' · ' + why : ''), pct, summed: s, turns }
}

// ---- secrets never reach the note: keys, tokens, passwords and card-like numbers become [removed]
const GONE = '[removed]'
const luhn = d => { let s = 0; for (let i = 0; i < d.length; i++) { let x = +d[d.length - 1 - i]; if (i % 2) { x *= 2; if (x > 9) x -= 9 } s += x } return s % 10 === 0 }
const KEYS = [/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g, /\bsk-ant-[A-Za-z0-9_-]{8,}/g, /\bsk-(?:proj-|live-|test-|svcacct-)?[A-Za-z0-9_-]{16,}/g, /\b[sr]k_(?:live|test)_[A-Za-z0-9]{8,}/g, /\bgh[pousr]_[A-Za-z0-9]{20,}/g, /\bgithub_pat_[A-Za-z0-9_]{20,}/g, /\bglpat-[A-Za-z0-9_-]{16,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, /\bAIza[0-9A-Za-z_-]{30,}/g, /\bxox[abposr]-[A-Za-z0-9-]{10,}/g, /\bhf_[A-Za-z0-9]{20,}/g, /\bnpm_[A-Za-z0-9]{30,}/g, /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g]
const LABEL = /(\b[A-Za-z0-9_.-]*?(password|passwd|passphrase|pwd|secret|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret|auth[_-]?token|access[_-]?token|refresh[_-]?token|token)\b["']?\s*[:=]\s*)(?:"([^"\n]+)"|'([^'\n]+)'|([^\s"'`,;]+))/gi
/// the text with obvious secrets taken out
export function scrub(t) {
  t = String(t ?? ''); for (const r of KEYS) t = t.replace(r, GONE)
  t = t.replace(/\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{12,}/g, '$1 ' + GONE).replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi, '$1' + GONE + '@')
  t = t.replace(LABEL, (m, a, word, d, s1, bare) => { const v = d ?? s1 ?? bare, q = d != null ? '"' : s1 != null ? "'" : '', soft = /^(password|passwd|passphrase|pwd|secret|private[_-]?key|client[_-]?secret)$/i.test(word); return v === GONE || v.length < 3 || !soft && !(v.length >= 20 || v.length >= 8 && /\d/.test(v)) ? m : a + q + GONE + q })
  t = t.replace(/\b(password|passcode|passphrase|pin)(\s+(?:is|was)\s+)(["']?)([^\s"'`,;]{3,}?)\3(?=[\s,;.!?]|$)/gi, (m, a, b, q) => a + b + q + GONE + q)
  return t.replace(/(?<![\w-])(?:\d[ -]?){12,18}\d(?![\w-])/g, m => { const d = m.replace(/\D/g, ''); return d.length >= 13 && d.length <= 19 && (luhn(d) || /^\d{4}([ -])\d{4}\1\d{4}\1\d{4}$/.test(m)) ? GONE : m })
}

// ---- names
/// a chat's next title: "Fix the layout · 2", then · 3, never one that is taken
export function nextTitle(title, taken = []) { const t = String(title || 'Conversation').replace(/\s+/g, ' ').trim() || 'Conversation', m = / · (\d+)$/.exec(t), base = (m ? t.slice(0, m.index) : t).slice(0, 70), have = new Set([...taken].map(String)); let n = m ? +m[1] + 1 : 2; while (have.has(`${base} · ${n}`)) n++; return `${base} · ${n}` }
export const slug = s => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'chat'
/// the project a chat is in: its folder's name, or "general" for the home folder or a whole drive
export const projectOf = (cwd, home = os.homedir()) => { const p = path.win32.resolve(String(cwd || home)), b = path.win32.basename(p); return !b || p.toLowerCase() === path.win32.resolve(home).toLowerCase() ? 'general' : b }
/// writes the note as <date>-<project>-handoff.md in dir, or -2, -3 when that is taken; never over another note
export function writeNote(dir, text, { date, project }) { fs.mkdirSync(dir, { recursive: true }); const b = `${date}-${slug(project)}-handoff`; for (let n = 1; n < 1000; n++) { const f = path.join(dir, b + (n > 1 ? '-' + n : '') + '.md'); try { fs.writeFileSync(f, text, { flag: 'wx' }); return f } catch (e) { if (e.code !== 'EEXIST') throw e } } throw Error('There are too many handoff notes for today.') }
export const dayOf = t => new Date(t).toLocaleDateString('sv')

// ---- the note
/// what the old chat's own Claude is asked, on the side
export const ASK = `Write a handoff note so a brand-new chat can carry on exactly where this conversation stops. The new chat sees nothing of this one, only your note.
Plain Markdown, short and skimmable, at most about 350 words. Use these headings in this order, and leave out any that would be empty:
## Goal
## Done
## In progress
## Decisions and preferences (what the person said they want or decided, in their words where it matters)
## Files touched (full paths)
## Open questions
## Next steps (numbered, the very next one first)
Facts only: no greeting, no sign-off, no heading above these. Never include passwords, keys, tokens or other secrets.`
/// what a small model is asked when the note is put together from the chat's record
export const TIDY = 'Turn the notes below about a chat into a handoff note, so a new chat can carry on where it stopped. Plain Markdown, at most about 300 words, with these headings in this order, leaving out any that would be empty: ## Goal, ## Done, ## In progress, ## Decisions and preferences, ## Files touched, ## Open questions, ## Next steps. Use only what the notes say and invent nothing. No heading above these. Never include passwords, keys or other secrets.'
/// a tidied note in the right shape, or it throws
export const tidyCheck = t => { const s = String(t ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(); if (s.length < 60 || s.length > 8000 || !/^## Goal\b/m.test(s) || (s.match(/^## /gm) ?? []).length < 2 || /<\/?notes>/.test(s)) throw Error('not a handoff note'); return s }
/// the note put together from what the chat shows: its goal, its checklist, the files it changed, what you said and its last reply
export function fromRecord(c) {
  const items = c.items ?? [], said = items.filter(i => i.k === 'user' && !i.hand && i.text), last = items.findLast(i => i.k === 'text' && i.text), todo = c.todo ?? [], files = new Map()
  for (const i of items) if (i.k === 'tool' && i.file && i.state === 'ok') { const f = files.get(i.file) ?? { p: 0, m: 0 }; f.p += +i.plus || 0; f.m += +i.minus || 0; files.set(i.file, f) }
  const part = (h, l) => l.length ? ['', '## ' + h, '', ...l] : [], of = s => todo.filter(x => x.s === s).map(x => '- ' + short(x.t, 160))
  return ['## Goal', '', said[0] ? short(said[0].text, 400) : short(c.title, 120), ...part('Done', of('done')), ...part('In progress', of('on')), ...part('Still to do', of('todo')), ...part('Files touched', [...files].slice(0, 30).map(([f, v]) => `- ${f} (+${v.p} −${v.m})`)),
    ...part('What you said', said.length > 1 ? said.slice(-8).map(i => '- ' + short(i.text, 240)) : []), ...part('Last reply', last ? [short(last.text, 900)] : [])].join('\n')
}
const WAY = { claude: 'by Claude, from inside that chat', tidy: 'from the chat’s record, tidied by a small model', record: 'from the chat’s record' }
/// the whole note: where it is from (the link back to the old chat), your note, and the body; secrets taken out
export function compose({ c, body, by = 'record', note = '', newTitle, at = Date.now(), home }) {
  const d = new Date(at), when = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const b = String(body ?? '').replace(/^\s*#\s[^\n]*\n+/, '').trim()
  return scrub([`# Handoff: ${short(c.title, 90)}`, '', `- Project: ${projectOf(c.cwd, home)} (${c.cwd})`, `- Carried on from the desktop chat “${short(c.title, 90)}”, ${when}`, ...(newTitle ? [`- Continues in the chat “${short(newTitle, 90)}”`] : []), `- Written ${WAY[by] ?? WAY.record}`, ...(note ? ['', '## From you', '', note] : []), '', b, ''].join('\n'))
}
const CLAUSE = '(As a last resort, the earlier chat can be asked about a missing detail.)'
/// the new chat's first message. With the brain, it points at the note; without, the note goes in the message, as Claude may not read the data folder.
export const firstMessage = ({ path: p, brain, note, text, ask }) => brain
  ? `We're carrying on from an earlier chat. Read the handoff note at ${p} (and the brain's wiki/index.md if it helps), then tell me in two lines where we are and what's next.` + (ask ? ' ' + CLAUSE : '') + (note ? `\n\nA note from me: ${note}` : '')
  : `We're carrying on from an earlier chat. Here is the handoff note (a copy is saved at ${p}). Read it, then tell me in two lines where we are and what's next.` + (ask ? ' ' + CLAUSE : '') + `\n\n${text}`

// ---- tokens roll over: the new chat's totals carry on from the old one's, kept apart from its own, so nothing is counted twice anywhere
/// what the old chat spent itself (own: { out, read, usd } from Claude's records) plus what it had carried in. Its memory (the context meter) never rolls over.
export function carryOf(c, own) { const was = c?.carried, k = ['out', 'read', 'usd'].map(x => (+was?.[x] || 0) + (+own?.[x] || 0)); if (!k.some(v => v > 0)) return undefined
  return { out: Math.round(k[0]), read: Math.round(k[1]), usd: Math.round(k[2] * 1e4) / 1e4, from: c.id, title: c.title, chats: (+was?.chats || 0) + 1 } }

// ---- the last resort: the new chat asks the old one
export const ASK_TOOL = { type: 'function', function: { name: 'ask_previous_chat', description: 'Asks the earlier chat this one was carried on from one specific question, and gives back its answer. Costly, and a last resort: the earlier chat re-reads its whole long history to answer, about as much as a full message there. Use it only after checking the handoff note, the files, the brain notes and this chat so far, and only for a specific fact that blocks progress and is written down nowhere else. Never use it to confirm or double-check, never for general context or a summary, and never to save effort. At most one question per turn and three in all; after that, ask the person instead.', parameters: { type: 'object', properties: { question: { type: 'string', description: 'One specific question about a missing fact, with enough context to answer it on its own' } }, required: ['question'] } } }
export const REFUSE = {
  none: 'There is no earlier chat to ask: this chat was not carried on from another. Ask the person instead.',
  turn: 'You have already asked the earlier chat once this turn, the most allowed. Ask the person instead.',
  all: `The earlier chat has been asked ${PER_CHAT} times already, the most for this chat. Ask the person instead.`,
  gone: 'The earlier chat is no longer on this desktop, so it cannot be asked. Ask the person instead.',
  cannot: 'The earlier chat cannot answer questions: it was not led by Claude, or it has no saved session. Ask the person instead.',
  folder: 'The earlier chat’s folder is gone, so it cannot be woken to answer. Ask the person instead.',
  empty: 'Say what you want to know, as one specific question.',
}

/// o: chats (Map), ctl(c, subtype, x, ms) -> Promise (asks the Claude behind a chat, waking it first), askable(c) -> it can be asked on the side,
///    tidy(prompt, c, check) -> Promise of text (a small model, through the router), brain() -> the brain folder when it is on, else null, data (the app's folder),
///    put, fix, meta, say, toast, send(o) (chat.send; o.hand marks the handoff message), open(c) (puts it on the screen), gone(c) (takes it off the screen),
///    moveQueue(c) -> Promise of [{ text, pics, had }] (what still waits in its queue, taken out), by(c) -> the model to start the new chat with, or undefined,
///    spent(c) -> what it spent by Claude's records ({ out, read, usd }) or null, now, ms, home
export function handoff(o) {
  const waiting = new Map(), going = new Set(), kept = new Map(), now = o.now ?? Date.now, ms = o.ms ?? 120e3
  const step = (id, s, x = {}) => o.say({ t: 'chat.fresh', id, step: s, ...x }), fail = (at, why) => Object.assign(Error(why), { at })
  /// a chat of your own on the desktop: not one watched in the Claude app, Tiffany's voice, a studio's or a spare-time task
  const may = c => !!c && !c.see && !c.voice && !c.studio && !c.spare
  const view = c => may(c) ? { ...advice(c), after: waiting.has(c.id) || undefined, going: going.has(c.id) || undefined } : undefined
  const titles = () => [...o.chats.values()].map(c => c.title)
  const here = c => { try { return !!c.cwd && fs.statSync(c.cwd).isDirectory() } catch { return false } } /* its Claude starts in its folder: gone, it cannot be woken to answer */
  const clip = t => String(t ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 2000)
  const back = (c, moved) => { for (const m of moved ?? []) o.say({ t: 'chat.takeback', id: c.id, text: m.text, pics: m.pics ?? [], had: m.had ?? 0 }) } /* to the old chat's box: nothing is lost */
  function brainAt() { const d = o.brain?.(); if (!d) return { dir: null, why: 'The brain is off, so the note was saved in the app’s data folder.' }; try { if (fs.statSync(d).isDirectory()) return { dir: d } } catch {} return { dir: null, why: 'The brain folder could not be reached, so the note was saved in the app’s data folder.' } }

  // ---- the note: from inside the chat if its Claude can answer on the side, else from its record (tidied by a small model when one can)
  async function write(c) {
    let why = ''
    if (o.askable(c) && here(c)) try { const r = await o.ctl(c, 'side_question', { question: ASK, history: [] }, ms), t = String(r?.response ?? '').trim(); if (t.length >= 40) return { body: t.slice(0, 12000), by: 'claude' }; why = 'Claude gave no note.' } catch (e) { why = String(e.message) }
    else why = here(c) ? 'Claude could not be asked on the side here.' : 'Its folder is gone, so Claude could not be woken to answer.'
    const raw = fromRecord(c); if (o.tidy) try { return { body: tidyCheck(await o.tidy(TIDY + `\n\n<notes>\n${raw}\n</notes>`, c, tidyCheck)), by: 'tidy', why } } catch {}
    return { body: raw, by: 'record', why }
  }
  async function run(c, note = '', moved = []) {
    const id = c.id; going.add(id); o.meta(c)
    try {
      let k = kept.get(id); if (k && (k.note !== note || !fs.existsSync(k.file) || now() - k.at > 30 * 60e3)) { kept.delete(id); k = null } /* Try again after a later step failed: the note already saved is used */
      if (!k) {
        step(id, 'write'); const w = await write(c), b = brainAt(); if (!o.chats.has(id)) throw fail('write', 'This chat was removed.')
        step(id, 'save', { brain: !!b.dir }); const title = nextTitle(c.title, titles()), text = compose({ c, body: w.body, by: w.by, note, newTitle: title, at: now(), home: o.home }), meta = { date: dayOf(now()), project: projectOf(c.cwd, o.home) }
        let file = null, brain = !!b.dir, where = b.why
        if (b.dir) try { file = writeNote(path.join(b.dir, 'raw'), text, meta) } catch (e) { brain = false; where = 'The brain folder could not be written to, so the note was saved in the app’s data folder.' }
        if (!file) try { file = writeNote(path.join(o.data, 'handoffs'), text, meta) } catch (e) { throw fail('save', 'The note could not be saved: ' + short(e.code === 'EACCES' || e.code === 'EPERM' ? 'Windows did not allow it.' : e.message, 200)) }
        k = { note, file, text, brain, where, by: w.by, why: w.why, at: now() }; kept.set(id, k)
      }
      step(id, 'open', { path: k.file, brain: k.brain })
      if (!c.cwd || !fs.existsSync(c.cwd)) throw fail('open', 'The folder this chat works in is not there any more: ' + c.cwd)
      moved.push(...await o.moveQueue(c))
      const n = { id: crypto.randomUUID(), title: nextTitle(c.title, titles()), cwd: c.cwd, mode: c.mode, effort: c.effort, chosen: c.chosen, items: [], at: now(), prev: { id: c.id, title: c.title }, carried: carryOf(c, o.spent?.(c)) /* its totals carry on; its memory starts empty */ }
      o.chats.set(n.id, n); o.put(n, { k: 'note', text: 'Carried on from ' + c.title, from: c.id })
      const ask = o.askable(c), text = firstMessage({ path: k.file, brain: k.brain, note, text: k.text, ask }), by = o.by?.(c)
      o.send({ id: n.id, text, by, hand: { path: k.file, brain: k.brain, from: c.id, title: c.title, by: k.by, ...(note ? { note } : {}) } })
      if (!n.items.some(i => i.hand)) { o.chats.delete(n.id); o.gone?.(n); throw fail('open', 'The new chat could not start: no AI is ready yet. Try again in a moment.') }
      c.next = { id: n.id, title: n.title }; o.put(c, { k: 'note', text: 'Continued in ' + n.title, to: n.id }); kept.delete(id); going.delete(id); o.meta(c); o.open(n)
      step(id, 'done', { to: n.id, title: n.title, path: k.file, brain: k.brain, where: k.brain ? undefined : k.where, by: k.by, moved }); moved = []
    } catch (e) { back(c, moved); step(id, 'bad', { at: e.at ?? 'write', why: short(e.message, 300) }) } finally { going.delete(id); o.meta(c) }
  }
  // ---- now, or once this reply ends: Claude is never interrupted. What waits in its queue moves with it at once, so the old chat starts nothing new.
  async function start({ id, note, after }) {
    const c = o.chats.get(id); if (!may(c) || going.has(id) || waiting.has(id)) return
    if (!c.items.some(i => i.k === 'user')) return step(id, 'bad', { at: 'write', why: 'Say something here first. There is nothing to carry over yet.' })
    note = clip(note)
    if (c.busy) { const w = { note, moved: [] }; waiting.set(id, w); o.meta(c); step(id, 'after'); const got = await o.moveQueue(c); if (waiting.get(id) === w || going.has(id)) w.moved.push(...got); else back(c, got); return }
    run(c, note)
  }
  /// a turn ended: a chat waiting for it moves now. Stopped by you, it stays and nothing moves.
  function turned(c, stopped) { named(c); const w = waiting.get(c?.id); if (!w || c.busy) return; waiting.delete(c.id); if (stopped) { back(c, w.moved); step(c.id, 'off', { why: 'You stopped Claude, so nothing moved yet.' }); o.meta(c); return } run(c, w.note, w.moved) }
  /// a new chat's Claude session takes its title once its first answer is in, as Rename does: its record, and so its own token count, stay apart from other fresh chats begun with the same words
  function named(c) { if (!c?.prev || c.titled || !c.session || c.busy || !o.askable(c)) return; c.titled = true; o.ctl(c, 'rename_session', { title: c.title }, 20000).catch(() => {}) }
  function cancel({ id }) { const c = o.chats.get(id), w = waiting.get(id); if (!w) return; waiting.delete(id); back(c, w.moved); step(id, 'off', { why: '' }); if (c) o.meta(c) }
  /// a message for a chat that is moving goes back to its box (it moves with it) instead of starting something the move would leave behind
  function hold(id, text, pics) { if (!waiting.has(id) && !going.has(id)) return false; o.say({ t: 'chat.takeback', id, text: String(text ?? ''), pics: Array.isArray(pics) ? pics : [], had: Array.isArray(pics) ? pics.length : 0 }); o.toast(waiting.has(id) ? 'This chat moves to a fresh one when this reply ends. Your message is back in the box and goes with it.' : 'This chat is moving to a fresh one. Your message is back in the box and goes with it.'); return true }

  // ---- ask_previous_chat: one question to the old chat's Claude, on the side, so its history never changes. Shown in both chats.
  async function asked(n, q) {
    const question = clip(q?.question).slice(0, 1500); if (!n?.prev) return { bad: true, text: REFUSE.none }; if (!question) return { bad: true, text: REFUSE.empty }
    const c = o.chats.get(n.prev.id); if (!c) return { bad: true, text: REFUSE.gone }; if (!o.askable(c)) return { bad: true, text: REFUSE.cannot }; if (!here(c)) return { bad: true, text: REFUSE.folder }
    const a = n.asked ??= { all: 0 }, turn = +n.turns || 0; if (a.all >= PER_CHAT) return { bad: true, text: REFUSE.all }; if (a.turn === turn && a.n >= PER_TURN) return { bad: true, text: REFUSE.turn }
    if (a.turn !== turn) { a.turn = turn; a.n = 0 } a.n++; a.all++; o.save?.()
    const i = o.put(n, { k: 'tool', id: 'askold-' + crypto.randomUUID().slice(0, 8), name: 'AskOld', sum: short(question, 180), q: question, state: 'run' }); o.put(c, { k: 'note', text: 'The new chat asked: ' + short(question, 200), asked: n.id })
    try { const r = await o.ctl(c, 'side_question', { question: `A newer chat that carries on from this one asks one question. Answer it briefly from this conversation, and say plainly if it does not say. Question: ${question}`, history: [] }, ms), t = String(r?.response ?? '').trim(); if (!t) throw Error('it gave no answer')
      i.state = 'ok'; i.out = t.slice(0, 4000); o.fix(n, i); return { text: t.slice(0, 8000) }
    } catch (e) { const why = 'The earlier chat could not answer: ' + short(e.message, 200).replace(/\.?$/, '.') + ' Ask the person instead.'; i.state = 'bad'; i.out = why; o.fix(n, i); return { bad: true, text: why } }
  }
  return { view, start, turned, cancel, hold, may, asked, tools: c => c?.prev ? [ASK_TOOL] : [], has: name => name === 'ask_previous_chat', act: { 'chat.fresh': start, 'chat.fresh.cancel': cancel } }
}
