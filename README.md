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
- **OS-aware shortcut buttons**: Undo, Cut, Copy, Paste, Select All. They send **Cmd** on macOS and **Ctrl** on
  Windows/Linux, and are labelled to match (⌘C vs Ctrl+C).
- **Clipboard history** (Clipboard ▾ button): watches the system clipboard (polls every 500 ms), keeps the last
  20 unique text entries, each with its own **Paste** button (puts that text on the clipboard and sends the OS paste
  shortcut), a remove ✕, and **Clear history**. Long entries are truncated in the list. History is in memory
  only and is never written to disk.
- Drag the title bar to move the window; ✕ quits.

## Screenshots

![QWERTY](docs/1-qwerty.png)
![Symbols](docs/2-symbols.png)
![Clipboard history](docs/3-history-dropdown.png)
![Cursor keys and numeric keypad expanded](docs/4-cursor-numpad-expanded.png)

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
| `npm run screenshots` | Launches the app and saves PNGs of each layout, the history dropdown and the expanded cursor/numpad panel to `./screenshots` |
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
- **Linux X11 vs Wayland**: key injection uses X11 (XTest). On a native **Wayland** session it only reaches XWayland
  apps, not native Wayland windows. Use an X11/Xorg session, or run Wayland apps through XWayland, for full coverage.
  Always-on-top and no-focus behaviour also depend on the window manager (GNOME on Wayland may ignore both).
- Symbols outside the basic keys (€, ©, …) are typed as Unicode text, which works on macOS and Windows; some Linux
  apps/layouts may not accept every character.
- The clipboard history sees everything you copy, including passwords from a password manager. Use **Clear history**
  as needed; nothing is persisted.

## Layout of the code

- `main.js` window, IPC, clipboard watcher · `preload.js` bridge · `renderer/` UI
- `src/platform.js` OS/modifier mapping · `src/clipboardHistory.js` history + watcher · `src/layouts.js` key layouts ·
  `src/injector.js` nut.js wrapper

