/* spot.mjs against a fake Spotify: no network, no real account. */
import { spotify } from '../app/spot.mjs'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict'
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'spot-')), said = [], calls = []
const res = (status, j) => ({ ok: status < 300, status, json: async () => j ?? {}, text: async () => j == null ? '' : JSON.stringify(j) })
let liked = false, playOk = 404
const fetch = async (url, o = {}) => { calls.push([o.method ?? 'GET', url]); const u = new URL(url)
  if (u.host === 'accounts.spotify.com') { const b = new URLSearchParams(o.body); if (b.get('grant_type') === 'authorization_code') { assert.ok(b.get('code_verifier')?.length >= 43); return res(200, { access_token: 'A1', refresh_token: 'R1', expires_in: 3600 }) } return res(200, { access_token: 'A2', expires_in: 3600 }) }
  assert.match(o.headers.Authorization, /^Bearer A/)
  if (u.pathname.endsWith('/currently-playing')) return res(200, { item: { id: 'T1' } })
  if (u.pathname.endsWith('/library/contains')) { assert.equal(u.searchParams.get('uris'), 'spotify:track:T1'); return res(200, [liked]) }
  if (u.pathname.endsWith('/me/library')) { assert.equal(u.searchParams.get('uris'), 'spotify:track:T1'); liked = o.method === 'PUT'; return res(200) }
  if (u.pathname.endsWith('/me/player/devices')) return res(200, { devices: [{ id: 'D1', type: 'Computer' }] })
  if (u.pathname.endsWith('/me/player/play')) { const r = u.searchParams.get('device_id') ? 204 : playOk; return res(r, r === 204 ? null : { error: {} }) }
  return res(404) }
const opened = []
const s = spotify({ here: data, data, findA: () => null, say: o => said.push(o), toast: t => said.push({ t: 'toast', text: t }), track: p => p, killTree: () => {}, want: () => false, open: u => opened.push(u), fetch })
const last = t => [...said].reverse().find(o => o.t === t)
await s.act['spotify.like'](); assert.equal(last('spotify.need')?.why, 'like', 'like asks to connect first')
s.act['spotify.login'](); assert.equal(last('spotify.need')?.why, 'key', 'no key yet')
s.act['spotify.key']({ client: 'nope' }); assert.match(last('toast').text, /Client ID/)
s.act['spotify.key']({ client: 'a'.repeat(32) }); const go = last('spotify.go'); assert.ok(go, 'sign-in page offered')
const au = new URL(go.url); assert.equal(au.searchParams.get('code_challenge_method'), 'S256'); assert.equal(au.searchParams.get('redirect_uri'), 'http://127.0.0.1:47930/spotify')
const bad = await globalThis.fetch('http://127.0.0.1:47930/spotify?code=x&state=wrong'); assert.equal(bad.status, 400, 'a wrong state is refused')
const ok = await globalThis.fetch('http://127.0.0.1:47930/spotify?code=x&state=' + au.searchParams.get('state')); assert.equal(ok.status, 200); await ok.text()
assert.equal(last('spotify.linked')?.ok, true); const kept = JSON.parse(fs.readFileSync(path.join(data, 'spotify.json'), 'utf8')); assert.equal(kept.refresh, 'R1')
await new Promise(r => setTimeout(r, 50))
await s.act['spotify.like'](); assert.equal(liked, true, 'liked'); assert.equal(last('media').liked, true)
await s.act['spotify.like'](); assert.equal(liked, false, 'unliked')
await s.act['spotify.dj'](); assert.ok(calls.some(c => c[1].includes('device_id=D1')), 'DJ retried on the PC'); assert.equal(last('toast').text, 'DJ is on')
playOk = 403; await s.act['spotify.dj'](); assert.equal(opened.at(-1), 'spotify:playlist:37i9dQZF1EYkqdzj48dyYq', 'falls back to Spotify itself')
s.act['spotify.out'](); assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'spotify.json'), 'utf8')).refresh, undefined)
s.close(); fs.rmSync(data, { recursive: true, force: true }); console.log('spot-test: all passed')
