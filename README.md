# SupremeTanki (browser overlay)

An ESP overlay for the browser version of Tanki Online. It works via the Chrome DevTools Protocol (CDP) — no game client patching and no modification of game files on disk.

## What it does
- Shows enemies on the minimap/radar.
- `3D WIREFRAME` draws projected boxes around the hull and turret. If hull bounds are unavailable, the outline uses estimated dimensions.
- Display only (ESP) — no auto-movement and no auto-shooting.

## Controls
- Click `RADAR`, `3D WIREFRAME`, `DROP ZONES`, or `IGNORE TEAMMATES` to toggle and save each setting.
- `DROP ZONES` (experimental) marks a detected parachute with a gray `DROP` square until two color readings identify a crystal (cyan) or gold (yellow). Gray can include other supplies. Map anchors survive brief detection gaps of up to 1.2 seconds. Slopes, raised platforms and similar colors can affect accuracy.
- `Right Shift` hides or shows the settings panel while enabled features stay active.

## How it works
- `launcher.py` launches Chrome/Chromium with `--remote-debugging-port=9222` and opens the game.
- `bot_play.py --esp-only` connects to the Tanki Online tab over CDP.
- `capture_tanks.js` hooks WebGL render calls and extracts tank positions.
- `overlay.js` draws the HUD, minimap, and wireframes on top of the page.
- `install.py` provides the bootstrap expected by `capture_tanks.js`.

## Launch (Linux / Windows)
### Requirements
- Google Chrome / Chromium / Microsoft Edge
- Python 3.10+

### Run
```bash
python3 launcher.py
```

On Windows, use `py launcher.py`, or a `.bat` file:

```bat
@echo off
cd /d "%~dp0"
py -3 launcher.py
pause
```

After launching:
1. A browser opens `https://tankionline.com/play/`
2. Log in and enter a battle.
3. The overlay appears automatically.
4. Press `Right Shift` to hide or show the settings panel.
5. Drag the panel by its title bar or the minimap by its `MINIMAP · DRAG` bar (positions are saved).
6. Wireframes cover detected tanks at any distance. Red means enemy, gray means unidentified, and blue means ally. `IGNORE TEAMMATES` hides identified allies; the radar also hides unknowns when this is on. A gray outline may belong to a teammate.
7. The overlay remembers a tank's team using hull dimensions and map position during the battle. Tracking is approximate. Tanks absent for 15 seconds lose their track; missing tanks are never drawn at stale positions.
8. The radar automatically hides in the menu/lobby and returns when a battle starts (your RADAR toggle is preserved).

`launcher.py` auto-reconnects after each battle ends.

## Windows executable
- Double-click `SupremeTanki.exe`. It checks the bundled Python runtime, application modules, overlay files and browser before opening the game.
- If Chrome, Chromium, Edge and an existing browser connection are all unavailable, the launcher announces and starts a Chrome installation through WinGet. Without WinGet, it downloads Google's installer and verifies its signature before running it. Windows may request approval. Installation requires internet access.
- Run `SupremeTanki.exe --check-only` to verify dependencies without installing anything or launching the game. If bundled files are corrupted, rebuild or replace the EXE.
- After editing any source file, run `build.bat` to rebuild `SupremeTanki.exe` (it installs PyInstaller automatically if missing). Close `SupremeTanki.exe` before rebuilding.
- Red-themed clickable GUI with a `Supreme` watermark; drag the panel by its title bar or the minimap by its `MINIMAP · DRAG` bar.

## Files
- `launcher.py` — starts the browser and ESP.
- `bot_play.py` — reads game state and sends it to the overlay (`--esp-only`).
- `cdp.py` — Chrome DevTools Protocol client.
- `install.py` — bootstrap string for the WebGL hook.
- `capture_tanks.js` — WebGL render hook / data collection.
- `overlay.js` — ESP/HUD rendering.
- `map_boxes.json`, `nav_calib.json` — map and calibration data.
- `build.bat`, `SupremeTanki.spec` — Windows executable build script/spec.

## Note
For testing/learning purposes. Use at your own risk (likely against the game's terms of service).
