// More for the whole-desktop edition's quick settings (quick.js draws them with these): the night light tile as a real switch, the
// keyboard layout on the quick settings key (when there is more than one), "Safely remove" for USB drives (a row in the panel, and an
// answer on AutoPlay's card), and Windows Update's restart reminder: one calm card with Restart now, Tonight (an hour to tap) or Later.
// The shell core does the work (src/shell/NightLight.cs, Keyboards.cs, Eject.cs, UpdateNag.cs) and says what changed; this only draws.
// q: quick.js's own helpers and state, so these look and behave exactly like the rest of the panel.
import { on as hear } from './link.js'
import { calm, go, grow } from './motion.js' /* weight for the small things here (refinement pass 4) */

const css = () => { if (document.querySelector('link[data-quickmore]')) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./quickmore.css', import.meta.url).href; l.setAttribute('data-quickmore', ''); document.head.append(l) }
const hm = iso => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? String(iso) : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) }
const hourName = h => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const nightIco = '<path d="M19.6 14.7A8 8 0 0 1 9.3 4.4a8 8 0 1 0 10.3 10.3z"/>'
const ejectIco = '<path d="M12 4.6l7 8H5z"/><path d="M5 17.4h14"/>'
const updIco = '<path d="M19.4 12a7.4 7.4 0 1 1-2.2-5.3"/><path d="M19.6 3.8v3.9h-3.9"/><path d="M12 8.4v4l2.6 1.6"/>'

export function quickMore(q) {
  const { Q, ask, say, el, btn, ic, paint, paintKey, cards, placeCards } = q
  const stack = q.stack ?? (c => { cards.prepend(c); placeCards?.() }), unstack = q.unstack ?? (c => c.remove())
  const rowOf = l => document.querySelector(`#qs3d .qrow.qeject[data-letter="${CSS.escape(l)}"]`)
  /* a mistake: a shake side to side that dies away (a damped spring, half a second) */
  const shake = (n, px = 7) => { if (calm() || !n) return; const f = []; for (let i = 0; i <= 30; i++) { const t = i / 30 * .5; f.push({ translate: `${i === 30 ? 0 : (px * Math.exp(-t * 7) * Math.sin(t * 2 * Math.PI * 6)).toFixed(2)}px 0` }) } n.animate(f, { duration: 500 }) }
  css()
  let drives = null, ejecting = new Map() /* letter -> {state: 'busy'|'safe'|'used', words} */, notice = null

  // ---- night light: the tile switches it; its arrow opens the night light page (strength, when it comes on)
  function night() {
    const n = Q.nightLight ?? {}, on = n.on === true, next = n.next
    const sub = n.on == null ? 'Unknown' : (on ? 'On' : 'Off') + (next?.at && n.schedule !== 'off' ? (next.on ? ' · on at ' : ' until ') + hm(next.at) : '') + (n.fading ? (on ? ' · warming' : ' · fading out') : '')
    return ['night', nightIco, 'Night light', sub, on, () => toggle(!on), { fn: () => q.open('nightlight'), always: true }]
  }
  async function toggle(on) {
    Q.nightLight = { ...Q.nightLight, on }; paint() /* the tile answers at once; the core's answer follows */
    const r = await ask('nightlight.set', { on })
    if (!r.ok) { Q.nightLight = { ...Q.nightLight, on: !on }; say(r.error || 'Night light could not be switched.'); paint(); return }
    if (r.data?.nightLight) Q.nightLight = r.data.nightLight
    if (r.data?.dry) say('Test copy: night light was not really switched.')
    paint()
  }

  // ---- the keyboard layout in use, drawn on the quick settings key beside the network and sound (only with more than one)
  function keyPart() {
    const k = Q.keyboard; if (!k?.many || !k.current?.tag) return null
    return `<text x="12" y="16.2" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="${k.current.tag.length > 3 ? 8.6 : 10.4}" font-weight="700" letter-spacing=".2" fill="#000" stroke="none">${k.current.tag.replace(/[^A-Z0-9]/g, '')}</text>`
  }
  const keyWords = () => { const k = Q.keyboard, c = k?.current; return k?.many && c ? 'Keyboard: ' + c.tag + (c.sub && c.sub !== c.tag ? ' (' + c.sub + ')' : '') : null } /* short: the key's name has the network and sound too */

  // ---- "Safely remove": a row for each drive that can come out, while there is one
  async function readDrives() { const r = await ask('drive.removable'); if (r.ok) { drives = Array.isArray(r.data) ? r.data : []; for (const l of ejecting.keys()) if (!drives.some(d => d.letter === l) && ejecting.get(l).state !== 'safe') ejecting.delete(l); paint() } }
  const label = d => (d.label || d.name || 'USB drive') + ' (' + d.letter + ':)'
  async function eject(d, from) {
    ejecting.set(d.letter, { state: 'busy', words: 'Getting it ready to come out…' }); paint(); from?.()
    const r = await ask('drive.eject', { letter: d.letter })
    let s
    if (!r.ok) s = { state: 'used', words: r.error || 'It could not be taken out.' }
    else if (r.data?.dry) s = { state: 'used', words: 'Test copy: it was not really taken out.' }
    else if (r.data?.done) s = { state: 'safe', words: 'Safe to remove ' + label(d) + '.' }
    else s = { state: 'used', words: r.data?.why || 'In use. Close what is using it, then try again.' }
    ejecting.set(d.letter, s); paint(); say(s.state === 'safe' ? s.words : label(d) + ': ' + s.words); react(d.letter, s.state)
    if (s.state === 'safe') setTimeout(() => { ejecting.delete(d.letter); readDrives() }, 4000)
    return s
  }
  /* the row answers: safe, its drive rises up out of the row as if pulled out and a green light washes along it while the tick pops in;
     in use, it shakes its head once and the words glow amber */
  function react(l, state) {
    const r = rowOf(l); if (!r || calm()) return
    if (state === 'safe') { go(r.querySelector('.qicon'), [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-9px) scale(.9)', opacity: .25, offset: .45 }, { transform: 'none', opacity: 1 }], 'land', { duration: 620 }); r.classList.remove('wash'); void r.offsetWidth; r.classList.add('wash') }
    else if (state === 'used') { shake(r); go(r.querySelector('small'), [{ textShadow: '0 0 10px rgba(255,179,92,.9)' }, { textShadow: '0 0 0 transparent' }], 'glide', { duration: 700, easing: 'ease-out' }) }
  }
  function rows() {
    if (drives === null) { readDrives(); return [] }
    const out = []
    for (const d of drives) {
      const e = ejecting.get(d.letter)
      out.push(el('div', { class: 'qrow qeject' + (e ? ' ' + e.state : ''), 'data-letter': d.letter },
        el('span', { class: 'qicon still' }, ic(ejectIco)),
        el('span', { class: 'qcut' }, el('b', {}, label(d)), el('small', { 'aria-live': 'polite' }, e ? e.words : d.name)),
        e?.state === 'safe' ? ic('<path d="M5 12.6l4.4 4.4L19 7.4"/>', 'qok') : btn('eject:' + d.letter, e?.state === 'busy' ? 'Wait…' : e?.state === 'used' ? 'Try again' : 'Safely remove', () => eject(d), 'qchip', { disabled: e?.state === 'busy' })))
    }
    for (const [l, e] of ejecting) if (e.state === 'safe' && !drives.some(d => d.letter === l)) out.push(el('div', { class: 'qrow qeject safe' }, el('span', { class: 'qicon still' }, ic(ejectIco)), el('span', { class: 'qcut' }, el('b', {}, 'Safe to remove'), el('small', {}, e.words)), ic('<path d="M5 12.6l4.4 4.4L19 7.4"/>', 'qok')))
    return out
  }
  /* AutoPlay's card: one more answer, for taking the drive straight out again */
  const autoplay = (d, end) => d.kind === 'removable' || d.kind === 'cdrom' ? btn('eject', 'Safely remove', async () => { const s = await eject({ letter: d.letter, label: d.label, name: '' }); if (s.state === 'safe') end() }) : null

  // ---- Windows Update: the restart reminder card
  function showNotice(d) {
    notice?.remove()
    const card = el('div', { class: 'ap glass3d qupd', role: 'alertdialog', 'aria-label': 'Updates are ready: restart to finish them' })
    const gone = () => { card.classList.add('gone'); setTimeout(() => unstack(card), 260); if (notice === card) notice = null }
    const head = (title, small) => el('div', { class: 'aphead' }, ic(updIco, 'big'), el('span', {}, el('b', {}, title), small && el('small', {}, small)))
    /* a new step (the hours, back, the answer): the card's height follows on a spring and the new words slide in from the way you went */
    const turn = (fwd, ...kids) => { const h0 = card.isConnected ? card.offsetHeight : null; card.replaceChildren(...kids); if (h0 == null || calm()) return; grow(card, h0, 'land'); for (const n of card.children) go(n, [{ opacity: 0, transform: `translateX(${fwd ? 18 : -18}px)` }, { opacity: 1, transform: 'none' }], 'pane', { fill: 'backwards' }) }
    const main = (fwd = false) => turn(fwd, head('Updates are ready', 'Restart to finish installing them. Your apps open again afterwards.'),
      el('div', { class: 'btns three' }, btn('upd-now', 'Restart now', now, 'main'), btn('upd-tonight', 'Tonight', hours), btn('upd-later', 'Later', later)))
    const hours = () => turn(true, head('Restart tonight at…', 'Only if updates are still waiting, and not while you are using the PC.'),
      el('div', { class: 'qhours', role: 'group', 'aria-label': 'Hour' }, (d.hours ?? [21, 22, 23, 0, 1, 2, 3, 4]).map((h, i) => btn('upd-h' + h, hourName(h), () => tonight(h), h === 3 ? 'qchip main' : 'qchip', { style: `--i:${i}` }))),
      el('div', { class: 'btns' }, btn('upd-back', 'Back', () => main())))
    async function now() { card.classList.add('busy'); const r = await ask('update.nag.answer', { answer: 'now' }); if (!r.ok) { say(r.error || 'It could not restart.'); card.classList.remove('busy'); return } if (r.data?.dry) { say('Test copy: the PC was not really restarted.'); gone() } }
    async function tonight(h) { const r = await ask('update.nag.answer', { answer: 'tonight', hour: h }); if (!r.ok) return say(r.error || 'That did not work.'); turn(true, head('Restarting tonight at ' + hourName(h), r.data?.dry ? 'Test copy: nothing was set.' : 'If you are still using the PC then, it waits.'), el('div', { class: 'btns' }, btn('upd-ok', 'OK', gone, 'main'), btn('upd-cancel', 'Not tonight', async () => { await ask('update.nag.answer', { answer: 'cancel' }); gone() }))) }
    async function later() { const r = await ask('update.nag.answer', { answer: 'later' }); if (!r.ok) say(r.error || 'That did not work.'); gone() }
    main(); notice = card; card.gone = gone; stack(card); arrive(card)
  }
  /* a reminder arrives as AutoPlay's cards do, thrown in from the side to land on the pile, and its round arrow turns into place */
  function arrive(card) {
    if (calm()) return; go(card, [{ opacity: 0, transform: 'translateX(56px) scale(.95)' }, { opacity: 1, transform: 'none' }], 'land', { v0: 1.6 })
    const i = card.querySelector('.aphead .qi'); if (i) go(i, [{ transform: 'rotate(-200deg) scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], 'land', { delay: 60, fill: 'backwards' })
  }
  function soon(d) {
    notice?.remove()
    const card = el('div', { class: 'ap glass3d qupd', role: 'alertdialog', 'aria-label': 'Restarting for updates soon' })
    card.replaceChildren(el('div', { class: 'aphead' }, ic(updIco, 'big'), el('span', {}, el('b', {}, 'Restarting for updates at ' + hm(d.at)), el('small', {}, 'Save what you are working on. Your apps open again afterwards.'))),
      el('div', { class: 'btns' }, btn('upd-ok', 'OK', () => card.gone(), 'main'), btn('upd-cancel', 'Not tonight', async () => { await ask('update.nag.answer', { answer: 'cancel' }); card.gone() })))
    card.gone = () => { card.classList.add('gone'); setTimeout(() => unstack(card), 260); if (notice === card) notice = null }
    notice = card; stack(card); arrive(card)
  }

  hear('shell.ev', m => {
    const d = m.data ?? {}
    if (m.ev === 'drive.added' || m.ev === 'drive.removed' || m.ev === 'drive.ejected') { if (m.ev === 'drive.ejected') ejecting.set(d.letter, { state: 'safe', words: 'Safe to remove ' + (d.name || d.letter + ':') + '.' }); readDrives() }
    else if (m.ev === 'update.restart') { if (d.show) showNotice(d); else if (d.pending === false) notice?.gone?.() }
    else if (m.ev === 'update.restart.soon') soon(d)
    else if (m.ev === 'update.restart.later' && d.why) say(d.why)
  })
  return { night, keyPart, keyWords, rows, autoplay, opened: readDrives, get notice() { return notice } }
}
