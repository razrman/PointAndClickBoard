# On-Screen Keyboard

A small always-on-top virtual keyboard for **Windows, macOS and Linux (X11)**, built with Electron. Click its keys with the mouse and the characters are typed into the app you were already using: in Typing mode the keyboard never takes focus.

![The Mac layout](docs/guide-mac.png)

## Contents

- [Installing](#installing)
- [Install on macOS](#install-on-macos-dmg)
- [Install on Windows](#install-on-windows-x64)
- [First launch](#first-launch)
- [Typing: letters and symbols](#typing-letters-and-symbols)
- [Modifiers, shortcuts and function keys](#modifiers-shortcuts-and-function-keys)
- [Lock lights](#lock-lights)
- [Mac and PC layouts](#mac-and-pc-layouts)
- [Cursor keys and numeric keypad](#cursor-keys-and-numeric-keypad)
- [Clipboard history](#clipboard-history)
- [Calculator and paper tape](#calculator-and-paper-tape)
- [Password generator](#password-generator)
- [Built-in text editor](#built-in-text-editor)
- [Moving, resizing and scaling](#moving-resizing-and-scaling)
- [Window switcher sidebar](#window-switcher-sidebar)
- [Physical-key animation](#physical-key-animation)
- [Dock, taskbar and menu-bar icons](#dock-taskbar-and-menu-bar-icons)
- [Mac window dots](#mac-window-dots)
- [PC window buttons](#pc-window-buttons)
- [Gear menu](#gear-menu)
- [Typing mode and Active mode](#typing-mode-and-active-mode)
- [About and Help](#about-and-help)
- [Troubleshooting](#troubleshooting)
- [Building from source](#building-from-source)
- [Stable local signing on macOS](#stable-local-signing-on-macos-keeps-permissions-across-updates)
- [License and credits](#license-and-credits)

## Installing

- **Downloads:** the installers will be available from the repo's [GitHub Releases](https://github.com/razrman/PointAndClickBoard/releases) page.
- **macOS:** the app is signed only with a local certificate and isn't notarized, so the first launch of each downloaded version is blocked. Open **System Settings → Privacy & Security** and click **Open Anyway** once; after that it opens normally. When prompted, grant **Accessibility** (needed for typing) and **Input Monitoring** (needed to animate the physical keys).
- **Windows:** the installer is unsigned, so SmartScreen may show "Windows protected your PC". Click **More info**, then **Run anyway**.

## Install on macOS (DMG)

1. Open **On-Screen-Keyboard-<version>-arm64.dmg** and drag **On-Screen Keyboard** to **Applications**.
2. First launch of each downloaded version: double-click the app; macOS blocks it because the app is signed with a local self-signed certificate and is not notarized. Open **System Settings → Privacy & Security** and click **Open Anyway** once. After that it opens normally.
3. Allow **On-Screen Keyboard** in **System Settings > Privacy & Security > Accessibility** (typing and raising windows), **Screen & System Audio Recording** (window thumbnails) and **Input Monitoring** (animating the physical keys). The app asks for Accessibility on first launch.
4. Quit and reopen the app.

An installed app is better than `npm start`: when started with `npm start`, macOS checks the permissions of the plain Electron bundle (or of the terminal that launched it).

On Windows use the NSIS installer; on Linux the AppImage or `.deb`.

## Install on Windows (x64)

**On-Screen-Keyboard-Setup-<version>-x64.exe** is an NSIS installer for Windows 10/11 (64-bit). It installs **per user** (into `%LOCALAPPDATA%\Programs\On-Screen Keyboard`), so it does not need administrator rights, and it creates **Start Menu** and **desktop** shortcuts. Running a newer installer upgrades the existing installation in place. Uninstall from Settings > Apps.

1. Copy the `.exe` to the PC (USB stick, shared folder, or a download from another machine on your network).
2. Double-click it. The installer is **not code-signed**, so Windows SmartScreen shows "Windows protected your PC". Click **More info**, then **Run anyway**.
3. Choose the install folder (or accept the default) and finish. A silent install is also possible: `On-Screen-Keyboard-Setup-<version>-x64.exe /S`.
4. Start **On-Screen Keyboard** from the Start Menu or desktop shortcut. It shows the PC layout, a tray icon and a taskbar entry (pinnable). The gear is on the left, right after the app name, and the **– □ ✕** window buttons are at the upper right.

Notes: apps running as Administrator ignore input from a normal-privilege process, so run the keyboard elevated to type into them. Build the installer on any OS with `npm run dist:win` (output in `dist/`); it uses the Windows x64 prebuilt native modules (uiohook-napi, libnut) and leaves the macOS build config alone. An MSI was not built.

## First launch

The keyboard opens near the bottom of the screen. Drag its top bar to move it. Click a key and the character goes to the app in front. The top bar holds, from left to right on the Mac layout: the three window dots, the gear menu, the title, the lock lights, the size buttons (**A−**, **125%**, **A+**), the **Keys** switch (physical-key animation), the **Keyboard | Calc** selector, the **Clipboard** switch, the **Type to:** switch (Typing / Active mode) and the **i** (About) button. Since 1.2.4 these options are selector switches, and the top bar wraps onto a second line when the window is too narrow for all of them (it can still be dragged by any empty part of the bar). On the PC layout (Windows and Linux) the top bar holds, from left to right: the title, the gear menu right after it, the lock lights and the other buttons, and **– □ ✕** at the right. There is no **i** (About) button on the PC layout; About is in the gear menu.

## Typing: letters and symbols

- **Letters (ABC)**: QWERTY with a number row, Shift, Caps, Tab, Backspace, Enter and Space.
- **Symbols (#+=)**: punctuation, currency and special characters such as © ® ™ ° ± × ÷. The purple **#+=** / **ABC 123** key switches between the two.
- **Shift** is one-shot: click it, then a letter. **Caps** stays on until clicked again.
- Hold **Backspace**, the arrow keys or numpad digits to repeat.

![Letters layout](docs/1-qwerty.png)

![Symbols layout](docs/2-symbols.png)

## Word suggestions above the keys

Since 1.2.4 the word-suggestion strip sits **directly above the keys** (under the shortcut row) and is always shown, whether or not the text editor is open. When there is nothing to suggest it stays in place with a faint **Suggestions** label, so the keys never jump.

![Word suggestions above the keys while typing into another app](docs/osk-124-suggestions-strip.png)

- **Text editor closed:** the strip follows the word you type with the on-screen keys into the other app. Tap a suggestion to finish the word: the keyboard types the rest of the word (or replaces it, for a sound-alike fix) plus a space into that app, through the same safe path as Send (it brings the target window to the front and checks it, releases every modifier, and blocks other keys while it types). Unlike Send it does not change Typing / Active mode. If the word cannot be typed, a red notice says why. The tracked word ends at Space, punctuation or Return, Backspace edits it, and it is cleared when the caret moves (arrow keys, Home/End, Delete, Tab), after a shortcut or paste, after Send, and when you switch to another app or window. Typing on the physical keyboard is followed too while the keyboard hook is running (on macOS this needs Input Monitoring). Tab and Enter still go to the other app, so tap a suggestion to use it.
- **Text editor open:** the same strip serves the editor as before, including Tab / Shift+Tab to move the highlight and Enter to use it (see [Built-in text editor](#built-in-text-editor)).

The suggestions themselves follow the same rules as before: candidates only once a word is started, strong next-word followers after a space, word-pair counts before grammar, and Soundex sound-alikes. The strip is hidden while the calculator or the password generator is open.

## Selector switches in the top bar

Since 1.2.4 the top-bar options are switches that show their state:

- **Keys**: an on/off switch for the physical-key animation (blue with the knob on the right when on).
- **Keyboard | Calc**: a two-way selector. **Keyboard** shows the typing keys, **Calc** switches to the calculator. **ABC** in the calculator also goes back to the keyboard.
- **Clipboard**: an on/off switch for the clipboard history panel.
- **Type to: <app>**: an on/off switch labelled with the app the keys type into, for example **Type to: TextEdit** or **Type to: Notepad**. **On** (blue) is Typing mode: keys go to that window. **Off** (orange, with the orange outline) is Active mode: the keyboard takes focus. The name updates about once a second as you switch windows, and when you pick a window in the window switcher. When no target is known it reads **Type to: (no window)**. A long name is shortened with …; the tooltip shows the full name, the window title and what the switch does. On Windows the name is the program's friendly name (for example *Notepad*), otherwise the window title.
- In the calculator, **Tape** is an on/off switch for the paper tape.

The switches can be used with the keyboard when the keyboard window has focus (Active mode): Tab moves to a switch, Space or Enter flips it, and the arrow keys move between **Keyboard** and **Calc**.

![The calculator with the Keyboard | Calc selector and the Tape switch](docs/osk-124-calc-switches.png)

## Modifiers, shortcuts and function keys

- **Ctrl**, **Alt/Option** and **Cmd/Win/Super** are sticky. Tap one to apply it to the next key (it lights blue), then it releases. Double-tap within 0.4 s to lock it (green outline) until tapped again. Modifiers combine with each other and with Shift, for example Ctrl+Shift+T, Cmd+Tab or Alt+F4.
- The shortcut row sends **Undo, Cut, Copy, Paste and Select All** with Cmd on macOS and Ctrl on Windows/Linux, labelled to match.
- **Esc and F1-F12** (F1-F15 on the Mac layout) are on the top row.

![Sticky modifiers armed](docs/20-modifiers-armed.png)

## Lock lights

The top bar shows the lock lights: **Caps** on the Mac layout; **Num**, **Caps** and **Scroll** on the PC layout. They follow the real system state.

**Caps Lock on macOS**: one click on the on-screen caps lock key toggles the real macOS Caps Lock, and the light and letter case change immediately. Clicking it again turns it off, even if you click twice quickly. Moving the mouse over the keys never changes Caps Lock. The physical Caps Lock key keeps working and the light follows it. The toggle uses a small bundled helper (`native/capshelper`, IOKit); if the helper is unavailable the app tracks Caps Lock itself.

## Mac and PC layouts

- **Mac layout** (macOS): looks like an Apple Magic Keyboard: lowercase labels (esc, tab, caps lock, shift, return, delete), fn, control, option and command keys, and the three window dots at the upper left.
- **PC layout** (Windows and Linux): Esc, F1-F12, PrtSc, ScrLk, Pause, and Ctrl, Win/Super, Alt and Menu keys. On Linux the Super keys show **Tux**.
- Set `OSK_LAYOUT=mac|pc|win|linux` to preview another platform's layout.

![Mac layout with the side panel](docs/25-mac-expanded.png)

![PC layout on Windows](docs/21-pc-windows-qwerty.png)

![PC layout on Linux with Tux](docs/23-pc-linux-qwerty.png)

## Cursor keys and numeric keypad

The **▸** button on the right edge expands a panel with the navigation cluster (Ins/fn, Home, PgUp, Del, End, PgDn), inverted-T arrow keys and a numeric keypad. The window widens to the right. The **◂** button collapses it. The state is remembered for the session.

![Cursor keys and numeric keypad](docs/4-cursor-numpad-expanded.png)

## Clipboard history

**Clipboard ▾** shows the last 20 unique texts copied to the clipboard, each with **Paste** (pastes it into the app in front) and a remove button, plus **Clear history**. The history is kept in memory only and never written to disk. It sees everything you copy, including passwords, so clear it when needed.

![Clipboard history](docs/3-history-dropdown.png)

## Calculator and paper tape

Choosing **Calc** in the **Keyboard | Calc** selector replaces the keyboard with a calculator:

- **Standard**: arithmetic, %, ±, parentheses, memory.
- **Scientific**: trigonometry, DEG/RAD, powers, roots, logarithms, factorial, π and e.
- **Programmer**: BIN / OCT / DEC / HEX, word sizes, AND OR XOR NOT, shifts, and a Base64 encoder/decoder.

**Copy** puts the result on the clipboard; **Type result** types it into the active app.

The **paper tape** beside the calculator prints each calculation like a receipt. Scroll it with the wheel or arrows, click an entry to reuse its result, and use **Copy tape** or **Clear tape**. The **Tape** switch shows or hides it.

![Calculator: Standard](docs/9-calc-standard.png)

![Calculator: Scientific](docs/10-calc-scientific.png)

![Calculator: Programmer](docs/11-calc-programmer.png)

![Calculator paper tape](docs/27-calc-paper-tape.png)

## Password generator

The **Gen Password** key on the symbols layout opens the generator: length 8-64 (default 18), optional symbols (shell-safe by default), and an option to exclude look-alike characters. A new password is shown masked, copied to the clipboard and added to the clipboard history masked with a lock. Randomness comes from `crypto.getRandomValues`. Passwords are never logged.

![Password generator](docs/7-password-generator.png)

## Built-in text editor

The **▾ Text editor** bar along the bottom edge of the keyboard works like the side expansion buttons: click it to open a text editor under the keys, and click **▴ Text editor** to close it. The window grows upward, so its bottom edge stays put. **Panels > Text Editor (bottom)** in the gear menu does the same. The text and whether the panel is open are remembered between launches.

![The built-in editor with word suggestions](docs/osk-120-1-suggestions.png)

**Where keys go.** Opening the editor switches the keyboard to **Active mode** (orange outline and the **Type to:** switch off) and sends the on-screen keys into the editor. Because Active mode can take focus, typing on the physical keyboard goes into the editor too. Closing the editor puts back the mode you were in before, so if you were in Typing mode, focus returns to the app you were using. The rule is simple: keys go to the editor while it is open in Active mode, and to the other app in Typing mode. The line under the editor always says which (**Keys → editor (Active mode)** or **Typing mode: keys go to the app**). Tap the text to switch back to typing into the editor. While the calculator is open, the editor is hidden and keys work as usual.

In the editor, the shortcut row (**Undo, Cut, Copy, Paste, Select All**) and the Cmd/Ctrl combinations (A, C, X, V, Z) work on the editor's text. Arrow keys, Home/End and Page Up/Down move the caret (add Shift to select), Return starts a new line, and a clipboard-history **Paste** inserts that entry into the editor. Click in the text to place the caret, drag to select, and double-click to select a word.

**Word suggestions.** While you are typing a word, the suggestion strip above the keys (above the editor before 1.2.4) offers at most 5 words, and usually only 1 to 3 when the context is clear. Tap one to finish the word you are typing, or replace it, and add a space. Since 1.2.2 a word that the bundled books show after the previous word at least 3 times comes before words without that real word-pair data, so common articles and small words can appear when they are likely (for example *the* in *walked to t*). Candidates that score well below the best one are left out, and the word exactly as typed is never offered. After a space, the row shows next-word suggestions only when a word often follows the previous word, for example *the* and *be* after *Walked to *; at most 3 are shown, with a stricter cut-off. The row stays empty (it keeps its height) in an empty editor, at the start of a line, and after a space when no word is a strong follower. While you type a word that is not in the dictionary, up to 2 sound-alike fixes (marked with ≈) can appear, for example *phone* for *fone*. Suggestions are capitalized at the start of a sentence. When suggestions show, the first one starts highlighted and marked with a small ↵ hint. **Tab** (the on-screen Tab key or the physical one) moves the highlight to the next word, cycling around, and Shift+Tab moves it back. **Enter** uses the highlighted word, just as if you tapped it, so Enter alone takes the first word. Typing a letter carries on with the word and moves the highlight back to the first one. Press **Esc** (the on-screen esc key or the physical one) to clear the suggestion row; after that, or whenever the row is empty, Tab inserts a real tab and Enter starts a new line as usual. The suggestions come back when you type the next letter. While a Send is running, Esc cancels the Send instead.

Ranking is fully offline, with no network calls, and uses the sentence so far, not just the letters typed:

- **Word frequency** from a word list and counts from public-domain books.
- **Word pairs** (bigrams): how often a word follows the previous one. Since 1.2.2 the pair count takes precedence: a candidate seen after the previous word at least 3 times is ranked above every candidate without real pair data, in order of pair count. Pair counts within 25% of each other count as a tie, which grammar decides. A candidate that breaks an *a/an* or agreement rule does not get this precedence, and neither does a misspelling being corrected, where the sound and spelling match decides as before.
- **Grammar**: ranks the candidates that have no real pair data, and decides ties between pair counts within 25%. A small part-of-speech tagger reads the sentence and predicts what comes next (noun, past-tense verb, adverb, ...). After *"The two dogs barked f"* it expects an adverb, so **fiercely, furiously, frantically, ferociously** come first.
- **Agreement**: a plural subject prefers plural verb forms (*the dogs were*, *they run*), a singular one prefers singular forms (*she was*, *she runs*). *a/an* and *two/one* agree with the next word (*buy a new...*, *buy an old...*).
- **Collocations**: a short hand-written list of verbs and the adverbs that usually go with them (*barked → ferociously*).

**Sound-alikes.** When the word you typed is not in the dictionary, words that *sound* the same are mixed in, marked **≈** with a dashed outline. They come from **Soundex** after a small spelling clean-up (ph → f, silent gh, silent final e, kn → n, ...), ranked by frequency and edit distance. For example, *fone* gives **phone** and *nite* gives **night**. Plain typos such as *teh → the* are caught too.

![Sound-alike suggestions for "fone"](docs/osk-120-2-soundalike.png)

**Buttons:**

- **Select All** selects all the text.
- **Copy** copies the selection, or all the text if nothing is selected, to the clipboard and Clipboard history.
- **Paste** inserts the clipboard.
- **Undo** undoes the last edit.
- **Clear** empties the editor.

![Select All and Copy](docs/osk-120-3-select-all-copy.png)

![The text editor with suggestions in the strip above the keys](docs/osk-124-editor-suggestions.png)

**Send** types the editor's text, as if a person were typing, into the window you selected last: the other window that was in front most recently, not necessarily the one that was in front when the editor opened. On Windows a small helper follows which window comes to the front while the keyboard is in Active mode; on macOS and Linux the keyboard notes the window you switch to. Send switches to Typing mode, brings that window to the front and checks that it really is in front. If it cannot bring it to the front, or there is no window to type into, nothing is typed and the line under the editor shows the error (for example **Send failed: Could not bring the target window to the front, so nothing was typed.**). Before typing, Send releases every modifier key (Ctrl, Shift, Alt, Win/Cmd, left and right) and clears the keyboard's own latched or locked Ctrl/Alt/Win/Shift, and it releases any modifier that is down again before each character, so a letter cannot turn into a shortcut. While Send runs, on-screen keys, shortcut buttons and clipboard-history pastes are blocked, so nothing else is typed into the app. It then types one key at a time with random 40–150 ms gaps, short extra pauses after spaces and punctuation, and Return for each new line. Capital letters, symbols and Caps Lock are handled the same way as normal key clicks. While it runs, the button reads **Stop**: click it, or press **Esc** on the physical keyboard, to stop. The editor keeps its text after sending.

## Moving, resizing and scaling

Drag the top bar to move the window. Drag any edge or corner, or the grip in the bottom-right corner, to resize; the keys scale proportionally. **A−** and **A+** step the scale by 10% between 80% and 250%, and the percentage button resets to 125%. Size and position are remembered.

![175% scale](docs/14-scale-175.png)

## Window switcher sidebar

The **◂** button on the left edge opens a sidebar of live thumbnails of your open windows, with app icon and title. Click a thumbnail to bring that window to the front. On macOS this needs Screen & System Audio Recording permission. The screenshots use synthetic demo windows (`OSK_DEMO_WINDOWS=1`), never a real desktop.

![Window switcher sidebar](docs/17-window-sidebar.png)

## Physical-key animation

While you type on the real keyboard, the matching on-screen keys press down and light up. Turn it off with the **Keys** switch. The app only maps each physical key to an on-screen key to animate it; keystrokes are never logged or stored. On macOS this needs Input Monitoring.

![Physical keys animated](docs/26-physical-keys-animated.png)

## Dock, taskbar and menu-bar icons

- **macOS Dock**: the app shows its icon, which can be pinned (right-click > Options > **Keep in Dock**). Clicking it shows the keyboard without taking key focus. Its right-click menu has one **Show Keyboard / Hide Keyboard** item; macOS adds Quit.
- **Menu-bar icon** (macOS) or **tray icon** (Windows, Linux): **Show Keyboard / Hide Keyboard**, **Active / Typing mode**, and **Quit**.
- **Windows and Linux taskbar**: the app has a taskbar entry that can be pinned.

Hiding only hides the window; the app keeps running and can be brought back from these icons.

## Mac window dots

On the Mac layout, three dots sit at the upper left, in the usual macOS colours. The red dot replaces the ✕ button.

- **Red** hides the keyboard. The app keeps running.
- **Yellow** tries to minimize to the Dock; the non-focusable panel cannot minimize, so it hides the keyboard instead.
- **Green** zooms: the keyboard spans the **full width** of the current display's work area and is docked at the **bottom**, with a height of **one third** of the work area. The keys stretch horizontally to fill the width. A second click restores the previous size and position. The **Zoom** item in the gear menu does the same. It does not use macOS full screen.

![Zoomed to the full width and bottom third of a 3440-wide display](docs/guide-zoom.png)

## PC window buttons

On the Windows and Linux (PC) layout, the top bar has **– □ ✕** at the right, in the usual Windows order:

- **–** minimizes the keyboard to the taskbar, the same way the Mac yellow dot does.
- **□** maximizes: the keyboard spans the full width of the screen, docked at the bottom, one third of the screen high, the same as the Mac green dot. Click it again to restore the previous size.
- **✕** quits.

The **gear** is on the left, right after the app name. There is no ⓘ button on the PC layout; **About** is in the gear menu. The Mac title bar is unchanged.

![PC title bar](docs/osk-121-pc-titlebar.png)

## Gear menu

The **gear** button in the top bar opens the full menu on every OS:

Since 1.2.1 the menu is grouped, with short submenus and no items that a top-bar button already does:

- **Show / Hide Keyboard**
- **Layout**: Letters (ABC) or Symbols (#+=)
- **Panels**: Window Switcher (Left), Cursor Keys and Keypad (Right), Text Editor (Bottom). Checkmarks show which are open.
- **Tools**: Keyboard (Calculator Off), Calculator: Standard, Calculator: Scientific, Calculator: Programmer, and Paper Tape
- **Zoom (Full Width, Bottom Third)**
- **Help**, **About**
- **Quit**

Things left out because the top bar already has them: Active/Typing mode (the **Type to:** switch, or the menu-bar/tray menu), Clipboard history (the **Clipboard** switch), and Bigger, Smaller and Reset Size (the **A−**, **A** and **A+** buttons). The password generator is on the symbols layout, as before.

![The gear menu](docs/osk-121-gear-menu.png)

The macOS menu bar (shown in Active mode) has only the standard menus: the app menu (**About On-Screen Keyboard**, Hide, Hide Others, Show All, Quit), **Edit** (Undo, Redo, Cut, Copy, Paste, Select All) and **Help** (Help and the GitHub link).


## Typing mode and Active mode

- **Typing mode** (default at launch): the keyboard never takes focus, so its keys type into the app you were using.
- **Active mode**: the keyboard becomes focusable and comes to the front. On macOS its menu bar appears, and you can type into the keyboard's own fields, such as the calculator or the password generator.

Switch with the **Type to: <app>** switch in the top bar (on = Typing mode, off = Active mode) or the menu-bar/tray icon menu. Opening the [built-in text editor](#built-in-text-editor) switches to Active mode by itself, and closing it puts back the previous mode. Active mode shows an orange outline and the **Type to:** switch turned off and orange. Since 1.2.4 the switch is labelled with the app the keys type into, for example **Type to: TextEdit**. Switching back to Typing mode returns focus to the app that was in front.

![Active mode](docs/guide-active.png)

![The Type to: switch turned off (Active mode, orange outline), still labelled with the target app](docs/osk-124-type-to-off.png)

## About and Help

The **i** button in the top bar (Mac layout only; the PC layout has no **i** button), **About On-Screen Keyboard** in the gear menu, and the macOS app menu open the About window: app icon, name, version, release date, © 2026 John Phelps, the MIT License, the GitHub link and credits. Its **Help** button opens this guide inside the app, with screenshots, and works offline.

![About window](docs/guide-about.png)

![Help window](docs/guide-help.png)

## Troubleshooting

- **Permissions stop working after an update**: older builds were ad-hoc signed, so each build looked like a new app. Since 1.1.2 builds are signed with the stable **OSK Local Signing** certificate (see below). If a permission looks on but does not work, remove the app from the list with **−**, add it again with **+**, and restart the app.
- **Keys do nothing on macOS**: allow Accessibility.
- **Window thumbnails are empty**: allow Screen & System Audio Recording, then restart.
- **Physical keys are not animated**: allow Input Monitoring.
- **Send types into the wrong app**: click the window you want the text to go into (so it is the window you selected last), then press **Send** again.
- **Linux Wayland**: key injection only reaches XWayland apps; use an X11 session for full coverage.
- **Windows apps running as Administrator** ignore input from a normal-privilege keyboard; run the keyboard elevated.

## Building from source

Requires Node.js 18+.

```bash
cd PointAndClickBoard
npm install
npm test
npm start
npm run dist        # package for the current OS (macOS: dist/On-Screen-Keyboard-<version>-arm64.dmg)
```

The editor's word data (`src/lexiconData.js`) is generated and committed. To rebuild it: `sh scripts/fetch-corpus.sh` downloads the public-domain books to `~/Projects/osk-corpus`, then `node scripts/build-lexicon.js` (about a minute; needs the dev dependencies `compromise` and `wordlist-english`).

`npm run dist` writes the build date to `src/buildInfo.json`, which the About window shows as the release date. The macOS build compiles `native/capshelper` with the Xcode Command Line Tools.

### Windows installer from GitHub Actions

The workflow `.github/workflows/build-windows.yml` builds the Windows installer on GitHub's Windows runner. It runs the unit tests, then `npm run dist:win`, and saves `On-Screen-Keyboard-Setup-<version>-x64.exe` as a **workflow artifact** (download it from the run's page under **Actions**; artifacts expire after 30 days). It runs on pull requests that change code, when started by hand (**Actions → Build Windows installer → Run workflow**), and when a `v*` tag is pushed. On a tag push it also attaches the exe to that tag's GitHub release, creating the release if needed, and it never replaces an exe that is already attached. The macOS DMG is not built by Actions; it is still built on the Mac with the **OSK Local Signing** certificate.

## Stable local signing on macOS (keeps permissions across updates)


The app has no Apple Developer ID. Earlier DMGs were **ad-hoc signed**, and an ad-hoc signature's designated
requirement is the code hash, which changes on every build. macOS ties Accessibility, Screen & System Audio
Recording and Input Monitoring to that requirement, so each update looked like a new app and the permissions
stopped matching (even though Settings still showed the old entry as on).

Since 1.1.2 the macOS build is signed with a self-signed code-signing certificate called **OSK Local Signing** in
the login keychain. Its designated requirement is

    identifier "com.razrman.onscreenkeyboard" and certificate root = H"<SHA-1 of the certificate>"

which stays the same for every build signed with that certificate, so permissions granted to 1.1.2 carry over to
later versions. After installing 1.1.2 the permissions have to be granted one last time. The certificate does not
need to be trusted, and Gatekeeper still blocks the first launch of each downloaded version: allow it with **Open Anyway** in **System Settings → Privacy & Security** (see [Installing](#installing)).

How it works: `scripts/adhoc-sign.js` (the electron-builder `afterPack` hook) looks for the "OSK Local Signing"
identity with `security find-identity -p codesigning` and signs every Mach-O file, every nested bundle (Electron
helpers, frameworks, `native/capshelper`) and then the app itself with it, inside-out. If the identity is missing
it falls back to ad-hoc signing. `build.mac.identity` is `null` so electron-builder does not re-sign afterwards.
Set `OSK_SIGN_IDENTITY=adhoc` to force ad-hoc signing, or `OSK_SIGN_IDENTITY=<SHA-1>` to pick another identity.
Windows and Linux builds are not affected.

Check a build:

```bash
codesign -dv --verbose=2 "/Applications/On-Screen Keyboard.app"   # Authority=OSK Local Signing
codesign -d -r- "/Applications/On-Screen Keyboard.app"            # certificate root = H"..."
codesign --verify --deep --strict "/Applications/On-Screen Keyboard.app"
```

### Recreating the certificate

Only needed if the login keychain loses it (for example on a new Mac). A newly created certificate has a new
SHA-1, so the designated requirement changes and the permissions must be granted once more. To keep the same
identity, export it from Keychain Access (login > My Certificates, including the private key) to a
password-protected `.p12` kept somewhere safe, never in this repo.

```bash
umask 077; T=$(mktemp -d); cd "$T"
cat > cnf <<'EOF'
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = OSK Local Signing
O = razrman
[ext]
basicConstraints = critical, CA:false
keyUsage = critical, digitalSignature
extendedKeyUsage = critical, codeSigning
subjectKeyIdentifier = hash
EOF
openssl req -x509 -newkey rsa:3072 -sha256 -days 3650 -nodes -keyout key.pem -out cert.pem -config cnf
# random throwaway password, only held in this shell
P=$(openssl rand -hex 24)
# macOS cannot import AES-encrypted .p12 files made by LibreSSL, so use the legacy 3DES/SHA-1 encoding
openssl pkcs12 -export -inkey key.pem -in cert.pem -out id.p12 -passout pass:"$P" \
  -name "OSK Local Signing" -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES -macalg sha1
security import id.p12 -k ~/Library/Keychains/login.keychain-db -P "$P" -T /usr/bin/codesign -T /usr/bin/security
unset P; cd ~; rm -rf "$T"
security find-identity -p codesigning    # lists "OSK Local Signing" (shown as CSSMERR_TP_NOT_TRUSTED, which is fine)
```

## License and credits

MIT License, copyright (c) 2026 John Phelps. See [LICENSE](LICENSE).

Credits:

- Tux, the Linux penguin shown on the Linux Super keys: created by Larry Ewing (lewing@isc.tamu.edu) with The GIMP.
  Source: [Tux.svg on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Tux.svg), file `renderer/assets/tux.svg`.
- Word list for the text editor: **SCOWL** (Spell Checker Oriented Word Lists), sizes 10–50, Copyright 2000-2016 by Kevin Atkinson, via the [wordlist-english](https://github.com/jacksonrayhamilton/wordlist-english) package (MIT). SCOWL is permissively licensed; its copyright and permission notice is in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Word frequencies, word pairs and part-of-speech statistics: counted from 68 public-domain books from [Project Gutenberg](https://www.gutenberg.org/). Only counts are shipped, not the texts. The book list is in `scripts/fetch-corpus.sh` and `THIRD_PARTY_NOTICES.md`.
- Part-of-speech tagging of those books at build time: [compromise](https://github.com/spencermountain/compromise) by Spencer Kelly (MIT). It is a development dependency only and is not shipped in the app.
- Soundex, the tagger, the ranking, the collocation list and the editor are original code under this app's MIT license.

## Run

Requires Node.js 18+.

```bash
cd PointAndClickBoard
npm install
npm start
```

Other scripts:

| Script | What it does |
| --- | --- |
| `npm test` | 207 unit tests covering layouts and layout styles, platform and modifier mapping, lock lights and Caps Lock, clipboard history, the calculator, password generator and paper tape, scaling, the Mac window dots and PC title bar, the window switcher, Dock/tray presence, About, the built-in editor, the word predictor and Send |
| `npm run screenshots` | Launches the app and saves PNGs of each layout, the history dropdown the expanded cursor/numpad panel, the password generator and each calculator tab to `./screenshots` |
| `npm run switcher-test [App]` | Lists the real desktop windows through the switcher (app names only), raises one window of the given app and, on macOS, checks that app became frontmost |
| `npm run inject-test` | macOS only: types into TextEdit through the injector and reads it back (needs Accessibility) |
| `npm run dist` | Package for the current OS with electron-builder (output in `dist/`) |
| `npm run dist:mac` / `dist:win` / `dist:linux` | Package for one target (build on that OS) |

### Per-OS notes

- **macOS**: `npm start`, or `npm run dist:mac` for a `.dmg`. The window is a non-activating panel.
- **Windows**: `npm start`, or `npm run dist:win` for an NSIS installer. The window uses the
  `toolbar` type with `focusable: false` (WS_EX_NOACTIVATE). Apps running as Administrator ignore input from a
  normal-privilege process; run the keyboard elevated to type into them.
- **Linux**: `npm start`, or `npm run dist:linux` for an AppImage and a `.deb`. nut.js needs the X11 development
  libraries to build/run (on Debian/Ubuntu: `sudo apt install libxtst-dev libpng-dev libx11-dev libxkbcommon-dev`).

## Permissions and caveats

- **macOS Accessibility (required)**: open **System Settings > Privacy & Security > Accessibility**, add and enable the
  app that launches the keyboard (Electron / OnScreenKeyboard, or your terminal if you start it with `npm start`),
  then restart the keyboard. Until then macOS silently drops the injected keys and the app shows a red banner
  (click it to dismiss). The app asks macOS to show its standard permission prompt on start.
- **macOS Screen Recording (needed for the window switcher thumbnails)**: open **System Settings > Privacy & Security >
  Screen & System Audio Recording**, enable the app that launches the keyboard (Electron / OnScreenKeyboard, or your
  terminal if you use `npm start`) and restart the keyboard. Until then the sidebar shows a banner (with an
  **Open System Settings** button) and the list stays empty or blank; typing and everything else still works. The
  keyboard only asks macOS for the permission through the normal capture API and never tries to get around it.
  Raising a specific window also uses the Accessibility permission above.
- **macOS Input Monitoring (needed to animate physical keys)**: listening to the physical keyboard needs **System Settings > Privacy & Security > Input Monitoring** for the app that runs the keyboard (On-Screen Keyboard when installed from the DMG; Electron or your terminal with `npm start`). If it is not allowed, a banner with an **Open System Settings** button appears; typing with the mouse still works. The app never tries to get around the permission. On Linux this uses X11; on Wayland global key listening is not available.
- **macOS function keys**: F1-F12 may act as brightness, volume and media keys unless **System Settings > Keyboard >
  Keyboard Shortcuts > Function Keys > "Use F1, F2, etc. keys as standard function keys"** is on (or hold fn).
- **Linux X11 vs Wayland**: key injection uses X11 (XTest). On a native **Wayland** session it only reaches XWayland
  apps, not native Wayland windows. Use an X11/Xorg session, or run Wayland apps through XWayland, for full coverage.
  Always-on-top and no-focus behaviour also depend on the window manager (GNOME on Wayland may ignore both).
- **Windows**: the window switcher cannot raise windows of programs running as Administrator unless the keyboard is
  elevated too. The screenshots in docs/17-18 use synthetic demo windows (`OSK_DEMO_WINDOWS=1`), never a real desktop.
- Symbols outside the basic keys (€, ©, …) are typed as Unicode text, which works on macOS and Windows; some Linux
  apps/layouts may not accept every character.
- The clipboard history sees everything you copy, including passwords from a password manager. Use **Clear history**
  as needed; nothing is persisted.

## Layout of the code

- `src/windowList.js` window-switcher filtering / ordering / per-OS activation commands · `src/windowSwitcher.js` capture + activation (main process) · `src/macWindows.jxa` macOS window-owner helper · `src/demoWindows.js` synthetic windows for screenshots · `renderer/windows.js` sidebar UI
- `main.js` window, IPC, clipboard watcher · `preload.js` bridge · `renderer/` UI
- `src/calculator.js` calculator logic · `src/password.js` password generator · `renderer/calc.js` calculator UI · `src/tape.js` paper tape formatting
- `src/keyCodes.js` physical keycode -> on-screen key id · `src/physKeys.js` global key hook + injected-key filter · `renderer/phys.js` key animation
- `src/platform.js` OS/modifier mapping · `src/clipboardHistory.js` history + watcher · `src/layouts.js` key layouts ·
  `src/injector.js` nut.js wrapper
- `src/typedWord.js` tracks the word typed into another app for the suggestion strip · `src/targetName.js` friendly name of the target app for the Type to: switch · `src/predictor.js` offline word prediction (Soundex, part-of-speech tagger, ranking) · `src/lexiconData.js` generated word data · `src/collocations.js` verb/adverb pairs · `src/editorModel.js` editor text/caret/selection logic · `src/editorMode.js` editor panel mode and key-routing rules · `src/humanTyper.js` Send timing · `src/frontApp.js` remembers the previous app and brings a window to the front, checking it is there · `src/foregroundTracker.js` Windows: follows the window the user chose last · `src/sendGuard.js` Send rules: release modifiers, verify the target, block other keys · `renderer/editor.js` editor UI · `scripts/build-lexicon.js` rebuilds the word data
- `src/trafficLights.js` Mac window dots: layout check and zoom bounds · `src/presence.js` Dock / taskbar / tray menu definitions and tray icon choice · `renderer/assets/trayTemplate*.png` macOS menu-bar template icon · `renderer/assets/tray*.png` Windows/Linux tray icon

