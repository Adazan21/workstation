// The game launchers on this PC, so each one opens from game mode with one press. Windows' own Start menu list says what is installed; nothing is searched for on the drives.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { ps } from './games.mjs'
// [id, name, how its Start menu entry is known (its app id, or its name after "name:"), the name its games carry in the library]
const KNOWN = [
  ['epic', 'Epic Games', /\\EpicGamesLauncher\.exe$/i, 'Epic'], ['ea', 'EA app', /\\(EALauncher|EADesktop|Origin)\.exe$/i, 'EA'], ['ubisoft', 'Ubisoft Connect', /^Ubisoft\.UPC|\\(UbisoftConnect|upc)\.exe$/i, 'Ubisoft'], ['bnet', 'Battle.net', /\\Battle\.net( Launcher)?\.exe$/i, 'Battle.net'],
  ['riot', 'Riot Client', /\\RiotClientServices\.exe$/i, 'Riot'], ['xbox', 'Xbox', /^Microsoft\.GamingApp_/i, 'Xbox'], ['gog', 'GOG Galaxy', /\\GalaxyClient\.exe$|^name:GOG GALAXY$/i, 'GOG'], ['rockstar', 'Rockstar Games', /^name:Rockstar Games Launcher$/i, 'Rockstar'], ['amazon', 'Amazon Games', /^name:Amazon Games$/i, 'Amazon'], ['itch', 'itch', /^name:itch$/i, 'itch'],
  ['minecraft', 'Minecraft Launcher', /^name:Minecraft Launcher$/i], ['curseforge', 'CurseForge', /^name:CurseForge$/i], ['prism', 'Prism Launcher', /\\prismlauncher\.exe$|^name:Prism Launcher$/i], ['modrinth', 'Modrinth', /^name:Modrinth App$/i], ['lunar', 'Lunar Client', /^name:Lunar Client$/i], ['roblox', 'Roblox', /^name:Roblox Player$/i], ['heroic', 'Heroic', /^name:Heroic( Games Launcher)?$/i], ['playnite', 'Playnite', /^name:Playnite$/i],
]
/// Start menu entries, and Prism's own program when it was put somewhere without one.
export const startMenu = () => ps(`@{start=@(Get-StartApps|%{@{name=$_.Name;id=$_.AppID}});prism=(gp Registry::HKEY_CLASSES_ROOT\\prismlauncher\\shell\\open\\command).'(default)'}|ConvertTo-Json -Depth 3 -Compress`)
// Windows hands some icons over top row first and others bottom row first. GDI knows which is which, so it is asked for the rows in one order.
const DRAW = `Add-Type -ReferencedAssemblies System.Drawing @'
using System;using System.Drawing;using System.Drawing.Imaging;using System.IO;using System.Runtime.InteropServices;
public static class Pic{[StructLayout(LayoutKind.Sequential)]public struct SIZE{public int cx,cy;}[StructLayout(LayoutKind.Sequential)]public struct BITMAP{public int type,width,height,stride;public short planes,bpp;public IntPtr bits;}[StructLayout(LayoutKind.Sequential)]public struct INFO{public int size,w,h;public short planes,bpp;public int comp,img,x,y,used,imp,c0,c1,c2,c3;}
[ComImport,Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]public interface IFac{[PreserveSig]int GetImage(SIZE s,int f,out IntPtr b);}
[DllImport("shell32",CharSet=CharSet.Unicode,PreserveSig=false)]static extern void SHCreateItemFromParsingName(string p,IntPtr c,[MarshalAs(UnmanagedType.LPStruct)]Guid id,[MarshalAs(UnmanagedType.Interface)]out IFac f);
[DllImport("gdi32",EntryPoint="GetObjectW")]static extern int GetObject(IntPtr h,int n,out BITMAP b);[DllImport("gdi32")]static extern bool DeleteObject(IntPtr h);[DllImport("user32")]static extern IntPtr GetDC(IntPtr h);[DllImport("user32")]static extern int ReleaseDC(IntPtr h,IntPtr d);[DllImport("gdi32")]static extern int GetDIBits(IntPtr d,IntPtr b,uint s,uint n,IntPtr o,ref INFO i,uint u);
public static string Of(string p){IntPtr h=IntPtr.Zero;try{IFac f;SHCreateItemFromParsingName(p,IntPtr.Zero,typeof(IFac).GUID,out f);var z=new SIZE();z.cx=z.cy=96;if(f.GetImage(z,0,out h)!=0)return null;BITMAP b;GetObject(h,Marshal.SizeOf(typeof(BITMAP)),out b);if(b.bpp!=32)return null;
using(var m=new Bitmap(b.width,b.height,PixelFormat.Format32bppPArgb)){var d=m.LockBits(new Rectangle(0,0,b.width,b.height),ImageLockMode.WriteOnly,PixelFormat.Format32bppPArgb);var i=new INFO();i.size=40;i.w=b.width;i.h=-b.height;i.planes=1;i.bpp=32;var dc=GetDC(IntPtr.Zero);int n=GetDIBits(dc,h,0,(uint)b.height,d.Scan0,ref i,0);ReleaseDC(IntPtr.Zero,dc);m.UnlockBits(d);if(n==0)return null;using(var s=new MemoryStream()){m.Save(s,ImageFormat.Png);return "data:image/png;base64,"+Convert.ToBase64String(s.ToArray());}}}catch{return null;}finally{if(h!=IntPtr.Zero)DeleteObject(h);}}}
'@
`
/// The icons of these programs and Start menu entries: path -> picture (a data address), those that have one.
export const pictures = paths => new Promise(ok => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from("$ProgressPreference='SilentlyContinue';" + DRAW + paths.map(p => `[Console]::WriteLine([Pic]::Of('${p.replace(/['\u2018\u2019]/g, "$&$&")}'))`).join('\n'), 'utf16le').toString('base64')], { windowsHide: true, maxBuffer: 8e6, timeout: 25000 }, (e, o) => { const l = String(o ?? '').split(/\r?\n/); ok(new Map(paths.map((p, i) => [p, l[i]]).filter(([, x]) => x?.startsWith('data:image/png')))) }))
// a removed launcher can leave its Start menu entry behind: when the entry names a program, the program has to be there
const PLACES = { '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}': process.env['ProgramFiles(x86)'], '{6D809377-6AF0-444B-8957-A3773F02200E}': process.env.ProgramW6432 ?? process.env.ProgramFiles }, there = id => { const f = id.replace(/^\{[\w-]+\}/, g => PLACES[g.toUpperCase()] ?? g); return !/^[a-z]:\\.*\.exe$/i.test(f) || fs.existsSync(f) }
/// Is what a launcher opens still there? Some (Roblox) move to a new folder with every update.
export const still = d => there(d.run?.replace('shell:AppsFolder\\', '') ?? d.exe)
/// -> [{ id, name, from, icon, run | exe }]: run is a Start menu address, exe a program
export function launchers(m) {
  const all = [m?.start ?? []].flat().filter(x => x?.id && x.name && there(x.id)), prism = [/^"([^"]+\.exe)"/i.exec(m?.prism ?? '')?.[1]].find(f => f && there(f))
  return KNOWN.flatMap(([id, name, is, from]) => { const x = all.find(a => is.test(a.id) || is.test('name:' + a.name)), run = x && 'shell:AppsFolder\\' + x.id; return run ? [{ id, name, from, icon: run, run }] : id === 'prism' && prism ? [{ id, name, from, icon: prism, exe: prism }] : [] })
}
