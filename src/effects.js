/**
 * Everything that glows: sparks, rune circles, shockwave rings, whatever the
 * season is drifting through the air, and the stream of light that runs from
 * the staff to the ground before a flower appears.
 *
 * All of it is pooled. One Points object holds every spark in the game, and
 * the circles and rings are reused rather than allocated, so casting a spell
 * never builds garbage mid-frame.
 */

import * as THREE from 'three';
import { petalTexture, softTexture } from './toon.js';

const SPARKS = 4000;
const PETALS = 320;

const SPARK_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aFade;
  varying vec3 vColor;
  varying float vFade;
  void main() {
    vColor = color;
    vFade = aFade;
    vec4 mv = modelViewMatrix * vec4( position, 1.0 );
    gl_PointSize = aSize * 300.0 / max( -mv.z, 0.1 );
    gl_Position = projectionMatrix * mv;
  }
`;

const SPARK_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  varying vec3 vColor;
  varying float vFade;
  void main() {
    vec4 t = texture2D( uMap, gl_PointCoord );
    gl_FragColor = vec4( vColor * ( 1.0 + vFade * 0.6 ), t.a * vFade );
    if ( gl_FragColor.a < 0.01 ) discard;
  }
`;

/** A rune circle: concentric rings, ticks and marks, drawn once. */
function runeTexture(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;
  ctx.translate(c, c);
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';

  const circle = (r, w, alpha = 1) => {
    ctx.globalAlpha = alpha;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  };

  circle(c * 0.95, 3);
  circle(c * 0.88, 1.2, 0.7);
  circle(c * 0.62, 2, 0.85);
  circle(c * 0.56, 1, 0.5);
  circle(c * 0.3, 1.6, 0.7);

  // ticks around the rim
  ctx.globalAlpha = 0.9;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const long = i % 4 === 0;
    const r0 = c * (long ? 0.72 : 0.78);
    const r1 = c * 0.86;
    ctx.lineWidth = long ? 3 : 1.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.stroke();
  }

  // six marks on the inner ring, and the petals of a star between them
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -c * 0.3);
    ctx.quadraticCurveTo(c * 0.1, -c * 0.46, 0, -c * 0.62);
    ctx.quadraticCurveTo(-c * 0.1, -c * 0.46, 0, -c * 0.3);
    ctx.stroke();
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.arc(0, -c * 0.62, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // the triangle inside
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
    const r = c * 0.56;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Effects {
  constructor(scene, { groundHeight }) {
    this.scene = scene;
    this.groundHeight = groundHeight || (() => 0);
    this.time = 0;

    // ------------------------------------------------------------- sparks
    const positions = new Float32Array(SPARKS * 3);
    const colors = new Float32Array(SPARKS * 3);
    const sizes = new Float32Array(SPARKS);
    const fades = new Float32Array(SPARKS);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aFade', new THREE.BufferAttribute(fades, 1));
    geometry.setDrawRange(0, SPARKS);

    this.sparkMesh = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { uMap: { value: softTexture() } },
        vertexShader: SPARK_VERTEX,
        fragmentShader: SPARK_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexColors: true,
      }),
    );
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.name = 'sparks';
    scene.add(this.sparkMesh);

    this.sparks = new Array(SPARKS);
    for (let i = 0; i < SPARKS; i++) {
      this.sparks[i] = { alive: false, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 1, drag: 1, gravity: 0, target: null };
    }
    this.sparkCursor = 0;

    // ------------------------------------------------------------ circles
    this.runeMap = runeTexture();
    this.circles = [];
    this.rings = [];

    // ------------------------------------------------------------- petals
    const petalPos = new Float32Array(PETALS * 3);
    const petalColor = new Float32Array(PETALS * 3);
    const petalSize = new Float32Array(PETALS);
    const petalFade = new Float32Array(PETALS);
    const petalGeo = new THREE.BufferGeometry();
    petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));
    petalGeo.setAttribute('color', new THREE.BufferAttribute(petalColor, 3));
    petalGeo.setAttribute('aSize', new THREE.BufferAttribute(petalSize, 1));
    petalGeo.setAttribute('aFade', new THREE.BufferAttribute(petalFade, 1));

    this.petalTex = petalTexture();
    this.flakeTex = softTexture();
    this.petalMesh = new THREE.Points(
      petalGeo,
      new THREE.ShaderMaterial({
        uniforms: { uMap: { value: this.petalTex } },
        vertexShader: SPARK_VERTEX,
        fragmentShader: SPARK_FRAGMENT,
        transparent: true,
        depthWrite: false,
        vertexColors: true,
      }),
    );
    this.petalMesh.frustumCulled = false;
    this.petalMesh.name = 'petals';
    scene.add(this.petalMesh);

    this.petals = [];
    for (let i = 0; i < PETALS; i++) {
      this.petals.push({
        x: (Math.random() - 0.5) * 60,
        y: Math.random() * 12,
        z: (Math.random() - 0.5) * 60,
        spin: Math.random() * Math.PI * 2,
        speed: 0.25 + Math.random() * 0.5,
        size: 0.06,
      });
    }
    this.ambient = { swirl: 1.15, drift: 0.4 };
    this.setAmbient({
      color: 0xffd0e4, spread: 0.1, size: [0.055, 0.075],
      fall: [0.2, 0.45], swirl: 1.15, drift: 0.4, petal: true,
    });
  }

  /**
   * What drifts through the air: blossom, pollen, leaves or snow.
   * Called when the season changes — the particles themselves are reused.
   */
  setAmbient({ color, spread = 0.1, size = [0.05, 0.08], fall = [0.2, 0.5], swirl = 1, drift = 0.4, petal = true }) {
    this.ambient = { swirl, drift };
    const geo = this.petalMesh.geometry;
    const tint = new THREE.Color(color);
    const hsl = { h: 0, s: 0, l: 0 };
    tint.getHSL(hsl);
    const shade = new THREE.Color();

    for (let i = 0; i < PETALS; i++) {
      const p = this.petals[i];
      p.size = size[0] + Math.random() * (size[1] - size[0]);
      p.speed = fall[0] + Math.random() * (fall[1] - fall[0]);
      // A spread of shades around the season's colour, so it is not flat.
      shade.setHSL(
        (hsl.h + (Math.random() - 0.5) * spread + 1) % 1,
        Math.min(hsl.s * (0.75 + Math.random() * 0.5), 1),
        Math.min(hsl.l * (0.85 + Math.random() * 0.3), 1),
      );
      geo.attributes.color.setXYZ(i, shade.r, shade.g, shade.b);
      geo.attributes.aSize.setX(i, p.size);
      geo.attributes.aFade.setX(i, 0.5 + Math.random() * 0.45);
    }
    geo.attributes.color.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aFade.needsUpdate = true;
    this.petalMesh.material.uniforms.uMap.value = petal ? this.petalTex : this.flakeTex;
  }

  // ----------------------------------------------------------------- sparks

  _spark(x, y, z, color, opts = {}) {
    // Round-robin through the pool; the oldest spark gives way.
    const i = this.sparkCursor;
    this.sparkCursor = (this.sparkCursor + 1) % SPARKS;
    const s = this.sparks[i];
    const g = this.sparkMesh.geometry;

    s.alive = true;
    s.life = 0;
    s.max = opts.life ?? 0.9;
    s.vx = opts.vx ?? 0;
    s.vy = opts.vy ?? 0;
    s.vz = opts.vz ?? 0;
    s.drag = opts.drag ?? 0.86;
    s.gravity = opts.gravity ?? -0.6;
    s.size = opts.size ?? 0.1;
    s.target = opts.target || null;
    s.arrive = opts.arrive || 0;

    g.attributes.position.setXYZ(i, x, y, z);
    const c = _color.set(color);
    g.attributes.color.setXYZ(i, c.r, c.g, c.b);
    g.attributes.aSize.setX(i, s.size);
    g.attributes.aFade.setX(i, 1);
    return s;
  }

  /** A puff of sparks, thrown outward and up. */
  burst(position, color, { count = 14, spread = 0.7, power = 1.4, size = 0.1, life = 0.9 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      this._spark(
        position.x + Math.cos(a) * r * 0.4,
        position.y + Math.random() * 0.1,
        position.z + Math.sin(a) * r * 0.4,
        color,
        {
          vx: Math.cos(a) * r * power,
          vy: (0.5 + Math.random()) * power,
          vz: Math.sin(a) * r * power,
          size: size * (0.6 + Math.random() * 0.8),
          life: life * (0.7 + Math.random() * 0.6),
          gravity: -1.1,
        },
      );
    }
  }

  /** Sparks that rise as a flower opens. */
  bloomSpark(x, y, z, color, count = 7) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      this._spark(x + (Math.random() - 0.5) * 0.3, y + Math.random() * 0.2, z + (Math.random() - 0.5) * 0.3, color, {
        vx: Math.cos(a) * 0.25,
        vy: 0.7 + Math.random() * 0.8,
        vz: Math.sin(a) * 0.25,
        size: 0.055 + Math.random() * 0.05,
        life: 0.8 + Math.random() * 0.7,
        gravity: 0.35,
        drag: 0.9,
      });
    }
  }

  /**
   * A ribbon of light from the staff to a point on the ground. The magic
   * arrives before the flowers do, which is what sells the cause and effect.
   */
  stream(from, to, color, { count = 26, spread = 0.35, time = 0.42 } = {}) {
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const jitter = () => (Math.random() - 0.5) * spread;
      this._spark(
        from.x + jitter(),
        from.y + jitter(),
        from.z + jitter(),
        color,
        {
          target: { x: to.x + jitter() * 2, y: to.y + 0.15, z: to.z + jitter() * 2 },
          arrive: time * (0.75 + t * 0.5),
          size: 0.075 + Math.random() * 0.06,
          life: time * (0.8 + t * 0.55),
          gravity: 0,
          drag: 1,
        },
      );
    }
  }

  // ---------------------------------------------------------------- circles

  /** A rune circle lying on the ground, spinning as it fades. */
  circle(position, color, { radius = 2.4, life = 1.4, spin = 0.9, tilt = 0, rise = 0.04 } = {}) {
    let entry = this.circles.find((c) => !c.alive);
    if (!entry) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.MeshBasicMaterial({
          map: this.runeMap,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          fog: false,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      entry = { mesh, alive: false };
      this.circles.push(entry);
    }

    entry.alive = true;
    entry.life = 0;
    entry.max = life;
    entry.radius = radius;
    entry.spin = spin * (Math.random() < 0.5 ? 1 : -1);
    entry.mesh.visible = true;
    entry.mesh.position.set(position.x, position.y + rise, position.z);
    entry.mesh.rotation.set(-Math.PI / 2 + tilt, 0, Math.random() * Math.PI);
    entry.mesh.scale.setScalar(radius * 0.35);
    entry.mesh.material.color.set(color);
    entry.mesh.material.opacity = 0;
    return entry;
  }

  /** An expanding ring of light racing outward along the ground. */
  ring(position, color, { radius = 10, life = 1.1, width = 0.18 } = {}) {
    let entry = this.rings.find((r) => !r.alive);
    if (!entry) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.92, 1, 64),
        new THREE.MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          fog: false,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      entry = { mesh, alive: false };
      this.rings.push(entry);
    }
    entry.alive = true;
    entry.life = 0;
    entry.max = life;
    entry.radius = radius;
    entry.width = width;
    entry.center = { x: position.x, y: position.y, z: position.z };
    entry.mesh.visible = true;
    entry.mesh.material.color.set(color);
    entry.mesh.material.opacity = 0.9;
    entry.mesh.scale.setScalar(0.1);
    return entry;
  }

  /**
   * Make one of each pooled thing now, so its shader is compiled during the
   * warm-up rather than the first time a spell is cast. They are parked under
   * the ground at zero opacity and get reused the moment something needs them.
   */
  /** Put out everything at once: used after the warm-up, before play starts. */
  clear() {
    for (const s of this.sparks) { s.alive = false; s.life = 0; }
    for (const entry of [...this.circles, ...this.rings]) {
      entry.alive = false;
      entry.mesh.visible = false;
    }
  }

  prewarm() {
    const under = { x: 0, y: -60, z: 0 };
    const made = [
      this.circle(under, 0xffffff, { radius: 0.01, life: 0.001 }),
      this.ring(under, 0xffffff, { radius: 0.01, life: 0.001 }),
    ];
    for (const entry of made) {
      entry.alive = false;
      entry.mesh.visible = true; // visible, so the warm-up pass sees it
      entry.mesh.material.opacity = 0;
      entry.mesh.scale.setScalar(0.0001);
    }
  }

  // ----------------------------------------------------------------- update

  update(dt, focus) {
    this.time += dt;

    // --- sparks
    const g = this.sparkMesh.geometry;
    const pos = g.attributes.position;
    const fade = g.attributes.aFade;
    const size = g.attributes.aSize;
    let dirty = false;

    for (let i = 0; i < SPARKS; i++) {
      const s = this.sparks[i];
      if (!s.alive) continue;
      s.life += dt;
      const t = s.life / s.max;
      if (t >= 1) {
        s.alive = false;
        fade.setX(i, 0);
        size.setX(i, 0);
        dirty = true;
        continue;
      }

      if (s.target) {
        // Flown, not thrown: ease towards the destination.
        const k = Math.min(s.life / s.arrive, 1);
        const ease = 1 - Math.pow(1 - k, 2.2);
        pos.setXYZ(
          i,
          THREE.MathUtils.lerp(pos.getX(i), s.target.x, ease * dt * 9),
          THREE.MathUtils.lerp(pos.getY(i), s.target.y + Math.sin(k * Math.PI) * 0.7, ease * dt * 9),
          THREE.MathUtils.lerp(pos.getZ(i), s.target.z, ease * dt * 9),
        );
      } else {
        s.vy += s.gravity * dt;
        const d = Math.pow(s.drag, dt * 60);
        s.vx *= d;
        s.vy *= d;
        s.vz *= d;
        pos.setXYZ(i, pos.getX(i) + s.vx * dt, pos.getY(i) + s.vy * dt, pos.getZ(i) + s.vz * dt);
      }

      fade.setX(i, Math.sin(Math.min(t, 1) * Math.PI) * 1.1);
      size.setX(i, s.size * (1 + t * 0.3));
      dirty = true;
    }
    if (dirty) {
      pos.needsUpdate = true;
      fade.needsUpdate = true;
      size.needsUpdate = true;
    }

    // --- rune circles
    for (const c of this.circles) {
      if (!c.alive) continue;
      c.life += dt;
      const t = c.life / c.max;
      if (t >= 1) {
        c.alive = false;
        c.mesh.visible = false;
        continue;
      }
      // Snap open, hold, then dissolve.
      const grow = 1 - Math.pow(1 - Math.min(t * 3.2, 1), 3);
      c.mesh.scale.setScalar(c.radius * (0.35 + grow * 0.65));
      c.mesh.material.opacity = Math.min(t * 6, 1) * Math.pow(1 - t, 1.6) * 0.95;
      c.mesh.rotation.z += c.spin * dt;
    }

    // --- shockwave rings
    for (const r of this.rings) {
      if (!r.alive) continue;
      r.life += dt;
      const t = r.life / r.max;
      if (t >= 1) {
        r.alive = false;
        r.mesh.visible = false;
        continue;
      }
      const reach = r.radius * (1 - Math.pow(1 - t, 2.4));
      r.mesh.scale.setScalar(Math.max(reach, 0.05));
      r.mesh.position.set(r.center.x, this.groundHeight(r.center.x, r.center.z) + 0.07, r.center.z);
      r.mesh.material.opacity = Math.pow(1 - t, 1.4) * 0.8;
    }

    // --- drifting petals, kept in a box around whatever the camera watches
    const pg = this.petalMesh.geometry;
    const pp = pg.attributes.position;
    for (let i = 0; i < PETALS; i++) {
      const p = this.petals[i];
      const { swirl, drift } = this.ambient;
      p.spin += dt * 1.6 * swirl;
      p.y -= p.speed * dt;
      p.x += Math.sin(p.spin) * dt * swirl * 0.5 + dt * drift;
      p.z += Math.cos(p.spin * 0.7) * dt * swirl * 0.35;

      const dx = p.x - focus.x;
      const dz = p.z - focus.z;
      if (p.y < this.groundHeight(p.x, p.z) - 0.2 || Math.abs(dx) > 34 || Math.abs(dz) > 34) {
        p.x = focus.x + (Math.random() - 0.5) * 60;
        p.z = focus.z + (Math.random() - 0.5) * 60;
        p.y = focus.y + 8 + Math.random() * 9;
      }
      pp.setXYZ(i, p.x, p.y, p.z);
    }
    pp.needsUpdate = true;
  }
}

const _color = new THREE.Color();
