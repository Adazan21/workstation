// Windows Sandbox only (checks\xbox.ps1): game mode's own library code, as it runs on a PC, reading the stand-in Xbox games with no Explorer.
// Prints one line of JSON: how long Windows took to answer, Gaming Services' list as read, and the Xbox cards game mode would show.
import { pathToFileURL } from 'node:url'
const here = new URL('.', import.meta.url), G = await import(new URL('games.mjs', here).href)
const t = performance.now(), sys = await G.system({ xbox: null }), ms = Math.round(performance.now() - t), lib = await G.scan({ sys })
const cards = lib.games.filter(g => (g.froms ?? [g.from]).includes('Xbox')).map(g => ({ name: g.name, installed: g.installed, ...Object.fromEntries(Object.entries(g.via.find(v => v.from === 'Xbox')).filter(([k]) => ['run', 'aumid', 'last', 'dir', 'exe', 'page'].includes(k))) }))
console.log(JSON.stringify({ ms, xgames: sys.xgames ?? [], xbox: sys.xbox ?? [], cards }))
void pathToFileURL
