// Software 3D renderer for devices without WebGL. Geometry uses the same world
// coordinates as the physics engine (+y up, forward along -z).
const NEAR = 0.16;
const clamped = (x, a, b) => Math.max(a, Math.min(x, b));
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const blend = (a, b, t) => a.map((n, i) => Math.round(n + (b[i] - n) * t));

function randomSequence(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Clip before perspective division, including faces crossed by the camera.
function clipNear(points) {
  const output = [];
  let a = points[points.length - 1];
  for (const b of points) {
    if ((a[2] >= NEAR) !== (b[2] >= NEAR)) {
      const k = (NEAR - a[2]) / (b[2] - a[2]);
      output.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, NEAR]);
    }
    if (b[2] >= NEAR) output.push(b);
    a = b;
  }
  return output;
}

function face(points, color, normal) {
  const center = [0, 1, 2].map(i => points.reduce((n, p) => n + p[i], 0) / points.length);
  return { points, color, center, normal, marks: [] };
}

function mark(surface, points, color) {
  surface.marks.push({ points, color });
}

function cityBlock(faces, x, top, z, w, h, d, palette) {
  const l = x - w / 2, r = x + w / 2, b = top - h, f = z + d / 2, k = z - d / 2;
  const front = face([[l,b,f],[r,b,f],[r,top,f],[l,top,f]], palette[1], [0,0,1]);
  const back = face([[r,b,k],[l,b,k],[l,top,k],[r,top,k]], palette[1], [0,0,-1]);
  const left = face([[l,b,k],[l,b,f],[l,top,f],[l,top,k]], palette[2], [-1,0,0]);
  const right = face([[r,b,f],[r,b,k],[r,top,k],[r,top,f]], palette[2], [1,0,0]);
  const roof = face([[l,top,k],[r,top,k],[r,top,f],[l,top,f]], palette[0], [0,1,0]);
  faces.push(front, back, left, right, roof);
  return { front, back, left, right, roof };
}

function rect(surface, u0, v0, u1, v1, color) {
  const [a, b, , c] = surface.points;
  const uv = (u, v) => a.map((n, i) => n + (b[i] - n) * u + (c[i] - n) * v);
  mark(surface, [uv(u0,v0),uv(u1,v0),uv(u1,v1),uv(u0,v1)], color);
}

const concrete = ['#c5ccd0','#8796a0','#697d8a'];
const metal = ['#a6b4b9','#758b97','#536f7f'];
const charcoal = ['#555d5b','#3e4d51','#303e42'];
const yellow = ['#ffe447','#ffc92e','#d2a128'];
const aqua = ['#94fff3','#4ee4d5','#2aa7a1'];
const cranberry = ['#cb7154','#a64f3f','#803f37'];
const cabin = ['#dac8a8','#b0a28f','#90897f'];
const windowBlue = '#7196aa';

function addSkyline(scene, level, rand) {
  const port = level.id === 2;
  const minX = Math.min(...level.platforms.map(p => p.x - p.w/2));
  const maxX = Math.max(...level.platforms.map(p => p.x + p.w/2));
  const palettes = port ? [cabin, metal, cranberry] : [
    ['#d8e2e4','#a1b7c0','#8aa7b6'], ['#c5d7df','#8da9ba','#718fa3'],
    ['#b9d2db','#8da6b1','#7393a5'], ['#c6cfd2','#a4b2bb','#859ca6'],
  ];
  function tower(x, z, distant) {
    const tall = port && !distant ? 0.36 : 1;
    const w = distant ? 13 + rand()*18 : 9 + rand()*10;
    const d = 9 + rand()*14;
    const y = -18 + rand()*(distant ? 73 : 36)*tall;
    const h = 40 + y;
    const color = palettes[Math.floor(rand()*palettes.length)];
    const block = cityBlock(scene, x, y, z, w, h, d, color);
    const interval = distant ? 6.2 : 3.2;
    const rows = Math.floor(h/interval);
    for (const side of [block.front, block.left, block.right]) {
      for (let row = 1; row < rows; row++) {
        const v = row * interval / h;
        rect(side, .065, v, .935, v + Math.min(.04,.8/h), distant ? '#8ca6b4' : windowBlue);
      }
      if (!distant) {
        for (let col = 1; col <= 3; col++) rect(side, col*.235, .05, col*.235+.023, .985, side.color);
      }
    }
    if (rand()>.5) cityBlock(scene, x-w*.12, y+1.8, z+d*.1, w*.36, 1.8, d*.41, color);
    if (rand()>.77) cityBlock(scene, x, y+5.3, z, .23, 5.3, .23, metal);
  }
  for (const direction of [-1, 1]) {
    for (let row=0;row<3;row++) {
      for (let z=31;z>level.finishZ-120;z-=18+rand()*13) {
        const x = (direction < 0 ? minX : maxX) + direction * (17+row*31+rand()*16);
        tower(x, z+rand()*8, row===2);
      }
    }
  }
  for (let x=-150; x<155; x+=13+rand()*13) tower(x, level.finishZ-90-rand()*80, true);
  if (port) {
    for (let i=0; i<4; i++) {
      const x = i%2 ? minX-10 : maxX+15, z = 10-i*39, y = 15 + i%2*4;
      cityBlock(scene,x,y,z,.8,y+30,1.4,cranberry);
      cityBlock(scene,x-4,y,z,17,.65,1.2,cranberry);
      cityBlock(scene,x-11,y-5,z,.12,9,.12,charcoal);
      cityBlock(scene,x+2,y+1.2,z,2.6,1.3,1.6,cabin);
    }
  }
}

function addPlatform(scene, p, next, i, level) {
  const port = level.id === 2, y = p.y;
  const base = port ? [metal,cranberry,cabin][i%3] : concrete;
  const block = cityBlock(scene,p.x,y,p.z,p.w,33+y,p.d,base);
  const edge = port ? '#596b70' : '#718896';
  for (const side of [block.front,block.back,block.left,block.right]) {
    rect(side,0,.965,1,.987,edge);
    rect(side,0,.987,1,1,'#d2d5cf');
    for (let k=1; k<9; k++) rect(side, k/9,.13,k/9+.009,.958,edge);
    if (!port) for (let k=1; k<8; k++) rect(side, .045,k*.118,.955,k*.118+.021,'#5d7787');
  }
  const roof = block.roof;
  for (let k=1; k<4; k++) rect(roof,k/4-.002,0,k/4+.002,1,'#a8b7bd');
  for (let k=1; k<6; k++) rect(roof,0,k/6-.0015,1,k/6+.0015,'#acbac0');
  for (const side of [.026,.965]) rect(roof,side,.02,side+.012,.98,'#ecebdc');
  rect(roof,.055,.029,.945,.052,'#333e43');
  const count = Math.floor(p.w/.66);
  for (let n=0; n<count; n++) {
    const u=.055+.89*n/count;
    rect(roof,u,.029,u+.5/count,.052,'#ffcf2e');
  }
  if (next) {
    const angle = Math.atan2(next.x-p.x,p.z-next.z), co=Math.cos(angle), si=Math.sin(angle);
    const chevron = [[-.93,.55],[0,-.32],[.93,.55],[.93,-.03],[0,-.91],[-.93,-.03]];
    for (const offset of [.25,-.8]) {
      const points=chevron.map(([x,z])=>[p.x+co*x-si*(z+offset),y+.02,p.z+si*x+co*(z+offset)]);
      mark(roof,points,'#ffda31');
    }
  }
  // Keep mechanical plant and parapets clear of the intended path.
  const side = i%2 ? 1 : -1, x = p.x + side*(p.w/2-.74), z=p.z + p.d*.2;
  if (p.w>7.3 && !p.finish) {
    const unit=cityBlock(scene,x,y+.64,z,1.05,.64,1.36,metal);
    for(let k=1;k<7;k++) rect(unit.roof,.12,k/8,.88,k/8+.039,'#546d77');
    cityBlock(scene,x,y+.32,z-1.68,.24,.32,1.9,metal);
  }
  if (p.checkpoint || p.finish) {
    const gz = p.finish ? level.finishZ : p.z + p.d*.3;
    const span=p.w*(p.finish ? .7 : .79), ht=p.finish ? 3.5 : 1.64;
    for(const dir of [-1,1]) {
      const post=cityBlock(scene,p.x+dir*span/2,y+ht,gz,.21,ht,.23,p.finish?charcoal:aqua);
      rect(post.front,0,.65,1,.94,p.finish?'#ffdf3a':'#c4fff8');
    }
    if (p.finish) {
      const board=cityBlock(scene,p.x,y+ht,gz,span+.24,.59,.25,charcoal);
      for(let k=0;k<22;k++) for(let j=0;j<2;j++) {
        if((k+j)%2===0) rect(board.front,k/22,j*.5,(k+1)/22,(j+1)*.5,'#fff4dc');
      }
      // A high-contrast finish line remains visible at close range.
      const v=(gz-(p.z-p.d/2))/p.d;
      for(let k=0;k<20;k++) for(let j=0;j<2;j++) rect(roof,.07+k*.043,v+j*.021,.07+(k+1)*.043,v+(j+1)*.021,(k+j)%2?'#303b3d':'#f8f2dc');
    }
  }
}

export class LiteWorld {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    if (!this.ctx) throw new Error('Canvas 2D er utilgjengelig.');
    this.camera = {x:0,y:5,z:10,yaw:0,pitch:-.2};
    this.cache = new Map();
    this.scene = [];
  }
  setLevel(level) {
    this.level = level;
    this.scene = [];
    this.cache.clear();
    this.haze = rgb(level.id===2?'#e1bfa4':'#bed4df');
    addSkyline(this.scene,level,randomSequence(1741+level.id));
    level.platforms.forEach((p,i)=>addPlatform(this.scene,p,level.platforms[i+1],i,level));
  }
  setView(player,mode,t) {
    this.player=player;
    this.time=t;
    this.mode=mode;
    if (mode==='ready') {
      const p=this.level.platforms[0];
      const drift=Math.sin(t*.12)*.35;
      this.camera={x:p.x+6+drift,y:p.y+7.4,z:p.z+p.d*.65+3,yaw:.225,pitch:-.26};
    } else {
      this.camera={x:player.x,y:player.y+1.62,z:player.z,yaw:player.yaw,pitch:player.pitch};
    }
  }
  transform(point) {
    const c=this.camera, x=point[0]-c.x, y=point[1]-c.y, z=point[2]-c.z;
    const depth=-this.sy*x-this.cy*z;
    return [this.cy*x-this.sy*z,this.cp*y-this.sp*depth,depth*this.cp+y*this.sp];
  }
  polygon(points,alreadyTransformed=false) {
    let cameraPoints=alreadyTransformed?points:points.map(p=>this.transform(p));
    if (cameraPoints.some(p=>p[2]<NEAR)) cameraPoints=clipNear(cameraPoints);
    if(cameraPoints.length<3) return false;
    const projected = cameraPoints.map(([x,y,z])=>[this.w/2+x*this.f/z,this.h/2-y*this.f/z]);
    if(projected.every(p=>p[0]<0)||projected.every(p=>p[0]>this.w)||projected.every(p=>p[1]<0)||projected.every(p=>p[1]>this.h)) return false;
    const g=this.ctx;
    g.beginPath();
    g.moveTo(...projected[0]);
    for(let i=1;i<projected.length;i++) g.lineTo(...projected[i]);
    g.closePath();
    return true;
  }
  tint(color,depth) {
    const band=Math.min(40, Math.floor(Math.max(0,depth-14)/5)), key=color+band;
    if(!this.cache.has(key)) {
      const out=blend(rgb(color),this.haze,1-Math.exp(-band*.038));
      this.cache.set(key,'rgb('+out.join(',')+')');
    }
    return this.cache.get(key);
  }
  drawSky() {
    const g=this.ctx, port=this.level.id===2;
    const horizon=this.h/2+this.f*Math.tan(this.camera.pitch);
    const gradient=g.createLinearGradient(0,horizon-this.h*.87,0,horizon+this.h*.64);
    gradient.addColorStop(0,port?'#899cb7':'#5e94b7');
    gradient.addColorStop(.48,port?'#e0af90':'#aed2e6');
    gradient.addColorStop(.61,port?'#f4cba2':'#dce9ea');
    gradient.addColorStop(1,port?'#987b71':'#8ba7b6');
    g.fillStyle=gradient;
    g.fillRect(0,0,this.w,this.h);
    const sx=this.transform([this.camera.x-210,this.camera.y+92,this.camera.z-440]);
    if(sx[2]>0) {
      const x=this.w/2+sx[0]*this.f/sx[2], y=this.h/2-sx[1]*this.f/sx[2];
      const glow=g.createRadialGradient(x,y,0,x,y,this.h*.32);
      glow.addColorStop(0,port?'rgba(255,227,155,.65)':'rgba(250,253,233,.37)');
      glow.addColorStop(1,'rgba(253,244,211,0)');
      g.fillStyle=glow;g.fillRect(0,0,this.w,this.h);
      if(port) {g.beginPath();g.arc(x,y,this.h*.035,0,Math.PI*2);g.fillStyle='#ffe2a7';g.fill();}
    }
    if(this.polygon([[-320,-35,-470],[320,-35,-470],[320,-35,280],[-320,-35,280]])) {
      g.fillStyle=port?'#809696':'#9faeb4';
      g.fill();
    }
  }
  collectible(item,i) {
    const t=this.time, b=Math.sin(t*2.7+i)*.14, pts=[];
    for (let k=0;k<4;k++) {
      const a=t*1.23+k*Math.PI/2;
      pts.push([item.x+Math.cos(a)*.57,item.y+b,item.z+Math.sin(a)*.57]);
    }
    const top=[item.x,item.y+b+.77,item.z], bottom=[item.x,item.y+b-.63,item.z];
    const pal=item.type==='jump'?aqua:yellow, facets=[];
    for(let k=0;k<4;k++) {
      const a=pts[k], o=pts[(k+1)%4];
      facets.push(face([a,o,top],pal[k%2],null),face([a,o,bottom],pal[k%2+1],null));
    }
    return facets;
  }
  render() {
    if(!this.level || !this.player) return;
    const c=this.canvas, g=this.ctx, w=c.clientWidth || 640, h=c.clientHeight || 360;
    const dpr=Math.min(globalThis.devicePixelRatio||1,1.5);
    if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)) {
      c.width=Math.round(w*dpr); c.height=Math.round(h*dpr);
    }
    this.w=w;this.h=h;this.f=h/(2*Math.tan((this.mode==='ready'?61:72)*Math.PI/360));
    this.cy=Math.cos(this.camera.yaw);this.sy=Math.sin(this.camera.yaw);
    this.cp=Math.cos(this.camera.pitch);this.sp=Math.sin(this.camera.pitch);
    g.setTransform(c.width/w,0,0,c.height/h,0,0);
    this.drawSky();
    const objects=this.scene.slice();
    this.level.pickups.forEach((item,i)=>{
      if(!this.player.collected.has(i)) objects.push(...this.collectible(item,i));
    });
    const visible=[];
    for(const surface of objects) {
      const [x,y,z]=surface.center,n=surface.normal,cam=this.camera;
      if(n && n[0]*(cam.x-x)+n[1]*(cam.y-y)+n[2]*(cam.z-z)<=0) continue;
      const points = surface.points.map(p=>this.transform(p));
      if(points.every(p=>p[2]<NEAR)) continue;
      const depth=points.reduce((sum,p)=>sum+p[2],0)/points.length;
      visible.push({surface,points,depth});
    }
    visible.sort((a,b)=>b.depth-a.depth);
    for(const {surface,points,depth} of visible) {
      if(!this.polygon(points,true)) continue;
      g.fillStyle=this.tint(surface.color,depth);g.fill();
      for(const m of surface.marks) if(this.polygon(m.points)) {
        g.fillStyle=this.tint(m.color,depth);g.fill();
      }
    }
  }
}
