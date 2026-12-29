/* spot.mjs, the full player: a fake Spotify Web API, a fake launcher, a fake Media.exe pipe. No network, no real Spotify. */
import { spotify, findSpotify, _test } from '../app/spot.mjs'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict'
const res = (status, j, type) => ({ ok: status < 300, status, headers: { get: k => k === 'content-type' ? type ?? 'application/json' : null }, json: async () => j ?? {}, text: async () => j == null ? '' : JSON.stringify(j), arrayBuffer: async () => new TextEncoder().encode('JPEGDATA').buffer })
const im = n => [{ url: 'https://i.scdn.co/image/' + n + '640', width: 640, height: 640 }, { url: 'https://i.scdn.co/image/' + n + '64', width: 64, height: 64 }]
const tr = (id, n) => ({ uri: 'spotify:track:' + id, id, name: n, artists: [{ name: 'Artist ' + id }], album: { images: im(id) }, duration_ms: 201000 })
function rig({ scope, devicesAfter = 0, running = false, host = 'MYPC' } = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'spot2-')), said = [], calls = [], launched = [], hid = []
  fs.writeFileSync(path.join(data, 'spotify.json'), JSON.stringify({ client: 'a'.repeat(32), refresh: 'R', access: 'A', exp: Date.now() + 3600e3, ...(scope ? { scope } : {}) }))
  let devCalls = 0; const st = { shuffle: null, repeat: null, transfer: null, play: [] }
  const fetch = async (url, o = {}) => { calls.push([o.method ?? 'GET', url, o.body]); const u = new URL(url), p = u.pathname.replace('/v1', '')
    if (u.host === 'i.scdn.co') return res(200, null, 'image/jpeg')
    if (u.host === 'evil.example') throw new Error('must not fetch other hosts')
    assert.match(o.headers.Authorization, /^Bearer /)
    if (p === '/me/player/queue') return res(200, { currently_playing: tr('NOW', 'Now song'), queue: [tr('Q1', 'Next one'), tr('Q2', 'After that')] })
    if (p === '/me/tracks') return res(200, { total: 2, items: [{ added_at: 'x', track: tr('L1', 'Liked one') }, { added_at: 'x', track: tr('L2', 'Liked two') }] })
    if (p === '/me/playlists') return res(200, { total: 1, items: [{ uri: 'spotify:playlist:P1', name: 'Road trip', owner: { display_name: 'me' }, items: { total: 42 }, images: [{ url: 'https://mosaic.scdn.co/640/abc', width: 640 }, { url: 'https://evil.example/x.jpg', width: 60 }] }] })
    if (p === '/playlists/P1/items') return res(200, { items: [{ item: tr('PI1', 'In list') }, { item: null }] })
    if (p === '/me/player/recently-played') return res(200, { items: [{ track: tr('R1', 'Old fave'), played_at: 't', context: { uri: 'spotify:album:AL1' } }, { track: tr('R1', 'Old fave'), played_at: 't2' }, { track: tr('R2', 'Other'), played_at: 't3', context: null }] })
    if (p === '/search') { assert.equal(u.searchParams.get('limit'), '10', 'search asks for at most 10 (Feb 2026 limit)'); return res(200, { tracks: { items: [tr('S1', 'Found')] }, artists: { items: [{ uri: 'spotify:artist:A1', name: 'Band', images: im('A1') }] }, albums: { items: [{ uri: 'spotify:album:AB', name: 'Record', artists: [{ name: 'Band' }], images: im('AB') }] }, playlists: { items: [null, { uri: 'spotify:playlist:SP', name: 'Mix', owner: { display_name: 'Spotify' }, items: { total: 50 } }] } }) }
    if (p === '/me/player/devices') { devCalls++; return res(200, { devices: devCalls > devicesAfter ? [{ id: 'PHONE', type: 'Smartphone', name: 'Phone', is_active: false }, { id: 'PC1', type: 'Computer', name: host, is_active: false, volume_percent: 70 }] : [] }) }
    if (p === '/me/player' && o.method === 'PUT') { st.transfer = JSON.parse(o.body); return res(204) }
    if (p === '/me/player' && (o.method ?? 'GET') === 'GET') return res(200, { device: { id: 'PHONE', type: 'Smartphone', name: 'Phone', is_active: true }, shuffle_state: true, repeat_state: 'context', is_playing: true, progress_ms: 5000, item: tr('RM', 'Remote song') })
    if (p === '/me/player/shuffle') { st.shuffle = u.searchParams.get('state'); return res(204) }
    if (p === '/me/player/repeat') { st.repeat = u.searchParams.get('state'); return res(204) }
    if (p === '/me/player/next') return res(204)
    if (p === '/me/player/play') { st.play.push({ dev: u.searchParams.get('device_id'), body: JSON.parse(o.body ?? 'null') }); return u.searchParams.get('device_id') ? res(204) : res(404, { error: { status: 404, message: 'Player command failed: No active device found', reason: 'NO_ACTIVE_DEVICE' } }) }
    return res(404) }
  const s = spotify({ here: data, data, findA: () => null, say: o => said.push(o), toast: t => said.push({ t: 'toast', text: t }), track: x => x, killTree: () => {}, want: () => false, fetch, nap: async () => {}, host,
    running: async () => running, find: () => ({ exe: 'C:\\fake\\Spotify.exe', args: ['--minimized'] }), launch: a => launched.push(a), hide: () => hid.push(1) })
  return { s, said, calls, launched, hid, st, last: t => [...said].reverse().find(o => o.t === t), all: t => said.filter(o => o.t === t), data }
}
const tick = () => new Promise(r => setTimeout(r, 20))

/* 1. scopes: the new ones are asked for; an old sign-in still does Like and DJ but the player asks once more, gracefully */
assert.ok(_test.SCOPES.includes('user-read-recently-played') && _test.SCOPES.includes('playlist-read-private') && _test.SCOPES.includes('playlist-read-collaborative'), 'new scopes')
for (const s of _test.OLD.split(' ')) assert.ok(_test.SCOPES.split(' ').includes(s), 'old scopes kept: ' + s)
{ const r = rig(); r.s.hello(); assert.equal(r.last('media').linked, true); assert.equal(r.last('media').full, false, 'an old sign-in is not full')
  await r.s.act['spotify.list']({ what: 'queue' }); assert.equal(r.last('spotify.need')?.why, 'scope', 'asks to sign in again, no error'); assert.equal(r.last('spotify.list').need, true)
  assert.ok(!r.calls.some(c => c[1].includes('/queue')), 'no call made without the scope')
  await r.s.act['spotify.list']({ what: 'devices' }); assert.equal(r.last('spotify.list').items.length, 2, 'devices work with the old scopes')
  r.s.act['spotify.login'](); const go = r.last('spotify.go'); assert.ok(go); const sc = new URL(go.url).searchParams.get('scope'); assert.ok(sc.includes('playlist-read-private') && sc.includes('user-read-recently-played'), 'the sign-in asks for the new scopes'); r.s.close() }
{ const r = rig({ scope: _test.OLD + ' playlist-read-private' }); assert.equal(r.s._t.full(), false, 'partly granted is not full') }

/* 2. lists */
const r = rig({ scope: _test.SCOPES, running: true }); r.s.hello(); assert.equal(r.last('media').full, true)
await r.s.act['spotify.list']({ what: 'queue' }); let L = r.last('spotify.list')
assert.equal(L.now.name, 'Now song'); assert.deepEqual(L.items.map(x => x.name), ['Next one', 'After that']); assert.equal(L.items[0].sub, 'Artist Q1'); assert.equal(L.items[0].img, 'https://i.scdn.co/image/Q164', 'smallest cover that is still 60px+'); assert.equal(L.items[0].dur, 201)
await tick(); const art = Object.assign({}, ...r.all('spotify.art').map(a => a.art)); assert.ok(art['https://i.scdn.co/image/Q164']?.startsWith('data:image/jpeg;base64,'), 'covers come as data: addresses')
await r.s.act['spotify.list']({ what: 'library' }); L = r.last('spotify.list'); assert.equal(L.liked.total, 2); assert.equal(L.liked.items[1].name, 'Liked two'); assert.equal(L.items[0].name, 'Road trip'); assert.equal(L.items[0].ctx, true); assert.match(L.items[0].sub, /42 songs/, 'items.total (Feb 2026 name)')
await tick(); assert.ok(!r.calls.some(c => c[1].includes('evil.example')), 'only Spotify picture servers are fetched')
await r.s.act['spotify.list']({ what: 'playlist', id: 'spotify:playlist:P1' }); L = r.last('spotify.list'); assert.deepEqual(L.items.map(x => x.name), ['In list'], 'playlist items read from "item", empty ones skipped'); assert.ok(r.calls.some(c => c[1].endsWith('/playlists/P1/items?limit=100&additional_types=track')), '/items, not the removed /tracks')
await r.s.act['spotify.list']({ what: 'recent' }); L = r.last('spotify.list'); assert.deepEqual(L.items.map(x => x.name), ['Old fave', 'Other'], 'repeats folded'); assert.equal(L.items[0].from, 'spotify:album:AL1')
await r.s.act['spotify.list']({ what: 'search', q: 'band' }); L = r.last('spotify.list'); assert.equal(L.items[0].name, 'Found'); assert.equal(L.artists[0].round, true); assert.equal(L.albums[0].sub, 'Album · Band'); assert.equal(L.lists.length, 1, 'a null playlist is skipped'); assert.equal(L.q, 'band')
await r.s.act['spotify.list']({ what: 'search', q: '   ' }); assert.equal(r.last('spotify.list').items.length, 0)
await r.s.act['spotify.list']({ what: 'devices' }); L = r.last('spotify.list'); assert.equal(L.items.find(d => d.id === 'PC1').here, true); assert.equal(L.items.find(d => d.id === 'PHONE').here, false)

/* 3. playing things */
await r.s.act['spotify.transfer']({ id: 'PHONE' }); assert.deepEqual(r.st.transfer, { device_ids: ['PHONE'], play: true }, 'transfer')
await r.s.act['spotify.mode']({ shuffle: true }); assert.equal(r.st.shuffle, 'true'); await r.s.act['spotify.mode']({ repeat: 'track' }); assert.equal(r.st.repeat, 'track'); await r.s.act['spotify.mode']({ repeat: 'bogus' }); assert.equal(r.st.repeat, 'off')
r.st.play.length = 0; r.launched.length = 0
await r.s.act['spotify.play']({ uri: 'spotify:playlist:P1', ctx: true }); assert.deepEqual(r.st.play[0].body, { context_uri: 'spotify:playlist:P1' })
await r.s.act['spotify.play']({ uri: 'spotify:track:L2', uris: ['spotify:track:L1', 'spotify:track:L2', 'javascript:x'] }); assert.deepEqual(r.st.play[2].body, { uris: ['spotify:track:L1', 'spotify:track:L2'], offset: { position: 1 } }, 'liked songs play on from the one tapped')
await r.s.act['spotify.play']({ uri: 'spotify:track:R1', from: 'spotify:album:AL1' }); assert.deepEqual(r.st.play.at(-1).body, { context_uri: 'spotify:album:AL1', offset: { uri: 'spotify:track:R1' } })
assert.equal(r.st.play.at(-1).dev, 'PC1', 'no active device: played on this PC'); assert.equal(r.launched.length, 0, 'Spotify already running (fake): not started again')
await r.s.act['spotify.play']({ uri: 'not a uri' }); const n = r.st.play.length; await r.s.act['spotify.play']({ uri: 'spotify:track:x y' }); assert.equal(r.st.play.length, n, 'junk is not sent')
const nexts = () => r.calls.filter(c => c[1].endsWith('/me/player/next')).length, b4 = nexts(); await r.s.act['spotify.play']({ skip: 2 }); assert.equal(nexts() - b4, 2, 'tap in the queue skips ahead')
await r.s.act['spotify.player'](); const P = r.last('spotify.player'); assert.equal(P.device.name, 'Phone'); assert.equal(P.here, false); assert.equal(P.shuffle, true); assert.equal(P.repeat, 'context'); assert.equal(P.song.name, 'Remote song')

/* 4. play with Spotify closed: starts hidden, then plays on this PC once its device shows up */
{ const w = rig({ scope: _test.SCOPES, running: false, devicesAfter: 3 }); w.s._t.pipe({ stdin: { write: () => {} } })
  await w.s.act['spotify.start'](); assert.equal(w.launched.length, 1, 'launched once'); assert.deepEqual(w.launched[0].args, ['--minimized']); assert.equal(w.hid.length, 1, 'window watcher started')
  assert.deepEqual(w.st.transfer, { device_ids: ['PC1'], play: true }, 'playback moved to this PC, playing'); assert.ok(w.all('spotify.waking').some(x => x.on) && w.last('spotify.waking').on === false, 'the screen is told while it wakes') }
{ const w = rig({ scope: _test.SCOPES, running: false, devicesAfter: 0, host: 'OTHER' }); w.s._t.pipe({ stdin: { write: () => {} } })
  await w.s.act['spotify.play']({ uri: 'spotify:track:S1' }); assert.equal(w.launched.length, 1); assert.equal(w.st.play.at(-1).dev, 'PC1', 'a Computer is used even when its name differs'); assert.deepEqual(w.st.play.at(-1).body, { uris: ['spotify:track:S1'] }) }
/* without the Web API: starts hidden, then Windows' controls press play once Spotify shows up */
{ const data = fs.mkdtempSync(path.join(os.tmpdir(), 'spot2-')), wrote = [], launched = [], said = []; let polls = 0
  const s = spotify({ here: data, data, findA: () => null, say: o => said.push(o), toast: t => said.push({ t: 'toast', text: t }), track: x => x, killTree: () => {}, want: () => false, fetch: async () => { throw new Error('no network in this test') }, nap: async () => { if (++polls === 3) s._t.heard({ on: true, title: 'T', artist: 'A', playing: false }) },
    running: async () => false, find: () => ({ exe: 'x', args: ['--minimized'] }), launch: a => launched.push(a), hide: () => {} })
  s._t.pipe({ stdin: { write: l => wrote.push(l) } }); await s.act['spotify.start']()
  assert.equal(launched.length, 1); assert.deepEqual(wrote, ['play\n'], 'resumed by Media.exe once it was up'); assert.ok(!said.some(o => o.t === 'spotify.need'), 'no sign-in nag for plain play') }
/* not installed */
{ const said = [], data = fs.mkdtempSync(path.join(os.tmpdir(), 'spot2-')); const s = spotify({ here: data, data, findA: () => null, say: o => said.push(o), toast: t => said.push({ t: 'toast', text: t }), track: x => x, killTree: () => {}, want: () => false, nap: async () => {}, running: async () => false, find: () => null, launch: () => assert.fail('nothing to launch'), hide: () => {} })
  await s.act['spotify.start'](); assert.match(said.find(o => o.t === 'toast').text, /not installed/) }

/* 5. finding Spotify on a PC */
const ex = set => f => set.includes(f)
assert.deepEqual(findSpotify({ APPDATA: 'C:\\U\\R', LOCALAPPDATA: 'C:\\U\\L' }, ex(['C:\\U\\R\\Spotify\\Spotify.exe']), () => []), { exe: 'C:\\U\\R\\Spotify\\Spotify.exe', args: ['--minimized'] }, 'classic install')
assert.deepEqual(findSpotify({ APPDATA: 'C:\\U\\R', LOCALAPPDATA: 'C:\\U\\L' }, ex(['C:\\U\\L\\Microsoft\\WindowsApps\\Spotify.exe']), () => []), { exe: 'C:\\U\\L\\Microsoft\\WindowsApps\\Spotify.exe', args: ['--minimized'] }, 'Store app alias')
assert.deepEqual(findSpotify({ APPDATA: 'C:\\U\\R', LOCALAPPDATA: 'C:\\U\\L' }, () => false, () => ['Foo', 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0']), { exe: 'explorer.exe', args: ['shell:AppsFolder\\SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify'] }, 'Store app by AppsFolder id')
assert.equal(findSpotify({}, () => false, () => []), null)
const real = findSpotify(); console.log('on this PC Spotify would start as:', real ? real.exe + ' ' + real.args.join(' ') : 'not found')
assert.match(_test.HIDE, /ShowWindowAsync\(\$h,7\)/, 'minimises without activating (SW_SHOWMINNOACTIVE)')
r.s.close(); console.log('spot2-test: all passed'); process.exit(0)
