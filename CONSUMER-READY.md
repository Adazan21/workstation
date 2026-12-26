# Making Workstation ready for other people

Each item gets a yes or no. Order is by importance.

## Must have before anyone else uses it
1. **Installer and uninstaller.** One setup file that installs Workstation, Node, WebView2 and OpenRGB, and removes them all cleanly.
2. **First-run setup.** A short welcome: sign in to Claude, pick a look, choose which screens to show, and turn on optional extras (voice, RGB, phone, brain, Steam).
3. **Nothing tied to this PC.** Remove what only fits this machine: Brave as the browser, Steam account names, the D: drive, folder paths and the favourite chats. Find these on the user's own PC instead.
4. **Safe defaults.** Ship with chats asking before changes, buying switched off, ADHD reels off, RGB off, and Start with Windows off.
5. **Crash recovery.** If the screen or engine fails, show a clear "Something went wrong, restarting" and come back on its own. Today a broken screen can stay dark.
6. **Sign the program.** Without a code-signing certificate, Windows SmartScreen warns people not to run it.
7. **Licences.** OpenRGB is GPL, so ship its licence and source link, plus licences for anything else bundled.

## Should have
8. **Settings in groups.** Look, Chats, Voice, Lights, Phone, Games, Privacy, with a short line under each switch. The list is long and flat today.
9. **Themed dropdowns.** Replace the plain Windows dropdowns (permission mode, effort) with menus that match the glass look.
10. **Works on any screen size.** Tidy layouts at 1080p, 1440p and laptops. It was tuned on a 2560x1392 screen.
11. **Lighter mode on weak PCs.** Detect weak graphics or battery and drop the frame rate and cube count on its own.
12. **Updates.** Check for a new version and install it with one click.
13. **Clear errors.** Plain messages with a "Try again" button for things like signed out of Claude, no internet, a chat that couldn't start, or OpenRGB missing.
14. **Privacy page.** One page listing what stays on the PC, what goes to Anthropic, and what goes to Instagram and Discord. Optional extras stay off until switched on.
15. **Help.** A small "?" that explains each screen in a few lines.

## Nice to have
16. **Accessibility.** Keyboard navigation everywhere, a reduced-motion setting, larger text, and screen-reader labels.
17. **More RGB brands.** Razer Chroma and Logitech directly, for keyboards OpenRGB misses.
18. **Brain controls.** Pick the brain folder, run the tidy now, and see what was saved.
19. **Multi-monitor setup screen.** Choose which screens show on which monitor.
20. **Other looks.** Bring Workshop, Backdrop and the rest up to Jarvis's level, or hide them until they're ready.

## Before release
21. **A test pass with the real graphics card** on every screen and menu, on 3 different PCs.
22. **A short demo video and a one-page "what it does"** for new users.
