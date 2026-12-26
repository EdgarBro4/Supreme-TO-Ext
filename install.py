# Bootstrap for capture_tanks.js.
# bot_play.py concatenates BOOTSTRAP + capture_tanks.js and injects it via CDP.
# S.canvas is resolved dynamically to the largest visible WebGL game canvas.
BOOTSTRAP = r"""
(() => {
  const S = window.__tankFilter = window.__tankFilter || {};
  if (!('canvas' in S)) {
    Object.defineProperty(S, 'canvas', {
      configurable: true,
      get() {
        let best = null, area = 0;
        for (const c of document.querySelectorAll('canvas')) {
          if (c.id === 'tanki-ui-map' || /hidden/i.test(c.className)) continue;
          const r = c.getBoundingClientRect();
          if (r.width < 300 || r.height < 200) continue;
          const a = r.width * r.height;
          if (a > area) { area = a; best = c; }
        }
        return best;
      }
    });
  }
})();
"""
