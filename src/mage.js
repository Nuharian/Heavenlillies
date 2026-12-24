/**
 * The mage: an original character built out of primitives, cel-shaded and
 * inked, made to be seen from behind and slightly above — the game is third
 * person, so the silhouette, the back of the coat and the long black hair are
 * what carry her.
 *
 * Nothing here is skinned or keyframed. The walk, the idle breath, the lag in
 * her hair and cape and the cast pose are all procedural, which keeps her to a
 * couple of thousand triangles and no animation data at all.
 */

import * as THREE from 'three';
import { merge, place, strip, tint } from './geom.js';
import { outlineAll, toonMaterial } from './toon.js';

const SKIN = 0xf7ddc8;
const HAIR = 0x1c1b26;
const HAIR_SHEEN = 0x4a5a7a;
// Lightened: the camera sits behind her, and a dark coat under black hair
// turned the whole character into one silhouette.
const COAT = 0x4c7099;
const COAT_DARK = 0x3a5878;
const TRIM = 0xf2e8d5;
const SASH = 0xc07b96;
const BOOT = 0x3b3140;
const STAFF_WOOD = 0x8a6a4e;
const CRYSTAL = 0xbfeaff;

/** Her face, drawn flat and wrapped onto the front of the skull. */
function faceTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  const eye = (cx, flip) => {
    ctx.save();
    ctx.translate(cx, 150);
    ctx.scale(flip, 1);

    // upper lash line, heavier at the outer corner
    ctx.fillStyle = '#20202e';
    ctx.beginPath();
    ctx.moveTo(-26, 2);
    ctx.quadraticCurveTo(-6, -22, 24, -14);
    ctx.quadraticCurveTo(0, -12, -26, 8);
    ctx.closePath();
    ctx.fill();

    // iris
    ctx.beginPath();
    ctx.ellipse(-2, 10, 17, 21, 0, 0, Math.PI * 2);
    const g = ctx.createLinearGradient(0, -10, 0, 30);
    g.addColorStop(0, '#2c4a6b');
    g.addColorStop(0.55, '#4a7fae');
    g.addColorStop(1, '#8fc4e0');
    ctx.fillStyle = g;
    ctx.fill();

    ctx.fillStyle = '#16161f';
    ctx.beginPath();
    ctx.ellipse(-2, 10, 7.5, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // highlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(-10, -1, 6, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.ellipse(6, 20, 3.4, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // brow
    ctx.strokeStyle = '#2a2838';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-24, -34);
    ctx.quadraticCurveTo(-2, -44, 20, -36);
    ctx.stroke();
    ctx.restore();
  };

  eye(88, 1);
  eye(168, -1);

  // nose and mouth, barely there
  ctx.strokeStyle = 'rgba(180,120,110,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(128, 182);
  ctx.lineTo(132, 190);
  ctx.stroke();

  ctx.strokeStyle = '#b9707a';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(119, 208);
  ctx.quadraticCurveTo(128, 214, 137, 208);
  ctx.stroke();

  // blush
  ctx.fillStyle = 'rgba(240,150,160,0.3)';
  for (const cx of [66, 190]) {
    ctx.beginPath();
    ctx.ellipse(cx, 186, 20, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** One hanging lock of hair. */
function lock({ length = 1, width = 0.2, bend = 0.1, segments = 4 }) {
  const g = strip({ height: length, width, bend, segments, taper: 0.55 });
  // strips grow up +y; hair hangs down.
  place(g, { rot: [Math.PI, 0, 0] });
  return g;
}

export function createMage(scene) {
  const root = new THREE.Group();
  root.name = 'mage';

  const skinMat = toonMaterial(SKIN);
  const hairMat = toonMaterial(HAIR);
  const coatMat = toonMaterial(COAT);
  const coatDarkMat = toonMaterial(COAT_DARK);
  const trimMat = toonMaterial(TRIM);
  const bootMat = toonMaterial(BOOT);

  // ------------------------------------------------------------- the body
  const body = new THREE.Group();
  root.add(body);

  const hips = new THREE.Group();
  hips.position.y = 0.78;
  body.add(hips);

  // torso: a tapered coat
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.125, 0.165, 0.46, 12, 1),
    coatMat,
  );
  torso.position.y = 0.2;
  hips.add(torso);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 6, 14), trimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.43;
  hips.add(collar);

  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.143, 0.15, 0.07, 12), toonMaterial(SASH));
  sash.position.y = 0.03;
  hips.add(sash);

  // skirt of the coat, flaring out
  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.225, 0.32, 14, 1, true),
    coatMat,
  );
  skirt.material = new THREE.MeshToonMaterial({
    color: COAT,
    gradientMap: coatMat.gradientMap,
    side: THREE.DoubleSide,
  });
  skirt.position.y = -0.17;
  hips.add(skirt);

  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.013, 6, 20), trimMat);
  hem.rotation.x = Math.PI / 2;
  hem.position.y = -0.33;
  hips.add(hem);

  // ------------------------------------------------------------- the head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.07, 8), skinMat);
  neck.position.y = 0.47;
  hips.add(neck);

  const head = new THREE.Group();
  head.position.y = 0.52;
  hips.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 14), skinMat);
  skull.scale.set(1, 1.06, 0.95);
  skull.position.y = 0.1;
  head.add(skull);

  const face = new THREE.Mesh(
    new THREE.SphereGeometry(0.1365, 20, 16, Math.PI * 0.72, Math.PI * 0.56, Math.PI * 0.2, Math.PI * 0.52),
    new THREE.MeshBasicMaterial({
      map: faceTexture(),
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    }),
  );
  face.scale.copy(skull.scale);
  face.position.copy(skull.position);
  face.renderOrder = 2;
  face.userData.noOutline = true;
  head.add(face);

  // hair: cap, long fall down the back, and two front locks
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.147, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hairCap.scale.set(1.02, 1.12, 1);
  hairCap.position.y = 0.1;
  head.add(hairCap);

  // a swept fringe across the brow
  const fringe = new THREE.Mesh(
    merge([
      place(lock({ length: 0.17, width: 0.14, bend: 0.05, segments: 3 }), { pos: [-0.055, 0, 0.1], rot: [0.5, 0.3, 0] }),
      place(lock({ length: 0.2, width: 0.13, bend: 0.05, segments: 3 }), { pos: [0.02, 0, 0.115], rot: [0.42, -0.1, 0] }),
      place(lock({ length: 0.15, width: 0.12, bend: 0.04, segments: 3 }), { pos: [0.085, 0, 0.09], rot: [0.5, -0.5, 0] }),
    ]),
    new THREE.MeshToonMaterial({ color: HAIR, gradientMap: hairMat.gradientMap, side: THREE.DoubleSide }),
  );
  fringe.position.y = 0.19;
  head.add(fringe);

  const sheen = new THREE.Mesh(new THREE.TorusGeometry(0.113, 0.011, 5, 16, Math.PI * 1.1), toonMaterial(HAIR_SHEEN));
  sheen.rotation.set(Math.PI / 2, 0, Math.PI * 0.95);
  sheen.position.set(0, 0.175, 0.012);
  sheen.userData.noOutline = true;
  head.add(sheen);

  // The long fall of hair is its own group so it can lag behind her turns.
  const hairBack = new THREE.Group();
  hairBack.position.set(0, 0.17, -0.055);
  head.add(hairBack);
  const fallMat = new THREE.MeshToonMaterial({
    color: HAIR,
    gradientMap: hairMat.gradientMap,
    side: THREE.DoubleSide,
  });
  const fall = new THREE.Mesh(
    merge([
      place(lock({ length: 0.82, width: 0.22, bend: 0.1, segments: 5 }), { pos: [0, 0, -0.01] }),
      place(lock({ length: 0.7, width: 0.125, bend: 0.14, segments: 5 }), { pos: [-0.075, 0.01, 0.02], rot: [0, 0, 0.14] }),
      place(lock({ length: 0.74, width: 0.125, bend: 0.13, segments: 5 }), { pos: [0.075, 0.01, 0.02], rot: [0, 0, -0.14] }),
    ]),
    fallMat,
  );
  hairBack.add(fall);

  const sideLocks = new THREE.Group();
  head.add(sideLocks);
  for (const side of [-1, 1]) {
    const l = new THREE.Mesh(lock({ length: 0.56, width: 0.1, bend: 0.06, segments: 4 }), fallMat);
    l.position.set(side * 0.125, 0.17, 0.035);
    l.rotation.z = side * -0.06;
    sideLocks.add(l);
  }

  // ------------------------------------------------- shoulder cape & arms
  const cape = new THREE.Group();
  cape.position.y = 0.42;
  hips.add(cape);
  const capeMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.4),
    new THREE.MeshToonMaterial({ color: COAT_DARK, gradientMap: coatMat.gradientMap, side: THREE.DoubleSide }),
  );
  capeMesh.scale.set(1, 1.12, 1.05);
  capeMesh.position.y = 0.02;
  cape.add(capeMesh);

  const arms = {};
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.178, 0.36, 0);
    hips.add(shoulder);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.17, 3, 8), coatDarkMat);
    upper.position.y = -0.1;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.2;
    shoulder.add(elbow);

    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.16, 3, 8), coatDarkMat);
    fore.position.y = -0.09;
    elbow.add(fore);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.035, 8), trimMat);
    cuff.position.y = -0.175;
    elbow.add(cuff);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), skinMat);
    hand.position.y = -0.21;
    elbow.add(hand);

    arms[side < 0 ? 'left' : 'right'] = { shoulder, elbow, hand };
  }

  // ---------------------------------------------------------------- legs
  const legs = {};
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.062, -0.02, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.047, 0.2, 3, 8), toonMaterial(0x3c3448));
    thigh.position.y = -0.14;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.27;
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.2, 3, 8), bootMat);
    shin.position.y = -0.13;
    knee.add(shin);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.14), bootMat);
    foot.position.set(0, -0.25, 0.03);
    knee.add(foot);

    legs[side < 0 ? 'left' : 'right'] = { hip, knee };
  }

  // --------------------------------------------------------------- staff
  const staff = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.026, 1.5, 7), toonMaterial(STAFF_WOOD));
  staff.add(shaft);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 6, 16), trimMat);
  ring.position.y = 0.8;
  staff.add(ring);

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.058, 0),
    new THREE.MeshToonMaterial({
      color: CRYSTAL,
      gradientMap: coatMat.gradientMap,
      emissive: new THREE.Color(0x5fd0ff),
      emissiveIntensity: 1.2,
      transparent: true,
      opacity: 0.95,
    }),
  );
  crystal.position.y = 0.8;
  crystal.userData.noOutline = true;
  staff.add(crystal);

  const crystalGlow = new THREE.PointLight(0x7fd8ff, 0, 4, 2);
  crystalGlow.position.y = 0.8;
  staff.add(crystalGlow);

  // held in her right hand, angled back like a walking staff
  staff.position.set(0.17, 0.95, 0.02);
  staff.rotation.z = -0.12;
  root.add(staff);

  // ------------------------------------------------------------- finish up
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = false;
    }
  });
  outlineAll(root, { thickness: 1.15, color: 0x27303f });
  scene.add(root);

  // ------------------------------------------------------------- animation
  const state = {
    stride: 0,
    breath: 0,
    hairLag: 0,
    hairLagV: 0,
    capeLag: 0,
    lean: 0,
    castBlend: 0,
    lastYaw: 0,
  };

  const _hand = new THREE.Vector3();
  const _tip = new THREE.Vector3();

  function update(dt, input) {
    const speed = input.speed || 0;
    const casting = input.casting || 0;
    const charge = input.charge || 0;

    state.breath += dt * 1.6;
    state.stride += dt * (2.2 + speed * 7.5);
    state.castBlend += (casting - state.castBlend) * Math.min(dt * 9, 1);

    // --- hair and cape lag behind her turns and her stride
    let dYaw = root.rotation.y - state.lastYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    state.lastYaw = root.rotation.y;

    // critically damped spring, so it settles instead of wobbling forever
    state.hairLagV += (-dYaw * 9 - state.hairLag * 46 - state.hairLagV * 9.5) * dt;
    state.hairLag += state.hairLagV * dt;
    state.hairLag = THREE.MathUtils.clamp(state.hairLag, -0.5, 0.5);

    const bounce = Math.sin(state.stride * 2) * speed * 0.1;
    hairBack.rotation.y = state.hairLag;
    hairBack.rotation.x = -0.06 + bounce * 0.5 + Math.sin(state.breath * 0.7) * 0.015 - state.castBlend * 0.1;
    fall.rotation.z = Math.sin(state.stride * 0.9) * 0.03 + state.hairLag * 0.4;
    sideLocks.rotation.x = bounce * 0.3;

    state.capeLag += (-speed * 0.22 - state.capeLag) * Math.min(dt * 5, 1);
    cape.rotation.x = state.capeLag + Math.sin(state.breath * 0.9) * 0.02;
    cape.rotation.z = state.hairLag * 0.3;

    // --- walk cycle
    const swing = Math.sin(state.stride) * speed;
    const swing2 = Math.sin(state.stride + Math.PI) * speed;
    legs.left.hip.rotation.x = swing * 0.85;
    legs.right.hip.rotation.x = swing2 * 0.85;
    legs.left.knee.rotation.x = Math.max(0, -swing * 0.9) * 1.1;
    legs.right.knee.rotation.x = Math.max(0, -swing2 * 0.9) * 1.1;

    // --- body carriage: bob, lean into the walk, settle when casting
    const bob = Math.abs(Math.sin(state.stride)) * speed * 0.035;
    body.position.y = bob + Math.sin(state.breath) * 0.006;
    body.rotation.x = speed * 0.07 - state.castBlend * 0.09;
    hips.rotation.y = Math.sin(state.stride) * speed * 0.09;

    // --- arms: the left swings with the walk, the right holds the staff and
    //     lifts it overhead to cast
    const cast = state.castBlend;
    arms.left.shoulder.rotation.x = swing2 * 0.7 - cast * 0.5;
    arms.left.shoulder.rotation.z = -0.06 + cast * 0.62;
    arms.left.elbow.rotation.x = -0.25 - Math.max(0, swing2) * 0.4 - cast * 0.7;

    arms.right.shoulder.rotation.x = THREE.MathUtils.lerp(swing * 0.5, -2.1, cast);
    arms.right.shoulder.rotation.z = THREE.MathUtils.lerp(0.08, -0.34, cast);
    arms.right.elbow.rotation.x = THREE.MathUtils.lerp(-0.3, -0.35, cast);

    // --- the staff follows the hand, and rises with the cast
    arms.right.hand.getWorldPosition(_hand);
    root.worldToLocal(_hand);
    _tip.set(_hand.x + 0.065 * (1 - cast), _hand.y + 0.12, _hand.z);
    staff.position.lerp(_tip, Math.min(dt * 14, 1));
    staff.rotation.z = THREE.MathUtils.lerp(-0.12, 0.26, cast);
    staff.rotation.x = THREE.MathUtils.lerp(0.06, -0.3, cast) + Math.sin(state.breath * 1.3) * 0.01;

    // --- the crystal answers the spell
    const lit = Math.max(cast, charge);
    crystal.material.emissiveIntensity = 0.9 + lit * 3.4 + Math.sin(state.breath * 5) * 0.12 * lit;
    crystal.scale.setScalar(1 + lit * 0.22 + Math.sin(state.breath * 7) * 0.03 * lit);
    crystal.rotation.y += dt * (0.7 + lit * 5);
    crystal.rotation.x += dt * 0.3;
    crystalGlow.intensity = lit * 7;
  }

  /** Where the magic should come from: the crystal at the top of the staff. */
  function castOrigin(out = new THREE.Vector3()) {
    crystal.getWorldPosition(out);
    return out;
  }

  /** Roughly where her chest is, for the camera to look at. */
  function focusPoint(out = new THREE.Vector3()) {
    out.copy(root.position);
    out.y += 1.18;
    return out;
  }

  return {
    root,
    head,
    staff,
    crystal,
    update,
    castOrigin,
    focusPoint,
    get position() {
      return root.position;
    },
    _tip,
  };
}
