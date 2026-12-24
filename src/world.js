/**
 * The meadow: a clear blue sky, a long grassy field, ridges fading into haze,
 * and a few trees to give the eye something to measure distance against.
 *
 * Costs are kept where they show. The sky is one shader on one sphere, the
 * ridges are three rings of flat colour, and the grass is a single instanced
 * mesh of eighteen thousand tufts that sways on the GPU.
 */

import * as THREE from 'three';
import { mark, merge, place, rng, strip, tint } from './geom.js';
import { plantMaterial, seasonal, toonMaterial, RAMP_PLANT } from './toon.js';
import { Daylight } from './daylight.js';

// Tightened from 72: the grass budget is spread over this area, and at 72
// it worked out under one tuft per square metre — scattered spikes, not a
// field. The ridges and the haze carry the distance instead.
export const MEADOW_RADIUS = 48;
const FIELD = 230;

const SKY_HORIZON = 0xd6ecf7;

/** Gentle rolling ground. Shared by everything that needs to sit on it. */
export function groundHeight(x, z) {
  return (
    Math.sin(x * 0.045) * Math.cos(z * 0.038) * 1.05 +
    Math.sin((x + z) * 0.019) * 0.75 +
    Math.cos(x * 0.0115 - z * 0.0145) * 1.3
  ) * 0.5;
}

/** Surface normal, from finite differences — used to stand things upright. */
export function groundNormal(x, z, out = new THREE.Vector3()) {
  const e = 0.6;
  const dx = groundHeight(x + e, z) - groundHeight(x - e, z);
  const dz = groundHeight(x, z + e) - groundHeight(x, z - e);
  return out.set(-dx, 2 * e, -dz).normalize();
}

// ---------------------------------------------------------------------- sky

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize( position );
    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uZenith;
  uniform vec3 uSky;
  uniform vec3 uHaze;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uCloudTint;
  uniform float uCloudBright;
  uniform float uStars;
  uniform float uTime;

  float hash( vec2 p ) {
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
  }

  float noise( vec2 p ) {
    vec2 i = floor( p );
    vec2 f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix(
      mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ),
      mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ),
      f.y );
  }

  float fbm( vec2 p ) {
    float v = 0.0;
    float a = 0.5;
    for ( int i = 0; i < 4; i ++ ) {
      v += a * noise( p );
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    float h = clamp( vDir.y, 0.0, 1.0 );

    // Three bands, blended wide: deep blue overhead, washing out at the rim.
    vec3 col = mix( uHaze, uSky, smoothstep( 0.0, 0.32, h ) );
    col = mix( col, uZenith, smoothstep( 0.22, 0.92, h ) );

    // Stars, before the sun and cloud so both can wash them out.
    if ( uStars > 0.001 && vDir.y > 0.0 ) {
      // Spherical cells, so they do not bunch up overhead.
      vec2 sph = vec2( atan( vDir.z, vDir.x ), acos( clamp( vDir.y, -1.0, 1.0 ) ) );
      vec2 cell = floor( sph * 210.0 );
      float n = hash( cell );
      float near = smoothstep( 0.9958, 1.0, n );
      float twinkle = 0.65 + 0.35 * sin( uTime * 2.1 + n * 300.0 );
      col += vec3( 0.86, 0.91, 1.0 ) * near * twinkle * uStars
             * smoothstep( 0.0, 0.3, vDir.y ) * 2.3;
    }

    // Soft sun — or moon — and the bloom of air around it.
    float sun = max( dot( vDir, uSunDir ), 0.0 );
    col += uSunColor * pow( sun, 320.0 ) * 0.9;
    col += uSunColor * pow( sun, 7.0 ) * 0.13;

    // Thin high cloud, drifting. Only above the horizon, fading into the haze.
    if ( vDir.y > 0.02 ) {
      vec2 p = vDir.xz / ( vDir.y + 0.22 ) * 1.35;
      float c = fbm( p * 0.9 + vec2( uTime * 0.012, uTime * 0.004 ) );
      c = smoothstep( 0.52, 0.86, c ) * smoothstep( 0.02, 0.4, vDir.y );
      col = mix( col, uCloudTint, c * uCloudBright );
    }

    gl_FragColor = vec4( col, 1.0 );
    #include <colorspace_fragment>
  }
`;

function createSky(scene, sunDir) {
  // Values here are placeholders: Daylight writes the real ones on the first
  // frame and whenever the hour changes.
  const uniforms = {
    uZenith: { value: new THREE.Color(0x3f8fd4) },
    uSky: { value: new THREE.Color(0x8fc8ea) },
    uHaze: { value: new THREE.Color(SKY_HORIZON) },
    uSunDir: { value: sunDir },
    uSunColor: { value: new THREE.Color(0xfff4e0) },
    uCloudTint: { value: new THREE.Color(0xffffff) },
    uCloudBright: { value: 0.78 },
    uStars: { value: 0 },
    uTime: { value: 0 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 20),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }),
  );
  sky.name = 'sky';
  sky.frustumCulled = false;
  scene.add(sky);
  return { sky, uniforms };
}

/** Fat cumulus, drawn once into a canvas and pinned high up as billboards. */
function cloudTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const puff = (x, y, r) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.62)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const random = rng(19);
  for (let i = 0; i < 9; i++) {
    const x = size * (0.22 + random() * 0.56);
    const y = size * (0.42 + random() * 0.26);
    puff(x, y, size * (0.1 + random() * 0.14));
  }
  puff(size * 0.5, size * 0.56, size * 0.22);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createClouds(scene) {
  const material = new THREE.SpriteMaterial({
    map: cloudTexture(),
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    fog: false,
  });
  const group = new THREE.Group();
  group.name = 'clouds';
  const random = rng(77);
  const clouds = [];
  for (let i = 0; i < 16; i++) {
    const sprite = new THREE.Sprite(material);
    const spread = 520;
    sprite.position.set(
      (random() - 0.5) * spread * 2,
      90 + random() * 120,
      (random() - 0.5) * spread * 2,
    );
    const s = 110 + random() * 160;
    sprite.scale.set(s, s * (0.42 + random() * 0.18), 1);
    sprite.material = material;
    group.add(sprite);
    clouds.push({ sprite, drift: 0.8 + random() * 1.4 });
  }
  scene.add(group);
  return { clouds, material };
}

// -------------------------------------------------------------------- ground

function createGround(scene) {
  const segments = 108;
  const geometry = new THREE.PlaneGeometry(FIELD, FIELD, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const near = new THREE.Color(0x7fb95e);
  const far = new THREE.Color(0x8cc46a);
  const dip = new THREE.Color(0x5f9b52);
  const dry = new THREE.Color(0xc2cf78);
  const out = new THREE.Color();
  const random = rng(404);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeight(x, z);
    pos.setY(i, y);

    const t = (y + 1.8) / 3.6;
    out.copy(dip).lerp(near, Math.min(Math.max(t, 0), 1));
    out.lerp(far, Math.min(Math.hypot(x, z) / 140, 1) * 0.6);
    // Sun-bleached patches, so the field is not one flat green.
    out.lerp(dry, Math.max(0, Math.sin(x * 0.07) * Math.cos(z * 0.06)) * 0.22 + random() * 0.05);
    colors[i * 3] = out.r;
    colors[i * 3 + 1] = out.g;
    colors[i * 3 + 2] = out.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const ground = new THREE.Mesh(
    geometry,
    seasonal(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP_PLANT })),
  );
  ground.name = 'ground';
  ground.receiveShadow = true;
  scene.add(ground);
  return ground;
}

/** Three silhouette ridges, each paler than the last. */
function createRidges(scene) {
  const rings = [
    { radius: 150, height: 16, color: 0x7ba877, segments: 72, seed: 3 },
    { radius: 215, height: 30, color: 0x8fb8c4, segments: 64, seed: 11 },
    { radius: 300, height: 52, color: 0xaecedd, segments: 56, seed: 23 },
  ];
  const group = new THREE.Group();
  group.name = 'ridges';

  for (const ring of rings) {
    const { radius, height, color, segments, seed } = ring;
    const random = rng(seed);
    const position = [];
    const index = [];
    const phase = random() * 10;

    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const ridge =
        Math.sin(a * 3 + phase) * 0.45 +
        Math.sin(a * 7 + phase * 2) * 0.3 +
        Math.sin(a * 13 + phase * 3) * 0.25;
      const h = height * (0.55 + 0.45 * (ridge * 0.5 + 0.5));
      const r = radius * (0.97 + 0.06 * Math.sin(a * 5 + phase));
      position.push(Math.cos(a) * r, -6, Math.sin(a) * r);
      position.push(Math.cos(a) * r, h, Math.sin(a) * r);
      if (i < segments) {
        const b = i * 2;
        index.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();

    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: true }),
    );
    mesh.name = `ridge-${radius}`;
    group.add(mesh);
  }
  scene.add(group);
  return group;
}

// --------------------------------------------------------------------- grass

function createGrass(scene, GRASS_TUFTS) {
  const blade = () => {
    const parts = [];
    for (let i = 0; i < 3; i++) {
      const b = strip({
        height: 0.26 + i * 0.05,
        width: 0.038,
        bend: 0.09 + i * 0.03,
        segments: 2,
        taper: 0.8,
      });
      place(b, { rot: [0, i * 2.1, 0], pos: [(i - 1) * 0.025, 0, (i - 1) * 0.02] });
      parts.push(mark(tint(b, 0x4f8c46, { top: 0x9ccf6a }), 1));
    }
    return merge(parts);
  };

  const mesh = new THREE.InstancedMesh(
    blade(),
    seasonal(plantMaterial({ sway: 0.1, stiff: 1.15 })),
    GRASS_TUFTS,
  );
  mesh.name = 'grass';
  mesh.frustumCulled = false;
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(GRASS_TUFTS * 3).fill(1), 3);

  const random = rng(2024);
  const matrix = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const e = new THREE.Euler();
  const c = new THREE.Color();

  for (let i = 0; i < GRASS_TUFTS; i++) {
    // sqrt keeps the scatter even instead of bunching at the middle.
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * (MEADOW_RADIUS + 10);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    p.set(x, groundHeight(x, z) - 0.02, z);
    e.set((random() - 0.5) * 0.2, random() * Math.PI * 2, (random() - 0.5) * 0.2);
    q.setFromEuler(e);
    const size = 0.7 + random() * 0.7;
    s.set(size, size * (0.8 + random() * 0.6), size);
    matrix.compose(p, q, s);
    mesh.setMatrixAt(i, matrix);

    const shade = 0.82 + random() * 0.3;
    c.setRGB(shade * (0.95 + random() * 0.1), shade, shade * (0.88 + random() * 0.14));
    mesh.instanceColor.setXYZ(i, c.r, c.g, c.b);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  return mesh;
}

// --------------------------------------------------------------------- trees

function buildTree({ height = 7, canopy = 3.2, seed = 1, trunkColor = 0x6b5140, leafColor = 0x4f8a4e, collect = null } = {}) {
  const random = rng(seed);
  const group = new THREE.Group();

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(height * 0.045, height * 0.1, height, 7),
    toonMaterial(trunkColor),
  );
  trunk.position.y = height / 2;
  trunk.castShadow = false;
  group.add(trunk);

  const leaves = toonMaterial(leafColor);
  collect?.push(leaves);
  for (let i = 0; i < 5; i++) {
    const r = canopy * (0.55 + random() * 0.45);
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leaves);
    const a = random() * Math.PI * 2;
    const spread = canopy * 0.55;
    puff.position.set(
      Math.cos(a) * spread * random(),
      height + canopy * 0.25 + (random() - 0.4) * canopy * 0.5,
      Math.sin(a) * spread * random(),
    );
    puff.scale.y = 0.8 + random() * 0.2;
    group.add(puff);
  }
  return group;
}

function createTrees(scene, collect) {
  const group = new THREE.Group();
  group.name = 'trees';
  const random = rng(88);

  // One landmark tree to orient by, off to the north-west.
  const landmark = buildTree({ height: 11, canopy: 5.4, seed: 2, leafColor: 0x488048, collect });
  landmark.position.set(-28, groundHeight(-28, -22) - 0.2, -22);
  group.add(landmark);

  for (let i = 0; i < 14; i++) {
    const a = random() * Math.PI * 2;
    const r = MEADOW_RADIUS * (0.82 + random() * 0.55);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const tree = buildTree({
      height: 5 + random() * 4,
      canopy: 2.4 + random() * 1.8,
      seed: 10 + i,
      leafColor: [0x4f8a4e, 0x5e9a56, 0x43794a][(random() * 3) | 0],
      collect,
    });
    tree.position.set(x, groundHeight(x, z) - 0.2, z);
    tree.rotation.y = random() * Math.PI;
    group.add(tree);
  }
  scene.add(group);
  return { group, landmark };
}

// ----------------------------------------------------------------------- api

export function createWorld(scene, { grass = 18000, shadows = true, renderer = null, hour = 'noon' } = {}) {
  // Daylight owns this vector from here on; the sky shader and the shadow
  // camera both read it, so moving the sun moves everything at once.
  const sunDir = new THREE.Vector3(-0.45, 0.62, 0.64).normalize();
  scene.fog = new THREE.Fog(SKY_HORIZON, 95, 420);

  const { uniforms: skyUniforms } = createSky(scene, sunDir);
  const { clouds, material: cloudMaterial } = createClouds(scene);
  const ground = createGround(scene);
  createRidges(scene);
  const grassMesh = createGrass(scene, grass);
  const canopyMaterials = [];
  const { landmark } = createTrees(scene, canopyMaterials);

  const sun = new THREE.DirectionalLight(0xfff4e0, 2.1);
  sun.position.copy(sunDir).multiplyScalar(40);
  sun.castShadow = shadows;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.camera.left = -14;
  sun.shadow.camera.right = 14;
  sun.shadow.camera.top = 14;
  sun.shadow.camera.bottom = -14;
  sun.shadow.bias = -0.0012;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight(0xcfe9ff, 0x6f9a52, 1.25);
  const ambient = new THREE.AmbientLight(0xffffff, 0.35);
  scene.add(hemi);
  scene.add(ambient);

  const daylight = new Daylight(
    { sky: skyUniforms, sun, hemi, ambient, fog: scene.fog, cloudMaterial, renderer },
    { start: hour },
  );

  return {
    ground,
    grass: grassMesh,
    sun,
    hemi,
    ambient,
    landmark,
    canopyMaterials,
    daylight,
    groundHeight,
    groundNormal,
    radius: MEADOW_RADIUS,

    /** Follow the player so the shadow map stays tight and crisp. */
    focusShadow(target) {
      sun.position.copy(daylight.sunDir).multiplyScalar(40).add(target);
      sun.target.position.copy(target);
      sun.target.updateMatrixWorld();
    },

    update(time, dt = 0) {
      skyUniforms.uTime.value = time;
      daylight.update(dt);
      for (const { sprite, drift } of clouds) {
        sprite.position.x += drift * 0.06;
        if (sprite.position.x > 560) sprite.position.x = -560;
      }
    },
  };
}
