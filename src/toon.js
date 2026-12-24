/**
 * The look: cel shading with hand-picked bands, ink outlines, and a wind that
 * lives entirely in the vertex shader.
 *
 * Doing the wind on the GPU is what keeps the meadow cheap: forty thousand
 * grass blades and a few thousand flowers all sway without JavaScript touching
 * a single matrix per frame.
 */

import * as THREE from 'three';

/** Shared clock for every swaying thing, ticked once per frame in main.js. */
export const wind = { value: 0 };

/**
 * Shared season. `tint` multiplies the ground and the grass — the flowers keep
 * their own colours — and `snow` lays white over whatever faces the sky.
 * seasons.js moves these; everything that is seasonal reads the same two.
 */
export const season = {
  tint: { value: new THREE.Color(0xffffff) },
  snow: { value: 0 },
};

const SEASON_HEAD = /* glsl */ `
  uniform vec3 uTint;
  uniform float uSnow;
`;

// Snow settles on what faces upward and leaves the steep faces bare.
const SEASON_BODY = /* glsl */ `
  diffuseColor.rgb *= uTint;
  // Snow piles up on what faces the sky and only dusts what stands upright, so
  // the ground goes white while the grass keeps a little of its own colour.
  // Snow is held well under white on purpose: at full albedo a noon sun plus
  // the bloom pass turned the whole meadow into a flat white page.
  float facing = smoothstep( 0.05, 0.8, normalize( vNormal ).y );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.74, 0.79, 0.88 ), uSnow * ( 0.32 + 0.62 * facing ) );
`;

/** Make any toon material follow the season. */
export function seasonal(material) {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous?.(shader, renderer);
    shader.uniforms.uTint = season.tint;
    shader.uniforms.uSnow = season.snow;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${SEASON_HEAD}\nvoid main() {`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n${SEASON_BODY}`,
      );
  };
  // Must be called on the material: three's default implementation reads
  // `this.onBeforeCompile`, so calling it bare throws.
  const previousKey = material.customProgramCacheKey;
  material.customProgramCacheKey = () => `seasonal-${previousKey.call(material)}`;
  return material;
}

/** A hard-stepped light ramp. Few bands = painted, many = soft. */
function ramp(stops) {
  const data = new Uint8Array(stops.length * 4);
  stops.forEach((v, i) => {
    const c = new THREE.Color(v);
    data[i * 4] = c.r * 255;
    data[i * 4 + 1] = c.g * 255;
    data[i * 4 + 2] = c.b * 255;
    data[i * 4 + 3] = 255;
  });
  const tex = new THREE.DataTexture(data, stops.length, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// Three bands with a warm shadow: the shade of a sunny afternoon, not grey.
export const RAMP_SOFT = ramp([0x9aa7bd, 0xd8d3d0, 0xffffff]);
export const RAMP_PLANT = ramp([0x7d93a8, 0xcfd6cc, 0xffffff]);

const WIND_HEAD = /* glsl */ `
  uniform float uWind;
  uniform float uSway;
  uniform float uStiff;
  attribute float aTint;
  varying float vTintMask;
`;

const WIND_BODY = /* glsl */ `
  vTintMask = aTint;
  #ifdef USE_INSTANCING
    vec3 iOrigin = instanceMatrix[3].xyz;
  #else
    vec3 iOrigin = vec3(0.0);
  #endif
  float reach = pow(max(transformed.y, 0.0), uStiff);
  float phase = uWind + iOrigin.x * 0.42 + iOrigin.z * 0.31;
  // Two frequencies so the field breathes in gusts instead of marching in step.
  float gust = sin(phase) * 0.75 + sin(phase * 2.37 + 1.7) * 0.25;
  transformed.x += gust * uSway * reach;
  transformed.z += cos(phase * 0.83) * uSway * reach * 0.55;
`;

/**
 * A cel-shaded material whose petals accept a per-instance colour.
 *
 * `sway` is how far the tip of a one-unit-tall thing leans, `stiff` how much
 * of the bend is pushed towards the tip (higher = stiffer stalk).
 */
export function plantMaterial({
  sway = 0.06,
  stiff = 1.4,
  gradient = RAMP_PLANT,
  side = THREE.DoubleSide,
  emissive = 0x000000,
  emissiveIntensity = 1,
} = {}) {
  const material = new THREE.MeshToonMaterial({
    vertexColors: true,
    gradientMap: gradient,
    side,
    emissive,
    emissiveIntensity,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.uniforms.uSway = { value: sway };
    shader.uniforms.uStiff = { value: stiff };

    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${WIND_HEAD}\nvoid main() {`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n${WIND_BODY}`,
      )
      // Petals take the instance colour; stems and leaves keep their own.
      .replace(
        'vColor.xyz *= instanceColor.xyz;',
        'vColor.xyz *= mix( vec3( 1.0 ), instanceColor.xyz, aTint );',
      );

    // Petals are thin: let a little sun through from behind, like real ones.
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying float vTintMask;\nvoid main() {')
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
         float backlit = pow( 1.0 - abs( dot( normalize( vNormal ), vec3( 0.0, 1.0, 0.0 ) ) ), 3.0 );
         gl_FragColor.rgb += gl_FragColor.rgb * backlit * vTintMask * 0.35;`,
      );

    material.userData.shader = shader;
  };
  material.customProgramCacheKey = () => `plant-${sway}-${stiff}-${side}`;
  return material;
}

/** Flat cel material for solid things (the mage, trees, stones). */
export function toonMaterial(color, opts = {}) {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: opts.gradient || RAMP_SOFT,
    side: opts.side || THREE.FrontSide,
    transparent: opts.transparent || false,
    opacity: opts.opacity ?? 1,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
  });
}

const OUTLINE_VERTEX = /* glsl */ `
  uniform float uThickness;
  void main() {
    vec3 n = normalize( normalMatrix * normal );
    vec4 view = modelViewMatrix * vec4( position, 1.0 );
    // Grow along the normal in view space, scaled by distance so the ink line
    // keeps the same weight whether she is near or far.
    view.xyz += n * uThickness * ( -view.z ) * 0.012;
    gl_Position = projectionMatrix * view;
  }
`;

const OUTLINE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  void main() { gl_FragColor = vec4( uColor, 1.0 ); }
`;

/**
 * An ink line around a mesh, drawn as a back-faced shell.
 * Cheap, and it reads as a drawing rather than a render.
 */
export function outline(mesh, { thickness = 1, color = 0x2f3b4e } = {}) {
  const shell = new THREE.Mesh(
    mesh.geometry,
    new THREE.ShaderMaterial({
      uniforms: {
        uThickness: { value: thickness },
        uColor: { value: new THREE.Color(color) },
      },
      vertexShader: OUTLINE_VERTEX,
      fragmentShader: OUTLINE_FRAGMENT,
      side: THREE.BackSide,
    }),
  );
  shell.renderOrder = (mesh.renderOrder || 0) - 1;
  shell.matrixAutoUpdate = false;
  mesh.add(shell);
  return shell;
}

/** Outline every mesh under a group (used for the mage). */
export function outlineAll(root, opts) {
  const meshes = [];
  root.traverse((o) => {
    if (o.isMesh && !o.userData.noOutline) meshes.push(o);
  });
  meshes.forEach((m) => outline(m, opts));
}

/** A soft radial sprite, drawn once into a canvas — used for glows and sparks. */
export function softTexture({ size = 128, stops = [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']] } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([at, color]) => g.addColorStop(at, color));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A four-petalled sprite for drifting petals. */
export function petalTexture(size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.translate(size / 2, size / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.42, size * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
