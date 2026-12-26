#!/usr/bin/env python3
import os, sys, time, subprocess, shutil, platform, urllib.request, json, tempfile

def base_dir():
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))

def bundle_dir():
    if getattr(sys, 'frozen', False) and hasattr(sys, '_MEIPASS'):
        return sys._MEIPASS
    return os.path.dirname(os.path.abspath(__file__))

BASE = base_dir()
BUNDLE = bundle_dir()
CDP_PORT = 9222
GAME_URL = 'https://tankionline.com/play/'

def is_windows():
    return platform.system().lower() == 'windows'

def find_browser():
    candidates = []
    if is_windows():
        local = os.environ.get('LOCALAPPDATA', '')
        pf = os.environ.get('PROGRAMFILES', r'C:\Program Files')
        pf86 = os.environ.get('PROGRAMFILES(X86)', r'C:\Program Files (x86)')
        candidates += [
            os.path.join(pf, 'Google/Chrome/Application/chrome.exe'),
            os.path.join(pf86, 'Google/Chrome/Application/chrome.exe'),
            os.path.join(local, 'Google/Chrome/Application/chrome.exe'),
            os.path.join(pf, 'Microsoft/Edge/Application/msedge.exe'),
            os.path.join(pf86, 'Microsoft/Edge/Application/msedge.exe'),
            os.path.join(local, 'Microsoft/Edge/Application/msedge.exe'),
            os.path.join(pf, 'Chromium/Application/chrome.exe'),
        ]
    else:
        for name in ['google-chrome', 'google-chrome-stable', 'chromium-browser', 'chromium', 'microsoft-edge', 'microsoft-edge-stable']:
            p = shutil.which(name)
            if p: candidates.append(p)
        candidates += ['/usr/bin/google-chrome-stable', '/usr/bin/chromium-browser', '/usr/bin/chromium']
    for p in candidates:
        if p and os.path.isfile(p):
            return p
    if is_windows():
        import winreg
        for exe in ('chrome.exe', 'msedge.exe'):
            for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
                try:
                    path = winreg.QueryValue(hive, r'Software\Microsoft\Windows\CurrentVersion\App Paths' + '\\' + exe)
                    path = os.path.expandvars(path.strip('"'))
                    if os.path.isfile(path):
                        return path
                except OSError:
                    continue
        return None
    return shutil.which('chrome') or shutil.which('msedge')

def install_browser():
    print('[Missing] No supported browser found. Downloading Google Chrome.', flush=True)
    print('Windows may ask you to approve the installation.', flush=True)
    winget = os.path.join(os.environ['LOCALAPPDATA'], 'Microsoft', 'WindowsApps', 'winget.exe')
    if os.path.isfile(winget):
        print('[Install] Using Windows Package Manager (Google.Chrome).', flush=True)
        result = subprocess.run([winget, 'install', '--id', 'Google.Chrome', '--exact',
                                 '--source', 'winget', '--interactive'], timeout=900)
    else:
        print('[Install] WinGet unavailable. Downloading ChromeSetup.exe from Google.', flush=True)
        ps = os.path.join(os.environ['SystemRoot'], 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
        with tempfile.TemporaryDirectory() as folder:
            setup = os.path.join(folder, 'ChromeSetup.exe')
            with urllib.request.urlopen('https://dl.google.com/chrome/install/latest/chrome_installer.exe', timeout=60) as src:
                with open(setup, 'wb') as dst:
                    shutil.copyfileobj(src, dst)
            verify = subprocess.run([ps, '-NoProfile', '-NonInteractive', '-Command',
                "$s=Get-AuthenticodeSignature -LiteralPath $env:CHROME_SETUP; "
                "if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch '(^|, )CN=Google LLC(,|$)') {exit 1}"],
                env={**os.environ, 'CHROME_SETUP':setup}, timeout=60)
            if verify.returncode:
                raise RuntimeError('Could not verify the Google installer signature. Installation stopped.')
            print('[OK] Google signature verified. Starting Chrome setup.', flush=True)
            result = subprocess.run([setup], timeout=900)
    browser = find_browser()
    if not browser:
        raise RuntimeError(f'Chrome setup ended with code {result.returncode}. No supported browser was found.')
    print('[OK] Browser installation verified.', flush=True)
    return browser

def check_dependencies(check_only=False):
    print('Checking dependencies...', flush=True)
    import bot_play, cdp, install
    if not (callable(bot_play.main) and callable(cdp.get_tanki) and install.BOOTSTRAP):
        raise RuntimeError('Incomplete application modules.')
    for name in ('capture_tanks.js', 'overlay.js', 'map_boxes.json', 'nav_calib.json'):
        with open(os.path.join(BUNDLE, name), encoding='utf-8') as stream:
            data = stream.read()
        if not data.strip():
            raise RuntimeError(f'Empty application file: {name}')
        if name.endswith('.json'):
            json.loads(data)
    print('[OK] Python runtime, application modules and overlay files.', flush=True)
    browser = find_browser()
    if browser:
        print('[OK] Browser:', browser, flush=True)
        return browser
    if cdp_alive():
        print('[OK] Existing browser connection available.', flush=True)
        return None
    if check_only or not is_windows():
        raise RuntimeError('Chrome, Chromium or Edge is required.')
    return install_browser()

def cdp_alive():
    try:
        with urllib.request.urlopen(f'http://127.0.0.1:{CDP_PORT}/json/version', timeout=1) as r:
            return r.status == 200
    except Exception:
        return False

def start_browser(browser):
    profile = os.path.join(BASE, '.chrome-profile')
    os.makedirs(profile, exist_ok=True)
    args = [
        browser,
        f'--remote-debugging-port={CDP_PORT}',
        f'--user-data-dir={profile}',
        '--no-first-run',
        '--no-default-browser-check',
        GAME_URL,
    ]
    if is_windows():
        CREATE_NEW_PROCESS_GROUP = 0x00000200
        DETACHED_PROCESS = 0x00000008
        subprocess.Popen(args, creationflags=CREATE_NEW_PROCESS_GROUP | DETACHED_PROCESS)
    else:
        subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)

def wait_cdp(timeout=30):
    t0 = time.time()
    while time.time() - t0 < timeout:
        if cdp_alive():
            return True
        time.sleep(0.5)
    return False

def prepare_esp():
    script = os.path.join(BUNDLE, 'bot_play.py')
    env = os.environ.copy()
    env['TANKI_ESP_ONLY'] = '1'
    cmd = [sys.executable, script, '--esp-only', '--seconds', '86400']
    if getattr(sys, 'frozen', False):
        sys.argv = ['bot_play.py', '--esp-only', '--seconds', '86400']
        return None
    return subprocess.Popen(cmd, cwd=BASE, env=env)

def main():
    print('=== SupremeTanki ===')
    print('Folder:', BASE)
    check_only = '--check-only' in sys.argv
    try:
        browser = check_dependencies(check_only)
    except (ImportError, AttributeError, ValueError, OSError, RuntimeError, subprocess.SubprocessError) as ex:
        print('[ERROR] Dependency check failed:', ex)
        print('For browser errors, install Chrome or Edge and retry. For damaged app files, rebuild or replace SupremeTanki.exe.')
        if is_windows() and not check_only and sys.stdin.isatty():
            input('Press Enter to exit...')
        sys.exit(1)
    if check_only:
        return
    if not cdp_alive():
        if not browser:
            print('ERROR: Chrome/Chromium/Edge not found.')
            print('Install Google Chrome or Microsoft Edge and run again.')
            if is_windows():
                input('Press Enter to exit...')
            sys.exit(1)
        print('Launching browser:', browser)
        start_browser(browser)
        print('Waiting for CDP (127.0.0.1:9222)...')
        if not wait_cdp(40):
            print('ERROR: browser did not open CDP on 127.0.0.1:9222')
            print('Close Chrome and run again, or launch Chrome with --remote-debugging-port=9222')
            if is_windows():
                input('Press Enter to exit...')
            sys.exit(1)
    else:
        print('CDP already running on 127.0.0.1:9222')

    print('')
    print('1) Open the game and enter a battle')
    print('2) ESP will appear automatically (Right Shift toggles it)')
    print('3) Auto-reconnects after each battle; exit with Ctrl+C')
    print('')
    frozen = getattr(sys, 'frozen', False)
    try:
        while True:
            if not cdp_alive():
                print('CDP lost; restarting browser...', flush=True)
                browser = find_browser()
                if not browser:
                    print('ERROR: Chrome/Chromium/Edge not found.')
                    break
                start_browser(browser)
                if not wait_cdp(40):
                    print('ERROR: browser did not open CDP on 127.0.0.1:9222')
                    break
            p = prepare_esp()
            if frozen:
                import bot_play
                try:
                    bot_play.main()
                except KeyboardInterrupt:
                    raise
                except Exception as ex:
                    print('ESP error:', ex, flush=True)
            else:
                p.wait()
            print('Session ended; waiting for the next battle (Ctrl+C to exit)...', flush=True)
            time.sleep(5)
    except KeyboardInterrupt:
        pass
    print('Stopped.')

if __name__ == '__main__':
    main()
