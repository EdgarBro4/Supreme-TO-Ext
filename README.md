# SupremeTanki (browser overlay)

An ESP overlay for the browser version of Tanki Online. It works via the Chrome DevTools Protocol (CDP) — no game client patching and no modification of game files on disk.

## What it does
- Shows enemies on the minimap/radar.
- `3D WIREFRAME` draws projected boxes around the hull and turret. If hull bounds are unavailable, the outline uses estimated dimensions.
- Starts in display-only mode. Driving is always manual in the packaged app.

## Controls
- **Tanks → Barrel Sight Line:** The red line follows the turret. Its white ring shows the projected aim at a nearby visible tank's range, or at the configured Distance if no tank is near the line. The guide clips to the screen edge and does not account for cover, projectile drop, or travel time.
The top tabs are **Aim**, **Tanks**, **Drops**, and **Radar**. Aim opens first, with both input switches off.

**Aim → Railgun Mode** replaces the regular FOV with a saved horizontal cone angle (1–60°, default 12° total, or 6° either side of the turret). A gold guide shows the cone out to the Distance limit. You can preview it with both input switches off. Auto Aim and Trigger Bot only select targets inside the cone when enabled. Switch Railgun Mode off to restore the regular FOV. Weapon selection is manual.

- **Visibility Check:** Green wireframes indicate pixels passed the depth test, red indicates blocked geometry, and gray indicates missing data. Requires WebGL 2. Draw order and partial cover can cause errors; camera visibility does not guarantee a clear shot.
- **Aim:** The crosshair tab has a full horizontal field of view (5–150°, default 40°) and maximum distance (5–150 m, default 65 m). The yellow outline marks the selected enemy. Ranking favors turret alignment (65%) and proximity (35%) with a small preference for retaining the current target. Auto Aim uses Z/X. Trigger Bot taps Space. Both start off; F8 disables both. Focus loss, hovering over the panel, or missing visibility data pauses assistance.
- **Shot checks:** The trigger requires a visible hull on successive readings, a steady turret, close horizontal alignment, ground heights within 0.45 m, and depth samples along the estimated firing path. It holds fire if the checks are unavailable. Very close targets (within about 6 m) leave too little space for sampling. These are estimates from rendered geometry. Thin obstacles, movement, latency, weapon spread, and projectile travel can still cause misses.
- **Tanks:** Toggle wireframes, tracking IDs with estimated distance, and teammate filtering. IDs are local estimates and can change after a tank disappears.
- **Drops:** Toggle crystals, gold, and unidentified drops independently. Gray `DROP` squares can include other supplies. Two matching color readings identify crystal (cyan) or gold (yellow). With visible map geometry, squares can persist for up to 1.8 seconds after detection stops. Slopes, raised platforms and similar colors can affect accuracy.
- **Radar:** Toggle the battle radar, adjust size (120–400 px) and opacity (20–100%), or reset its position to the lower left. Settings are saved in the browser.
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
6. `IGNORE TEAMMATES` limits outlines, labels, and radar dots to confirmed enemies. With Visibility Check off, red means enemy, gray means unidentified, and blue means ally.
7. Team battles require two independent matching radar samples. The filter uses solid radar icon centers and the camera direction at sampling time. An enemy outline can survive a radar gap for up to 3.5 seconds while the same tank is still rendered, or 0.65 seconds when dots overlap. A clear ally reading removes the outline immediately. These display estimates cannot authorize aiming or firing. Tracking is approximate and expires after 15 seconds.
8. **Radar → Off-screen Enemies** shows red direction arrows for enemy contacts outside the camera view. Radar reads the game's solid contact icons in all directions, including behind you. Edge arrows and radar dots do not control aiming. No current position is available for a tank missing from both the radar and rendered scene.
9. The radar automatically hides in the menu/lobby and returns when a battle starts (your RADAR toggle is preserved).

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
