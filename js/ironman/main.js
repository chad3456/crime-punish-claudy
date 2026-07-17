// Holographic Iron Man suit viewer — Tony Stark workshop style.
// Custom hologram shader (fresnel rim + scanlines + flicker + glitch),
// procedural suit model, and a live control panel.
import * as THREE from '../vendor/three.module.min.js';
import { buildSuit, setExplode } from './suit.js';

// --- State driven by the control panel --------------------------------
const state = {
  color: '#31c8ff',
  opacity: 0.85,
  scanlines: 0.55,
  glitch: 0.25,
  rotationSpeed: 0.35,
  explode: 0,
  reactorPulse: 0.6,
  wireframe: false,
  bootT: 0, // 0..1 boot-up sweep, replayable
  bootStart: 0, // clock time the current boot began
};

// --- Hologram shader --------------------------------------------------
const hologramUniforms = {
  uColor: { value: new THREE.Color(state.color) },
  uOpacity: { value: state.opacity },
  uScanlines: { value: state.scanlines },
  uGlitch: { value: state.glitch },
  uTime: { value: 0 },
  uBoot: { value: 0 },
};

const hologramVertex = /* glsl */ `
  uniform float uTime;
  uniform float uGlitch;
  varying vec3 vNormalW;
  varying vec3 vViewDirW;
  varying vec3 vWorldPos;

  // cheap hash noise for glitch displacement
  float hash(float n) { return fract(sin(n) * 43758.5453123); }

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);

    // Horizontal glitch: occasionally shear thin horizontal bands sideways
    float band = floor(worldPos.y * 14.0);
    float t = floor(uTime * 9.0);
    float jolt = hash(band + t * 0.37);
    float bandOn = step(1.0 - uGlitch * 0.22, hash(t + band * 0.11));
    worldPos.x += (jolt - 0.5) * 0.35 * bandOn;

    vWorldPos = worldPos.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDirW = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const hologramFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uScanlines;
  uniform float uGlitch;
  uniform float uTime;
  uniform float uBoot;
  varying vec3 vNormalW;
  varying vec3 vViewDirW;
  varying vec3 vWorldPos;

  float hash(float n) { return fract(sin(n) * 43758.5453123); }

  void main() {
    // Boot-up: reveal from the ground upward; discard above the sweep line.
    float reveal = mix(-3.5, 4.6, uBoot);
    if (vWorldPos.y > reveal) discard;
    // bright leading edge just below the sweep line, gone once boot completes
    float edge = smoothstep(0.25, 0.0, reveal - vWorldPos.y)
               * (1.0 - smoothstep(0.9, 1.0, uBoot));

    // Fresnel rim — hologram shells glow at grazing angles.
    float fresnel = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDirW))), 2.2);

    // Fine scanlines scrolling slowly upward + a coarse roll bar.
    float scan = 0.5 + 0.5 * sin(vWorldPos.y * 90.0 - uTime * 3.0);
    float rollBar = smoothstep(0.9, 1.0, 0.5 + 0.5 * sin(vWorldPos.y * 1.6 - uTime * 1.2));
    float scanMix = mix(1.0, 0.55 + 0.45 * scan, uScanlines) + rollBar * 0.25;

    // Global flicker, worse with more glitch.
    float flicker = 1.0 - uGlitch * 0.35 * hash(floor(uTime * 24.0));

    float alpha = (0.18 + 0.82 * fresnel) * scanMix * flicker * uOpacity;
    vec3 col = uColor * (0.6 + 1.5 * fresnel) * scanMix + vec3(1.0) * edge * 1.5;

    gl_FragColor = vec4(col, clamp(alpha + edge, 0.0, 1.0));
  }
`;

function makeHologramMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: hologramUniforms,
    vertexShader: hologramVertex,
    fragmentShader: hologramFragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

// Solid glow material for eyes / reactor / repulsors (pulses in tick()).
const reactorUniforms = {
  uColor: { value: new THREE.Color('#9fdcff') },
  uIntensity: { value: 1 },
  uBoot: { value: 0 },
};
const reactorMaterial = new THREE.ShaderMaterial({
  uniforms: reactorUniforms,
  vertexShader: /* glsl */ `
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uIntensity;
    uniform float uBoot;
    varying vec3 vWorldPos;
    void main() {
      float reveal = mix(-3.5, 4.6, uBoot);
      if (vWorldPos.y > reveal) discard;
      gl_FragColor = vec4(uColor * uIntensity, 0.95);
    }
  `,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

// --- Scene ------------------------------------------------------------
const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);

const hologramMaterial = makeHologramMaterial();
const { suit, groups } = buildSuit(hologramMaterial, reactorMaterial);
scene.add(suit);

// Holographic projector base: emitter disc + light cone + floor rings.
const base = new THREE.Group();
const baseRing = new THREE.Mesh(
  new THREE.TorusGeometry(2.2, 0.05, 8, 64),
  new THREE.MeshBasicMaterial({ color: 0x31c8ff, transparent: true, opacity: 0.5 })
);
baseRing.rotation.x = Math.PI / 2;
baseRing.position.y = -3.05;
base.add(baseRing);
const baseRing2 = baseRing.clone();
baseRing2.scale.setScalar(0.72);
baseRing2.material = baseRing.material.clone();
baseRing2.material.opacity = 0.25;
base.add(baseRing2);
const cone = new THREE.Mesh(
  new THREE.ConeGeometry(2.1, 6.4, 40, 1, true),
  new THREE.MeshBasicMaterial({
    color: 0x31c8ff, transparent: true, opacity: 0.05,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  })
);
cone.position.y = 0.15;
base.add(cone);
scene.add(base);

// Faint grid floor for workshop feel.
const grid = new THREE.GridHelper(30, 30, 0x1d5d78, 0x123240);
grid.position.y = -3.1;
scene.add(grid);

// --- Custom orbit controls (drag to rotate, wheel to zoom) ------------
const orbit = { theta: 0.5, phi: 1.42, radius: 11, target: new THREE.Vector3(0, 0.2, 0) };
let dragging = false, lastX = 0, lastY = 0, userSpun = false;

canvas.addEventListener('pointerdown', (e) => {
  dragging = true; userSpun = true; lastX = e.clientX; lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  orbit.theta -= (e.clientX - lastX) * 0.006;
  orbit.phi = THREE.MathUtils.clamp(orbit.phi - (e.clientY - lastY) * 0.005, 0.25, Math.PI - 0.35);
  lastX = e.clientX; lastY = e.clientY;
});
canvas.addEventListener('pointerup', () => { dragging = false; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  orbit.radius = THREE.MathUtils.clamp(orbit.radius * (1 + Math.sign(e.deltaY) * 0.08), 5, 24);
}, { passive: false });

function updateCamera() {
  const { theta, phi, radius, target } = orbit;
  camera.position.set(
    target.x + radius * Math.sin(phi) * Math.sin(theta),
    target.y + radius * Math.cos(phi),
    target.z + radius * Math.sin(phi) * Math.cos(theta)
  );
  camera.lookAt(target);
}

// --- Control panel wiring ---------------------------------------------
const $ = (sel) => document.querySelector(sel);

function bindSlider(id, key, fmt = (v) => v.toFixed(2)) {
  const el = $(`#${id}`);
  const label = $(`#${id}-value`);
  el.addEventListener('input', () => {
    state[key] = parseFloat(el.value);
    label.textContent = fmt(state[key]);
  });
  label.textContent = fmt(parseFloat(el.value));
}

bindSlider('ctl-opacity', 'opacity');
bindSlider('ctl-scanlines', 'scanlines');
bindSlider('ctl-glitch', 'glitch');
bindSlider('ctl-speed', 'rotationSpeed');
bindSlider('ctl-explode', 'explode');
bindSlider('ctl-pulse', 'reactorPulse');

$('#ctl-color').addEventListener('input', (e) => {
  state.color = e.target.value;
  hologramUniforms.uColor.value.set(state.color);
  const c = new THREE.Color(state.color);
  baseRing.material.color.copy(c);
  baseRing2.material.color.copy(c);
  cone.material.color.copy(c);
  // reactor glow: keep it a whiter tint of the hologram color
  reactorUniforms.uColor.value.copy(c).lerp(new THREE.Color('#ffffff'), 0.55);
});

$('#ctl-wireframe').addEventListener('change', (e) => {
  state.wireframe = e.target.checked;
  hologramMaterial.wireframe = state.wireframe;
});

$('#ctl-reboot').addEventListener('click', () => {
  state.bootT = 0;
  state.bootStart = clock.elapsedTime;
});

// Preset color chips
document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    const colorInput = $('#ctl-color');
    colorInput.value = chip.dataset.color;
    colorInput.dispatchEvent(new Event('input'));
  });
});

// --- Resize -----------------------------------------------------------
function resize() {
  const { clientWidth, clientHeight } = canvas.parentElement;
  renderer.setSize(clientWidth, clientHeight, false);
  camera.aspect = clientWidth / clientHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// --- Render loop ------------------------------------------------------
const clock = new THREE.Clock();

// Debug/automation hook (harmless in production).
window.__holo = { state, orbit, suit, groups, camera };

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  // Boot-up sweep runs ~1.8s of wall-clock time (frame-rate independent),
  // then stays fully revealed.
  state.bootT = Math.min(1, (t - state.bootStart) / 1.8);
  hologramUniforms.uBoot.value = state.bootT;
  reactorUniforms.uBoot.value = state.bootT;

  hologramUniforms.uTime.value = t;
  hologramUniforms.uOpacity.value = state.opacity;
  hologramUniforms.uScanlines.value = state.scanlines;
  hologramUniforms.uGlitch.value = state.glitch;

  // Reactor pulse: soft heartbeat, amplitude from the slider.
  reactorUniforms.uIntensity.value = 1 + state.reactorPulse * (0.5 + 0.5 * Math.sin(t * 3.2)) * 1.6;

  // Auto-rotate unless the user is actively dragging.
  if (!dragging) orbit.theta += state.rotationSpeed * dt;

  // Gentle hover bob, like the projection isn't quite anchored.
  suit.position.y = -1.7 + Math.sin(t * 1.1) * 0.06;

  setExplode(groups, state.explode);
  updateCamera();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
tick();
