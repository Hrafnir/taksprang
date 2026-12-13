import fjell from './assets/fjell.webp';
import skumring from './assets/skumring.webp';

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
  const palettes = port ? [
    ['#596480','#323e61','#293650'], ['#52546a','#414973','#212743'], ['#cd7951','#7a4452','#522947']
  ] : [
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
        const glass = port ? (row % 4 === 0 ? '#dd9668' : '#6482ac') : windowBlue;
        rect(side, .065, v, .935, v + Math.min(.04,.8/h), glass);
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
  const base = port ? ['#778399','#4b5573','#394361'] : concrete;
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
      const arrowZ = p.z - p.d/2 + 3.6;
      const points=chevron.map(([x,z])=>[p.x+co*x-si*(z+offset),y+.02,arrowZ+si*x+co*(z+offset)]);
      mark(roof,points,next.dropLanding ? '#82fedd' : '#dcff31');
    }
  }
  // Keep mechanical plant and parapets clear of the intended path.
  const side = i%2 ? 1 : -1, x = p.x + side*(p.w/2+.64), z=p.z + p.d*.2;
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
  return roof;
}

// These surfaces are also batched by the WebGL renderer, keeping visible extents
// and painted instructions identical across both graphics modes.
function polygonMark(surface, uv, color) {
  const [a,b,,d]=surface.points;
  mark(surface,uv.map(([u,v])=>a.map((n,i)=>n+(b[i]-n)*u+(d[i]-n)*v)),color);
}

function verticalChevron(surface,u,v,halfW,height,up,color) {
  const t=height*.39, h=up?height:-height, tY=up?t:-t;
  polygonMark(surface,[[u-halfW,v],[u,v+h],[u,v+h-tY],[u-halfW,v-tY]],color);
  polygonMark(surface,[[u,v+h],[u+halfW,v],[u+halfW,v-tY],[u,v+h-tY]],color);
}

function diagonalStrip(surface,from,to,count,base,accent) {
  rect(surface,0,from,1,to,base);
  const step=1/count;
  for(let i=0;i<count;i++) {
    const x=i*step;
    polygonMark(surface,[[x,from],[x+step*.44,from],[x+step*.89,to],[x+step*.45,to]],accent);
  }
}

function addClimbWall(scene, o) {
  const {x, y, z, w, h, d} = o;
  const panel = cityBlock(scene, x, y+h, z, w, h, d, ['#465666','#314258','#233244']);
  const lime = '#dbff39';
  for (const side of [panel.front, panel.back]) {
    // Cladding, inlaid composite pads and a reflective sill span both faces.
    rect(side, 0, 0, 1, .12, '#182532');
    for (let i=0; i<8; i++) {
      const u = i/8;
      const shade = i%2 ? '#9babb3' : '#b1bfc5';
      rect(side, u+.002, .11, u+.123, .91, shade);
      rect(side, u+.003, .11, u+.007, .91, '#76878f');
      rect(side, u+.002, .89, u+.123, .92, '#73868e');
      for (const v of [.16,.81]) {
        rect(side,u+.013,v,u+.019,v+.028,'#566678');
        rect(side,u+.106,v,u+.112,v+.028,'#566678');
      }
    }
    rect(side, 0, .923, 1, .98, lime);
    for (const origin of [0,.82]) {
      rect(side, origin,.10,origin+.18,.91,'#25354b');
      for (let i=0; i<3; i++) {
        const a=origin+.012+i*.034;
        polygonMark(side,[[a,.1],[a+.021,.1],[a+.086,.91],[a+.065,.91]],i===0 ? '#546778' : '#42576c');
      }
    }
    const center = 1.21/w;
    rect(side,.5-center,.065,.5+center,.917,'#192633');
    rect(side,.5-center,.065,.5-center+.006,.917,lime);
    rect(side,.5+center-.006,.065,.5+center,.917,lime);
    for (const v of [.33,.54]) verticalChevron(side,.5,v,.77/w,.21,true,lime);
    for (let i=0; i<5; i++) {
      const u=.5+(i-2)*.018;
      rect(side,u-.005,.14,u+.005,.16,'#7e8e9d');
    }
  }
  rect(panel.roof,0,.82,1,1,lime);
  rect(panel.roof,0,.06,1,.10,'#c6cfcc');
  for (const side of [-1,1]) {
    for (const rail of [1.83,3.27]) {
      const px = x+side*rail;
      const rack = cityBlock(scene,px,y+h*.905,z+d/2+.026,.18,h*.8,.066,charcoal);
      rect(rack.front,.26,0,.70,1,'#627987');
      for (let row=0; row<4; row++) {
        const py=y+h*(.19+.207*row);
        const cx=px+side*((row%2 ? .10 : -.10)*(rail>2 ? -1 : 1));
        const grip=cityBlock(scene,cx,py+.093,z+d/2+.113,.70,.186,.17,
          ['#ecff82',lime,'#91b127']);
        rect(grip.front,.04,.06,.96,.25,'#9eb22e');
        for (const u of [.095,.855]) rect(grip.front,u,.42,u+.05,.61,'#304538');
      }
    }
  }
}

function addHurdle(scene,o) {
  const {x,y,z,w,h,d}=o;
  const panel=cityBlock(scene,x,y+h,z,w,h,d,['#d3dfdf','#61758a','#263e4d']);
  for(const side of [panel.front,panel.back]) {
    rect(side,0,.12,1,.50,'#384b53');
    for(let i=0;i<Math.ceil(w/.40);i++) {
      const u=i*.40/w;
      rect(side,u,.12,Math.min(u+.075/w,1),.50,'#8f9b96');
    }
    diagonalStrip(side,.54,.96,Math.max(10,Math.round(w/.52)),'#dfff3d','#1b2939');
    rect(side,0,.46,1,.52,'#abb6ac');
  }
  for(const u of [.04,.49,.94]) {
    rect(panel.roof,u,.1,u+.019,.90,'#4e5d5d');
  }
}

function addCrates(scene,o,p) {
  const {x,y,z,w,h,d}=o;
  const colorSet=[['#ce8b68','#b45b36','#863d25'],['#d6a076','#be6d43','#9d482d']];
  const count=Math.max(2,Math.round(w/2.7));
  for(let row=0;row<2;row++) for(let i=0;i<count;i++) {
    const cw=w/count-.018, ch=h/2-.018, cx=x-w/2+(i+.5)*w/count;
    const crate=cityBlock(scene,cx,y+(row+1)*h/2,z,cw,ch,d,colorSet[(i+row)%2]);
    for(const side of [crate.front,crate.back,crate.left,crate.right]) {
      for(const u of [.05,.89]) rect(side,u,.04,u+.06,.97,'#536065');
      for(const v of [.015,.91]) rect(side,0,v,1,v+.065,'#536065');
      for(const v of [.26,.51,.76]) rect(side,.12,v,.88,v+.012,'#6d523f');
      for(const u of [.069,.909]) for(const v of [.12,.82]) rect(side,u,v,u+.018,v+.035,'#cfcebb');
    }
    for(const u of [.05,.89]) rect(crate.roof,u,0,u+.06,1,'#657273');
    if(i === (x<p.x?count-1:0) && row===1) {
      const s=crate.front, right=x<p.x;
      rect(s,.125,.11,.87,.86,'#263541');
      const uv=[[.31,.40],[.56,.40],[.56,.29],[.72,.49],[.56,.69],[.56,.57],[.31,.57]];
      const reflect=points=>points.map(([u,v])=>[right?u:1-u,v]);
      polygonMark(s,reflect(uv.slice(0,2).concat([uv[5],uv[6]])),'#dcff40');
      polygonMark(s,reflect([uv[2],uv[3],uv[4]]),'#dcff40');
    }
  }
}

function addRollGate(scene,o,p) {
  const {x,y,z,w,h,d}=o;
  const gate=cityBlock(scene,x,y+h,z,w,h,d,['#708a97','#3e5669','#273b4c']);
  for(const side of [gate.front,gate.back]) {
    const slats=Math.round(h/.19);
    for(let i=0;i<slats;i++) {
      const v=i/slats;
      rect(side,.045,v,.955,Math.min(1,v+.019),'#4d646c');
      rect(side,.045,v+.022,.955,Math.min(1,v+.036),'#96a8a4');
    }
    for(const u of [.018,.966]) rect(side,u,0,u+.016,1,'#3d5055');
    rect(side,0,0,1,.068,'#72ffde');
    rect(side,0,.071,1,.101,'#31484c');
    rect(side,.5-.87/w,.20,.5+.87/w,.80,'#31474e');
    for(const v of [.67,.49]) verticalChevron(side,.5,v,.52/w,.17,false,'#87fada');
  }
  const l=x-w/2,r=x+w/2,back=z-d/2,front=z+d/2;
  scene.push(face([[l,y,front],[r,y,front],[r,y,back],[l,y,back]],'#91c3ad',[0,-1,0]));
  // Mount the shutter outside the playable roof width; its opening matches physics.
  for(const side of [-1,1]) {
    const px=x+side*(w/2-.07), support=cityBlock(scene,px,y+h+.02,z,.14,y+h-p.y+.02,d*.93,charcoal);
    rect(support.front,.16,.12,.84,.22,'#b2f3d7');
  }
}

function markLanding(roof,p) {
  // The pad begins at the approaching (positive-z) lip, covering the expected landing area.
  const u0=.16,u1=.84,v0=.61,v1=.96;
  rect(roof,u0,v0,u1,v1,'#204354');
  for (let i=0; i<3; i++) {
    const u=u0+(u1-u0)*(i+1)/4;
    const v=v0+(v1-v0)*(i+1)/4;
    rect(roof,u-.002,v0,u+.002,v1,'#173342');
    rect(roof,u0,v-.001,u1,v+.001,'#173342');
  }
  const dx=.14/p.w,dz=.14/p.d;
  for(const u of [u0+.024,u1-.024]) for(const v of [v0+.018,v1-.018]) {
    const uEnd=u+(u<.5?.11:-.11), vEnd=v+(v<(v0+v1)/2?.075:-.075);
    rect(roof,Math.min(u,uEnd),v,Math.max(u,uEnd),v+dz,'#a0f4c9');
    rect(roof,u,Math.min(v,vEnd),u+dx,Math.max(v,vEnd),'#a0f4c9');
  }
  const cv=(v0+v1)*.5;
  for(const sign of [-1,1]) {
    for(const radius of [.07,.14]) {
      const tip=.5+sign*radius, end=tip+sign*.052, thick=.022;
      polygonMark(roof,[[tip,cv],[end,cv+.065],[end+sign*thick,cv+.065],[tip+sign*thick,cv]],'#abf3c8');
      polygonMark(roof,[[tip,cv],[end,cv-.065],[end+sign*thick,cv-.065],[tip+sign*thick,cv]],'#abf3c8');
    }
  }
  polygonMark(roof,[[.5,cv-.027],[.5+.033,cv],[.5,cv+.027],[.5-.033,cv]],'#ffe044');
}

export function courseObstacleSurfaces(level,roofs=[]) {
  const surfaces=[];
  for(const o of level.obstacles ?? []) {
    const p=level.platforms[o.platformIndex];
    if(o.type==='wall') addClimbWall(surfaces,o);
    if(o.type==='hurdle') addHurdle(surfaces,o);
    if(o.type==='block') addCrates(surfaces,o,p);
    if(o.type==='gate') addRollGate(surfaces,o,p);
  }
  level.platforms.forEach((p,i)=>{
    if(!p.dropLanding) return;
    let roof=roofs[i];
    if(!roof) {
      const l=p.x-p.w/2, r=p.x+p.w/2, n=p.z-p.d/2, s=p.z+p.d/2, y=p.y+.018;
      roof=face([[l,y,n],[r,y,n],[r,y,s],[l,y,s]],null,[0,1,0]);
      surfaces.push(roof);
    }
    markLanding(roof,p);
  });
  return surfaces;
}

export function parkourCamera(player,reducedMotion,level,time,previous) {
  const body=player.bodyHeight ?? (player.crouched ? .78 : 1.72);
  const phase=clamped(player.rollProgress ?? 0,0,1);
  const ease=reducedMotion?0:Math.sin(Math.PI*phase)**2;
  const target=Math.max(.43,body-.10-ease*.09);
  const dt=previous ? clamped(time-previous.time,0,.25) : 0;
  let height=previous ? target+(previous.height-target)*Math.exp(-20*dt) : target;
  // Posture changes instantly for collision purposes. The camera eases into a
  // roll unless a nearby shutter physically requires it to be lower already.
  if(height>target && player.crouched) {
    for(const o of level.obstacles ?? []) {
      if(o.type==='gate' && player.y<o.y &&
        Math.abs(player.x-o.x)<o.w/2+.25 && Math.abs(player.z-o.z)<o.d/2+.25)
        height=Math.min(height,o.y-player.y-.09);
    }
  }
  return {time,height,pitch:-.105*ease,bank:.10*ease*Math.sin(phase*2*Math.PI)};
}

export class LiteWorld {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    if (!this.ctx) throw new Error('Canvas 2D er utilgjengelig.');
    this.camera = {x:0,y:5,z:10,yaw:0,pitch:-.2};
    this.reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.cache = new Map();
    this.scene = [];
  }
  setLevel(level) {
    this.level = level;
    this.scene = [];
    this.cache.clear();
    this.haze = rgb(level.id===2?'#465589':'#bed4df');
    this.sky = new Image();
    this.sky.src = level.id === 2 ? skumring : fjell;
    addSkyline(this.scene,level,randomSequence(1741+level.id));
    const roofs=level.platforms.map((p,i)=>addPlatform(this.scene,p,level.platforms[i+1],i,level));
    this.scene.push(...courseObstacleSurfaces(level,roofs));
  }
  setView(player,mode,t) {
    this.player=player;
    this.time=t;
    this.mode=mode;
    if (mode==='ready') {
      this.eye=null;
      const p=this.level.platforms[0];
      const drift=this.reducedMotion?.matches?0:Math.sin(t*.12)*.35;
      this.camera={x:p.x+6+drift,y:p.y+7.4,z:p.z+p.d*.65+3,yaw:.225,pitch:-.26};
    } else {
      const eye=this.eye=parkourCamera(player,this.reducedMotion?.matches,this.level,t,this.eye);
      this.camera={x:player.x,y:player.y+eye.height,z:player.z,yaw:player.yaw,pitch:player.pitch+eye.pitch-.085,bank:eye.bank};
    }
  }
  transform(point) {
    const c=this.camera, x=point[0]-c.x, y=point[1]-c.y, z=point[2]-c.z;
    const depth=-this.sy*x-this.cy*z;
    const tx=this.cy*x-this.sy*z, ty=this.cp*y-this.sp*depth;
    return [this.cb*tx+this.sb*ty,this.cb*ty-this.sb*tx,depth*this.cp+y*this.sp];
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
    if (this.sky.naturalWidth) {
      const width = Math.max(this.w, this.f * Math.PI);
      const height = width / 2;
      const turn = this.camera.yaw / Math.PI;
      const center = this.w / 2 + width * (turn - 2 * Math.round(turn / 2));
      const y = horizon - height * (port ? .885 : .8);
      g.save();
      g.translate(center, y);
      for (let tile = -2; tile <= 2; tile++) {
        const flip = tile % 2 ? -1 : 1;
        g.save();
        g.translate(width * tile, 0);
        g.scale(flip,1);
        g.drawImage(this.sky, -width / 2, 0, width + 1, height);
        g.restore();
      }
      g.restore();
    }
    if(this.polygon([[-320,-35,-470],[320,-35,-470],[320,-35,280],[-320,-35,280]])) {
      g.fillStyle=port?'#263756':'#9faeb4';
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
    this.cb=Math.cos(this.camera.bank || 0);this.sb=Math.sin(this.camera.bank || 0);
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
