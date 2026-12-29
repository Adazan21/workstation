// Fresh chat on the screen: whether it is needed yet (on the memory line and in More), one quiet pill when it would really help, the small glass card
// that starts it, its progress, and the move itself: the old chat eases back, a soft line of light carries across, and the new one comes in with its
// handoff message. Less motion skips the move and simply opens the new chat. The engine does the work (app/handoff.mjs).
import { el, engine, on, emit, md, base, ico } from './link.js'
const SHUT = ['M4.5 4.5l7 7', 'M11.5 4.5l-7 7'], NOTE = ['M4.5 2.5h5l3 3v8h-8z', 'M9.5 2.5v3h3', 'M6.5 8.5h4', 'M6.5 11h4']
const STEP = ['write', 'save', 'open']
/// o: { S, act, toast, openChat, barTo, talkHere, own } from app.js. Returns item() for the thread, menu() for More, meter(), sync() and open().
export function freshChat({ S, act, toast, openChat, barTo, talkHere, own }) {
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./fresh.css', import.meta.url).href }))
  const st = new Map() /* chat id -> the newest step the engine told */, say = () => document.getElementById('say')
  const still = () => document.body.classList.contains('still') || matchMedia('(prefers-reduced-motion: reduce)').matches
  const adv = c => c?.fresh, can = c => !!adv(c) && (S.items.get(c.id) ?? []).some(i => i.k === 'user'), tail = a => (a?.why ?? '').split(' · ').slice(1).join(' · ')
  const going = c => ['write', 'save', 'open'].includes(st.get(c?.id)?.step), waits = c => !!adv(c)?.after || st.get(c?.id)?.step === 'after'
  const titleOf = (id, t) => S.chats.get(id)?.title ?? t, go = id => S.chats.has(id) ? openChat(id) : toast('That chat is no longer on the desktop.')
  /* the pill shows once per chat and level: kept in this screen's own storage */
  const seen = () => { try { return JSON.parse(localStorage.freshSeen || '[]') } catch { return [] } }, mark = k => { try { localStorage.freshSeen = JSON.stringify([...new Set([...seen(), k])].slice(-300)) } catch {} }

  // ---- in More, and on the memory line: always the recommendation in plain words
  const menu = (c, pick) => can(c) ? pick('Fresh chat', waits(c) ? 'Moves when this reply ends' : adv(c).why, () => open(c)) : null
  function meter(strip, c) { if (!strip || !can(c)) return strip; const a = adv(c)
    strip.append(el('button', { class: 'frchip lv-' + a.level, type: 'button', title: a.why + '. Press for a fresh chat that carries on from here.', onclick: e => { e.stopPropagation(); open(c) } }, el('span', {}, 'Fresh chat'), el('small', {}, waits(c) ? 'after this reply' : going(c) ? 'moving…' : a.head))); return strip }

  // ---- one quiet pill, when it would really help: once per chat and level, and gone with one press
  function pill(c, box) { const a = adv(c), k = c.id + ':' + a?.level, had = box.querySelector(':scope>.frpill')
    if (had?.dataset.k === k && a?.level === 'yes' && !card) return; had?.remove(); if (a?.level !== 'yes' || !can(c) || seen().includes(k) || going(c) || waits(c) || card) return
    const p = el('div', { class: 'frpill', 'data-k': k, title: a.why }, el('button', { class: 'frgo', type: 'button', onclick: e => { e.stopPropagation(); mark(k); p.remove(); open(c) } }, 'A fresh chat would help', el('span', { class: 'frarrow', 'aria-hidden': 'true' }, '→')),
      el('button', { class: 'frx', type: 'button', title: 'Not now', 'aria-label': 'Not now', onclick: e => { e.stopPropagation(); mark(k); p.classList.add('going'); setTimeout(() => p.remove(), still() ? 0 : 260) } }, ico(...SHUT)))
    box.append(p); setTimeout(() => { if (p.isConnected) mark(k) }, 4000) /* seen once it has been on screen a moment: never shown again for this level */ }
  /// app.js calls this whenever the chat's top part is drawn: the pill, and the card if it is open
  function sync(c, talk) { const box = talk?.querySelector?.('.threadbox'); if (!c || !box) return; pill(c, box); if (card && cardFor === c.id && card.parentNode !== talk) { talk.append(card); talk.classList.add('frdim') } }

  // ---- the card: what it recommends, what will happen, a note for the new chat, and Start or Not now. While Claude works: After this reply.
  let card = null, cardFor = null, note = ''
  function open(c) { if (!c) return; if (cardFor !== c.id) note = ''; shut(true); cardFor = c.id; card = el('div', { class: 'frbox', onpointerdown: e => { if (e.target === card && !going(c)) shut() } }); draw(); const talk = document.querySelector('.panel[data-id=chat] .body .talk:not(.overview)'); if (!talk || S.chat !== c.id) { card = null; cardFor = null; return } talk.querySelector('.frpill')?.remove(); talk.append(card); talk.classList.add('frdim') /* over the whole chat, so it fits on a small screen too */; setTimeout(() => card?.querySelector('textarea,.btn.main')?.focus({ preventScroll: true }), 60) }
  function shut(now) { const n = card, was = st.get(cardFor)?.step; if (was === 'bad' || was === 'off') st.delete(cardFor) /* closed: next time it starts afresh */; card = null; cardFor = null; document.querySelectorAll('.talk.frdim').forEach(b => b.classList.remove('frdim')); if (!n) return; if (now || still()) return n.remove(); n.classList.add('going'); setTimeout(() => n.remove(), 240) }
  const start = (c, after) => { st.set(c.id, { step: after ? 'after' : 'write' }); engine({ t: 'chat.fresh', id: c.id, note: note.trim(), after: !!after }); draw() }
  function draw() { const c = S.chats.get(cardFor); if (!card || !c) return; const a = adv(c) ?? { level: 'no', head: 'Not needed yet', why: 'Not needed yet' }, s = st.get(c.id) ?? {}, brain = S.prefs?.brain !== false
    const btn = (t, fn, cls = '') => act(t, fn, cls), quiet = t => el('p', { class: 'frsmall' }, t)
    let body
    if (going(c)) { const at = STEP.indexOf(s.step), label = { write: 'Writing the handoff…', save: s.brain === false || !brain ? 'Saving the note…' : 'Saving to the brain…', open: 'Opening the new chat…' }
      body = [el('h3', {}, 'Moving to a fresh chat'), el('ol', { class: 'frsteps', style: `--fill:${Math.round((at + .5) / STEP.length * 100)}%` }, STEP.map((k, i) => el('li', { class: i < at ? 'done' : i === at ? 'on' : '' }, label[k]))), quiet('This chat stays as it is.')] }
    else if (waits(c)) body = [el('h3', {}, 'After this reply'), el('p', { class: 'frwhy' }, 'Claude is still working. It moves to a fresh chat as soon as this reply ends.'), el('i', { class: 'frwait', 'aria-hidden': 'true' }), el('div', { class: 'btns' }, btn('Cancel', () => engine({ t: 'chat.fresh.cancel', id: c.id })), btn('Close', () => shut(), 'quiet'))]
    else if (s.step === 'bad') { const none = /nothing to carry over/i.test(s.why ?? '')
      body = [el('h3', {}, none ? 'Nothing to carry over yet' : 'It did not move yet'), el('div', { class: 'frbad' }, none ? 'Say something here first, then try again.' : s.why), el('div', { class: 'btns' }, !none && btn('Try again', () => start(c, c.busy), 'main'), btn(none ? 'Close' : 'Not now', () => { st.delete(c.id); shut() }))] }
    else body = [el('h3', {}, a.head), el('p', { class: 'frwhy' }, tail(a) || 'This chat still has plenty of room.'), s.step === 'off' && s.why ? quiet(s.why) : null,
      el('ul', { class: 'frwill' }, el('li', {}, brain ? 'Claude writes a short handoff note and saves it in your brain.' : 'Claude writes a short handoff note and keeps it in the app’s data folder.'), el('li', {}, `A new chat in ${base(c.cwd) || 'the same folder'} reads it and carries on. This one stays.`)),
      el('label', { class: 'frnote' }, el('span', {}, 'Anything to tell the new chat?'), el('textarea', { rows: 2, maxLength: 2000, placeholder: 'Optional', value: note, oninput: e => { note = e.target.value }, onkeydown: e => { if (e.key === 'Escape') { e.stopPropagation(); shut() } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); start(c, c.busy) } } })),
      c.busy ? quiet('Claude is working. Nothing is interrupted: it moves when this reply ends.') : null,
      el('div', { class: 'btns' }, c.busy ? btn('After this reply', () => start(c, true), 'main') : btn('Start fresh chat', () => start(c), 'main'), btn('Not now', () => shut()))]
    card.replaceChildren(el('div', { class: 'frcard lv-' + a.level + (going(c) ? ' busy' : ''), role: 'dialog', 'aria-label': 'Fresh chat', onkeydown: e => { if (e.key === 'Escape' && !going(c)) { e.stopPropagation(); shut() } } }, el('i', { class: 'frhalo', 'aria-hidden': 'true' }), el('small', { class: 'freye' }, 'Fresh chat'), body)) }
  addEventListener('keydown', e => { if (e.key === 'Escape' && card && !going(S.chats.get(cardFor)) && !e.defaultPrevented) { e.stopImmediatePropagation(); shut() } }, true)

  // ---- news from the engine: the steps, and the move
  on('chat.fresh', m => { st.set(m.id, m); if (m.step === 'done') { st.delete(m.id); return move(m) }
    if (cardFor === m.id) draw(); else if (own() && m.step === 'bad') { if (S.focus === 'chat' && S.chat === m.id) open(S.chats.get(m.id)); else toast('Fresh chat: ' + m.why) } else if (own() && m.step === 'off' && m.why) toast(m.why) })
  on('chat.meta', ({ chat: c }) => { if (cardFor === c.id) setTimeout(draw) })

  // ---- the move: the old thread eases back and dims, a soft line of light carries across, the new chat comes in behind it. About 0.85 s; a click ends it at once.
  function move(m) { if (!own()) return; const from = m.id, to = m.to, here = S.focus === 'chat' && S.chat === from, t = barTo(), box = say()
    const mine = t?.id === from, draft = mine && box?.value.trim() ? box.value : ''; if (draft) { box.value = ''; box.oninput?.() } shut(true)
    const land = () => { for (const x of [...(draft ? [{ text: draft }] : []), ...(m.moved ?? [])]) emit({ t: 'chat.takeback', id: to, text: x.text, pics: x.pics ?? [], had: x.had ?? 0 }); if (m.where) setTimeout(() => toast(m.where), 900) } /* your words and what waited go to the new chat's box */
    if (!here) { if (mine) talkHere(to); land(); toast('Carried on in ' + (m.title ?? 'a fresh chat') + '. It is in Conversations.'); return }
    const old = document.querySelector('.panel[data-id=chat] .body .talk:not(.overview)'), panel = old?.closest('.panel')
    if (!old || !panel || still()) { openChat(to); land(); return }
    const pr = panel.getBoundingClientRect(), r = old.getBoundingClientRect(), ghost = el('div', { class: 'frghost' }), beam = el('i', { class: 'frbeam' })
    const layer = el('div', { class: 'frmove', 'aria-hidden': 'true', style: `left:${r.left - pr.left - panel.clientLeft}px;top:${r.top - pr.top - panel.clientTop}px;width:${r.width}px;height:${r.height}px` }, ghost, beam)
    panel.insertBefore(layer, panel.lastChild) /* before the body: the screen redraws its first and last child, never this */; ghost.append(old); openChat(to); land()
    const neu = panel.querySelector('.body .talk:not(.overview)'), E = 'cubic-bezier(.65,0,.35,1)', D = 860, W = r.width, A = []
    const anim = (n, k) => { if (!n) return; const a = n.animate(k, { duration: D, fill: 'both' }); A.push(a); return a }
    anim(old, [{ offset: 0, transform: 'none', filter: 'none', opacity: 1 }, { offset: .28, transform: 'translateY(4px) scale(.975)', filter: 'brightness(.7) blur(.5px)', opacity: .92, easing: 'cubic-bezier(.4,0,.2,1)' }, { offset: 1, transform: 'translateY(10px) scale(.955)', filter: 'brightness(.42) blur(2px)', opacity: .55 }])
    anim(ghost, [{ offset: 0, clipPath: 'inset(0 0 0 0)' }, { offset: .2, clipPath: 'inset(0 0 0 0)', easing: E }, { offset: .86, clipPath: 'inset(0 0 0 100%)' }, { offset: 1, clipPath: 'inset(0 0 0 100%)' }])
    anim(neu, [{ offset: 0, clipPath: 'inset(0 100% 0 0)', opacity: 0, transform: 'translateY(10px) scale(1.006)' }, { offset: .2, clipPath: 'inset(0 100% 0 0)', opacity: .2, transform: 'translateY(10px) scale(1.006)', easing: E }, { offset: .86, clipPath: 'inset(0 0% 0 0)', opacity: 1, transform: 'translateY(2px) scale(1.001)', easing: 'cubic-bezier(.2,.8,.2,1)' }, { offset: 1, clipPath: 'inset(0 0% 0 0)', opacity: 1, transform: 'none' }])
    anim(beam, [{ offset: 0, transform: 'translateX(0)', opacity: 0 }, { offset: .2, transform: 'translateX(0)', opacity: .2, easing: E }, { offset: .3, opacity: 1 }, { offset: .78, opacity: 1 }, { offset: .86, transform: `translateX(${W}px)`, opacity: .8 }, { offset: 1, transform: `translateX(${W}px)`, opacity: 0 }])
    let over = false; const end = () => { if (over) return; over = true; removeEventListener('pointerdown', stop, true); removeEventListener('keydown', stop, true); for (const a of A) a.cancel(); layer.remove(); glow(to) }, stop = () => { for (const a of A) a.finish() }
    A[0].onfinish = end; A[0].oncancel = end; addEventListener('pointerdown', stop, true); addEventListener('keydown', stop, true); setTimeout(end, D + 600) /* never left half way */ }
  /* the handoff message lights up once when it arrives */
  const glow = id => { if (still()) return; const n = document.querySelector(`.thread[data-chat="${CSS.escape(id)}"] .handoff`); if (!n) return; n.classList.remove('arrive'); void n.offsetWidth; n.classList.add('arrive') }

  // ---- in the thread: the handoff message, the links both ways, and what the new chat asked the old one
  function item(i, c) {
    if (i.k === 'user' && i.hand) { const h = i.hand, first = String(i.text ?? '').split('\n\n')[0]
      return el('div', { class: 'handoff', 'data-u': i.u ?? '' }, el('div', { class: 'hohead' }, el('small', {}, 'Handoff'), el('span', {}, 'from ', el('button', { class: 'holink', type: 'button', title: 'Open the earlier chat', onclick: e => { e.stopPropagation(); go(h.from) } }, titleOf(h.from, h.title)))),
        el('p', { class: 'hotext' }, 'Carrying on from an earlier chat. Claude reads the handoff note, then says in two lines where things stand.'), h.note ? el('blockquote', { class: 'honote' }, h.note) : null,
        el('div', { class: 'hofoot' }, el('button', { class: 'fchip', type: 'button', title: h.path, onclick: e => { e.stopPropagation(); engine({ t: 'view.open', path: h.path, chat: c.id }) } }, ico(...NOTE), el('span', {}, 'Open the note')), el('small', {}, h.brain ? 'Saved in your brain' : 'Saved in the app’s data folder', ' · ', base(h.path)),
          el('details', { class: 'hosent' }, el('summary', {}, 'What was sent'), el('p', {}, first)))) }
    if (i.k === 'note' && i.to) return el('button', { class: 'frlink next', type: 'button', onclick: () => go(i.to) }, el('span', {}, 'Continued in'), el('b', {}, titleOf(i.to, i.text.replace(/^Continued in /, ''))), el('span', { class: 'frarrow', 'aria-hidden': 'true' }, '→'))
    if (i.k === 'note' && i.from) return el('button', { class: 'frlink prev', type: 'button', onclick: () => go(i.from) }, el('span', {}, 'Carried on from'), el('b', {}, titleOf(i.from, i.text.replace(/^Carried on from /, ''))), el('span', { class: 'frarrow', 'aria-hidden': 'true' }, '←'))
    if (i.k === 'tool' && i.name === 'AskOld') return el('details', { class: 'tool askold ' + i.state }, el('summary', {}, el('b', {}, 'Asked the old chat:'), ' ', i.sum), i.out ? el('div', { class: 'aoans' }, i.state === 'ok' ? md(i.out) : el('span', { class: 'muted' }, i.out)) : i.state === 'run' ? el('div', { class: 'aoans muted' }, 'Waiting for its answer') : null)
    return null
  }
  return { item, menu, meter, sync, open }
}
