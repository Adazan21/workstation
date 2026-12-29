// Review changes: a glass pane beside the chat with what it changed, as real diffs. Click a line to leave Claude a comment; the comments go
// together as one message. Each part can be accepted (folded away) or rejected (taken back, with 10 seconds to undo). The engine reads and
// changes the files (app/review.mjs); this only shows them, a file at a time as it scrolls into view, so a big change never freezes the screen.
import { on, engine, el, base } from './link.js'
const ROW = 21, N = n => (+n || 0).toLocaleString('en-GB'), K = { ' ': 'c', '+': 'a', '-': 'd' }, low = p => String(p).replace(/\//g, '\\').toLowerCase()
export function reviewer({ S, toast, leave, focus }) {
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./review.css', import.meta.url).href }))
  const R = { id: null, all: false, data: null, notes: [], undone: [], ok: new Set(), want: null, shown: new Set(), open: false }, drafts = new Map(), secs = new Map(), gaps = new Map()
  const btn = (t, fn, cls = '', title) => el('button', { type: 'button', class: cls, title, 'aria-label': title, onclick: e => { e.stopPropagation(); fn(e) } }, t)
  const sub = el('small'), allIn = el('input', { type: 'checkbox', onchange: () => { R.all = allIn.checked; ask() } }), all = el('label', { class: 'rvall' }, allIn, el('span', {}, 'All changes in this folder'))
  const head = el('header', { class: 'rvh' }, el('div', { class: 'rvt' }, el('b', {}, 'Review changes'), sub), all, el('div', { class: 'rvnav' }, btn('↑', () => jump(-1), 'rvic', 'Previous change'), btn('↓', () => jump(1), 'rvic', 'Next change')), btn('×', close, 'rvic rvx', 'Close'))
  const list = el('nav', { class: 'rvfiles', 'aria-label': 'Changed files' }), pane = el('div', { class: 'rvdiff' }), undoBar = el('div', { class: 'rvundo', hidden: true, role: 'status' }), tray = el('footer', { class: 'rvtray', hidden: true })
  const box = el('section', { id: 'review', hidden: true, 'aria-label': 'Review changes', tabindex: -1 }, head, el('div', { class: 'rvbody' }, list, pane), undoBar, tray); document.body.append(box)
  const ask = quiet => R.id && engine({ t: 'review.open', id: R.id, all: R.all, sig: quiet && R.data ? R.data.sig : undefined })
  const abs = f => (R.data?.cwd ?? '').replace(/[\\/]+$/, '') + '\\' + f.rel.replace(/\//g, '\\'), dirOf = r => r.slice(0, r.length - base(r).length).replace(/[\\/]+$/, '')
  const num = f => f.bin ? el('span', { class: 'muted' }, 'binary') : f.big ? el('span', { class: 'muted' }, 'too big') : [f.plus ? el('span', { class: 'add' }, '+' + N(f.plus)) : null, f.minus ? el('span', { class: 'del' }, '−' + N(f.minus)) : null, !f.plus && !f.minus ? el('span', { class: 'muted' }, '0') : null]

  // ---- open, close, and where it sits: beside the chat's thread, over the space to its left, or over the thread when there is no room
  function open(c, file) { if (!c) return; if (R.id !== c.id) { R.id = c.id; R.data = null; R.all = false; R.shown.clear(); secs.clear(); gaps.clear(); pane.replaceChildren(wait()); list.replaceChildren(); sub.textContent = 'Looking at what changed'; undoBar.hidden = true; R.notes = []; R.undone = []; drawTray() }
    R.want = file ?? null; R.open = true; show(true); ask(); engine({ t: 'review.notes', id: c.id }); if (file && R.data) draw() }
  const vis = v => { box.hidden = !v; document.body.classList.toggle('reviewing', v) }
  function show(take) { const was = box.hidden; place(); vis(true); if (was) { box.classList.remove('in'); void box.offsetWidth; box.classList.add('in') } if (take) box.focus({ preventScroll: true }) }
  function close() { R.open = false; R.id = null; vis(false); secs.clear(); gaps.clear(); pane.replaceChildren(); clearTimeout(R.ut) }
  function place() { const t = document.querySelector('.panel.focus[data-id=chat] .talk'), p = t?.closest('.panel'); if (!t) return; const r = t.getBoundingClientRect(), q = p.getBoundingClientRect(), room = r.left - 46
    box.style.top = Math.max(16, q.top) + 'px'; box.style.bottom = Math.max(16, innerHeight - q.bottom) + 'px'
    if (room >= 560) { box.style.left = '30px'; box.style.width = room + 'px'; box.classList.remove('over') } else { const w = Math.max(420, Math.min(960, r.width * .62)); box.style.left = r.left + 12 + 'px'; box.style.width = w + 'px'; box.classList.add('over') } }
  addEventListener('resize', () => { if (!box.hidden) place() })
  // it stays with its chat: away while something else is on screen, back when the chat is
  setInterval(() => { if (!R.open) return; const here = S.focus === 'chat' && S.chat === R.id && !!document.querySelector('.panel.focus[data-id=chat] .talk'); if (here && box.hidden) { show(); ask(true) } else if (!here && !box.hidden) vis(false); else if (here) place() }, 400)
  setInterval(() => { if (!box.hidden && !S.covered && document.visibilityState === 'visible') ask(true) }, 5000) /* changes made elsewhere: an editor, a command */
  let soon = 0; const later = () => { clearTimeout(soon); soon = setTimeout(() => { if (!box.hidden) ask(true) }, 800) }
  on('chat.item', m => { if (m.id === R.id && m.item?.k === 'tool' && m.item.state !== 'run') later() }); on('chat.meta', ({ chat: c }) => { if (c?.id === R.id && !c.busy) later() })

  // ---- what came back
  on('review', m => { if (m.id !== R.id || m.same) return; R.data = m; draw() })
  on('review.notes', m => { if (m.id !== R.id) return; R.notes = m.notes ?? []; R.undone = m.undone ?? []; R.ok = new Set(m.ok ?? []); marks(); placeNotes(); drawTray() })
  on('review.file', m => { if (m.id !== R.id || !m.file || !R.data) return; const i = R.data.files.findIndex(f => f.key === m.file.key); if (i >= 0) { R.data.files[i] = m.file; draw() } })
  on('review.lines', m => { const g = gaps.get(m.key + '|' + m.from); if (m.id !== R.id || !g) return; gaps.delete(m.key + '|' + m.from); if (!m.lines) { g.node.disabled = false; return toast(m.why ?? 'Those lines could not be read.') } if (!m.lines.length) return g.node.remove()
    const rows = m.lines.map((t, j) => row([' ', m.from + j + g.delta, m.from + j, t])); g.node.replaceWith(...rows); rows.forEach(r => r.classList.add('fresh')); placeNotes() })
  on('review.done', m => { if (m.id !== R.id) return; if (m.undo) { if (!m.ok) toast(m.why); else { undoBar.hidden = true; ask() } return }
    const n = pane.querySelector(`.rvk[data-sig="${m.sig}"]`); if (!m.ok) { n?.classList.remove('going'); return toast(m.why) } clearTimeout(R.ut)
    undoBar.replaceChildren(el('span', {}, 'Taken back in ', el('b', {}, base(m.file ?? ''))), btn('Undo', () => { engine({ t: 'review.undo', id: R.id, token: m.token }); undoBar.hidden = true }, 'rvb main'), el('i', { class: 'rvtime' })); undoBar.hidden = false; lift(); R.ut = setTimeout(() => { undoBar.hidden = true }, 10000); ask() })
  on('review.sent', m => { if (m.id !== R.id) return; tray.classList.remove('sending'); if (!m.ok) return toast(m.why ?? 'That did not send. Your comments are kept.'); toast(m.busy ? 'Sent. Claude reads it once this step is done.' : 'Sent to Claude.'); R.trayOpen = false })

  // ---- drawing. A file whose changes are the same keeps its place on screen, its open comment boxes and what you were typing
  const sigOf = f => JSON.stringify([f.st, f.big, f.bin, f.later, f.note, f.len, f.rel, (f.hunks ?? []).map(h => h.sig)])
  function draw() {
    const d = R.data; if (!d) return; const fs = d.files ?? [], p = fs.reduce((a, f) => a + (f.plus || 0), 0), m = fs.reduce((a, f) => a + (f.minus || 0), 0)
    allIn.checked = !!d.all; allIn.disabled = !d.git; all.classList.toggle('off', !d.git); all.title = d.git ? 'Every change in this folder, not only this chat’s' : 'This needs a git folder'
    sub.textContent = d.why ?? (fs.length ? `${fs.length} ${fs.length === 1 ? 'file' : 'files'} · +${N(p)} −${N(m)} · click a line to comment` : d.all ? 'Nothing has changed in this folder' : 'This chat has not changed any files yet')
    list.replaceChildren(...fs.map(f => el('button', { type: 'button', class: 'rvfi', 'data-key': f.key, title: f.rel, onclick: () => goFile(f.key) }, el('b', {}, base(f.rel)), el('span', { class: 'rvn' }, num(f)), el('small', {}, dirOf(f.rel) || '\u00a0'))), ...(d.more ? [el('p', { class: 'rvmore' }, `and ${d.more} more`)] : []))
    const keep = anchor(), kids = [], seen = new Set()
    for (const f of fs) { const sig = sigOf(f); let s = secs.get(f.key); if (!s || s.sig !== sig) { const was = s; if (was) { io.unobserve(was.body); queue.delete(was) } s = section(f, sig); secs.set(f.key, s); if (was?.filled) fill(s) /* it was on screen: built now, so the lines below stay put */ } seen.add(f.key); kids.push(s.node); if (f.later && R.shown.has(f.key)) engine({ t: 'review.file', id: R.id, key: f.key }) }
    for (const k of [...secs.keys()]) if (!seen.has(k)) secs.delete(k)
    if (!kids.length) kids.push(el('div', { class: 'rvnone' }, el('b', {}, d.why ? 'This folder cannot be read' : 'Nothing to review'), el('p', {}, d.why ?? (d.git && !d.all ? 'Turn on All changes in this folder to see changes made another way.' : 'Changes Claude makes show here as it works.'))))
    const want = new Set(kids); for (const n of [...pane.children]) if (!want.has(n)) n.remove() /* gone first, so nothing that stays is moved (a moved box loses what you were typing in it) */
    let at = pane.firstChild; for (const n of kids) { if (n === at) { at = at.nextSibling; continue } pane.insertBefore(n, at) } while (at) { const nx = at.nextSibling; at.remove(); at = nx }
    restore(keep); marks(); placeNotes(); spy()
    if (R.want) { const w = low(R.want), f = fs.find(f => w.endsWith(low(f.rel)) || w === low(f.key)); R.want = null; if (f) requestAnimationFrame(() => goFile(f.key, true)) }
  }
  const wait = () => el('div', { class: 'rvwait' }, el('span', {}, 'Looking at what changed'), el('i'), el('i'), el('i'))
  // files are built as they come near, a few each frame, so scrolling stays smooth however big the change
  const queue = new Set(); let pumping = 0; const pump = () => { pumping ||= requestAnimationFrame(() => { pumping = 0; const t = performance.now(); for (const s of queue) { queue.delete(s); fill(s); if (performance.now() - t > 10) break } if (queue.size) pump() }) }
  const io = new IntersectionObserver(es => { for (const e of es) { const s = secs.get(e.target.parentNode.dataset.key); if (e.isIntersecting && s) queue.add(s); else if (s) queue.delete(s) } pump() }, { root: pane, rootMargin: '1400px 0px' })
  function section(f, sig) {
    const tag = { U: 'New', A: 'New', D: 'Deleted' }[f.st], body = el('div', { class: 'rvfb' }), node = el('section', { class: 'rvf', 'data-key': f.key },
      el('header', { class: 'rvfh' }, el('b', { title: f.rel }, base(f.rel)), dirOf(f.rel) ? el('small', { class: 'rvdir' }, dirOf(f.rel)) : null, tag ? el('em', { class: 'rvtag ' + f.st }, tag) : null, el('span', { class: 'rvn' }, num(f)), f.st !== 'D' ? btn('Open', () => leave(() => { engine({ t: 'files.read', path: abs(f) }); focus('files') }), 'rvb rvopen', 'Open it in Files') : null), body), s = { node, body, sig, f, filled: false }
    const say = (t, ...x) => { s.filled = true; body.append(el('div', { class: 'rvmsg' }, el('span', {}, t), ...x)) }
    if (f.big) say('Too big to show here. Open it to look through it.'); else if (f.bin) say('A binary file, so there is no text to show.'); else if (f.later) say(R.shown.has(f.key) ? 'Opening…' : 'Not shown yet, to keep things quick.', R.shown.has(f.key) ? null : btn('Show it', () => { R.shown.add(f.key); engine({ t: 'review.file', id: R.id, key: f.key }) }, 'rvb'))
    else if (!f.hunks?.length) say(f.note ?? 'No changes to show.'); else { body.style.minHeight = f.hunks.reduce((a, h) => a + h.lines.length * ROW + 40, 0) + 'px'; io.observe(body) }
    return s
  }
  // a file's parts, built when it comes near the screen
  function fill(s) { if (!s || s.filled) return; s.filled = true; io.unobserve(s.body); queue.delete(s); const f = s.f, out = [], len = f.len, st = h => h.bn ? h.b : h.b + 1, en = h => h.bn ? h.b + h.bn : h.b + 1, os = h => h.an ? h.a : h.a + 1, oe = h => h.an ? h.a + h.an : h.a + 1, real = !f.loose && f.st !== 'U' && f.st !== 'A' && f.st !== 'D'
    if (f.note) out.push(el('p', { class: 'rvmsg soft' }, f.note))
    f.hunks.forEach((h, i) => { if (real) { const from = i ? en(f.hunks[i - 1]) : 1, to = st(h) - 1; if (to >= from) out.push(gap(f, from, to, os(h) - st(h))) } out.push(hunk(f, h)) })
    const z = f.hunks.at(-1); if (real && len != null && z && en(z) <= len) out.push(gap(f, en(z), len, oe(z) - en(z)))
    s.body.style.minHeight = ''; s.body.replaceChildren(...out); placeNotes(s)
    for (const [k, d] of drafts) if (k.startsWith(R.id + '|' + f.key + '|')) { const r = rowAt(s, d.at); if (r) comment(r, d.old, d.focus) }
  }
  const gap = (f, from, to, delta) => { const n = to - from + 1, b = btn(`⋯  ${n} unchanged ${n === 1 ? 'line' : 'lines'}`, () => { b.disabled = true; gaps.set(f.key + '|' + from, { node: b, delta }); engine({ t: 'review.lines', id: R.id, key: f.key, from, to }) }, 'rvgap', 'Show these lines'); b.dataset.from = from; b.dataset.to = to; return b }
  const range = (f, h) => f.st === 'D' ? 'The whole file was removed' : h.loose && !h.b ? 'Claude’s edit' : !h.bn ? (h.b ? `Removed after line ${h.b}` : 'Removed at the top') : h.bn === 1 ? `Line ${h.b}` : `Lines ${h.b}–${h.b + h.bn - 1}`
  function hunk(f, h) { const ok = R.ok.has(h.sig) || !!h.ok, n = el('div', { class: 'rvk' + (ok ? ' ok' : '') + (h.gone ? ' gone' : ''), 'data-sig': h.sig },
      el('div', { class: 'rvkh', onclick: e => { if (n.classList.contains('ok') && !e.target.closest('button')) n.classList.toggle('peek') } }, el('span', { class: 'rvkr' }, range(f, h)), h.gone ? el('small', { class: 'rvgone' }, 'Not in the file any more') : null, el('small', { class: 'rvpeek' }, 'Show'),
        btn(ok ? 'Accepted' : 'Accept', () => accept(h, n), 'rvok', 'Mark this part as reviewed and fold it away'), h.gone || h.fixed ? null : btn('Reject', () => { n.classList.add('going'); engine({ t: 'review.reject', id: R.id, key: f.key, sig: h.sig }) }, 'rvno', 'Take this part back out of the file')),
      el('div', { class: 'rvkb' }, el('div', {}, h.lines.map(row)))); return n }
  const T = el('div', { class: 'rl' }, el('i'), el('i'), el('i', { class: 'ls' }), el('code')) /* one row, copied: thousands of lines build quickly */
  const row = l => { const r = T.cloneNode(true), [o, n, g, c] = r.children; r.className = 'rl ' + K[l[0]]; if (l[1]) { r.dataset.o = l[1]; o.textContent = l[1] } if (l[2]) { r.dataset.n = l[2]; n.textContent = l[2] } g.textContent = l[0] === '+' ? '+' : l[0] === '-' ? '−' : ''; c.textContent = l[3] || '\u200b'; if (l[4]) r.append(el('small', { class: 'rvnl', title: 'No newline at the end of the file' }, '↵')); return r }
  function accept(h, n) { const on = !n.classList.contains('ok'); n.classList.toggle('ok', on); n.classList.remove('peek'); n.querySelector('.rvok').textContent = on ? 'Accepted' : 'Accept'; on ? R.ok.add(h.sig) : R.ok.delete(h.sig); engine({ t: 'review.accept', id: R.id, sig: h.sig, on }); marks() }
  function marks() { for (const s of secs.values()) { let left = 0; for (const n of s.node.querySelectorAll('.rvk')) { const ok = R.ok.has(n.dataset.sig); if (n.classList.contains('ok') !== ok) { n.classList.toggle('ok', ok); n.querySelector('.rvok').textContent = ok ? 'Accepted' : 'Accept' } } for (const h of s.f.hunks ?? []) if (!R.ok.has(h.sig) && !h.gone) left++; list.querySelector(`.rvfi[data-key="${CSS.escape(s.f.key)}"]`)?.classList.toggle('done', !!s.f.hunks?.length && !left) } }

  // ---- comments: one line, one short note. They wait in the tray and go to Claude together
  pane.addEventListener('click', e => { const r = e.target.closest('.rl'); const sel = getSelection(); if (!r || e.target.closest('button,textarea,a') || sel && !sel.isCollapsed && pane.contains(sel.anchorNode)) return; comment(r) }) /* selecting text to copy is not a click */
  const spotOf = r => { const s = r.closest('.rvf'), d = r.classList.contains('d'); return { fkey: s.dataset.key, file: secs.get(s.dataset.key)?.f.rel ?? s.dataset.key, side: d ? '-' : r.classList.contains('a') ? '+' : ' ', line: +(d ? r.dataset.o : r.dataset.n) || 0, quote: r.querySelector('code').textContent.replace(/\u200b/g, '') } }
  const rowAt = (s, at) => { const l = s.node.querySelectorAll(at.side === '-' ? `.rl.d[data-o="${at.line}"]` : `.rl:not(.d)[data-n="${at.line}"]`); return [...l].find(r => r.querySelector('code').textContent.replace(/\u200b/g, '') === at.quote) ?? null }
  const grow = t => { t.style.height = 'auto'; t.style.height = Math.min(220, t.scrollHeight) + 'px' }
  function comment(r, old, focusIt = true) {
    const at = spotOf(r), k = R.id + '|' + at.fkey + '|' + at.side + '|' + at.line; let end = r; while (end.nextSibling?.classList?.contains('rvnote')) end = end.nextSibling
    if (end.nextSibling?.classList?.contains('rvbox')) return end.nextSibling.querySelector('textarea').focus()
    const ta = el('textarea', { rows: 1, placeholder: 'A note for Claude about this line', 'aria-label': 'Comment on line ' + at.line, value: drafts.get(k)?.text ?? old?.text ?? '' })
    const done = keepIt => { const t = ta.value.trim(); drafts.delete(k); b.remove(); if (keepIt && (t || old)) engine({ t: 'review.note', id: R.id, note: { ...at, key: old?.key, text: t } }); else if (old) placeNotes() }
    ta.oninput = () => { drafts.set(k, { text: ta.value, at, old }); grow(ta) }; ta.onfocus = () => { const d = drafts.get(k); if (d) d.focus = true }; ta.onblur = () => { const d = drafts.get(k); if (d) d.focus = false }
    ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(true) } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false) } }
    const b = el('div', { class: 'rvbox' }, ta, el('div', { class: 'rvbb' }, el('small', {}, 'Enter adds it · Shift+Enter for a new line'), btn('Cancel', () => done(false), 'rvb'), btn(old ? 'Save' : 'Add', () => done(true), 'rvb main')))
    if (old) r.parentNode.querySelector(`.rvnote[data-key="${old.key}"]`)?.remove(); end.after(b); drafts.set(k, { text: ta.value, at, old, focus: focusIt }); requestAnimationFrame(() => { grow(ta); if (focusIt) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length) } b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }) }
  function placeNotes(only) {
    for (const s of only ? [only] : secs.values()) { if (!s.filled) continue; s.node.querySelectorAll('.rvnote').forEach(n => n.remove()); s.node.querySelectorAll('.rl.has').forEach(n => n.classList.remove('has'))
      for (const n of R.notes.filter(n => n.fkey === s.f.key)) { const r = rowAt(s, n) ?? [...s.node.querySelectorAll('.rl')].find(r => r.querySelector('code').textContent === n.quote && n.quote.trim()), g = r || n.side === '-' ? null : [...s.node.querySelectorAll('.rvgap')].find(b => +b.dataset.from <= n.line && n.line <= +b.dataset.to), card = el('div', { class: 'rvnote' + (r ? '' : ' moved'), 'data-key': n.key }, el('p', {}, r ? null : el('small', {}, g ? `Line ${n.line}: ` : `Line ${n.line}, which has changed since: `), n.text), r ? btn('Edit', () => comment(r, n), 'rvb') : null, btn('×', () => engine({ t: 'review.note', id: R.id, note: { key: n.key, text: '' } }), 'rvb rvdel', 'Remove this comment'))
        if (g) { g.after(card); continue } if (!r) { s.body.prepend(card); continue } r.classList.add('has'); let end = r; while (end.nextSibling?.classList?.contains('rvnote')) end = end.nextSibling; end.after(card) } } }
  const lift = () => { undoBar.style.bottom = (tray.hidden ? 24 : tray.offsetHeight + 26) + 'px' } /* Undo floats just above the tray, however tall it is */
  function drawTray() { const n = R.notes.length, u = R.undone.length; tray.hidden = !n && !u; box.classList.toggle('trayed', !tray.hidden); if (tray.hidden) return lift()
    const what = [n && `${n} ${n === 1 ? 'comment' : 'comments'}`, u && `${u} taken back`].filter(Boolean).join(' · ')
    tray.replaceChildren(...[R.trayOpen ? el('div', { class: 'rvtl' }, R.notes.map(x => el('div', { class: 'rvci' }, el('button', { type: 'button', class: 'rvcj', onclick: () => goNote(x) }, el('b', {}, base(x.file) + ':' + x.line), el('span', {}, x.text)), btn('×', () => engine({ t: 'review.note', id: R.id, note: { key: x.key, text: '' } }), 'rvb rvdel', 'Remove this comment'))), R.undone.map(x => el('div', { class: 'rvci u' }, el('span', { class: 'rvcj' }, el('b', {}, base(x.file) + ':' + x.line), el('span', {}, 'Taken back. Claude is told in the same message.'))))) : null].filter(Boolean),
      el('div', { class: 'rvtb' }, btn(what, () => { R.trayOpen = !R.trayOpen; drawTray() }, 'rvtn' + (R.trayOpen ? ' on' : ''), R.trayOpen ? 'Hide the list' : 'Show the list'), btn(n ? `Send ${n} ${n === 1 ? 'comment' : 'comments'} to Claude` : 'Tell Claude what I took back', () => { tray.classList.add('sending'); engine({ t: 'review.send', id: R.id }) }, 'btn main rvsend'))); lift() }
  function goNote(x) { const s = secs.get(x.fkey); if (!s) return; fill(s); const r = rowAt(s, x); (r ?? s.node).scrollIntoView({ block: 'center', behavior: 'smooth' }); if (r) { r.classList.remove('flash'); void r.offsetWidth; r.classList.add('flash') } }

  // ---- moving about: the file list, the next and previous change, and keys (J and K, or N and P)
  const top = n => n.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop
  function goFile(k, flash) { const s = secs.get(k); if (!s) return; pane.scrollTo({ top: top(s.node) - 4, behavior: 'smooth' }); if (flash) { s.node.classList.remove('flash'); void s.node.offsetWidth; s.node.classList.add('flash') } }
  function jump(d) { const l = []; for (const f of R.data?.files ?? []) { const s = secs.get(f.key); for (const h of s ? f.hunks ?? [] : []) if (!R.ok.has(h.sig)) l.push([s, h.sig]) } if (!l.length) return toast(R.data?.files?.length ? 'Every part is accepted.' : 'Nothing to review.')
    const y = pane.scrollTop + 52, pos = ([s, g]) => { const n = s.filled && s.node.querySelector(`.rvk[data-sig="${g}"]`); return n ? top(n) : top(s.node) }
    let i = d > 0 ? l.findIndex(x => pos(x) > y + 6) : l.findLastIndex(x => pos(x) < y - 6); if (i < 0) i = d > 0 ? l.length - 1 : 0; const [s, g] = l[i]; fill(s)
    requestAnimationFrame(() => { const n = s.node.querySelector(`.rvk[data-sig="${g}"]`); if (!n) return; pane.scrollTo({ top: top(n) - 52, behavior: 'smooth' }); n.classList.remove('here'); void n.offsetWidth; n.classList.add('here') }) }
  box.addEventListener('pointerdown', e => { if (!e.target.closest('textarea,input,button')) box.focus({ preventScroll: true }) })
  box.addEventListener('keydown', e => { if (e.target.closest('textarea,input')) return; const k = e.key.toLowerCase()
    if (k === 'j' || k === 'n') jump(1); else if (k === 'k' || k === 'p') jump(-1); else if (e.key === 'Escape') close(); else return; e.preventDefault(); e.stopPropagation() })
  // the file at the top of the pane lights up in the list
  let spying = 0; const spy = () => { spying ||= requestAnimationFrame(() => { spying = 0; const y = pane.scrollTop + 60; let k = null; for (const n of pane.children) if (n.dataset.key && top(n) <= y) k = n.dataset.key; else if (n.dataset.key) break; list.querySelectorAll('.rvfi').forEach(b => b.classList.toggle('on', b.dataset.key === (k ?? R.data?.files?.[0]?.key))) }) }
  pane.addEventListener('scroll', spy, { passive: true })
  // a refresh keeps the line at the top of the pane where it was
  function anchor() { const r = pane.getBoundingClientRect(), n = document.elementFromPoint(r.left + r.width / 2, r.top + 70), x = n?.closest?.('.rl,.rvf'); if (!x || !pane.contains(x)) return null; const s = x.closest('.rvf'); return { key: s.dataset.key, o: x.dataset?.o, n: x.dataset?.n, y: x.getBoundingClientRect().top - r.top } }
  function restore(a) { if (!a) return; const s = secs.get(a.key); if (!s) return; const x = (a.n && s.node.querySelector(`.rl[data-n="${a.n}"]`)) || (a.o && s.node.querySelector(`.rl[data-o="${a.o}"]`)) || s.node, d = x.getBoundingClientRect().top - pane.getBoundingClientRect().top - a.y; if (Math.abs(d) > 1) pane.scrollTop += d }
  return { open, close, isOpen: () => R.open }
}
