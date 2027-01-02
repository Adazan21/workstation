// Sticky notes: Workstation's own, in place of Windows' Sticky Notes (which can't show without Explorer). Notes in colours, a list you
// can search as you type (every word, highlighted), bold, italic, underline, strike, lists and tick lists; saved a moment after each
// change into Workstation's data folder (app/ownapps.mjs: written whole, then renamed, so never half a note). Pin keeps one at the top;
// a note marked private is never shown to Tiffany, who otherwise can read your notes (they're copied into her brain as plain words,
// so "what was on my note about the plumber?" just works; one switch at the bottom turns that off). A note can open in a small window
// of its own, as Windows' notes do. Deleting needs no question: the note goes to the bin, and Undo brings it straight back.
//   Keys: Ctrl+N a new note, Ctrl+F search, Ctrl+B / I / U, Ctrl+Shift+7 a list, Ctrl+Shift+9 a tick list, Escape leaves the search.
import { el, ico } from './link.js'
import { own, news, sheet, btn, I, day, calm, knob } from './own.js'
import { openApp } from './appwin.js'

const COLORS = [['yellow', 'Yellow'], ['pink', 'Pink'], ['green', 'Green'], ['blue', 'Blue'], ['purple', 'Purple'], ['grey', 'Grey'], ['charcoal', 'Charcoal']]
const OK_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'UL', 'OL', 'LI', 'BR', 'DIV', 'P']), DROP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'SVG', 'MATH', 'TITLE', 'HEAD'])

/// only the tags a note can have, never anything that runs: the note's words are rebuilt from scratch
export function cleanHtml(html) {
  const src = new DOMParser().parseFromString(`<body>${html ?? ''}</body>`, 'text/html').body, out = document.createElement('div')
  const walk = (from, to) => { for (const n of from.childNodes) {
    if (n.nodeType === 3) { to.append(n.textContent); continue } if (n.nodeType !== 1) continue
    if (DROP.has(n.tagName)) continue; if (!OK_TAGS.has(n.tagName)) { walk(n, to); continue }
    const c = document.createElement(n.tagName === 'STRONG' ? 'B' : n.tagName === 'EM' ? 'I' : n.tagName === 'STRIKE' ? 'S' : n.tagName)
    if (c.tagName === 'UL' && n.hasAttribute('data-check')) c.setAttribute('data-check', ''); if (c.tagName === 'LI' && n.getAttribute('data-done') === '1') c.setAttribute('data-done', '1')
    walk(n, c); to.append(c) } }
  walk(src, out); return out.innerHTML
}
/// a note's words, a line for each line: list points as "•", tick boxes as ☐ and ☑
export function plain(html) {
  const d = document.createElement('div'); d.innerHTML = cleanHtml(html); let out = ''
  const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) { out += c.textContent; continue } if (c.nodeName === 'BR') { out += '\n'; continue }
    const block = /^(DIV|P|LI|UL|OL)$/.test(c.nodeName); if (block && out && !out.endsWith('\n')) out += '\n'
    if (c.nodeName === 'LI') out += c.parentNode?.hasAttribute?.('data-check') ? (c.getAttribute('data-done') === '1' ? '☑ ' : '☐ ') : '• '
    walk(c); if (block && !out.endsWith('\n')) out += '\n' } }
  walk(d); return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}
const titleOf = n => plain(n.html).split('\n').map(s => s.trim().replace(/^[•☐☑] /, '')).find(Boolean)?.slice(0, 80) || 'Empty note'

export function stickiesApp({ root, args, title, toast, resize }) {
  sheet()
  const N = { notes: [], bin: [], brain: false, cur: null, find: '', solo: typeof args.note === 'string' ? args.note : null, dirty: new Set(), loaded: false }
  const find = el('input', { class: 'sn-findin', type: 'search', placeholder: 'Search notes', 'aria-label': 'Search notes', spellcheck: false, oninput: () => { N.find = find.value.trim(); list() }, onkeydown: e => { if (e.key === 'Escape' && find.value) { e.preventDefault(); find.value = ''; N.find = ''; list() } else if (e.key === 'ArrowDown') { e.preventDefault(); cards.querySelector('.sn-card')?.focus() } } })
  const cards = el('div', { class: 'sn-list', role: 'listbox', 'aria-label': 'Your notes' })
  const brainSw = el('button', { type: 'button', class: 'o3sw', role: 'switch', 'aria-checked': 'false', onclick: () => { const on = brainSw.getAttribute('aria-checked') !== 'true'; brainSw.setAttribute('aria-checked', String(on)); knob(brainSw, on) /* at once, with weight (own.js); back again if it could not be kept */; own('notes.brain', { on }).then(r => { if (r.ok) took(r.data); else { toast(r.error); brainSw.setAttribute('aria-checked', String(!on)); knob(brainSw, !on) } }) } })
  const foot = el('div', { class: 'sn-foot' }, el('label', { class: 'sn-brain' }, brainSw, el('span', {}, el('b', {}, 'Tiffany can read these'), el('small', { class: 'sn-brainsub' }, 'Private notes stay private'))))
  const side = el('aside', { class: 'sn-side' }, el('div', { class: 'sn-top' }, el('div', { class: 'o3find' }, el('i', { class: 'o3findi' }, ico(...I.search)), find), btn('New note (Ctrl+N)', I.plus, () => fresh(), 'main sn-new')), cards, foot)

  const page = el('div', { class: 'sn-page', contenteditable: 'true', spellcheck: true, role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Note', 'data-empty': 'Write something...' })
  const fmt = (cmd, label, icon, key) => el('button', { type: 'button', class: 'o3b sn-f', title: `${label} (${key})`, 'aria-label': label, 'aria-pressed': 'false', 'data-cmd': cmd, onmousedown: e => e.preventDefault(), onclick: () => format(cmd) }, icon)
  const letter = (t, style) => el('b', { class: 'sn-l', style }, t)
  const tools = el('div', { class: 'sn-tools', role: 'toolbar', 'aria-label': 'Note tools' },
    btn('Back to your notes', I.left, () => { show(null); find.focus() }, 'sn-back'),
    fmt('bold', 'Bold', letter('B', 'font-weight:800'), 'Ctrl+B'), fmt('italic', 'Italic', letter('I', 'font-style:italic;font-family:Georgia,serif'), 'Ctrl+I'), fmt('underline', 'Underline', letter('U', 'text-decoration:underline'), 'Ctrl+U'), fmt('strikeThrough', 'Strikethrough', letter('S', 'text-decoration:line-through'), 'Ctrl+5'),
    el('i', { class: 'o3gap' }), fmt('insertUnorderedList', 'List', ico(...I.list), 'Ctrl+Shift+7'), fmt('check', 'Tick list', ico(...I.check), 'Ctrl+Shift+9'),
    el('i', { class: 'o3gap' }),
    el('div', { class: 'sn-cwrap' }, el('button', { type: 'button', class: 'o3b sn-swatch', title: 'Colour', 'aria-label': 'Colour', 'aria-haspopup': 'true', 'aria-expanded': 'false', onmousedown: e => e.preventDefault(), onclick: () => palette() }, el('i')),
      el('div', { class: 'sn-colors', role: 'radiogroup', 'aria-label': 'Colour', hidden: true }, COLORS.map(([c, n]) => el('button', { type: 'button', role: 'radio', class: 'sn-dot', 'data-c': c, title: n, 'aria-label': n, 'aria-checked': 'false', onmousedown: e => e.preventDefault(), onclick: () => { recolor(c); palette(false) } })))),
    el('i', { class: 'o3fill' }),
    btn('Pin to the top', I.pin, () => flip('pinned'), 'sn-pin'), btn('Private: Tiffany never sees it', I.lock, () => flip('private'), 'sn-lock'),
    btn('Open in a window of its own', I.open, () => { const n = cur(); if (n) { saveNow(); openApp('stickies', { note: n.id }, { reuse: false }) } }, 'sn-pop'),
    btn('Delete note', I.trash, () => remove(), 'sn-del danger'))
  const meta = el('div', { class: 'sn-meta', 'aria-live': 'polite' })
  const blank = el('div', { class: 'sn-blank' }, el('div', { class: 'sn-blankart', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')), el('b', {}, 'Nothing written yet'), el('p', {}, 'Notes save as you type, and Tiffany can find them for you.'), el('button', { type: 'button', class: 'o3t main', onclick: () => fresh() }, 'Write a note'))
  const ed = el('section', { class: 'sn-ed', 'aria-label': 'Note' }, tools, el('div', { class: 'sn-paper' }, page), meta, blank)
  const undo = el('div', { class: 'o3undo', role: 'status', hidden: true })
  const app = el('div', { class: 'o3 sn' + (N.solo ? ' solo' : '') }, side, ed, undo)
  root.replaceChildren(app)
  new ResizeObserver(() => app.classList.toggle('narrow', app.clientWidth < 620)).observe(app)

  // ---- the list
  const cur = () => N.notes.find(n => n.id === N.cur) ?? null
  const words = () => N.find.toLowerCase().split(/\s+/).filter(Boolean)
  const hit = n => { const w = words(); if (!w.length) return true; const t = plain(n.html).toLowerCase(); return w.every(x => t.includes(x)) }
  const order = () => N.notes.slice().sort((a, b) => (b.pinned - a.pinned) || b.at - a.at)
  function marked(text, max) { const w = words(), s = text.slice(0, max); if (!w.length) return [s]; const re = new RegExp('(' + w.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi'); return s.split(re).map((p, i) => i % 2 ? el('mark', {}, p) : p) }
  let drawnIds = new Set()
  function list() {
    const shown = order().filter(hit), had = drawnIds; drawnIds = new Set(shown.map(n => n.id))
    cards.replaceChildren(...shown.map(n => { const text = plain(n.html), lines = text.split('\n').map(s => s.trim()).filter(Boolean), head = (lines[0] ?? 'Empty note').replace(/^[•☐☑] /, ''), rest = lines.slice(1).join(' ')
      return el('div', { class: 'sn-card' + (n.id === N.cur ? ' on' : '') + (had.size && !had.has(n.id) && N.loaded ? ' new' : ''), role: 'option', tabindex: '0', 'aria-selected': n.id === N.cur ? 'true' : 'false', 'data-id': n.id, 'data-c': n.color, onclick: () => show(n.id), onkeydown: e => keyCard(e, n) },
        el('div', { class: 'sn-ch' }, el('b', { class: 'sn-ct' }, marked(head, 200)), n.pinned ? el('i', { class: 'sn-tag', title: 'Pinned' }, ico(...I.pin)) : null, n.private ? el('i', { class: 'sn-tag', title: 'Private' }, ico(...I.lock)) : null),
        rest ? el('p', { class: 'sn-cp' }, marked(rest, 220)) : null, el('small', { class: 'sn-cd' }, day(n.at))) }))
    if (!shown.length) cards.append(el('div', { class: 'sn-none' }, N.notes.length ? el('p', {}, `No note says "${N.find}".`) : el('p', {}, 'Your notes will be here.')))
    side.querySelector('.sn-new').classList.toggle('pulse', !N.notes.length)
    title(N.solo ? titleOf(cur() ?? { html: '' }) : N.notes.length ? `${N.notes.length} note${N.notes.length === 1 ? '' : 's'}` : '')
  }
  function keyCard(e, n) { const all = [...cards.querySelectorAll('.sn-card')], i = all.indexOf(e.currentTarget)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus() } else if (e.key === 'Enter') { e.preventDefault(); show(n.id); page.focus() } else if (e.key === 'Delete') { e.preventDefault(); N.cur = n.id; remove() } }

  // ---- one note
  function show(id) {
    saveNow(); dropEmpty(id); N.cur = id; const n = cur(); app.classList.toggle('editing', !!n); blank.hidden = !!n || !!N.solo
    if (n) { page.innerHTML = cleanHtml(n.html); ed.dataset.c = n.color; page.classList.remove('swap'); if (!calm()) { void page.offsetWidth; page.classList.add('swap') } }
    else { page.innerHTML = ''; delete ed.dataset.c }
    states(); list(); stampMeta()
    if (n && !N.solo) cards.querySelector(`[data-id="${n.id}"]`)?.scrollIntoView({ block: 'nearest' })
  }
  function fresh() {
    saveNow(); dropEmpty(null); const last = cur()?.color, n = { id: crypto.randomUUID(), html: '', color: last && last !== 'yellow' ? last : 'yellow', pinned: false, private: false, made: Date.now(), at: Date.now(), local: true }
    N.notes.unshift(n); find.value = ''; N.find = ''; show(n.id); page.focus()
  }
  /// a new note left empty is dropped, never kept as a blank card
  function dropEmpty(next) { const i = N.notes.findIndex(n => n.local && n.id !== next && !plain(n.html)); if (i >= 0) N.notes.splice(i, 1) }
  function states() {
    const n = cur(); for (const b of tools.querySelectorAll('[data-cmd]')) { const c = b.dataset.cmd; let on = false; try { on = c === 'check' ? !!inCheck() : c === 'insertUnorderedList' ? document.queryCommandState(c) && !inCheck() : document.queryCommandState(c) } catch { } b.setAttribute('aria-pressed', String(on)) }
    for (const d of tools.querySelectorAll('.sn-dot')) d.setAttribute('aria-checked', String(n?.color === d.dataset.c))
    tools.querySelector('.sn-pin').setAttribute('aria-pressed', String(!!n?.pinned)); tools.querySelector('.sn-lock').setAttribute('aria-pressed', String(!!n?.private))
  }
  const inCheck = () => { const s = getSelection(); let x = s.anchorNode; while (x && x !== page) { if (x.nodeName === 'UL' && x.hasAttribute?.('data-check')) return x; x = x.parentNode } return null }
  function format(cmd) {
    page.focus()
    if (cmd === 'check') { const was = inCheck(); if (was) { was.removeAttribute('data-check'); document.execCommand('insertUnorderedList') } else { if (!document.queryCommandState('insertUnorderedList')) document.execCommand('insertUnorderedList'); const s = getSelection(); let x = s.anchorNode; while (x && x !== page && x.nodeName !== 'UL') x = x.parentNode; if (x && x.nodeName === 'UL') x.setAttribute('data-check', '') } }
    else document.execCommand(cmd)
    changed(); states()
  }
  /// the colours open under the swatch, and close on a pick, a click anywhere else, or Escape
  function palette(on) { const p = tools.querySelector('.sn-colors'), b = tools.querySelector('.sn-swatch'); on ??= p.hidden; p.hidden = !on; b.setAttribute('aria-expanded', String(on)); if (on) (p.querySelector('[aria-checked=true]') ?? p.firstChild).focus({ preventScroll: true }) }
  addEventListener('pointerdown', e => { if (!e.target.closest('.sn-cwrap')) palette(false) }, true)
  tools.addEventListener('keydown', e => { if (e.key === 'Escape' && !tools.querySelector('.sn-colors').hidden) { e.preventDefault(); e.stopPropagation(); palette(false); page.focus() } else if (e.target.classList.contains('sn-dot') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); (e.key === 'ArrowRight' ? e.target.nextElementSibling : e.target.previousElementSibling)?.focus() } })
  function recolor(c) { const n = cur(); if (!n) return; n.color = c; ed.dataset.c = c; mark(n); list(); states() }
  function flip(k) { const n = cur(); if (!n) return; n[k] = !n[k]; mark(n); list(); states(); if (k === 'private') toast(n.private ? 'Private: Tiffany will never see this note.' : 'Tiffany can read this note again.') } /* a pinned note shows it by moving to the top */
  page.addEventListener('input', () => changed())
  page.addEventListener('pointerdown', e => { const li = e.target.closest?.('ul[data-check] > li'); if (!li) return; const r = li.getBoundingClientRect(); if (e.clientX < r.left + 24) { /* its box, at the start of the line */ e.preventDefault(); if (li.dataset.done === '1') delete li.dataset.done; else li.dataset.done = '1'; li.classList.remove('ticked'); if (!calm()) { void li.offsetWidth; li.classList.add('ticked') } changed() } })
  page.addEventListener('keydown', e => { const k = e.key.toLowerCase(); if (e.ctrlKey && k === '5') { e.preventDefault(); format('strikeThrough') } else if (e.ctrlKey && e.shiftKey && (e.code === 'Digit7')) { e.preventDefault(); format('insertUnorderedList') } else if (e.ctrlKey && e.shiftKey && e.code === 'Digit9') { e.preventDefault(); format('check') } })
  page.addEventListener('paste', e => { const h = e.clipboardData?.getData('text/html'), t = e.clipboardData?.getData('text/plain'); e.preventDefault(); if (h) document.execCommand('insertHTML', false, cleanHtml(h)); else if (t) document.execCommand('insertText', false, t) }) /* never another page's styles or scripts */
  document.addEventListener('selectionchange', () => { if (page.contains(getSelection().anchorNode)) states() })

  // ---- saving: a moment after typing stops, when another note is picked, and when the window closes
  let saveT = 0
  function changed() { const n = cur(); if (!n) { fresh(); return } n.html = page.innerHTML; mark(n) }
  function mark(n) { n.at = Date.now(); N.dirty.add(n.id); meta.textContent = 'Saving...'; meta.classList.remove('done'); clearTimeout(saveT); saveT = setTimeout(saveNow, 350); clearTimeout(listT); listT = setTimeout(list, 120) }
  let listT = 0
  function saveNow() {
    clearTimeout(saveT); for (const id of [...N.dirty]) { N.dirty.delete(id); const n = N.notes.find(x => x.id === id); if (!n) continue; if (n.local && !plain(n.html)) continue
      const html = cleanHtml(n.html); own('notes.save', { note: { id: n.id, html, color: n.color, pinned: n.pinned, private: n.private, made: n.made } }).then(r => { if (!r.ok) { meta.textContent = 'Not saved: ' + r.error; return toast('This note could not be saved: ' + r.error) } delete n.local; if (n.id === N.cur) stampMeta(true) }) }
  }
  function stampMeta(saved) { const n = cur(); meta.textContent = n ? (saved || !n.local ? 'Saved' : 'New note') + ' · ' + day(n.at) : ''; meta.classList.toggle('done', !!saved) }
  addEventListener('pagehide', saveNow); addEventListener('blur', saveNow)

  // ---- deleting, with Undo
  let undoT = 0
  async function remove() {
    const n = cur(); if (!n) return; const order0 = order().filter(hit), at = order0.findIndex(x => x.id === n.id), next = order0[at + 1] ?? order0[at - 1] ?? null
    const card = cards.querySelector(`[data-id="${n.id}"]`); if (card && !calm()) { card.classList.add('going'); await new Promise(r => setTimeout(r, 220)) }
    N.notes = N.notes.filter(x => x.id !== n.id); N.dirty.delete(n.id); N.cur = null
    if (!n.local) { const r = await own('notes.delete', { note: n.id }); if (!r.ok) return toast(r.error) }
    if (N.solo) return; show(next?.id ?? null)
    if (n.local) return
    undo.replaceChildren(el('span', {}, el('b', {}, titleOf(n)), ' deleted'), el('button', { type: 'button', class: 'o3t', onclick: async () => { clearTimeout(undoT); undo.hidden = true; const r = await own('notes.restore', { note: n.id }); if (!r.ok) return toast(r.error); took(r.data); show(n.id) } }, ico(...I.undo), 'Undo'))
    undo.hidden = false; undo.classList.remove('in'); void undo.offsetWidth; undo.classList.add('in'); clearTimeout(undoT); undoT = setTimeout(() => { undo.hidden = true }, 8000)
  }

  // ---- what the engine keeps; another window's changes come as news
  function took(d) {
    if (!d) return; const mine = new Map(N.notes.filter(n => n.local || N.dirty.has(n.id)).map(n => [n.id, n]))
    N.notes = (d.notes ?? []).map(n => mine.get(n.id) ?? { ...n }); for (const [id, n] of mine) if (!N.notes.some(x => x.id === id)) N.notes.unshift(n)
    N.bin = d.bin ?? []; N.brain = !!d.brain; brainSw.setAttribute('aria-checked', String(N.brain)); foot.classList.toggle('off', !N.brain)
    const n = cur(); if (n && document.activeElement !== page && !N.dirty.has(n.id)) { const h = cleanHtml(n.html); if (page.innerHTML !== h) page.innerHTML = h; ed.dataset.c = n.color } else if (N.cur && !n) show(null)
    list(); states()
  }
  news(m => { if (m.ev === 'notes') took(m) })
  addEventListener('keydown', e => { if (e.defaultPrevented || document.querySelector('.dlg-wrap')) return; /* the whole window is this app: its keys work wherever the keyboard is */ const k = e.key.toLowerCase(); if (e.ctrlKey && !e.shiftKey && k === 'n') { e.preventDefault(); fresh() } else if (e.ctrlKey && k === 'f' && !N.solo) { e.preventDefault(); if (app.classList.contains('narrow')) show(null); find.focus(); find.select() } })

  own('notes.list').then(r => {
    if (!r.ok) { cards.replaceChildren(el('div', { class: 'sn-none' }, el('p', {}, 'Your notes could not be read: ' + r.error))); return }
    took(r.data); N.loaded = true
    if (N.solo) { if (!N.notes.some(n => n.id === N.solo)) { app.classList.remove('solo'); N.solo = null } else { show(N.solo); resize?.(380, 440) } }
    if (!N.solo) show(order()[0]?.id ?? null)
    if (!N.solo && !N.notes.length) find.blur()
  })
  return { again: a => { if (typeof a.note === 'string' && N.notes.some(n => n.id === a.note)) show(a.note) }, state: () => N }
}
