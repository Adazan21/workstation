// Other launchers' games without touching this PC's launchers: made-up Epic, Xbox, Battle.net, EA, Ubisoft, Riot, Rockstar, Amazon and itch files in a temporary folder, and a made-up Windows list (sys) instead of the registry. Nothing is started.
import { execFileSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '../app')
let good = 0, bad = 0; const check = (t, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + t + (ok ? '' : '  ' + String(more).slice(0, 600))) }
for (const f of ['games.mjs', 'arcade.mjs', 'viewer.mjs', 'engine.mjs']) { let ok = true, e = ''; try { execFileSync(process.execPath, ['--check', path.join(APP, f)], { stdio: 'pipe' }) } catch (x) { ok = false; e = x.stderr } check('node --check ' + f, ok, e) }
{ let ok = true, e = ''; try { execFileSync(process.execPath, ['--experimental-default-type=module', '--check', path.join(APP, 'looks/games/look.js')], { stdio: 'pipe' }) } catch (x) { ok = false; e = x.stderr } check('node --check looks/games/look.js', ok, e) }

const T = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'launchers-'))), at = (...p) => path.join(T, ...p), put = (f, t = 'x') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); return f }, fwd = p => p.replace(/\\/g, '/')
process.env.ProgramData = at('PD'); process.env.APPDATA = at('AppData') /* the launchers' own files live here for this test */
const G = await import('../app/games.mjs'), { arcade } = await import('../app/arcade.mjs'), { viewer } = await import('../app/viewer.mjs')
const png = (w, h) => { const b = Buffer.alloc(33); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(0x0d0a1a0a, 4); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b }

// ---- Epic: install manifests and the catalog cache
const ED = at('EpicData'), FN = at('Epic', 'Fortnite'), FNX = put(at('Epic', 'Fortnite', 'FortniteGame/Binaries/Win64/FortniteLauncher.exe')), OD = at('Epic', 'Odd'), ODX = put(at('Epic', 'Odd', 'Odd.exe'))
const item = (n, o) => put(path.join(ED, 'Manifests', n + '.item'), JSON.stringify({ AppCategories: ['public', 'games', 'applications'], ...o }))
item('A', { AppName: 'Fortnite', DisplayName: 'Fortnite', CatalogNamespace: 'fn', CatalogItemId: '4fe75bbc5a674f4f9b356b5c90567da5', InstallLocation: FN, LaunchExecutable: 'FortniteGame/Binaries/Win64/FortniteLauncher.exe', InstallSize: 5 })
item('B', { AppName: 'FortniteDLC', MainGameAppName: 'Fortnite', DisplayName: 'A pack', CatalogNamespace: 'fn', CatalogItemId: 'b', InstallLocation: FN })
item('C', { AppName: 'Half', DisplayName: 'Half done', CatalogNamespace: 'x', CatalogItemId: 'c', InstallLocation: FN, bIsIncompleteInstall: true })
item('D', { AppName: 'Odd', DisplayName: 'Odd Names', CatalogNamespace: 'bad name!', CatalogItemId: 'd', InstallLocation: OD, LaunchExecutable: 'Odd.exe' })
item('E', { AppName: 'Gone', DisplayName: 'Gone', CatalogNamespace: 'g', CatalogItemId: 'e', InstallLocation: at('Epic', 'nothing here') })
item('F', { AppName: 'Engine', DisplayName: 'Unreal Engine', CatalogNamespace: 'ue', CatalogItemId: 'f', InstallLocation: FN, AppCategories: ['engines'] })
put(path.join(ED, 'Catalog/catcache.bin'), Buffer.from(JSON.stringify([{ id: '4fe75bbc5a674f4f9b356b5c90567da5', namespace: 'fn', keyImages: [{ type: 'Thumbnail', url: 'https://cdn1.epicgames.com/thumb.jpg', width: 1200, height: 1600 }, { type: 'DieselGameBox', url: 'https://cdn1.epicgames.com/box.jpg', width: 2560, height: 1440 }, { type: 'DieselGameBoxTall', url: 'https://cdn2.unrealengine.com/tall.jpg', width: 1200, height: 1600 }, { type: 'DieselGameBoxLogo', url: 'https://cdn1.epicgames.com/logo.png' }, { type: 'Screenshot', url: 'javascript:alert(1)' }] }, { id: 'd', keyImages: [{ type: 'DieselGameBoxTall', url: 'https://evil.example.com/a.jpg' }, { type: 'DieselGameBox', url: 'https://cdn1.epicgames.com/wide-only.jpg', width: 1920, height: 1080 }] }])).toString('base64'))
let e = G.epicGames(path.join(ED, 'Manifests'), path.join(ED, 'Catalog/catcache.bin')); const fn = e.find(g => g.id === 'epic:Fortnite'), odd = e.find(g => g.id === 'epic:Odd')
check('Epic: installed games only (no add-ons, half installs, missing folders or engines)', e.length === 2 && fn && odd, JSON.stringify(e.map(g => g.id)))
check('Epic: starts through the launcher address, with the exe kept as the fallback', fn.run === 'com.epicgames.launcher://apps/fn%3A4fe75bbc5a674f4f9b356b5c90567da5%3AFortnite?action=launch&silent=true' && fn.exe === FNX && fn.icon === FNX, JSON.stringify(fn))
check('Epic: cover, wide picture and logo from the local catalog', fn.art?.cover === 'https://cdn2.unrealengine.com/tall.jpg' && fn.art.hero === 'https://cdn1.epicgames.com/box.jpg' && fn.art.logo === 'https://cdn1.epicgames.com/logo.png', JSON.stringify(fn.art))
check('Epic: ids that do not fit an address fall back to the exe, and foreign picture hosts are dropped', !odd.run && odd.exe === ODX && odd.art?.cover === 'https://cdn1.epicgames.com/wide-only.jpg' && !JSON.stringify(e).includes('evil'), JSON.stringify(odd))
e = G.epicGames(path.join(ED, 'Manifests'), path.join(ED, 'Catalog/catcache.bin'), new Set(['uplay'])); check('Epic: without the launcher set up, the exe is used', e.length === 2 && e.every(g => !g.run && g.exe))
check('Epic: a broken catalog only loses the pictures', (put(at('bad.bin'), '%%% not base64 json'), G.epicArt(at('bad.bin')).size === 0))

// ---- Xbox: the package's own logo files
const XC = at('XboxGames', 'Space Game', 'Content'); put(path.join(XC, 'SpaceGame.exe'), 'game'.repeat(50))
for (const [f, w, h] of [['Assets/Logo.scale-100.png', 150, 150], ['Assets/Logo.scale-200.png', 300, 300], ['Assets/Logo.contrast-black_scale-400.png', 600, 600], ['Assets/Small.targetsize-256_altform-unplated.png', 256, 256], ['Assets/Splash.scale-100.png', 620, 300], ['Assets/scale-200/Splash.png', 1240, 600]]) put(path.join(XC, f), png(w, h))
const xb = { family: 'Studio.SpaceGame_abc123', app: 'Game', name: 'ms-resource:Name', visual: 'ms-resource:Name', title: 'Space Game', dir: XC, logos: ['Assets\\Logo.png', 'Assets\\Small.png', 'ms-appx:///nope.png'], wide: ['Assets\\Splash.png'], bg: '#102030' }, xa = G.xboxArt(xb)
check('Xbox: the biggest logo (scale-NNN names, high contrast left out) as a tile', xa?.cover === path.join(XC, 'Assets/Logo.scale-200.png') && xa.tile === true && xa.bg === '#102030', JSON.stringify(xa))
check('Xbox: the biggest wide picture, also from scale-NNN folders', xa?.hero === path.join(XC, 'Assets/scale-200/Splash.png'), xa?.hero)
check('Xbox: never a picture outside the package', G.bigPic(XC, '..\\..\\x.png') === null && G.bigPic(XC, 'Assets\\None.png') === null)

// ---- Battle.net: product.db (protobuf) and Windows' list of programs
const vint = n => { const o = []; do { let c = n % 128; n = Math.floor(n / 128); if (n) c |= 128; o.push(c) } while (n); return Buffer.from(o) }, fld = (f, v) => typeof v === 'number' ? Buffer.concat([vint(f * 8), vint(v)]) : Buffer.concat([vint(f * 8 + 2), vint(Buffer.byteLength(v)), Buffer.from(v)])
const inst = (uid, code, dir) => fld(1, Buffer.concat([fld(1, uid), fld(2, code), fld(3, Buffer.concat([fld(1, fwd(dir)), fld(2, 'us')])), fld(4, fld(1, fld(1, 1))), Buffer.concat([vint(9 * 8 + 1), Buffer.alloc(8)])]))
const BN = put(at('Battle.net', 'Battle.net.exe')), OW = at('Games', 'Overwatch'), OWX = put(path.join(OW, '_retail_/Overwatch.exe')), W3 = at('Warcraft III'); put(path.join(W3, '_retail_/x86_64/Warcraft III.exe'))
const DB = put(at('PD', 'Battle.net/Agent/product.db'), Buffer.concat([inst('agent', 'agent', at('PD', 'Battle.net/Agent')), inst('battle.net', 'bna', at('Battle.net')), inst('prometheus', 'Pro', OW), inst('fenris', 'Fen', at('not installed')), fld(2, 'x')]))
const blz = (uid, name, dir, icon) => ({ key: name, name, pub: 'Blizzard Entertainment', dir, icon, un: `"C:\\ProgramData\\Battle.net\\Agent\\Blizzard Uninstaller.exe" --lang=enUS --uid=${uid} --displayname="${name}"` })
const bApps = [blz('prometheus', 'Overwatch', OW, OWX), blz('w3', 'Warcraft III', W3), blz('mystery', 'Mystery', at('Battle.net')), blz('viper', 'Call of Duty Black Ops 4', 'E:\\nowhere\\BO4')]
check('protobuf: fields, inner messages and skipped number types', (p => p[1].length === 4 && Buffer.from(p[2][0]).toString() === 'x' && (q => Buffer.from(q[2][0]).toString() === 'Pro' && q[9].length === 1)(G.proto(p[1][2])))(G.proto(fs.readFileSync(DB))))
let b = G.battleGames({ db: DB, apps: bApps }); const ow = b.find(g => g.id === 'bnet:prometheus'), w3 = b.find(g => g.id === 'bnet:w3')
check('Battle.net: installed games from product.db, plus ones only Windows lists (never Battle.net itself or missing folders)', b.length === 2 && ow && w3, JSON.stringify(b.map(g => g.id)))
check('Battle.net: started by Battle.net with its code, named and pictured from Windows\' list', ow.exe === BN && JSON.stringify(ow.args) === '["--exec=launch Pro"]' && ow.name === 'Overwatch' && ow.icon === OWX && ow.from === 'Battle.net' && JSON.stringify(w3.args) === '["--exec=launch W3"]', JSON.stringify(ow))
put(at('PD', 'Battle.net/Agent/broken.db'), Buffer.from([0x0a, 0xff, 0xff, 0x7f, 1])); b = G.battleGames({ db: at('PD', 'Battle.net/Agent/broken.db'), apps: [...bApps, blz('battle.net', 'Battle.net', at('Battle.net'))] }); check('Battle.net: a product.db it cannot read still leaves the listed games', b.length === 2 && b.every(g => g.exe === BN), JSON.stringify(b))

// ---- EA app: Windows' list and __Installer\installerdata.xml
const TF = at('Titanfall2'), TFX = put(path.join(TF, 'Titanfall2.exe')); put(path.join(TF, 'Titanfall2_trial.exe'), 'bigger trial file'.repeat(99))
put(path.join(TF, '__Installer/installerdata.xml'), '<DiPManifest version="4.0"><gameTitles><gameTitle locale="en_US">Titanfall 2 &amp; more</gameTitle></gameTitles><contentIDs><contentID>1035052</contentID></contentIDs><runtime><launcher uid="t"><filePath>[HKEY_LOCAL_MACHINE\\SOFTWARE\\Respawn\\Titanfall2\\Install Dir]Titanfall2_trial.exe</filePath><trial>1</trial></launcher><launcher><filePath>[HKEY_LOCAL_MACHINE\\SOFTWARE\\Respawn\\Titanfall2\\Install Dir]Titanfall2.exe</filePath><trial>0</trial></launcher></runtime></DiPManifest>')
const eApps = [{ key: '{4BD80373-FEE7-45B6-8249-6E8E98717405}', name: '', pub: 'Electronic Arts, Inc.', dir: TF + '\\', un: '"C:\\Program Files\\Common Files\\EAInstaller\\Titanfall2\\Cleanup.exe" uninstall_game -autologging' }, { key: '{X}', name: 'Gone', dir: 'E:\\Gone\\', un: '"C:\\Program Files\\Common Files\\EAInstaller\\Gone\\Cleanup.exe" uninstall_game' }]
const ea = G.eaGames({ apps: eApps }); check('EA: the game installerdata.xml names (not its trial), from its own folder', ea.length === 1 && ea[0].exe === TFX && ea[0].id === 'ea:4bd80373-fee7-45b6-8249-6e8e98717405' && ea[0].name === 'Titanfall 2 & more' && ea[0].from === 'EA', JSON.stringify(ea))

// ---- Ubisoft Connect: its registry list and Windows' list
const FC = at('Games', 'Far Cry 5'), FCX = put(path.join(FC, 'bin/FarCry5.exe'), 'game'.repeat(80)), UICO = put(at('ubi', 'icon.ico'))
const ubi = [{ id: '1803', dir: fwd(FC) + '/' }, { id: '17903', dir: 'A:/gone/Star Wars Outlaws/' }, { id: '../x', dir: fwd(FC) }], uApps = [{ key: 'Uplay Install 1803', name: 'Far Cry 5', pub: 'Ubisoft', dir: fwd(FC) + '/', icon: fwd(UICO), un: '"C:\\Program Files (x86)\\Ubisoft\\Ubisoft Game Launcher\\UbisoftConnect.exe" uplay://uninstall/1803' }]
let u = G.ubiGames({ ubi, apps: uApps, uris: new Set(['uplay']) }); check('Ubisoft: started through Ubisoft Connect by number, named from Windows\' list', u.length === 1 && u[0].run === 'uplay://launch/1803/0' && u[0].name === 'Far Cry 5' && u[0].icon === path.resolve(UICO) && u[0].dir === FC, JSON.stringify(u))
u = G.ubiGames({ ubi, apps: uApps, uris: new Set() }); check('Ubisoft: without Ubisoft Connect set up, the game\'s own program', u.length === 1 && !u[0].run && u[0].exe === FCX, JSON.stringify(u))

// ---- Riot: RiotClientInstalls.json, Metadata and Windows' list
const RC = put(at('Riot Games', 'Riot Client', 'RiotClientServices.exe')), VL = at('Riot Games', 'VALORANT', 'live'); put(path.join(VL, 'VALORANT.exe')); const RD = at('PD', 'Riot Games')
put(path.join(RD, 'RiotClientInstalls.json'), JSON.stringify({ associated_client: { [fwd(VL) + '/']: fwd(RC) }, rc_default: fwd(RC), rc_live: fwd(RC) }))
put(path.join(RD, 'Metadata/valorant.live/valorant.live.product_settings.yaml'), `product_install_full_path: "${fwd(VL)}"\nproduct_install_root: "${fwd(at('Riot Games'))}"\nshortcut_name: "VALORANT.lnk"\nshould_create_shortcut: true\n`); const VICO = put(path.join(RD, 'Metadata/valorant.live/valorant.live.ico'))
put(path.join(RD, 'Metadata/league_of_legends.live/league_of_legends.live.product_settings.yaml'), 'product_install_full_path: "E:/nowhere/League of Legends"\n'); put(path.join(RD, 'Metadata/Riot Client/x.yaml'))
let r = G.riotGames({ root: RD }); check('Riot: installed games from the Riot Client\'s own files, started by the Riot Client', r.length === 1 && r[0].id === 'riot:valorant.live' && r[0].name === 'VALORANT' && r[0].exe === RC && JSON.stringify(r[0].args) === '["--launch-product=valorant","--launch-patchline=live"]' && r[0].icon === VICO && r[0].from === 'Riot', JSON.stringify(r))
const LR = at('Riot Games', 'LoR'); fs.mkdirSync(LR, { recursive: true }); r = G.riotGames({ root: at('no riot'), apps: [{ key: 'Riot Game bacon.live', name: 'Legends of Runeterra', pub: 'Riot Games, Inc', dir: fwd(LR), un: `"${RC}" --uninstall-product=bacon --uninstall-patchline=live` }] }); check('Riot: Windows\' list alone is enough', r.length === 1 && r[0].exe === RC && r[0].args[0] === '--launch-product=bacon' && r[0].name === 'Legends of Runeterra', JSON.stringify(r))

// ---- Rockstar: its registry keys and Windows' list
const GT = at('gta'), PLAY = put(path.join(GT, 'PlayGTAV.exe')); put(path.join(GT, 'GTA5.exe'), 'much bigger'.repeat(999)); put(at('Launcher', 'Launcher.exe'))
const rk = G.rockstarGames({ rgl: [{ name: 'Grand Theft Auto V', dir: GT }, { name: 'Launcher', dir: at('Launcher') }, { name: 'Red Dead Redemption 2', dir: null }, { name: 'GTAV Language Switcher', dir: null }], apps: [{ key: '{E01}', name: 'Grand Theft Auto V', pub: 'Rockstar Games', dir: GT + '\\' }, { key: 'Rockstar Games Launcher', name: 'Rockstar Games Launcher', pub: 'Rockstar Games', dir: at('Launcher') }] })
check('Rockstar: each game once, by its Play*.exe, never the launcher itself', rk.length === 1 && rk[0].exe === PLAY && rk[0].name === 'Grand Theft Auto V' && rk[0].from === 'Rockstar', JSON.stringify(rk))

// ---- Amazon Games: Windows' list and fuel.json
const SS = at('Amazon Games', 'Library', 'Sunless Sea'), SSX = put(path.join(SS, 'Sunless Sea.exe')); put(path.join(SS, 'fuel.json'), '\uFEFF' + JSON.stringify({ SchemaVersion: '2', Main: { Command: 'Sunless Sea.exe' } }))
const aApps = [{ key: 'AmazonGames/Sunless Sea', name: 'Sunless Sea', pub: 'Failbetter Games', dir: SS, un: '"C:\\Users\\x\\AppData\\Local\\Amazon Games\\App\\Amazon Game Remover.exe" -m Game -p amzn1.adg.product.1234-abcd' }]
let am = G.amazonGames({ apps: aApps, uris: new Set(['amazon-games']) }); check('Amazon: started through Amazon Games by product, the fuel.json program kept', am.length === 1 && am[0].run === 'amazon-games://play/amzn1.adg.product.1234-abcd' && am[0].exe === SSX && am[0].from === 'Amazon', JSON.stringify(am))
am = G.amazonGames({ apps: aApps, uris: new Set() }); check('Amazon: without the app set up, the fuel.json program', am.length === 1 && !am[0].run && am[0].exe === SSX)

// ---- itch: receipts in each game's folder
const IA = at('AppData', 'itch', 'apps'), CG = path.join(IA, 'cool-game'), CGX = put(path.join(CG, 'CoolGame.exe'))
put(path.join(CG, '.itch/receipt.json.gz'), zlib.gzipSync(JSON.stringify({ game: { id: 42, title: 'Cool Game', coverUrl: 'https://img.itch.zone/aW1n/315x250%23c/abc.png', classification: 'game' } })))
put(path.join(IA, 'a-tool/Tool.exe')); put(path.join(IA, 'a-tool/.itch/receipt.json.gz'), zlib.gzipSync(JSON.stringify({ game: { id: 7, title: 'A Tool', classification: 'tool' } }))); put(path.join(IA, 'no-receipt/x.exe'))
const it = G.itchGames([IA]); check('itch: games with a receipt, named and with their cover', it.length === 1 && it[0].id === 'itch:42' && it[0].name === 'Cool Game' && it[0].exe === CGX && it[0].art?.cover === 'https://img.itch.zone/aW1n/315x250%23c/abc.png' && it[0].from === 'itch', JSON.stringify(it))

// ---- all together, as game mode sees it
const sys = { steam: null, drives: [T], gog: [], epic: ED, uris: ['com.epicgames.launcher', 'battlenet', 'uplay', 'amazon-games'], xbox: [xb, { family: 'Microsoft.GamingApp_8wekyb3d8bbwe', app: 'Microsoft.Xbox.App', name: 'Xbox', dir: XC }, { family: 'Studio.Pack_1', name: 'A DLC without a program' }], apps: [...bApps, ...eApps, ...uApps, ...aApps, { key: 'Riot Game valorant.live', name: 'VALORANT', pub: 'Riot Games, Inc', dir: fwd(VL), un: `"${RC}" --uninstall-product=valorant --uninstall-patchline=live`, icon: fwd(VICO) }], ubi, rgl: [{ name: 'Grand Theft Auto V', dir: GT }] }
const lib = await G.scan({ sys }), by = {}; for (const g of lib.games) by[g.from] = (by[g.from] ?? 0) + 1
const sorted = o => JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a], [b]) => a < b ? -1 : 1)))
check('scan: every launcher, each game once', sorted(by) === sorted({ Amazon: 1, 'Battle.net': 2, itch: 1, Epic: 2, EA: 1, Ubisoft: 1, Rockstar: 1, Riot: 1, Xbox: 1 }), sorted(by) + ' ' + JSON.stringify(lib.games.map(g => [g.from, g.name])))
check('scan: the folder scan leaves launchers\' games alone (Ubisoft in Games, Xbox in XboxGames\\<game>\\Content, Battle.net in Games)', !lib.games.some(g => g.from === 'Folder') && lib.games.filter(g => /Far Cry|Space Game|Overwatch/.test(g.name)).length === 3, JSON.stringify(lib.games.map(g => [g.from, g.name])))
check('scan: Store parts that are not games are left out, Xbox games keep their own name', !lib.games.some(g => g.id === 'xbox:Microsoft.GamingApp_8wekyb3d8bbwe') && lib.games.find(g => g.id === 'xbox:Studio.SpaceGame_abc123')?.name === 'Space Game')
const bad2 = lib.games.filter(g => !(g.run ? /^(?:[a-z][\w.+-]*:\/\/[^\s"]+|shell:AppsFolder\\[\w.-]+![\w.-]+)$/i.test(g.run) : g.exe && fs.existsSync(g.exe) && (!g.args || g.args.every(a => typeof a === 'string' && !/["\r\n]/.test(a)))))
check('scan: every launch is a well-formed address or a program that is there', !bad2.length && lib.games.every(g => g.id && g.name && g.from && g.installed), JSON.stringify(bad2))

// ---- game mode: pictures through the private address, launchers started the right way
const calls = [], out = [], fake = (exe, args, o) => { const p = new EventEmitter(); p.unref = () => {}; p.pid = 9; calls.push({ exe, args, cwd: o.cwd }); return p }
const F = arcade({ data: at('data'), say: m => out.push(m), toast: t => out.push({ toast: t }), load: (f, d) => d, store: () => {}, env: () => ({}), launch: to => calls.push({ launch: to }), spawnIt: fake, find: () => G.scan({ sys }), probe: async () => sys, make: () => null, pic: p => 'http://127.0.0.1:1/k/' + path.basename(p) })
await F.act.get(); const shown = out.findLast(m => m.t === 'games'), sx = shown?.games.find(g => g.id === 'xbox:Studio.SpaceGame_abc123'), se = shown?.games.find(g => g.id === 'epic:Fortnite')
check('game mode: Xbox logos become private addresses, web pictures stay as they are', sx?.art?.cover === 'http://127.0.0.1:1/k/Logo.scale-200.png' && sx.art.hero === 'http://127.0.0.1:1/k/Splash.png' && sx.art.tile === true && se?.art?.cover === 'https://cdn2.unrealengine.com/tall.jpg', JSON.stringify([sx, se]))
check('game mode: no programs, addresses or folders go to the screen', shown.games.every(g => !('exe' in g) && !('run' in g) && !('args' in g) && !('dir' in g)))
await F.play({ id: 'bnet:prometheus' }); check('game mode: Battle.net is told which game, and nothing waits on it', calls.at(-1)?.exe === BN && calls.at(-1).args.join() === '--exec=launch Pro' && out.at(-1).t === 'games.on', JSON.stringify([calls.at(-1), out.at(-1)]))
await F.play({ id: 'riot:valorant.live' }); check('game mode: so is the Riot Client', calls.at(-1)?.exe === RC && calls.at(-1).args.join(' ') === '--launch-product=valorant --launch-patchline=live')
await F.play({ id: 'ubi:1803' }); check('game mode: Ubisoft through its address', calls.at(-1)?.launch === 'uplay://launch/1803/0')
await F.play({ id: 'ea:4bd80373-fee7-45b6-8249-6e8e98717405' }); check('game mode: an EA game by its own program, followed until it closes', calls.at(-1)?.exe === TFX && calls.at(-1).args.length === 0 && out.at(-1).t === 'games.up')

// ---- the private address serves pictures only
const V = viewer({ say: () => {} }), PIC = path.join(XC, 'Assets/Logo.scale-200.png'); let url = null; for (let i = 0; i < 100 && !url; i++) { url = V.serve(PIC); if (!url) await new Promise(ok => setTimeout(ok, 20)) }
const get = u => new Promise(ok => http.get(u, s => { const b = []; s.on('data', d => b.push(d)); s.on('end', () => ok({ code: s.statusCode, body: Buffer.concat(b), cors: s.headers['access-control-allow-origin'] })) }).on('error', () => ok({ code: 0 })))
const got = url ? await get(url) : { code: -1 }; check('viewer: a game picture is served from its private address, for the 3D wall too', got.code === 200 && got.body.equals(fs.readFileSync(PIC)) && got.cors === '*' && V.serve(PIC) === url, JSON.stringify({ url, code: got.code }))
check('viewer: never other files, missing ones, or a made-up key', V.serve(put(at('notes.txt'))) === null && V.serve(at('none.png')) === null && (await get(url.replace(/\/[a-f0-9]{32}\//, '/' + '0'.repeat(32) + '/'))).code === 404)
V.close()

fs.rmSync(T, { recursive: true, force: true, maxRetries: 3 }); console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
