# On-Screen Keyboard

A small always-on-top virtual keyboard for **Windows, macOS and Linux (X11)**, built with Electron and
[nut.js](https://github.com/nut-tree/nut.js) (the maintained `@nut-tree-fork/nut-js` fork) for key injection.

The window never takes focus, so whatever you click here is typed into the app you were already using.

## Features

- **Two keyboards**: QWERTY with a number row (Shift, Caps, Tab, Backspace, Enter, Space, Esc) and a
  **symbols** keyboard (punctuation, currency, ©®™°±×÷, Tab, Space, Esc). Toggle with the purple
  `#+=` / `ABC 123` key. Shift is one-shot (click it, then a letter); Caps is sticky. Hold Backspace to repeat.
- **Cursor keys and numeric keypad** (the ▸ button on the right edge, works in both layouts): expands a panel to the
  right, like the right side of a full-size keyboard: the navigation cluster (Ins, Home, PgUp / Del, End, PgDn),
  inverted-T arrow keys, and a numeric keypad (Num, / * −, 7-9, 4-6, 1-3, 0, ., +, Enter). The window widens to the
  right when expanded and shrinks back when collapsed (◂); if it would run off the screen edge it shifts left.
  The expanded/collapsed state is remembered for the session. Hold the arrow keys and numpad digits to repeat.
- **Modifier keys** (bottom row): Ctrl, Alt/Option and Cmd/Win/Super are *sticky*. Tap one to apply it to the next key
  (it lights up blue), then it releases. Double-tap (within 0.4 s) locks it (green outline) until tapped again. They
  combine with each other and with Shift, e.g. Ctrl+Shift+T, Cmd+Tab, Shift+arrow, Alt+F4. The modifiers are pressed,
  the key is tapped, and the modifiers are released. The same modifiers apply to the keys in the right-side panel.
- **Function-key row**: Esc and F1-F12 sit above the number row on both keyboards.
- **Mac layout vs PC layout**: on macOS the keyboard looks like an Apple Magic Keyboard with numeric keypad: lowercase
  labels (esc, tab, caps lock, shift, return, delete), F1-F15, bottom row fn, control, option, command, space, command,
  option; the side panel has fn / forward delete, home, end, page up, page down and a numpad with clear, = and enter.
  The fn keys are decorative. On Windows and Linux it looks like a PC 104-key keyboard: Esc, F1-F12, PrtSc, ScrLk, Pause;
  Backspace, Enter, Tab, Caps Lock, Shift; bottom row Ctrl, Win/Super, Alt, Space, Alt, Win/Super, Menu, Ctrl; side panel
  Ins/Home/PgUp, Del/End/PgDn and a numpad with Num Lock. On Linux the Super keys show Tux. Set `OSK_LAYOUT=mac|pc|win|linux`
  to preview another platform's layout.
- **Physical-key animation**: while you type on the real keyboard, the matching on-screen keys press down and light up, and release when you let go (letters, modifiers, Shift, F-keys, arrows, numpad). Keys you click on screen get the same press effect. Keys the on-screen keyboard itself types are not animated twice. Turn it off with the **Keys** button (remembered). Privacy: the app only maps each physical key to an on-screen key to animate it; keystrokes are never logged, stored, or added to the clipboard history.
- **Calculator paper tape**: a receipt-style paper strip beside the calculator on every tab (the Programmer tab prints the base used). Each calculation is printed with the operator in a left column, right-aligned numbers, a rule and the `=` total. It scrolls to the newest entry; scroll back with the wheel or the up/down arrows. Click a tape entry to put its result back in the display. **Copy tape** copies it as plain text, **Clear tape** empties it. The last ~500 lines are kept for the session only. The **Tape** button shows or hides it; the window widens or narrows accordingly (remembered).
- **Caps Lock on macOS**: clicking the on-screen caps lock key toggles the real macOS Caps Lock through a small bundled helper (`native/capshelper`, IOKit `IOHIDSetModifierLockState`), because synthetic Caps Lock key events do not change the macOS Caps Lock state. If the helper is unavailable, the app tracks Caps Lock itself and follows the physical Caps Lock key when it changes. The macOS build needs the Xcode Command Line Tools (`swiftc`) to compile the helper.
- **Lock LEDs** (top right): Caps Lock on the Mac layout; Num, Caps and Scroll on the PC layout. They follow the real
  OS state, checked every 500 ms: macOS Caps Lock via CGEventSourceFlagsState, Windows via GetKeyState, Linux/X11 via
  the LED mask from `set q`. macOS has no real Num Lock or Scroll Lock, so on a Mac those are tracked inside the app
  (with Num Lock off the keypad sends navigation keys, like a PC). If the OS query fails, the app's own state is used.
  The Caps Lock key sends Caps Lock to the OS and the letter keys follow it.
- **OS-aware shortcut buttons**: Undo, Cut, Copy, Paste, Select All. They send **Cmd** on macOS and **Ctrl** on
  Windows/Linux, and are labelled to match (⌘C vs Ctrl+C).
- **Clipboard history** (Clipboard ▾ button): watches the system clipboard (polls every 500 ms), keeps the last
  20 unique text entries, each with its own **Paste** button (puts that text on the clipboard and sends the OS paste
  shortcut), a remove ✕, and **Clear history**. Long entries are truncated in the list. History is in memory
  only and is never written to disk.
- **Calculator** (Calc button in the title bar): replaces the keyboard area with a calculator with three tabs.
  - *Standard*: digits, + − × ÷, %, ±, decimal, parentheses, C/CE, backspace, =, memory (MC/MR/M+/M−).
  - *Scientific*: sin/cos/tan and inverses, DEG/RAD toggle, x², xʸ, √, ʸ√x (typed as root(n,x) with the comma key),
    1/x, log, ln, eˣ, 10ˣ, n!, π, e, parentheses, EXP. Expressions are evaluated by a small built-in parser
    (src/calculator.js), never eval.
  - *Programmer*: BIN / OCT / DEC / HEX with the value shown live in all four bases, word size BYTE 8 / WORD 16 /
    DWORD 32 / QWORD 64 (signed two's complement, BigInt), AND OR XOR NOT, shifts << >>, Mod and arithmetic.
    Digit keys that are invalid for the current base are disabled. Below it, a Base64 section: type text with the
    mini keyboard (or Paste from the clipboard), Encode/Decode (UTF-8 safe), and the current integer's bytes
    (big-endian) shown as Base64.
  - **Copy** puts the result on the clipboard (it appears in Clipboard history); **Type result** types it into the
    active app. The cursor/numpad side panel is hidden while the calculator is open and comes back afterwards.
- **Password generator** (🔑 Gen Password key on the symbols layout): length 8–64 (default 18). Upper case, lower case
  and digits are always included, with at least one of each. Symbols are on by default and use only shell-safe
  characters (_ - . , + = @ % :) so the password can be pasted unquoted on a bash/zsh command line; a **Full symbols**
  option adds the rest. Look-alike characters (0O1lI) can be excluded, and the password never starts with "-".
  Randomness comes from crypto.getRandomValues with rejection sampling (no Math.random, no modulo bias).
  A new password is shown masked (eye button reveals it), copied to the clipboard automatically and added to
  Clipboard history marked with 🔒 and masked; its Paste button works like any other entry. Passwords are never logged.
- **Window switcher** (the ◂ button on the left edge, mirror of the ▸ button on the right): opens a sidebar with a
  scrollable list of live thumbnails of the windows open on your desktop, each with its app icon and a truncated
  title. **Click a thumbnail to bring that window to the front**; because the keyboard never takes focus, your next
  keys type into it. The list refreshes every 2 seconds while open (and with the ⟳ button), is sorted by app name then
  title so it does not jump around, and never lists the keyboard itself. Scroll with the mouse wheel or the ▲ / ▼
  buttons (tap, or hold to keep scrolling). The window grows leftward when the sidebar opens (right edge stays put;
  it shifts instead of leaving the screen), works together with the right panel, follows the A−/A+ scale, and the
  open/closed state is remembered between launches. Works with Calc as well.
  - macOS: thumbnails come from Electron's desktopCapturer; the window id is mapped to its owning app with
    CGWindowList (a small JXA script, src/macWindows.jxa), then the app is raised with System Events and the specific
    window with AXRaise (matched by title).
  - Windows: the HWND from the capture id is raised with SetForegroundWindow (restoring minimised windows, with the
    AttachThreadInput / Alt-tap workaround for the foreground lock) through PowerShell.
  - Linux (X11): the X window id is raised with `wmctrl -i -a` or `xdotool windowactivate` (install one of them).
    On Wayland apps cannot raise other windows; the sidebar says so.
- **Resizable and scalable**: drag any window edge or corner, or the grip in the bottom-right corner, to resize;
  the whole UI (keys, labels, calculator, password generator, clipboard dropdown and cursor/numpad panel) scales
  proportionally and keeps its aspect ratio. The title bar has **A−** / **A+** buttons that step the scale by 10%
  between 80% and 250%, and a reset button that shows the current percentage and returns to the default 125%
  (larger key labels than the original design). Size, scale and position are saved to `window-settings.json` in the
  app's user-data folder and restored on the next launch. Switching modes (expand panel, Calc, Programmer, clipboard
  history) keeps the current scale.
- Drag the title bar to move the window; ✕ quits (Windows and Linux layouts; on the Mac layout the red dot replaces it).
- **Mac window dots** (1.1.4, Mac layout only, upper left): three dots in the macOS colours, drawn by the app so they
  are never greyed out. Hovering over them shows the usual glyphs.
  - **Red** hides the keyboard. The app keeps running and the Dock icon or menu-bar icon (or **Show Keyboard**) brings
    it back. **Quit** is in the menu-bar menu and, since 1.1.4, in the Dock icon's right-click menu.
  - **Yellow** tries to minimize the window to the Dock. The non-focusable panel does not minimize on macOS, so it
    hides the keyboard instead; the Dock or menu-bar icon brings it back.
  - **Green** zooms: the keyboard grows, keeping its proportions, until it fills the work area's width or height,
    whichever comes first (on a wide display the height is the limit, so it may not reach the full width). A second
    click restores the previous size and position. It does not use macOS full screen.
  - On this macOS version a hidden panel can stay drawn on screen, so hiding also makes the window transparent and
    click-through until it is shown again.
  - The Windows and Linux layouts are unchanged and keep their ✕ button.
- **Dock, taskbar and menu-bar icon** (1.1.3): the app shows its icon in the macOS Dock, where it can be pinned
  with right-click > Options > **Keep in Dock**. Clicking the Dock icon shows the keyboard and brings it to the front
  without giving it key focus, and the Dock icon's right-click menu has **Show Keyboard**, **Hide Keyboard** and **Quit**.
  There is also a menu-bar icon on macOS (a keyboard template image that follows light and dark menu bars) and a
  tray icon on Windows and Linux, with **Show Keyboard**, **Hide Keyboard** and **Quit**. On Windows and Linux the
  app has a taskbar entry with the app icon, which can be pinned. **Hide Keyboard** only hides the window; the app
  keeps running and can be brought back from the Dock, menu-bar or tray icon. **Quit** (tray menu or the ✕ button)
  exits the app completely.

## Screenshots

![QWERTY](docs/1-qwerty.png)
![Symbols](docs/2-symbols.png)
![Clipboard history](docs/3-history-dropdown.png)
![Cursor keys and numeric keypad expanded](docs/4-cursor-numpad-expanded.png)
![Password generator](docs/7-password-generator.png)
![Calculator: Standard](docs/9-calc-standard.png)
![Calculator: Scientific](docs/10-calc-scientific.png)
![Calculator: Programmer and Base64](docs/11-calc-programmer.png)
![Window switcher sidebar (demo windows)](docs/17-window-sidebar.png)
![Window switcher and the cursor / numpad panel open together](docs/18-both-panels.png)
![Window switcher without Screen Recording permission on macOS](docs/19-window-sidebar-permission.png)
![Mac layout with the side panel](docs/25-mac-expanded.png)
![Sticky modifiers armed: control one-shot, command locked](docs/20-modifiers-armed.png)
![PC layout, Windows labels](docs/21-pc-windows-qwerty.png)
![PC layout, Linux labels with Tux on the Super keys](docs/23-pc-linux-qwerty.png)
![Default scale 125%](docs/13-scale-default.png)
![175% scale](docs/14-scale-175.png)
![Physical keys held: on-screen keys highlighted](docs/26-physical-keys-animated.png)
![Calculator paper tape](docs/27-calc-paper-tape.png)
![Calculator paper tape, Programmer tab (base shown)](docs/29-calc-paper-tape-programmer.png)

## Install on macOS (DMG)

```bashcd onscreen-keyboard
npm install
npm run dist        # builds dist/On-Screen-Keyboard-<version>-arm64.dmg
```

The app is **On-Screen Keyboard** (bundle id `com.razrman.onscreenkeyboard`), arm64, signed with the local self-signed
certificate "OSK Local Signing" (no Apple Developer ID; see "Stable local signing on macOS" below). macOS ties privacy permissions to the app itself, which is why an installed app is better than
`npm start`: when started with `npm start`, macOS checks the permissions of the plain Electron bundle (or of the
terminal / app that launched it), so allowing Terminal does not necessarily allow the keyboard.

1. Open the DMG and drag **On-Screen Keyboard** to **Applications**.
2. First launch: right-click the app, choose **Open**, then **Open** again (it is not notarized).
3. Allow **On-Screen Keyboard** in **System Settings > Privacy & Security > Accessibility** (typing and raising windows)
   and in **Screen & System Audio Recording** (window thumbnails). The app asks for Accessibility on first launch.
4. Quit and reopen the app.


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
need to be trusted, and Gatekeeper still asks for right-click > **Open** on first launch, as before.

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

## Credits

- Tux, the Linux penguin shown on the Linux Super keys: created by Larry Ewing (lewing@isc.tamu.edu) with The GIMP.
  Source: [Tux.svg on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Tux.svg), file `renderer/assets/tux.svg`.

## Run

Requires Node.js 18+.

```bash
cd onscreen-keyboard
npm install
npm start
```

Other scripts:

| Script | What it does |
| --- | --- |
| `npm test` | Unit tests (platform/modifier mapping, clipboard history, layouts) |
| `npm run screenshots` | Launches the app and saves PNGs of each layout, the history dropdown the expanded cursor/numpad panel, the password generator and each calculator tab to `./screenshots` |
| `npm run switcher-test [App]` | Lists the real desktop windows through the switcher (app names only), raises one window of the given app and, on macOS, checks that app became frontmost |
| `npm run inject-test` | macOS only: types into TextEdit through the injector and reads it back (needs Accessibility) |
| `npm run dist` | Package for the current OS with electron-builder (output in `dist/`) |
| `npm run dist:mac` / `dist:win` / `dist:linux` | Package for one target (build on that OS) |

### Per-OS notes

- **macOS**: `npm start`, or `npm run dist:mac` for a `.dmg`. The window is a non-activating panel.
- **Windows**: `npm start`, or `npm run dist:win` for an NSIS installer and a portable `.exe`. The window uses the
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
- `src/trafficLights.js` Mac window dots: layout check and zoom bounds · `src/presence.js` Dock / taskbar / tray menu definitions and tray icon choice · `renderer/assets/trayTemplate*.png` macOS menu-bar template icon · `renderer/assets/tray*.png` Windows/Linux tray icon

