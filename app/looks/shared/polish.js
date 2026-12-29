// The small everyday things around a conversation, the way the Claude app has them: copy a reply, try it again, the time on hover, find
// in this chat, your own answer to Claude's questions, keys (Esc stops, Ctrl+N new, Ctrl+Tab next, Ctrl+F find) and a box that grows upward.
import { el, engine, on, copier, ico, clock, when } from './link.js'
const RETRY = ['M13.2 8a5.2 5.2 0 1 1-1.55-3.7', 'M13.5 2.4v3.2h-3.2'], FIND = ['M7 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10z', 'M10.7 10.7l3.6 3.6'], UP = ['M4 10l4-4 4 4'], DOWN = ['M4 6l4 4 4-4'], SHUT = ['M4.5 4.5l7 7', 'M11.5 4.5l-7 7']
/** "claude-opus-4-5-20251101" → "Opus 4.5"; a name it does not know stays as it is */
export const nice = m => { const x = /claude-(?:(\d)-(\d)-)?(opus|sonnet|haiku|fable)(?:-(\d{1,2})(?!\d)(?:-(\d{1,2})(?!\d))?)?/i.exec(m ?? ''); if (!x) return m && !m.startsWith('<') ? m : ''; const v = x[4] ? x[4] + (x[5] ? '.' + x[5] : '') : x[1] ? x[1] + (x[2] !== '0' ? '.' + x[2] : '') : ''; return x[3][0].toUpperCase() + x[3].slice(1).toLowerCase() + (v ? ' ' + v : '') }
const stamp = t => !t ? '' : new Date(t).toDateString() === new Date().toDateString() ? clock(t) : when(t)
const vis = n => !!n && !n.hidden && n.getClientRects().length > 0
/// o: { S, $, act, toast, barTo, fresh, focus, convos, thread, own } from app.js. Returns reply(node, item, chat), you(node, item) and other(question, pick, sendButton).
export function polish({ S, $, act, toast, barTo, fresh, focus, convos, thread, own }) {
  const say = $('#say')
  // ---- Claude's replies: on hover, when and by which model, Try again and Copy; on a long reply the bar stays in view. Your own messages: the time.
  function reply(n, i, c) {
    const l = S.items.get(c.id) ?? [], k = l.indexOf(i), u = k > 0 ? l.slice(0, k).findLast(x => x.k === 'user') : null, who = i.model ? nice(i.model) : i.by
    n.classList.add('reply')
    const menu = el('div', { class: 'rmenu', role: 'menu' }, copier(() => i.text, 'Copy reply'), !c.see && c.session && u?.u && el('button', { class: 'fchip again', type: 'button', role: 'menuitem', title: 'Back to your message, and ask it again', onclick: e => { e.stopPropagation(); shut(); again(c, u, n) } }, ico(...RETRY), el('span', {}, 'Try again')), el('small', { class: 'when' }, [stamp(i.at), who].filter(Boolean).join(' · ')))
    const bar = el('div', { class: 'rbar' }, el('button', { class: 'rdots', type: 'button', title: 'More', 'aria-label': 'More for this reply', 'aria-haspopup': 'menu', onclick: e => { e.stopPropagation(); const o = !bar.classList.contains('open'); shut(); bar.classList.toggle('open', o) } }, el('i'), el('i'), el('i')), menu)
    n.prepend(bar); return n }
  /* the dots' menu closes on a click anywhere else, or Esc (before Esc would stop Claude) */
  const shut = () => { let had = false; document.querySelectorAll('.rbar.open').forEach(b => { b.classList.remove('open'); had = true }); return had }
  addEventListener('pointerdown', e => { if (!e.target.closest?.('.rbar')) shut() }, true)
  addEventListener('keydown', e => { if (e.key === 'Escape' && shut()) { e.stopPropagation(); e.preventDefault() } }, true)
  const you = (n, i) => { const t = stamp(i.at); if (t) n.append(el('small', { class: 'ytime' }, t)); return n }

  // ---- Try again: "Go back to here" on the message before this reply, then the same message sent again. Files Claude changed since: you choose.
  let want = null
  function again(c, u, n) { if (S.chats.get(c.id)?.busy) return toast('Claude is still working. Stop it first, then try again.'); want?.card?.remove(); want = { id: c.id, u: u.u, text: u.text, n }; engine({ t: 'chat.back', id: c.id, u: u.u, dry: true }) }
  const go = files => { if (!want) return; want.go = Date.now(); want.card?.remove(); engine({ t: 'chat.back', id: want.id, u: want.u, files }) }
  on('chat.backs', m => { const w = want; if (!w || w.go || w.id !== m.id || w.u !== m.u) return; const f = m.files ?? []; if (!f.length) return go(false); if (!w.n.isConnected) { want = null; return }
    w.card = el('div', { class: 'askcard goagain' }, el('h4', {}, 'Try again from your message?'), el('div', {}, `Claude changed ${f.length === 1 ? f[0] : f.length + ' files'} since then.`), f.length > 1 ? el('div', { class: 'muted' }, f.slice(0, 8).join(', ') + (f.length > 8 ? ' and more' : '')) : null, el('div', { class: 'btns' }, act('Undo the files, try again', () => go(true), 'main'), act('Keep the files, try again', () => go(false)), act('Stay here', () => { w.card.remove(); want = null })))
    w.n.after(w.card); w.card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) })
  /* more.js asks this before it puts a message back in the box: after Try again it is sent instead */
  S.again = m => { const w = want; if (!w?.go || w.id !== m.id || Date.now() - w.go > 15000) return false; want = null; engine({ t: 'chat.send', id: m.id, text: w.text }); return true }

  // ---- a question card: after Claude's choices, "Other…" opens a small box for your own answer. It goes back the same way the choices do.
  function other(x, pick, send) {
    let mine = '', heard = false; const w = el('span', { class: 'qother' }), b = el('button', { class: 'btn', type: 'button', onclick: e => { e.stopPropagation(); open() } }, 'Other…')
    const set = t => { const had = (pick[x.question] ?? []).filter(l => l !== mine); mine = t; pick[x.question] = t ? x.multiSelect ? [...had, t] : [t] : had; w.classList.toggle('on', !!t); if (t && !x.multiSelect) for (const s of w.parentNode?.children ?? []) if (s !== w) s.style.borderColor = '' }
    const box = el('input', { class: 'qotherin', placeholder: 'Type your answer', 'aria-label': 'Your own answer: ' + x.question, maxLength: 2000, spellcheck: true, oninput: () => set(box.value.trim()), onblur: () => setTimeout(() => { if (!box.value.trim() && document.activeElement !== box) shut() }, 120),
      onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (box.value.trim()) send.click() } else if (e.key === 'Escape') { e.stopPropagation(); box.value = ''; shut() } } })
    const open = () => { w.classList.add('open'); w.replaceChildren(box); box.focus(); if (!heard && w.parentNode) { heard = true; w.parentNode.addEventListener('click', e => { if (!x.multiSelect && mine && !w.contains(e.target)) { mine = ''; box.value = ''; shut() } }) } }
    const shut = () => { set(''); w.classList.remove('open', 'on'); w.replaceChildren(b) }
    w.append(b); return w }

  // ---- find in this chat: a small glass bar over the conversation. Matches glow; Enter goes to the next, Shift+Enter back, Esc closes.
  const find = (() => {
    let hits = [], at = -1, watch = null, due = 0
    const HL = typeof Highlight === 'function' && window.CSS?.highlights, n = el('small', { class: 'findn', 'aria-live': 'polite' })
    const box = el('input', { class: 'findin', placeholder: 'Find in this chat', 'aria-label': 'Find in this chat', spellcheck: false, oninput: () => run(false), onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); step(e.shiftKey ? -1 : 1) } } })
    const btn = (t, d, fn) => el('button', { class: 'fchip', type: 'button', title: t, 'aria-label': t, onclick: e => { e.stopPropagation(); fn() } }, ico(...d))
    const bar = el('div', { class: 'findbar', role: 'search' }, ico(...FIND), box, n, btn('Previous (Shift+Enter)', UP, () => step(-1)), btn('Next (Enter)', DOWN, () => step(1)), btn('Close (Esc)', SHUT, () => close()))
    const skip = x => x.parentElement?.closest('.rbar,.mchead,.ytime,.mv,.findbar,button,select,details:not([open])>:not(summary)')
    function run(keep) { const t = thread(), q = box.value.trim().toLowerCase(); hits = []
      if (t?.isConnected && q) { const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT); let x; while ((x = w.nextNode()) && hits.length < 3000) { if (skip(x)) continue; const s = x.data.toLowerCase(); for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + q.length)) { const r = new Range(); r.setStart(x, i); r.setEnd(x, i + q.length); hits.push(r) } } }
      at = !hits.length ? -1 : keep && at >= 0 ? Math.min(at, hits.length - 1) : near(t); draw(!keep) }
    /* the first match from where you are reading, so a search starts there and not at the top */
    const near = t => { const top = t.getBoundingClientRect().top + 8, i = hits.findIndex(r => r.getBoundingClientRect().bottom > top); return i < 0 ? hits.length - 1 : i }
    function draw(go) { const q = box.value.trim(); n.textContent = hits.length ? `${at + 1} of ${hits.length}` : q ? 'None' : ''; bar.classList.toggle('none', !!q && !hits.length)
      if (HL) { CSS.highlights.set('chatfind', new Highlight(...hits)); CSS.highlights.set('chatfound', new Highlight(...(at >= 0 ? [hits[at]] : []))) } if (go && at >= 0) show(hits[at]) }
    const show = r => { const t = thread(), a = r.getBoundingClientRect(), b = t.getBoundingClientRect(); if (a.top < b.top + 70 || a.bottom > b.bottom - 50) t.scrollTo({ top: t.scrollTop + a.top - b.top - b.height * .4, behavior: 'smooth' }) }
    const step = d => { if (!hits.length || !hits[0].startContainer.isConnected) run(true); if (!hits.length) return; at = (at + d + hits.length) % hits.length; draw(true) }
    const mount = () => { const t = thread(); if (!t?.isConnected) return false; if (bar.parentNode !== t.parentNode) t.parentNode.append(bar); return true }
    function open() { if (!mount()) return; box.focus(); box.select(); run(false); if (watch) return
      /* the chat redraws or grows while the bar is open: find again, staying on the same match */
      watch = new MutationObserver(l => { if (l.every(m => bar.contains(m.target))) return; clearTimeout(due); due = setTimeout(() => { if (!thread()?.isConnected || S.focus !== 'chat') return close(true); const was = document.activeElement === box; mount(); run(true); if (was) box.focus({ preventScroll: true }) }, 180) })
      watch.observe(document.querySelector('.panel[data-id=chat]') ?? document.body, { childList: true, subtree: true, characterData: true }) }
    function close(quiet) { watch?.disconnect(); watch = null; clearTimeout(due); bar.remove(); hits = []; at = -1; if (HL) { CSS.highlights.delete('chatfind'); CSS.highlights.delete('chatfound') } if (!quiet) say.focus({ preventScroll: true }) }
    return { open, close, on: () => !!watch, has: x => bar.contains(x) }
  })()

  // ---- keys. Esc: stops Claude, like the Stop button, when no menu is open. Ctrl+N: a new conversation. Ctrl+Tab, Ctrl+Shift+Tab: the next or
  // previous conversation in the list. Ctrl+F: find in this chat. Arrow keys are left alone (Up takes back a queued message elsewhere).
  const typing = t => t !== say && t?.closest?.('input,textarea,select,[contenteditable="true"]')
  const covered = () => ['.dlg-wrap', '.dd-menu', '.pop', '#settings', '#vstudio', '#convs'].some(q => vis(document.querySelector(q)))
  function esc(e) {
    if (find.on() && (find.has(e.target) || !typing(e.target))) { e.preventDefault(); e.stopImmediatePropagation(); return find.close() }
    if (typing(e.target) || covered() || vis($('#hints'))) return
    const t = barTo(); if (!t?.busy || t.see || S.focus !== 'chat' && document.activeElement !== say) return
    e.preventDefault(); engine({ t: 'chat.stop', id: t.id }) }
  function next(d) { const l = convos().filter(x => !x.agent); if (!l.length) return; const at = l.findIndex(x => S.chat && (x.id === S.chat || 'see-' + x.key === S.chat)); l[((at < 0 ? (d > 0 ? -1 : 0) : at) + d + l.length) % l.length].go(); if (S.focus !== 'chat') focus('chat') }
  addEventListener('keydown', e => {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.metaKey || !own('chat') || e.target?.closest?.('#browserpane')) return; const k = e.key /* keys in the browser's bar are the browser's (browser.js) */
    if (k === 'Escape') return esc(e)
    if (!e.ctrlKey || covered()) return
    if (k === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); return next(e.shiftKey ? -1 : 1) }
    if (e.shiftKey) return
    if (k === 'n' || k === 'N') { e.preventDefault(); fresh(); if (S.focus !== 'chat') focus('chat'); return }
    if ((k === 'f' || k === 'F') && S.focus === 'chat' && thread()?.isConnected) { e.preventDefault(); find.open() }
  }, true)

  // ---- the box grows with what you write, up to about eight lines, upward from where the look put it (downward when the bar sits at the top)
  { const ask = $('#ask'), bar = $('#bar'); if (ask && bar && say) { const fit = () => { const g = Math.max(0, ask.offsetHeight - 60); bar.style.setProperty('--grow', g + 'px'); bar.classList.toggle('gdown', bar.getBoundingClientRect().bottom < innerHeight * .6); ask.classList.toggle('multi', say.scrollHeight > (parseFloat(getComputedStyle(say).lineHeight) || 24) * 1.6 + 26) }
    new ResizeObserver(fit).observe(ask); addEventListener('resize', fit); say.addEventListener('input', fit); fit() } }
  return { reply, you, other }
}
