// Settings, GameAsk: the in-game question overlay. The engine (gameask.mjs) says what is chosen and whether its key works, as gameask.state.
const CODES = { Backquote: 'Oemtilde', Backslash: 'Oem5', ScrollLock: 'Scroll', Minus: 'OemMinus', Equal: 'Oemplus', BracketLeft: 'OemOpenBrackets', BracketRight: 'Oem6', Semicolon: 'Oem1', Quote: 'Oem7', Comma: 'Oemcomma', Period: 'OemPeriod', Slash: 'OemQuestion', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' }
const NAMES = { Oemtilde: '` (backtick)', Oem5: '\\', Scroll: 'Scroll Lock', PageUp: 'Page Up', PageDown: 'Page Down', OemMinus: '-', Oemplus: '=', OemOpenBrackets: '[', Oem6: ']', Oem1: ';', Oem7: "'", Oemcomma: ',', OemPeriod: '.', OemQuestion: '/', Up: 'Up arrow', Down: 'Down arrow', Left: 'Left arrow', Right: 'Right arrow' }
export const keyName = k => String(k).split('+').map(p => NAMES[p] ?? p.replace(/^D(\d)$/, '$1').replace(/^NumPad(\d)$/, 'Numpad $1')).join(' + ')
/* Ctrl, Alt or Shift, when that is the key pressed */
export const modOf = e => /^Control/.test(e.code) || e.key === 'Control' ? 'Ctrl' : /^Alt/.test(e.code) || /^Alt/.test(e.key ?? '') ? 'Alt' : /^Shift/.test(e.code) || e.key === 'Shift' ? 'Shift' : null
const plain = e => CODES[e.code] ?? (/^F([1-9]|1\d|2[0-4])$/.test(e.code) || ['Space', 'Pause', 'Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.code) ? e.code : /^Key[A-Z]$/.test(e.code) ? e.code[3] : /^Digit\d$/.test(e.code) ? 'D' + e.code[5] : /^Numpad\d$/.test(e.code) ? 'NumPad' + e.code[6] : null)
/* a key press as GameAsk writes it, with what is held now or was pressed just before (held): null for one it cannot use, '' while only Ctrl, Alt or Shift is down */
export function keyOf(e, held = new Set()) {
  if (modOf(e)) return ''
  const c = plain(e), has = { Ctrl: e.ctrlKey || held.has('Ctrl'), Alt: e.altKey || held.has('Alt'), Shift: e.shiftKey || held.has('Shift') }
  if (!c || e.metaKey || !has.Ctrl && !has.Alt && !/^(F\d+|Pause|Scroll|Insert)$/.test(c)) return null
  return ['Ctrl', 'Alt', 'Shift'].filter(m => has[m]).map(m => m + '+').join('') + c
}
const MODELS = { sonnet: ['Sonnet', 'The best balance for game questions'], haiku: ['Haiku', 'Faster and lighter on your plan'], opus: ['Opus', 'The strongest, and uses the most of your plan'] }
/* Waiting for the new key. It is kept here and heard by the whole window, not the button: Settings draws itself again whenever something reports in, and a
   button drawn anew has neither the wait nor the keyboard. GameAsk lets go of its own key meanwhile, or pressing that one would open it instead of coming here */
let asking = null
function listen({ S, engine, keep, draw }) {
  const stop = () => { if (asking !== me) return; asking = null; clearTimeout(me.t); removeEventListener('keydown', heard, true); removeEventListener('pointerdown', away, true); S.keying = false; engine({ t: 'gameask.wait', on: false }); draw() }
  const heard = e => { e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; if (e.code === 'Escape') return stop()
    const m = modOf(e); if (m) { me.held.has(m) ? me.held.delete(m) : me.held.add(m); me.why = ''; return draw() } /* shown at once, and remembered: held or only tapped first, both work. Tapped again, it is taken off */
    const k = keyOf(e, me.held); if (k) { keep({ gameaskKey: k }); return stop() }
    me.why = plain(e) ? 'That one is needed for typing. Press Ctrl or Alt first, then the key.' : 'GameAsk can’t use that key. Try a function key; on some keyboards, hold Fn with it.'; draw() }
  const away = e => { if (!e.target.closest?.('#settings [aria-label="Change the key"]')) stop() }
  const me = asking = { why: '', held: new Set(), stop, t: setTimeout(() => stop(), 20e3) }
  addEventListener('keydown', heard, true); addEventListener('pointerdown', away, true); S.keying = true; engine({ t: 'gameask.wait', on: true }); draw()
}
export function gameRows({ S, el, engine, keep, flip, choose, say, draw }) {
  const g = S.gameask; if (!g) return [say('Reading GameAsk’s settings…')]
  if (!g.has) return [say('GameAsk is not installed with this copy of Workstation.')]
  const top = flip('GameAsk', 'Ask about the game you are playing, over the top of it. It waits near the clock and opens when you press its key.', g.on, on => keep({ gameask: on }))
  if (!g.on) return [top]
  const btn = el('button', { class: 'btn', type: 'button', 'aria-label': 'Change the key', 'aria-pressed': !!asking, onclick: () => asking ? asking.stop() : listen({ S, engine, keep, draw }) }, asking ? 'Cancel' : 'Change')
  const bad = asking ? asking.why : g.state === 'taken' ? 'Another program already uses this key, so it does nothing. Pick a different one.' : g.state === 'bad' ? 'This key can’t be used. Pick a different one.' : ''
  const note = el('small', {}, bad || (asking ? asking.held.size ? 'Now press the other key. Esc cancels.' : 'For a letter or number, press Ctrl or Alt first. Esc cancels.' : 'Click Change, then press a key. A function key works best in games.')); if (bad) note.style.color = 'var(--amber)'
  const dark = el('input', { type: 'range', min: 0, max: 90, step: 5, value: g.dim, 'aria-label': 'Darken the game', oninput: e => { e.target.previousSibling.firstChild.textContent = 'Darken the game: ' + e.target.value + '%' }, onchange: e => keep({ gameaskDim: +e.target.value }) })
  return [top,
    g.running ? '' : el('div', { class: 'set', style: 'cursor:default' }, el('span', {}, el('b', {}, 'Not running'), el('small', {}, 'It was closed, or could not start.')), el('button', { class: 'btn', type: 'button', onclick: () => engine({ t: 'gameask.start' }) }, 'Start')),
    el('div', { class: 'set', style: 'cursor:default' }, el('span', {}, el('b', {}, asking ? asking.held.size ? ['Ctrl', 'Alt', 'Shift'].filter(m => asking.held.has(m)).join(' + ') + ' + …' : 'Press the new key now…' : 'Key: ' + keyName(g.key)), note), btn),
    flip('Search the web', 'Looks things up when an answer may depend on the latest patch.', g.search, on => keep({ gameaskSearch: on })),
    el('label', { class: 'set fps' }, el('span', {}, el('b', {}, 'Darken the game: ' + g.dim + '%'), el('small', {}, 'How dark the game gets behind the panel.')), dark),
    el('h3', {}, 'Answers from'), choose(MODELS, g.model, id => keep({ gameaskModel: id })),
    say('Questions count toward your Claude plan. Changes work straight away.')]
}