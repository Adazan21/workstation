// The island's own page in Windows settings > Workstation: every choice the island has, each said in one line.
// Settings are kept as prefs (the engine keeps them; the other page hears them as prefs.sync); the island on this page redraws at once.
// The Discord call row's setup: the Discord app's client ID (Workstation's own is filled in) and its secret, pasted once and kept only in
// Windows Credential Manager (the engine puts it there: app/discordrpc.mjs), then Connect (Discord asks you to allow it, once).
import { el, engine } from './link.js'

const ITEMS = [['spotify', 'Spotify', 'Its logo while a song plays (the song on hover)'], ['discord', 'Discord', 'Its logo whenever Discord is open, a dot for unread; the call\'s faces'], ['wifi', 'Wi-Fi', 'The network you are on'], ['vol', 'Volume', 'The speakers\' level'], ['time', 'Clock', 'The time and the day']]
const RPC = { off: 'Off: the island is off, or the call row is switched off.', noapp: 'The Discord app is not running, so no call shows.', setup: 'Not connected yet.', authorizing: 'Say yes in the Discord app…', ready: 'Connected: calls show in the notch.', error: 'Not working.' }

// h: winset's helpers { say, flip, choose, select, btn, row }, redraw(): the page again
export function islandSettings(h, redraw) {
  const S = window.__ws ?? { prefs: {} }, P = () => S.prefs ?? {}
  const set = p => { S.prefs = { ...P(), ...p }; engine({ t: 'prefs', prefs: p }); window.__island?.draw?.(); redraw() }
  const shown = () => Array.isArray(P().islandShow) ? P().islandShow : ['spotify', 'discord', 'wifi', 'vol', 'time']
  const docked = () => Array.isArray(P().pillDock) ? P().pillDock : []
  const where = id => shown().includes(id) && !docked().includes(id) ? 'island' : docked().includes(id) ? 'bar' : 'pill'
  const place = (id, to) => { const show = new Set(shown()), dock = new Set(docked()); show.delete(id); dock.delete(id); if (to === 'island') show.add(id); if (to === 'bar') dock.add(id); set({ islandShow: [...show], pillDock: [...dock] }) }
  const on = !!P().island, call = window.__island?.call, rpc = call?.rpc?.() ?? { state: 'off' }
  if (call && !call.__settings) { call.__settings = true; call.listen(() => { if (document.querySelector('#winset .isl-set')) redraw() }) }
  const secret = el('input', { type: 'password', class: 'isl-in', placeholder: 'Paste the app\'s client secret', autocomplete: 'off', spellcheck: false, 'aria-label': 'Discord client secret' })
  const client = el('input', { type: 'text', class: 'isl-in', value: P().islandDiscordClient || '', placeholder: '1588643452508176567 (Workstation\'s own)', spellcheck: false, 'aria-label': 'Discord client ID' })
  return [el('div', { class: 'isl-set' },
    el('h4', {}, 'Island'),
    h.flip('Island', 'A black notch at the top of the screen with your song, Discord, Wi-Fi, volume and the clock; it opens into music, volume, tasks, the clipboard, a file shelf and your apps.', on, v => set({ island: v })),
    on ? [
      el('h4', {}, 'What shows in the notch'),
      ...ITEMS.map(([id, name, note]) => h.flip(name, note, id === 'discord' ? P().islandDiscordOff !== true : shown().includes(id), v => { const s = new Set(shown()); if (v) s.add(id); else s.delete(id); set({ islandShow: [...s], ...(id === 'discord' ? { islandDiscordOff: !v } : {}), ...(v && (id === 'spotify' || id === 'discord') ? { pillDock: docked().filter(x => x !== id) } : {}) }) })),
      el('h4', {}, 'Where Spotify and Discord live'),
      ...[['spotify', 'Spotify'], ['discord', 'Discord']].map(([id, name]) => h.row(name, 'Or drag it: out of the notch to the bar, or back in.', h.choose([['island', 'In the notch'], ['bar', 'On the app pill'], ['pill', 'Its own pill']], where(id), to => place(id, to)))),
      el('h4', {}, 'How it behaves'),
      h.flip('Open when the pointer comes', 'Rest the pointer on the notch (or the top edge beside it) and it opens; move away and it closes. Off: a click opens it.', P().islandHoverOpen !== false, v => set({ islandHoverOpen: v })),
      h.flip('Hidden line', 'The notch shrinks to a thin line at the top edge until the pointer comes or something happens.', !!P().islandHidden, v => set({ islandHidden: v })),
      h.flip('Stay over full-screen games', 'The song, the call and the clock stay at the top over a game; a click beside the notch still reaches the game.', P().islandInGames !== false, v => set({ islandInGames: v })),
      h.flip('Quiet in games', 'Messages do not drop down while a game fills the screen (they still wait in your notifications).', P().islandQuietGames !== false, v => set({ islandQuietGames: v })),
      h.row('Screen', 'The island lives in the bar\'s own window, which is on your main screen; other screens will follow the bar when it spans them.', h.select('Screen', [['main', 'Main screen']], 'main', () => { })),
      el('h4', {}, 'Discord calls'),
      h.flip('Show Discord calls', 'Who is in your call, a green ring on whoever talks, a red dot on anyone muted, and your own mute, deafen and leave: from the Discord app itself, nothing is read from its window.', P().islandDiscordCall !== false, v => set({ islandDiscordCall: v })),
      P().islandDiscordCall !== false ? [
        h.row('Status', (RPC[rpc.state] ?? rpc.state) + (rpc.why && rpc.state !== 'ready' ? ' ' + rpc.why : ''),
          h.btn(rpc.state === 'ready' ? 'Connected' : 'Connect', () => engine({ t: 'discord.rpc.connect' }), rpc.state !== 'ready', { disabled: rpc.state === 'ready' || rpc.state === 'authorizing' }),
          rpc.state === 'ready' ? h.btn('Forget', () => engine({ t: 'discord.rpc.forget' })) : null),
        h.row('Your own Discord app (optional)', 'Only if you made one at discord.com/developers: its client ID, and its secret (kept in Windows Credential Manager, never in a file). Add yourself as a tester there.', client),
        h.row('Client secret', 'Pasted once; Windows keeps it safe. Leave empty to keep the one already saved.', secret,
          h.btn('Save', () => { const c = client.value.trim(), s = secret.value.trim(); if (c !== (P().islandDiscordClient || '')) set({ islandDiscordClient: c }); if (s) engine({ t: 'discord.rpc.secret', secret: s, client: c || undefined }); secret.value = '' })) ] : null
    ] : null)]
}
