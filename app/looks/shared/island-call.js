// The island's Discord call: who is in it, who is talking, who is muted, from the Discord app's own local connection (app/discordrpc.mjs
// tells {t:'discord.call'} and {t:'discord.rpc'}); nothing reads Discord's window.
//   - in the notch: Discord's segment becomes the faces of the people in the call, a green ring on whoever is talking, a red dot on anyone
//     muted (up to four, then +n)
//   - its click: the call card stretches out of the notch, the faces large with the clock at the right as windrobe's, and under them your
//     own buttons: mute, deafen, leave, open Discord. Each press is one command to Discord; nothing is pressed by itself.
//   - "Open Discord" brings the Discord app forward, or starts it.
// No call (or the call row not set up, or Discord not running): Discord's segment is its badge and unread count, as before.
import { el, engine, host, on as hear, clock } from './link.js'
import { glyph, G } from './island-face.js'

const MIC = '<rect x="5.6" y="1.8" width="4.8" height="8" rx="2.4" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" d="M3.4 7.8a4.6 4.6 0 0 0 9.2 0M8 12.4v2"/>'
const MICOFF = MIC + '<path stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M2.5 2.5l11 11"/>'
const EAR = '<path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M2.6 10V8a5.4 5.4 0 0 1 10.8 0v2"/><rect x="1.8" y="9" width="3.2" height="5" rx="1.3" fill="currentColor"/><rect x="11" y="9" width="3.2" height="5" rx="1.3" fill="currentColor"/>'
const EAROFF = EAR + '<path stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M2.5 2.5l11 11"/>'
const LEAVE = '<path fill="currentColor" d="M8 6.2c2.6 0 5 .8 6.3 2.1.5.5.5 1.2.1 1.7l-1 1.1c-.3.4-.9.5-1.4.3l-1.6-.7c-.4-.2-.6-.6-.6-1V8.4A9 9 0 0 0 8 8.1a9 9 0 0 0-1.8.3v1.3c0 .4-.2.8-.6 1l-1.6.7c-.5.2-1.1.1-1.4-.3l-1-1.1c-.4-.5-.4-1.2.1-1.7C3 7 5.4 6.2 8 6.2z"/>'

/* the Discord app forward, or started: Workstation.exe does it (as every Discord button does since the web Discord went) */
export async function bringDiscord() { host({ t: 'discord', on: true }); return true }

// ctx: { box, face, on(), say(text) }
export function call(ctx) {
  const { face } = ctx
  let C = { on: false, people: [], me: null, channel: null }, rpc = { state: 'off', why: '' }, card = null
  const listeners = new Set()
  hear('discord.call', m => { C = { on: !!m.on, people: Array.isArray(m.people) ? m.people : [], me: m.me ?? null, channel: m.channel ?? null }; for (const f of listeners) f(); if (face.kind() === 'call' && !C.on) { face.show(null); card = null } else if (card?.isConnected) paintCard() })
  hear('discord.rpc', m => { rpc = { state: m.state || 'off', why: m.why || '', client: m.client }; for (const f of listeners) f() })
  const meP = () => C.people.find(p => p.id === C.me) ?? null

  const faceOf = (p, big) => el('span', { class: 'cface' + (p.speaking ? ' talk' : '') + (p.mute || p.deaf ? ' muted' : '') + (big ? ' big' : ''), title: p.name + (p.speaking ? ', talking' : '') + (p.deaf ? ', deafened' : p.mute ? ', muted' : ''), 'data-id': p.id },
    el('img', { src: p.avatar, alt: '', draggable: 'false', referrerpolicy: 'no-referrer' }), el('i', { 'aria-hidden': 'true' }))
  /* the notch's Discord segment: faces while in a call */
  function paintSeg(seg) {
    let f = seg.querySelector('.idfaces'); if (!f) { f = el('span', { class: 'idfaces' }); seg.prepend(f) }
    seg.classList.toggle('incall', C.on && C.people.length > 0)
    if (!C.on) { f.replaceChildren(); return }
    const l = C.people.slice(0, 4), more = C.people.length - l.length
    const same = f.children.length === l.length + (more > 0 ? 1 : 0) && l.every((p, i) => f.children[i]?.dataset.id === p.id)
    if (same) { l.forEach((p, i) => { const n = f.children[i]; n.classList.toggle('talk', !!p.speaking); n.classList.toggle('muted', !!(p.mute || p.deaf)) }); return } /* only the rings change: nothing is drawn again */
    f.replaceChildren(...l.map(p => faceOf(p)), more > 0 ? el('span', { class: 'cmore' }, '+' + more) : null)
  }

  // ---- the call card
  let clockT = 0
  function open() {
    if (!C.on) return false
    card = el('div', { class: 'gcard gcall' })
    paintCard(true)
    const n = Math.min(6, C.people.length)
    face.show({ kind: 'call', node: card, w: Math.max(380, 110 + n * 66 + 110), h: 140, top: 0, glow: '88,101,242' })
    clearInterval(clockT); clockT = setInterval(() => { if (!card?.isConnected) { clearInterval(clockT); clockT = 0; return } const t = card.querySelector('.ctime'); if (t) t.textContent = clock(new Date()) }, 15000)
    return true
  }
  function paintCard(first) {
    if (!card) return
    const m = meP(), btn = (g, label, fn, on) => el('button', { class: 'cbtn' + (on ? ' on' : ''), type: 'button', title: label, 'aria-label': label, 'aria-pressed': String(!!on), onclick: e => { e.stopPropagation(); fn() } }, glyph(g))
    const l = C.people.slice(0, 6), more = C.people.length - l.length
    const row = card.querySelector('.cfaces')
    if (!first && row && row.children.length === l.length + (more > 0 ? 1 : 0) && l.every((p, i) => row.children[i]?.dataset.id === p.id)) {
      l.forEach((p, i) => { const n = row.children[i]; n.classList.toggle('talk', !!p.speaking); n.classList.toggle('muted', !!(p.mute || p.deaf)) })
      const b = card.querySelectorAll('.cbtn'); b[0]?.classList.toggle('on', !!m?.mute); b[1]?.classList.toggle('on', !!m?.deaf); return
    }
    card.replaceChildren(
      el('div', { class: 'ctop st' }, el('div', { class: 'cfaces' }, ...l.map(p => faceOf(p, true)), more > 0 ? el('span', { class: 'cmore big' }, '+' + more) : null), el('b', { class: 'ctime' }, clock(new Date()))),
      el('div', { class: 'cbar st' }, el('small', {}, C.channel?.name ? 'Voice · ' + C.channel.name : 'In a call'),
        el('span', { class: 'cbtns' },
          btn(m?.mute ? MICOFF : MIC, m?.mute ? 'Unmute' : 'Mute', () => engine({ t: 'discord.rpc.mute', on: !meP()?.mute }), m?.mute),
          btn(m?.deaf ? EAROFF : EAR, m?.deaf ? 'Undeafen' : 'Deafen', () => engine({ t: 'discord.rpc.deaf', on: !meP()?.deaf }), m?.deaf),
          el('button', { class: 'cbtn leave', type: 'button', title: 'Leave the call', 'aria-label': 'Leave the call', onclick: e => { e.stopPropagation(); engine({ t: 'discord.rpc.leave' }) } }, glyph(LEAVE)),
          el('button', { class: 'cbtn', type: 'button', title: 'Open Discord', 'aria-label': 'Open Discord', onclick: e => { e.stopPropagation(); bringDiscord() } }, glyph(G.chat)))))
  }
  /* the same row inside the Discord pill's card (#discall), when the pill is not in the notch */
  function row() {
    if (!C.on) return null
    const m = meP()
    return el('div', { class: 'dcall' }, el('div', { class: 'cfaces' }, ...C.people.slice(0, 6).map(p => faceOf(p, true))),
      el('div', { class: 'dacts' },
        el('button', { type: 'button', onclick: () => engine({ t: 'discord.rpc.mute', on: !meP()?.mute }) }, m?.mute ? 'Unmute' : 'Mute'),
        el('button', { type: 'button', onclick: () => engine({ t: 'discord.rpc.deaf', on: !meP()?.deaf }) }, m?.deaf ? 'Undeafen' : 'Deafen'),
        el('button', { type: 'button', onclick: () => engine({ t: 'discord.rpc.leave' }) }, 'Leave')))
  }
  engine({ t: 'discord.rpc.state' }) /* what it knows now, once */
  return { on: () => C.on, state: () => C, rpc: () => rpc, paintSeg, open, row, listen: f => listeners.add(f) }
}
