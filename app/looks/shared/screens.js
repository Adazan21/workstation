// Which monitor each part lives on. With several monitors every part is shown on exactly one of them.
// The usual spread is below; your own choice (Settings > System > Screens) is kept in prefs as screensMap: { part: monitor number from 0 }.
export const PARTS = ['chat', 'files', 'studio', 'skills', 'brain', 'pc', 'use', 'runs', 'apps']
const WORK = ['chat', 'files', 'studio', 'skills', 'brain']
/// sections that were merged or replaced: a saved choice for the old one is kept for the one that took its place (Projects is now part of Conversations, Studio took Terminal's place)
const WAS = { projects: 'chat', term: 'studio' }
const USUAL = [null, null, [WORK, ['pc', 'use', 'runs', 'apps']], [WORK, ['pc', 'apps'], ['use', 'runs']], [WORK, ['pc'], ['use', 'runs'], ['apps']]]
/// where a part goes when you have not chosen: your work on the first monitor, the PC, the schedule and the apps on the others
export const usual = (id, n) => Math.max(0, USUAL[n]?.findIndex(l => l.includes(id)) ?? 0)
/// only real parts and whole monitor numbers are kept; anything else in a saved map is dropped
export const clean = map => { const out = {}; if (map && typeof map === 'object') { map = { ...map }; for (const [a, b] of Object.entries(WAS)) if (Object.hasOwn(map, a) && !Object.hasOwn(map, b)) map[b] = map[a] } if (map && typeof map === 'object') for (const id of PARTS) if (Object.hasOwn(map, id) && Number.isInteger(map[id]) && map[id] >= 0 && map[id] < 4) out[id] = map[id]; return out }
/// the monitor a part lives on. A choice for a monitor that is not plugged in falls back to the usual place.
export const homeOf = (id, n, map) => { if (WAS[id] && id !== 'term') id = WAS[id] /* an old name (projects) lives where its new home does */; return n <= 1 ? 0 : Number.isInteger(map?.[id]) && map[id] >= 0 && map[id] < n ? map[id] : usual(id, n) }
export const isUsual = (n, map) => PARTS.every(id => homeOf(id, n, map) === usual(id, n))
/// the map to save: only what differs from the usual spread, or null when nothing does
export const diff = (n, map) => { const out = {}; for (const id of PARTS) if (homeOf(id, n, map) !== usual(id, n)) out[id] = homeOf(id, n, map); return Object.keys(out).length ? out : null }
/// where the names sit on a monitor with a spread of your own: [column 0 left, 1 middle, 2 right; height]. Middle parts stay put, the rest fill both sides evenly so nothing overlaps.
const ROWS = [[], [.06], [.06, .5], [.06, .4, .69], [.06, .275, .49, .705]]
export function pack(base, ids) {
  const out = {}, side = ids.filter(id => base[id] && base[id][0] !== 1).sort((a, b) => base[a][0] - base[b][0] || base[a][1] - base[b][1]); for (const id of ids) if (base[id]?.[0] === 1) out[id] = [...base[id]]
  let left = side.filter(id => base[id][0] === 0), right = side.filter(id => base[id][0] === 2); if (side.length > 1 && (!left.length || !right.length || left.length > 5 || right.length > 5)) { left = side.slice(0, Math.ceil(side.length / 2)); right = side.slice(left.length) }
  for (const [col, l] of [[0, left], [2, right]]) l.forEach((id, i) => { out[id] = [col, ROWS[l.length]?.[i] ?? +(.06 + i * .84 / l.length).toFixed(3)] }); return out
}
// A copy is kept in the browser too, so a screen knows its parts the moment it starts, before the engine has answered.
const KEY = 'screensMap'
export const local = () => { try { return clean(JSON.parse(localStorage.getItem(KEY) || '{}')) } catch { return {} } }
/// remembers the map here. True when it changed and was really kept, which is when the screen should start over.
export const keepLocal = map => { const now = JSON.stringify(clean(map)); try { if (JSON.stringify(local()) === now) return false; localStorage.setItem(KEY, now); return JSON.stringify(local()) === now } catch { return false } }
