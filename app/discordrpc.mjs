// The island's Discord call row, from the Discord desktop app's own local connection (Discord RPC over its named pipe), the official way:
// nothing reads Discord's window or pages, and nothing is sent, typed, reacted to or joined by itself.
//   - the pipe \\?\pipe\discord-ipc-0..9; frames of [opcode int32 LE][length int32 LE][JSON]; a handshake {v:1, client_id}, then READY
//   - sign-in once: AUTHORIZE (Discord shows its own "authorise" box in the app) gives a code; the code, the app's client ID and secret go to
//     https://discord.com/api/oauth2/token (a form post, grant_type=authorization_code, the redirect address set on the app) for tokens;
//     AUTHENTICATE with the access token. Later starts refresh the token (grant_type=refresh_token) with no box at all.
//   - scopes rpc, rpc.voice.read (who is in the call, who talks, who is muted) and rpc.voice.write (your own mute and deafen, leaving)
//   - the call: GET_SELECTED_VOICE_CHANNEL; SUBSCRIBE to VOICE_STATE_CREATE / UPDATE / DELETE and SPEAKING_START / STOP for its channel,
//     and VOICE_CHANNEL_SELECT to follow you to another channel (or out of it)
//   - your buttons, one press = one command: SET_VOICE_SETTINGS {mute} / {deaf}, SELECT_VOICE_CHANNEL {channel_id: null} to leave
// Checked against docs.discord.com (developers/topics/rpc, topics/oauth2, reference#image-formatting) on 1 January 2027. Their note: the
// rpc scopes are for approved apps and the app's own testers (up to 50); a refusal is said in one line on the island's settings page.
// Secrets: the client secret and the tokens live only in Windows Credential Manager (DPAPI), as generic credentials "Workstation/DiscordRPC"
// (user: the client ID, password: the secret) and "Workstation/DiscordRPC.token"; read into memory when needed, never written to a file
// or a log. With WORKSTATION_DISCORD_PIPE set (the checks: a stand-in pipe) the vault is never touched: the secret comes from
// WORKSTATION_DISCORD_SECRET and tokens stay in memory.
// Runs only while the island is on and the call row is wanted; with no token it waits for "Connect" on the settings page. Discord not
// running: it looks again every 30 seconds while wanted, nothing else.
import net from 'node:net'
import { spawn } from 'node:child_process'

export const CLIENT_ID = '1588643452508176567' /* Workstation's own Discord app (not a secret) */
const SCOPES = ['rpc', 'rpc.voice.read', 'rpc.voice.write'], VAULT = 'Workstation/DiscordRPC', VAULT_TOKEN = 'Workstation/DiscordRPC.token'
const EVENTS = ['VOICE_STATE_CREATE', 'VOICE_STATE_UPDATE', 'VOICE_STATE_DELETE', 'SPEAKING_START', 'SPEAKING_STOP']

/* Credential Manager through Windows PowerShell (CredRead / CredWrite, generic credentials); the secret goes in and out by stdin/stdout */
const CRED_CS = `using System; using System.Runtime.InteropServices; public static class WsCred {
[StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct C { public int Flags; public int Type; public string TargetName; public string Comment; public long LastWritten; public int BlobSize; public IntPtr Blob; public int Persist; public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName; }
[DllImport("advapi32", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool R(string t, int type, int f, out IntPtr c);
[DllImport("advapi32", EntryPoint="CredWriteW", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool W(ref C c, int f);
[DllImport("advapi32", EntryPoint="CredDeleteW", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool D(string t, int type, int f);
[DllImport("advapi32")] static extern void CredFree(IntPtr p);
public static string Read(string t) { IntPtr p; if (!R(t, 1, 0, out p)) return ""; try { var c = (C)Marshal.PtrToStructure(p, typeof(C)); var pw = c.BlobSize > 0 ? Marshal.PtrToStringUni(c.Blob, c.BlobSize / 2) : ""; return Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(c.UserName ?? "")) + "." + Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(pw)); } finally { CredFree(p); } }
public static bool Write(string t, string u, string pw) { var b = System.Text.Encoding.Unicode.GetBytes(pw); var c = new C { Type = 1, TargetName = t, UserName = u, BlobSize = b.Length, Persist = 2 }; c.Blob = Marshal.AllocHGlobal(Math.Max(1, b.Length)); try { Marshal.Copy(b, 0, c.Blob, b.Length); return W(ref c, 0); } finally { Marshal.FreeHGlobal(c.Blob); } }
public static bool Delete(string t) { return D(t, 1, 0); } }`
export function vault(op, target, user = '', secret = '') {
  return new Promise(ok => {
    const ps = `$ErrorActionPreference='Stop'; Add-Type -TypeDefinition @'\n${CRED_CS}\n'@; $d = { param($x) [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($x)) }; $t = & $d ([Console]::In.ReadLine()); $u = & $d ([Console]::In.ReadLine()); $p = & $d ([Console]::In.ReadLine()); ` +
      (op === 'read' ? `[Console]::Out.Write([WsCred]::Read($t))` : op === 'write' ? `[Console]::Out.Write([WsCred]::Write($t, $u, $p))` : `[Console]::Out.Write([WsCred]::Delete($t))`)
    let out = ''; const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
    p.stdout.on('data', d => { out += d }); p.on('error', () => ok(null)); p.on('close', () => ok(out.trim()))
    const b = x => Buffer.from(String(x), 'utf8').toString('base64') /* as base64: no code page can change a letter on the way */
    p.stdin.end(b(target) + '\n' + b(user) + '\n' + b(secret) + '\n')
  })
}
const unb = s => Buffer.from(s || '', 'base64').toString('utf8')

// say: to the pages. prefs(): the settings. env: the process's (the checks point it at stand-ins).
export function discordRpc({ say, prefs, env = process.env }) {
  const FAKE = !!env.WORKSTATION_DISCORD_PIPE, PIPE = env.WORKSTATION_DISCORD_PIPE || '\\\\?\\pipe\\discord-ipc-', API = env.WORKSTATION_DISCORD_API || 'https://discord.com/api'
  const clientId = () => String(prefs().islandDiscordClient || CLIENT_ID).trim()
  const redirect = () => String(prefs().islandDiscordRedirect || 'http://127.0.0.1')
  const checks = !!env.WORKSTATION_FAKE_CLAUDE && !FAKE /* the other checks (a stand-in Claude): never the real Discord or the real vault */
  const wanted = () => !checks && !!prefs().island && prefs().islandDiscordCall !== false
  let sock = null, buf = Buffer.alloc(0), seq = 0, waits = new Map(), state = 'off', why = '', me = null, channel = null, people = new Map(), retry = 0, telling = 0, connecting = false
  let secret = null, tokens = null /* in memory only */
  const mem = { secret: FAKE ? env.WORKSTATION_DISCORD_SECRET || '' : null, token: null }

  function status(s, w = '') { if (s === state && w === why) return; state = s; why = w; say({ t: 'discord.rpc', state, why, client: clientId() }) }
  function tell() { clearTimeout(telling); telling = 0; say({ t: 'discord.call', on: !!channel, channel: channel && { id: channel.id, name: channel.name || '' }, me, people: [...people.values()] }) }
  const soon = () => { if (!telling) telling = setTimeout(tell, 40) } /* speaking changes come in bursts: told at most 25 times a second */

  // ---- the pipe
  function frame(op, o) { const j = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(8); h.writeInt32LE(op, 0); h.writeInt32LE(j.length, 4); sock?.write(Buffer.concat([h, j])) }
  const cmd = (name, args = {}, evt) => new Promise((ok, no) => { const nonce = 'ws' + ++seq; waits.set(nonce, { ok, no }); frame(1, { cmd: name, args, nonce, ...(evt ? { evt } : {}) }); setTimeout(() => { if (waits.delete(nonce)) no(new Error(name + ': no answer')) }, name === 'AUTHORIZE' ? 180000 : 15000) })
  function open(n = 0) {
    return new Promise(done => {
      if (n > 9) return done(false)
      const s = net.connect(PIPE + n)
      s.once('connect', () => { s.removeAllListeners('error'); done(s) })
      s.once('error', () => done(open(n + 1)))
    })
  }
  async function connect(interactive = false) {
    if (connecting || sock) { if (interactive && sock && state !== 'ready') auth(true); return }
    if (!wanted() && !interactive) return
    connecting = true; clearTimeout(retry); retry = 0
    const s = await open(); connecting = false
    if (!s) { status('noapp', 'The Discord app is not running.'); again(); return }
    sock = s; buf = Buffer.alloc(0)
    s.on('data', d => { buf = Buffer.concat([buf, d]); while (buf.length >= 8) { const op = buf.readInt32LE(0), len = buf.readInt32LE(4); if (buf.length < 8 + len) break; const body = buf.subarray(8, 8 + len); buf = buf.subarray(8 + len); let m = null; try { m = JSON.parse(body.toString('utf8')) } catch { } got(op, m, interactive) } })
    s.on('close', () => { sock = null; for (const w of waits.values()) w.no(new Error('Discord closed the connection')); waits.clear(); const had = !!channel; channel = null; people.clear(); if (had) tell(); if (wanted()) status('noapp', 'The Discord app closed.'); else status('off'); again() })
    s.on('error', () => { })
    frame(0, { v: 1, client_id: clientId() })
  }
  const again = () => { clearTimeout(retry); retry = wanted() && (tokens || mem.token || state !== 'setup') ? setTimeout(() => connect(false), 30000) : 0 }
  function got(op, m, interactive) {
    if (op === 3) return frame(4, m ?? {}) /* ping: pong */
    if (op === 2) { status('error', m?.message || 'Discord refused the connection.'); sock?.destroy(); return }
    if (!m) return
    if (m.nonce && waits.has(m.nonce)) { const w = waits.get(m.nonce); waits.delete(m.nonce); if (m.evt === 'ERROR') w.no(Object.assign(new Error(m.data?.message || 'Discord said no'), { code: m.data?.code })); else w.ok(m.data); return }
    if (m.cmd !== 'DISPATCH') return
    if (m.evt === 'READY') { auth(interactive); return }
    if (m.evt === 'VOICE_CHANNEL_SELECT') { follow(m.data?.channel_id ?? null); return }
    if (!channel) return
    if (m.evt === 'VOICE_STATE_CREATE' || m.evt === 'VOICE_STATE_UPDATE') { const p = person(m.data); if (p) { p.speaking = people.get(p.id)?.speaking ?? false; people.set(p.id, p); soon() } }
    else if (m.evt === 'VOICE_STATE_DELETE') { const id = m.data?.user?.id; if (id && people.delete(id)) soon() }
    else if (m.evt === 'SPEAKING_START' || m.evt === 'SPEAKING_STOP') { const p = people.get(m.data?.user_id); if (p && p.speaking !== (m.evt === 'SPEAKING_START')) { p.speaking = m.evt === 'SPEAKING_START'; soon() } }
  }
  function person(v) {
    const u = v?.user; if (!u?.id) return null; const s = v.voice_state ?? {}
    let idx = 0; try { idx = Number((BigInt(u.id) >> 22n) % 6n) } catch { }
    return { id: u.id, name: v.nick || u.global_name || u.username || 'Someone', avatar: u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : `https://cdn.discordapp.com/embed/avatars/${idx}.png`, mute: !!(s.mute || s.self_mute || s.suppress), deaf: !!(s.deaf || s.self_deaf), speaking: false, me: u.id === me }
  }

  // ---- signing in
  async function readSecret() { if (FAKE) return mem.secret; if (secret != null) return secret; const r = await vault('read', VAULT); if (!r) return null; const [u, p] = r.split('.'); secret = unb(p) || null; return secret }
  async function readToken() { if (FAKE) return mem.token; if (tokens) return tokens; const r = await vault('read', VAULT_TOKEN); if (!r) return null; try { tokens = JSON.parse(unb(r.split('.')[1])) } catch { tokens = null } return tokens }
  async function keepToken(t) { tokens = t; if (FAKE) { mem.token = t; return } await vault('write', VAULT_TOKEN, 'token', JSON.stringify(t)) }
  async function exchange(form) {
    const s = await readSecret(); if (!s) throw Object.assign(new Error('The Discord app\'s secret is not set up yet.'), { setup: true })
    const r = await fetch(API + '/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: clientId(), client_secret: s, ...form }), signal: AbortSignal.timeout(15000) })
    const j = await r.json().catch(() => ({})); if (!r.ok || !j.access_token) throw new Error('Discord did not give a sign-in: ' + (j.error_description || j.error || r.status))
    return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in || 0) * 1000 }
  }
  async function auth(interactive) {
    try {
      let t = await readToken()
      if (t?.refresh_token && (!t.access_token || t.expires_at < Date.now() + 60000)) { try { t = await exchange({ grant_type: 'refresh_token', refresh_token: t.refresh_token }); await keepToken(t) } catch (e) { if (e.setup) throw e; t = null } }
      if (!t?.access_token) {
        if (!interactive) { status('setup', 'Press Connect to let the island see your Discord calls.'); return }
        status('authorizing', 'Say yes in the Discord app.')
        const { code } = await cmd('AUTHORIZE', { client_id: clientId(), scopes: SCOPES })
        t = await exchange({ grant_type: 'authorization_code', code, redirect_uri: redirect() }); await keepToken(t)
      }
      const a = await cmd('AUTHENTICATE', { access_token: t.access_token }); me = a?.user?.id ?? null
      status('ready', '')
      await cmd('SUBSCRIBE', {}, 'VOICE_CHANNEL_SELECT')
      const ch = await cmd('GET_SELECTED_VOICE_CHANNEL'); await watch(ch)
    } catch (e) {
      const refused = /scope|approved|4002|4006|5000|invalid_scope|access_denied/i.test(e.message + ' ' + (e.code ?? ''))
      status(e.setup ? 'setup' : 'error', e.setup ? e.message : refused ? 'Discord refused the call scopes for this app (Discord lets only approved apps and their testers use them).' : e.message)
    }
  }
  async function follow(id) { if ((channel?.id ?? null) === id) return; if (!id) return watch(null); try { watch(await cmd('GET_CHANNEL', { channel_id: id })) } catch { watch(null) } }
  async function watch(ch) {
    const old = channel
    if (old) for (const e of EVENTS) cmd('UNSUBSCRIBE', { channel_id: old.id }, e).catch(() => { })
    channel = ch?.id ? { id: ch.id, name: ch.name || '' } : null; people.clear()
    if (channel) { for (const v of ch.voice_states ?? []) { const p = person(v); if (p) people.set(p.id, p) } for (const e of EVENTS) cmd('SUBSCRIBE', { channel_id: channel.id }, e).catch(() => { }) }
    tell()
  }

  // ---- what the pages ask
  const act = {
    'discord.rpc.state': () => { say({ t: 'discord.rpc', state, why, client: clientId() }); tell(); if (wanted() && !sock) connect(false) },
    'discord.rpc.connect': () => { if (!checks) connect(true) },
    'discord.rpc.secret': async ({ secret: s, client }) => { /* the settings page's paste box: into the vault, never a file */
      if (typeof s !== 'string' || !s.trim()) return
      const id = String(client || clientId()).trim()
      if (checks) return; if (FAKE) mem.secret = s.trim(); else { const ok = await vault('write', VAULT, id, s.trim()); if (ok !== 'True') { status('error', 'Windows did not keep the secret.'); return } secret = s.trim() }
      status(state === 'ready' ? 'ready' : 'setup', state === 'ready' ? '' : 'Saved. Press Connect.')
    },
    'discord.rpc.forget': async () => { tokens = null; mem.token = null; if (!FAKE && !checks) await vault('delete', VAULT_TOKEN); sock?.destroy(); status('setup', 'Forgotten. Press Connect to sign in again.') },
    'discord.rpc.mute': ({ on }) => state === 'ready' && cmd('SET_VOICE_SETTINGS', { mute: !!on }).catch(e => say({ t: 'toast', text: 'Discord: ' + e.message })), /* your press, once */
    'discord.rpc.deaf': ({ on }) => state === 'ready' && cmd('SET_VOICE_SETTINGS', { deaf: !!on }).catch(e => say({ t: 'toast', text: 'Discord: ' + e.message })),
    'discord.rpc.leave': () => state === 'ready' && channel && cmd('SELECT_VOICE_CHANNEL', { channel_id: null }).catch(e => say({ t: 'toast', text: 'Discord: ' + e.message }))
  }
  /* the settings changed: start when wanted (with a token already kept, no box appears), stop when not */
  function changed() { if (wanted()) { if (!sock && !connecting) readToken().then(t => { if (t || FAKE) connect(false); else status('setup', 'Press Connect to let the island see your Discord calls.') }) } else { clearTimeout(retry); retry = 0; sock?.destroy(); sock = null; status('off') } }
  return { act, changed }
}
