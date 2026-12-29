# Workstation

A living 3D desktop for Windows, with Claude built in. It replaces the plain desktop with full-screen scenes that follow your mouse, and puts Tiffany, your assistant, in the middle of it: talk or type, and she runs your PC, your projects and your apps from one place.

**[Download WorkstationSetup.exe](https://github.com/Adazan21/workstation/releases/latest/download/WorkstationSetup.exe)**: one file. Run it and it fetches what your PC is missing (Node.js, Claude Code, WebView2), then opens straight into a guided setup in which Tiffany builds your desktop in front of you. Optional parts (Blender, Godot, video export, RGB) download only if you tick them.

## What it does
- **Scenes that follow you.** Move towards a part of your PC (files, projects, this PC, tokens) and the whole screen flies there. Click to open it.
- **Tiffany, built in.** Ask for quick jobs from the home screen without opening a chat; bigger jobs start a project. A checklist made of cubes shows what she and her helpers are doing, in plain words.
- **Any brain.** Claude is recommended. Other models, including local ones such as Qwen, are partly supported, and setup is honest about what they can't do yet.
- **Voice.** Talk or tap. A natural voice for Tiffany (Kokoro) and an on-device listener, both optional.
- **Scan and optimise.** In This PC: a read-only look at what slows your PC down, possible malware (Microsoft Defender decides) and clean-up. Every fix waits for your OK, shows exactly what it runs and says how to undo it. Ask Tiffany about the scan, or have her make space by moving games and folders to another drive, with a check that they still work and a Move back button.
- **Studio, built in front of you.** Tiffany's hand, a small version of her ring, moves to whatever she is changing. Video (with Paper edit, where a team of agents cuts a paper-craft history video on one timeline), Motion for motion graphics, Web for websites, plus Photo, Blender and Godot.
- **Always in sight.** Today's tokens, your plan's limits, and any question waiting on you.
- **Shared brain.** Chats keep short notes about your projects in one folder (Obsidian-compatible), tidied each night.
- **Games and RGB.** A game mode, and RGB mode that can drive your PC's lights through OpenRGB.

## Needs
Windows 10 or 11, a graphics card that runs WebGL2, and an internet connection during setup. For the best experience, a Claude plan for Claude Code.

## Status
Version 0.3.1, an early release. Works with NVIDIA, AMD and Intel graphics. The installer isn't signed yet, so Windows may say "Windows protected your PC": choose **More info**, then **Run anyway**.

## Building from source
`build.cmd` builds the host program; `build-installer.cmd` builds the installer into `dist\WorkstationSetup`. See [GUIDE.md](GUIDE.md) for a tour.

## Licence
MIT; see [LICENSE](LICENSE). Bundled and optional tools keep their own licences; see [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).
