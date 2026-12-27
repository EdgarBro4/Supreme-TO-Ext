(() => {
  const S = window.__tankFilter;
  if (!S) return {err:'no S'};
  if (window.__tankCapV === 3 && S.v3) return {ok:true, already:true};
  const upgrade=window.__tankCapV===2 && !!S.v3;
  if(!upgrade) S.v3 = {frames:[], cur:null, frameId:0, maxFrames:12, progSig:new WeakMap(), progInfo:new WeakMap(), dbg:{posLoc:0,boundsOk:0,boundsFail:0,bufRead:0,vapPos:0,vapAny:0,tankWithBounds:0,tankNoBounds:0,tankAttribs:null}};
  window.__tankCapV=3;
  const V = S.v3;
  const pstate = new WeakMap();
  const bufBounds = new WeakMap();
  const glState = new WeakMap(); // gl -> {curBuf, curVao, vaoMap:WeakMap, defaultVao}
  function ps(prog){ let s=pstate.get(prog); if(!s){s={}; pstate.set(prog,s);} return s; }
  function gs(gl){
    let s=glState.get(gl);
    if(!s){ s={curBuf:null, curVao:null, vaoMap:new WeakMap(), defaultVao:{posBuf:null,posBounds:null,posStride:0,posOffset:0}, fb:null}; glState.set(gl,s); }
    return s;
  }
  function vs(gl){ const g=gs(gl); const k=g.curVao||g.defaultVao; if(g.curVao){ let v=g.vaoMap.get(g.curVao); if(!v){v={posBuf:null,posBounds:null,posStride:0,posOffset:0}; g.vaoMap.set(g.curVao,v);} return v; } return g.defaultVao; }
  function calcBounds(data, strideFloats, offsetFloats){
    try {
      let f;
      if (data instanceof Float32Array) f=data;
      else if (data instanceof ArrayBuffer) f=new Float32Array(data);
      else if (ArrayBuffer.isView(data) && data.buffer) f=new Float32Array(data.buffer, data.byteOffset, Math.floor(data.byteLength/4));
      else return null;
      if (f.length < 3) return null;
      const stride = strideFloats>0 ? strideFloats : 3;
      const off = offsetFloats>0 ? offsetFloats : 0;
      let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
      let count=0;
      for(let i=off; i+2<f.length; i+=stride){
        const x=f[i], y=f[i+1], z=f[i+2];
        if(!isFinite(x)||!isFinite(y)||!isFinite(z)) continue;
        if(x<minX) minX=x; if(x>maxX) maxX=x;
        if(y<minY) minY=y; if(y>maxY) maxY=y;
        if(z<minZ) minZ=z; if(z>maxZ) maxZ=z;
        count++;
        if(count>200000) break;
      }
      if(count===0) return null;
      return {min:[minX,minY,minZ], max:[maxX,maxY,maxZ], count};
    } catch(e){ return null; }
  }
  function isWorld(m){ return m.length===16 && Math.abs(m[15]-1)<1e-3 && Math.abs(m[3])<1e-3 && Math.abs(m[7])<1e-3 && Math.abs(m[11])<1e-3; }
  function isMvp(m){ if(m.length!==16) return false; if(Math.abs(m[11]+1)<1e-3 && Math.abs(m[15])<1e-3) return true; if(Math.abs(m[11]-1)<1e-3 && Math.abs(m[15])<1e-3) return true; if(Math.abs(m[15]-1)>0.1) return true; return false; }
  function progIsTank(gl, prog) {
    let sig = V.progSig.get(prog);
    if (sig !== undefined) return sig;
    try {
      const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
      let hasPaint=false, hasMwm=false, hasMvp=false, hasSpec=false, hasPaintUV=false, hasEm=false, hasBone=false;
      for (let i=0;i<n;i++) {
        const u = gl.getActiveUniform(prog,i); if(!u) continue;
        const nm=u.name;
        if (nm==='paintTexture') hasPaint=true;
        if (nm==='modelToWorldMatrix') hasMwm=true;
        if (nm==='mvp') hasMvp=true;
        if (nm==='specularTexture') hasSpec=true;
        if (nm==='paintUVScale') hasPaintUV=true;
        if (nm.indexOf('emissionColor')===0) hasEm=true;
        if (nm.indexOf('boneMatrices')===0) hasBone=true;
      }
      sig = (hasPaint && hasMwm && hasMvp && (hasSpec || hasPaintUV || hasEm || hasBone));
      V.progSig.set(prog, sig);
      return sig;
    } catch(e){ V.progSig.set(prog,false); return false; }
  }
  function onUM(gl, loc, transpose, data) {
    if(!data) return;
    const len=data.length||(data.byteLength/4);
    if(len!==16) return;
    const prog = gl.getParameter(gl.CURRENT_PROGRAM); if(!prog) return;
    const s = ps(prog);
    const m = (data instanceof Float32Array)?data:new Float32Array(data);
    if (isWorld(m)) {
      // world matrix: keep translation + full matrix for orientation
      s.lastWorld=[m[12],m[13],m[14]];
      s.lastWorldFull=Array.from(m);
      s.wc=(s.wc||0)+1;
    } else if (isMvp(m)) {
      s.lastMvp=[m[12],m[13],m[14],m[15]];
      s.lastMvpFull=Array.from(m);
    }
    s.mc=(s.mc||0)+1;
  }
  // capture color-ish uniforms per program (for team/glow analysis)
  const unameMaps = new WeakMap();
  function uniformName(gl, prog, loc) {
    let m = unameMaps.get(prog);
    if (!m) {
      m = new WeakMap();
      try {
        const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < n; i++) {
          const u = gl.getActiveUniform(prog, i);
          if (!u) continue;
          let l = null;
          try { l = gl.getUniformLocation(prog, u.name); } catch (e) {}
          if (l) m.set(l, u.name);
        }
      } catch (e) {}
      unameMaps.set(prog, m);
    }
    try { return m.get(loc) || ''; } catch (e) { return ''; }
  }
  function onColorUniform(gl, loc, vals) {
    const prog = gl.getParameter(gl.CURRENT_PROGRAM); if(!prog) return;
    const s = ps(prog);
    if (!s.colors) { s.colors = []; s.colorNames = []; }
    s.colors.push(Array.from(vals));
    s.colorNames.push(uniformName(gl, prog, loc));
  }
  function onDraw(gl) {
    const prog = gl.getParameter(gl.CURRENT_PROGRAM); if(!prog) return;
    const s = pstate.get(prog); if(!s) return;
    if (s.lastMvp || s.lastWorld) {
      const isTank = progIsTank(gl, prog);
      if (!V.cur) V.cur={draws:[], tankDraws:[], t:Date.now(), fb:!!gs(gl).fb};
      let localBounds = null;
      if (isTank) {
        const vst = vs(gl);
        localBounds = vst.posBounds || s.posBounds || null;
        if (!localBounds) {
          try {
            const posLoc = getPosLoc(gl, prog);
            const loc = posLoc>=0 ? posLoc : 0;
            const buf = gl.getVertexAttrib(loc, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING);
            const strideBytes = gl.getVertexAttrib(loc, gl.VERTEX_ATTRIB_ARRAY_STRIDE) || 12;
            const offBytes = gl.getVertexAttribOffset(loc, gl.VERTEX_ATTRIB_ARRAY_POINTER) || 0;
            const type = gl.getVertexAttrib(loc, gl.VERTEX_ATTRIB_ARRAY_TYPE);
            const size = gl.getVertexAttrib(loc, gl.VERTEX_ATTRIB_ARRAY_SIZE);
            if (buf && (type===gl.FLOAT||type===gl.HALF_FLOAT) && size>=3) {
              localBounds = readBounds(gl, buf, strideBytes, offBytes);
              if (localBounds) { vst.posBounds=localBounds; vst.posBuf=buf; }
            }
          } catch(e){}
        }
        if (localBounds) V.dbg.tankWithBounds++; else V.dbg.tankNoBounds++;
        if (!V.dbg.tankAttribs) {
          try {
            const n=gl.getProgramParameter(prog, gl.ACTIVE_ATTRIBUTES);
            const attrs=[];
            for(let i=0;i<n;i++){ const a=gl.getActiveAttrib(prog,i); if(a) attrs.push({name:a.name,size:a.size,type:a.type,loc:gl.getAttribLocation(prog,a.name)}); }
            V.dbg.tankAttribs=attrs;
          } catch(e){}
        }
      }
      const rec = {isTank, fb:!!gs(gl).fb, mwm:s.lastWorld, mwmFull:s.lastWorldFull, mvp:s.lastMvp, mvpFull:s.lastMvpFull, wc:s.wc||0, colors:s.colors, colorNames:s.colorNames, localBounds};
      V.cur.draws.push(rec);
      if (isTank) V.cur.tankDraws.push(rec);
      if(isTank && !rec.fb && rec.mwm && rec.localBounds && gl.beginQuery && S.visibility){
        try { measure(gl,rec); } catch {}
      }
    }
    s.lastWorld=null; s.lastWorldFull=null; s.lastMvp=null; s.lastMvpFull=null; s.wc=0; s.mc=0; s.colors=null; s.colorNames=null;
  }
  // Issue asynchronous queries around existing draws; never wait for GPU readback.
  const batches=new WeakMap();
  function measure(gl,rec){
    const now=performance.now();
    let b=batches.get(gl);
    if(!b){b={next:0};batches.set(gl,b);}
    if(b.frame!==V.cur){
      if(now<b.next || b.pending) return;
      b.frame=V.cur;b.next=now+70;b.pending=[];
      const collect=()=>{
        if(gl.isContextLost()){b.pending=null;return;}
        b.pending=b.pending.filter(({q,r})=>{
          if(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE) && performance.now()<b.next+200) return true;
          if(gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)) r.seen=!!gl.getQueryParameter(q,gl.QUERY_RESULT);
          gl.deleteQuery(q);return false;
        });
        if(b.pending.length) requestAnimationFrame(collect);
        else {S.visFrame=b.frame;b.pending=null;}
      };
      requestAnimationFrame(collect);
    }
    if(!b.pending || b.pending.length>=192 || !gl.isEnabled(gl.DEPTH_TEST) ||
       gl.getQuery(gl.ANY_SAMPLES_PASSED,gl.CURRENT_QUERY) ||
       gl.getQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE,gl.CURRENT_QUERY)) return;
    const q=gl.createQuery();
    if(!q) return;
    gl.beginQuery(gl.ANY_SAMPLES_PASSED,q);
    b.pending.push({q,r:rec});
    b.running=true;
  }
  function wrappedDraw(original){
    return function(...args){
      try{onDraw(this);}catch{}
      const batch=batches.get(this);
      if(!batch?.running) return original.apply(this,args);
      try{return original.apply(this,args);}
      finally{batch.running=false;this.endQuery(this.ANY_SAMPLES_PASSED);}
    };
  }
  if(upgrade){
    // Keep the existing buffer and shader caches when updating a running tab.
    const proto=WebGL2RenderingContext.prototype;
    if(!proto.drawElements.toString().includes('batch.running')){
      const programs=new WeakMap(),use=proto.useProgram;
      proto.useProgram=function(p){programs.set(this,p);return use.call(this,p);};
      for(const name of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','drawRangeElements']){
        const draw=proto[name];
        if(!draw) continue;
        proto[name]=function(...args){
          const frame=V.cur;
          if(!S.visibility || !frame || !V.progSig.get(programs.get(this))) return draw.apply(this,args);
          const count=frame.tankDraws.length;
          try{
            if(!this.getParameter(this.DRAW_FRAMEBUFFER_BINDING)) measure(this,null);
          }catch{}
          const batch=batches.get(this);
          if(!batch?.running) return draw.apply(this,args);
          try{return draw.apply(this,args);}
          finally{
            batch.running=false;
            this.endQuery(this.ANY_SAMPLES_PASSED);
            const entry=batch.pending.at(-1);
            entry.r=frame.tankDraws[count];
            if(!entry.r){this.deleteQuery(entry.q);batch.pending.pop();}
          }
        };
      }
    }
    return {ok:true,upgraded:true};
  }
  function onClear(gl, mask) {
    if (mask & 0x4000) {
      let vp = null;
      try { vp = Array.from(gl.getParameter(gl.VIEWPORT) || []); } catch(e){}
      if (V.cur && V.cur.draws.length) { V.cur.t=Date.now(); V.frames.push(V.cur); if(V.frames.length>V.maxFrames) V.frames.shift(); }
      V.cur={draws:[], tankDraws:[], t:Date.now(), fb:!!gs(gl).fb, vp}; V.frameId++;
    }
  }
  for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
    const ou=proto.uniformMatrix4fv; proto.uniformMatrix4fv=function(loc,transpose,data){ const r=ou.call(this,loc,transpose,data); try{onUM(this,loc,transpose,data);}catch(e){} return r; };
    proto.drawElements=wrappedDraw(proto.drawElements);
    proto.drawArrays=wrappedDraw(proto.drawArrays);
    const oc=proto.clear; proto.clear=function(mask){ try{onClear(this,mask);}catch(e){} return oc.apply(this,arguments); };
    // color-ish uniforms: 3f/4f (vec3/vec4)
    if (proto.uniform3f) { const o=proto.uniform3f; proto.uniform3f=function(loc,a,b,c){ const r=o.call(this,loc,a,b,c); try{onColorUniform(this,loc,[a,b,c]);}catch(e){} return r; }; }
    if (proto.uniform4f) { const o=proto.uniform4f; proto.uniform4f=function(loc,a,b,c,d){ const r=o.call(this,loc,a,b,c,d); try{onColorUniform(this,loc,[a,b,c,d]);}catch(e){} return r; }; }
    if (proto.uniform3fv) { const o=proto.uniform3fv; proto.uniform3fv=function(loc,v){ const r=o.call(this,loc,v); try{onColorUniform(this,loc,v);}catch(e){} return r; }; }
    if (proto.uniform4fv) { const o=proto.uniform4fv; proto.uniform4fv=function(loc,v){ const r=o.call(this,loc,v); try{onColorUniform(this,loc,v);}catch(e){} return r; }; }

    // framebuffer tracking: shadow maps render to FBOs, the main camera to null
    const obf=proto.bindFramebuffer; if(obf) proto.bindFramebuffer=function(target,fb){ const r=obf.call(this,target,fb); try{ gs(this).fb=fb||null; }catch(e){} return r; };

    // buffer/attrib hooks for local AABB
    const ob=proto.bindBuffer; proto.bindBuffer=function(target,buffer){ const r=ob.call(this,target,buffer); try{ if(target===this.ARRAY_BUFFER) gs(this).curBuf=buffer; }catch(e){} return r; };

    function getPosLoc(gl, prog){
      const info = V.progInfo.get(prog) || {};
      if (info.posLoc !== undefined) return info.posLoc;
      let loc = -1;
      try { loc = gl.getAttribLocation(prog, 'position'); } catch(e){}
      if (loc < 0) { try { loc = gl.getAttribLocation(prog, 'aPosition'); } catch(e){} }
      if (loc < 0) { try { loc = gl.getAttribLocation(prog, 'a_position'); } catch(e){} }
      if (loc < 0) { try { loc = gl.getAttribLocation(prog, 'vertexPosition'); } catch(e){} }
      info.posLoc = loc; V.progInfo.set(prog, info);
      if(loc>=0) V.dbg.posLoc++;
      return loc;
    }

    function readBounds(gl, buf, strideBytes, offsetBytes){
      try {
        if (!buf) return null;
        const key = strideBytes+':'+offsetBytes;
        let m = bufBounds.get(buf);
        // bufBounds: store as Map-like by key? We'll store object {key: bounds}
        if (m && m.__map && m.__map[key]) return m.__map[key];
        const size = gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE);
        if (!size || size < 12) return null;
        const maxRead = Math.min(size, 512*1024); // cap read
        const dst = new Uint8Array(maxRead);
        // getBufferSubData requires buffer bound
        const prev = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
        if (prev !== buf) gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.getBufferSubData(gl.ARRAY_BUFFER, 0, dst);
        if (prev !== buf) gl.bindBuffer(gl.ARRAY_BUFFER, prev);
        const f = new Float32Array(dst.buffer, dst.byteOffset, Math.floor(dst.byteLength/4));
        const strideF = strideBytes>0 ? Math.floor(strideBytes/4) : 3;
        const offF = Math.floor(offsetBytes/4);
        let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity, count=0;
        for(let i=offF; i+2<f.length; i+=strideF){
          const x=f[i],y=f[i+1],z=f[i+2];
          if(!isFinite(x)||!isFinite(y)||!isFinite(z)) continue;
          if(Math.abs(x)>1e6||Math.abs(y)>1e6||Math.abs(z)>1e6) continue;
          if(x<minX)minX=x; if(x>maxX)maxX=x;
          if(y<minY)minY=y; if(y>maxY)maxY=y;
          if(z<minZ)minZ=z; if(z>maxZ)maxZ=z;
          count++;
        }
        if(count<3){ V.dbg.boundsFail++; return null; }
        const b = {min:[minX,minY,minZ], max:[maxX,maxY,maxZ], count};
        V.dbg.boundsOk++;
        let store = bufBounds.get(buf);
        if(!store || !store.__map) store = {__map:{}};
        store.__map[key]=b; bufBounds.set(buf, store);
        return b;
      } catch(e){ return null; }
    }

    const obd=proto.bufferData; proto.bufferData=function(target,data,usage){ const r=obd.apply(this,arguments); try{
      if(target===this.ARRAY_BUFFER){
        const buf=gs(this).curBuf; if(buf) bufBounds.delete(buf); // invalidate cached bounds
      }
    }catch(e){} return r; };
    const obsd=proto.bufferSubData; if(obsd) proto.bufferSubData=function(target,offset,data){ const r=obsd.apply(this,arguments); try{
      if(target===this.ARRAY_BUFFER){ const buf=gs(this).curBuf; if(buf) bufBounds.delete(buf); }
    }catch(e){} return r; };

    const obva=proto.bindVertexArray; if(obva) proto.bindVertexArray=function(vao){ const r=obva.call(this,vao); try{ gs(this).curVao=vao||null; }catch(e){} return r; };

    const ovap=proto.vertexAttribPointer; proto.vertexAttribPointer=function(index,size,type,normalized,stride,offset){ const r=ovap.apply(this,arguments); try{
      V.dbg.vapAny++;
      if(size<3) return r;
      if(type!==this.FLOAT && type!==this.HALF_FLOAT) return r;
      const prog=this.getParameter(this.CURRENT_PROGRAM); if(!prog) return r;
      const posLoc=getPosLoc(this,prog);
      const isPos = (posLoc>=0 ? index===posLoc : index===0);
      if(!isPos) return r;
      V.dbg.vapPos++;
      const g=gs(this); const buf=g.curBuf; if(!buf) return r;
      const strideBytes = stride>0 ? stride : size*(type===this.FLOAT?4:2);
      const offBytes = offset||0;
      V.dbg.bufRead++;
      const b = readBounds(this, buf, strideBytes, offBytes);
      const vst=vs(this); vst.posBuf=buf; vst.posStride=strideBytes; vst.posOffset=offBytes; vst.posBounds=b;
      const s=ps(prog); s.posBuf=buf; s.posBounds=b;
    }catch(e){} return r; };
  }
  const gl2=WebGL2RenderingContext.prototype;
  for (const n of ['drawElementsInstanced','drawArraysInstanced','drawRangeElements']) { const o=gl2[n]; if(o) gl2[n]=wrappedDraw(o); }
  return {ok:true};
})()
