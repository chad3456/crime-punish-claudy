// Procedural Iron Man suit built entirely from Three.js primitives —
// no external model files, so the page works fully offline.
//
// The suit is organized as named part-groups. Each group carries an
// `explodeDir` unit vector; the exploded-view control slides every group
// along its vector so the suit disassembles like a holographic schematic.
import * as THREE from '../vendor/three.module.min.js';

// Rounded, slightly "armored" box: a box scaled after a sphere-ish
// capsule look is faked with bevel-less primitives kept chunky on
// purpose — the hologram shader does the visual heavy lifting.
function armorBox(w, h, d) {
  return new THREE.BoxGeometry(w, h, d, 1, 1, 1);
}

function capsule(radius, length, radial = 12) {
  return new THREE.CapsuleGeometry(radius, length, 6, radial);
}

// Creates one mesh with the shared hologram material and registers it
// on the part list used for the exploded view + per-part flicker.
function part(parent, geometry, material, pos, rot) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...pos);
  if (rot) mesh.rotation.set(...rot);
  parent.add(mesh);
  return mesh;
}

export function buildSuit(material, reactorMaterial) {
  const suit = new THREE.Group();
  const groups = [];

  function group(name, explodeDir) {
    const g = new THREE.Group();
    g.userData.explodeDir = new THREE.Vector3(...explodeDir).normalize();
    g.userData.home = new THREE.Vector3();
    g.userData.name = name;
    suit.add(g);
    groups.push(g);
    return g;
  }

  // --- Helmet ---------------------------------------------------------
  const helmet = group('helmet', [0, 1, 0]);
  part(helmet, new THREE.SphereGeometry(0.62, 24, 18), material, [0, 4.55, 0]);
  // jaw
  part(helmet, armorBox(0.9, 0.45, 0.72), material, [0, 4.1, 0.08]);
  // faceplate (slightly proud of the helmet, classic gold plate silhouette)
  const face = part(helmet, armorBox(0.66, 0.62, 0.18), material, [0, 4.45, 0.56]);
  face.rotation.x = -0.06;
  // eye slits — thin glowing bars using the reactor (solid glow) material
  part(helmet, armorBox(0.18, 0.05, 0.06), reactorMaterial, [-0.17, 4.52, 0.68]);
  part(helmet, armorBox(0.18, 0.05, 0.06), reactorMaterial, [0.17, 4.52, 0.68]);

  // --- Torso ----------------------------------------------------------
  const torso = group('torso', [0, 0, -1]);
  // chest plate, tapering to the waist
  const chest = part(torso, armorBox(1.9, 1.15, 1.05), material, [0, 3.15, 0]);
  chest.scale.z = 0.92;
  part(torso, armorBox(1.45, 0.85, 0.9), material, [0, 2.3, 0]);
  part(torso, armorBox(1.6, 0.42, 0.95), material, [0, 1.78, 0]); // belt
  // abdominal ridges
  part(torso, armorBox(0.9, 0.1, 0.96), material, [0, 2.55, 0.02]);
  part(torso, armorBox(0.9, 0.1, 0.96), material, [0, 2.15, 0.02]);
  // collar
  part(torso, armorBox(0.95, 0.28, 0.75), material, [0, 3.8, 0]);

  // --- Arc reactor (its own group so it can pulse + explode forward) --
  const reactor = group('reactor', [0, 0, 1]);
  const ring = part(reactor, new THREE.TorusGeometry(0.28, 0.07, 10, 24), reactorMaterial, [0, 3.25, 0.52]);
  ring.rotation.x = 0; // faces +z already
  part(reactor, new THREE.CylinderGeometry(0.16, 0.16, 0.1, 16), reactorMaterial, [0, 3.25, 0.52], [Math.PI / 2, 0, 0]);
  reactor.userData.isReactor = true;

  // --- Shoulders + arms (left mirrors right) --------------------------
  function armSide(sign) {
    const shoulder = group(sign < 0 ? 'shoulderL' : 'shoulderR', [sign, 0.35, 0]);
    part(shoulder, new THREE.SphereGeometry(0.42, 18, 14), material, [sign * 1.18, 3.55, 0]);
    part(shoulder, armorBox(0.55, 0.35, 0.8), material, [sign * 1.22, 3.72, 0]);

    const arm = group(sign < 0 ? 'armL' : 'armR', [sign, -0.15, 0]);
    // upper arm
    part(arm, capsule(0.26, 0.7), material, [sign * 1.22, 2.85, 0]);
    // elbow
    part(arm, new THREE.SphereGeometry(0.24, 14, 12), material, [sign * 1.24, 2.35, 0.02]);
    // forearm (slight forward rake)
    const fore = part(arm, capsule(0.24, 0.65), material, [sign * 1.27, 1.85, 0.1]);
    fore.rotation.x = 0.18;
    // gauntlet
    part(arm, armorBox(0.4, 0.35, 0.45), material, [sign * 1.28, 1.42, 0.18]);
    // repulsor palm — glow disc
    part(arm, new THREE.CylinderGeometry(0.12, 0.12, 0.05, 14), reactorMaterial, [sign * 1.28, 1.2, 0.22]);
    return [shoulder, arm];
  }
  armSide(-1);
  armSide(1);

  // --- Hips + legs ----------------------------------------------------
  const pelvis = group('pelvis', [0, -0.4, -0.6]);
  part(pelvis, armorBox(1.35, 0.55, 0.9), material, [0, 1.42, 0]);

  function legSide(sign) {
    const leg = group(sign < 0 ? 'legL' : 'legR', [sign * 0.6, -1, 0]);
    // thigh
    part(leg, capsule(0.3, 0.75), material, [sign * 0.42, 0.72, 0]);
    // knee
    part(leg, new THREE.SphereGeometry(0.26, 14, 12), material, [sign * 0.42, 0.18, 0.03]);
    // shin
    part(leg, capsule(0.26, 0.8), material, [sign * 0.42, -0.45, 0.02]);
    // boot
    part(leg, armorBox(0.5, 0.4, 0.62), material, [sign * 0.42, -1.05, 0.1]);
    part(leg, armorBox(0.48, 0.22, 0.95), material, [sign * 0.42, -1.16, 0.28]);
    return leg;
  }
  legSide(-1);
  legSide(1);

  // Record every group's home position for the exploded-view lerp.
  groups.forEach((g) => g.userData.home.copy(g.position));

  // Center the whole figure vertically around its middle (~y=1.7).
  suit.position.y = -1.7;

  return { suit, groups };
}

export function setExplode(groups, amount) {
  // amount 0..1 → parts slide up to 1.6 units along their explode vector
  for (const g of groups) {
    g.position.copy(g.userData.home).addScaledVector(g.userData.explodeDir, amount * 1.6);
  }
}
