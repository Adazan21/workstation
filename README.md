# Workstation

> **Early preview: not plug and play yet.** There is no installer, and setting it up takes some technical steps (Node.js, WebView2 and a signed-in Claude Code). A one-click, guided setup is coming soon. You're welcome to try it as it is today, but expect rough edges.

A living 3D desktop for Windows, with Claude built in. It replaces the plain desktop with full-screen scenes that follow your mouse, and lets you talk to Claude, see what it's doing, and run your PC from one place.

**[Watch the demo](https://github.com/Adazan21/workstation/releases/latest)** (the video is attached to the latest release)

## What it does
- **Scenes that follow you.** Move toward a part of your PC (files, projects, this PC, tokens) and the whole screen flies there. Click to open it.
- **Claude, built in.** Chat from the bar at the bottom. A checklist made of cubes shows what Claude is doing, in plain words.
- **Always in sight.** Today's tokens, your plan's session and weekly limits, and any question Claude is waiting on you for.
- **Shared brain.** Chats keep short notes about your projects in one folder (Obsidian-compatible), tidied each night.
- **Voice, games, RGB.** Optional voice control ("Jarvis, ..."), a game mode, and RGB mode that can drive your PC's lights through OpenRGB.

## Needs
Windows 10 or 11, a graphics card that runs WebGL2, [Node.js](https://nodejs.org) 20 or newer, the [WebView2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/), and [Claude Code](https://claude.com/claude-code) signed in.

## Running it today (early preview)
Download `workstation-app-*.zip` from the [latest release](https://github.com/Adazan21/workstation/releases/latest), unzip it, and run `app\Workstation.exe`. See [GUIDE.md](GUIDE.md) for a one-page tour. A guided, plug-and-play setup is coming soon.

## Licence
MIT; see [LICENSE](LICENSE). Bundled and optional tools keep their own licences; see [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).
