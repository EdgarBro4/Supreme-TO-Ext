/* SupremeTanki — clickable ESP GUI + radar + tank wireframes.
 * Injected by bot_play.py via CDP.
 * Bridge with Python: window.__tankiUI.state <- bot writes tank positions & team tags.
 */
(() => {
  if (window.__tankiUI?.version===15 && document.getElementById('tanki-ui-panel')) return;
  window.__tankiUI?.dispose?.();
  document.getElementById('tanki-ui-root')?.remove();
  document.getElementById('tanki-ui-style')?.remove();
  const UI = window.__tankiUI = {
    installed: true,
    version: 15,
    state: null,
    map: null,
    cmd: null,
    lastState: 0,
  };

  const SETTINGS_KEY = 'supremetanki-settings';
  const SETTINGS = { radar: true, wireframe: true, labels: true, ignoreTeammates: true,
    visibility:true, crosshair:true, arrows:true, crystal: true, gold: true, unknownDrop: true, size: 220, opacity: 100,
    fov:40, distance:65, railgun:false, cone:12 };
  const limits = {size:[120,400], opacity:[20,100],fov:[5,150],distance:[5,150],cone:[1,60]};
  const dropsEnabled = () => SETTINGS.crystal || SETTINGS.gold || SETTINGS.unknownDrop;
  let revision = 0;
  let inBattle = false;
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    for (const key of Object.keys(SETTINGS)) {
      if (key in limits) {
        if(Number.isFinite(saved?.[key])) SETTINGS[key]=Math.max(limits[key][0],Math.min(limits[key][1],saved[key]));
      } else if (typeof saved?.[key] === 'boolean') SETTINGS[key] = saved[key];
      else if (['crystal','gold','unknownDrop'].includes(key) && saved?.drops===false) SETTINGS[key]=false;
    }
  } catch (e) {}
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(SETTINGS)); } catch (e) {}
  }

  const CSS = `
  #tanki-ui-root { position: fixed; inset: 0; z-index: 2147483000;
    pointer-events: none; font-family: "Segoe UI", Roboto, Arial, sans-serif; }
  #tanki-ui-panel { position: absolute; right: 10px; top: 118px; width: min(252px, calc(100vw - 30px));
    z-index: 2; max-height: calc(100vh - 28px); overflow-y: auto; overscroll-behavior: contain;
    background: rgba(24,8,10,.88); border: 1px solid #b83232; border-radius: 8px;
    color: #f6e2e2; font-size: 12px; line-height: 1.45; padding: 10px 12px;
    pointer-events: auto; box-shadow: 0 4px 18px rgba(0,0,0,.55); }
  #tanki-ui-panel .tu-title { font-weight: 800; letter-spacing: 1px;
    color: #ff6b6b; font-size: 13px; display: flex; justify-content: space-between;
    align-items: center; cursor: move; user-select: none; touch-action: none;
    text-shadow: 0 0 8px rgba(255,40,40,.45); }
  .tu-sep { height: 1px; background: rgba(184,50,50,.45); margin: 7px 0; }
  #tanki-ui-panel [hidden] {display:none!important}
  #tanki-ui-panel .tu-tabs {display:flex;gap:5px;margin:9px 0 11px}
  #tanki-ui-panel .tu-tabs svg {display:block;margin:0 auto 3px;width:17px;height:17px;
    fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
  #tanki-ui-panel .tu-tabs button[data-page] {min-width:0;padding:6px 2px}
  #tanki-ui-panel .tu-tabs button:hover {border-color:#ff6569}
  #tu-target-wire {filter:drop-shadow(0 0 3px #ffba00);stroke-width:2.5}
  #tanki-ui-panel .tu-tabs button,#tu-reset {flex:1;padding:6px 4px;cursor:pointer;
    font:600 11px "Segoe UI",sans-serif;color:#f2c5c5;border:1px solid #723335;
    background:#301518;border-radius:4px}
  #tanki-ui-panel .tu-tabs button[aria-pressed=true] {color:white;background:#ac252c;border-color:#ff5959}
  #tanki-ui-panel .tu-page {min-height:195px}
  #tanki-ui-panel label {display:grid;grid-template-columns:62px 1fr 45px;align-items:center;gap:4px;margin:7px 0}
  #tanki-ui-panel input[type=range] {width:100%;accent-color:#f34145;cursor:pointer;pointer-events:auto}
  #tanki-ui-panel output {text-align:right;font-variant-numeric:tabular-nums}
  #tu-reset {width:100%}
  #tanki-ui-panel .tu-note {font-size:11px;color:#dfb5b5;margin:6px 0}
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
  #tanki-ui-map-wrap { position: absolute; left: 14px; bottom: 90px; width: 220px; }
  #tanki-ui-map-drag { height: 20px; display: flex; align-items: center; justify-content: center;
    background: rgba(24,8,10,.92); border: 1px solid #b83232; border-bottom: none;
    border-radius: 8px 8px 0 0; color: #ff6b6b; font-size: 10px; font-weight: 800;
    letter-spacing: .8px; cursor: move; user-select: none; touch-action: none;
    pointer-events: auto; }
  #tanki-ui-map { display: block; width: 100%; height: auto; aspect-ratio:1; box-sizing:border-box;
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
  style.id = 'tanki-ui-style';
  style.textContent = CSS;
  document.documentElement.appendChild(style);

  const root = document.createElement('div');
  root.id = 'tanki-ui-root';
  root.innerHTML = `
    <svg id="tanki-ui-wire" aria-hidden="true">
      <path id="tu-rail-cone" stroke="#ffdc63" stroke-opacity=".85" fill="#ffcd41" fill-opacity=".075" stroke-width="1.2"/>
      <path id="tu-enemy-wire" stroke="#ff3838"/>
      <path id="tu-visible-wire" stroke="#38ff77"/>
      <path id="tu-ally-wire" stroke="#509aff"/>
      <path id="tu-unknown-wire" stroke="#c3c8cf"/>
      <path id="tu-target-wire" stroke="#ffe72c"/>
      <path id="tu-directions" fill="#ff4848" stroke="#300609" stroke-width="2"/>
      <g id="tu-labels" text-anchor="middle" font-size="12" font-weight="700" stroke="#0b090c" stroke-width="3" paint-order="stroke"></g>
      <g id="tu-drops" stroke-width="2" stroke-linejoin="round"></g>
    </svg>
    <svg id="tu-crosshair" aria-hidden="true" width="100%" height="100%"
      style="position:absolute;inset:0;display:none;pointer-events:none" fill="none" stroke-linecap="round">
      <path id="tu-sight-shadow" stroke="#13090a" stroke-opacity=".7" stroke-width="3.5"/>
      <path id="tu-sight-line" stroke="#ff5252" stroke-width="1.8"/>
      <g id="tu-sight-ring" stroke="white" stroke-width="1.6" style="filter:drop-shadow(0 1px 1px black)">
        <circle r="8"/><path d="M-13 0h5M8 0h5M0 -13v5M0 8v5"/>
        <circle r="2" fill="#ff4545" stroke="none"/>
      </g>
    </svg>
    <div id="tanki-ui-watermark">Supreme<small>TANKI</small></div>
    <div id="tanki-ui-panel">
      <div class="tu-title">SUPREME TANKI</div>
      <div class="tu-tabs">
        <button data-page="aim" aria-pressed="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M1 12h6m10 0h6M12 1v6m0 10v6"/><circle cx="12" cy="12" r="1"/></svg>Aim</button>
        <button data-page="tanks" aria-pressed="false"><svg viewBox="0 0 24 24"><rect x="2" y="13" width="20" height="7" rx="3.5"/><path d="M5 13l2-6h7l2 6M14 8l8-4M7 16.5h.1m5 0h.1m5 0h.1"/></svg>Tanks</button>
        <button data-page="zones" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M2 11a10 9 0 0 1 20 0H2l7 6m13-6-7 6M8 11c0-12 8-12 8 0M9 17h6v5H9z"/></svg>Drops</button>
        <button data-page="map" aria-pressed="false"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><path d="M12 12l7-7"/><circle cx="8" cy="14" r="1"/></svg>Radar</button>
      </div>
      <div class="tu-page" id="tu-tanks" hidden>
      <button class="tu-toggle" data-setting="crosshair"><span>BARREL SIGHT LINE</span><span class="tu-val"></span></button>
      <button class="tu-toggle" data-setting="wireframe"><span>3D WIREFRAME</span><span class="tu-val"></span></button>
      <button class="tu-toggle" data-setting="visibility"><span>VISIBILITY CHECK</span><span class="tu-val"></span></button>
      <button class="tu-toggle" data-setting="labels"><span>TANK ID &amp; DISTANCE</span><span class="tu-val"></span></button>
      <button class="tu-toggle" data-setting="ignoreTeammates"><span>IGNORE TEAMMATES</span><span class="tu-val"></span></button>
      <div class="tu-note">Green: visible · Red: blocked · Gray: unconfirmed</div>
      </div>
      <div class="tu-page" id="tu-aim">
        <button class="tu-toggle" data-setting="aim"><span>AUTO AIM</span><span class="tu-val"></span></button>
        <button class="tu-toggle" data-setting="trigger"><span>TRIGGER BOT</span><span class="tu-val"></span></button>
        <button class="tu-toggle" data-setting="railgun"><span>RAILGUN MODE</span><span class="tu-val"></span></button>
        <label>FOV<input type="range" min="5" max="150" step="5" data-range="fov"><output></output></label>
        <label hidden>Cone<input type="range" min="1" max="60" step="1" data-range="cone"><output></output></label>
        <label>Distance<input type="range" min="5" max="150" step="5" data-range="distance"><output></output></label>
        <div class="tu-note" id="tu-aim-status">Off</div>
        <div class="tu-note">Z/X turn the turret. Space fires. F8 disables both.</div>
      </div>
      <div class="tu-page" id="tu-zones" hidden>
        <button class="tu-toggle" data-setting="crystal"><span style="color:#55eaff">CRYSTAL</span><span class="tu-val"></span></button>
        <button class="tu-toggle" data-setting="gold"><span style="color:#ffcb38">GOLD</span><span class="tu-val"></span></button>
        <button class="tu-toggle" data-setting="unknownDrop"><span>UNIDENTIFIED DROPS</span><span class="tu-val"></span></button>
        <div class="tu-note">Squares mark estimated landing areas.</div>
      </div>
      <div class="tu-page" id="tu-map" hidden>
        <button class="tu-toggle" data-setting="radar"><span>RADAR</span><span class="tu-val"></span></button>
        <button class="tu-toggle" data-setting="arrows"><span>OFF-SCREEN ENEMIES</span><span class="tu-val"></span></button>
        <label>Size<input type="range" min="120" max="400" step="10" data-range="size"><output></output></label>
        <label>Opacity<input type="range" min="20" max="100" step="5" data-range="opacity"><output></output></label>
        <button id="tu-reset">Reset radar position</button>
        <div class="tu-note">Radar appears during battles.</div>
      </div>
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
  function fit(el) {
    if (!el.offsetWidth) return;
    const r=el.getBoundingClientRect();
    if(r.left<0 || r.right>innerWidth) {
      el.style.left=Math.max(0,Math.min(innerWidth-r.width,r.left))+'px';
      el.style.right='auto';
    }
    if(r.top<0 || r.bottom>innerHeight){
      el.style.top=Math.max(0,Math.min(innerHeight-r.height,r.top))+'px';
      el.style.bottom='auto';
    }
  }
  const fitWindows=()=>{fit(panel);fit(mapWrap);};
  panel.querySelectorAll('[data-page]').forEach(button=>button.onclick=()=>{
    panel.querySelectorAll('[data-page]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    panel.querySelectorAll('.tu-page').forEach(p=>p.hidden=p.id!=='tu-'+button.dataset.page);
    fit(panel);
  });
  panel.querySelectorAll('[data-range]').forEach(input=>{
    input.oninput=()=>{
      SETTINGS[input.dataset.range]=input.valueAsNumber;
      saveSettings();applySettings();
    };
  });
  $('tu-reset').onclick=()=>{
    try { localStorage.removeItem('supremetanki-map-pos'); } catch {}
    for(const key of ['left','right','top','bottom']) mapWrap.style.removeProperty(key);
    fit(mapWrap);
  };

  // --- settings toggles ---
  let _radarShown = null;
  function updateCrosshair(clusters,active,H){
    const mark=$('tu-crosshair');
    const me=clusters[0],gun=me?.turret;
    const hide=()=>{mark.style.display='none';};
    if(!SETTINGS.crosshair || !active || !me?.hasHull || !me.sn || me.sy<H*.55 ||
       !gun?.matrix || !gun.axis || !gun.bounds) return hide();
    const rect=window.__tankFilter?.canvas?.getBoundingClientRect();
    if(!rect?.width || !rect.height) return hide();
    // Local +Y follows the rendered turret, including its pitch on slopes.
    const {min,max}=gun.bounds;
    const z=(min[2]+max[2])/2;
    const point=y=>projectFloor(gun.matrix,[0,y,z],rect);
    const start=point(max[1]);
    if(!start) return hide();
    let range=SETTINGS.distance*100, best=Infinity;
    for(const t of clusters.slice(1)){
      if(!t.seen || !t.hasHull || !t.sn || t.th==='ally' || (SETTINGS.ignoreTeammates && t.th!=='enemy')) continue;
      const delta=t.origin.map((v,i)=>v-gun.mwm[i]);
      const along=delta.reduce((sum,v,i)=>sum+v*gun.axis[i],0);
      if(along<=max[1] || along>SETTINGS.distance*100) continue;
      const miss=Math.hypot(...delta.map((v,i)=>v-along*gun.axis[i]));
      if(miss>300+along*.12) continue;
      const score=t.track!=null && t.track===lock ? -1 : miss/along;
      if(score<best){range=along;best=score;}
    }
    // Clip the projected ray to the viewport when the turret turns sideways.
    let end=point(range);
    if(!end){
      let lo=max[1],hi=range;
      for(let i=0;i<12;i++){
        const mid=(lo+hi)/2;
        if(point(mid)) lo=mid; else hi=mid;
      }
      end=point(lo);
    }
    if(!end || ![...start,...end].every(Number.isFinite)) return hide();
    const dx=end[0]-start[0],dy=end[1]-start[1];
    const scale=Math.min(1,dx>0?(innerWidth-15-start[0])/dx:dx<0?(15-start[0])/dx:1,
      dy>0?(innerHeight-15-start[1])/dy:dy<0?(15-start[1])/dy:1);
    if(scale<=0 || Math.hypot(dx,dy)*scale<3) return hide();
    const x=start[0]+dx*scale,y=start[1]+dy*scale;
    const path=`M${start}L${x},${y}`;
    $('tu-sight-shadow').setAttribute('d',path);
    $('tu-sight-line').setAttribute('d',path);
    $('tu-sight-ring').setAttribute('transform',`translate(${x} ${y})`);
    mark.style.display='block';
  }
  function updateRadarVisibility() {
    const show = !!SETTINGS.radar && inBattle;
    if (show !== _radarShown) {
      _radarShown = show;
      mapWrap.style.display = show ? '' : 'none';
      if(show) fit(mapWrap);
    }
  }
  function applySettings() {
    revision++;
    mapWrap.style.width=`min(${SETTINGS.size}px, 98vw, calc(100vh - 28px))`;
    mapWrap.style.opacity=SETTINGS.opacity/100;
    panel.querySelectorAll('[data-range]').forEach(input=>{
      const key=input.dataset.range;
      input.value=SETTINGS[key];
      if(key==='fov' || key==='cone') input.parentElement.hidden=(key==='cone')!==SETTINGS.railgun;
      input.nextElementSibling.textContent=input.value+({size:' px',opacity:'%',fov:'°',cone:'°',distance:' m'})[key];
    });
    updateRadarVisibility();fit(mapWrap);
    $('tanki-ui-wire').style.display = SETTINGS.arrows || SETTINGS.railgun || SETTINGS.wireframe || SETTINGS.labels || dropsEnabled() || assist.aim || assist.trigger ? '' : 'none';
    if(!SETTINGS.railgun) $('tu-rail-cone').removeAttribute('d');
    if(!SETTINGS.crosshair) $('tu-crosshair').style.display='none';
    fit(panel);
    if (!dropsEnabled()) $('tu-drops').replaceChildren();
    panel.querySelectorAll('.tu-toggle').forEach(btn => {
      if(btn.dataset.setting in assist) return;
      const on = !!SETTINGS[btn.dataset.setting];
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed',String(on));
      btn.querySelector('.tu-val').textContent = on ? 'ON' : 'OFF';
    });
  }
  // Input permissions are session-only and never restored from storage.
  const assist={aim:false,trigger:false};
  let lock=null, nextShot=0, confirmation=null, lastTurn=-Infinity;
  function showAssist(){
    for(const key of Object.keys(assist)){
      const btn=panel.querySelector(`[data-setting="${key}"]`);
      btn.classList.toggle('on',assist[key]);
      btn.setAttribute('aria-pressed',String(assist[key]));
      btn.querySelector('.tu-val').textContent=assist[key]?'ON':'OFF';
    }
    $('tu-aim-status').textContent=assist.aim||assist.trigger?'Waiting for target':
      SETTINGS.railgun?'Guide only · Turn on Auto Aim to steer':'Off';
    lock=null;confirmation=null;revision++;
    if(!assist.trigger) detachProbe();
    $('tu-target-wire').setAttribute('d','');
    if(assist.aim || assist.trigger) $('tanki-ui-wire').style.display='';
  }
  function drawCone(origin,yaw,half,range){
    const basis=aimBasis, canvas=window.__tankFilter?.canvas;
    if(!basis || !canvas) return;
    const rect=canvas.getBoundingClientRect(),m=basis.mwmFull;
    const points=[projectFloor(basis.mvpFull,mapPoint(m,origin),rect)];
    for(let i=0;i<=16;i++){
      const a=yaw+half*(i/8-1), forward=range*Math.cos(a);
      const tip=[origin[0]+range*Math.sin(a),origin[1]+forward*m[10],origin[2]-forward*m[9]];
      points.push(projectFloor(basis.mvpFull,mapPoint(m,tip),rect));
    }
    if(points.every(p=>p && p.every(Number.isFinite)))
      $('tu-rail-cone').setAttribute('d',`M${points.join('L')}Z`);
  }
  UI.assist=(clusters,W,H,active)=>{
    updateCrosshair(clusters,active,H);
    UI.turnMs=35;
    const enabled=assist.aim || assist.trigger;
    if(!enabled && !SETTINGS.railgun) return null;
    const me=clusters[0], status=$('tu-aim-status');
    const pause=reason=>{lock=null;confirmation=null;if(enabled) status.textContent=reason;return null;};
    if(SETTINGS.railgun) $('tu-rail-cone').removeAttribute('d');
    if(!active) return pause('Waiting for battle data');
    if(!me?.hasHull || !me.sn || me.sy<H*.55 || me.sy>H || Math.abs(me.sx-W/2)>W*.22)
      return pause('Waiting for your tank');
    if(!mapBasisForAim || !me.hull || !me.turret) return pause('Waiting for turret data');
    const up=mapBasisForAim;
    const forward=v=>v[1]*up[2]-v[2]*up[1];
    const height=v=>v[0]*up[0]+v[1]*up[1]+v[2]*up[2];
    const axis=me.turret.axis;
    const origin=me.turret.mwm;
    const yaw=axis?Math.atan2(axis[0],forward(axis)):0;
    const half=(SETTINGS.railgun?SETTINGS.cone:SETTINGS.fov)*Math.PI/360, range=SETTINGS.distance*100;
    if(SETTINGS.railgun){
      if(!axis?.every(Number.isFinite) || !Number.isFinite(yaw)) return pause('Waiting for turret direction');
      drawCone(origin,yaw,half,range);
    }
    if(!enabled) return null;
    if(!document.hasFocus() || document.hidden) return pause('Paused: focus the game');
    if(!document.pointerLockElement && panel.matches(':hover')) return pause('Paused: move the cursor off the panel');
    if(document.activeElement?.matches('input:not([type=range]),textarea,[contenteditable=true]'))
      return pause('Paused while typing');
    if(!clusters.some(c=>c.seen!=null)) return pause('Waiting for visibility data');
    const targets=[];
    for(const t of clusters.slice(1)){
      if(!t.seen || !t.hull || !t.sn || t.track==null || t.th!=='enemy' || t.observed!=='enemy' ||
          t.sx<=0 || t.sx>=W || t.sy<=0 || t.sy>=H) continue;
      const delta=t.origin.map((v,i)=>v-origin[i]);
      const distance=Math.hypot(...t.origin.map((v,i)=>v-me.origin[i]));
      const angle=Math.atan2(delta[0],forward(delta))-yaw;
      const offset=Math.atan2(Math.sin(angle),Math.cos(angle));
      if(Math.abs(offset)>half || distance>range) continue;
      const miss=Math.abs(Math.sin(offset))*Math.hypot(delta[0],forward(delta));
      const aligned=miss<(SETTINGS.railgun?Math.min(30,t.size[0]*.08):Math.min(65,t.size[0]*.17));
      const score=.65*Math.abs(offset)/half+.35*distance/range-
        (lock===t.track ? .06 : 0)-(aligned ? .1 : 0);
      targets.push({t,distance,offset,aligned,score});
    }
    targets.sort((a,b)=>a.score-b.score);
    if(!targets.length) return pause(SETTINGS.railgun?'No visible enemy in cone and range':'No visible enemy in FOV and range');
    const {t,distance,offset,aligned}=targets[0];
    if(lock!==t.track) confirmation=null;
    lock=t.track;
    const title=`#${lock} · ${Math.round(distance/100)} m`;
    const hold=reason=>{confirmation=null;status.textContent=title+' · '+reason;return null;};
    status.textContent=title+' · Aligned';
    const now=performance.now();
    if(!aligned){
      hold(assist.aim?'Aligning':'Turn on Auto Aim to steer');
      if(!assist.aim || now-lastTurn<70) return null;
      if(SETTINGS.railgun) UI.turnMs=Math.max(12,Math.min(35,Math.round(Math.abs(offset)*700)));
      lastTurn=now;
      return offset<0?'z':'x';
    }
    if(!assist.trigger || now<nextShot) return null;
    const floor=c=>height(c.origin)+c.hull.bounds.min[2];
    if(Math.abs(floor(t)-floor(me))>45) return hold('Different elevation');
    if(!axis || Math.abs(height(axis))*distance>70 || now-lastTurn<130) return hold('Turret settling');
    if(!t.hullSeen || Date.now()-t.readAt>145) return hold('Hull obscured');
    const matrix=lastFrame && mapBasis(lastFrame)?.mwmFull;
    if(!matrix || !t.pos) return hold('Waiting for geometry');
    const start=mapPoint(matrix,origin);
    start[2]+=45;
    const end=[...t.pos];end[2]=start[2];
    if(!clearPath(start,end,lock)) return hold(verdict?.id===lock && !verdict.clear ? 'Path blocked' : 'Checking cover');
    if(!confirmation || now-confirmation.at>250){
      confirmation={at:now,frame:t.readAt};
      return null;
    }
    if(confirmation.frame===t.readAt || now-confirmation.at<75) return null;
    confirmation=null;
    nextShot=now+350;
    return 'space';
  };
  panel.querySelectorAll('.tu-toggle').forEach(btn => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const key = btn.dataset.setting;
      if(key in assist){assist[key]=!assist[key];showAssist();return;}
      SETTINGS[key] = !SETTINGS[key];
      if(key==='railgun') showAssist();
      saveSettings();
      applySettings();
    });
  });
  applySettings();

  // Right Shift hides only the settings panel.
  function onKey(ev) {
    if(ev.code==='F8'){
      assist.aim=assist.trigger=false;
      showAssist();
      return;
    }
    if (ev.code === 'ShiftRight' || (ev.key === 'Shift' && ev.location === 2)) {
      ev.preventDefault();
      ev.stopPropagation();
      if (!ev.repeat) {panel.hidden = !panel.hidden;fit(panel);}
    }
  }
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize',fitWindows);
  UI.dispose = () => {
    detachProbe();
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize',fitWindows);
    root.remove();
    style.remove();
  };

  // --- draggable windows, positions remembered across reloads ---
  function makeDraggable(el, handle, key) {
    let dragging = false, ox = 0, oy = 0;
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      if (Array.isArray(saved) && saved.length === 2) {
        el.style.right = 'auto';
        el.style.left = Math.max(0, Math.min(innerWidth - el.offsetWidth, saved[0])) + 'px';
        el.style.bottom='auto';
        el.style.top = Math.max(0, Math.min(innerHeight - el.offsetHeight, saved[1])) + 'px';
      }
    } catch (e) {}
    handle.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault(); ev.stopPropagation();
      const r = el.getBoundingClientRect();
      el.style.right = 'auto';
      el.style.bottom = 'auto';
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
  fitWindows();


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

  // Read solid diamond centers independently of the camera's tank draw list.
  // Thin crosses and chevrons do not have a filled 5x5 core.
  let contacts=[], radarSample=null, contactTeam=null;
  function updateContacts(active,team,radar){
    if(!active || !radar?.dots?.length || performance.now()-radar.at>300 ||
       !['blue','red','dm'].includes(team)){
      contacts=[];radarSample=null;return;
    }
    if(radarSample===radar.at && contactTeam===team) return;
    radarSample=radar.at;contactTeam=team;
    const pixels=new Uint8Array(136*136), peaks=[];
    for(const [x,y,color] of radar.dots)
      pixels[(y+67.5)*136+x+67.5]=color==='red'?1:2;
    for(const [x,y,color] of radar.dots){
      if(Math.abs(x)>63 || Math.abs(y)>63 || x*x+y*y<10) continue;
      const index=(y+67.5)*136+x+67.5, value=pixels[index];
      let core=0,area=0;
      for(let j=-4;j<=4;j++) for(let i=-4;i<=4;i++){
        if(pixels[index+j*136+i]!==value) continue;
        area++;
        if(Math.abs(i)<=2 && Math.abs(j)<=2) core++;
      }
      if(core>=22 && area>=43) peaks.push({x,y,area,th:color===team?'ally':'enemy'});
    }
    contacts=[];
    for(const p of peaks.sort((a,b)=>b.area-a.area)){
      if(!contacts.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<8)) contacts.push(p);
    }
  }

  function drawDirections(){
    let path='';
    if(inBattle && SETTINGS.arrows){
      const w=innerWidth/2,h=innerHeight/2;
      const halfFov=aimBasis ? Math.atan2(1,Math.hypot(aimBasis.mvpFull[0],aimBasis.mvpFull[4],aimBasis.mvpFull[8])) : Math.PI/4;
      for(const p of contacts){
        if(p.th!=='enemy' || Math.abs(Math.atan2(p.x,-p.y))<halfFov) continue;
        const r=Math.hypot(p.x,p.y), dx=p.x/r,dy=p.y/r;
        const distance=Math.min((w-30)/Math.abs(dx),(h-36)/Math.abs(dy));
        const x=w+distance*dx,y=h+distance*dy;
        path+=`M${x+12*dx},${y+12*dy}L${x-9*dx-8*dy},${y-9*dy+8*dx}L${x-5*dx},${y-5*dy}L${x-9*dx+8*dy},${y-9*dy-8*dx}Z`;
      }
    }
    $('tu-directions').setAttribute('d',path);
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

    if (contacts.length || ['blue','red','dm'].includes(trackTeam)) {
      // Native radar is oriented to the view. Keep the player at center.
      ctx.strokeStyle='rgba(255,205,205,.24)';
      for(const radius of [W/6,W/3,W*.47]){
        ctx.beginPath();ctx.arc(W/2,H/2,radius,0,2*Math.PI);ctx.stroke();
      }
      for(const p of contacts){
        if(SETTINGS.ignoreTeammates && p.th==='ally') continue;
        ctx.fillStyle=p.th==='enemy'?'#ff4343':'#579fff';
        ctx.beginPath();ctx.arc(W/2+p.x*W/144,H/2+p.y*H/144,8,0,2*Math.PI);ctx.fill();
      }
      ctx.fillStyle='white';ctx.beginPath();ctx.moveTo(W/2,H/2-16);
      ctx.lineTo(W/2-10,H/2+11);ctx.lineTo(W/2+10,H/2+11);ctx.fill();
      return;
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
      if (e.rangeM == null) continue;
      if (!best || e.rangeM < best.rangeM) best = e;
    }
    nearestEl.textContent = best ? `#${best.id} · ${fmtDist(best.rangeM)}` : '—';
  }

  function updateWireframe() {
    const paths = ['', '', '', '', ''];
    const labels=document.createDocumentFragment();
    if ((SETTINGS.wireframe || SETTINGS.labels || lock!=null) && inBattle) {
      for (const e of visibleTanks(UI.state)) {
        const selected=lock!=null && e.id===lock && e.th==='enemy' && e.seen===true;
        if(SETTINGS.labels && e.boxes?.length){
          const points=e.boxes.flat();
          const tag=document.createElementNS('http://www.w3.org/2000/svg','text');
          const xs=points.map(p=>p[0]);
          tag.setAttribute('x',(Math.min(...xs)+Math.max(...xs))/2);
          tag.setAttribute('y',Math.max(14,Math.min(...points.map(p=>p[1]))-6));
          tag.setAttribute('fill',selected?'#ffe72c':e.th==='ally'?'#87bbff':e.th==='enemy'?'#ff7676':'#e3e5eb');
          tag.textContent=[e.id!=null?`#${e.id}`:'',Number.isFinite(e.rangeM)?fmtDist(e.rangeM):''].filter(Boolean).join(' · ');
          labels.appendChild(tag);
        }
        if(!SETTINGS.wireframe && !selected) continue;
        for (const p of e.boxes || []) {
          if (p.length !== 8) continue;
          const index=selected ? 4 : SETTINGS.visibility ? (e.seen==null?2:e.seen?3:0)
            : e.th === 'ally' ? 1 : e.th === 'enemy' ? 0 : 2;
          paths[index] +=
            `M${p[0]}L${p[1]} ${p[3]} ${p[2]}Z M${p[4]}L${p[5]} ${p[7]} ${p[6]}Z` +
            `M${p[0]}L${p[4]}M${p[1]}L${p[5]}M${p[2]}L${p[6]}M${p[3]}L${p[7]}`;
        }
      }
    }
    enemyWire.setAttribute('d', paths[0]);
    $('tu-visible-wire').setAttribute('d',paths[3]);
    $('tu-target-wire').setAttribute('d',paths[4]);
    $('tu-labels').replaceChildren(labels);
    allyWire.setAttribute('d', paths[1]);
    $('tu-unknown-wire').setAttribute('d', paths[2]);
  }

  // Parachutes share a mesh across supplies. Estimate the crate type from
  // the suspended box, then project its footprint onto the player's ground plane.
  const dropLayer = $('tu-drops');
  const tile = document.createElement('canvas');
  tile.width = tile.height = 24;
  const sample = tile.getContext('2d', {willReadFrequently:true});
  let nextDropScan = 0, tracked = [], lastDropFrame, lastFloor=null, lastProjection=0;
  const DROP_GAP=1800;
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
  // Test the firing corridor against the scene's depth buffer before it is
  // discarded. Each query covers one point. No color or depth writes.
  let probe=null, pending=null, verdict=null;
  showAssist();
  function detachProbe(){
    if(!probe) return;
    const {gl,program,vao,restore,queries}=probe;
    restore();
    for(const q of queries) gl.deleteQuery(q);
    gl.deleteVertexArray(vao);
    gl.deleteProgram(program);
    probe=pending=verdict=null;
  }
  function installProbe(gl){
    const program=gl.createProgram();
    for(const [type,src] of [
      [gl.VERTEX_SHADER,'#version 300 es\nuniform vec4 point;void main(){gl_Position=point;gl_PointSize=1.0;}'],
      [gl.FRAGMENT_SHADER,'#version 300 es\nprecision highp float;out vec4 color;void main(){color=vec4(0.0);}']
    ]){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,src);gl.compileShader(shader);
      gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);return;}
    const point=gl.getUniformLocation(program,'point'),vao=gl.createVertexArray();
    const draw=gl.drawArrays,bind=gl.bindFramebuffer,clear=gl.clear;
    const queries=[],mode=gl.ANY_SAMPLES_PASSED;
    const inspect=()=>{
      if(!pending || queries.length || gl.isContextLost()) return;
      const frame=window.__tankFilter?.v3?.cur;
      if(!frame?.tankDraws.length || gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)) return;
      const basis=mapBasis(frame);
      if(!basis || gl.getQuery(mode,gl.CURRENT_QUERY) ||
         gl.getQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE,gl.CURRENT_QUERY) ||
         gl.getParameter(gl.TRANSFORM_FEEDBACK_ACTIVE) || !gl.getParameter(gl.DEPTH_BITS)) return;
      const job=pending;pending=null;
      const m=basis.mvpFull, clips=[];
      const n=Math.min(28,Math.ceil((job.length-620)/170)+1);
      if(n<2) return;
      for(let i=0;i<n;i++){
        const a=(330+(job.length-620)*i/(n-1))/job.length;
        const [x,y,z]=job.start.map((v,k)=>v+(job.end[k]-v)*a);
        const clip=[0,1,2,3].map(k=>m[k]*x+m[4+k]*y+m[8+k]*z+m[12+k]);
        if(!(clip[3]>0) || !clip.slice(0,3).every(v=>Math.abs(v)<clip[3])) return;
        clips.push(clip);
      }
      const oldProgram=gl.getParameter(gl.CURRENT_PROGRAM),oldVao=gl.getParameter(gl.VERTEX_ARRAY_BINDING);
      const mask=gl.getParameter(gl.COLOR_WRITEMASK),depth=gl.getParameter(gl.DEPTH_WRITEMASK);
      const func=gl.getParameter(gl.DEPTH_FUNC),test=gl.isEnabled(gl.DEPTH_TEST);
      try{
        gl.useProgram(program);gl.bindVertexArray(vao);
        gl.colorMask(false,false,false,false);gl.depthMask(false);
        gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
        for(const clip of clips){
          const q=gl.createQuery();if(!q) break;
          queries.push(q);gl.uniform4fv(point,clip);
          gl.beginQuery(mode,q);
          try{draw.call(gl,gl.POINTS,0,1);}finally{gl.endQuery(mode);}
        }
      } finally {
        gl.useProgram(oldProgram);gl.bindVertexArray(oldVao);
        gl.colorMask(...mask);gl.depthMask(depth);gl.depthFunc(func);
        if(!test) gl.disable(gl.DEPTH_TEST);
      }
      const collect=()=>{
        if(probe?.queries!==queries || gl.isContextLost()) return;
        const ready=queries.every(q=>gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE));
        if(!ready && performance.now()-job.at<140){requestAnimationFrame(collect);return;}
        job.clear=ready && queries.length===n && queries.every(q=>gl.getQueryParameter(q,gl.QUERY_RESULT));
        verdict=job;
        for(const q of queries.splice(0)) gl.deleteQuery(q);
      };
      requestAnimationFrame(collect);
    };
    function switchBuffer(target,fb){
      if(pending && fb && target!==gl.READ_FRAMEBUFFER) try{inspect();}catch{verdict=null;}
      return bind.call(this,target,fb);
    }
    function clearBuffer(mask){
      if(pending && mask&gl.DEPTH_BUFFER_BIT) try{inspect();}catch{verdict=null;}
      return clear.call(this,mask);
    }
    gl.bindFramebuffer=switchBuffer;gl.clear=clearBuffer;
    probe={gl,program,vao,queries,restore(){
      if(gl.bindFramebuffer===switchBuffer) delete gl.bindFramebuffer;
      if(gl.clear===clearBuffer) delete gl.clear;
    }};
  }
  function clearPath(start,end,id){
    const gl=window.__tankFilter?.canvas?.getContext('webgl2');
    if(!gl || gl.isContextLost()) return false;
    if(probe && probe.gl!==gl) detachProbe();
    if(!probe) installProbe(gl);
    if(!probe) return false;
    const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
    const at=performance.now();
    if(!probe.queries.length) pending={start,end,id,at,length:dist(start,end)};
    return verdict?.clear && verdict.id===id && at-verdict.at<140 &&
      dist(start,verdict.start)<65 && dist(end,verdict.end)<65;
  }
  // Track in map coordinates so camera motion cannot reassign a nearby tank.
  // The renderer supplies no player IDs. Never draw a remembered position.
  let tracks=[], nextID=1, trackTeam=null, lastFrame=null, mapBasisForAim=null, aimBasis=null;
  UI.classifiesTeams=true;
  UI.radarView=frame=>mapBasis(frame)?.mwmFull;
  UI.trackTanks = (frame, clusters, active, team) => {
    for(const c of clusters) c.th=c.observed=team==='dm'?'enemy':null;
    const source=window.__tankFilter;
    updateContacts(active,team,source?.v3?.radar);
    if(source) source.visibility=active && (SETTINGS.visibility || assist.aim || assist.trigger);
    if (!active || (team && trackTeam && team!==trackTeam)) {
      tracks=[]; nextID=1; trackTeam=null; lastFrame=null;
    }
    if (!active || !frame) {aimBasis=mapBasisForAim=null;return;}
    if (team) trackTeam=team;
    const basis=mapBasis(frame);
    aimBasis=basis;
    mapBasisForAim=basis?.mwmFull.slice(8,11);
    if (!basis) return;
    const sampleFrame=source?.visFrame;
    if(source?.visibility && sampleFrame && Date.now()-sampleFrame.t<230){
      const prev=mapBasis(sampleFrame);
      if(prev){
        const hulls=clusters.filter(c=>c.hasHull).map(c=>({c,pos:mapPoint(basis.mwmFull,c.origin)}));
        for(const d of sampleFrame.tankDraws){
          if(d.seen==null || !d.mwm) continue;
          const pos=mapPoint(prev.mwmFull,d.mwm);
          let closest=null,dist=240;
          for(const h of hulls){
            const delta=Math.hypot(...pos.map((v,i)=>v-h.pos[i]));
            if(delta<dist){dist=delta;closest=h.c;}
          }
          if(closest){
            closest.seen=!!closest.seen || d.seen;
            const bounds=d.localBounds;
            if(d.seen && bounds && closest.size.every((v,i)=>Math.abs(bounds.max[i]-bounds.min[i]-v)<12)){
              closest.hullSeen=true;closest.readAt=sampleFrame.t;
            }
          }
        }
      }
    }
    const now=frame.t;
    tracks=tracks.filter(t=>now-t.time<15000);
    const candidates=clusters.slice(1).filter(c=>c.size);
    const radar=source?.v3?.radar;
    const sampleTime=radar?.at;
    const validTeam=team==='blue' || team==='red';
    const fresh=validTeam && sampleTime>0 && performance.now()-sampleTime<220;
    // Match in the orientation of the sampled HUD, even if the turret
    // has since rotated. Only solid radar icons are team evidence.
    const m=basis.mwmFull;
    const view=radar?.view || m;
    const me=clusters[0];
    const anchored=me?.hasHull && me.sn && me.origin[2]<0 &&
      Math.hypot(me.origin[0],me.origin[1]+300,me.origin[2]+850)<1100;
    const mePos=anchored && mapPoint(m,me.origin);
    for(const c of candidates) {
      c.pos=mapPoint(m,c.origin);
      if(!anchored) continue;
      const x=c.pos[0]-mePos[0],y=c.pos[1]-mePos[1];
      c.rx=(x*view[0]+y*view[4])*.0072;
      c.ry=(x*(view[2]*view[9]-view[1]*view[10])+y*(view[6]*view[9]-view[5]*view[10]))*.0072;
    }
    for(const c of candidates) {
      if(!fresh || !anchored) break;
      const px=c.rx,py=c.ry;
      if(Math.hypot(px,py)>65) continue;
      let ally=Infinity,enemy=Infinity;
      for(const dot of contacts){
        const d=Math.hypot(dot.x-px,dot.y-py);
        if(dot.th==='ally') ally=Math.min(ally,d);
        else enemy=Math.min(enemy,d);
      }
      const overlap=candidates.some(o=>o!==c && Math.hypot(o.rx-px,o.ry-py)<4);
      c.ambiguous=overlap || ally<5;
      if(ally<4.5 && ally+1<enemy) c.th=c.observed='ally';
      else if(enemy<5 && enemy+2<ally && !overlap) c.th=c.observed='enemy';
    }
    const pairs=[];
    for(const c of candidates){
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
        t={id:nextID++,size:c.size,pos:c.pos,time:now,velocity:[0,0,0],allyUntil:0,hits:0};
        tracks.push(t);
      }
      const dt=(now-t.time)/1000;
      if(dt>.3) t.velocity=[0,0,0];
      else if(dt>.005) t.velocity=c.pos.map((v,i)=>.5*t.velocity[i]+.5*(v-t.pos[i])/dt);
      t.time=now; t.pos=c.pos;
      // Repeated animation frames can use the very same radar image.
      // A short display-only grace period bridges camera motion. The input
      // checks still require a current enemy observation.
      if(team==='dm') c.th='enemy';
      else if(c.th==='ally'){
        t.allyUntil=now+1500;
        t.confirmedUntil=0;
        t.hits=0;
      } else if(now<t.allyUntil || !validTeam || !anchored){
        t.confirmedUntil=0;
        t.hits=0;
        c.th=null;
      } else if(c.th!=='enemy'){
        if(dt<.35 && now<t.confirmedUntil && (!c.ambiguous || now-t.lastEnemy<650)) c.th='enemy';
        else {t.hits=0;t.confirmedUntil=0;}
      } else {
        if(dt>.35 || (sampleTime-t.sample>260 && !(now<t.confirmedUntil))) t.hits=0;
        if(t.sample!==sampleTime){
          t.sample=sampleTime;
          t.hits=Math.min(2,(t.hits||0)+1);
        }
        if(t.hits<2) c.th=null;
        else {t.lastEnemy=now;t.confirmedUntil=now+3500;}
      }
      c.track=t.id;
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
    if (!inBattle || !dropsEnabled()) {
      if (dropLayer.childElementCount) dropLayer.replaceChildren();
      tracked=[];lastDropFrame=null;lastFloor=null;
      return;
    }
    const source=window.__tankFilter, game=source?.canvas;
    const frames=source?.v3?.frames || [];
    const recent=frames.slice().reverse().filter(f=>Date.now()-f.t<=250);
    let frame=recent.find(f=>f.tankDraws?.some(d=>!d.fb && d.mwm));
    if(!frame && tracked.length) frame=recent.find(f=>mapBasis(f));
    if(!game || !frame || Date.now()-frame.t>250) {
      if(now-lastProjection>350) dropLayer.replaceChildren();
      return;
    }
    if(frame===lastDropFrame) return;
    lastDropFrame=frame;
    const checkColor=now>=nextDropScan;
    if(checkColor) nextDropScan=now+100;
    const basis=mapBasis(frame);
    const draws=(frame.tankDraws||[]).filter(d=>!d.fb && d.mwm && d.localBounds?.min && d.mvpFull);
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
    if(!self && !(basis && lastFloor!==null)){
      if(now-lastProjection>350) dropLayer.replaceChildren();
      return;
    }
    lastProjection=now;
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
    // Match visible parachutes before less reliable crate-only candidates.
    candidates.sort((a,b)=>Number(!!b.chute)-Number(!!a.chute));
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
        if(used.has(t) || now-t.last>DROP_GAP) continue;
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
      if(t.anchor && !used.has(t) && now-t.last<DROP_GAP && (t.airborne || t.hits>=2)) result.push(t);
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
      if(!SETTINGS[label==='DROP'?'unknownDrop':label.toLowerCase()]) continue;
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
    const settings = revision;
    if (previousState !== UI.state) UI.lastState = performance.now();
    const active = !!UI.state?.inBattle && performance.now() - UI.lastState < 1500;
    if(previousSettings!==settings) lastDropFrame=null;
    if(active!==inBattle) nextDropScan=0;
    const changed=active!==inBattle;
    if(changed && !active) $('tu-rail-cone').removeAttribute('d');
    inBattle=active;
    scanDrops(performance.now());
    if (previousState === UI.state && previousSettings === settings && !changed) return;
    previousState = UI.state;
    previousSettings = settings;
    inBattle = active;
    if(!active) $('tu-crosshair').style.display='none';
    updateRadarVisibility();
    updatePanel();
    drawDirections();
    draw();
    updateWireframe();
  }
  requestAnimationFrame(tick);
})();
