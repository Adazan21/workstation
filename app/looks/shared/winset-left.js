// Two more Windows settings pages (winset.js draws them with these): Night light (on or off, how warm, and when: sunset to sunrise or
// hours you pick) and Keyboards (your layouts, adding and removing one, which one is used first, switching, and Windows + Space). Windows'
// own night light and its list of layouts need Explorer, so the shell core does both itself (src/shell/NightLight.cs, Keyboards.cs);
// these pages give every choice a button, switch or slider to tap. t: winset.js's own small helpers, so they look like the others.
import { sure } from './dialog.js'
import { on as hear } from './link.js'
import { calm, go, placesBy, flip as glide } from './motion.js'
import { pop } from './own.js' /* the shared weight (refinement pass 4): a switch's knob with mass comes from winset.js (own.js knob) */

export const LEFT_PAGES = [['nightlight', 'Night light', 'Warmer colours at night'], ['keyboards', 'Keyboards', 'Layouts, Windows + Space']]
const css = () => { if (document.querySelector('link[data-winset-left]')) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./winset-left.css', import.meta.url).href; l.setAttribute('data-winset-left', ''); document.head.append(l) }
const hm = s => { if (!s) return ''; const [h, m] = String(s).slice(0, 5).split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) }
const at = iso => { const d = new Date(iso), n = new Date(); return (d.toDateString() === n.toDateString() ? 'today' : d.toDateString() === new Date(+n + 864e5).toDateString() ? 'tomorrow' : d.toLocaleDateString([], { weekday: 'long' })) + ' at ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) }
const TIMES = Array.from({ length: 96 }, (_, i) => { const v = String(Math.floor(i / 4)).padStart(2, '0') + ':' + String(i % 4 * 15).padStart(2, '0'); return [v, hm(v)] })
const SCHED = [['off', 'Only when I switch it', 'On and off by hand'], ['sun', 'Sunset to sunrise', ''], ['hours', 'Set hours', 'From and to times you pick']]

export function leftPages(t) {
  const { el, say, btn, row, flip, select, ask, toast, D, draw, load } = t
  css()
  let q = '', found = null, finding = 0, slide = null /* the strength under the finger, so a reading never pulls it away */
  /* keyboards: a row drops in the first time it shows; drawn again it is the same row, so it does not rise again but glides to its new
     place (by its layout's id); the one just switched to lights up with a pop */
  let seen = new Set(), was = null, lit = null
  const rowKey = n => n.dataset.row
  const before = () => { was = placesBy(document.querySelectorAll('.winset .wl-kb[data-row]'), rowKey) }
  const after = () => { if (!was || calm()) { was = null; return } const w = was; was = null; requestAnimationFrame(() => glide(w, [...document.querySelectorAll('.winset .wl-kb[data-row]')].filter(n => w.has(rowKey(n))), { key: rowKey })) }
  const fresh = id => { const n = !seen.has(id); seen.add(id); return n }

  // ---- Night light
  const nlSet = async o => { const r = await ask('nightlight.set', o); if (!r.ok) { toast(r.error || 'That did not work.'); return r } if (r.data?.nightLight && D.nightlight) Object.assign(D.nightlight, r.data.nightLight); if (r.data?.dry) toast('Test copy: night light was not really changed.'); if (slide == null) draw(); return r } /* never redrawn under a dragging finger */
  /* switched: the little sun swells and settles as it lights (or dims a touch as it cools), and a warm glow blooms out of the card */
  function glow(card, on) {
    if (!card || calm()) return; const sun = card.querySelector('.wl-sun')
    sun?.animate([{ transform: on ? 'scale(.82)' : 'scale(1.08)' }, { transform: on ? 'scale(1.16)' : 'scale(.94)', offset: .3 }, { transform: 'none' }], { duration: 640, easing: 'cubic-bezier(.3,.7,.3,1)', id: 'w:sun' })
    if (on) card.animate([{ boxShadow: '0 0 0 1px rgba(255,190,120,.5),0 0 40px -6px rgba(255,157,60,.75)' }, { boxShadow: '0 0 0 0 transparent' }], { duration: 1100, easing: 'ease-out', id: 'w:bloom' })
  }
  function nightlight(d) {
    seen = new Set()
    const on = d.on === true, out = []
    const warm = Math.round(d.strength ?? 48)
    out.push(el('div', { class: 'ws-status wl-night' + (on ? ' on' : ' off'), style: `--warm:${warm / 100}` },
      el('span', { class: 'wl-sun', 'aria-hidden': 'true' }),
      el('div', {}, el('b', {}, on ? (d.fading ? 'Night light is coming on' : 'Night light is on') : 'Night light is off'),
        el('small', {}, d.schedule !== 'off' && d.next?.at ? (d.next.on ? 'It comes on by itself ' : 'It goes off by itself ') + at(d.next.at) + '.' : on ? 'Warmer colours, easier on your eyes at night.' : 'Switch it on for warmer colours in the evening.')),
      el('input', { type: 'checkbox', role: 'switch', class: 'wl-switch', checked: on, 'aria-label': 'Night light', 'data-k': 'nl-on', onchange: e => { glow(e.target.closest('.wl-night'), e.target.checked); nlSet({ on: e.target.checked }) } })))
    if (d.why) out.push(say(d.why))
    // how warm: a slider that answers as you drag (the screens glide to it)
    const v = slide ?? warm
    const r = el('input', { type: 'range', min: '0', max: '100', step: '1', value: String(v), class: 'wl-range', 'aria-label': 'Strength', 'data-k': 'nl-strength', style: `--v:${v}%` })
    let timer = 0
    r.addEventListener('input', () => { slide = +r.value; r.style.setProperty('--v', r.value + '%'); r.closest('.ws-row')?.querySelector('.wl-k')?.replaceChildren(String(6500 - slide * 53) + ' K'); r.closest('.ws-main,.winset')?.querySelector('.wl-night')?.style.setProperty('--warm', String(slide / 100)) /* the sun and the glow warm as the hand moves */; if (!timer) timer = setTimeout(() => { timer = 0; nlSet({ strength: slide }) }, 120) })
    r.addEventListener('change', () => { clearTimeout(timer); timer = 0; const s = +r.value; slide = null; nlSet({ strength: s }) })
    out.push(el('h4', {}, 'How warm'), el('div', { class: 'set ws-row wl-strength', style: 'cursor:default' }, el('span', {}, el('b', {}, 'Strength'), el('small', {}, on ? 'Your screens change as you move it.' : 'Takes effect when night light is on.')), el('div', { class: 'ws-right wl-slide' }, el('span', { class: 'wl-cool', 'aria-hidden': 'true' }), r, el('small', { class: 'wl-k' }, (6500 - v * 53) + ' K'))))
    // when
    out.push(el('h4', {}, 'When'), el('div', { class: 'choose ws-choose wl-when' }, SCHED.map(([id, name, note]) => el('button', { type: 'button', 'aria-pressed': d.schedule === id, 'data-k': 'nl-sched:' + id, onclick: () => d.schedule !== id && nlSet({ schedule: id }) }, el('b', {}, name), el('small', {}, id === 'sun' ? (d.sunset ? 'Tonight ' + hm(d.sunset) + ' to ' + hm(d.sunrise) : 'Where the sun sets near you') : note)))))
    if (d.schedule === 'hours') out.push(row('Turn on', '', select('Turn on at', TIMES, TIMES.some(x => x[0] === d.from) ? d.from : '21:00', v => nlSet({ from: v }))), row('Turn off', '', select('Turn off at', TIMES, TIMES.some(x => x[0] === d.to) ? d.to : '07:00', v => nlSet({ to: v }))))
    if (d.schedule === 'sun') out.push(say('Sunset and sunrise are worked out for ' + (d.sunFrom === 'time zone' ? 'your time zone\'s main city' : d.sunFrom === 'region' ? 'your country' : 'your time zone') + ', with no location needed.'))
    out.push(say('The same choice is kept in Windows\' own settings, so the normal Windows desktop carries on with it.'))
    return out
  }

  // ---- Keyboards
  const kb = async (what, o, okWords) => { if (what === 'keyboard.switch') lit = o.layout; before(); const r = await ask(what, o); if (!r.ok) { was = null; toast(r.error || 'That did not work.'); return r } if (r.data?.dry) toast('Test copy: nothing was changed.'); else if (r.data?.already) toast('That one is in your list already.'); else if (okWords) toast(okWords); await load('keyboards'); return r }
  function keyboards(d) {
    const L = d.layouts ?? [], out = []
    if (!document.querySelector('.winset .wl-kbs')) seen = new Set() /* the page is new: every row drops in */
    let n = 0; const rise = id => fresh(id) ? ' wl-new' : '', order = id => seen.has(id) ? '' : `;--i:${n++}`
    const tags = []
    out.push(el('div', { class: 'wl-kbs', role: 'list' }, L.map((k, i) => el('div', { class: 'set ws-row wl-kb' + (k.current ? ' cur' : '') + rise('l' + k.id), role: 'listitem', 'data-row': 'l' + k.id, style: `cursor:default;--i:${i}` },
      (t => { if (k.current && lit === k.id) tags.push(t); return t })(el('span', { class: 'wl-tag', 'aria-hidden': 'true' }, k.tag)),
      el('span', {}, el('b', {}, k.name), el('small', {}, k.layout + (k.current ? ' · in use' : '') + (k.default ? ' · used first' : ''))),
      el('div', { class: 'ws-right' }, !k.current && btn('Use now', () => kb('keyboard.switch', { layout: k.id }, 'Switched to ' + k.layout + '.'), false, { 'data-k': 'kb-use:' + k.id }),
        !k.default && L.length > 1 && btn('Use first', () => kb('keyboard.default', { layout: k.id }, k.layout + ' is used first now.'), false, { 'data-k': 'kb-first:' + k.id }),
        L.length > 1 && btn('Remove', async () => { if (!await sure({ title: 'Remove ' + k.layout + '?', text: 'You can add it again at any time.', ok: 'Remove', no: 'Keep it' })) return; out1('l' + k.id); kb('keyboard.remove', { layout: k.id }, k.layout + ' was removed.') }, false, { 'data-k': 'kb-rm:' + k.id }))))))
    if (tags.length) { lit = null; requestAnimationFrame(() => { for (const t of tags) { pop(t, 1.3, 'pop'); if (!calm()) t.animate([{ boxShadow: '0 0 26px 2px var(--blue)' }, {}], { duration: 800, easing: 'ease-out' }) } }) } /* the one in use now lights with a pop */
    if (L.length > 1) out.push(say('Switch between them with Windows + Space: hold Windows and tap Space to go down the list, let go to switch.'))
    out.push(flip('Our own Windows + Space list', 'Windows draws its list with Explorer, so with no Explorer the desktop shows its own. Off: Windows + Space is left to Windows.', d.own !== false, on => kb('keyboard.own', { own: on }), { 'data-k': 'kb-own' }))
    // adding one: a search over every layout Windows has
    out.push(el('h4', {}, 'Add a keyboard'))
    const box = el('input', { type: 'search', class: 'wl-find', placeholder: 'Language or layout, like German or Dvorak', 'aria-label': 'Find a keyboard layout', value: q, 'data-k': 'kb-find' })
    box.addEventListener('input', () => { q = box.value; clearTimeout(finding); finding = setTimeout(find, 140) })
    out.push(el('div', { class: 'set ws-row', style: 'cursor:default' }, box))
    if (!found && !finding) find()
    const list = (found ?? []).slice(0, 40)
    if (found && !list.length) out.push(say('No keyboard layout matches "' + q + '".'))
    out.push(el('div', { class: 'wl-found' }, list.map((x, i) => el('div', { class: 'set ws-row wl-kb' + rise('f' + x.id), 'data-row': 'f' + x.id, style: `cursor:default` + order('f' + x.id) }, el('span', { class: 'wl-tag', 'aria-hidden': 'true' }, x.tag), el('span', {}, el('b', {}, x.layout), el('small', {}, x.name + (x.kind === 'ime' ? ' · input method' : ''))),
      el('div', { class: 'ws-right' }, x.added ? el('small', { class: 'muted' }, 'In your list') : btn('Add', () => kb('keyboard.add', { layout: x.id }, x.layout + ' was added.').then(() => { found = null; draw() }), false, { 'data-k': 'kb-add:' + x.id }))))))
    if (found && found.length > list.length) out.push(say((found.length - list.length) + ' more: type a little more to find yours.'))
    for (const x of list) seen.add('f' + x.id)
    after(); return out
  }
  async function find() { const r = await ask('keyboard.available', { q }); finding = 0; found = r.ok ? r.data.layouts : []; if (t.page() === 'keyboards') { before(); draw() } }
  /* a row on its way out: it slides off to the side and fades; once the list is drawn again the rest glide up into its room */
  function out1(id) { const r = document.querySelector(`.winset .wl-kb[data-row="${CSS.escape(id)}"]`); if (!r || calm()) return; r.style.pointerEvents = 'none'; r.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(40px)' }], { duration: 200, easing: 'cubic-bezier(.55,0,.85,.4)', fill: 'forwards' }) }

  hear('shell.ev', m => { const d = m.data ?? {}; if (m.ev === 'quick.changed' && d.what === 'nightLight' && D.nightlight && slide == null) { Object.assign(D.nightlight, d.nightLight); if (t.page() === 'nightlight') draw() } else if (m.ev === 'quick.changed' && d.what === 'keyboard' && t.page() === 'keyboards') load('keyboards') })
  return { read: { nightlight: () => ask('nightlight.state'), keyboards: () => ask('keyboard.list') }, body: { nightlight, keyboards } }
}
