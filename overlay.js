/* SupremeTanki — clickable ESP GUI + radar + tank wireframes.
 * Injected by bot_play.py via CDP.
 * Bridge with Python: window.__tankiUI.state <- bot writes tank positions & team tags.
 */
(() => {
  if (window.__tankiUI && window.__tankiUI.installed) return;
  const UI = window.__tankiUI = {
    installed: true,
    state: null,
    map: null,
    cmd: null,
    lastState: 0,
  };

  const SETTINGS_KEY = 'supremetanki-settings';
  const SETTINGS = { radar: true, wireframe: true, drops: true, ignoreTeammates: true };
  let inBattle = false;
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    for (const key of Object.keys(SETTINGS)) {
      if (typeof saved?.[key] === 'boolean') SETTINGS[key] = saved[key];
    }
  } catch (e) {}
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(SETTINGS)); } catch (e) {}
  }

  const CSS = `
  #tanki-ui-root { position: fixed; inset: 0; z-index: 2147483000;
    pointer-events: none; font-family: "Segoe UI", Roboto, Arial, sans-serif; }
  #tanki-ui-panel { position: absolute; right: 10px; top: 118px; width: 236px;
    background: rgba(24,8,10,.88); border: 1px solid #b83232; border-radius: 8px;
    color: #f6e2e2; font-size: 12px; line-height: 1.45; padding: 8px 10px;
    pointer-events: auto; box-shadow: 0 4px 18px rgba(0,0,0,.55); }
  #tanki-ui-panel .tu-title { font-weight: 800; letter-spacing: 1px;
    color: #ff6b6b; font-size: 13px; display: flex; justify-content: space-between;
    align-items: center; cursor: move; user-select: none; touch-action: none;
    text-shadow: 0 0 8px rgba(255,40,40,.45); }
  .tu-sep { height: 1px; background: rgba(184,50,50,.45); margin: 7px 0; }
  .tu-toggle { display: flex; align-items: center; justify-content: space-between;
    width: 100%; margin-bottom: 5px; padding: 5px 8px; border-radius: 5px;
    border: 1px solid #6d2b2b; background: rgba(40,12,14,.9); color: #c99a9a;
    font: inherit; font-size: 11px; font-weight: 700; letter-spacing: .4px;
    cursor: pointer; pointer-events: auto; text-align: left; transition: background .12s, border-color .12s; }
  .tu-toggle:hover { border-color: #d84a4a; color: #ffe0e0; }
  .tu-toggle.on { border-color: #e03c3c; background: rgba(120,22,26,.85);
    color: #fff0f0; box-shadow: 0 0 8px rgba(255,40,40,.28); }
  .tu-toggle .tu-val { font-size: 10px; padding: 1px 6px; border-radius: 3px;
    background: rgba(0,0,0,.35); color: #a87b7b; }
  .tu-toggle.on .tu-val { background: #e03c3c; color: #fff; }
  #tanki-ui-panel .tu-row { display: flex; justify-content: space-between; gap: 8px; }
  #tanki-ui-panel .tu-k { color: #b58a8a; }
  #tanki-ui-panel .tu-v { color: #fff0f0; text-align: right; }
  #tanki-ui-panel .tu-hint { margin-top: 6px; color: #a87b7b; font-size: 10px; }
  #tanki-ui-map-wrap { position: absolute; right: 10px; top: 440px; width: 220px; }
  #tanki-ui-map-drag { height: 20px; display: flex; align-items: center; justify-content: center;
    background: rgba(24,8,10,.92); border: 1px solid #b83232; border-bottom: none;
    border-radius: 8px 8px 0 0; color: #ff6b6b; font-size: 10px; font-weight: 800;
    letter-spacing: .8px; cursor: move; user-select: none; touch-action: none;
    pointer-events: auto; }
  #tanki-ui-map { display: block; width: 220px; height: 220px;
    background: rgba(18,6,8,.92); border: 1px solid #b83232; border-radius: 0 0 8px 8px;
    pointer-events: none; box-shadow: 0 4px 18px rgba(0,0,0,.5); }
  #tanki-ui-wire { position: absolute; inset: 0; width: 100%; height: 100%;
    pointer-events: none; fill: none; stroke-width: 1.6; stroke-linejoin: round; }
  #tanki-ui-watermark { position: absolute; left: 18px; bottom: 16px;
    color: rgba(255,64,64,.88); font-size: 36px; font-weight: 900;
    letter-spacing: 5px; font-style: italic; text-transform: uppercase;
    text-shadow: 0 0 18px rgba(255,0,0,.6), 0 2px 8px rgba(0,0,0,.85);
    pointer-events: none; user-select: none; }
  #tanki-ui-watermark small { display: block; font-size: 10px; letter-spacing: 4px;
    font-style: normal; font-weight: 700; color: rgba(255,150,150,.7);
    text-align: right; margin-top: -2px; }
  `;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.documentElement.appendChild(style);

  const root = document.createElement('div');
  root.id = 'tanki-ui-root';
  root.innerHTML = `
    <svg id="tanki-ui-wire" aria-hidden="true">
      <path id="tu-enemy-wire" stroke="#ff3838"/>
      <path id="tu-ally-wire" stroke="#509aff"/>
      <path id="tu-unknown-wire" stroke="#c3c8cf"/>
      <g id="tu-drops" stroke-width="2" stroke-linejoin="round"></g>
    </svg>
    <div id="tanki-ui-watermark">Supreme<small>TANKI</small></div>
    <div id="tanki-ui-panel">
      <div class="tu-title">SUPREME TANKI</div>
      <div class="tu-sep"></div>
      <button class="tu-toggle" data-setting="radar"><span>RADAR</span><span class="tu-val"></span></button>
      <button class="tu-toggle" data-setting="wireframe"><span>3D WIREFRAME</span><span class="tu-val"></span></button>
      <button class="tu-toggle" data-setting="drops"><span>DROP ZONES</span><span class="tu-val"></span></button>
      <button class="tu-toggle" data-setting="ignoreTeammates"><span>IGNORE TEAMMATES</span><span class="tu-val"></span></button>
      <div class="tu-sep"></div>
      <div class="tu-row"><span class="tu-k">Enemies</span><span class="tu-v" id="tu-count">—</span></div>
      <div class="tu-row"><span class="tu-k">Allies</span><span class="tu-v" id="tu-allies">—</span></div>
      <div class="tu-row"><span class="tu-k">Unidentified</span><span class="tu-v" id="tu-unknown">—</span></div>
      <div class="tu-row"><span class="tu-k">Nearest</span><span class="tu-v" id="tu-nearest">—</span></div>
      <div class="tu-hint">Right Shift — hide/show GUI</div>
    </div>
    <div id="tanki-ui-map-wrap">
      <div id="tanki-ui-map-drag">MINIMAP · DRAG</div>
      <canvas id="tanki-ui-map" width="440" height="440"></canvas>
    </div>
  `;
  document.documentElement.appendChild(root);

  const $ = (id) => document.getElementById(id);
  const countEl = $('tu-count'), alliesEl = $('tu-allies'), nearestEl = $('tu-nearest');
  const canvas = $('tanki-ui-map'), ctx = canvas.getContext('2d');
  const enemyWire = $('tu-enemy-wire'), allyWire = $('tu-ally-wire');
  const panel = $('tanki-ui-panel'), mapWrap = $('tanki-ui-map-wrap');

  // --- settings toggles ---
  let _radarShown = null;
  function updateRadarVisibility() {
    const show = !!SETTINGS.radar && inBattle;
    if (show !== _radarShown) {
      _radarShown = show;
      mapWrap.style.display = show ? '' : 'none';
    }
  }
  function applySettings() {
    updateRadarVisibility();
    $('tanki-ui-wire').style.display = SETTINGS.wireframe || SETTINGS.drops ? '' : 'none';
    if (!SETTINGS.drops) $('tu-drops').replaceChildren();
    panel.querySelectorAll('.tu-toggle').forEach(btn => {
      const on = !!SETTINGS[btn.dataset.setting];
      btn.classList.toggle('on', on);
      btn.querySelector('.tu-val').textContent = on ? 'ON' : 'OFF';
    });
  }
  panel.querySelectorAll('.tu-toggle').forEach(btn => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const key = btn.dataset.setting;
      SETTINGS[key] = !SETTINGS[key];
      saveSettings();
      applySettings();
    });
  });
  applySettings();

  // Right Shift hides only the settings panel.
  function onKey(ev) {
    if (ev.code === 'ShiftRight' || (ev.key === 'Shift' && ev.location === 2)) {
      ev.preventDefault();
      ev.stopPropagation();
      if (!ev.repeat) panel.hidden = !panel.hidden;
    }
  }
  window.addEventListener('keydown', onKey, true);

  // --- draggable windows, positions remembered across reloads ---
  function makeDraggable(el, handle, key) {
    let dragging = false, ox = 0, oy = 0;
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      if (Array.isArray(saved) && saved.length === 2) {
        el.style.right = 'auto';
        el.style.left = Math.max(0, Math.min(innerWidth - el.offsetWidth, saved[0])) + 'px';
        el.style.top = Math.max(0, Math.min(innerHeight - el.offsetHeight, saved[1])) + 'px';
      }
    } catch (e) {}
    handle.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault(); ev.stopPropagation();
      const r = el.getBoundingClientRect();
      el.style.right = 'auto';
      el.style.left = r.left + 'px';
      el.style.top = r.top + 'px';
      ox = ev.clientX - r.left; oy = ev.clientY - r.top;
      dragging = true;
      try { handle.setPointerCapture(ev.pointerId); } catch (e) {}
    });
    handle.addEventListener('pointermove', (ev) => {
      if (!dragging) return;
      ev.preventDefault(); ev.stopPropagation();
      const x = Math.max(0, Math.min(innerWidth - el.offsetWidth, ev.clientX - ox));
      const y = Math.max(0, Math.min(innerHeight - el.offsetHeight, ev.clientY - oy));
      el.style.left = x + 'px'; el.style.top = y + 'px';
    });
    const finish = (ev) => {
      if (!dragging) return;
      dragging = false;
      try { handle.releasePointerCapture(ev.pointerId); } catch (e) {}
      const r = el.getBoundingClientRect();
      try { localStorage.setItem(key, JSON.stringify([Math.round(r.left), Math.round(r.top)])); } catch (e) {}
    };
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
  }
  makeDraggable(panel, panel.querySelector('.tu-title'), 'supremetanki-panel-pos');
  makeDraggable(mapWrap, $('tanki-ui-map-drag'), 'supremetanki-map-pos');


  function fmtDist(w) {
    if (w == null) return '—';
    return Math.round(w) + ' m';
  }
  function allTanks(st) {
    return (st && st.enemies) ? st.enemies : [];
  }
  function visibleTanks(st) {
    return allTanks(st).filter(e => !SETTINGS.ignoreTeammates || e.th === 'enemy');
  }

  function getBounds() {
    if (UI.map && UI.map.bounds && UI.map.bounds.length === 4) return UI.map.bounds;
    const pts = [];
    if (UI.state && UI.state.me) pts.push([UI.state.me.x, UI.state.me.y]);
    for (const e of visibleTanks(UI.state)) if (e.x != null) pts.push([e.x, e.y]);
    if (!pts.length) return [-6000, -6000, 6000, 6000];
    let minx = 1e18, miny = 1e18, maxx = -1e18, maxy = -1e18;
    for (const [x, y] of pts) {
      minx = Math.min(minx, x); miny = Math.min(miny, y);
      maxx = Math.max(maxx, x); maxy = Math.max(maxy, y);
    }
    const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
    const r = Math.max(4000, (maxx - minx) / 2 + 1500, (maxy - miny) / 2 + 1500);
    return [cx - r, cy - r, cx + r, cy + r];
  }

  function worldToMap(x, y, b, w, h) {
    const [minx, miny, maxx, maxy] = b;
    return [((x - minx) / (maxx - minx)) * w, h - ((y - miny) / (maxy - miny)) * h];
  }

  function draw() {
    if (!_radarShown) return;
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const b = getBounds();

    ctx.fillStyle = 'rgba(18,6,8,.92)';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(190,60,60,.28)';
    ctx.lineWidth = 2;
    for (let i = 1; i < 6; i++) {
      const x = (W / 6) * i, y = (H / 6) * i;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    if (UI.map && UI.map.boxes) {
      ctx.fillStyle = 'rgba(130,150,170,.22)';
      ctx.strokeStyle = 'rgba(170,190,210,.42)';
      ctx.lineWidth = 2;
      for (const box of UI.map.boxes) {
        const [cx, cy, ex, ey] = box;
        const [x1, y1] = worldToMap(cx - ex, cy + ey, b, W, H);
        const [x2, y2] = worldToMap(cx + ex, cy - ey, b, W, H);
        ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
        ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      }
    }

    // Enemy dots (red) and ally dots (blue) according to Ignore teammates.
    for (const e of visibleTanks(UI.state)) {
      if (e.x == null || e.y == null) continue;
      const [px, py] = worldToMap(e.x, e.y, b, W, H);
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fillStyle = e.th === 'ally' ? '#4d8dff' : e.th === 'enemy' ? '#ff3030' : '#c3c8cf';
      ctx.fill();
    }

    // Own tank (white so it stands out against red/blue).
    if (UI.state && UI.state.me) {
      const [px, py] = worldToMap(UI.state.me.x, UI.state.me.y, b, W, H);
      const ang = -(UI.state.me.h || 0);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(17, 0); ctx.lineTo(-10, 10); ctx.lineTo(-10, -10); ctx.closePath();
      ctx.fillStyle = '#f5f5f5';
      ctx.fill();
      ctx.strokeStyle = '#3a0e0e'; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    }
  }

  function updatePanel() {
    const list = inBattle ? allTanks(UI.state) : [];
    const enemies = list.filter(e => e.th === 'enemy');
    const allies = list.filter(e => e.th === 'ally');
    countEl.textContent = String(enemies.length);
    alliesEl.textContent = String(allies.length);
    $('tu-unknown').textContent = String(list.length - enemies.length - allies.length);
    let best = null;
    for (const e of enemies) {
      if (e.w == null) continue;
      if (!best || e.w < best.w) best = e;
    }
    nearestEl.textContent = best ? `#${best.id} · ${fmtDist(best.w)}` : '—';
  }

  function updateWireframe() {
    const paths = ['', '', ''];
    if (SETTINGS.wireframe && inBattle) {
      for (const e of allTanks(UI.state)) {
        if (SETTINGS.ignoreTeammates && e.th === 'ally') continue;
        for (const p of e.boxes || []) {
          if (p.length !== 8) continue;
          paths[e.th === 'ally' ? 1 : e.th === 'enemy' ? 0 : 2] +=
            `M${p[0]}L${p[1]} ${p[3]} ${p[2]}Z M${p[4]}L${p[5]} ${p[7]} ${p[6]}Z` +
            `M${p[0]}L${p[4]}M${p[1]}L${p[5]}M${p[2]}L${p[6]}M${p[3]}L${p[7]}`;
        }
      }
    }
    enemyWire.setAttribute('d', paths[0]);
    allyWire.setAttribute('d', paths[1]);
    $('tu-unknown-wire').setAttribute('d', paths[2]);
  }

  // Parachutes share a mesh across supplies. Estimate the crate type from
  // the suspended box, then project its footprint onto the player's ground plane.
  const dropLayer = $('tu-drops');
  const tile = document.createElement('canvas');
  tile.width = tile.height = 24;
  const sample = tile.getContext('2d', {willReadFrequently:true});
  let nextDropScan = 0, tracked = [], lastDropFrame, lastFloor=null;
  // Static map sections share a model-view transform. Convert camera
  // coordinates into that frame once, and reproject with the current MVP.
  function mapBasis(frame) {
    const groups=new Map();
    let best=null, count=2;
    for(const d of frame.draws || []){
      const m=d.mwmFull, p=d.mvpFull;
      if(d.fb || d.isTank || !m || !p || Math.abs(m[8])>.0001 || m[9]<.5 ||
         Math.abs(m[14]+p[15])>2) continue;
      if([0,4,8].some(i=>Math.abs(Math.hypot(m[i],m[i+1],m[i+2])-1)>.001)) continue;
      const key=m.join(',');
      const n=(groups.get(key)||0)+1;
      groups.set(key,n);
      if(n>count){best=d;count=n;}
    }
    return best;
  }
  function mapPoint(m, point) {
    const x=point[0]-m[12], y=point[1]-m[13], z=point[2]-m[14];
    return [0,4,8].map(i=>x*m[i]+y*m[i+1]+z*m[i+2]);
  }
  // Track in map coordinates so camera motion cannot reassign a nearby tank.
  // The renderer supplies no player IDs. Never draw a remembered position.
  let tracks=[], nextID=1, trackTeam=null, lastFrame=null;
  UI.trackTanks = (frame, clusters, active, team) => {
    if (!active || (team && trackTeam && team!==trackTeam)) {
      tracks=[]; nextID=1; trackTeam=null; lastFrame=null;
    }
    if (!active || !frame) return;
    if (team) trackTeam=team;
    const basis=mapBasis(frame);
    if (!basis) return;
    const now=frame.t;
    tracks=tracks.filter(t=>now-t.time<15000);
    const candidates=clusters.slice(1).filter(c=>c.size);
    const pairs=[];
    for(const c of candidates){
      c.pos=mapPoint(basis.mwmFull,c.origin);
      for(const t of tracks){
        if(c.size.some((v,i)=>Math.abs(v-t.size[i])>12)) continue;
        const dt=Math.max(0,(now-t.time)/1000);
        const dist=Math.hypot(...c.pos.map((v,i)=>v-t.pos[i]-t.velocity[i]*Math.min(dt,.35)));
        if(dist<Math.min(1600,170+dt*1800)) pairs.push({c,t,cost:dist+dt*120});
      }
    }
    pairs.sort((a,b)=>a.cost-b.cost);
    const used=new Set();
    for(const {c,t} of pairs){
      if(c.match || used.has(t)) continue;
      c.match=t; used.add(t);
    }
    for(const c of candidates){
      let t=c.match;
      if(!t){
        t={id:nextID++,size:c.size,pos:c.pos,time:now,velocity:[0,0,0],team:null};
        tracks.push(t);
      }
      const dt=(now-t.time)/1000;
      if(dt>.3) t.velocity=[0,0,0];
      else if(dt>.005) t.velocity=c.pos.map((v,i)=>.5*t.velocity[i]+.5*(v-t.pos[i])/dt);
      t.time=now; t.pos=c.pos;
      // Missing radar dots do not erase a team. Require repeated contrary
      // observations before changing it when two radar dots overlap.
      if(c.th && lastFrame!==frame){
        if(!t.team || c.th===t.team){
          t.team=c.th;t.conflicts=0;
        } else if(++t.conflicts>=3){
          t.team=c.th;t.conflicts=0;
        }
      }
      c.track=t.id;
      c.th=t.team || c.th;
    }
    lastFrame=frame;
  };
  function projectFloor(m,point,rect) {
    const [x,y,z]=point;
    const w=m[3]*x+m[7]*y+m[11]*z+m[15];
    if(w<100) return null;
    const u=(m[0]*x+m[4]*y+m[8]*z+m[12])/w;
    const v=(m[1]*x+m[5]*y+m[9]*z+m[13])/w;
    return [rect.left+(1+u)*rect.width/2,rect.top+(1-v)*rect.height/2];
  }
  function crateColor(game, x, y, size) {
    if (!sample || x<0 || x>=game.width || y<0 || y>=game.height) return null;
    sample.clearRect(0,0,24,24);
    sample.drawImage(game,x-size/2,y-size/2,size,size,0,0,24,24);
    const p=sample.getImageData(0,0,24,24).data;
    let cyan=0, yellow=0, dark=0;
    for(let i=0;i<p.length;i+=4){
      const r=p[i],g=p[i+1],b=p[i+2];
      if(p[i+3]>200 && r<90 && g<100 && b<120) dark++;
      if(b>165 && g>104 && b>r+65 && g>r+32 && b>=g+12) cyan++;
      if(r>195 && g>138 && g>2*b && r>=g && r<1.65*g) yellow++;
    }
    if(dark<55) return null;
    if(cyan>=10 && cyan>yellow*2) return 'CRYSTAL';
    if(yellow>=28 && yellow>cyan*2) return 'GOLD';
    return null;
  }
  function scanDrops(now) {
    if (!inBattle || !SETTINGS.drops) {
      if (dropLayer.childElementCount) dropLayer.replaceChildren();
      tracked=[];lastDropFrame=null;lastFloor=null;
      return;
    }
    const source=window.__tankFilter, game=source?.canvas;
    const frames=source?.v3?.frames || [];
    const frame=frames.slice().reverse().find(f=>f.tankDraws?.some(d=>!d.fb && d.mwm));
    if(!game || !frame || Date.now()-frame.t>250) {
      dropLayer.replaceChildren(); return;
    }
    if(frame===lastDropFrame) return;
    lastDropFrame=frame;
    const checkColor=now>=nextDropScan;
    if(checkColor) nextDropScan=now+100;
    const basis=mapBasis(frame);
    const draws=frame.tankDraws.filter(d=>!d.fb && d.mwm && d.localBounds?.min && d.mvpFull);
    const chutes=[];
    let self=null, best=Infinity;
    for(const d of draws){
      const b=d.localBounds;
      const [w,l,h]=b.max.map((v,i)=>v-b.min[i]);
      if(Math.abs(w-479)<40 && Math.abs(l-479)<40 && Math.abs(h-243)<45) {
        if(!chutes.some(a=>Math.hypot(...a.mwm.map((v,i)=>v-d.mwm[i]))<80)) chutes.push(d);
      }
      if(w<250 || l<350 || l<w*1.1 || h<95 || !d.mwmFull) continue;
      const score=Math.hypot(d.mwm[0],d.mwm[1]+300,d.mwm[2]+850);
      if(score<best && score<1100){best=score;self=d;}
    }
    if(self && basis) lastFloor=mapPoint(basis.mwmFull,self.mwm)[2]+self.localBounds.min[2];
    if(!self && !(basis && lastFloor!==null)){dropLayer.replaceChildren();return;}
    const rect=game.getBoundingClientRect();
    // Use upright scenery for camera pitch. Parachutes sway and tanks tilt.
    const upright=basis?.mwmFull || (frame.draws||[]).find(t=>{
      const m=t.mwmFull;
      return !t.fb && !t.isTank && m && Math.abs(m[8])<.0001 && m[9]>.5 &&
        Math.abs(Math.hypot(m[9],m[10])-1)<.001;
    })?.mwmFull;
    const upY=upright?.[9] ?? .96375918, upZ=upright?.[10] ?? .26677364;
    const floor=self ? self.mwm[1]*upY+self.mwm[2]*upZ+self.localBounds.min[2] : 0;
    const candidates=[];
    for(const d of frame.draws || []){
      if(d.fb || d.isTank || !d.mwm || !d.mvpFull || !d.mwmFull || d.mvpFull[15]<150) continue;
      if(Math.abs(d.mwm[2]+d.mvpFull[15])>2 || d.mwmFull[9]<.70) continue;
      const chute=chutes.find(t=>{
        const [dx,dy,dz]=t.mwm.map((v,i)=>v-d.mwm[i]);
        const height=dy*upY+dz*upZ;
        return Math.abs(dx)<200 && Math.abs(dy*upZ-dz*upY)<210 && height>550 && height<1200;
      });
      const colors=d.colors || [];
      if(!chute && !(colors.length>=4 && colors.some(a=>a.length===3 && Math.abs(a[0]-1/130000)<1e-8))) continue;
      if(candidates.some(t=>(chute && t.chute===chute) ||
          Math.hypot(...t.d.mwm.map((v,i)=>v-d.mwm[i]))<40)) continue;
      candidates.push({d,chute,offset:0});
    }
    for(const d of chutes){
      if(!candidates.some(t=>t.chute===d)) candidates.push({d,chute:d,offset:850});
    }
    const result=[], used=new Set();
    let markup='';
    for(const {d,chute,offset} of candidates){
      const [x,y,z]=d.mwm, m=d.mvpFull;
      if(z>=-100) continue;
      const fx=Math.hypot(m[0],m[4],m[8]), fy=Math.hypot(m[1],m[5],m[9]);
      const depth=-z+offset*upZ;
      if(depth<100) continue;
      const u=(1+fx*x/depth)/2,v=(1-fy*(y-offset*upY)/depth)/2;
      // Discard vertical position entirely. A descending box has constant
      // horizontal coordinates even when its parachute is no longer drawn.
      const forward=y*upZ-z*upY;
      const local=basis && mapPoint(basis.mwmFull,d.mwm);
      let prior=null, nearest=290;
      for(const t of tracked){
        if(used.has(t) || now-t.last>1200) continue;
        const dist=local && t.anchor ? Math.hypot(t.anchor[0]-local[0],t.anchor[1]-local[1])
                                    : Math.hypot(t.x-x,t.forward-forward);
        if(dist<nearest){nearest=dist;prior=t;}
      }
      if(prior) used.add(prior);
      let kind=prior?.kind, hits=prior?.hits || 0;
      const airborne=!!chute || !!prior?.airborne;
      if(checkColor && hits<2){
        let reading=null;
        try { reading=crateColor(game,u*game.width,v*game.height,
          Math.max(8,Math.min(220,fx*game.width*100/(-z+offset*upZ)))); } catch {}
        if(reading){
          hits=reading===kind ? hits+1 : 1;
          kind=reading;
        }
      }
      const anchor=prior?.anchor || (local && [local[0],local[1],lastFloor]);
      result.push({x,forward,kind,hits,anchor,airborne,last:now,fx,fy});
    }
    // A newly occluded box may disappear from a render pass. Only retain
    // map-anchored tracks, and reproject them using the current camera.
    for(const t of tracked){
      if(t.anchor && !used.has(t) && now-t.last<1200 && (t.airborne || t.hits>=2)) result.push(t);
    }
    for(const {x,forward,kind,hits,anchor,airborne,last,fx,fy} of result){
      if(hits<2 && !airborne) continue;
      if(last!==now && !basis) continue;
      const points=[];
      for(const [s,f] of [[-200,-200],[200,-200],[200,200],[-200,200]]){
        if(basis && anchor){
          const pt=projectFloor(basis.mvpFull,[anchor[0]+s,anchor[1]+f,anchor[2]],rect);
          if(pt) points.push(pt);
          continue;
        }
        const depth=(forward+f)*upY-floor*upZ;
        if(depth<100) continue;
        const groundY=floor*upY+(forward+f)*upZ;
        points.push([rect.left+(1+fx*(x+s)/depth)*rect.width/2,
                     rect.top+(1-fy*groundY/depth)*rect.height/2]);
      }
      if(points.length!==4 || !points.flat().every(Number.isFinite)) continue;
      const label=hits<2?'DROP':kind;
      const color=label==='GOLD'?'#ffcb38':label==='CRYSTAL'?'#40eaff':'#d0d6dd';
      const path=`M${points.join('L')}Z`;
      const cx=(points[0][0]+points[2][0])/2, top=Math.min(...points.map(p=>p[1]));
      markup+=`<path stroke="${color}" fill="${color}" fill-opacity=".12" d="${path}"/><text x="${cx}" y="${top-6}" text-anchor="middle" fill="${color}" stroke="#101820" stroke-width="3" paint-order="stroke" font-size="12" font-weight="bold">${label} · EST.</text>`;
    }
    tracked=result;
    if(markup || dropLayer.childElementCount) dropLayer.innerHTML=markup;
  }

  let previousState, previousSettings;
  function tick() {
    if (!root.isConnected) return;
    requestAnimationFrame(tick);
    const settings = `${SETTINGS.radar}/${SETTINGS.wireframe}/${SETTINGS.drops}/${SETTINGS.ignoreTeammates}`;
    if (previousState !== UI.state) UI.lastState = performance.now();
    const active = !!UI.state?.inBattle && performance.now() - UI.lastState < 1500;
    if(active===inBattle) scanDrops(performance.now());
    else nextDropScan=0;
    if (previousState === UI.state && previousSettings === settings && active === inBattle) return;
    previousState = UI.state;
    previousSettings = settings;
    inBattle = active;
    updateRadarVisibility();
    updatePanel();
    draw();
    updateWireframe();
  }
  requestAnimationFrame(tick);
})();
