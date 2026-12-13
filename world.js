import * as THREE from './vendor/three.module.js';
import { courseObstacleSurfaces, parkourCamera } from './world-lite.js';
import fjell from './assets/fjell.webp';
import skumring from './assets/skumring.webp';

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
  // The four atlases use cool glass and warm light as separate shader masks.
  const [stone, frame, mullion, glass, bays] = [
    ['#d4d5ce','#25374b','#ccd2cd','#729eb5',8],
    ['#355268','#213848','#729aaa','#5385a7',12],
    ['#c18166','#473d41','#deb897','#597992',8],
    ['#92a4b5','#243a54','#e2e0cf','#385e87',10],
  ][style];
  return surfaceTexture(480, (ctx, size) => {
    const rand = seeded(244 + style * 204);
    const cell = size / bays, floor = size / 6;
    const fill = (color, x, y, w, h) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };
    fill(stone, 0, 0, size, size);
    for (let row = 0; row < 6; row++) {
      const line = row * floor;
      const upper = [14, 2, 9, 4][style];
      const margin = [4, 1, 9, 4][style];
      const height = [47, 70, 57, 60][style];
      const y = line + upper;
      const glassColor = ctx.createLinearGradient(0, y, 0, y + height);
      glassColor.addColorStop(0, frame);
      glassColor.addColorStop(.12, glass);
      glassColor.addColorStop(.55, glass);
      glassColor.addColorStop(1, frame);
      for (let col = 0; col < bays; col++) {
        const x = col * cell + margin, width = cell - margin * 2;
        const lit = rand() < (row === 2 ? .26 : .13);
        fill(frame, x - 1, y - 1, width + 2, height + 3);
        fill(glassColor, x, y, width, height);
        if (lit) {
          fill(rand() > .35 ? '#ffbd79' : '#f59456', x + 1, y + 2, width - 2, height - 4);
          fill('#fff1bd', x + 1, y + 3, width - 2, 4);
        }
        if (rand() < .55) {
          const blind = Math.floor(rand() * (height - 10));
          fill('rgba(18,33,57,.36)', x, y, width, blind);
          fill('rgba(222,221,202,.28)', x, y + blind, width, 1);
        }
        if (style !== 1) fill(frame, x + width / 2, y, 2, height);
        if (style === 3 || style === 1) {
          fill(mullion, col * cell, line, style === 3 ? 3 : 1, floor);
          fill('rgba(0,15,35,.3)', col * cell + 3, line, 2, floor);
        }
        fill('rgba(232,241,242,.47)', x, y + height + 2, width, 1);
        fill('rgba(4,19,32,.28)', x, y, width, 3);
        if (rand() < .35) fill('rgba(33,40,47,.36)', x, y + height - 8, width * .45, 8);
      }
      fill('rgba(12,28,42,.30)', 0, line + floor - 3, size, 3);
      fill('rgba(248,239,216,.58)', 0, line, size, 1);
    }
    grain(ctx, size, 6, 316);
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
  const panorama = new THREE.TextureLoader().load(port ? skumring : fjell);
  panorama.colorSpace = THREE.SRGBColorSpace;
  // Front and back hemispheres meet at mirrored meridians. Taper the poles
  // into solid sky so the panorama never stretches overhead or underfoot.
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      panorama: {value: panorama},
      zenith: {value: new THREE.Color(port ? '#101b4e' : '#3976ae')},
      haze: {value: new THREE.Color(port ? '#253964' : '#96b0cf')},
      shoreline: {value: port ? .115 : .21},
    },
    vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 ray;
      uniform sampler2D panorama;
      uniform vec3 zenith,haze;
      uniform float shoreline;
      void main(){
        vec3 dir=normalize(ray);
        float azimuth=atan(dir.x,abs(dir.z)+.00001);
        float height=asin(clamp(dir.y,-1.,1.));
        vec2 uv=vec2(.5+azimuth/3.14159265,shoreline+height/1.45);
        vec3 sky=texture2D(panorama,clamp(uv,0.,1.)).rgb;
        sky=mix(sky,zenith,smoothstep(.82,1.,uv.y));
        sky=mix(haze,sky,smoothstep(.01,.16,uv.y));
        gl_FragColor=vec4(sky,1.);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(360, 36, 18),material);
  dome.renderOrder = -10;
  material.addEventListener('dispose', () => panorama.dispose());
  return dome;
}

// A single draw call for each flock, with the wing tips articulated in the shader.
function gulls() {
  const positions = [], wings = [];
  const rand = seeded(1732);
  for (let i = 0; i < 19; i++) {
    const group = i % 3;
    const x = (group - 1) * 43 + (rand() - .5) * 38;
    const y = 10 + rand() * 6 + group * 2;
    const z = -49 - group * 84 + rand() * 16;
    for (const side of [-1, 1]) {
      for (const [span,rise,depth] of [[0,0,0],[.42,.18,-.27],[.87,.07,.06],[0,0,0],[.42,.02,.03],[.42,.18,-.27]]) {
        positions.push(x + side * span, y + rise, z + depth);
        wings.push(span, i * 4.25);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('wing',new THREE.Float32BufferAttribute(wings,2));
  const material = new THREE.ShaderMaterial({
    uniforms:{time:{value:0}}, side:THREE.DoubleSide,
    vertexShader:`
      uniform float time;
      attribute vec2 wing;
      void main(){
        vec3 p=position;
        float phase=time*.38+wing.y;
        p.x+=sin(phase)*5.;
        p.y+=sin(phase*1.6)*1.3+wing.x*wing.x*.27*sin(time*5.+wing.y);
        p.z+=cos(phase)*7.;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`void main(){ gl_FragColor=vec4(.19,.24,.31,1.); }`
  });
  return new THREE.Mesh(geometry,material);
}

function labelTexture(label, color) {
  const canvas = document.createElement('canvas');
  canvas.width = /^\d+$/.test(label) ? 154 : label.length * 90;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = color;
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.font = 'italic 900 112px "Arial Narrow", Arial, sans-serif';
  c.fillText(label, canvas.width/2 - 6, 69, canvas.width-18);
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
  const enamel = '#f3753c', edge = '#ef502e', steel = '#394963';
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
    b.beam(x + dx*spread, base, z + dz*spread, x + dx*spread*.66, top, z + dz*spread*.6, .83*scale, edge);
    b.box(x+dx*spread,base+.60,z+dz*spread,3*scale,1.3,1.8*scale,steel);
  }
  for (const dz of [-1,1]) {
    const lineZ=z+dz*spread*.6;
    b.box(x+5*scale,top,lineZ,37*scale,1.1*scale,.72*scale,enamel);
    b.box(x+5*scale,top+scale*.65,lineZ,37*scale,.18*scale,.82*scale,edge);
    b.beam(x-9*scale,top,lineZ,x-3*scale,top+10*scale,lineZ,.65*scale,enamel);
    for(const span of [-13,6,14,21]) {
      b.beam(x-3*scale,top+10*scale,lineZ,x+span*scale,top,lineZ,.09*scale,steel);
    }
    const brace=base+12*scale;
    b.beam(x-4.3*scale,brace,z+dz*4.2*scale,x+4.3*scale,brace,z+dz*4.2*scale,.44*scale,edge);
    b.beam(x-3.4*scale,top,lineZ,x+4.3*scale,brace,z+dz*4.2*scale,.35*scale,enamel);
  }
  b.box(x-3*scale,top+10*scale,z,.8*scale,.8*scale,spread*1.3,enamel);
  for (let i=0;i<5;i++) b.box(x+(i*7-9)*scale,top,z,.3*scale,.35*scale,spread*1.25,edge);
  b.box(x-9.5*scale,top+1.6*scale,z,4.2*scale,2.3*scale,5*scale,'#d8d7cb');
  b.box(x-9.5*scale,top+2.4*scale,z,4.4*scale,.8*scale,5.2*scale,steel);
  const loadX=x+8*scale, loadY=top-13*scale;
  for(const side of [-1,1]) b.box(loadX+side*3*scale,(top+loadY)*.5,z,.08,top-loadY,.08,steel);
  b.box(loadX,loadY,z,8*scale,.41*scale,1.9*scale,'#eb9732');
  b.box(loadX,loadY-1.6,z,7.7*scale,2.8,2.82,'#4095aa');
  for(let xSlot=-3.5;xSlot<3.6;xSlot+=.54) {
    b.box(loadX+xSlot*scale,loadY-1.6,z+1.42,.10,2.65,.08,'#296184');
  }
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

function shadeWindows(material, port, sky) {
  // Give each pane an angle-dependent skyline reflection without rendering a
  // second camera. A building's lower floors receive less light from the sky.
  material.customProgramCacheKey = () => port ? 'harbour-glass' : 'ridge-glass';
  material.onBeforeCompile = shader => {
    shader.uniforms.nightCity = {value: port ? 1 : 0};
    shader.uniforms.cityPanorama = sky.panorama;
    shader.uniforms.cityShoreline = sky.shoreline;
    shader.vertexShader = 'varying vec3 cityPosition;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\ncityPosition=(modelMatrix*vec4(transformed,1.)).xyz;'
    );
    shader.fragmentShader = `
      varying vec3 cityPosition;
      uniform float nightCity,cityShoreline;
      uniform sampler2D cityPanorama;
    ` + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      vec3 pixel = sampledDiffuseColor.rgb;
      float lightMask = smoothstep(.27,.66,pixel.r - pixel.b);
      float glassMask = smoothstep(.046,.21,pixel.b - pixel.r);
      vec3 viewRay = normalize(cityPosition-cameraPosition);
      vec3 reflection = reflect(viewRay,inverseTransformDirection(normal,viewMatrix));
      float heightFade = smoothstep(-38.,10.,cityPosition.y);
      float skyExposure = smoothstep(-.24,.29,reflection.y);
      float azimuth = atan(reflection.x,abs(reflection.z)+.00001);
      float height = asin(clamp(reflection.y,-1.,1.));
      vec2 skyUV = vec2(.5+azimuth/3.14159265,cityShoreline+height/1.45);
      vec3 reflectionColor = texture2D(cityPanorama,clamp(skyUV,0.,1.)).rgb;
      float reflectionWeight = (.11+.78*skyExposure)*heightFade*glassMask;
      diffuseColor.rgb *= mix(.24,1.,heightFade) * (1. - .50*glassMask);
      totalEmissiveRadiance += reflectionColor * reflectionWeight;
      totalEmissiveRadiance += pixel * lightMask * mix(.22,1.30,nightCity);`
    );
  };
}

function harbourWater(city, z) {
  // Long reflected bars break up in the ripples below the loading cranes.
  const water = new THREE.ShaderMaterial({
    uniforms: { tide: { value: 0 } },
    vertexShader: `
      varying vec3 harbourPosition;
      void main() {
        harbourPosition=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(harbourPosition,1.);
      }`,
    fragmentShader: `
      varying vec3 harbourPosition;
      uniform float tide;
      void main() {
        vec2 p=harbourPosition.xz;
        vec3 ray=normalize(harbourPosition-cameraPosition);
        float ripple=sin(p.y*7.+sin(p.x*.8+tide)+2.*cos(p.y*1.9+tide))+.4*sin(p.x+p.y*16.-tide);
        float rippleLight=clamp(ripple*.36+.51,0.,1.);
        float marks=pow(max(0.,sin(p.x*.56+ray.x*1.4+ripple*.40)),12.);
        vec3 color=mix(vec3(.009,.032,.076), vec3(.034,.16,.32),rippleLight);
        color+=vec3(.94,.31,.085)*marks*max(0.,rippleLight-.36);
        color=mix(color,vec3(.084,.15,.34),pow(1.+ray.y,2.));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(780,820), water);
  if (!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    surface.onBeforeRender=()=>{ water.uniforms.tide.value=performance.now()*.0008; };
  }
  surface.rotation.x=-Math.PI/2;
  surface.position.set(0,-31,z);
  city.add(surface);
}

function background(city, b, materials, level, port, sky) {
  const random = seeded(port ? 907 : 213);
  const farEnd = level.platforms.at(-1).z;
  const pick = values => values[Math.floor(random()*values.length)];
  const tints = ['#e4ebfc', '#f6fdff', '#dce1fe', '#e5f4fd', '#fcead7'];
  const outline = port ? '#8295b4' : '#d4d7d1';
  const trim = port ? '#394869' : '#556a80';
  const warm = port ? '#ffb650' : '#ffc28d';
  const windows = materials.front;
  windows.forEach(material => shadeWindows(material,port,sky));
  const lights = new THREE.MeshBasicMaterial({vertexColors:true, side:THREE.DoubleSide});
  const leaves = [];
  const beaconPositions = [], beaconColors = [];
  const lightBar = (x, y, z, width, height, color) => {
    const a=x-width/2, c=x+width/2;
    b.quad(lights,[a,y,z],[c,y,z],[c,y+height,z],[a,y+height,z],1,1,color);
    if (port && height>.15) {
      beaconPositions.push(x,y+height*.5,z+.06);
      beaconColors.push(...new THREE.Color(color).toArray());
    }
  };

  function terrace(x,y,z,w) {
    b.box(x,y+.20,z,w,.41,1.45,'#c4c5b9');
    b.box(x,y+.42,z,w-.17,.04,1.28,'#3d5248');
    for(let i=0;i<w-1;i+=1.9) {
      const tx=x-w/2+i+.75, h=.85+random()*1.08;
      b.box(tx,y+.4+h*.5,z,.13,h,.13,'#614836');
      const tone=pick(['#39665c','#779960','#527d53','#a7a350','#667e48']);
      leaves.push([tx,y+h+.75,z,.97+random()*.33,1.35+random()*.55,tone]);
      leaves.push([tx+.65,y+h+.28,z+.3,.74,.91,'#54824f']);
    }
  }

  function building(x,z,w,d,top,detail,style) {
    const mat=windows[style], tint=pick(tints), tile=18+random()*4;
    const cap=style===1 ? trim : outline;
    b.walls(mat,x,z,w,d,VOID,top,tint,tile);
    b.box(x,top-.08,z,w+.26,.21,d+.26,cap);
    const front=z+d/2+.08;
    if(style===1 || style===3) {
      for(const hand of [-1,1]) {
        const edge=x+hand*(w/2-.22);
        b.box(edge,(VOID+top)/2,front,.33,top-VOID,.26,cap);
        if(port && detail) lightBar(edge,top-11,front+.16,.16,11,'#83ccff');
      }
    }
    if(style===0 && detail) {
      for(let y=top-5; y>Math.max(VOID,top-25);y-=6) {
        b.box(x,y,front+.27,w+.54,.23,1.2,cap);
        b.box(x,y+.48,front+.82,w+.36,.6,.08,trim);
        b.box(x,y+.81,front+.82,w+.36,.06,.08,outline);
      }
    }
    if(style===3 && detail) {
      const sx=x+Math.sign(x)*(w*.5-.33);
      for(let i=0;i<6;i++) b.box(sx,top-13,z+d*(i/6-.41),1,27,.21,outline);
    }
    if(random()>.43) {
      const step=2.2+random()*5.9;
      if(!port && detail && style!==2) terrace(x,top,z+d*.385,w*.82);
      w*=.71; d*=.59;
      b.walls(mat,x,z,w,d,top,top+step,tint,tile);
      top+=step;
      b.box(x,top,z,w+.28,.24,d+.28,cap);
    }
    if (port || (detail && style===1)) {
      lightBar(x,top-.37,z+d/2+.08,w-.7,.11,style===1?'#81caff':warm);
    }
    if (detail) {
      rings(b,x,z,top+.17,w-.15,d-.15,.11,.32,outline);
      aircon(b,x-w*.22,top,z+d*.16,1.8+random()*.9,1.4);
      const h=1.1+random()*1.4;
      b.box(x+w*.15,top+h/2,z-d*.14,w*.3,h,d*.25,trim);
      b.box(x+w*.15,top+h,z-d*.14,w*.33,.13,d*.28,outline);
      if (random()>.47) antenna(b,x-w*.25,top,z-d*.25,3+random()*3.8);
      if (!port && random()>.52) terrace(x,top,z+d*.37,w*.71);
      if (port) {
        for(const hand of [-1,1]) lightBar(x+hand*w*.44,top+.15,z+d/2,.22,.22,'#ff794d');
      }
    } else if(random()>.52) {
      b.box(x,top+.68,z,w*.53,1.35,d*.47,trim);
      if (random()>.64) b.box(x,top+3.7,z,.24,6.7,.24,outline);
    }
    return top;
  }

  // A narrow stepped landmark with an illuminated crown gives each district a
  // distinct silhouette, even from the opposite end of the route.
  function landmark(x,z,y,w) {
    const mat=windows[1], color=port ? '#81dfff' : '#ffd49f';
    let base=VOID;
    for(let i=0;i<3;i++) {
      const h=i===0 ? y-13 : i===1 ? y-5 : y;
      const width=w*(1-i*.19);
      b.walls(mat,x,z,width,width,base,h,'#d4e8fa',21);
      b.box(x,h,z,width+.45,.35,width+.45,trim);
      lightBar(x,h-.52,z+width*.5+.075,width,.22,color);
      for(const side of [-1,1]) {
        b.box(x+side*(width/2-.15),(base+h)/2,z+width/2,.51,h-base,.37,outline);
      }
      base=h;
    }
    b.box(x,y+3.25,z,1.5,6.5,1.5,trim);
    b.box(x,y+7.5,z,.27,8.5,.27,outline);
    lightBar(x,y+11.6,z+.17,.38,.47,'#ff674c');
  }

  if(port) harbourWater(city,farEnd*.5);
  else b.box(0,VOID-.4,farEnd*.5,760,.8,760,'#455365');

  for (const side of [-1,1]) {
    for (let row=0;row<4;row++) {
      for(let z=39,number=0;z>farEnd-45;z-=23,number++) {
        if(port && side===1 && row<3) continue;
        const w=10+random()*8,d=12+random()*7;
        const streetZ=z+(random()-.5)*3.5;
        const nearby=level.platforms.filter(p=>Math.abs(p.z-streetZ)<27);
        const border=Math.max(9,...nearby.map(p=>side*p.x+p.w/2));
        const x=side*(Math.max(15,border+5)+w/2+row*24+random()*2);
        const rise=random();
        let top;
        if(row===0) top=-12+rise*13;
        else if(row===1) top=-11+rise*22;
        else top=-7+rise*32;
        if(row===1 && number%5===3) {
          landmark(x,streetZ,side===1?19:26,w);
          continue;
        }
        const style=pick(row<2 ? [0,1,1,2,3] : [0,1,1,3]);
        const roof=building(x,streetZ,w,d,top,row<2,style);
        if(!port && row===0 && number===2 && side===-1) waterTower(city,b,x,roof,streetZ);
        if(!port && row===0 && number===6 && side===1) waterTower(city,b,x,roof,streetZ);
      }
    }
  }
  // Keep a low, irregular silhouette against the painted fjord across the bay.
  for(let x=-166;x<=166;x+=18) {
    const z=farEnd-39-random()*28;
    building(x+random()*2,z,10+random()*6,13,-12+random()*21,false,pick([0,1,3]));
  }

  if (port) {
    const palette=['#ee6036','#2e889d','#d59842','#7d93b1','#9a4c42','#bdb296'];
    for(let i=0;i<6;i++) {
      const z=-21-i*49,scale=i%2?1.38:1.20;
      const yardY=-21, cx=41+(i%2)*5;
      b.box(cx,yardY-6,z,27,12,46,'#465064');
      b.box(cx,yardY,z,27.25,.30,46,'#8995a0');
      portalCrane(b,cx,z,yardY,scale);
      const top=yardY+30*scale;
      for(const f of [-1,1]) {
        lightBar(cx+f*13*scale,top-.05,z+3.5*scale,.57,.43,'#ff7540');
        lightBar(cx+f*5*scale,top-.55,z+3.5*scale,3.2,.18,'#fff1a8');
      }
      lightBar(cx-3*scale,top+10*scale,z+3.7*scale,.61,.5,'#ff4833');
      for(let col=0;col<5;col++) {
        for(let row=0;row<4;row++) {
          const x=cx-10.5+col*3.3, pz=z+row*10-15;
          const count=1+Math.floor(random()*5);
          for(let k=0;k<count;k++){
            const y=yardY+.16+2.68*(k+.5), shade=pick(palette);
            b.box(x,y,pz,3.1,2.61,9.6,shade);
            b.box(x,y+1.22,pz,3.2,.13,9.67,'#586271');
            if(col===0) {
              for(let j=-4;j<=4;j++) b.box(x-1.56,y,pz+j,.07,2.5,.1,shade);
            }
          }
        }
      }
    }
    for(let i=0;i<2;i++) {
      const x=69, z=-33-i*128;
      b.box(x,-28,z,13,6,82,'#263c59');
      b.box(x,-25,z,13.1,.57,82,'#e9683c');
      b.box(x,-20,z+32,11,10,11,'#c1d0de');
      b.box(x,-14,z+32,14,3,13,'#536b8b');
      lightBar(x,-14.6,z+38.6,12,.8,'#ffd28a');
      for(let k=0;k<7;k++) for(let j=-1;j<=1;j++) {
        b.box(x+j*3.7,-22,z+19-k*9,3.5,5.7,8.4,pick(palette));
      }
    }
  } else {
    towerCrane(b,33,-51,-15,29,22,'#ee982f',-1);
    towerCrane(b,-44,-87,-16,34,25,'#e98a35',1);
    towerCrane(b,40,18,-18,30,17,'#db8239',-1);
  }

  if (beaconPositions.length) {
    const glow=surfaceTexture(64,(ctx,s)=>{
      const r=s/2;
      const falloff=ctx.createRadialGradient(r,r,0,r,r,r);
      falloff.addColorStop(0,'#ffffff');
      falloff.addColorStop(.11,'#ffffffaa');
      falloff.addColorStop(.35,'#ffffff35');
      falloff.addColorStop(1,'#ffffff00');
      ctx.fillStyle=falloff;
      ctx.fillRect(0,0,s,s);
    });
    const bulbs = new THREE.BufferGeometry();
    bulbs.setAttribute('position',new THREE.Float32BufferAttribute(beaconPositions,3));
    bulbs.setAttribute('color',new THREE.Float32BufferAttribute(beaconColors,3));
    const halo = new THREE.PointsMaterial({map:glow,vertexColors:true,size:3.8,
      transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false});
    city.add(new THREE.Points(bulbs,halo));
  }

  if (leaves.length) {
    const foliage = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1,0),
      new THREE.MeshStandardMaterial({flatShading:true,roughness:1}),leaves.length);
    const matrix=new THREE.Object3D(), color=new THREE.Color();
    leaves.forEach(([x,y,z,w,h,tone],i)=>{
      matrix.position.set(x,y,z);matrix.scale.set(w,h,w*.91);
      matrix.rotation.set(0,random()*TAU,random()*.34-.17);
      matrix.updateMatrix();
      foliage.setMatrixAt(i,matrix.matrix);
      foliage.setColorAt(i,color.set(tone));
    });
    foliage.receiveShadow=foliage.castShadow=true;
    city.add(foliage);
  }
}

function rail(b, x, y, z, length, color) {
  if (length < 1) return;
  for (let i=0; i<=2; i++) b.box(x,y+.46,z-length/2+length*i/2,.072,.89,.072,color);
  b.box(x,y+.92,z,.09,.085,length,color);
  b.box(x,y+.49,z,.055,.055,length,color);
}

const TRACK_LIME = '#dafe36';
const TRACK_DARK = '#1a2a38';
const TRACK_ICE = '#7affdf';

function coursePrint() {
  const sail = surfaceTexture(512, (c, size) => {
    c.fillStyle = TRACK_LIME;
    c.fillRect(0, 0, size, size);
    c.fillStyle = TRACK_DARK;
    c.fillRect(0, 0, 18, size);
    for (let i = 0; i < 3; i++) {
      const y = 29 + i * 26;
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(size, y - 28);
      c.lineTo(size, y - 12);
      c.lineTo(0, y + 16);
      c.fill();
    }
    c.translate(264, 286);
    c.rotate(-Math.PI / 2);
    c.font = 'italic 900 193px Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('TAKSPRANG', 0, 0, 328);
    c.fillRect(-210, -276, 28, 550);
  });
  sail.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map:sail, vertexColors:true, side:THREE.DoubleSide, toneMapped:false });
}

function courseFlag(b, material, x, y, z, side, height) {
  const fabric = .79;
  b.box(x,y+height/2,z,.071,height,.071,TRACK_DARK);
  b.box(x,y+.08,z,.26,.16,.30,'#637583');
  b.box(x,y+height-.07,z,.095,.17,.095,TRACK_LIME);
  const outerX = x+side*fabric;
  const low = y+height*.24;
  const inner = [[x,low,z],[x,y+height-.13,z]];
  const outer = [[outerX,low+side*.1,z-.16],[outerX+side*.14,y+height-.28,z+.17]];
  const [left,right] = side>0 ? [inner,outer] : [outer,inner];
  b.quad(material,left[0],right[0],right[1],left[1],1,1);
}

function finishLine(city, b, roof, finishZ, lights) {
  const {x,y,w} = roof;
  // The opening matches the full width checked by the physics engine.
  const span = w+.55;
  const h = 4.35;
  for (const side of [-1,1]) {
    const px=x+side*span/2;
    b.box(px,y+.23,finishZ,.75,.46,1.1,TRACK_DARK);
    b.box(px,y+h/2,finishZ,.46,h,.52,TRACK_DARK);
    b.box(px,y+.83,finishZ,.49,.13,.55,TRACK_LIME);
    b.box(px,y+h*.62,finishZ,.48,1.58,.53,'#485869');
    b.beam(px,y+1.7,finishZ,px-side*2.16,y+h,finishZ,.19,TRACK_DARK);
    b.beam(px,y+.35,finishZ+1.6,px,y+1.89,finishZ,.15,TRACK_DARK);
    const front=finishZ+.275;
    b.quad(lights,[px-.10,y+.99,front],[px+.10,y+.99,front],
      [px+.10,y+h-.46,front],[px-.10,y+h-.46,front],1,1,TRACK_LIME);
  }
  b.box(x,y+h,finishZ,span+.72,1.08,.56,TRACK_DARK);
  b.box(x,y+h+.53,finishZ,span+.82,.11,.64,TRACK_LIME);
  b.box(x,y+h-.53,finishZ,span+.82,.10,.64,TRACK_LIME);
  const count=30;
  const cell=span/count;
  for (let i=0; i<count; i++) {
    const cx=x-span/2+(i+.5)*cell;
    for (let j=0; j<2; j++) {
      const color=(i+j)%2===0 ? WHITE : TRACK_DARK;
      b.box(cx,y+.018,finishZ+(j-.5)*cell,cell,.023,cell,color);
      if (Math.abs(i+.5-count/2)>5) b.box(cx,y+h+(j-.5)*.42,finishZ+.29,cell,.42,.035,color);
    }
  }
  const label = new THREE.Mesh(new THREE.PlaneGeometry(2.65,1.08),
    new THREE.MeshBasicMaterial({map:labelTexture('MÅL',TRACK_LIME),transparent:true,depthWrite:false,toneMapped:false}));
  label.position.set(x,y+h,finishZ+.31);
  city.add(label);
}

function trackEdges(b, p, lights, next) {
  const {x,y,z,w,d}=p;
  const n=z-d/2, s=z+d/2;
  const tone = p.dropLanding || p.checkpoint ? TRACK_ICE : TRACK_LIME;
  const laneWidth = w-.76;
  for (const side of [-1,1]) {
    const edge=x+side*laneWidth/2;
    b.box(edge,y+.009,z,.39,.015,d-.30,TRACK_DARK);
    b.box(edge-side*.39,y+.01,z,.065,.016,d-.63,WHITE);
    // Recessed side lights and paired paint marks tick past the player at speed.
    for (let k=n+.52; k<s-.64; k+=2.3) {
      b.top(lights,edge,y+.023,k+.25,.105,.42,1,tone);
      b.box(edge-side*.61,y+.012,k+.11,.31,.015,.06,WHITE);
    }
    b.top(lights,edge,y+.024,n+1.58,.235,2.65,1,tone);
    b.top(lights,edge,y+.024,s-1.08,.23,1.43,1,tone);
    b.box(edge-side*.22,y-.24,s+.109,1.38,.27,.16,TRACK_DARK);
    const left=edge-side*.22-.52, front=s+.195;
    b.quad(lights,[left,y-.29,front],[left+1.04,y-.29,front],
      [left+1.04,y-.17,front],[left,y-.17,front],1,1,tone);
  }
  if (!next) return;
  const lip = next.dropLanding ? TRACK_ICE : TRACK_LIME;
  b.box(x,y+.012,n+.39,w-.96,.020,.53,TRACK_DARK);
  b.top(lights,x,y+.028,n+.57,w-.96,.13,1,lip);
  const count=Math.floor((w-1.3)/.55);
  const pitch=(w-1.3)/count;
  for (let k=0; k<count; k++) {
    const px=x+(k-(count-1)*.5)*pitch;
    b.box(px,y+.026,n+.29,pitch*.48,.013,.29,lip,-.48);
  }
  // Stencilled double chevron is aligned with the actual next roof.
  const dx=next.x-x;
  const yaw=-Math.atan2(dx,z-next.z);
  const offset=THREE.MathUtils.clamp(dx*.27,-w*.22,w*.22);
  const width=Math.min(3.15,w*.34);
  const arrowZ=n+Math.min(3.45,d*.18);
  for (let k=0; k<2; k++) {
    const ax=x+offset+k*Math.sin(yaw)*1.01;
    const az=arrowZ+k*Math.cos(yaw)*1.01;
    arrow(b,ax,y,az,width,yaw,TRACK_DARK);
    arrow(b,ax,y+.005,az,width*.78,yaw,lip);
  }
}

function contactShade() {
  const map=surfaceTexture(128, (ctx,size) => {
    const pixels=ctx.createImageData(size,size);
    for (let j=0; j<size; j++) for (let i=0; i<size; i++) {
      const u=Math.max(0,Math.abs(i-64)-43)/21;
      const v=Math.max(0,Math.abs(j-64)-24)/40;
      const alpha=1-Math.min(1,Math.hypot(u,v));
      pixels.data[(j*size+i)*4+3]=Math.round(110*alpha*alpha);
    }
    ctx.putImageData(pixels,0,0);
  });
  return new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
}

function route(city, b, materials, level, port) {
  const path = level.platforms;
  const lights = new THREE.MeshBasicMaterial({ vertexColors:true, toneMapped:false });
  const sail = coursePrint();
  const shade = contactShade();
  const obstacles = level.obstacles ?? [];
  for (const o of obstacles) {
    const surface = path[o.platformIndex];
    const width = Math.min(surface.w, o.w*1.22);
    const depth = o.type==='gate' ? 4.8 : o.d+2.25;
    const cx = THREE.MathUtils.clamp(o.x, surface.x-(surface.w-width)/2, surface.x+(surface.w-width)/2);
    b.quad(shade,[cx-width/2,surface.y+.008,o.z+depth/2],[cx+width/2,surface.y+.008,o.z+depth/2],
      [cx+width/2,surface.y+.008,o.z-depth/2],[cx-width/2,surface.y+.008,o.z-depth/2],1,1);
    if (o.type==='gate') {
      // The same aqua color follows the player underneath the shutter.
      for (const side of [-1, 1]) {
        const railX = o.x + side * 1.52;
        b.box(railX,surface.y+.014,o.z,.20,.017,o.d+6.2,TRACK_DARK);
        b.top(lights,railX,surface.y+.026,o.z,.067,o.d+6,1,TRACK_ICE);
        for (let j=0; j<4; j++) {
          b.box(railX+side*.33,surface.y+.014,o.z+1.2+j*.56,.46,.019,.21,TRACK_ICE,-side*.39);
        }
      }
    }
  }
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

    trackEdges(b,p,lights,path[i+1]);
    if (i===0 || p.checkpoint || p.finish) {
      const flagZ = i===0 ? z+1.5 : p.finish ? level.finishZ-1.55 : s-1.62;
      for (const side of [-1,1]) {
        const foot = x+side*(w/2+.14);
        b.box(foot,y-.1,flagZ,.52,.30,.50,TRACK_DARK);
        courseFlag(b,sail,foot,y,flagZ,side,p.finish ? 5.7 : 4.35);
      }
    }
    if(i!==0) {
      const badgeX=l+w*.24;
      b.box(badgeX,y-1.02,s-.065,2.16,1.08,.145,INK);
      b.box(badgeX-.83,y-1.02,s+.011,.16,.91,.025,TRACK_LIME);
      const mat=new THREE.MeshBasicMaterial({map:labelTexture(String(i+1).padStart(2,'0'), TRACK_LIME),transparent:true,depthWrite:false});
      const sign=new THREE.Mesh(new THREE.PlaneGeometry(1.17,.72),mat);
      sign.position.set(badgeX+.08,y-1.04,s+.018);
      city.add(sign);
    }
    if(i===0) {
      addFloorLabel(city,'START',TRACK_DARK,x,y,z+d*.22,Math.min(w*.60,5.0),1.55);
      const lineZ=z+d*.16;
      b.box(x,y+.009,lineZ,w-.98,.014,.49,TRACK_DARK);
      for(let j=0;j<18;j++) b.box(x+(j-8.5)*(w-1.3)/18,y+.022,lineZ,(w-1.3)/36,.01,.30,TRACK_LIME,-.39);
    } else if (p.finish || i===path.length-1) {
      finishLine(city,b,p,level.finishZ ?? z-d*.15,lights);
      addFloorLabel(city,'MÅL',TRACK_DARK,x,y,level.finishZ+3,Math.min(w*.56,4.7),1.45);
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
      const gateZ = s-1.62;
      b.top(lights,x,y+.018,gateZ,w-.96,.09,1,TRACK_ICE);
      for (const sign of [-1,1]) {
        const postX=x+sign*(w/2+.14);
        b.box(postX,y+.81,gateZ,.27,1.62,.25,TRACK_DARK);
        b.quad(lights,[postX-.071,y+.10,gateZ+.128],[postX+.071,y+.10,gateZ+.128],
          [postX+.071,y+1.53,gateZ+.128],[postX-.071,y+1.53,gateZ+.128],1,1,TRACK_ICE);
      }
    }
  });
}

function addCourseObstacles(city,level) {
  const positions=[], normals=[], colors=[], matte=[], luminous=[];
  const color=new THREE.Color(), a=new THREE.Vector3(), ab=new THREE.Vector3(), ac=new THREE.Vector3();
  const normal=new THREE.Vector3();
  function polygon(points,n,tint,offset) {
    const start=positions.length/3;
    color.set(tint);
    const indices=color.g>.78 && color.b<.85 ? luminous : matte;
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
  if(!matte.length) return;
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(matte.concat(luminous));
  geo.addGroup(0,matte.length,0);
  geo.addGroup(matte.length,luminous.length,1);
  const props=new THREE.Mesh(geo,[
    new THREE.MeshStandardMaterial({vertexColors:true,roughness:.82,metalness:.07}),
    new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false}),
  ]);
  props.castShadow=props.receiveShadow=true;
  city.add(props);
}

function pickupBeacon(tint) {
  const texture = surfaceTexture(256, (c,size) => {
    const r = size/2;
    const glow = c.createRadialGradient(r,r,0,r,r,r);
    glow.addColorStop(0,tint+'94');
    glow.addColorStop(.42,tint+'6a');
    glow.addColorStop(.67,tint+'22');
    glow.addColorStop(1,tint+'00');
    c.fillStyle=glow;
    c.fillRect(0,0,size,size);
  });
  const material = new THREE.MeshBasicMaterial({
    map:texture, toneMapped:false, transparent:true, blending:THREE.AdditiveBlending,
    side:THREE.DoubleSide, depthWrite:false,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(3.6,3.6),material);
}

function createPickup(type) {
  const speed=type==='speed';
  const tint=speed ? '#e4ff38' : '#57f5ff';
  const group=new THREE.Group();
  const edge=new THREE.MeshBasicMaterial({ color:tint, toneMapped:false });
  const body=new THREE.MeshBasicMaterial({ color:speed ? '#345024' : '#144759', toneMapped:false });
  const fill=new THREE.Mesh(new THREE.CircleGeometry(.80,6,Math.PI/2), body);
  fill.position.z=-.086;
  const frame=new THREE.Mesh(new THREE.TorusGeometry(.81,.046,5,6),edge);
  frame.rotation.z=Math.PI/2;
  const glow=pickupBeacon(tint);
  glow.position.z=-.10;
  group.add(fill,frame,glow);

  const points = speed ?
    [[.18,.62],[-.38,-.03],[-.07,-.03],[-.2,-.62],[.38,.08],[.07,.08]] :
    [[0,.58],[.5,.10],[.5,-.14],[.14,.11],[.14,-.50],[-.14,-.50],[-.14,.11],[-.5,-.14],[-.5,.10]];
  const shape=new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(x,y)));
  const icon=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{
    depth:.09,bevelEnabled:true,bevelSize:.022,bevelThickness:.023,bevelSegments:1,
  }),edge);
  group.add(icon);

  const orbit=new THREE.Mesh(new THREE.RingGeometry(.96,1.013,48,1,.12,1.64),
    new THREE.MeshBasicMaterial({color:'#f2ffe4',toneMapped:false}));
  const opposite=orbit.clone();
  opposite.rotation.z=Math.PI;
  orbit.add(opposite);
  group.add(orbit);
  const base=pickupBeacon(tint);
  base.rotation.x=-Math.PI/2;
  const halo=new THREE.Mesh(new THREE.RingGeometry(.65,.707,40),edge);
  const scatter=new THREE.Mesh(new THREE.RingGeometry(.83,.85,40),edge);
  base.add(halo,scatter);
  return {group,base,orbit};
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
  constructor(canvas, context = null) {
    this.canvas = canvas;
    this.reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.renderer = new THREE.WebGLRenderer({canvas,context,antialias:true,powerPreference:'high-performance'});
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.camera = new THREE.PerspectiveCamera(60, 1, .07, 470);
    this.camera.rotation.order = 'YXZ';
    this.scene = new THREE.Scene();
    this.hemi = new THREE.HemisphereLight();
    this.sun = new THREE.DirectionalLight();
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048,2048);
    const shadow = this.sun.shadow.camera;
    shadow.left=shadow.bottom=-45;
    shadow.right=shadow.top=45;
    shadow.near=.5;
    shadow.far=160;
    this.sun.shadow.bias=-.00022;
    this.sun.shadow.normalBias=.024;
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
    const haze = port ? '#45538c' : '#b6c7df';
    this.scene.fog = new THREE.FogExp2(haze,port ? .0062 : .0056);
    this.scene.background = new THREE.Color(haze);
    this.hemi.color.set(port ? '#a2c5ff' : '#c5dcff');
    this.hemi.groundColor.set(port ? '#986ca1' : '#c0abb1');
    this.hemi.intensity = port ? 1.38 : 1.83;
    this.sun.color.set(port ? '#ffad76' : '#ffe0ac');
    this.sun.intensity = port ? 1.28 : 3.04;
    this.sky=makeSky(port);
    this.flock=gulls();
    this.city.add(this.sky,this.flock);
    const roofTex=pavement();
    const facades=[0,1,2,3].map(facade);
    for(const tex of [roofTex,...facades]) tex.anisotropy = Math.min(8,this.renderer.capabilities.getMaxAnisotropy());
    const makeMat = map=>new THREE.MeshStandardMaterial({map,roughness:.93,metalness:.025,vertexColors:true});
    const mats = {roof: makeMat(roofTex),front:facades.map(makeMat)};
    const b=new CityGeometry(this.city);
    background(this.city,b,mats,level,port,this.sky.material.uniforms);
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
    this.sun.position.set(x+(port?46:-36),port?36:44,z-62);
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
      const dt = Math.min(.1,Math.max(0,t - (this.eye?.time ?? t)));
      const moving = Math.min(1,Math.hypot(player.vx || 0,player.vz || 0) / 9.8);
      const motion = !this.reducedMotion.matches && mode==='playing';
      const gain = motion ? 1 - Math.exp(-10 * dt) : 1;
      const fov = motion ? 72 + moving * 3 + (player.speedTime > 0 ? 6 : 0) + (player.vaulting ? 2 : 0) : 73;
      this.camera.fov += (fov - this.camera.fov) * (this.eye ? gain : 1);
      const sideSpeed = (player.vx || 0) * Math.cos(player.yaw) - (player.vz || 0) * Math.sin(player.yaw);
      const lean = motion ? THREE.MathUtils.clamp(-sideSpeed * .0032,-.035,.035) : 0;
      this.lean = THREE.MathUtils.lerp(this.lean ?? 0, lean, gain);
      this.footPhase = (this.footPhase ?? 0) + dt * moving * 16.5;
      const bob = motion && player.grounded && !player.crouched ? .02 * moving * Math.sin(this.footPhase) : 0;
      const eye=this.eye=parkourCamera(player,this.reducedMotion?.matches,this.level,t,this.eye);
      this.camera.position.set(player.x,player.y+eye.height+bob,player.z);
      this.camera.rotation.set((player.pitch || 0)+eye.pitch-.085,player.yaw || 0,eye.bank+this.lean,'YXZ');
    }
    const cx=this.camera.position.x, cz=this.camera.position.z;
    if(Math.abs(cx-this.lightFocus.x)>13 || Math.abs(cz-14-this.lightFocus.z)>14) this.shiftLight(cx,cz-14);
    this.sky.position.copy(this.camera.position);
    this.flock.material.uniforms.time.value=this.reducedMotion.matches ? 0 : t;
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
      item.orbit.rotation.z=this.reducedMotion.matches ? 0 : t*.72+i;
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
