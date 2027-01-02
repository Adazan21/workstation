/* spot.mjs with no Explorer: Windows' media controls never answer, so the pill reads Spotify through its Web API. A fake Web API,
   no network, no real Spotify.   node tests/spot3-test.mjs */
import { spotify } from '../app/spot.mjs'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
let good = 0, bad = 0; const is = (n, ok, more) => { ok ? good++ : bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok || more === undefined ? '' : '  ' + JSON.stringify(more))) }
const res = (status, j, type) => ({ ok: status < 300, status, headers: { get: k => k === 'content-type' ? type ?? 'application/json' : null }, json: async () => j ?? {}, text: async () => j == null ? '' : JSON.stringify(j), arrayBuffer: async () => new TextEncoder().encode('JPEGDATA').buffer })
const nap = ms => new Promise(r => setTimeout(r, ms))
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'spot3-'))
fs.writeFileSync(path.join(data, 'spotify.json'), JSON.stringify({ client: '0'.repeat(32), refresh: 'r', access: 'a', exp: Date.now() + 3600e3, scope: 'user-read-playback-state user-modify-playback-state' }))
let player = { is_playing: true, progress_ms: 61000, shuffle_state: false, repeat_state: 'context', device: { volume_percent: 40 }, item: { id: 't1', name: 'Song One', duration_ms: 200000, artists: [{ name: 'Band' }, { name: 'Guest' }], album: { name: 'Album', images: [{ url: 'https://i.scdn.co/image/big', width: 640 }, { url: 'https://i.scdn.co/image/small', width: 300 }] } } }
const calls = []
const fetch = async (url, o = {}) => {
  calls.push((o.method ?? 'GET') + ' ' + url.replace('https://api.spotify.com/v1', ''))
  if (url.startsWith('https://i.scdn.co')) return res(200, null, 'image/jpeg')
  if (url.endsWith('/me/player') && (o.method ?? 'GET') === 'GET') return player ? res(200, player) : res(204)
  if (url.includes('/me/library/contains')) return res(200, [true])
  return res(204)
}
const said = []
const s = spotify({ here: data, data, say: o => said.push(o), toast: t => said.push({ t: 'toast', text: t }), track: x => x, killTree: () => {}, want: () => false, fetch, nap: async () => {} })
const last = () => said.filter(m => m.t === 'media').at(-1)
is('starts on Windows\' media controls, not the Web API', s._t.isWeb() === false)
s._t.web('test'); await nap(80)
is('switches to the Web API when Windows\' media controls never answer', s._t.isWeb() === true)
let m = last(); is('the pill hears the song', m && m.on && m.title === 'Song One' && m.artist === 'Band, Guest' && m.album === 'Album', m)
is('playing, position and length in seconds', m.playing === true && m.pos === 61 && m.dur === 200, m)
is('volume as 0 to 1, shuffle, repeat in the pill\'s words', m.vol === 0.4 && m.shuffle === false && m.repeat === 'list', m)
is('the cover arrives as a picture the page can show (a small one)', said.some(x => x.t === 'media' && /^data:image\/jpeg;base64,/.test(x.art ?? '')) && calls.includes('GET https://i.scdn.co/image/small'))
const before = calls.length; await s._t.poll(); is('the same cover is not fetched twice', calls.slice(before).every(c => !c.includes('i.scdn.co')))
const cmd = async (what, v) => { const n = calls.length; s.act['media.do']({ what, v }); await nap(60); return calls.slice(n) }
is('play/pause while playing pauses', (await cmd('toggle')).includes('PUT /me/player/pause'))
is('next and previous', (await cmd('next')).includes('POST /me/player/next') && (await cmd('prev')).includes('POST /me/player/previous'))
is('seek in seconds becomes milliseconds', (await cmd('seek', 30.5)).includes('PUT /me/player/seek?position_ms=30500'))
is('volume 0 to 1 becomes a percentage', (await cmd('vol', 0.75)).includes('PUT /me/player/volume?volume_percent=75'))
is('volume is kept between 0 and 100', (await cmd('vol', 3)).includes('PUT /me/player/volume?volume_percent=100'))
is('mute sets 0, and mute again puts it back', (await cmd('mute')).includes('PUT /me/player/volume?volume_percent=0') && (await cmd('mute')).some(c => /volume_percent=40$/.test(c)))
is('shuffle switches it', (await cmd('shuffle')).includes('PUT /me/player/shuffle?state=true'))
is('repeat goes on to the next kind (list -> track)', (await cmd('repeat')).includes('PUT /me/player/repeat?state=track'))
is('a command that is not one of the pill\'s changes nothing on Spotify', (await cmd('format-disk')).every(c => c.startsWith('GET ')))
await nap(450); is('after a button, the pill is told the new state soon', calls.filter(c => c === 'GET /me/player').length >= 3)
player = null; await s._t.poll(); m = last(); is('nothing playing tells the pill so', m && m.on === false, m)
player = { is_playing: false, progress_ms: 0, device: { volume_percent: 0 }, item: { id: 'e1', name: 'An episode', duration_ms: 60000, show: { name: 'A podcast' }, images: [] } }
await s._t.poll(); m = last(); is('a podcast episode shows with its show', m && m.title === 'An episode' && m.artist === 'A podcast' && m.album === 'A podcast', m)
/* not signed in: a plain note, and no Web API calls */
fs.writeFileSync(path.join(data, 'spotify.json'), JSON.stringify({}))
const said2 = [], calls2 = []
const s2 = spotify({ here: data, data, say: o => said2.push(o), toast: t => said2.push({ t: 'toast', text: t }), track: x => x, killTree: () => {}, want: () => false, fetch: async u => { calls2.push(u); return res(204) }, nap: async () => {} })
s2._t.web('test'); await nap(50)
is('not signed in: a plain note saying to sign in once from the pill', said2.some(x => x.t === 'toast' && /Sign in once from the pill/.test(x.text)))
is('and no calls to Spotify', calls2.length === 0)
fs.rmSync(data, { recursive: true, force: true }); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
