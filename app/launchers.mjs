// The game launchers on this PC, so each one opens from game mode with one press. Windows' own Start menu list says what is installed; nothing is searched for on the drives.
import { ps } from './games.mjs'
// [id, name, how its Start menu entry is known (its app id, or its name after "name:"), the name its games carry in the library]
const KNOWN = [
  ['epic', 'Epic Games', /\\EpicGamesLauncher\.exe$/i, 'Epic'], ['ea', 'EA app', /\\(EALauncher|EADesktop|Origin)\.exe$/i, 'EA'], ['ubisoft', 'Ubisoft Connect', /^Ubisoft\.UPC|\\(UbisoftConnect|upc)\.exe$/i, 'Ubisoft'], ['bnet', 'Battle.net', /\\Battle\.net( Launcher)?\.exe$/i, 'Battle.net'],
  ['riot', 'Riot Client', /\\RiotClientServices\.exe$/i, 'Riot'], ['xbox', 'Xbox', /^Microsoft\.GamingApp_/i, 'Xbox'], ['gog', 'GOG Galaxy', /\\GalaxyClient\.exe$|^name:GOG GALAXY$/i, 'GOG'], ['rockstar', 'Rockstar Games', /^name:Rockstar Games Launcher$/i, 'Rockstar'], ['amazon', 'Amazon Games', /^name:Amazon Games$/i, 'Amazon'], ['itch', 'itch', /^name:itch$/i, 'itch'],
  ['minecraft', 'Minecraft Launcher', /^name:Minecraft Launcher$/i], ['curseforge', 'CurseForge', /^name:CurseForge$/i], ['prism', 'Prism Launcher', /\\prismlauncher\.exe$|^name:Prism Launcher$/i], ['modrinth', 'Modrinth', /^name:Modrinth App$/i], ['lunar', 'Lunar Client', /^name:Lunar Client$/i], ['roblox', 'Roblox', /^name:Roblox Player$/i], ['heroic', 'Heroic', /^name:Heroic( Games Launcher)?$/i], ['playnite', 'Playnite', /^name:Playnite$/i],
]
/// Start menu entries, and Prism's own program when it was put somewhere without one.
export const startMenu = () => ps(`@{start=@(Get-StartApps|%{@{name=$_.Name;id=$_.AppID}});prism=(gp Registry::HKEY_CLASSES_ROOT\\prismlauncher\\shell\\open\\command).'(default)'}|ConvertTo-Json -Depth 3 -Compress`)
/// -> [{ id, name, from, icon, run | exe }]: run is a Start menu address, exe a program
export function launchers(m) {
  const all = [m?.start ?? []].flat().filter(x => x?.id && x.name), prism = /^"([^"]+\.exe)"/i.exec(m?.prism ?? '')?.[1]
  return KNOWN.flatMap(([id, name, is, from]) => { const x = all.find(a => is.test(a.id) || is.test('name:' + a.name)), run = x && 'shell:AppsFolder\\' + x.id; return run ? [{ id, name, from, icon: run, run }] : id === 'prism' && prism ? [{ id, name, from, icon: prism, exe: prism }] : [] })
}
