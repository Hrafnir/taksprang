import * as THREE from './vendor/three.module.js';
import { courseObstacleSurfaces, parkourCamera } from './world-lite.js?v=2';

const UP = new THREE.Vector3(0, 1, 0);
const WHITE = '#f2efe1';
const YELLOW = '#ffce18';
const INK = '#273239';
const PORT_ORANGE = '#ed8a46';
const VOID = -43;
const TAU = Math.PI * 2;

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function surfaceTexture(size, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  paint(context, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function grain(context, size, strength, seed) {
  const random = seeded(seed);
  const pixels = context.getImageData(0, 0, size, size);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const noise = (random() - 0.5) * strength;
    pixels.data[i] += noise;
    pixels.data[i + 1] += noise;
    pixels.data[i + 2] += noise;
  }
  context.putImageData(pixels, 0, 0);
}

function pavement() {
  return surfaceTexture(384, (c, s) => {
    c.fillStyle = '#dadedb';
    c.fillRect(0, 0, s, s);
    const random = seeded(434);
    for (let i = 0; i < 55; i++) {
      const x = random() * s, y = random() * s, r = 10 + random() * 80;
      const wash = c.createRadialGradient(x, y, 0, x, y, r);
      wash.addColorStop(0, 'rgba(74,78,78,.023)');
      wash.addColorStop(1, 'rgba(76,75,62,0)');
      c.fillStyle = wash;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    grain(c, s, 13, 977);
    c.lineWidth = 1.4;
    c.strokeStyle = '#969f9a';
    c.strokeRect(0, 0, s, s);
    c.strokeStyle = 'rgba(255,255,251,.67)';
    c.lineWidth = 1;
    c.strokeRect(2, 2, s - 4, s - 4);
    c.fillStyle = 'rgba(90,91,82,.24)';
    for (const x of [10, s - 10]) for (const y of [10, s - 10]) {
      c.beginPath();
      c.arc(x, y, 1.2, 0, TAU);
      c.fill();
    }
  });
}

function facade(style) {
  const recipes = [
    ['#b3b6ad', '#344751', '#647f90', '#c2c7bd'],
    ['#647d87', '#435d6b', '#8da6b7', '#c0c9c8'],
    ['#b2a99b', '#465158', '#70858b', '#c4bcae'],
    ['#a9b4b8', '#314755', '#728b99', '#b6bdb9'],
  ];
  const [stone, frame, glass, trim] = recipes[style];
  return surfaceTexture(256, (c, s) => {
    c.fillStyle = stone;
    c.fillRect(0, 0, s, s);
    const random = seeded(75 + style);
    const glassPane = (x, y, w, h) => {
      c.fillStyle = frame;
      c.fillRect(x - 2, y - 2, w + 4, h + 4);
      const reflected = c.createLinearGradient(0, y, 0, y + h);
      reflected.addColorStop(0, glass);
      reflected.addColorStop(0.48, glass);
      reflected.addColorStop(1, frame);
      c.fillStyle = reflected;
      c.fillRect(x, y, w, h);
      c.fillStyle = 'rgba(27,36,39,.23)';
      c.fillRect(x, y, w, Math.max(3, h * 0.09));
      if (random() > 0.68) {
        c.fillStyle = 'rgba(210,207,185,.25)';
        c.fillRect(x + 1, y + 2, w - 2, h * (0.18 + random() * 0.5));
      }
      c.fillStyle = 'rgba(234,237,227,.31)';
      c.fillRect(x, y + h - 1, w, 1.5);
    };
    for (let row = 0; row < 4; row++) {
      const y = row * 64;
      c.fillStyle = 'rgba(29,39,42,.24)';
      c.fillRect(0, y, s, 2);
      c.fillStyle = 'rgba(235,232,218,.5)';
      c.fillRect(0, y + 2, s, 1);
      for (let col = 0; col < 4; col++) {
        const x = col * 64;
        if (style === 1) {
          glassPane(x + 2, y + 3, 60, 57);
          c.fillStyle = trim;
          c.fillRect(x, y, 2, 64);
        } else if (style === 3) {
          glassPane(x + 8, y + 2, 49, 49);
          c.fillStyle = trim;
          c.fillRect(x + 1, y, 5, 64);
          c.fillStyle = 'rgba(40,48,50,.22)';
          c.fillRect(x + 6, y, 3, 64);
        } else {
          glassPane(x + 6, y + 13, 51, style === 2 ? 32 : 37);
          c.fillStyle = stone;
          c.fillRect(x + 31, y + 13, 2, 37);
          c.fillStyle = 'rgba(45,47,43,.17)';
          c.fillRect(x, y, 1.3, 64);
        }
      }
    }
    grain(c, s, 5, 793);
  });
}

// Static architecture shares geometry and draw calls across an entire city block.
class CityGeometry {
  constructor(scene) {
    this.scene = scene;
    this.blocks = [];
    this.shells = new Map();
    this.matrix = new THREE.Object3D();
    this.color = new THREE.Color();
    this.up = new THREE.Vector3();
    this.a = new THREE.Vector3();
    this.b = new THREE.Vector3();
  }

  box(x, y, z, w, h, d, color, yaw = 0) {
    if (Math.min(w, h, d) <= 0) return;
    const t = this.matrix;
    t.position.set(x, y, z);
    t.rotation.set(0, yaw, 0);
    t.scale.set(w, h, d);
    t.updateMatrix();
    this.blocks.push([t.matrix.clone(), color]);
  }

  beam(x1, y1, z1, x2, y2, z2, width, color, depth = width) {
    this.a.set(x1, y1, z1);
    this.b.set(x2, y2, z2);
    const direction = this.up.subVectors(this.b, this.a);
    const length = direction.length();
    if (!length) return;
    const t = this.matrix;
    t.position.copy(this.a).addScaledVector(direction, 0.5);
    t.quaternion.setFromUnitVectors(UP, direction.normalize());
    t.scale.set(width, length, depth);
    t.updateMatrix();
    this.blocks.push([t.matrix.clone(), color]);
  }

  quad(material, a, b, c, d, u, v, tint = '#ffffff') {
    if (!this.shells.has(material)) this.shells.set(material, {pos: [], uv: [], color: [], index: []});
    const data = this.shells.get(material);
    const i = data.pos.length / 3;
    data.pos.push(...a, ...b, ...c, ...d);
    data.uv.push(0, 0, u, 0, u, v, 0, v);
    this.color.set(tint);
    for (let n = 0; n < 4; n++) data.color.push(this.color.r, this.color.g, this.color.b);
    data.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  top(material, x, y, z, w, d, tile, tint) {
    const l = x - w / 2, r = x + w / 2, n = z - d / 2, s = z + d / 2;
    this.quad(material, [l,y,s], [r,y,s], [r,y,n], [l,y,n], w / tile, d / tile, tint);
  }

  walls(material, x, z, w, d, bottom, top, tint = '#ffffff', tile = 12) {
    const l = x - w / 2, r = x + w / 2, n = z - d / 2, s = z + d / 2;
    const v = (top - bottom) / tile;
    this.quad(material, [l,bottom,s], [r,bottom,s], [r,top,s], [l,top,s], w / tile, v, tint);
    this.quad(material, [r,bottom,n], [l,bottom,n], [l,top,n], [r,top,n], w / tile, v, tint);
    this.quad(material, [r,bottom,s], [r,bottom,n], [r,top,n], [r,top,s], d / tile, v, tint);
    this.quad(material, [l,bottom,n], [l,bottom,s], [l,top,s], [l,top,n], d / tile, v, tint);
  }

  bake() {
    if (this.blocks.length) {
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({roughness: 0.89}), this.blocks.length);
      this.blocks.forEach(([matrix, color], i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, this.color.set(color));
      });
      mesh.castShadow = mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
    for (const [material, data] of this.shells) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(data.pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3));
      g.setIndex(data.index);
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }
}

function makeSky(port) {
  const colorChunk = THREE.ShaderChunk.colorspace_fragment ? 'colorspace_fragment' : 'encodings_fragment';
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      horizon: {value: new THREE.Color(port ? '#f2c4a1' : '#cadfe6')},
      zenith: {value: new THREE.Color(port ? '#8197b2' : '#5392b8')},
      cloudTint: {value: new THREE.Color(port ? '#fff0d0' : '#f5faf6')},
    },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 horizon;
      uniform vec3 zenith;
      uniform vec3 cloudTint;
      varying vec3 ray;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main() {
        vec3 d = normalize(ray);
        float h = max(d.y,0.);
        vec3 col = mix(horizon, zenith, smoothstep(-.09,.65,h));
        vec2 p = d.xz / (h+.075) * vec2(1.15,2.6);
        float clouds = .55*noise(p) + .28*noise(2.1*p+6.) + .13*noise(4.15*p);
        float vapor = smoothstep(.42,.77,clouds)*smoothstep(.018,.16,h);
        col = mix(col,cloudTint,vapor*.38);
        gl_FragColor = vec4(col,1.);
        #include <tonemapping_fragment>
        #include <${colorChunk}>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(350, 28, 14), material);
  sky.renderOrder = -10;
  return sky;
}

function labelTexture(label, color) {
  const canvas = document.createElement('canvas');
  canvas.width = /^\d+$/.test(label) ? 154 : 512;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = color;
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.font = '900 102px "Arial Narrow", Arial, sans-serif';
  c.fillText(label, canvas.width/2, 67, canvas.width-8);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addFloorLabel(group, text, color, x, y, z, w, d) {
  const material = new THREE.MeshBasicMaterial({
    map: labelTexture(text, color), transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y + 0.024, z);
  group.add(mesh);
}

function rings(builder, x, z, y, w, d, thickness, height, color) {
  builder.box(x, y, z + d * 0.5, w, height, thickness, color);
  builder.box(x, y, z - d * 0.5, w, height, thickness, color);
  builder.box(x - w * 0.5, y, z, thickness, height, d, color);
  builder.box(x + w * 0.5, y, z, thickness, height, d, color);
}

function aircon(b, x, y, z, w = 2, d = 1.3) {
  b.box(x, y + 0.08, z, w + 0.18, 0.16, d + 0.16, '#586267');
  b.box(x, y + 0.46, z, w, 0.66, d, '#abb3ac');
  b.box(x, y + 0.81, z, w + 0.06, 0.07, d + 0.04, '#bfc6bd');
  b.box(x, y + 0.45, z + d * 0.5, w * 0.84, 0.44, 0.025, '#445459');
  for (let i = 0; i < 5; i++) {
    b.box(x, y + 0.28 + i * 0.08, z + d * 0.5 + 0.025, w * 0.84, 0.028, 0.04, '#8f9c99');
  }
}

function antenna(b, x, y, z, h) {
  b.box(x, y + 0.1, z, 1.4, 0.2, 1.4, '#6e7774');
  b.box(x, y + h * 0.5, z, 0.11, h, 0.11, '#48565c');
  for (let i = 0; i < 3; i++) b.box(x, y + h * (0.67 + i * 0.13), z, 1.7 - i * 0.27, 0.065, 0.065, '#48565c');
  for (const s of [-1, 1]) b.beam(x, y + h * 0.58, z, x + s * 1.3, y + 0.12, z + 0.6, 0.026, '#63716f');
  b.box(x, y + h, z, 0.12, 0.18, 0.12, '#da6b4c');
}

function arrow(b, x, y, z, w, yaw = 0, color = YELLOW) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const point = (dx, dz) => [x + dx * c + dz * s, y + 0.028, z - dx * s + dz * c];
  const tip = point(0, -w * 0.18);
  for (const side of [-1, 1]) {
    const a = point(side * w / 2, w * 0.18);
    // Low rectangular paint strips preserve the flat, stencilled edges.
    const dx = tip[0] - a[0], dz = tip[2] - a[2];
    b.box((tip[0]+a[0])/2, y + 0.018, (tip[2]+a[2])/2, w * 0.155, 0.021,
      Math.hypot(dx, dz) + w * 0.075, color, Math.atan2(dx, dz));
  }
}

function towerCrane(b, x, z, base, h, span, color, direction = 1) {
  const y = base + h, mast = 1.3, dark = '#665f4e';
  b.box(x, base + 0.45, z, 3.8, 0.9, 3.8, '#999a8f');
  for (const a of [-1, 1]) for (const d of [-1, 1]) {
    b.box(x + a * mast / 2, base + h / 2, z + d * mast / 2, 0.15, h, 0.15, color);
  }
  const steps = Math.ceil(h / 2.8);
  for (let i = 0; i < steps; i++) {
    const y1 = base + h * i / steps, y2 = base + h * (i + 1) / steps;
    for (const side of [-1, 1]) {
      const s = (i % 2 === 0 ? 1 : -1) * 0.65;
      b.beam(x-s,y1,z+side*.65,x+s,y2,z+side*.65,.10,color);
      b.beam(x+side*.65,y1,z-s,x+side*.65,y2,z+s,.10,color);
    }
    b.box(x,y1,z,1.5,0.10,1.5,color);
  }
  const tail = x - direction * span * .32, tip = x + direction * span;
  for (const s of [-1,1]) b.beam(tail,y,z+s*.67,tip,y,z+s*.67,.18,color);
  b.beam(tail,y+1.25,z,tip,y+1.25,z,.18,color);
  const n = Math.round(span / 1.6);
  for (let i=0;i<n;i++) {
    const a=tail+(tip-tail)*i/n, m=tail+(tip-tail)*(i+.5)/n, e=tail+(tip-tail)*(i+1)/n;
    for (const s of [-1,1]) {
      b.beam(a,y,z+s*.67,m,y+1.25,z,.095,color);
      b.beam(m,y+1.25,z,e,y,z+s*.67,.095,color);
    }
  }
  b.box(tail+direction*1.2,y-.55,z,2.9,1.55,1.65,'#818881');
  b.box(x+direction*.65,y-.3,z+1.12,1.35,1.75,1.25,color);
  b.box(x+direction*.69,y-.1,z+1.76,1,0.9,.04,'#526870');
  b.beam(x,y,z,x,y+4.8,z,.24,color);
  b.beam(tail,y+1.2,z,x,y+4.8,z,.075,dark);
  b.beam(x,y+4.8,z,x+direction*span*.72,y+1.25,z,.075,dark);
  const hookX = x + direction * span * .77;
  b.box(hookX,y-.15,z,1.1,.44,.8,dark);
  b.box(hookX,y-3.8,z,.053,7.4,.053,dark);
  b.box(hookX,y-7.6,z,.35,.42,.24,color);
}

function portalCrane(b, x, z, base, scale) {
  const top = base + 30 * scale, spread = 5 * scale;
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
    b.beam(x + dx*spread, base, z + dz*spread, x + dx*spread*.66, top, z + dz*spread*.6, .83*scale, '#ab6451');
  }
  for (const dz of [-1,1]) {
    b.box(x+5*scale,top,z+dz*spread*.6,37*scale,1.1*scale,.72*scale,'#c16c4e');
    b.beam(x-9*scale,top,z+dz*spread*.6,x-3*scale,top+10*scale,z+dz*spread*.6,.65*scale,'#b36651');
    b.beam(x-3*scale,top+10*scale,z+dz*spread*.6,x+19*scale,top,z+dz*spread*.6,.24*scale,'#a9725a');
  }
  b.box(x-3*scale,top+10*scale,z,.8*scale,.8*scale,spread*1.3,'#be7257');
  for (let i=0;i<5;i++) b.box(x+(i*7-9)*scale,top,z,.3*scale,.35*scale,spread*1.25,'#a96754');
  b.box(x+7*scale,top-5*scale,z,.08*scale,9.5*scale,.08*scale,INK);
  b.box(x+7*scale,top-9.5*scale,z,4*scale,.35*scale,1*scale,'#bc805c');
}

function waterTower(city,b,x,y,z) {
  const steel = '#5b6668', body='#92a8a6', ring='#657c7f';
  const cylinder = (rt, rb, h, cy, color) => {
    const object=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,20),
      new THREE.MeshStandardMaterial({color,roughness:.81,metalness:.13}));
    object.position.set(x,cy,z);
    object.castShadow=object.receiveShadow=true;
    city.add(object);
  };
  for (const a of [-1,1]) for(const d of [-1,1]) {
    b.beam(x+a*1.55,y,z+d*1.55,x+a*1.18,y+3.2,z+d*1.18,.14,steel);
    b.beam(x+a*1.40,y+.8,z+d*1.40,x-a*1.20,y+2.84,z+d*1.20,.075,steel);
  }
  cylinder(2.0,1.36,.45,y+3.22,body);
  cylinder(2.0,2.0,3.35,y+5.1,body);
  for(const amount of [3.52,4.51,5.56,6.68]) cylinder(2.045,2.045,.10,y+amount,ring);
  cylinder(.10,2.13,.70,y+7.12,'#728387');
  cylinder(.17,.12,.23,y+7.52,steel);
}

function background(city, b, materials, level, port) {
  const random = seeded(port ? 907 : 213);
  const farEnd = level.platforms.at(-1).z;
  const accents = port ? ['#8d9a9a','#b9afa4','#86a2a5','#b9b8aa'] : ['#c3d1cd','#b5c5c5','#b6c0c1','#d4d3c2'];
  const pick = (values) => values[Math.floor(random()*values.length)];
  const facadeMaterial = () => materials.front[Math.floor(random()*materials.front.length)];
  function building(x, z, w, d, top, detailed = false) {
    const color = pick(accents);
    const mat = facadeMaterial();
    b.walls(mat, x, z, w, d, VOID, top, color);
    b.box(x, top-.07, z, w+.2,.18,d+.2,port?'#aaa79a':'#a5b1ae');
    const setback = random() > .59 && w > 7;
    if (setback) {
      const step = 1.9+random()*3.7;
      b.walls(mat,x,z,w*.77,d*.78,top,top+step,color);
      b.box(x,top+step,z,w*.78,.20,d*.80,'#b5bcb5');
      top += step;
      w *= .77;
      d *= .78;
    }
    if (detailed) {
      rings(b,x,z,top+.13,w-.25,d-.25,.13,.28,'#a0aaa6');
      aircon(b,x-w*.21,top,z+d*.23,1.8+random()*1.5,1.5);
      const utilityHeight = 1.0 + random()*1.3;
      b.box(x+w*.15,top+utilityHeight/2,z-d*.14,w*.30,utilityHeight,d*.28,'#929d9b');
      b.box(x+w*.15,top+utilityHeight,z-d*.14,w*.31,.11,d*.29,'#a7afa7');
      if (random()>.52) antenna(b,x-w*.25,top,z-d*.25,3+random()*3);
      if (random()>.45) {
        b.box(x-w*.22,top+.26,z,.64,.48,d*.49,'#9ba9a7');
        for (let k=0;k<4;k++) b.box(x-w*.22,top+.27,z-d*.20+k*d*.105,.70,.52,.055,'#7e8b8b');
      }
    } else if(random()>.39) {
      b.box(x,top+.6,z,w*.38,1.2,d*.39,'#97a5a7');
      if (random()>.70) b.box(x,top+2.8,z,.16,4.4,.16,'#839097');
    }
    return top;
  }

  b.box(0,VOID-.4,-50,760,.8,660, port?'#718f93':'#707d7e');

  // Buildings follow street lines. A clear corridor marks the playable rooftops.
  for (const side of [-1,1]) {
    for (let row=0;row<4;row++) {
      for(let z = 42; z > farEnd-72; z -= 20) {
        const w = 7 + random() * 9;
        const d = 9 + random() * 8;
        const streetZ = z + (random()-.5)*5;
        const minDistance = Math.max(7,...level.platforms.filter(p=>Math.abs(p.z-streetZ)<23).map(p=>side*p.x + p.w/2));
        if (port && row===1 && side===1) continue;
        const x = side*(Math.max(16,minDistance + 3.5) + w*.5 + row*22 + random()*3.5);
        const heightRoll=random();
        const upper=row===0 ? -17+heightRoll*20 : -14+heightRoll*(row===1?27:32)+(heightRoll>.88?8:0);
        const top=building(x,streetZ,w,d,upper,row<2);
        if(!port && row===0 && side===-1 && z===-18) waterTower(city,b,x,top,streetZ);
        if(!port && row===1 && side===1 && z===-78) waterTower(city,b,x,top,streetZ);
      }
    }
  }
  // The terminal skyline rises beyond the last jump, creating visible depth in first person.
  for (let row = 0; row < 3; row++) {
    for (let x=-154; x<=154; x+=15) {
      const z = farEnd-36-row*34-random()*15;
      building(x+random()*7,z,7+random()*8,9+random()*8,-4+random()*28);
    }
  }
  for (const side of [-1,1]) {
    for (let i=0;i<23;i++) {
      const z = 69 - i * 15;
      building(side*(129+random()*23),z,8+random()*12,8+random()*12,-4+random()*28);
    }
  }

  if (port) {
    for (let i=0;i<4;i++) portalCrane(b,48,-18-i*48,VOID,1.65+(i%2)*.23);
    const palette = ['#ae6c4d','#527681','#8f9d91','#b39562','#536d7d','#a4866d'];
    for(let i=0;i<80;i++) {
      const z=28-Math.floor(i/4)*9;
      const x=42+(i%4)*3.4;
      const color=pick(palette), h=2.6*(1+Math.floor(random()*3));
      b.box(x,VOID+h/2+.2,z,2.9,h,7.1,color);
      for(let k=0;k<8;k++) b.box(x-1.46,VOID+h/2+.2,z-3+k*.85,.045,h,.065,'#626c6a');
    }
  } else {
    towerCrane(b,29,-49,-8,23,25,'#dda334',-1);
    towerCrane(b,-53,-87,-6,26,26,'#cc9b50',1);
    towerCrane(b,41,17,-17,25,17,'#a59168',-1);
  }
}

function rail(b,x,y,z,length,color) {
  if (length < 1) return;
  const start = z - length/2;
  for (let i=0; i<=2; i++) b.box(x,y+.46,start+length*i/2,.072,.89,.072,color);
  b.box(x,y+.92,z,.09,.085,length,color);
  b.box(x,y+.49,z,.055,.055,length,color);
}

function finishLine(b, roof, finishZ) {
  const {x,y,w} = roof;
  const width = Math.min(w*.90,7.4), h = 3.45;
  const n = 12, cell = width / n;
  for(const side of [-1,1]) {
    const px = x + side*(width/2+.09);
    b.box(px,y+.11,finishZ,.51,.22,.72,INK);
    b.box(px,y+h/2,finishZ,.22,h,.22,YELLOW);
    b.box(px,y+.82,finishZ,.225,.5,.225,INK);
  }
  b.box(x,y+h,finishZ,width+.45,.48,.24,INK);
  for(let i=0;i<n;i++) {
    for (let j=0;j<2;j++) {
      const v=(i+j)%2===0 ? WHITE : INK;
      b.box(x-width/2+(i+.5)*cell,y+.016,finishZ+(j-.5)*.38,cell,.025,.38,v);
      b.box(x-width/2+(i+.5)*cell,y+h+(j-.5)*.18,finishZ+.13,cell,.18,.03,v);
    }
  }
}

function route(city, b, materials, level, port) {
  const path = level.platforms;
  const metals = ['#9ca9a7','#7b9092','#a0a69c','#798b91'];
  const shells = ['#deded1','#c1c9c5','#d4d4c9','#bcc7c8'];
  path.forEach((p, i) => {
    const {x, y, z, w, d} = p;
    const l = x-w/2, r=x+w/2, n=z-d/2, s=z+d/2;
    const top = y-.50;
    if (port && i%3!==0) {
      const color = ['#7c8c87','#b36b50','#56808a'][i%3];
      b.box(x,(VOID+top)/2,z,w-.16,top-VOID,d-.16,color);
      for (let k=l+.38 ;k<r;k+=.62) {
        b.box(k,(VOID+top)/2,s-.07,.09,top-VOID,.12,color);
        b.box(k,(VOID+top)/2,n+.07,.09,top-VOID,.12,color);
      }
      for (let k=n+.35;k<s;k+=.62) for(const side of [-1,1]) b.box(x+side*(w/2-.07),(VOID+top)/2,k,.12,top-VOID,.09,color);
      for (let j=y-3;j>VOID;j-=3.05) rings(b,x,z,j,w-.02,d-.02,.15,.18,metals[i%4]);
    } else {
      b.walls(materials.front[i%2===0?0:3],x,z,w-.22,d-.22,VOID,top,shells[i%4],13.5);
      for (let j = top-3.3; j>VOID; j-=6.1) rings(b,x,z,j,w-.1,d-.1,.18,.23,metals[i%4]);
      for (const side of [-1,1]) for (const end of [-1,1]) {
        b.box(x+side*(w/2-.22),(VOID+top)/2,z+end*(d/2-.22),.38,top-VOID,.38,'#a6ada9');
      }
    }
    b.box(x,y-.40,z,w+.11,.24,d+.11,INK);
    b.box(x,y-.21,z,w+.22,.37,d+.22,port?'#adae9e':'#aeb7b4');
    b.top(materials.roof,x,y,z,w,d,3.25,port?'#e8dfca':'#f4f2e8');
    rings(b,x,z,y-.025,w-.14,d-.14,.14,.075,metals[i%4]);

    // Twin runway lines and chevrons make takeoff edges legible at speed.
    for(const side of [-1,1]) {
      const gx=x+side*(w/2-.34);
      b.box(gx,y+.012,z,.105,.02,d-.50,WHITE);
      b.box(gx-side*.17,y+.013,n+Math.min(d*.23,2),.12,.021,Math.min(d*.36,3.6),YELLOW);
    }
    const next=path[i+1];
    if(next) {
      const dx = next.x-x;
      const yaw = -Math.atan2(dx, z-next.z);
      const off=Math.min(w*.17,Math.max(-w*.17,dx*.2));
      const arrowWidth=Math.min(w*.53,i===0?4.8:3.2);
      const arrowZ = i===0 ? z-d*.12 : n+Math.max(1.5,d*.28);
      const arrowsOverlap=(level.obstacles ?? []).some(o=>o.platformIndex===i && Math.abs(o.z-arrowZ)<o.d/2+arrowWidth*.66);
      if(!p.dropLanding && !arrowsOverlap) {
        arrow(b,x+off,y,arrowZ,arrowWidth,yaw);
        if(i===0 || p.checkpoint) arrow(b,x+off,y,arrowZ+arrowWidth*.42,arrowWidth,yaw);
      }
      b.box(x,y+.014,n+.22,w-.6,.021,.16,YELLOW);
      // Short diagonal hazard marks wrap from the top down the roof lip.
      for(let k=l+.42;k<r-.2;k+=.74) {
        b.box(k,y+.016,n+.07,.31,.022,.11,INK,-.23);
        b.box(k,y-.11,n-.115,.29,.15,.028,k<l+w*.48?YELLOW:'#545e60');
      }
    }
    if(i!==0) {
      const badgeX=l+w*.24;
      b.box(badgeX,y-1.02,s-.065,2.16,1.08,.145,INK);
      b.box(badgeX-.83,y-1.02,s+.011,.16,.91,.025,YELLOW);
      const mat=new THREE.MeshBasicMaterial({map:labelTexture(String(i+1).padStart(2,'0'), '#f9d53c'),transparent:true,depthWrite:false});
      const sign=new THREE.Mesh(new THREE.PlaneGeometry(1.17,.72),mat);
      sign.position.set(badgeX+.08,y-1.04,s+.018);
      city.add(sign);
    }
    if(i===0) {
      addFloorLabel(city,'START',INK,x,y,z+d*.27,Math.min(w*.60,5.4),1.25);
      const lineZ=z+d*.16;
      for(let j=0;j<10;j++) b.box(x-w*.31+j*w*.067,y+.016,lineZ,w*.05,.015,.12,WHITE);
    } else if (p.finish || i===path.length-1) {
      finishLine(b,p,level.finishZ ?? z-d*.15);
      addFloorLabel(city,'MÅL',INK,x,y,z+d*.22,Math.min(w*.56,3.7),1);
    }

    // Equipment and maintenance walkway hang outside the playable footprint.
    const side=i%2===0?-1:1;
    const ex=x+side*(w/2+1.04), ez=z+d*.12, shelfY=y-.65;
    const length=Math.min(4.9,d*.62);
    b.box(ex,shelfY-.13,ez,1.92,.23,length,'#82918f');
    b.box(ex,shelfY-.028,ez,1.88,.05,length-.1,'#5c686a');
    rail(b,ex+side*.9,shelfY,ez,length-.1,i%3===0?'#c9a34b':'#87948e');
    if(i%3!==2) aircon(b,ex,shelfY,ez+.28,1.36,Math.min(2.5,length*.52));
    if(i%3===1) antenna(b,ex,shelfY,ez-length*.32,2.45);
    for(const end of [-1,1]) {
      const pz=ez+end*(length*.40);
      b.beam(x+side*(w/2-.04),y-2.10,pz,ex+side*.73,shelfY-.18,pz,.12,'#647478');
    }
    if (p.checkpoint) {
      for (const sign of [-1,1]) {
        b.box(x+sign*(w/2+.04),y+.72,z,.17,1.45,.22,INK);
        b.box(x+sign*(w/2+.04),y+1.47,z,.18,.35,.23,YELLOW);
      }
    }
  });
}

function addCourseObstacles(city,level) {
  const positions=[], normals=[], colors=[], indices=[];
  const color=new THREE.Color(), a=new THREE.Vector3(), ab=new THREE.Vector3(), ac=new THREE.Vector3();
  const normal=new THREE.Vector3();
  function polygon(points,n,tint,offset) {
    const start=positions.length/3;
    color.set(tint);
    for(const p of points) {
      positions.push(p[0]+n[0]*offset,p[1]+n[1]*offset,p[2]+n[2]*offset);
      normals.push(...n);
      colors.push(color.r,color.g,color.b);
    }
    a.fromArray(points[0]); ab.fromArray(points[1]).sub(a); ac.fromArray(points[2]).sub(a);
    const reverse=ab.cross(ac).dot(normal.fromArray(n))<0;
    for(let i=1;i<points.length-1;i++) {
      if(reverse) indices.push(start,start+i+1,start+i);
      else indices.push(start,start+i,start+i+1);
    }
  }
  for(const surface of courseObstacleSurfaces(level)) {
    if(surface.color) polygon(surface.points,surface.normal,surface.color,0);
    surface.marks.forEach((mark,i)=>polygon(mark.points,surface.normal,mark.color,.002+i*.00028));
  }
  if(!indices.length) return;
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  const props=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.90,metalness:.045}));
  props.castShadow=props.receiveShadow=true;
  city.add(props);
}

function createPickup(type) {
  const group = new THREE.Group();
  const speed = type==='speed';
  const yellow = speed ? '#ffce23' : '#69eedc';
  const rgb = new THREE.Color(yellow);
  const edgeMat = new THREE.MeshBasicMaterial({color: rgb});
  const iconMat = new THREE.MeshStandardMaterial({
    color: rgb, emissive: rgb, emissiveIntensity: .33, roughness: .48, metalness: .12
  });
  const iconShape = new THREE.Shape();
  if (speed) {
    iconShape.moveTo(.12,.66);
    for(const [x,y] of [[-.43,-.05],[-.06,-.05],[-.17,-.68],[.46,.12],[.085,.12],[.12,.66]]) iconShape.lineTo(x,y);
  } else {
    iconShape.moveTo(0,.57);
    for(const [x,y] of [[.48,.08],[.48,-.19],[.17,.07],[.17,-.52],[-.17,-.52],[-.17,.07],[-.48,-.19],[-.48,.08],[0,.57]]) iconShape.lineTo(x,y);
  }
  const geom = new THREE.ExtrudeGeometry(iconShape,{depth:.13,bevelEnabled:true,bevelSize:.023,bevelThickness:.023,bevelSegments:1,steps:1});
  geom.translate(0,0,-.065);
  const icon = new THREE.Mesh(geom,iconMat);
  group.add(icon);
  const hex = new THREE.Mesh(new THREE.TorusGeometry(.81,.046,5,6),edgeMat);
  hex.rotation.z = Math.PI/2;
  group.add(hex);
  const base = new THREE.Mesh(new THREE.RingGeometry(.47,.55,32),
    new THREE.MeshBasicMaterial({color:rgb, side:THREE.DoubleSide,transparent:true,opacity:.78,depthWrite:false}));
  base.rotation.x=-Math.PI/2;
  return {group, base};
}

function disposeGroup(group) {
  const materials = new Set();
  group.traverse(obj=>{
    if (obj.isInstancedMesh) obj.dispose();
    obj.geometry?.dispose();
    if (obj.material) {
      for(const material of (Array.isArray(obj.material)?obj.material:[obj.material])) materials.add(material);
    }
  });
  for (const mat of materials) {
    mat.map?.dispose();
    mat.dispose();
  }
}

export class World {
  constructor(canvas) {
    this.canvas = canvas;
    this.reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.renderer = new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.camera = new THREE.PerspectiveCamera(60, 1, .07, 470);
    this.camera.rotation.order = 'YXZ';
    this.scene = new THREE.Scene();
    this.hemi = new THREE.HemisphereLight('#e1eff1','#9d998a',1.36);
    this.sun = new THREE.DirectionalLight('#fff0cf',2.05);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048,2048);
    const shadow = this.sun.shadow.camera;
    shadow.left=shadow.bottom=-45;
    shadow.right=shadow.top=45;
    shadow.near=.5;
    shadow.far=160;
    this.sun.shadow.bias=-.00022;
    this.sun.shadow.normalBias=.038;
    this.scene.add(this.hemi,this.sun,this.sun.target);
    this.lightFocus = new THREE.Vector3(0,0,0);
    this.look = new THREE.Vector3();
    this.size = [0,0];
    this.pickups=[];
    this.level=null;
  }

  setLevel(level) {
    if (this.city) {
      this.scene.remove(this.city);
      disposeGroup(this.city);
    }
    this.level=level;
    this.city=new THREE.Group();
    this.scene.add(this.city);
    const port = Number(level.id)===2;
    const haze = port?'#e6c2a4':'#a8c3d1';
    this.scene.fog = new THREE.FogExp2(haze,port ? .0073 : .0060);
    this.scene.background = new THREE.Color(haze);
    this.hemi.color.set(port?'#eee2d5':'#e1eff1');
    this.hemi.groundColor.set(port?'#a88f80':'#999d94');
    this.hemi.intensity = port ? 1.3 : 1.26;
    this.sun.color.set(port?'#ffd6a4':'#fff1da');
    this.sun.intensity = port ? 2.0 : 2.05;
    this.sky=makeSky(port);
    this.city.add(this.sky);
    const roofTex=pavement();
    const facades=[0,1,2,3].map(facade);
    for(const tex of [roofTex,...facades]) tex.anisotropy = Math.min(8,this.renderer.capabilities.getMaxAnisotropy());
    const makeMat = map=>new THREE.MeshStandardMaterial({map,roughness:.93,metalness:.025,vertexColors:true});
    const mats = {roof: makeMat(roofTex),front:facades.map(makeMat)};
    const b=new CityGeometry(this.city);
    background(this.city,b,mats,level,port);
    route(this.city,b,mats,level,port);
    b.bake();
    addCourseObstacles(this.city,level);
    this.pickups=level.pickups.map(p=>{
      const pickup=createPickup(p.type);
      pickup.group.position.set(p.x,p.y,p.z);
      const roof=level.platforms.find(r=>Math.abs(r.x-p.x)<=r.w/2 && Math.abs(r.z-p.z)<=r.d/2);
      pickup.base.position.set(p.x,(roof?.y ?? p.y-1.2)+.055,p.z);
      this.city.add(pickup.group,pickup.base);
      return pickup;
    });
    this.shiftLight(level.platforms[0].x,level.platforms[0].z-8);
    this.setView({x:0,y:0,z:0,yaw:0,pitch:0},'ready',0);
  }

  shiftLight(x,z) {
    this.lightFocus.set(x,0,z);
    const port = Number(this.level.id)===2;
    this.sun.target.position.set(x,0,z);
    this.sun.position.set(x+(port?-51:-45),port?46:62,z+(port?20:30));
    this.sun.target.updateMatrixWorld();
    this.renderer.shadowMap.needsUpdate = true;
  }

  setView(player,mode,t=0) {
    if (!this.level) return;
    const first=this.level.platforms[0];
    if (mode==='ready') {
      this.eye=null;
      const compact=this.canvas.clientWidth<640;
      const side = Number(this.level.id)===2 ? -1:1;
      this.camera.fov=compact?65:52;
      this.camera.position.set(first.x+side*(compact?5.8:7.3),first.y+(compact?7.7:7.8),first.z+(compact?15.6:14.2));
      this.look.set(first.x-side*.5,first.y+2.3,first.z-(compact?13.7:20.0));
      this.camera.lookAt(this.look);
    } else {
      this.camera.fov=player.speedTime>0?78:73;
      const eye=this.eye=parkourCamera(player,this.reducedMotion?.matches,this.level,t,this.eye);
      this.camera.position.set(player.x,player.y+eye.height,player.z);
      this.camera.rotation.set((player.pitch || 0)+eye.pitch,player.yaw || 0,eye.bank,'YXZ');
    }
    const cx=this.camera.position.x, cz=this.camera.position.z;
    if(Math.abs(cx-this.lightFocus.x)>13 || Math.abs(cz-14-this.lightFocus.z)>14) this.shiftLight(cx,cz-14);
    this.sky.position.copy(this.camera.position);
    this.camera.updateProjectionMatrix();
    for (let i=0;i<this.pickups.length;i++) {
      const item=this.pickups[i];
      const visible=!player.collected?.has(i);
      item.group.visible=item.base.visible=visible;
      if (!visible) continue;
      item.group.position.y=this.level.pickups[i].y+.16*Math.sin(t*2.5+i*1.6);
      const faceAngle=Math.atan2(cx-item.group.position.x,cz-item.group.position.z);
      item.group.rotation.y=faceAngle+.30*Math.sin(t*1.4+i*2.1);
      item.group.rotation.z=.075*Math.sin(t*1.3+i);
    }
  }

  render() {
    if (!this.level) return;
    const width=this.canvas.clientWidth || 1, height=this.canvas.clientHeight || 1;
    if (this.size[0]!==width || this.size[1]!==height) {
      this.size=[width,height];
      this.renderer.setSize(width,height,false);
      this.camera.aspect=width/height;
      this.camera.updateProjectionMatrix();
    }
    this.renderer.render(this.scene,this.camera);
  }
}
