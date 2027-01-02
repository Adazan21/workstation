// Help: a small "?" on each main screen that says in a few lines what the screen is and the two or three things you can do there.
// Open screens show it in their header (app.js paint), Home has one in the bottom corner beside the bar, Game mode one in its top row.
// Each text: the first line says what it is, the others what you can do. A <button>, so the Spotify pill keeps clear of it (pill.js).
import { el } from './link.js'
export const HELP = {
  core: 'Home: what needs you, at a glance.\nRest the mouse on a name round the edge to see more, and click to open it.\nType in the bar to ask Claude, open an app, or run a > command.\nThe keys on the bar: your AI team, voice, Game mode, Discord and Settings.',
  chat: 'Every conversation, kept with the AI that runs it.\nAll shows them together, each marked Claude, Codex or Grok. Drag a tab to put them in the order you like.\nDrop a conversation on Claude, Codex or Grok to hand it to that AI.\nYou can send another message while it works: it waits its turn. Take back puts it in the box again.\nWhen it asks you something, tap an answer or type your own.\nDelete on a row removes it from this desktop. A chat that is also in the Claude app stays there.',
  files: 'The files of the project you are working in.\nClick a folder to go in, or a file to read and change it.\nAsk Claude about it starts a chat about the open file.',
  studio: 'Photo, Video, 3D and Games, with Tiffany working beside you.\nOpen one, then tell Tiffany in the bar what to make.\nYour recent work shows under each.',
  skills: 'Quick ways to begin in the project you are in.\nPick one and it starts a new conversation.\nYour own skills show here too.',
  brain: 'What your chats remember: notes on your projects and choices.\nPick a page on the left to read or change it.\nChats add notes as they work. The folder opens in Obsidian too.',
  pc: 'How hard your PC is working right now.\nThe list shows what is running: sort it, or find a program.\nA stuck program can be ended from its row.\nScan and optimise looks over the whole PC and suggests fixes. Nothing changes until you approve one.',
  use: 'Tokens are the pieces of text a model reads and writes. The big number counts both, so it climbs while work is being read as well as written.\nThis page also shows how many were written.\nThe bars are your plan\'s limits: the session one resets every few hours, the weekly ones each week.\nThe mark on each bar is where you would be if you used it evenly.',
  runs: 'Things set to happen later.\nScheduled jobs in your chats, and messages you chose to send later.\nThe clock shows the day; lit posts are hours with something due.',
  apps: 'The files on your desktop and the apps on this PC.\nClick one to open it, or find any app with the search box.\nPinned apps stay at the top.',
  term: 'Commands you ran from the bar.\nType > and a command in the bar to run it in this folder.\nBack closes it.',
  games: 'Game mode: your games, ready to play with a controller or the mouse.\nPick a game and press Play. The tabs at the top sort them; Mods opens CurseForge and the Steam Workshop.\nAchievements, beside Play, shows what you have unlocked in a Steam or Xbox game.\nAccounts switches Steam account; Workstation takes you back.\nWhile you play, Win+G opens the Game Bar: frames a second, screenshots and clips, each app\'s sound.',
}
const CSS = `.qhelp{flex:none;display:grid;place-items:center;width:30px;height:30px;padding:0;border:0;border-radius:50%;color:rgba(235,242,255,.7);font:600 calc(14px*var(--z,1))/1 'Segoe UI Variable Text','Segoe UI',sans-serif;background:rgba(10,14,22,.55);box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 0 0 1px rgba(255,255,255,.06),0 0 18px -6px rgba(120,170,255,.35);cursor:pointer;transition:color .25s,box-shadow .3s,background .3s}
.qhelp:hover,.qhelp:focus-visible,.qhelp[aria-expanded=true]{color:#fff;background:rgba(20,28,44,.7);box-shadow:inset 0 1px 0 rgba(255,255,255,.2),0 0 0 1px rgba(140,185,255,.25),0 0 22px -2px rgba(120,170,255,.55)}
#top>.qhelp{padding:0;width:1.9em;height:1.9em;border-radius:50%;font-size:.8em;color:rgba(235,242,255,.7)}#top>.qhelp:hover{background:rgba(20,28,44,.7)}
#qhelp-home{position:fixed;z-index:5;right:calc(30px + var(--dright,0px));bottom:41px;transition:opacity .35s,color .25s,box-shadow .3s,background .3s}body.in #qhelp-home,body.gaming #qhelp-home,body.side #qhelp-home{opacity:0;visibility:hidden;pointer-events:none}body.oled.rest #qhelp-home{opacity:.32}
.qcard{position:fixed;z-index:60;width:min(380px,calc(100vw - 40px));padding:16px 18px 14px;border-radius:18px;background:rgba(8,12,20,.8);-webkit-backdrop-filter:blur(18px) saturate(1.3);backdrop-filter:blur(18px) saturate(1.3);box-shadow:0 0 0 1px rgba(255,255,255,.07),inset 0 1px 0 rgba(255,255,255,.08),0 0 34px -10px rgba(120,170,255,.45),0 24px 70px rgba(0,0,0,.55);color:rgba(220,228,242,.86);font:calc(14px*var(--z,1))/1.5 'Segoe UI Variable Text','Segoe UI',sans-serif;animation:qin .28s cubic-bezier(.2,.85,.2,1)}
.qcard b{display:block;margin-bottom:6px;color:#fff;font-size:calc(15px*var(--z,1));font-weight:600}.qcard p{margin:0;padding:3px 0 3px 16px;position:relative}.qcard p::before{content:'';position:absolute;left:0;top:.42em;width:11px;height:11px;background:radial-gradient(closest-side,rgba(150,190,255,.95),rgba(120,170,255,.35) 45%,rgba(120,170,255,0))}
@keyframes qin{from{opacity:0;transform:translateY(8px) scale(.98)}}body.still .qcard{animation:none}body.lite .qcard{-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.helptext{white-space:pre-line;border:0!important;background:rgba(91,155,255,.06)!important;box-shadow:0 0 0 1px rgba(120,170,255,.14),0 0 26px -10px rgba(120,170,255,.5)}.helptext::first-line{color:var(--text,#fff);font-weight:600}
.panel header .help{border:0!important;background:rgba(255,255,255,.04);box-shadow:inset 0 1px 0 rgba(255,255,255,.1),0 0 14px -6px rgba(120,170,255,.4)}.panel header .help:hover,.panel header .help[aria-expanded=true]{box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 0 18px -3px rgba(120,170,255,.6)}`
let styled = false
const style = () => { if (styled) return; styled = true; document.head.append(el('style', {}, CSS)) }
style() /* every screen that shows help, the side monitors' open screens included */
/// a "?" that opens the card for one screen. where(card) places the card next to it; id: which text.
export function helpButton(id, where, attrs = {}) {
  style(); let card = null
  const shut = () => { card?.remove(); card = null; b.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true) }
  const away = e => { if (!card?.contains(e.target) && e.target !== b) shut() }, esc = e => { if (e.key === 'Escape') { e.stopImmediatePropagation(); shut(); b.focus() } }
  const b = el('button', { class: 'qhelp', type: 'button', 'aria-label': 'What is this screen?', title: 'What is this screen?', 'aria-expanded': 'false', ...attrs, onclick: () => {
    if (card) return shut(); const [head, ...rest] = HELP[typeof id === 'function' ? id() : id].split('\n')
    card = el('div', { class: 'qcard', role: 'note' }, el('b', {}, head), rest.map(t => el('p', {}, t))); document.body.append(card); where(card, b); b.setAttribute('aria-expanded', 'true')
    addEventListener('pointerdown', away, true); addEventListener('keydown', esc, true) } }, '?')
  b.shut = shut; return b
}
/// Home's "?": bottom right, level with the bar, only while Home is showing
export function homeHelp({ S }) {
  style(); const b = helpButton('core', (card, me) => { const r = me.getBoundingClientRect(), right = Math.max(20, innerWidth - r.right), bar = document.getElementById('bar')?.getBoundingClientRect(), wide = innerWidth - right - card.offsetWidth < (bar?.right ?? 0) /* on a narrow screen it would lie over the bar: it rises above the keys instead */; card.style.right = right + 'px'; card.style.bottom = Math.round(innerHeight - (wide ? Math.min(r.top, bar.top - 80) : r.top) + 12) + 'px' }, { id: 'qhelp-home' })
  document.body.append(b); setInterval(() => { if (S.focus !== 'core' && b.getAttribute('aria-expanded') === 'true') b.shut() }, 500); return b
}
