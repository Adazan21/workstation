// One library: name matching (and what must stay apart), merged cards, the launcher choice, shared pictures and play times, and the "For you" guess. Made-up games only; nothing is started.
import { EventEmitter } from 'node:events'
import { same, merge, guess, steamCdn } from '../app/games.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { arcade, ownArt } from '../app/arcade.mjs'
let good = 0, bad = 0; const check = (t, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + t + (ok ? '' : '  ' + String(more).slice(0, 600))) }
const eq = [['The Witcher® 3: Wild Hunt – Game of the Year Edition', 'The Witcher 3: Wild Hunt'], ['DIABLO III', 'Diablo 3'], ['Mount & Blade II: Bannerlord', 'Mount and Blade 2 Bannerlord'], ['Tom Clancy’s The Division™ 2', "Tom Clancy's The Division 2"], ['Pokémon-like Café', 'pokemon like cafe'], ['Farming Simulator 22 - Windows 10 Edition', 'Farming Simulator 22'], ['Control Ultimate Edition', 'Control'], ['Terraria', 'TERRARIA']]
const apart = [['Doom', 'Doom Eternal'], ['The Elder Scrolls V: Skyrim', 'The Elder Scrolls V: Skyrim Special Edition'], ['Fallout 4', 'Fallout 4 VR'], ['PUBG', 'PUBG (Test Server)'], ['Half-Life', 'Half-Life 2'], ['Doom (1993)', 'DOOM']]
check('names that are the same game match', eq.every(([a, b]) => same(a) === same(b)), JSON.stringify(eq.filter(([a, b]) => same(a) !== same(b)).map(p => p.map(same))))
check('and different games stay apart (Doom / Doom Eternal, Skyrim / Special Edition, Fallout 4 / VR)', apart.every(([a, b]) => same(a) !== same(b)), JSON.stringify(apart.filter(([a, b]) => same(a) === same(b))))

const H = 36e5, NOW = new Date(2026, 11, 26, 20, 30).getTime() /* a Saturday evening */
const steam = [{ id: 'steam:292030', from: 'Steam', app: 292030, name: 'The Witcher 3: Wild Hunt', installed: true, who: [5, 6], last: NOW - 30 * 24 * H, min: 900, by: { 5: { last: NOW - 30 * 24 * H, min: 900 } }, art: { cover: '292030/library_600x900.jpg' } },
  { id: 'steam:379720', from: 'Steam', app: 379720, name: 'DOOM', installed: true, who: [5], last: NOW - 3 * H, min: 120, by: { 5: { last: NOW - 3 * H, min: 120 } }, art: {} }, { id: 'steam:2280', from: 'Steam', app: 2280, name: 'Ultimate Doom', installed: false, who: [5], last: 0, min: 0, art: {} }]
const others = [{ id: 'gog:1', from: 'GOG', name: 'The Witcher® 3: Wild Hunt - Game of the Year Edition', installed: true, exe: 'C:/x/witcher3.exe', dir: 'C:/x' }, { id: 'epic:Doom', from: 'Epic', name: 'DOOM Eternal', installed: true, run: 'com.epicgames.launcher://apps/a%3Ab%3Ac?action=launch&silent=true', art: { logo: 'https://cdn1.epicgames.com/doom-logo.png' } },
  { id: 'xbox:Studio.Space_1', from: 'Xbox', name: 'Space Game', installed: true, run: 'shell:AppsFolder\\Studio.Space_1!Game', art: { cover: 'C:/XboxGames/Space/Content/Logo.scale-200.png', tile: true } }, { id: 'epic:Space', from: 'Epic', name: 'Space Game™', installed: true, run: 'com.epicgames.launcher://apps/s%3As%3As?action=launch&silent=true' },
  { id: 'dir:abc', from: 'Folder', name: 'Lonely Game', installed: true, exe: 'C:/Games/Lonely/lonely.exe', dir: 'C:/Games/Lonely' }]
const index = new Map([[same('Space Game'), 1234], [same('Lonely Game'), 5678]]), cards = merge(steam, others, { lookup: k => index.get(k), local: id => id === 5678 ? { cover: '5678/library_600x900.jpg' } : {} }), by = id => cards.find(c => c.via.some(v => v.id === id))
const w3 = by('gog:1'), doom = by('steam:379720'), space = by('epic:Space'), lonely = by('dir:abc')
check('a Steam game and its GOG copy are one card, keeping Steam\'s id, accounts and hours', w3.id === 'steam:292030' && w3.via.length === 2 && w3.froms.join() === 'Steam,GOG' && w3.who.join() === '5,6' && w3.min === 900, JSON.stringify(w3))
check('Doom Eternal (Epic) does not join DOOM (Steam); Ultimate Doom stays its own card', doom.via.length === 1 && by('epic:Doom').via.length === 1 && by('steam:2280').via.length === 1 && cards.length === 6, JSON.stringify(cards.map(c => [c.id, c.via.map(v => v.id)])))
check('two other launchers with the same game are one card too', space.via.map(v => v.id).join() === 'xbox:Studio.Space_1,epic:Space' && space.installed, JSON.stringify(space))
check('pictures: Steam\'s own first, the rest from the launchers or Steam\'s public pictures', w3.art.cover === '292030/library_600x900.jpg' && w3.art.hero === steamCdn(292030).hero && by('epic:Doom').art.logo === 'https://cdn1.epicgames.com/doom-logo.png' && doom.art.cover === steamCdn(379720).cover, JSON.stringify([w3.art, by('epic:Doom').art, doom.art]))
check('a game Steam knows by name borrows Steam\'s public cover over a Store tile, and this PC\'s Steam picture first', space.art.cover === steamCdn(1234).cover && !space.art.tile && lonely.art.cover === '5678/library_600x900.jpg', JSON.stringify([space.art, lonely.art]))

// the choice, through game mode
const calls = [], out = [], said = [], fake = (exe, args) => { const p = new EventEmitter(); p.unref = () => {}; p.pid = 3; calls.push({ exe, args }); return p }, saved = { v: {} }
const lib = { steam: 'C:/Steam', accounts: [{ id: 5, sid: '1', login: 'main', name: 'Gaben', remembered: true }, { id: 6, sid: '2', login: 'second', name: 'Jeff', remembered: true }], libs: [], games: cards }
const F = arcade({ data: '.', say: m => out.push(m), toast: t => said.push(t), speak: t => said.push(t), load: (f, d) => d, store: (f, v) => { if (f === 'games.json') saved.v = v }, env: () => ({}), launch: x => calls.push({ launch: x }), spawnIt: fake, find: async () => lib, probe: async () => ({}), make: () => ({ as: async () => 'on', follow: () => () => {}, now: () => 5 }) })
await F.act.get(); const shown = out.findLast(m => m.t === 'games'), sw = shown.games.find(g => g.id === 'steam:292030')
check('the screen gets each card\'s launchers, without programs or addresses', sw.via.length === 2 && sw.via.every(v => !('exe' in v) && !('run' in v) && !('dir' in v)) && sw.froms.length === 2, JSON.stringify(sw.via))
check('and a "For you" row with a reason for each card', Array.isArray(shown.smart) && shown.smart.length && shown.smart.every(s => s.id && s.why), JSON.stringify(shown.smart))
await F.play({ id: 'steam:292030' }); let p = out.findLast(m => m.t === 'games.pick')
check('a game in two places asks: each Steam account and GOG, in one question', p?.id === 'steam:292030' && JSON.stringify(p.opts.map(o => o.who ?? o.way)) === '[5,6,"gog:1"]' && /Where do you want to play The Witcher 3: Wild Hunt\? Gaben on Steam, Jeff on Steam, GOG/.test(said.at(-1)), JSON.stringify([p, said.at(-1)]))
F.choose('gog'); check('saying the launcher starts it there, and it is remembered', calls.at(-1)?.exe === 'C:/x/witcher3.exe' || /no longer there/.test(said.at(-1)), JSON.stringify([calls.at(-1), said.at(-1)])); check('remembered: GOG for this game, and when it was played', saved.v.way?.['steam:292030'] === 'gog:1' && saved.v.played?.['steam:292030'] > 0, JSON.stringify(saved.v))
await F.play({ id: 'steam:292030' }); p = out.findLast(m => m.t === 'games.pick'); check('next time the launcher used last comes first', p.opts[0].way === 'gog:1' && p.opts[0].last === true, JSON.stringify(p.opts))
await F.play({ id: 'steam:292030', who: 6 }); check('choosing a Steam account plays on Steam as them', saved.v.last?.['steam:292030'] === 6 && saved.v.way['steam:292030'] === 'steam:292030', JSON.stringify(saved.v))
await F.play({ id: space.id, way: 'xbox:Studio.Space_1' }); check('a chosen launcher by its own id', calls.at(-1)?.launch === 'shell:AppsFolder\\Studio.Space_1!Game')
await F.play({ id: 'steam:379720' }); check('a game in one place just starts, no question', out.findLast(m => m.t === 'games.go')?.id === 'steam:379720')

// your own pictures: data/game-art/<name>/cover, hero, logo
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'game-art-')), put = f => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x') }; put(T + '/game-art/space-game/cover.png'); put(T + '/game-art/space-game/notes.txt'); put(T + '/game-art/lonely-game/hero.JPG')
check('art is found by the game\'s plain name, pictures only', path.basename(ownArt(T, 'Space Game™')?.cover ?? '') === 'cover.png' && Object.keys(ownArt(T, 'Space Game')).join() === 'cover' && ownArt(T, 'DOOM') === null && ownArt(T, '../..') === null && ownArt(null, 'Space Game') === null, JSON.stringify(ownArt(T, 'Space Game™')))
const out2 = [], tiled = structuredClone(cards); tiled.find(c => c.id === space.id).art = { cover: 'C:/x/Logo.png', tile: true, bg: '#000040', hero: 'https://x/wide.jpg' }
const F2 = arcade({ data: T, say: m => out2.push(m), toast: () => {}, load: (f, d) => d, store: () => {}, env: () => ({}), pic: p => 'pic:' + path.basename(p), find: async () => ({ ...lib, games: tiled }), probe: async () => ({}), make: () => ({ now: () => 5 }) }); await F2.act.get(); const got = id => out2.findLast(m => m.t === 'games').games.find(g => g.id === id).art
check('your cover replaces a small logo on a colour, and the rest of its pictures stay', JSON.stringify(got(space.id)) === '{"cover":"pic:cover.png","hero":"https://x/wide.jpg"}', JSON.stringify(got(space.id))); check('one picture of yours joins the ones it has', got(lonely.id).hero === 'pic:hero.JPG' && got(lonely.id).cover === lonely.art.cover, JSON.stringify(got(lonely.id))); fs.rmSync(T, { recursive: true, force: true })

// the "For you" guess
const g = (id, o) => ({ id, from: 'Steam', name: id, installed: true, ...o }), D = 24 * H
const list = [g('old-love', { last: NOW - 400 * D, min: 60000 }), g('last-night', { last: new Date(2026, 11, 25, 22, 10).getTime(), min: 300, two: 200 }), g('new', { added: NOW - 5 * H }), g('evening', { last: NOW - 9 * D, min: 2000, by: { 5: { last: new Date(2026, 11, 17, 19).getTime() }, 6: { last: new Date(2026, 11, 10, 21).getTime() } } }), g('ready', {}), g('not-here', { installed: false, last: NOW - H }), g('patched', { last: NOW - 20 * D, updated: NOW - 6 * H, min: 600 })]
const r = guess(list, { now: NOW }), why = Object.fromEntries(r.map(x => [x.id, x.why])), at = id => r.findIndex(x => x.id === id)
check('reasons: played last night, just installed, the usual evening game, just updated, ready to play', why['last-night'] === 'Played last night' && why.new === 'Just installed' && why.evening === 'Your usual evening game' && why.patched === 'Just updated' && why.ready === 'Ready to play', JSON.stringify(why))
check('recent and new games rank above a long-abandoned one; only installed games', at('last-night') < at('old-love') && at('new') < at('old-love') && at('not-here') === -1 && at('last-night') === 0, JSON.stringify(r.map(x => x.id)))
check('the order holds still within the hour', JSON.stringify(guess(list, { now: NOW + 20 * 60e3 })) === JSON.stringify(guess(list, { now: NOW + 25 * 60e3 })))
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
