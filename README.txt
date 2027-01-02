WORKSTATION - your living desktop

Start it:      app\Workstation.exe  (or the Workstation shortcut on your desktop)
Quit or hide:  right-click its icon by the clock

app\           the program
  looks\jarvis      Tiffany mode: full-screen scenes that follow the cursor
                    Every scene follows the PC: heat, fan, memory, drive space, processor threads, live jobs (readings in live.js)
  looks\workshop    Workshop mode: the miniature town
  looks\backdrop    Backdrop mode: any picture or video of yours
  looks\columns     Columns: tall sheets side by side
  looks\day         Day: your day as a landscape, with now and what is coming up
  looks\room        Room: the parts hang on the walls around you
  looks\orbit       the first version, kept
  looks\shared      what every mode uses (chat, files, terminal, voice, cursor intent)
src\           source of the desktop window, microphone, hands (windows, keys, screen reading) and compute sharing
data\          your settings and conversations (never saved into the version history)
pictures\      pictures of each version
tests\         checks, and measure.ps1 for processor, graphics and power use of each part
build*.cmd      rebuild the programs from src

Earlier versions are kept in the git history: orbit-1, orbit-2, workshop-1, workshop-2, jarvis-1, jarvis-2, jarvis-3, jarvis-4, voice-2, voice-3, games-1, games-2, games-3, games-4, games-5, projects-1, projects-2, projects-3, projects-4, projects-5, projects-6, projects-7, glass-1, bar-1, takeover-1,
monitors-1, backdrop-1, tuned-1, icebreaker (Columns), many-minds-1 (several AIs), black-diamond (Day), red-room (Room)

Voice:         press "Voice off" in the command bar, then talk: "Tiffany, open Chrome, put it on the left and turn the
               music down". Each part happens while you are still talking. For 9 seconds after, you need not say Tiffany.
               Anything it has no command for goes to the leading AI (or a local one), which reads the screen, clicks and
               types for you. It asks out loud before sending, deleting or changing things; answer yes or no. "Stop" stops it.
               Listening stays on this PC.
               "Log me in" uses the password your browser saved for that site; the AI never sees it. "Buy me ..." fills the
               cart, reads out the shop and the total, and buys only after you say "confirm purchase". It never types card
               numbers or codes, and never sends money, trades or bets.
               get-speech.cmd restores the speech model.

Styles:        Settings, in the command bar. ADHD mode is there too.

Game mode:     press "Game mode" in the command bar, or say "Tiffany, game mode". The whole screen becomes your games: Steam, Epic,
               Xbox, GOG and plain game folders. Point at a game and the screen turns into it. Arrow keys and controllers work too.
               All your Steam accounts are used through your one Steam. When several have a game, it asks who is playing, then
               Steam changes over by itself and starts the game. No password, as long as Steam remembers that account.

Mods:          Roblox stands with your games, and the Mods tab opens CurseForge and the Steam Workshop. A Steam game that has a
               Workshop has a Workshop button beside Play, straight to its own page.
Achievements:  pick a Steam or Xbox game, in All games or any other tab, and press Achievements beside Play to see what you have
               unlocked and what is left. Read from what Steam and the Xbox app keep on this PC; only the
               small pictures come from their public servers.

Game art:      give any game your own pictures: put cover, hero (the wide one) and logo, as png, jpg or webp, in
               data\game-art\ and the game's name in small letters with dashes, such as data\game-art\doom-eternal\cover.jpg.

In Tiffany:     game mode is the same room: the cube opens into a wall that shows the game, and closes again when you leave.
               From the Workshop look it still opens as a page of its own.
Projects:      your 12 newest Claude Code sessions by name. Rename and Hide only affect this list.
               Replying to one that is open in the Claude app moves it here: its process in the app ends and the same conversation carries on
               on this desktop, so your words count as yours and Stop, commands, pictures and approvals work. Anything that chat had
               running in the background stops. Send to it from the app and it is back there; reply here and it moves again.
               While Claude is still working in the app, your message is passed along and read at its next step.
               Its scheduled jobs come along and run here, as long as the desktop is open (the PC awake). One that came due while it was
               closed runs a few minutes after the start; later than 10 minutes, it waits in Conversations and asks first.
               Open the chat in the Claude app again and the app runs its jobs; never both. A branch does not repeat them.
               Turn it off: Settings, "Move chats here when you reply".
               Chats here can use your Brave through the Claude extension. Turn it off: Settings, "Let Claude use Brave".
               A closed one is carried on here as the same conversation, not a copy.
In a chat:     type / for Claude Code's commands, paste or drop pictures, choose how hard Claude thinks, open an edit to see
               what changed. Its plan, when it keeps one, is under the title.
More menu:     "More", top right of a conversation: ask on the side while it works, sum up what happened, compare up to three models on
               one question, send later (for example when your limit starts over), rename, save as a file, and see what fills its memory.
               Point at one of your messages for "Go back to here" (also puts the files back) and "Branch from here" (a second
               conversation, the first stays as it is). Type @ to mention a file. Saved ones go to Documents\Claude conversations.
Search:        the box above the list looks through every conversation you ever had with Claude Code on this PC.
Chat box:      stays set to one conversation, shown at its left end, whatever you open or look at. Click that name (or press Ctrl+K) to
               choose another, or press "Talk here" above an open conversation. The star marks a favorite: those come first there and
               in Projects.
               Its colour says what is going on. Blue: ready. Green: Claude is working. Amber: it needs your answer. Red: something failed.
               While you type it shows where the words go: coral asks the AI, violet runs a command, light blue opens an app or project.
Tokens:        counts live while Claude writes: today, this conversation, by model. Shows how much of your plan is used, and warns
               if this pace would use it up. "Worth" is what it would cost without a plan; you do not pay it.
Approvals:     the menu above a desktop conversation says what Claude may do. "Just does it, asks if risky" stops the questions.
               Questions from chats open in the Claude app show up here too, in that chat, and stay open in the app and on your phone.
               Whichever you answer first counts. If the desktop is closed, only the app asks, as before.
               Turn it off: Settings, "Answer Claude from here". Remove it for good: delete the "PermissionRequest" part under
               "hooks" in .claude\settings.json in your user folder. It runs app\ask-desktop.mjs.
Tab:           fills in the grey text: an app, project, skill, command or something you asked before.
Discord:       your own Discord app. Press "Discord" (on the bar or in game mode) or say "Tiffany, open Discord": its window comes
               forward, or the app starts. "Tiffany, put Discord away" minimises it, so a call goes on. Not installed: the desktop
               offers Discord's download page. Tiffany doesn't read or draft Discord messages, and nothing is ever posted for you.
Controller:    everything in game mode works from a controller: stick or cross to move, A play, B back, X choose who plays,
               Y search, LB and RB change list, Menu for accounts, View for the workstation. Buttons are named for PlayStation too.
Watching:      the Watch list plays YouTube, Netflix, Disney+ and others inside the desktop, never in their own apps. Sign in to each
               once. With a controller the stick is a pointer, X pauses, B goes back, View returns to your games. With a mouse,
               touch the top edge for "Back to games". Your sign-ins are kept in data\browser.

Several AIs:   press the AI's name in the command bar. The one in the middle leads and the ones close around it
               can be asked to help. "Add an AI" takes any service that speaks the OpenAI format; keys are locked
               to your Windows account. Claude and Codex use their own command-line programs and sign-ins.
               Your choices are in data\models.json.

Speed:         performance.html shows where the effort goes, before and after. Settings has Full, Balanced and Saver.

Backgrounds:   drop a picture, video or Wallpaper Engine folder onto add-background.cmd,
               or press "Add a background" in Backdrop mode. BACKGROUNDS.md explains the
               rest, and has instructions to hand to an AI model.
backgrounds\   one folder for each background
