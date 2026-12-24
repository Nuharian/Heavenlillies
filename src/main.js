/**
 * Heavenlillies — a field of quiet magic.
 *
 * A mage stands in an open meadow under a clear sky. Make a shape with your
 * hand in front of the webcam and flowers grow where she points. There is
 * nothing to win; the field is the point.
 *
 * This file is the wiring: renderer, third-person camera, the walk, where the
 * spell is aimed, and the loop that feeds camera frames to the gesture engine.
 * The hour of the day lives in daylight.js and the season in seasons.js; both
 * are stepped from the loop at the bottom.
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { createWorld, groundHeight, MEADOW_RADIUS } from './world.js';
import { createMage } from './mage.js';
import { FlowerField } from './flowers.js';
import { Effects } from './effects.js';
import { SPELLS, SPELL_BY_POSE, SPELL_ORDER, Spellbook, spellbookEntries } from './spells.js';
import { Seasons } from './seasons.js';
import { GestureEngine } from './hand/gestures.js';
import { HandTracker } from './hand/tracker.js';
import { Pose } from './hand/hand.js';
import { Input, SPELL_KEYS } from './input.js';
import { UI } from './ui.js';
import { wind } from './toon.js';

// ---------------------------------------------------------------- quality
// Low-end laptops get fewer blades, no bloom and no shadows. Add ?light to
// the URL to force it, or ?full to force everything on.
const params = new URLSearchParams(location.search);
const cores = navigator.hardwareConcurrency || 4;
const memory = navigator.deviceMemory || 8;

/**
 * What the graphics card is, and whether it can report its own shader
 * compilation progress.
 *
 * The second answer matters more than it looks. three's compileAsync can only
 * wait for a program when KHR_parallel_shader_compile exists; without it every
 * program is flagged ready the moment it is asked, and the compile stall lands
 * on the first frame drawn instead — which is what put black patches on the
 * ground and the grass. See warmUp().
 */
function probeGPU() {
  const out = { name: '', canWaitForShaders: true };
  let gl = null;
  try {
    const probe = document.createElement('canvas');
    gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return out;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (info) out.name = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '');
    out.canWaitForShaders = gl.getExtension('KHR_parallel_shader_compile') !== null;
  } catch {
    // Naming the card is a nicety; the core count stands in for it.
  } finally {
    // Contexts are a limited resource — do not hold one open for a lookup.
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return out;
}

const gpu = probeGPU();

/**
 * A core count says nothing about the graphics card. A laptop with eight cores
 * and integrated graphics was being handed shadows, bloom, a 1.6x pixel ratio
 * and 45,000 instanced tufts. Ask the card what it is, and fall back to cores
 * and memory only for browsers that will not say.
 */
function detectLowEnd() {
  if (params.has('light')) return true;
  if (params.has('full')) return false;
  // Software rasterisers: these cannot carry the full meadow at all.
  if (/SwiftShader|llvmpipe|Basic Render|Software/i.test(gpu.name)) return true;
  // Integrated and mobile parts. Apple's own GPUs are deliberately not here:
  // Safari reports a bare "Apple GPU" for hardware that handles this easily.
  if (/Intel.*(HD|UHD|Iris) Graphics|Mali|Adreno|PowerVR|VideoCore/i.test(gpu.name)) return true;
  return cores <= 4 || memory <= 4;
}

const LOW = detectLowEnd();

const QUALITY = LOW
  ? { grass: 15000, shadows: false, bloom: false, pixelRatio: 1, flowers: 420, antialias: false }
  : { grass: 45000, shadows: true, bloom: true, pixelRatio: 1.6, flowers: 900, antialias: true };

// ----------------------------------------------------------------- scene

const canvas = document.getElementById('stage');
const ui = new UI();
const input = new Input(canvas);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: QUALITY.antialias, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY.pixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0xd6ecf7);
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
if (QUALITY.shadows) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 1400);
camera.position.set(0, 3, 8);

const world = createWorld(scene, {
  grass: QUALITY.grass,
  shadows: QUALITY.shadows,
  renderer,
  hour: params.get('hour') || 'noon',
});
const mage = createMage(scene);
const field = new FlowerField(scene, { groundHeight, capacity: QUALITY.flowers });
const effects = new Effects(scene, { groundHeight });
// Seasons needs the tree canopies and whatever is drifting through the air,
// so it is built once both of those exist.
const seasons = new Seasons(
  { canopyMaterials: world.canopyMaterials, effects },
  { start: params.get('season') || 'summer' },
);
const spellbook = new Spellbook({ field, effects, groundHeight });

mage.root.position.set(0, groundHeight(0, 0), 4);

// --- the mark on the ground where the next spell will land
const reticle = new THREE.Group();
const reticleRing = new THREE.Mesh(
  new THREE.RingGeometry(0.74, 0.82, 40),
  new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
);
reticleRing.rotation.x = -Math.PI / 2;
const reticleCore = new THREE.Mesh(
  new THREE.CircleGeometry(0.1, 16),
  new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
);
reticleCore.rotation.x = -Math.PI / 2;
reticle.add(reticleRing, reticleCore);
reticle.renderOrder = 4;
scene.add(reticle);

// ----------------------------------------------------------- post-processing

let composer = null;
let bloomPass = null;
if (QUALITY.bloom) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.58, // strength — the hour of the day moves this; see daylight.js
    0.62, // radius
    0.72, // threshold
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
}

// -------------------------------------------------------------- game state

const engine = new GestureEngine();
let tracker = null;
let running = false;

const state = {
  facing: Math.PI,
  speed: 0,
  castPulse: 0,
  charge: 0,
  charging: false,
  keyboardCharge: 0,
  aim: new THREE.Vector3(0, 0, 0),
  aimTarget: new THREE.Vector3(0, 0, 0),
  spell: SPELLS.forgetmenot,
  lastPose: Pose.NONE,
};

const _v = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _focus = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
const screenPoint = new THREE.Vector2();
const _color = new THREE.Color();

// --------------------------------------------------------------- aiming

/**
 * Where a point on screen meets the ground.
 * The ground is a heightfield, so this intersects the flat plane under the
 * mage first and then refines a few times — cheaper and steadier than casting
 * a ray at twenty thousand triangles every frame.
 */
function aimFromScreen(ndcX, ndcY, out) {
  screenPoint.set(ndcX, ndcY);
  raycaster.setFromCamera(screenPoint, camera);
  const origin = raycaster.ray.origin;
  const dir = raycaster.ray.direction;

  let height = groundHeight(mage.root.position.x, mage.root.position.z);
  let t = (height - origin.y) / (dir.y || -1e-6);
  if (t < 0 || !Number.isFinite(t)) t = 40; // looking at the sky: aim far ahead

  for (let i = 0; i < 3; i++) {
    out.copy(dir).multiplyScalar(t).add(origin);
    height = groundHeight(out.x, out.z);
    const next = (height - origin.y) / (dir.y || -1e-6);
    if (next > 0 && Number.isFinite(next)) t = next;
  }
  out.copy(dir).multiplyScalar(t).add(origin);

  // Keep it in the meadow, and within arm's reach of her magic.
  const fromMage = _v.subVectors(out, mage.root.position).setY(0);
  const reach = 26;
  if (fromMage.length() > reach) {
    fromMage.setLength(reach);
    out.copy(mage.root.position).add(fromMage);
  }
  const r = Math.hypot(out.x, out.z);
  if (r > MEADOW_RADIUS) {
    out.x = (out.x / r) * MEADOW_RADIUS;
    out.z = (out.z / r) * MEADOW_RADIUS;
  }
  out.y = groundHeight(out.x, out.z);
  return out;
}

/** The hand leads the aim when it is tracked; otherwise the mouse does. */
function updateAim(cursor) {
  if (cursor) {
    // The hand's range of movement maps to the screen, pulled in a little so
    // the edges stay reachable.
    const x = THREE.MathUtils.clamp((cursor[0] - 0.5) * 1.7, -1, 1);
    const y = THREE.MathUtils.clamp((cursor[1] - 0.42) * 1.9, -1, 1);
    aimFromScreen(x, -y, state.aimTarget);
  } else {
    aimFromScreen(input.pointer.x * 2 - 1, -(input.pointer.y * 2 - 1), state.aimTarget);
  }
}

// ---------------------------------------------------------------- casting

function cast(key, power = 1) {
  const spell = SPELLS[key];
  if (!spell || !spellbook.ready(key, clock.elapsed)) return;

  state.aim.copy(state.aimTarget);
  const aim = { x: state.aim.x, z: state.aim.z, fromX: mage.root.position.x, fromZ: mage.root.position.z };
  const result = spellbook.cast(key, {
    aim,
    origin: mage.castOrigin(_v),
    power,
    now: clock.elapsed,
  });
  if (!result) return;

  state.castPulse = 1;
  state.spell = result;
  ui.setCast(result, { charge: 0, held: false });

  // She turns to face what she is making.
  const dx = state.aim.x - mage.root.position.x;
  const dz = state.aim.z - mage.root.position.z;
  if (Math.hypot(dx, dz) > 0.6) state.facing = Math.atan2(dx, dz);

  // A small circle at the crystal as the magic leaves her hand.
  effects.circle(mage.castOrigin(_v), result.hue, { radius: 0.9, life: 0.7, spin: 2.4, tilt: Math.PI / 2.4, rise: 0 });

  if (key === 'heavenlily') {
    ui.toast(result.name, `#${result.hue.toString(16).padStart(6, '0')}`);
    effects.burst(mage.castOrigin(_v), result.hue, { count: 40, spread: 1.4, power: 2.4, size: 0.14, life: 1.3 });
  }
}

// ------------------------------------------------------------ gesture input

function onGesture(out) {
  ui.highlight(out.pose);
  ui.setPose(out.pose, out.hold, { paused: out.paused, tracked: out.tracked });
  ui.drawHand(out.hands, out.pose, out.cursor);

  if (out.cursor && out.tracked) updateAim(out.cursor);

  // The spell the current pose would cast, for the reticle colour.
  const pending = SPELL_BY_POSE[out.pose];
  if (pending) state.spell = pending;

  // Charging an open palm.
  const charge = out.charge;
  state.charge = charge;
  if (charge > 0.02) {
    const spell = SPELLS.heavenlily;
    ui.setCast(spell, { charge, held: true });
    if (out.boost === 2) ui.setPose(out.pose, out.hold, { paused: out.paused, tracked: true });
  } else if (state.lastPose === Pose.OPEN_PALM) {
    ui.setCast(null);
  }
  state.lastPose = out.pose;

  for (const event of out.events) {
    if (event.type === 'cast') {
      const spell = SPELL_BY_POSE[event.spell];
      if (spell) cast(spell.key, event.power ?? 1);
    } else if (event.type === 'pause') {
      ui.toast(event.paused ? 'Rest' : 'Awake', '#ffffff');
    }
  }
}

// -------------------------------------------------------------- keyboard

input.on('spellKey', (slot) => {
  const key = SPELL_ORDER[slot];
  if (key) cast(key, key === 'heavenlily' ? 0.75 : 1);
});
input.on('chargeStart', () => {
  state.charging = true;
});
input.on('chargeEnd', () => {
  if (state.charging && state.keyboardCharge > 0.12) {
    cast('heavenlily', Math.min(state.keyboardCharge, 1));
  }
  state.charging = false;
  state.keyboardCharge = 0;
  if (!engine.pose || engine.pose === Pose.NONE) ui.setCast(null);
});
input.on('cycleDay', () => {
  const preset = world.daylight.cycle();
  if (preset) ui.toast(preset.label, '#ffffff');
});
input.on('cycleSeason', () => {
  const next = seasons.cycle();
  if (next) ui.toast(next.label, '#ffffff');
});
input.on('toggleHud', () => ui.toggleHud());
input.on('togglePause', () => {
  engine.paused = !engine.paused;
  ui.toast(engine.paused ? 'Rest' : 'Awake', '#ffffff');
});
input.on('clearField', () => {
  const gone = field.clear(clock.elapsed);
  if (gone) {
    ui.toast('Verwelken', '#c9b9a6');
    effects.ring(mage.root.position, 0xc9b9a6, { radius: 30, life: 1.6 });
  }
});

// ------------------------------------------------------------- the player

function updatePlayer(dt) {
  const axis = input.axis();
  const speed = (input.run ? 4.6 : 2.5) * (state.charge > 0.05 ? 0.45 : 1);

  if (axis.x || axis.z) {
    // Movement is relative to where the camera is looking.
    const yaw = input.orbit.yaw;
    _dir.set(
      axis.x * Math.cos(yaw) - axis.z * Math.sin(yaw),
      0,
      -axis.x * Math.sin(yaw) - axis.z * Math.cos(yaw),
    ).normalize();

    const next = _v.copy(mage.root.position).addScaledVector(_dir, speed * dt);
    const r = Math.hypot(next.x, next.z);
    if (r < MEADOW_RADIUS) {
      mage.root.position.x = next.x;
      mage.root.position.z = next.z;
    }
    state.speed += (1 - state.speed) * Math.min(dt * 7, 1);
    if (state.castPulse < 0.3) state.facing = Math.atan2(_dir.x, _dir.z);
  } else {
    state.speed += (0 - state.speed) * Math.min(dt * 9, 1);
  }

  mage.root.position.y = groundHeight(mage.root.position.x, mage.root.position.z);

  // Turn smoothly towards where she is headed.
  let delta = state.facing - mage.root.rotation.y;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  mage.root.rotation.y += delta * Math.min(dt * 9, 1);

  mage.update(dt, {
    speed: state.speed * (input.run ? 1.35 : 1),
    casting: state.castPulse,
    charge: state.charge,
  });
}

// ------------------------------------------------------------- the camera

function updateCamera(dt) {
  const { yaw, pitch, distance } = input.orbit;
  mage.focusPoint(_focus);

  // Third person, over her shoulder and a little above.
  _camTarget.set(
    _focus.x + Math.sin(yaw) * Math.cos(pitch) * distance,
    _focus.y + Math.sin(pitch) * distance + 0.6,
    _focus.z + Math.cos(yaw) * Math.cos(pitch) * distance,
  );

  // Never let the camera sink into the hillside.
  const floor = groundHeight(_camTarget.x, _camTarget.z) + 0.8;
  if (_camTarget.y < floor) _camTarget.y = floor;

  camera.position.lerp(_camTarget, Math.min(dt * 6.5, 1));
  camera.lookAt(_focus.x, _focus.y + 0.1, _focus.z);
}

// ------------------------------------------------------------- the reticle

function updateReticle(dt, time) {
  state.aim.lerp(state.aimTarget, Math.min(dt * 11, 1));
  const spell = state.spell || SPELLS.forgetmenot;
  const size = (spell.radius || 2) * (0.6 + state.charge * 1.1) * (spell.shape === 'wave' ? 0.4 : 1);

  reticle.position.set(state.aim.x, groundHeight(state.aim.x, state.aim.z) + 0.06, state.aim.z);
  reticle.scale.setScalar(Math.max(size, 0.5));
  reticle.rotation.y = time * 0.35;

  _color.set(spell.hue);
  reticleRing.material.color.copy(_color);
  reticleCore.material.color.copy(_color);
  const pulse = 0.45 + 0.25 * Math.sin(time * 3) + state.charge * 0.5;
  reticleRing.material.opacity = pulse;
  reticleCore.material.opacity = pulse * 0.8;
}

// ---------------------------------------------------------------- the loop

const clock = { last: performance.now() / 1000, elapsed: 0 };

let fatal = false;

function frame() {
  if (fatal) return;
  requestAnimationFrame(frame);
  if (!running) return;
  try {
    step();
  } catch (error) {
    // One throw per frame would otherwise spin silently forever.
    fatal = true;
    console.error('Heavenlillies stopped:', error);
    ui.fatal(error);
  }
}

function step() {

  const now = performance.now() / 1000;
  let dt = now - clock.last;
  clock.last = now;
  if (dt > 0.1) dt = 0.1; // a stutter should not teleport anything
  clock.elapsed += dt;
  const time = clock.elapsed;

  // Hands are read at the camera's pace, not the renderer's.
  if (tracker) {
    const hands = tracker.consume();
    if (hands) onGesture(engine.update(hands, time));
  }

  // Holding space charges the same spell an open palm does.
  if (state.charging) {
    state.keyboardCharge = Math.min(state.keyboardCharge + dt / 1.7, 1);
    state.charge = state.keyboardCharge;
    ui.setCast(SPELLS.heavenlily, { charge: state.charge, held: true });
    state.spell = SPELLS.heavenlily;
  } else if (!tracker || !engine.pose || engine.pose === Pose.NONE) {
    state.charge *= Math.max(1 - dt * 6, 0);
  }

  if (!tracker || engine.pose === Pose.NONE) updateAim(null);

  state.castPulse = Math.max(state.castPulse - dt * 1.5, 0);
  wind.value = time * 1.15;

  updatePlayer(dt);
  updateCamera(dt);
  updateReticle(dt, time);

  spellbook.update(time);
  field.update(time);
  effects.update(dt, mage.focusPoint(_focus));
  world.update(time, dt);
  seasons.update(dt);
  // At night the magic is most of the light there is, so the bloom comes up.
  if (bloomPass) bloomPass.strength = world.daylight.bloom;
  if (QUALITY.shadows) world.focusShadow(mage.root.position);

  ui.setTally(field.total);

  if (composer) composer.render();
  else renderer.render(scene, camera);
}

// ----------------------------------------------------------------- resize

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer?.setSize(w, h);
});

// ------------------------------------------------------------------ start

ui.setSpellbook(spellbookEntries());
ui.gate('Warming the meadow…');

// Anything thrown before the loop starts would otherwise leave a dead button.
window.addEventListener('error', (e) => ui.fatal(e.error || e));
window.addEventListener('unhandledrejection', (e) => ui.fatal(e.reason || e));

// Begin is wired up before the first frame on purpose: if that frame throws,
// the button must still work.
ui.onBegin(async () => {
  ui.hideGate();
  try {
    tracker = await HandTracker.create(ui.video, { maxHands: 2 });
    await tracker.start();
    ui.toast('Show me your hand', '#ffffff');
  } catch (error) {
    // No camera, or permission refused: the keys still cast everything.
    console.warn('Hand tracking unavailable:', error);
    ui.setPose(Pose.NONE, 0, { tracked: false });
    ui.toast('Keys only — no camera', '#ffd8a8');
    document.querySelector('#hand .pose').textContent = 'camera off — use 1-8';
  }
});

/**
 * Compile every shader before the first frame is shown.
 *
 * Otherwise each material's GPU program is built the first time something
 * using it is drawn, and that object renders black for a frame or two — which
 * is the scatter of black patches over the first second. This adds no work; it
 * moves the same compiling behind the title card, where nobody is looking.
 */
/**
 * Draw whole frames while the title card still covers them.
 *
 * Compiling is not the same as being ready. three only waits for a program
 * when the card can report its progress; otherwise it flags every program
 * ready at once and the stall moves to the first draw — three says as much in
 * its own source. Drawing is the only thing that proves it: a real frame runs
 * the shadow pass, allocates the bloom targets, uploads every texture and
 * forces the driver to finish specialising each program.
 */
function renderWarmFrames(count) {
  const gl = renderer.getContext();
  clock.last = performance.now() / 1000;
  return new Promise((resolve) => {
    let drawn = 0;
    const tick = () => {
      try {
        step();
        // Wait for the card, rather than queueing the work and moving on.
        // A stall belongs here, behind the title card.
        gl.finish();
      } catch (error) {
        console.warn('Warm-up frame skipped:', error);
        resolve(drawn);
        return;
      }
      if (++drawn >= count) resolve(drawn);
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function warmUp() {
  // Everything that is normally made on demand has to exist to be drawn.
  effects.prewarm();
  field.prewarm();

  // Cast once, behind the card. Two of the post-processing programs only ever
  // compiled when the first spell went off, which put the hitch on the first
  // thing the player does rather than on loading. Running a whole cast here
  // — rune circle, stream, rings, sparks — moves it where it belongs. The
  // queue is driven by the game clock, not timers, so it can be flushed by
  // hand and wound back afterwards.
  try {
    spellbook.cast(SPELL_ORDER[0], {
      aim: { x: 0, z: -5, fromX: 0, fromZ: 0 },
      origin: mage.castOrigin(_v),
      power: 1,
      now: 0,
    });
    spellbook.update(4);
  } catch (error) {
    console.warn('Warm-up cast skipped:', error);
  }

  const started = performance.now();
  try {
    if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
    else renderer.compile(scene, camera);
  } catch (error) {
    console.warn('Shader warm-up skipped:', error);
  }
  const compiled = Math.round(performance.now() - started);

  // A card that cannot say when a shader is ready is exactly the one that
  // stalls on the first frame, so give it more frames to stall in.
  const frames = gpu.canWaitForShaders ? 5 : 9;
  await renderWarmFrames(frames);

  spellbook.reset();
  field.reset();
  effects.clear();
  ui.setTally(0);
  ui.setCast(null);
  console.info(
    `Ready in ${Math.round(performance.now() - started)}ms `
    + `(${compiled}ms compiling, ${frames} warm frames) — `
    + `${LOW ? 'light' : 'full'} quality on ${gpu.name || 'an unnamed card'}`
    + `${gpu.canWaitForShaders ? '' : ', which cannot report shader progress'}`,
  );

  ui.gate('The meadow is ready.<br />Casting uses your webcam — nothing leaves this machine.');
  ui.ready('Begin');
  running = true;
  frame();
}

warmUp();

window.addEventListener('beforeunload', () => tracker?.stop());
