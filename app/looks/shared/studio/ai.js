// Tiffany inside a studio: a slim glass column beside the work, with that studio's own conversation (app/studio/ai.mjs in the engine).
// You type or tap a suggestion; she answers in a few words while her steps light up as they run: a thin green edge while running, a tick
// when done, amber if one failed. "Open as chat" shows the whole conversation in the chat view. Folds to a thin strip; nothing loops while idle.
// Messages: {t:'studio.ask', app, text} out; {t:'studio.reply', app, text, steps, done} in. Also studio.recall / studio.past, studio.stop, studio.answer.
import { md } from '../link.js'

export const PROMPTS = {
  photo: ['Remove the background', 'Make it warmer', 'Add a title', 'Sharpen it a little'],
  video: ['Cut the pauses', 'Add a title card', 'Make a 30-second trailer', 'Add music under it'],
  motion: ['Make a 6-second intro for my channel', 'Add a lower third', 'Make the title type on', 'Animate a stat counter'],
  blender: ['Make a low-poly tree', 'Light it like sunset', 'Render the camera view'],
  godot: ['Make a small platformer', 'Add a jump', 'Play it'],
  discord: ['Catch me up', 'Draft a reply', 'Find…'], /* "…": it goes in the box for you to finish */
  browser: ['Summarise this page', 'Find on this page…', 'Compare tabs'],
  web: ['Build me a landing page for…', 'Make it work on phones', 'Add a pricing section', 'Check it on a phone'], /* studio: web */
}
const NAMES = { photo: 'Photo', video: 'Video', motion: 'Motion', blender: 'Blender', godot: 'Workstation Engine', discord: 'Discord', browser: 'the browser', web: 'Web' }
const HINT = { web: 'Say what the site is for and she builds it in front of you, section by section, with the code beside it.', discord: 'She reads this channel when you ask, and writes drafts into the box. Only you send.', browser: 'She reads this page when you ask, and can click and type for you. Passwords stay yours, and she asks before anything that pays.' }
const css = () => { if (document.querySelector('link[data-saip]')) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./ai.css', import.meta.url).href; l.dataset.saip = '1'; document.head.append(l) }

/* el, engine, on: from link.js; app: photo, video, blender, godot or discord; fill(text): where a "…" suggestion goes to be finished (its own box if not given) */
export function aiPanel({ el, engine, on, app, prompts = PROMPTS[app] ?? [], fill }) {
  css(); const KEY = 'studioAiShut.' + app
  let busy = false, now = null, asked = false, shut = (() => { try { return localStorage.getItem(KEY) === '1' } catch { return false } })()
  const log = el('div', { class: 'sailog', role: 'log', 'aria-live': 'polite' })
  const empty = el('div', { class: 'saiempty' }, el('b', {}, 'Ask Tiffany'), el('span', {}, HINT[app] ?? `Say what you want and she does it in ${NAMES[app]} while you watch.`))
  const text = el('textarea', { class: 'saitext', rows: 1, placeholder: 'Ask Tiffany to…', 'aria-label': `Ask Tiffany to do something in ${NAMES[app]}`, oninput: () => grow(), onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(text.value) } else if (e.key === 'Escape') { e.stopPropagation(); text.blur() } } })
  const go = el('button', { type: 'button', class: 'saigo', title: 'Send (Enter)', 'aria-label': 'Send', onclick: () => busy && !text.value.trim() ? engine({ t: 'studio.stop', app }) : send(text.value) })
  const start = t => { if (fill) return fill(t); setShut(false); text.value = t; grow(); requestAnimationFrame(() => { text.focus({ preventScroll: true }); text.setSelectionRange(t.length, t.length) }) }
  const sug = el('div', { class: 'saisug' }, prompts.map(p => el('button', { type: 'button', class: 'saichip', onclick: () => p.endsWith('…') ? start(p.slice(0, -1) + ' ') : send(p) }, p)))
  const fold = el('button', { type: 'button', class: 'saifold', title: 'Fold Tiffany away', 'aria-label': 'Fold Tiffany away', onclick: () => setShut(true) }, '›')
  const strip = el('button', { type: 'button', class: 'saistrip', title: 'Ask Tiffany', 'aria-label': 'Ask Tiffany', onclick: () => { setShut(false); focus() } }, el('i'), el('span', {}, 'Ask Tiffany'))
  const node = el('aside', { class: 'saip', 'data-app': app, 'aria-label': 'Tiffany in ' + NAMES[app] },
    el('div', { class: 'saihead' }, el('i', { class: 'saiorb' }), el('b', {}, 'Tiffany'), el('small', {}, 'in ' + NAMES[app]), el('div', { class: 'saigap' }), el('button', { type: 'button', class: 'saiopen', title: 'The whole conversation, in the chat view', onclick: () => engine({ t: 'studio.open-chat', app }) }, 'Open as chat'), fold),
    log, el('div', { class: 'saifoot' }, sug, el('div', { class: 'saibox' }, text, go)), strip)
  const grow = () => { text.style.height = 'auto'; text.style.height = Math.min(140, text.scrollHeight) + 'px'; mark() }
  const mark = () => { go.textContent = busy && !text.value.trim() ? 'Stop' : '↑'; go.classList.toggle('stop', busy && !text.value.trim()); go.title = go.ariaLabel = busy && !text.value.trim() ? 'Stop Tiffany' : 'Send (Enter)'; node.classList.toggle('busy', busy) }
  const setShut = v => { shut = v; node.classList.toggle('shut', v); try { localStorage.setItem(KEY, v ? '1' : '0') } catch {} node.dispatchEvent(new CustomEvent('fold', { bubbles: true, detail: v })) }
  const end = () => { log.scrollTop = log.scrollHeight }
  const bubble = (who, t) => { empty.remove(); const n = el('div', { class: 'saimsg ' + who }, who === 'you' ? el('p', {}, t) : md(t || '')); log.append(n); end(); return n }

  /* the answer coming in: its words so far, its steps, and a question for you if she needs your OK */
  const draw = m => {
    if (!now) { empty.remove(); now = el('div', { class: 'saimsg ai sailive' }, el('ol', { class: 'saisteps' }), el('div', { class: 'saiwords' }), el('div', { class: 'saiwait', hidden: true })); log.append(now) }
    const [ol, words, wait] = now.children, near = log.scrollHeight - log.scrollTop - log.clientHeight < 40
    ol.replaceChildren(...(m.steps ?? []).map(s => el('li', { class: s.state }, el('i'), el('span', {}, s.label))))
    words.replaceChildren(...(m.text ? [md(m.text)] : m.done ? [] : [el('p', { class: 'saithink' }, 'Thinking…')]))
    wait.hidden = !m.wait; if (m.wait) wait.replaceChildren(el('span', {}, 'Tiffany wants to: ' + m.wait.text), el('div', {}, el('button', { type: 'button', class: 'saiyes', onclick: () => engine({ t: 'studio.answer', app, rid: m.wait.rid, ok: true }) }, 'Allow'), el('button', { type: 'button', onclick: () => engine({ t: 'studio.answer', app, rid: m.wait.rid, ok: false }) }, 'No')))
    now.classList.toggle('waiting', !!m.wait); if (m.done) { now.classList.remove('sailive'); now = null } busy = !m.done; mark(); if (near || m.done) end()
  }
  function send(t) { t = String(t ?? '').trim(); if (!t) return; setShut(false); bubble('you', t); if (now) { now.classList.remove('sailive'); now = null } text.value = ''; grow(); busy = true; mark(); draw({ text: '', steps: [], done: false }); engine({ t: 'studio.ask', app, text: t }) }
  on('studio.reply', m => { if (m.app === app) draw(m) })
  on('studio.past', m => { if (m.app !== app || log.querySelector('.saimsg')) return; for (const i of m.items ?? []) bubble(i.who === 'you' ? 'you' : 'ai', i.text); if (m.now) draw(m.now) })
  function focus() { if (!asked) { asked = true; engine({ t: 'studio.recall', app }) } if (shut) setShut(false); requestAnimationFrame(() => text.focus({ preventScroll: true })) }
  log.append(empty); setShut(shut); mark()
  return { node, focus, recall: () => { if (!asked) { asked = true; engine({ t: 'studio.recall', app }) } }, fold: setShut, get shut() { return shut }, ask: send }
}
