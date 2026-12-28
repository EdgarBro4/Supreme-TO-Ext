#!/usr/bin/env python3
import time, math, argparse, base64, io, heapq, random, json, os
from cdp import get_tanki
try:
    from PIL import Image
except Exception:
    Image = None

CONTROL_ENABLED = True

JS_STATE = r"""
(() => {
  const S = window.__tankFilter;
  const V = S?.v3;
  const canvas = S?.canvas;
  const W = canvas?.width || 1280, H = canvas?.height || 911;
  const cW = canvas?.clientWidth || W, cH = canvas?.clientHeight || H;
  const text = document.body?.innerText || '';
  const ended = /ПОБЕД|ПОРАЖЕНИ|НИЧЬЯ|DRAW|VICTORY|DEFEAT/i.test(text);
  const inBattle = /FPS\s*:?\s*\d+/.test(text) && /Ping\s*:?\s*\d+/.test(text);
  function getTeamInfo() {
    const rows = (sel) => { const c = document.querySelector(sel); if(!c) return []; return [...c.querySelectorAll('tr')].map(r=>((r.innerText||'').trim().split('\n')[0]||'').trim()).filter(n=>n&&n!=='ИМЯ'); };
    const blue=rows('.BattleTabStatisticComponentStyle-blueTeamTableContainer');
    const red=rows('.BattleTabStatisticComponentStyle-redTeamTableContainer');
    const dm=rows('.BattleTabStatisticComponentStyle-dmTableContainer');
    const nick=(text.match(/UID:\s*(\S+)/)||[])[1]||'';
    let myTeam = dm.includes(nick)?'dm':(blue.includes(nick)?'blue':(red.includes(nick)?'red':null));
    const info = {myTeam,blue,red,dm,mode: dm.length? 'dm' : (blue.length||red.length? 'tdm':'unknown'), t: Date.now()};
    if (!inBattle || ended) delete window.__tankTeam;
    else if (myTeam) window.__tankTeam = info;
    return window.__tankTeam || info;
  }
  const team = getTeamInfo();
  if (!V) return {err:'no v3', ended, inBattle, W,H,cW,cH, team};
  // Sample only the native radar before WebGL discards the rendered frame.
  // The radar keeps scaling with height below 16:9. Only wide viewports
  // add a horizontal inset; a narrow viewport never has a negative inset.
  const hudScale=cH/932;
  const radarX=Math.max(0,(cW-cH*16/9)/2)+85*hudScale, radarY=151*hudScale;
  const radar=V.radar ??= {pending:false,at:0,dots:[]};
  if (radar.width!==W || radar.height!==H || !inBattle) {
    radar.width=W; radar.height=H; radar.at=0; radar.dots=[]; radar.view=null;
  }
  if (canvas && inBattle && !radar.pending && performance.now()-radar.at>75) {
    radar.pending=true;
    requestAnimationFrame(()=>{
      try {
        if (!radar.ctx) {
          const tile=document.createElement('canvas');
          tile.width=tile.height=136;
          radar.ctx=tile.getContext('2d',{willReadFrequently:true});
        }
        const ctx=radar.ctx, sx=W/cW, sy=H/cH;
        ctx.drawImage(canvas,(radarX-68*hudScale)*sx,(radarY-68*hudScale)*sy,
                      136*hudScale*sx,136*hudScale*sy,0,0,136,136);
        const p=ctx.getImageData(0,0,136,136).data, dots=[];
        for(let i=0;i<p.length;i+=4){
          const r=p[i],g=p[i+1],b=p[i+2];
          const blue=r<75 && g>164 && g<205 && b>232;
          const red=r>230 && Math.abs(g-102)<18 && Math.abs(b-102)<18;
          if(!blue && !red) continue;
          const x=(i/4)%136-67.5,y=Math.floor(i/544)-67.5;
          if(x*x+y*y<=68*68) dots.push([x,y,blue?'blue':'red']);
        }
        radar.dots=dots;
        const view=V.frames.slice().reverse().find(f=>f.tankDraws?.some(d=>!d.fb && d.mwm));
        radar.view=view && window.__tankiUI?.radarView?.(view);
      } catch { radar.dots=[]; }
      finally { radar.pending=false; radar.at=performance.now(); }
    });
  }
  function teamHint(c,me) {
    if(team.myTeam==='dm') return 'enemy';
    if(!['blue','red'].includes(team.myTeam)||performance.now()-radar.at>300) return null;
    const [x,y,z]=c.origin.map((v,i)=>v-me.origin[i]);
    const px=x*.0072, py=(z*.964-y*.267)*.0072;
    if(Math.hypot(px,py)>69) return null;
    let ally=Infinity,enemy=Infinity,a=0,e=0;
    for(const [u,v,color] of radar.dots){
      const d=(u-px)**2+(v-py)**2;
      if(d>36) continue;
      if(color===team.myTeam){a++;ally=Math.min(ally,d);}
      else {e++;enemy=Math.min(enemy,d);}
    }
    if(a>=4 && ally<=enemy+2) return 'ally';
    if(a<2 && e>=5 && enemy+2<ally) return 'enemy';
    return null;
  }
  function toScreen(mvp){ if(!mvp) return null; const [x,y,z,w]=mvp; if(!w||w<=1e-6) return null; const nx=x/w, ny=y/w; if(nx<-1.6||nx>1.6||ny<-1.6||ny>1.6) return null; return [(nx*0.5+0.5)*W,(1-(ny*0.5+0.5))*H,w]; }
  function hullH(m){ if(!m||m.length<16) return null; let fx=m[0], fy=m[1]; if(Math.abs(fx)+Math.abs(fy)<1e-6){fx=m[4];fy=m[5];} if(Math.abs(fx)+Math.abs(fy)<1e-6) return null; return Math.atan2(fy,fx); }
  // Use only the freshest main-camera frame. Shadow-map passes render tanks
  // into offscreen framebuffers with the light camera; mixing them in put
  // ghost markers on the player's own tank.
  const frames = V.frames || [];
  const anyTagged = frames.some(f => (f.tankDraws||[]).some(d => d.fb !== undefined));
  let useDraws = null, mainFrame = null;
  for (let i = frames.length - 1; i >= 0; i--) {
    const f = frames[i];
    if (f.fb === true && !anyTagged) continue;
    const all = f.tankDraws || [];
    const ds = anyTagged ? all.filter(d => d.mwm && d.fb === false) : all.filter(d => d.mwm);
    if (ds.length) { useDraws = ds; mainFrame=f; break; }
  }
  const draws=[];
  for (const d of (useDraws || [])) {
    if(!d.mwm) continue;
    const s=toScreen(d.mvp);
    // The hull/track meshes are much larger than track links and turret parts;
    // volume-weighting keeps their orientation from being outvoted by small parts.
    let w=1;
    const b=d.localBounds;
    if(b && b.min && b.max){
      const dx=Math.abs(b.max[0]-b.min[0]), dy=Math.abs(b.max[1]-b.min[1]), dz=Math.abs(b.max[2]-b.min[2]);
      w=Math.max(1, dx*dy*dz);
    }
    const size=b?.max?.map((v,i)=>v-b.min[i]);
    const hull=size && size[0]>=250 && size[1]>=350 && size[2]>=95 && size[0]<=650 && size[1]<=850 && size[1]>size[0]*1.1;
    draws.push({s,mwm:d.mwm,axis:d.mwmFull?.slice(4,7),h:hullH(d.mwmFull),w,bounds:b,matrix:d.mvpFull,hull:!!hull});
  }
  // Seed separate hulls first, then associate smaller parts with the closest hull.
  draws.sort((a,b)=>Number(b.hull)-Number(a.hull)||b.w-a.w);
  const clusters=[];
  for (const d of draws) {
    let best=-1,bd=1e18;
    for(let i=0;i<clusters.length;i++){
      const origin=clusters[i].origin;
      const dist=Math.hypot(d.mwm[0]-origin[0],d.mwm[1]-origin[1],d.mwm[2]-origin[2]);
      if(dist<(d.hull?180:350)&&dist<bd){bd=dist;best=i;}
    }
    if(best===-1) clusters.push({mwm:[...d.mwm],sx:d.s?d.s[0]:null,sy:d.s?d.s[1]:null,sw:d.s?d.s[2]:null,n:1,sn:d.s?1:0,heads:d.h!=null?[{h:d.h,w:d.w}]:[]});
    else { const c0=clusters[best]; const n=c0.n+1; c0.mwm=[(c0.mwm[0]*c0.n+d.mwm[0])/n,(c0.mwm[1]*c0.n+d.mwm[1])/n,(c0.mwm[2]*c0.n+d.mwm[2])/n]; if(d.s){ const sn=c0.sn+1; c0.sx=( (c0.sx||0)*c0.sn+d.s[0])/sn; c0.sy=((c0.sy||0)*c0.sn+d.s[1])/sn; c0.sw=((c0.sw||0)*c0.sn+d.s[2])/sn; c0.sn=sn; } if(d.h!=null) c0.heads.push({h:d.h,w:d.w}); c0.n=n; }
    const cluster = best < 0 ? clusters[clusters.length-1] : clusters[best];
    cluster.origin ??= d.mwm;
    if (d.hull) {
      cluster.hasHull=true;
      cluster.size=d.bounds.max.map((v,i)=>v-d.bounds.min[i]);
    }
    if (d.s && d.matrix && !cluster.anchor) cluster.anchor = d.matrix;
    if (!d.s || !d.matrix || !d.bounds?.min || !d.bounds.max) continue;
    const [width,length,height] = d.bounds.max.map((v,i)=>v-d.bounds.min[i]);
    if (width<100 || length<90 || height<30 || width>650 || length>850 || height>350) continue;
    const part = d.hull ? 'hull' : 'turret';
    if (!cluster[part] || d.w>cluster[part].w) cluster[part]=d;
  }
  // Project local corners with the same matrix that rendered each part.
  function wireBoxes(c) {
    const boxes=[];
    function project(m,lo,hi) {
      const points=[];
      for(let i=0;i<8;i++){
        const x=(i&1?hi:lo)[0], y=(i&2?hi:lo)[1], z=(i&4?hi:lo)[2];
        const w=m[3]*x+m[7]*y+m[11]*z+m[15];
        if (!(w>1)) return;
        const u=(m[0]*x+m[4]*y+m[8]*z+m[12])/w;
        const v=(m[1]*x+m[5]*y+m[9]*z+m[13])/w;
        if (!Number.isFinite(u+v)) return;
        points.push([Math.round(rect[0]+(1+u)*cW/2),Math.round(rect[1]+(1-v)*cH/2)]);
      }
      boxes.push(points);
    }
    if (c.hull) {
      for (const part of [c.hull,c.turret]) {
        if (part) project(part.matrix,part.bounds.min,part.bounds.max);
      }
    } else if (c.anchor) {
      // Approximate hull when mesh bounds are unavailable.
      project(c.turret?.matrix || c.anchor,[-165,-240,-120],[165,240,90]);
    }
    return boxes;
  }
  // A tank is drawn as hull + turret + many small track parts. Group headings
  // and pick the group with the largest total mesh volume (the hull).
  function dominantHeading(hs){
    if(!hs || !hs.length) return null;
    let best=null,bestW=-1;
    for(const a of hs){
      let sx=0,sy=0,sw=0;
      for(const b of hs){
        let d=Math.atan2(Math.sin(b.h-a.h),Math.cos(b.h-a.h));
        if(Math.abs(d)<0.25){const w=b.w||1; sx+=Math.cos(b.h)*w; sy+=Math.sin(b.h)*w; sw+=w;}
      }
      if(sw>bestW){bestW=sw;best=Math.atan2(sy,sx);}
    }
    return best;
  }
  // Self is always near the bottom-center of the third-person view.
  // Sorting by distance alone can flip to a nearby enemy; screen anchor is stable.
  const anchorX = W * 0.5, anchorY = H * 0.80;
  for (const c of clusters) {
    const sd = (c.sx == null || c.sy == null) ? 1e9 : Math.hypot(c.sx - anchorX, c.sy - anchorY);
    let pen = 0;
    if (c.sx != null) {
      if (Math.abs(c.sx - anchorX) > W * 0.22) pen += 600;
      if (c.sy < H * 0.55) pen += 600;
      if (!c.sn) pen += 1200;  // invisible/stale draws cannot be the player
    }
    c.selfScore = sd + (c.sw || 0) * 0.02 + pen;
  }
  if (clusters.some(c=>c.hasHull)) {
    for(let i=clusters.length-1;i>=0;i--) if(!clusters[i].hasHull) clusters.splice(i,1);
  }
  clusters.sort((a,b)=>a.selfScore-b.selfScore);
  if(!window.__tankiUI?.classifiesTeams)
    for(const c of clusters) c.th=c.observed=teamHint(c,clusters[0]);
  window.__tankiUI?.trackTanks?.(mainFrame,clusters,inBattle && !ended,team.myTeam);
  const rect = canvas ? (()=>{try{const r=canvas.getBoundingClientRect();return [r.left,r.top];}catch(e){return [0,0];}})() : [0,0];
  const uiReady = !!(window.__tankiUI?.installed && document.getElementById('tanki-ui-panel'));
  const pulse=uiReady && window.__tankiUI.assist?.(clusters,W,H,inBattle && !ended && Date.now()-mainFrame?.t<150);
  return {W,H,cW,cH,rect,ended,inBattle,team,uiReady,pulse,turnMs:window.__tankiUI?.turnMs,clusters:clusters.map(c=>({x:c.sx,y:c.sy,w:c.sw,mwm:c.mwm,n:c.n,h:dominantHeading(c.heads),th:c.th,track:c.track,seen:c.seen,visible:c.sn>0,boxes:wireBoxes(c)}))};
})()
"""

JS_TEAM = r"""
(() => {
  const text = document.body.innerText || '';
  const rows = (sel) => { const c=document.querySelector(sel); if(!c) return []; return [...c.querySelectorAll('tr')].map(r=>((r.innerText||'').trim().split('\n')[0]||'').trim()).filter(n=>n&&n!=='ИМЯ'); };
  const blue=rows('.BattleTabStatisticComponentStyle-blueTeamTableContainer');
  const red=rows('.BattleTabStatisticComponentStyle-redTeamTableContainer');
  const dm=rows('.BattleTabStatisticComponentStyle-dmTableContainer');
  const nick=(text.match(/UID:\s*(\S+)/)||[])[1]||'';
  let myTeam = dm.includes(nick)?'dm':(blue.includes(nick)?'blue':(red.includes(nick)?'red':null));
  const info={myTeam,blue,red,dm,mode: dm.length?'dm':(blue.length||red.length?'tdm':'unknown'),t:Date.now()};
  if (myTeam) window.__tankTeam=info;
  return window.__tankTeam||info;
})()
"""

def assist_pulse(c, key, turn_ms=None):
    allowed = {'z': ('KeyZ',90,'z'), 'x': ('KeyX',88,'x'), 'space': ('Space',32,' ')}
    if key not in allowed:
        return
    code, vk, text = allowed[key]
    event = {'code':code, 'key':text, 'windowsVirtualKeyCode':vk}
    try:
        c.call('Input.dispatchKeyEvent', dict(event,type='keyDown'))
        duration = 35 if key == 'space' or not isinstance(turn_ms, (float, int)) else max(12, min(35, turn_ms))
        time.sleep(duration / 1000)
    finally:
        c.call('Input.dispatchKeyEvent', dict(event,type='keyUp'))

def send_key(c, k, down):
    if not CONTROL_ENABLED:
        return
    m = {
        'w':('KeyW',87,'w'),'a':('KeyA',65,'a'),'s':('KeyS',83,'s'),'d':('KeyD',68,'d'),
        'z':('KeyZ',90,'z'),'x':('KeyX',88,'x'),
        'space':('Space',32,' '),
    }
    code,vk,text = m[k]
    c.call('Input.dispatchKeyEvent', {'type':'keyDown' if down else 'keyUp','key':k if k!='space' else ' ','code':code,'windowsVirtualKeyCode':vk, **({'text':text} if down else {})})

_mouse = {'x': 640.0, 'y': 455.0, 'w': 1280.0, 'h': 911.0, 'touching': False}
def mouse_set_bounds(w,h):
    _mouse['w'], _mouse['h'] = float(w), float(h)
    # The turret follows the cursor, so it must be able to reach any screen
    # point (an enemy at the left edge needs the cursor near x=0).
    _mouse['x'] = max(2.0, min(_mouse['w'] - 2.0, _mouse['x']))
    _mouse['y'] = max(2.0, min(_mouse['h'] - 2.0, _mouse['y']))
def mouse_reset_center():
    _mouse['x'] = _mouse['w']/2
    _mouse['y'] = _mouse['h']*0.45
    _mouse['touching'] = False
def mouse_release(c):
    if _mouse['touching']:
        try:
            c.call('Input.dispatchTouchEvent', {'type':'touchEnd','touchPoints':[]})
        except Exception:
            pass
        _mouse['touching'] = False
def mouse_move(c, dx, dy):
    if not CONTROL_ENABLED:
        return
    nx = max(0.0, min(_mouse['w'], _mouse['x'] + float(dx)))
    ny = max(0.0, min(_mouse['h'], _mouse['y'] + float(dy)))
    _mouse['x'], _mouse['y'] = nx, ny
    # CDP mouse move (movementX/Y helps in pointer lock)
    try:
        c.call('Input.dispatchMouseEvent', {'type':'mouseMoved','x':float(nx),'y':float(ny),'button':'none','pointerType':'mouse'})
    except Exception:
        pass


def mouse_move_nav(c, dx, dy):
    if not CONTROL_ENABLED:
        return
    nx = max(0.0, min(_mouse['w'], _mouse['x'] + float(dx)))
    ny = max(0.0, min(_mouse['h'], _mouse['y'] + float(dy)))
    _mouse['x'], _mouse['y'] = nx, ny
    try:
        c.call('Input.dispatchMouseEvent', {'type':'mouseMoved','x':float(nx),'y':float(ny),'button':'none','pointerType':'mouse'})
    except Exception:
        pass

def click(c,x,y):
    if not CONTROL_ENABLED:
        return
    c.call('Input.dispatchMouseEvent', {'type':'mousePressed','x':float(x),'y':float(y),'button':'left','clickCount':1})
    time.sleep(0.03)
    c.call('Input.dispatchMouseEvent', {'type':'mouseReleased','x':float(x),'y':float(y),'button':'left','clickCount':1})

def load_static_boxes(path):
    """Return [(cx,cy,ex,ey,zmin,zmax)] from extracted collision boxes."""
    boxes = []
    try:
        data = json.load(open(path))
    except Exception:
        return boxes
    for b in data.get('collision', []):
        p, sz, r = b.get('p'), b.get('s'), b.get('r')
        if not p or not sz or len(p) < 3 or len(sz) < 3:
            continue
        x, y, z = float(p[0]), float(p[1]), float(p[2])
        sx, sy, szz = abs(float(sz[0])), abs(float(sz[1])), abs(float(sz[2]))
        yaw = float(r[2]) if r and len(r) > 2 else 0.0
        c, sn = abs(math.cos(yaw)), abs(math.sin(yaw))
        ex = (sx*c + sy*sn)/2.0 + 38.0
        ey = (sx*sn + sy*c)/2.0 + 38.0
        boxes.append((x, y, ex, ey, z - szz/2.0, z + szz/2.0))
    return boxes

def _norm_ang(a):
    while a > math.pi: a -= 2*math.pi
    while a < -math.pi: a += 2*math.pi
    return a

_ally_cache = {}  # (qx,qy,myTeam) -> (ts, is_ally)
def is_ally_screen(c, sx, sy, sw, W, H, myTeam=None):
    """Row-based nametag ally check. Returns True/False/None."""
    if Image is None: return None
    if myTeam not in ('blue','red'): return None
    px, py = int(sx), int(sy)
    y0 = max(0, py-165)
    y1 = max(y0+40, py-10)
    x0 = max(0, px-110)
    x1 = min(int(W) if W else 1280, px+110)
    if x1-x0 < 30: return None
    clip = {'x': x0, 'y': y0, 'width': x1-x0, 'height': y1-y0, 'scale': 1}
    key = (x0//24, y0//24, myTeam)
    now = time.time()
    v = _ally_cache.get(key)
    if v and now - v[0] < 0.4: return v[1]
    try:
        r = c.call('Page.captureScreenshot', {'format':'png','clip': clip})
        data = base64.b64decode(r['result']['data'])
        img = Image.open(io.BytesIO(data)).convert('RGB')
        w_, h_ = img.size
        pix = img.load()
        best_blue = best_red = 0
        for yy in range(h_):
            blue = red = 0
            for xx in range(w_):
                r_,g,b = pix[xx,yy]
                if b > 130 and b > r_+20 and b > g+5: blue += 1
                elif r_ > 130 and r_ > g+20 and r_ > b+20: red += 1
            if blue > best_blue: best_blue = blue
            if red > best_red: best_red = red
        ally_col, enemy_col = (best_blue, best_red) if myTeam=='blue' else (best_red, best_blue)
        if ally_col >= 22 and ally_col > enemy_col*1.35:
            res = True
        elif enemy_col >= 22 and enemy_col > ally_col*1.35:
            res = False
        else:
            res = None
        _ally_cache[key] = (now, res)
        if len(_ally_cache) > 80:
            for k in list(_ally_cache.keys())[:30]: _ally_cache.pop(k,None)
        return res
    except Exception:
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--seconds', type=int, default=600)
    ap.add_argument('--shoot', action='store_true', default=True)
    ap.add_argument('--no-shoot', action='store_false', dest='shoot')
    ap.add_argument('--style', choices=['range', 'brawl'], default='range')
    ap.add_argument('--esp-only', action='store_true', help='ESP/overlay only, no movement or shooting')
    args = ap.parse_args()
    global CONTROL_ENABLED
    CONTROL_ENABLED = not args.esp_only
    if args.esp_only:
        args.shoot = False
        print('ESP-only mode: no movement, no shooting')
    c = get_tanki()
    end = time.time() + args.seconds
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))

    # The game reloads between battles; the WebGL hook can disappear with it.
    # Keep a local copy of the install bundle and re-inject it on demand.
    HOOK_BUNDLE = ''
    try:
        import install as _install
        with open(os.path.join(BASE_DIR, 'capture_tanks.js'), encoding='utf-8') as _f:
            HOOK_BUNDLE = _install.BOOTSTRAP + ";\n" + _f.read()
    except Exception as e:
        print('HOOK bundle unavailable:', e, flush=True)

    def ensure_hook():
        try:
            if c.eval("window.__tankCapV===3 && !!window.__tankFilter?.v3"):
                return True
            if not HOOK_BUNDLE:
                return False
            c.eval(HOOK_BUNDLE)
            time.sleep(0.4)
            ok = bool(c.eval("window.__tankCapV===3 && !!window.__tankFilter?.v3"))
            print('HOOK re-injected' if ok else 'HOOK re-inject failed', flush=True)
            return ok
        except Exception as e:
            print('HOOK ensure failed:', e, flush=True)
            return False

    ensure_hook()

    map_script = None
    def inject_overlay():
        try:
            with open(os.path.join(BASE_DIR, 'overlay.js'), encoding='utf-8') as f:
                c.eval(f.read())
            if not c.eval("!!(window.__tankiUI?.installed && document.getElementById('tanki-ui-panel'))"):
                return False
            if map_script:
                c.eval(map_script)
            print('OVERLAY injected', flush=True)
            return True
        except Exception as e:
            print('OVERLAY inject failed:', e, flush=True)
            return False
    inject_overlay()

    keys = {k:False for k in ['w','a','s','d','space','z','x']}
    def setk(k,down):
        if keys[k]==down: return
        try: send_key(c,k,down)
        except: pass
        keys[k]=down
    def all_keys_up():
        for k in ['w','a','s','d','space','z','x']: setk(k,False)

    # --- manual UI control ---
    manual = None              # None | {'type':'goto'|'attack'|'stop', ...}
    manual_nav = False
    manual_goal = None
    manual_target_id = None
    manual_target_pos = None
    last_cmd_ts = 0
    last_ui_state_t = 0.0

    aim_lock_until = 0
    last_shot_t = 0.0
    last_target = None
    last_target_time = 0
    smooth_tx, smooth_ty = None, None
    aim_vx, aim_vy = 0.0, 0.0
    last_aim_sign_x = 0
    last_aim_sign_change_t = 0.0

    # enemy memory: id -> {pos,last_seen,visible}
    enemy_memory = {}
    next_enemy_id = 1
    scan_dir = 1
    last_seen_dx = 0.0

    # stuck / wall avoidance state machine
    last_pos = None
    last_pos_t = 0.0
    stuck_mode = None  # None | 'back' | 'turn' | 'probe'
    stuck_until = 0.0
    stuck_turn_dir = 1
    stuck_score = 0
    last_stuck_trigger = 0.0
    last_team_refresh = 0.0
    last_hook_try = 0.0

    # simple obstacle memory (world grid)
    obs_grid = {}  # (gx,gy) -> last_blocked_ts
    OBS_CELL = 150.0
    NAV_CELL = OBS_CELL
    OBS_TTL = 45.0
    def obs_key(x,y):
        return (int(math.floor(x/OBS_CELL)), int(math.floor(y/OBS_CELL)))
    def mark_obstacle(pos, radius=1):
        gx,gy = obs_key(pos[0], pos[1])
        for dx in range(-radius, radius+1):
            for dy in range(-radius, radius+1):
                obs_grid[(gx+dx,gy+dy)] = now
    def is_blocked(x,y):
        k=obs_key(x,y)
        t=obs_grid.get(k)
        if not t: return False
        if now-t>OBS_TTL: del obs_grid[k]; return False
        return True
    def heading_blocked(pos, yaw_dx, yaw_dy, dist=500):
        # sample ahead along current heading in world x/y (mwm x,y)
        for d in (250, dist):
            x=pos[0]+yaw_dx*d; y=pos[1]+yaw_dy*d
            if is_blocked(x,y): return True
        return False
    last_heading = (0.0, 1.0)
    nav_path = None
    nav_replan_t = 0.0
    nav_goal = None
    NAV_TURN_SIGN = 1
    explore_goal = None
    explore_path = None
    explore_replan_t = 0.0
    last_dbg = 0.0

    BASE = os.path.dirname(os.path.abspath(__file__))
    static_boxes = load_static_boxes(os.path.join(BASE, 'map_boxes.json'))
    print('STATIC_BOXES', len(static_boxes), flush=True)
    try:
        _boxes = [[round(b[0], 1), round(b[1], 1), round(b[2], 1), round(b[3], 1)] for b in static_boxes]
        if _boxes:
            _xs = [b[0] - b[2] for b in _boxes] + [b[0] + b[2] for b in _boxes]
            _ys = [b[1] - b[3] for b in _boxes] + [b[1] + b[3] for b in _boxes]
            _bounds = [round(min(_xs), 1), round(min(_ys), 1), round(max(_xs), 1), round(max(_ys), 1)]
        else:
            _bounds = [-6000.0, -6000.0, 6000.0, 6000.0]
        map_script = "window.__tankiUI && (window.__tankiUI.map = %s, true)" % json.dumps({'boxes': _boxes, 'bounds': _bounds})
        c.eval(map_script)
        print('OVERLAY map', len(_boxes), flush=True)
    except Exception as e:
        print('OVERLAY map failed:', e, flush=True)
    _static = {'tz': None, 'cells': set(), 'filter': True}

    NAV_TURN_SIGN = 1
    HULL_OFF = 0.0
    try:
        _cal = json.load(open(os.path.join(BASE, 'nav_calib.json')))
        NAV_TURN_SIGN = int(_cal.get('turn_sign', 1))
        HULL_OFF = float(_cal.get('hull_off', 0.0))
        print('CALIB', NAV_TURN_SIGN, HULL_OFF, flush=True)
    except Exception:
        pass

    def static_cells(tz):
        if _static['tz'] is not None and abs(_static['tz'] - tz) < 90:
            return _static['cells']
        cells = set()
        for (bx, by, ex, ey, zmin, zmax) in static_boxes:
            if _static['filter'] and (zmax < tz - 70 or zmin > tz + 220):
                continue
            for gx in range(int(math.floor((bx-ex)/NAV_CELL)), int(math.floor((bx+ex)/NAV_CELL))+1):
                for gy in range(int(math.floor((by-ey)/NAV_CELL)), int(math.floor((by+ey)/NAV_CELL))+1):
                    cells.add((gx, gy))
        _static['tz'] = tz
        _static['cells'] = cells
        return cells

    def ensure_static(tz):
        cells = static_cells(tz)
        if not cells and _static['filter']:
            _static['tz'] = None
            cells = static_cells(0.0)
        if not cells:
            _static['filter'] = False
            _static['tz'] = None
            cells = static_cells(0.0)
        return cells

    def cell_blocked(cell):
        if cell in _static['cells']:
            return True
        t = obs_grid.get(cell)
        return bool(t and (now - t <= OBS_TTL))

    def grid_los(a, b):
        x0, y0 = a; x1, y1 = b
        dx = abs(x1-x0); dy = abs(y1-y0)
        sx = 1 if x1 > x0 else -1
        sy = 1 if y1 > y0 else -1
        err = dx - dy
        x, y = x0, y0
        while True:
            if (x, y) != a and cell_blocked((x, y)):
                return False
            if x == x1 and y == y1:
                return True
            e2 = 2*err
            if e2 > -dy: err -= dy; x += sx
            if e2 < dx: err += dx; y += sy

    def smooth_path(path):
        if not path:
            return path
        out = [path[0]]
        i = 0
        while i < len(path)-1:
            j = len(path)-1
            while j > i+1 and not grid_los(path[i], path[j]):
                j -= 1
            out.append(path[j])
            i = j
        return out

    def plan_path(start_cell, goal_cell):
        open_heap = [(0.0, start_cell)]
        came = {start_cell: None}
        gscore = {start_cell: 0.0}
        visited = 0
        while open_heap and visited < 12000:
            _, cur = heapq.heappop(open_heap)
            visited += 1
            if cur == goal_cell:
                break
            for dx, dy in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)):
                nb = (cur[0]+dx, cur[1]+dy)
                if nb != goal_cell and cell_blocked(nb):
                    continue
                step = 1.4142 if dx and dy else 1.0
                ng = gscore[cur] + step
                if ng < gscore.get(nb, 1e18):
                    gscore[nb] = ng
                    came[nb] = cur
                    h = math.hypot(nb[0]-goal_cell[0], nb[1]-goal_cell[1])
                    heapq.heappush(open_heap, (ng+h, nb))
        if goal_cell not in came:
            return None
        path = []
        cur = goal_cell
        while cur is not None:
            path.append(cur)
            cur = came[cur]
        path.reverse()
        return path

    def ui_publish(mode, order, path_cells, goal_xy, me_obj, clusters_obj, target_obj, status, stuck=False):
        nonlocal last_ui_state_t
        tnow = time.time()
        if tnow - last_ui_state_t < (0.05 if not CONTROL_ENABLED else 0.18):
            return
        last_ui_state_t = tnow
        enemies_state = []
        seen_ids = set()
        for e in (clusters_obj or [])[1:]:
            if e.get('n', 0) < 2 and (CONTROL_ENABLED or not e.get('boxes')):
                continue
            if CONTROL_ENABLED and me_obj and me_obj.get('mwm') and e.get('mwm'):
                de = math.dist(e['mwm'][:2], me_obj['mwm'][:2])
                sxm, sym = me_obj.get('x'), me_obj.get('y')
                sxe, sye = e.get('x'), e.get('y')
                sd = math.hypot((sxe or 0) - (sxm or 0), (sye or 0) - (sym or 0)) if (sxe is not None and sxm is not None) else 9999
                if de < 120.0 or (de < 260.0 and sd < 90.0):
                    continue
            mid = e.get('track') if not CONTROL_ENABLED else e.get('_mem_id')
            if mid is None:
                mid = e.get('_mem_id')
            if mid is not None and mid in seen_ids:
                continue
            if mid is not None:
                seen_ids.add(mid)
            mwm = e.get('mwm') or [0, 0, 0]
            sxv = e.get('cx_s', e.get('x'))
            syv = e.get('cy_s', e.get('y'))
            enemies_state.append({
                'id': mid,
                'x': round(mwm[0], 1), 'y': round(mwm[1], 1),
                'sx': round(sxv, 1) if sxv is not None else None,
                'boxes': e.get('boxes', []),
                'seen': e.get('seen'),
                # Both points are in the same camera space (100 game units per metre).
                'rangeM': round(math.dist(mwm, me_obj['mwm']) / 100, 1)
                          if me_obj and me_obj.get('mwm') else None,
                'sy': round(syv, 1) if syv is not None else None,
                'w': round(e.get('w') or 0, 1),
                'th': e.get('th'),
                'visible': bool(e.get('visible')),
            })
        path_world = []
        for cell in (path_cells or [])[:80]:
            path_world.append([round(cell[0] * NAV_CELL + NAV_CELL / 2, 1),
                               round(cell[1] * NAV_CELL + NAV_CELL / 2, 1)])
        me_state = None
        if me_obj and me_obj.get('mwm'):
            me_state = {'x': round(me_obj['mwm'][0], 1),
                        'y': round(me_obj['mwm'][1], 1),
                        'h': me_obj.get('h') or 0.0}
        target_state = None
        if target_obj and target_obj.get('mwm'):
            target_state = {'id': target_obj.get('_mem_id'),
                            'x': round(target_obj['mwm'][0], 1),
                            'y': round(target_obj['mwm'][1], 1),
                            'w': round(target_obj.get('w', 0), 1)}
        state = {
            'ts': tnow, 'mode': mode, 'order': order, 'goal': goal_xy,
            'path': path_world, 'me': me_state, 'enemies': enemies_state,
            'target': target_state, 'status': status, 'stuck': bool(stuck),
            'inBattle': bool(st.get('inBattle')),
        }
        try:
            c.eval("window.__tankiUI && (window.__tankiUI.state = %s)" % json.dumps(state))
        except Exception:
            pass

    last_ui_retry = 0
    failures = 0
    try:
        while time.time() < end:
            now = time.time()
            try:
                st = c.eval(JS_STATE)
                failures = 0
            except Exception as ex:
                failures += 1
                if failures == 1:
                    print('Browser state unavailable:', ex, flush=True)
                if failures >= 5:
                    print('Reconnecting to the game tab...', flush=True)
                    break
                time.sleep(0.3); continue
            if st and not st.get('uiReady') and now-last_ui_retry >= 1:
                last_ui_retry = now
                inject_overlay()
            if not st or st.get('err'):
                all_keys_up()
                smooth_tx = smooth_ty = None
                aim_vx = aim_vy = 0.0
                if now - last_hook_try > 3.0:
                    last_hook_try = now
                    ensure_hook()
                time.sleep(0.3); continue
            if st.get('ended'):
                print('battle ended'); break

            # refresh team info by briefly holding TAB if unknown
            team = st.get('team') or {}
            if st.get('inBattle') and not team.get('myTeam') and (now - last_team_refresh) > 10.0:
                try:
                    c.call('Input.dispatchKeyEvent', {'type':'keyDown','key':'Tab','code':'Tab','windowsVirtualKeyCode':9})
                    time.sleep(0.25)
                    st2 = c.eval(JS_TEAM)
                    c.call('Input.dispatchKeyEvent', {'type':'keyUp','key':'Tab','code':'Tab','windowsVirtualKeyCode':9})
                    if st2 and st2.get('myTeam'):
                        st['team'] = st2
                except Exception:
                    try: c.call('Input.dispatchKeyEvent', {'type':'keyUp','key':'Tab','code':'Tab','windowsVirtualKeyCode':9})
                    except: pass
                last_team_refresh = now

            W,H = st['W'], st['H']
            cW,cH = st.get('cW',W), st.get('cH',H)
            sx_scale, sy_scale = cW/W, cH/H
            cx,cy = cW/2, cH/2  # client coords for mouse
            mouse_set_bounds(cW,cH)
            clusters = st.get('clusters',[])
            # convert cluster screen coords to page coords (canvas may be offset)
            ox, oy = (st.get('rect') or [0, 0])[:2]
            for cl in clusters:
                if cl.get('x') is not None:
                    cl['cx_s'] = cl['x'] * sx_scale + ox
                    cl['cy_s'] = cl['y'] * sy_scale + oy
            me = clusters[0] if clusters else None
            # The player's own hull/turret can be split into several clusters
            # (or a ghost of the previous frame can survive). Never treat a
            # cluster that sits inside our own tank as an enemy.
            all_enemies = []
            for e in clusters[1:]:
                if e['n'] < 2 and (CONTROL_ENABLED or not e.get('boxes')):
                    continue
                if me and me.get('mwm') and e.get('mwm'):
                    de = math.dist(e['mwm'][:2], me['mwm'][:2])
                    sxm, sym = me.get('cx_s', me.get('x')), me.get('cy_s', me.get('y'))
                    sxe, sye = e.get('cx_s', e.get('x')), e.get('cy_s', e.get('y'))
                    sd = math.hypot((sxe or 0) - (sxm or 0), (sye or 0) - (sym or 0)) if (sxe is not None and sxm is not None) else 9999
                    # only drop true self-ghosts (same hull split / stale overlap)
                    if de < 120.0 or (de < 260.0 and sd < 90.0):
                        continue
                all_enemies.append(e)
            is_dm = (st.get('team') or {}).get('myTeam') == 'dm'
            # ESP-only publishes every tank (including allies) and lets the GUI
            # toggles decide what to show; bot mode only considers real enemies.
            enemies = all_enemies if not CONTROL_ENABLED else [e for e in all_enemies if is_dm or e.get('th') != 'ally']

            # --- UI commands from the overlay ---
            try:
                cmd = c.eval("window.__tankiUI ? window.__tankiUI.cmd : null")
            except Exception:
                cmd = None
            if isinstance(cmd, dict) and cmd.get('ts') != last_cmd_ts:
                last_cmd_ts = cmd.get('ts') or 0
                typ = cmd.get('type')
                if typ == 'auto':
                    manual = None; manual_nav = False; manual_goal = None
                    manual_target_id = None; manual_target_pos = None
                    explore_goal = None; explore_path = None; explore_replan_t = 0
                    print('UI: auto', flush=True)
                elif typ == 'stop':
                    manual = {'type': 'stop'}; manual_nav = False
                    manual_target_id = None; manual_target_pos = None
                    all_keys_up()
                    print('UI: stop', flush=True)
                elif typ == 'goto':
                    try:
                        gx, gy = float(cmd.get('x')), float(cmd.get('y'))
                    except (TypeError, ValueError):
                        gx = gy = None
                    if gx is not None:
                        manual = {'type': 'goto', 'x': gx, 'y': gy}
                        manual_nav = True; manual_goal = [gx, gy]
                        manual_target_id = None; manual_target_pos = None
                        explore_goal = None; explore_path = None; explore_replan_t = 0
                        print('UI: goto', round(gx), round(gy), flush=True)
                elif typ == 'attack':
                    tid = cmd.get('target_id')
                    manual = {'type': 'attack', 'target_id': tid,
                              'x': cmd.get('x'), 'y': cmd.get('y')}
                    manual_nav = False
                    manual_target_id = tid
                    if cmd.get('x') is not None and cmd.get('y') is not None:
                        manual_target_pos = [float(cmd['x']), float(cmd['y'])]
                    else:
                        manual_target_pos = None
                    explore_goal = None; explore_path = None; explore_replan_t = 0
                    print('UI: attack', tid, flush=True)
                try:
                    c.eval("window.__tankiUI && (window.__tankiUI.cmd = null)")
                except Exception:
                    pass

            # update enemy memory (each cluster must get its own id)
            seen_ids = set()
            for e in enemies:
                pos_e = e['mwm']
                best_id, best_d = None, 900.0
                for eid, mem in enemy_memory.items():
                    if eid in seen_ids:
                        continue
                    d = math.dist(pos_e, mem['pos'])
                    if d < best_d:
                        best_d, best_id = d, eid
                if best_id is None:
                    best_id = next_enemy_id
                    next_enemy_id += 1
                enemy_memory[best_id] = {'pos': pos_e, 'last_seen': now, 'visible': bool(e.get('visible'))}
                e['_mem_id'] = best_id
                seen_ids.add(best_id)
            # expire old
            for eid in list(enemy_memory.keys()):
                if now - enemy_memory[eid]['last_seen'] > 15.0:
                    del enemy_memory[eid]

            if not CONTROL_ENABLED:
                # Optional session controls never enable the driving code.
                ui_publish('auto', None, None, None, me, clusters, None, 'esp', False)
                if st.get('pulse') and st.get('inBattle') and time.time()-now<0.12:
                    assist_pulse(c, st['pulse'], st.get('turnMs'))
                else:
                    time.sleep(0.03)
                continue

            visible_enemies = [e for e in enemies if e.get('visible') and e.get('x') is not None]
            # --- manual attack: focus only the chosen enemy ---
            if manual and manual.get('type') == 'attack':
                if manual_target_id not in enemy_memory and not any(
                        e.get('_mem_id') == manual_target_id for e in visible_enemies):
                    manual = None; manual_nav = False; manual_goal = None
                    manual_target_id = None; manual_target_pos = None
                    explore_goal = None; explore_path = None; explore_replan_t = 0
                    print('UI: target lost, auto', flush=True)
                else:
                    visible_enemies = [e for e in visible_enemies if e.get('_mem_id') == manual_target_id]
                    if visible_enemies:
                        manual_nav = False
                        manual_target_pos = [visible_enemies[0]['mwm'][0], visible_enemies[0]['mwm'][1]]
                    else:
                        mpos = (me or {}).get('mwm')
                        if manual_target_pos and mpos:
                            dgoal = math.hypot(manual_target_pos[0] - mpos[0],
                                               manual_target_pos[1] - mpos[1])
                            if dgoal > 350:
                                manual_goal = list(manual_target_pos)
                                manual_nav = True
                            else:
                                manual_nav = False
                        if not manual_nav:
                            all_keys_up()
                            ui_publish('attack', manual, None, manual_target_pos, me, clusters, None,
                                       'target not visible - searching', False)
                            setk('z', scan_dir < 0); setk('x', scan_dir > 0)
                            time.sleep(0.12)
                            continue

            # --- stuck detection ---
            if me:
                pos = me['mwm']
                if last_pos is None:
                    last_pos, last_pos_t = pos, now
                elif now - last_pos_t > 0.6:
                    moved = math.dist(pos, last_pos)
                    dxp = pos[0]-last_pos[0]; dyp = pos[1]-last_pos[1]
                    if moved > 5:
                        l = math.hypot(dxp,dyp) or 1.0
                        last_heading = (dxp/l, dyp/l)
                    # if trying to go forward but barely moving, count as stuck
                    if keys['w'] and moved < 45:
                        stuck_score += 1
                        mark_obstacle(pos, radius=1)
                        # also mark ahead in heading
                        hx,hy = last_heading
                        mark_obstacle([pos[0]+hx*300, pos[1]+hy*300, pos[2]], radius=1)
                        mark_obstacle([pos[0]+hx*500, pos[1]+hy*500, pos[2]], radius=1)
                    elif keys['w'] and moved < 80:
                        stuck_score = max(0, stuck_score)
                    else:
                        stuck_score = max(0, stuck_score - 1)
                    if stuck_score >= 2 and stuck_mode is None:
                        stuck_mode = 'back'
                        stuck_until = now + 1.1
                        if now - last_stuck_trigger > 4.0:
                            stuck_turn_dir *= -1
                        last_stuck_trigger = now
                        stuck_score = 0
                    last_pos, last_pos_t = pos, now

            if stuck_mode is not None:
                if now >= stuck_until:
                    if stuck_mode == 'back':
                        stuck_mode = 'turn'; stuck_until = now + 0.7
                    elif stuck_mode == 'turn':
                        stuck_mode = 'probe'; stuck_until = now + 0.8
                    else:
                        stuck_mode = None
                if stuck_mode == 'back':
                    setk('w', False); setk('s', True)
                    setk('a', stuck_turn_dir < 0); setk('d', stuck_turn_dir > 0)
                elif stuck_mode == 'turn':
                    setk('s', False); setk('w', False)
                    setk('a', stuck_turn_dir < 0); setk('d', stuck_turn_dir > 0)
                elif stuck_mode == 'probe':
                    setk('s', False); setk('w', True)
                    setk('a', False); setk('d', False)
                # still shoot if enemy happens to be in crosshair while unsticking
                if args.shoot and enemies:
                    te = min(enemies, key=lambda e: math.hypot((e.get('cx_s') or cx)-cx, (e.get('cy_s') or cy)-cy))
                    myTeam = (st.get('team') or {}).get('myTeam')
                    te_th = None if myTeam == 'dm' else te.get('th')
                    if te.get('visible') and abs(te.get('cx_s',cx)-cx) < 60 and abs(te.get('cy_s',cy)-cy) < 50 and te_th != 'ally':
                        th2 = te_th
                        if th2 is None and myTeam != 'dm':
                            th2 = is_ally_screen(c, te.get('cx_s',cx), te.get('cy_s',cy), te.get('w',3000), cW, cH, myTeam)
                        if myTeam == 'dm' or th2 is False:
                            send_key(c,'space',True); time.sleep(0.04); send_key(c,'space',False)
                time.sleep(0.12)
                continue

            # --- manual stop ---
            if manual and manual.get('type') == 'stop':
                all_keys_up()
                ui_publish('stop', manual, None, None, me, clusters, None, 'stopped', False)
                time.sleep(0.10)
                continue

            # --- manual goto: navigate to a clicked point ---
            if manual_nav and manual_goal:
                mpos = (me or {}).get('mwm')
                if not mpos:
                    all_keys_up(); time.sleep(0.10); continue
                ensure_static(mpos[2])
                sc = obs_key(mpos[0], mpos[1])
                gcell = obs_key(manual_goal[0], manual_goal[1])
                dist = math.hypot(manual_goal[0] - mpos[0], manual_goal[1] - mpos[1])
                _is_attack_approach = bool(manual and manual.get('type') == 'attack')
                if dist < 260:
                    manual_nav = False
                    all_keys_up()
                    if _is_attack_approach:
                        ui_publish('attack', manual, None, manual_target_pos, me, clusters, None,
                                   'in position, looking for target', False)
                    else:
                        manual = None; manual_goal = None
                        ui_publish('auto', None, None, None, me, clusters, None, 'arrived', False)
                    time.sleep(0.10); continue
                if (explore_goal != gcell or not explore_path or len(explore_path) < 2
                        or (now - explore_replan_t) > 1.5):
                    pth = plan_path(sc, gcell)
                    explore_goal = gcell
                    explore_path = smooth_path(pth) if pth else None
                    explore_replan_t = now
                _goto_mode = 'attack' if _is_attack_approach else 'goto'
                _goto_status = 'approaching target' if _is_attack_approach else 'moving to point'
                if explore_path and len(explore_path) > 1:
                    wp = explore_path[1]
                    for k in range(min(len(explore_path) - 1, 6), 0, -1):
                        if grid_los(sc, explore_path[k]):
                            wp = explore_path[k]; break
                    wx = wp[0] * NAV_CELL + NAV_CELL / 2
                    wy = wp[1] * NAV_CELL + NAV_CELL / 2
                    bearing = math.atan2(wy - mpos[1], wx - mpos[0])
                    hh = me.get('h')
                    hh = _norm_ang(hh + HULL_OFF) if hh is not None else math.atan2(last_heading[1], last_heading[0])
                    err = _norm_ang(bearing - hh)
                    turn = abs(err) > 0.10
                    turn_key = 'a' if (err * NAV_TURN_SIGN) > 0 else 'd'
                    setk('a', turn and turn_key == 'a')
                    setk('d', turn and turn_key == 'd')
                    setk('w', abs(err) < 0.80)
                    setk('s', False)
                    setk('z', False); setk('x', False)
                    ui_publish(_goto_mode, manual, explore_path, [wx, wy], me, clusters, None,
                               _goto_status, False)
                else:
                    all_keys_up()
                    ui_publish(_goto_mode, manual, None, manual_goal, me, clusters, None,
                               'no path to target' if _is_attack_approach else 'no path found',
                               True)
                time.sleep(0.10)
                continue

            known_enemies = enemies  # includes off-screen (have mwm)

            if len(clusters) < 2 or (not visible_enemies and not known_enemies):
                # exploration: static map + A* + hull steering with A/D
                last_target = None; smooth_tx = smooth_ty = None
                aim_vx = aim_vy = 0.0
                mpos = (me or {}).get('mwm')
                if not mpos:
                    all_keys_up()
                    time.sleep(0.15); continue
                ensure_static(mpos[2])
                sc = obs_key(mpos[0], mpos[1])
                if explore_goal is not None:
                    gx, gy = explore_goal
                    if math.hypot(gx*NAV_CELL+NAV_CELL/2-mpos[0], gy*NAV_CELL+NAV_CELL/2-mpos[1]) < NAV_CELL*1.1:
                        explore_path = None
                if (explore_goal is None or not explore_path or len(explore_path) < 2
                        or (now - explore_replan_t) > 15):
                    explore_goal = None; explore_path = None
                    # Prefer a remembered enemy position; otherwise head to the
                    # map center so the bot does not wander in an empty corner.
                    hunt_goal = None
                    if enemy_memory:
                        mem = min(enemy_memory.values(),
                                  key=lambda m: math.dist(m['pos'][:2], mpos[:2]))
                        hunt_goal = (mem['pos'][0], mem['pos'][1])
                    elif math.hypot(mpos[0], mpos[1]) > 3000:
                        hunt_goal = (0.0, 0.0)
                    if hunt_goal is not None:
                        g = obs_key(hunt_goal[0], hunt_goal[1])
                        pth = plan_path(sc, g)
                        if pth and len(pth) > 1:
                            explore_goal = g
                            explore_path = smooth_path(pth)
                    if explore_path is None:
                        for _ in range(50):
                            g = (sc[0]+random.randint(-10,10), sc[1]+random.randint(-10,10))
                            if g == sc or cell_blocked(g):
                                continue
                            pth = plan_path(sc, g)
                            if pth and len(pth) > 1:
                                explore_goal = g
                                explore_path = smooth_path(pth)
                                break
                    explore_replan_t = now
                nav_ok = False; err = None; hh = None; turn_key = None
                if explore_path and len(explore_path) > 1:
                    wp = explore_path[1]
                    for k in range(min(len(explore_path)-1, 6), 0, -1):
                        if grid_los(sc, explore_path[k]):
                            wp = explore_path[k]; break
                    wx = wp[0]*NAV_CELL + NAV_CELL/2
                    wy = wp[1]*NAV_CELL + NAV_CELL/2
                    bearing = math.atan2(wy-mpos[1], wx-mpos[0])
                    hh = me.get('h')
                    hh = _norm_ang(hh + HULL_OFF) if hh is not None else math.atan2(last_heading[1], last_heading[0])
                    err = _norm_ang(bearing - hh)
                    turn = abs(err) > 0.10
                    turn_key = 'a' if (err * NAV_TURN_SIGN) > 0 else 'd'
                    setk('a', turn and turn_key == 'a')
                    setk('d', turn and turn_key == 'd')
                    setk('w', abs(err) < 0.80)
                    setk('s', False)
                    nav_ok = True
                if not nav_ok:
                    all_keys_up()
                else:
                    setk('z', False); setk('x', False)
                if now - last_dbg > 2.0:
                    print('EXPLORE', 'cell', sc, 'goal', explore_goal, 'pathlen', (len(explore_path) if explore_path else 0),
                          'err', (round(err,2) if err is not None else None),
                          'hh', (round(hh,2) if hh is not None else None),
                          'turn', (turn_key if nav_ok and abs(err) > 0.10 else '-'),
                          'w', (abs(err) < 0.80) if nav_ok else False, 'stuck', stuck_mode, flush=True)
                    last_dbg = now
                _gw = None
                if explore_goal is not None:
                    _gw = [explore_goal[0] * NAV_CELL + NAV_CELL / 2,
                           explore_goal[1] * NAV_CELL + NAV_CELL / 2]
                ui_publish('auto', None, explore_path, _gw, me, clusters, None,
                           ('stuck' if stuck_mode else 'exploring'), stuck_mode is not None)
                time.sleep(0.10); continue

            # --- target selection ---
            target = None
            def score(e):
                if not e.get('visible') or e.get('cx_s') is None:
                    return 5000.0
                ex,ey = e['cx_s'], e['cy_s']
                d = math.hypot(ex-cx, ey-cy)
                return d + abs(ex-cx)*0.3 + max(0, (e.get('w') or 3000)-3000)*0.01

            if visible_enemies:
                if last_target is not None and now - last_target_time < 2.0:
                    best_sticky = None; best_sd = 1e18
                    for e in visible_enemies:
                        if math.dist(e['mwm'], last_target['mwm']) < 700:
                            sd = score(e)
                            if sd < best_sd: best_sd, best_sticky = sd, e
                    if best_sticky is not None:
                        nearest = min(visible_enemies, key=score)
                        if score(best_sticky) <= score(nearest) * 1.5 + 80:
                            target = best_sticky
                if target is None:
                    target = min(visible_enemies, key=score)
                    smooth_tx, smooth_ty = None, None
                    aim_vx = aim_vy = 0.0
                last_target = {'mwm': target['mwm']}
                last_target_time = now
            else:
                # no visible enemies, but we know some off-screen - scan slowly toward last known
                all_keys_up()
                scan_dir = 1 if last_seen_dx > 0 else (-1 if last_seen_dx < 0 else stuck_turn_dir)
                # rotate hull slowly to scan (do not spin turret with Z/X)
                setk('a', scan_dir < 0)
                setk('d', scan_dir > 0)
                smooth_tx = smooth_ty = None
                aim_vx = aim_vy = 0.0
                ui_publish('auto', None, None, None, me, clusters, None, 'searching for target', False)
                time.sleep(0.18); continue

            _is_manual_attack = bool(manual and manual.get('type') == 'attack')
            ui_publish('attack' if _is_manual_attack else 'auto',
                       manual, None,
                       manual_target_pos if _is_manual_attack else None,
                       me, clusters, target, 'attacking', False)

            # --- aim smoothing ---
            tx, ty = target.get('cx_s', target['x']), target.get('cy_s', target['y'])
            last_seen_dx = tx - cx
            if smooth_tx is None:
                smooth_tx, smooth_ty = tx, ty
            else:
                a = 0.12
                smooth_tx += (tx - smooth_tx) * a
                smooth_ty += (ty - smooth_ty) * a

            dx, dy = smooth_tx - cx, smooth_ty - cy
            adx, ady = abs(dx), abs(dy)

            # turret aim by keys: Z = left, X = right (user-defined)
            # (no mouse aiming: two bots/tabs would fight over one physical cursor)
            in_lock = now < aim_lock_until
            start_dead = 22 if in_lock else (28 if adx < 120 else 40)
            stop_dead = 8
            aim_left = keys.get('z', False)
            aim_right = keys.get('x', False)
            # hysteresis: keep current turn until we cross near center
            if aim_right and dx < stop_dead:
                aim_right = False
            if aim_left and dx > -stop_dead:
                aim_left = False
            # start turning only when clearly off target
            if not aim_left and not aim_right:
                if dx > start_dead:
                    aim_right = True
                elif dx < -start_dead:
                    aim_left = True
            # prevent rapid flip-flop when crossing center
            sign_x = -1 if aim_left else (1 if aim_right else 0)
            if sign_x != 0 and last_aim_sign_x != 0 and sign_x != last_aim_sign_x:
                if (now - last_aim_sign_change_t) < 0.45:
                    aim_left = aim_right = False
                    sign_x = 0
                else:
                    last_aim_sign_x = sign_x
                    last_aim_sign_change_t = now
            elif sign_x != 0 and last_aim_sign_x == 0:
                last_aim_sign_x = sign_x
                last_aim_sign_change_t = now
            elif sign_x == 0 and (now - last_aim_sign_change_t) > 0.25:
                last_aim_sign_x = 0
            setk('z', aim_left)
            setk('x', aim_right)
            aim_vx = aim_vy = 0.0

            # --- movement ---
            tw = (target.get('w') or 3000)
            brawl = (args.style == 'brawl')
            too_close = tw < (450 if brawl else 2200)
            too_far = tw > (700 if brawl else 5000)
            want_forward = too_far and not too_close
            want_back = too_close

            # don't drive forward while aiming hard or when already in good range
            # (but do close a very long distance even if the target is off-center)
            if adx > (260 if brawl else 180) and want_forward and tw < (1500 if brawl else 8000):
                want_forward = False
            if not too_far and not too_close:
                want_forward = False  # hold position in good range

            setk('w', want_forward)
            setk('s', want_back)
            # no A/D for aiming - turret is mouse-only
            setk('a', False)
            setk('d', False)
            setk('space', False)

            # --- shooting ---
            tw = (target.get('w') or 3000)
            close_range = tw < 2600
            on_screen = (0 <= target.get('cx_s',cx) <= cW and 0 <= target.get('cy_s',cy) <= cH)
            brawl = (args.style == 'brawl')
            shoot_ok = on_screen and ((adx < (75 if brawl else 40) and ady < (55 if brawl else 30)) or (close_range and adx < (110 if brawl else 60) and ady < (75 if brawl else 45)))
            if args.shoot and shoot_ok and (now - last_shot_t) > (0.08 if brawl else 0.30):
                myTeam = (st.get('team') or {}).get('myTeam')
                can_fire = False
                if myTeam == 'dm':
                    can_fire = True
                elif myTeam in ('blue','red'):
                    if target.get('th') != 'ally':
                        # screenshot nametag check is authoritative in team modes
                        can_fire = (is_ally_screen(c, target.get('cx_s',cx), target.get('cy_s',cy), target.get('w',3000), cW, cH, myTeam) is False)
                if can_fire:
                    last_shot_t = now
                    print('SHOT w=%d adx=%d ady=%d' % (tw, adx, ady), flush=True)
                    send_key(c,'space',True); time.sleep(0.04); send_key(c,'space',False)
                    aim_lock_until = max(aim_lock_until, now + 0.22)
                    if (adx < 35 and ady < 28) or (close_range and adx < 60 and ady < 50):
                        time.sleep(0.05)
                        send_key(c,'space',True); time.sleep(0.04); send_key(c,'space',False)
                        aim_lock_until = max(aim_lock_until, now + 0.30)

            time.sleep(0.03 if not CONTROL_ENABLED else 0.11)
    finally:
        try: mouse_release(c)
        except: pass
        all_keys_up()
        try: c.close()
        except: pass
        print('stopped')

if __name__ == '__main__':
    main()
