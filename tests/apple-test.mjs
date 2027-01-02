/* spot.mjs with Apple Music: a fake catalogue, a fake launcher, a fake Tunes.exe pipe. No network, no real player. */
import { spotify, findApple } from '../app/spot.mjs'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict'
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'apple-')); let which = 'auto', has = { spotify: true, apple: true }, down = 0
const said = [], opened = [], launched = [], wrote = [], toasts = [], asked = []
const song = { trackViewUrl: 'https://music.apple.com/ca/album/x/1?i=2&uo=4', trackName: 'Song', artistName: 'Band', artistId: 5, artistViewUrl: 'https://music.apple.com/ca/artist/band/5?uo=4', artworkUrl100: 'https://is1-ssl.mzstatic.com/a.jpg', trackTimeMillis: 201000 }
const fetch = async url => { const x = new URL(url); if (x.host === 'is1-ssl.mzstatic.com') return { ok: true, headers: { get: () => 'image/jpeg' }, arrayBuffer: async () => new ArrayBuffer(8) }
  assert.equal(x.host, 'itunes.apple.com', 'only Apple is asked'); asked.push(x.searchParams); if (down) return { ok: false, status: down }
  return { ok: true, status: 200, json: async () => ({ results: x.searchParams.get('entity') === 'song' ? [song, { ...song, trackViewUrl: 'https://evil.example/x' }] : [{ collectionViewUrl: 'https://music.apple.com/ca/album/x/1', collectionName: 'Album', artistName: 'Band' }] }) } }
let tapCode = 0; const taps = []
const s = spotify({ tap: async (exe, args) => { taps.push(args); return tapCode }, here: data, data, say: o => said.push(o), toast: t => toasts.push(t), track: x => x, killTree() {}, want: () => true, pauseFor: () => true, open: x => opened.push(x), which: () => which, region: () => 'CA', fetch,
  find: () => has.spotify ? { exe: 's', args: [] } : null, findA: () => has.apple ? { exe: 'explorer.exe', args: ['fam!App'] } : null, about: async () => ({ id: 'Fam!App', links: ['itms', 'musics'] }), launch: a => launched.push(a), hide() {}, nap: async () => {}, running: async () => false })
const last = t => said.filter(o => o.t === t).at(-1); s._t.pipe({ stdin: { write: x => wrote.push(x) } })
s.hello(); assert.equal(last('media').app, 'spotify', 'both installed, nothing playing: Spotify, as before')
s._t.heard({ on: true, app: 'apple', proc: 'AMPLibraryAgent', title: 'T', artist: 'A \u2014 B', album: '', playing: true })
assert.equal(last('media').app, 'apple'); assert.equal(last('media').artist, 'A'); assert.equal(last('media').album, 'B', '"artist \u2014 album" is taken apart'); assert.equal(s.beat(), 'AMPLibraryAgent', 'the shape listens to the program that plays')
s.act['spotify.mode']({ shuffle: true }); s.act['spotify.mode']({ repeat: 'track' }); assert.deepEqual(wrote, ['shuffle\n', 'repeat\n'])
const n = said.length; s.act['spotify.like'](); s.act['spotify.dj'](); s.act['spotify.queue']({ uri: 'spotify:track:abc' }); assert.equal(said.length, n, 'Spotify-only actions do nothing')
s._t.heard({ on: true, app: 'apple', title: 'T', artist: 'A', playing: true, other: 'a video' }); assert.equal(wrote.at(-1), 'pause\n', 'a video pauses it too')
await s.act['spotify.list']({ what: 'search', q: 'band' }); const l = last('spotify.list'); assert.equal(l.items.length, 1, 'other addresses are left out'); assert.equal(l.artists.length, 1); assert.equal(l.albums.length, 1); assert.equal(asked[0].get('country'), 'CA')
await s.act['spotify.play']({ uri: l.items[0].uri }); assert.equal(opened.at(-1), 'musics://music.apple.com/ca/album/x/1?i=2&uo=4'); await s.act['spotify.play']({ uri: 'https://evil.example/x' }); assert.equal(opened.length, 1)
down = 429; await s.act['spotify.list']({ what: 'search', q: 'band' }); assert.equal(last('spotify.list').fail, 429); assert.match(toasts.at(-1), /slow down/)
s._t.heard({ on: true, app: 'spotify', title: 'T', artist: 'A \u2014 B', playing: true }); assert.equal(last('media').app, 'spotify'); assert.equal(last('media').artist, 'A \u2014 B', 'Spotify is left as it is'); assert.equal(s.beat(), 'Spotify')
s._t.heard({ on: false }); which = 'apple'; s.hello(); assert.equal(last('media').app, 'apple', 'the one you chose')
await s.act['spotify.start'](); assert.equal(launched.at(-1).args[0], 'shell:AppsFolder\\Fam!App'); has.apple = false; await s.act['spotify.start'](); assert.match(toasts.at(-1), /not installed/)
has.apple = true; const tq = path.join(data, 'Tunes.exe'); fs.writeFileSync(tq, ''); await s.act['spotify.start'](); assert.deepEqual(launched.at(-1), { exe: tq, args: ['launch', 'Fam!App'] }, 'with Tunes.exe it starts out of sight'); fs.rmSync(tq)
assert.equal(findApple({ LOCALAPPDATA: 'L' }, () => ['AppleInc.AppleMusicWin_abc']).args[0], 'shell:AppsFolder\\AppleInc.AppleMusicWin_abc!App'); assert.equal(findApple({ LOCALAPPDATA: 'L' }, () => []), null)
/* a song tapped with Tunes.exe there: it is started by title and length; the plain link only if that could not open it; albums just open */
down = 0; which = 'apple'; fs.writeFileSync(tq, ''); await s.act['spotify.list']({ what: 'search', q: 'band' }); const before = opened.length, tp = { uri: song.trackViewUrl }
await s.act['spotify.play'](tp); assert.deepEqual(taps.at(-1), ['song', 'musics://music.apple.com/ca/album/x/1?i=2&uo=4', 'Song', '201']); assert.equal(opened.length, before, 'not opened twice')
tapCode = 2; await s.act['spotify.play'](tp); assert.equal(opened.length, before); assert.match(toasts.at(-1), /Press play there/); tapCode = 1; await s.act['spotify.play'](tp); assert.deepEqual(launched.at(-1).args, ['page', taps[0][1]], 'could not be started: its page opens')
await s.act['spotify.play']({ uri: 'https://music.apple.com/ca/album/x/1', ctx: true }); assert.equal(taps.length, 3); assert.deepEqual(launched.at(-1), { exe: tq, args: ['page', 'musics://music.apple.com/ca/album/x/1'] }, 'an album opens through Tunes.exe, which hides it again'); assert.equal(opened.length, before); fs.rmSync(tq)
s._t.heard({ on: false, window: true }); assert.equal(last('media').window, true, 'its window is open with nothing loaded'); s._t.heard({ on: false, window: false }); assert.equal(last('media').window, undefined)
/* the switch in the player */
has = { spotify: true, apple: true }; which = 'apple'; s._t.pipe({ stdin: { write: x => wrote.push(x) } }); s._t.heard({ on: true, app: 'apple', title: 'T', artist: 'A', playing: true }); wrote.length = 0
s.act['music.app']({ to: 'spotify' }); which = 'spotify'; assert.deepEqual(wrote, ['pause\n'], 'what plays pauses first'); const heard = said.length
s._t.heard({ on: true, app: 'apple', title: 'T', artist: 'A', playing: false }); assert.equal(said.length, heard, 'a last word from the old app is left out'); s.hello(); assert.equal(last('media').app, 'spotify')
s._t.heard({ on: true, app: 'spotify', title: 'S', artist: 'B', playing: false }); wrote.length = 0; s.act['music.app']({ to: 'apple' }); s.act['music.app']({ to: 'nonsense' }); which = 'apple'; assert.deepEqual(wrote, [], 'nothing playing: nothing to pause')
/* only one app on this PC: a choice of the other gives way to it */
const s2 = spotify({ here: data, data, say: o => said.push(o), toast() {}, track: x => x, killTree() {}, want: () => true, which: () => 'apple', find: () => ({ exe: 's', args: [] }), findA: () => null, launch() {}, hide() {}, nap: async () => {} })
s2.hello(); assert.equal(last('media').app, 'spotify', 'Apple Music chosen but not installed: Spotify'); assert.deepEqual(last('media').has, { spotify: true, apple: false }, 'the screen is told what is installed')
fs.rmSync(data, { recursive: true, force: true }); console.log('apple-test: all passed'); process.exit(0)
