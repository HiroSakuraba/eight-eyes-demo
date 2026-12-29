import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { traceEye } from './rayPhysics.js';

const COLOR_A = 0xf472b6;
const COLOR_B = 0x7dd3fc;

function makeLabelSprite(text, color = '#e2e8f0') {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = '600 22px Inter, system-ui, sans-serif';
  ctx.font = font;
  const metrics = ctx.measureText(text);
  const pw = Math.ceil(metrics.width + 20);
  const ph = 34;
  c.width = pw;
  c.height = ph;
  ctx.font = font;
  // Subtle translucent backing — clean & lightweight, never chunky
  ctx.fillStyle = 'rgba(6, 10, 17, 0.52)';
  ctx.beginPath();
  ctx.roundRect(2, 2, pw - 4, ph - 4, 8);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.92;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(text, pw / 2, ph / 2 + 1);

  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  // Goldilocks scale: crisp & readable on both desktop and mobile without crowding
  sprite.scale.set(pw * 0.0062, ph * 0.0062, 1);
  sprite.renderOrder = 20;
  return sprite;
}

// Helper: create a 3D cutaway revolved shell around the X-axis (revolving XY profile points)
// Open side faces +Z so camera sees straight into the cross-section.
// phi ∈ [PI/2, 3*PI/2] guarantees cos(phi) <= 0 => strictly back half z <= 0!
function makeCutawayArcShell(cx, rInner, rOuter, thetaStart, thetaEnd, segments, mat, depthZ = 1.65) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const a = thetaStart + (i / segments) * (thetaEnd - thetaStart);
    pts.push(new THREE.Vector2(Math.sin(a) * rOuter, Math.cos(a) * rOuter));
  }
  for (let i = segments; i >= 0; i--) {
    const a = thetaStart + (i / segments) * (thetaEnd - thetaStart);
    pts.push(new THREE.Vector2(Math.sin(a) * rInner, Math.cos(a) * rInner));
  }
  const geo = new THREE.LatheGeometry(pts, 32, Math.PI * 0.5, Math.PI);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.z = -Math.PI * 0.5;
  mesh.position.x = cx;
  mesh.scale.z = Math.min(1.0, depthZ / Math.max(rOuter, 0.5));
  return mesh;
}

// Build a crisp 3D curved ribbon for the cross-section retina arc (strictly back half z <= 0)
function makeRetinaBand(cx, radius, angHalf, segments, mat, depth = 1.2, facingRight = true) {
  const pts = [];
  const baseAng = facingRight ? 0 : Math.PI;
  const rIn = Math.max(0.05, radius - 0.045);
  const rOut = radius + 0.045;
  // Use 0..angHalf around the +X axis (symmetric in 3D via Lathe revolution!)
  const aStart = facingRight ? 0 : Math.PI - angHalf;
  const aEnd = facingRight ? angHalf : Math.PI;
  for (let i = 0; i <= segments; i++) {
    const a = aStart + (i / segments) * (aEnd - aStart);
    pts.push(new THREE.Vector2(Math.sin(a) * rOut, Math.cos(a) * rOut));
  }
  for (let i = segments; i >= 0; i--) {
    const a = aStart + (i / segments) * (aEnd - aStart);
    pts.push(new THREE.Vector2(Math.sin(a) * rIn, Math.cos(a) * rIn));
  }
  const geo = new THREE.LatheGeometry(pts, 28, Math.PI * 0.5, Math.PI);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.z = -Math.PI * 0.5;
  mesh.position.x = cx;
  mesh.scale.z = Math.min(1.0, depth / Math.max(rOut, 0.5));
  return mesh;
}

// Flat half-annular diaphragm collar sitting cleanly inside z <= 0 matching round shell cutaway
function makeIrisCollar(xPos, rInner, rOuter, mat) {
  const geo = new THREE.RingGeometry(rInner, rOuter, 32, 1, Math.PI * 0.5, Math.PI);
  const mesh = new THREE.Mesh(geo, mat);
  // x <= 0 in local XY maps to z <= 0 in world YZ via Ry(-PI/2)
  mesh.rotation.y = -Math.PI * 0.5;
  mesh.position.set(xPos, 0, 0);
  return mesh;
}
// Extruded solid cross-section arc bar (flat thick cutaway lying on z in [-d/2, 0])
function makeSectionArcBar(cx, cy, rIn, rOut, aMin, aMax, depth = 0.9, mat, segs = 28) {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = aMin + (i / segs) * (aMax - aMin);
    const x = Math.cos(a) * rOut;
    const y = Math.sin(a) * rOut;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = aMin + (i / segs) * (aMax - aMin);
    shape.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: segs });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(cx, cy, -depth - 0.04);
  return mesh;
}

export class EyeScene {
  constructor(domElement) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060a10);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    this.baseCamZ = 11.4;
    this.defaultCamPos = new THREE.Vector3(-0.65, 0.55, this.baseCamZ);
    this.defaultTarget = new THREE.Vector3(-0.65, 0, 0);
    this.camera.position.copy(this.defaultCamPos);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.target.copy(this.defaultTarget);
    this.controls.minDistance = 4.0;
    this.controls.maxDistance = 26;

    this.animalId = 'nautilus';
    this.params = {
      aperture: 0.24,
      separation: 0.72,
      focus: 0.5,
      rayCount: 17,
      showPulses: true,
      showBlocked: true,
      showLabels: true,
      darkAdapted: true,
      lightMode: 'points',
    };

    // Raycaster helpers for direct 3D dragging of Source A / Source B orbs
    this.raycaster = new THREE.Raycaster();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this.dragPoint = new THREE.Vector3();
    this.draggingSource = false;

    this.time = 0;
    this.lastTrace = null;
    this.rayMeta = []; // for animating photon pulses

    this._setupLights();
    this._setupMaterials();
    this._setupBaseElements();

    this.eyeGroup = new THREE.Group();
    this.rayGroup = new THREE.Group();
    this.labelGroup = new THREE.Group();
    this.scene.add(this.eyeGroup, this.rayGroup, this.labelGroup);

    // Instanced photon pulses along traced ray paths
    const pGeo = new THREE.SphereGeometry(0.055, 10, 10);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.pulseMax = 240;
    this.pulses = new THREE.InstancedMesh(pGeo, pMat, this.pulseMax);
    this.pulses.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pulses.count = 0;
    this.pulses.renderOrder = 10;
    this.scene.add(this.pulses);
    this.dummy = new THREE.Object3D();
    this.tempColor = new THREE.Color();

    this.rebuild();
  }

  _setupLights() {
    this.scene.add(new THREE.AmbientLight(0xcbd5e1, 0.72));
    const key = new THREE.DirectionalLight(0xf8fafc, 1.45);
    key.position.set(4, 6, 8);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0x7dd3fc, 0.65);
    fill.position.set(-6, -3, 5);
    this.scene.add(fill);

    const back = new THREE.DirectionalLight(0xf472b6, 0.35);
    back.position.set(3, 2, -6);
    this.scene.add(back);
  }

  _setupMaterials() {
    this.mats = {
      shellNautilus: new THREE.MeshStandardMaterial({
        color: 0xd6cfc2, roughness: 0.55, metalness: 0.08, side: THREE.DoubleSide,
      }),
      darkWall: new THREE.MeshStandardMaterial({
        color: 0x161f2e, roughness: 0.85, metalness: 0.1, side: THREE.DoubleSide,
      }),
      sclera: new THREE.MeshStandardMaterial({
        color: 0xcbd5e1, roughness: 0.48, metalness: 0.05, side: THREE.DoubleSide,
      }),
      octopusShell: new THREE.MeshStandardMaterial({
        color: 0x334155, roughness: 0.58, metalness: 0.15, side: THREE.DoubleSide,
      }),
      scallopShell: new THREE.MeshStandardMaterial({
        color: 0x1d4ed8, roughness: 0.38, metalness: 0.32, side: THREE.DoubleSide,
      }),
      iris: new THREE.MeshStandardMaterial({
        color: 0x38bdf8, roughness: 0.45, metalness: 0.25, side: THREE.DoubleSide,
      }),
      retina: new THREE.MeshStandardMaterial({
        color: 0xf59e0b, emissive: 0x92400e, emissiveIntensity: 0.42, roughness: 0.4, side: THREE.DoubleSide,
      }),
      retinaDual1: new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8, emissive: 0x0369a1, emissiveIntensity: 0.35,
        transparent: true, opacity: 0.42, roughness: 0.25, side: THREE.DoubleSide,
      }),
      retinaDual2: new THREE.MeshPhysicalMaterial({
        color: 0x4ade80, emissive: 0x166534, emissiveIntensity: 0.35,
        transparent: true, opacity: 0.35, roughness: 0.25, side: THREE.DoubleSide,
      }),
      glassLens: new THREE.MeshPhysicalMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.46,
        roughness: 0.08,
        metalness: 0.05,
        reflectivity: 0.9,
        side: THREE.DoubleSide,
      }),
      corneaGlass: new THREE.MeshPhysicalMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.30,
        roughness: 0.06,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
      mirror: new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.16,
        roughness: 0.08,
        metalness: 0.92,
        side: THREE.DoubleSide,
      }),
      mirrorBox: new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.12,
        metalness: 0.88,
        side: THREE.DoubleSide,
      }),
      pigmentShield: new THREE.MeshStandardMaterial({
        color: 0x0f172a, roughness: 0.9, metalness: 0.1,
      }),
      chitin: new THREE.MeshStandardMaterial({
        color: 0x3f2e1f, roughness: 0.62, metalness: 0.18,
      }),
      clearZone: new THREE.MeshPhysicalMaterial({
        color: 0x93c5fd, transparent: true, opacity: 0.10, roughness: 0.1, side: THREE.DoubleSide,
      }),
    };
  }

  _setupBaseElements() {
    // Subtle optical axis reference line
    const axisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-4.5, 0, -0.08),
      new THREE.Vector3(3.0, 0, -0.08),
    ]);
    const axisLine = new THREE.Line(
      axisGeo,
      new THREE.LineDashedMaterial({ color: 0x334155, dashSize: 0.18, gapSize: 0.14 })
    );
    axisLine.computeLineDistances();
    this.scene.add(axisLine);

    // Light source glowing orbs (positioned dynamically in rebuild)
    this.srcOrbA = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 24, 20),
      new THREE.MeshBasicMaterial({ color: COLOR_A })
    );
    this.srcOrbB = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 24, 20),
      new THREE.MeshBasicMaterial({ color: COLOR_B })
    );
    // Soft halos
    const haloGeo = new THREE.SphereGeometry(0.27, 20, 16);
    this.srcOrbA.add(new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({ color: COLOR_A, transparent: true, opacity: 0.24 })));
    this.srcOrbB.add(new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({ color: COLOR_B, transparent: true, opacity: 0.24 })));
    this.scene.add(this.srcOrbA, this.srcOrbB);

  // Faint floor grid for 3D spatial grounding (kept very subtle so it never crowds rays)
    const grid = new THREE.GridHelper(16, 16, 0x162235, 0x0c1422);
    grid.position.y = -3.05;
    grid.material.transparent = true;
    grid.material.opacity = 0.28;
    grid.material.depthWrite = false;
    this.scene.add(grid);
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      const obj = group.children.pop();
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (obj.material.map && obj.isSprite) obj.material.map.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else if (!Object.values(this.mats).includes(obj.material)) obj.material.dispose();
      }
    }
  }

  setAnimal(animalId, defaults) {
    this.animalId = animalId;
    if (defaults) {
      this.params.aperture = defaults.aperture;
      this.params.separation = defaults.separation;
      this.params.focus = defaults.focus;
      this.params.rayCount = defaults.rays;
    }
    this.rebuild();
  }

  setParams(partial) {
    Object.assign(this.params, partial);
    if (partial.showLabels !== undefined) {
      this.labelGroup.visible = this.params.showLabels;
      if (Object.keys(partial).length === 1) return;
    }
    this.rebuild();
  }

  _fitDistanceForAspect(aspect) {
    // Pull camera smoothly back on portrait / narrow viewports so full scene breathes
    const scale = aspect < 1.38 ? Math.min(2.15, 1.38 / Math.max(aspect, 0.5)) : 1.0;
    return this.baseCamZ * scale;
  }

  resetCamera() {
    const z = this._fitDistanceForAspect(this.camera.aspect);
    this.camera.position.set(this.defaultTarget.x, 0.55, z);
    this.controls.target.copy(this.defaultTarget);
    this.controls.update();
  }

  _addLabel(text, x, y, z = 0.22, color = '#e2e8f0') {
    const sp = makeLabelSprite(text, color);
    sp.position.set(x, y, z);
    this.labelGroup.add(sp);
  }

  rebuild() {
    this._clearGroup(this.eyeGroup);
    this._clearGroup(this.rayGroup);
    this._clearGroup(this.labelGroup);

    const trace = traceEye(this.animalId, this.params);
    this.lastTrace = trace;

    // Position the two light sources (hide point orbs in parallel sunbeam mode)
    const isParallel = this.params.lightMode === 'parallel';
    const isDim = this.params.lightMode === 'dim';
    this.srcOrbA.visible = !isParallel;
    this.srcOrbB.visible = !isParallel;
    this.srcOrbA.position.set(-4.0, this.params.separation * 0.5, 0);
    this.srcOrbB.position.set(-4.0, -this.params.separation * 0.5, 0);
    this.srcOrbA.scale.setScalar(isDim ? 0.65 : 1.0);
    this.srcOrbB.scale.setScalar(isDim ? 0.65 : 1.0);

    // Build eye-specific 3D cutaway model
    switch (this.animalId) {
      case 'nautilus': this._buildNautilus(trace.geometry); break;
      case 'arkclam':  this._buildArkClam(trace.geometry); break;
      case 'octopus':  this._buildOctopus(trace.geometry); break;
      case 'human':    this._buildHuman(trace.geometry); break;
      case 'bee':      this._buildBee(trace.geometry); break;
      case 'moth':     this._buildMoth(trace.geometry); break;
      case 'scallop':  this._buildScallop(trace.geometry); break;
      case 'lobster':  this._buildLobster(trace.geometry); break;
    }

    this._buildRays(trace.rays);
    if (!isParallel) {
      this._addLabel('Source A', -4.0, this.params.separation * 0.5 + 0.58, 0.12, '#f9a8d4');
      this._addLabel('Source B', -4.0, -this.params.separation * 0.5 - 0.58, 0.12, '#bae6fd');
    } else {
      this._addLabel('Parallel Beams', -3.6, 1.55, 0.12, '#e2e8f0');
    }
    this.labelGroup.visible = this.params.showLabels;
  }

  _buildNautilus(g) {
    // Open back shell cutaway cup
    this.eyeGroup.add(makeCutawayArcShell(g.retCx, g.retR + 0.06, g.retR + 0.30, 0.0, 1.88, 28, this.mats.shellNautilus, 1.5));
    // Dark absorbing interior lining
    this.eyeGroup.add(makeCutawayArcShell(g.retCx, g.retR + 0.02, g.retR + 0.07, 0.0, 1.85, 24, this.mats.darkWall, 1.45));
    // Glowing curved retina
    this.eyeGroup.add(makeRetinaBand(g.retCx, g.retR, 0.98, 24, this.mats.retina, 1.25, true));

    // Curved cutaway pinhole diaphragm plate (fits cleanly inside shell curve at any 3D orbit angle)
    this.eyeGroup.add(makeIrisCollar(g.wallX, g.halfGap, 2.02, this.mats.shellNautilus));

    // Subtle glowing amber half-ring defining pinhole gap
    this.eyeGroup.add(makeIrisCollar(g.wallX, Math.max(0.01, g.halfGap - 0.025), g.halfGap + 0.03, new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide })));

    this._addLabel('Pinhole', g.wallX, 2.42, 0.1, '#fbbf24');
    this._addLabel('Retina', g.retCx + g.retR + 0.25, 1.88, 0.1, '#fbbf24');
  }

  _buildArkClam(g) {
    // Mantle base arch holding the radiating dark tubes
    this.eyeGroup.add(makeSectionArcBar(g.cx, 0, g.rInner - 0.25, g.rInner, Math.PI - g.fanHalf - 0.15, Math.PI + g.fanHalf + 0.15, 1.1, this.mats.octopusShell, 28));

    // Create opaque dark dividers between the 9 tubes
    for (let i = 0; i < g.tubes.length; i++) {
      const t = g.tubes[i];
      const next = g.tubes[i + 1];
      // Floor receptor glows teal when rays make it down this tube!
      const lit = g.activeTubes[i] > 0;
      const rMat = lit
        ? new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x0d9488, emissiveIntensity: 0.9 })
        : new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
      const receptor = makeSectionArcBar(g.cx, 0, g.rInner - 0.04, g.rInner + 0.08, t.theta - t.halfAng, t.theta + t.halfAng, 0.9, rMat, 6);
      this.eyeGroup.add(receptor);

      // Thick dark pigmented walls forming each side of the tube
      if (i === 0) {
        this.eyeGroup.add(makeSectionArcBar(g.cx, 0, g.rInner, g.rOuter, t.theta - t.halfAng - 0.12, t.theta - t.halfAng, 1.05, this.mats.darkWall, 4));
      }
      if (next) {
        this.eyeGroup.add(makeSectionArcBar(g.cx, 0, g.rInner, g.rOuter, t.theta + t.halfAng, next.theta - next.halfAng, 1.05, this.mats.darkWall, 4));
      } else {
        this.eyeGroup.add(makeSectionArcBar(g.cx, 0, g.rInner, g.rOuter, t.theta + t.halfAng, t.theta + t.halfAng + 0.12, 1.05, this.mats.darkWall, 4));
      }
    }

    this._addLabel('Shadow Tubes', 0.15, 2.48, 0.1, '#e2e8f0');
    this._addLabel('Receptors', 1.15, -2.28, 0.1, '#2dd4bf');
  }

  _buildOctopus(g) {
    // Cutaway scleral cup
    this.eyeGroup.add(makeCutawayArcShell(g.retCx, g.retR + 0.05, g.retR + 0.26, 0.0, 2.08, 28, this.mats.octopusShell, 1.55));
    // Glowing curved retina
    this.eyeGroup.add(makeRetinaBand(g.retCx, g.retR, 0.96, 26, this.mats.retina, 1.25, true));

    // Curved cutaway iris diaphragm ring (cleanly matches the circular scleral cup)
    this.eyeGroup.add(makeIrisCollar(g.pupilX, g.pupilHalf, 1.56, this.mats.iris));

    // Translucent spherical ball lens (strictly back half z <= 0 + crisp rim)
    const lensGeo = new THREE.SphereGeometry(g.lensR, 32, 24, Math.PI, Math.PI);
    const lensMesh = new THREE.Mesh(lensGeo, this.mats.glassLens);
    lensMesh.position.set(g.lensCx, 0, 0);
    this.eyeGroup.add(lensMesh);
    // Crisp cross-section lens rim ring
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(g.lensR, 0.025, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.75 })
    );
    rim.position.set(g.lensCx, 0, 0.0);
    this.eyeGroup.add(rim);

    // Ciliary slider rail hint below ball lens
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.04, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
    );
    rail.position.set(0, -1.08, -0.08);
    this.eyeGroup.add(rail);

    this._addLabel('Ball Lens', g.lensCx, g.lensR + 1.05, 0.15, '#7dd3fc');
    this._addLabel('Retina', g.retCx + g.retR + 0.25, 1.88, 0.1, '#fbbf24');
  }

  _buildHuman(g) {
    // Scleral globe cutaway
    this.eyeGroup.add(makeCutawayArcShell(g.globeCx, g.retR + 0.04, g.retR + 0.22, 0.0, 2.15, 32, this.mats.sclera, 1.48));
    // Golden retina lining
    this.eyeGroup.add(makeRetinaBand(g.globeCx, g.retR, 0.96, 28, this.mats.retina, 1.25, true));

    // Prominent curved cornea dome on front (strictly back half z <= 0)
    const cGeo = new THREE.LatheGeometry(
      (() => {
        const pts = [];
        for (let i = 0; i <= 18; i++) {
          const a = Math.PI - 0.96 + (i / 18) * 0.96;
          pts.push(new THREE.Vector2(Math.sin(a) * g.corneaR, Math.cos(a) * g.corneaR));
        }
        for (let i = 18; i >= 0; i--) {
          const a = Math.PI - 0.96 + (i / 18) * 0.96;
          pts.push(new THREE.Vector2(Math.sin(a) * (g.corneaR - 0.08), Math.cos(a) * (g.corneaR - 0.08)));
        }
        return pts;
      })(),
      28, Math.PI * 0.5, Math.PI
    );
    const cornea = new THREE.Mesh(cGeo, this.mats.corneaGlass);
    cornea.rotation.z = -Math.PI * 0.5;
    cornea.position.x = g.corneaCx;
    this.eyeGroup.add(cornea);

    // Curved cutaway iris diaphragm ring
    if (g.pupilHalf < 0.86) {
      this.eyeGroup.add(makeIrisCollar(g.irisX, g.pupilHalf, 0.90, this.mats.iris));
    }

    // Extruded biconvex deformable crystalline lens matching exact ray-tracer curvature
    const lensShape = new THREE.Shape();
    const steps = 16;
    const hMax = Math.min(g.lensHalfH, g.frontR * 0.92, g.backR * 0.92);
    for (let i = 0; i <= steps; i++) {
      const y = -hMax + (i / steps) * (hMax * 2);
      const x = g.frontCx - Math.sqrt(Math.max(0, g.frontR * g.frontR - y * y));
      if (i === 0) lensShape.moveTo(x, y);
      else lensShape.lineTo(x, y);
    }
    for (let i = steps; i >= 0; i--) {
      const y = -hMax + (i / steps) * (hMax * 2);
      const x = g.backCx + Math.sqrt(Math.max(0, g.backR * g.backR - y * y));
      lensShape.lineTo(x, y);
    }
    lensShape.closePath();
    const lensGeo = new THREE.ExtrudeGeometry(lensShape, { depth: 0.7, bevelEnabled: false });
    const lensMesh = new THREE.Mesh(lensGeo, this.mats.glassLens);
    lensMesh.position.z = -0.72;
    this.eyeGroup.add(lensMesh);

    // Highlight outline around cross-section of lens
    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(lensGeo, 25),
      new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.65 })
    );
    edge.position.z = -0.72;
    this.eyeGroup.add(edge);

    this._addLabel('Cornea', -1.25, 1.62, 0.12, '#e0f2fe');
    this._addLabel('Flexible Lens', g.lensX, -1.62, 0.12, '#7dd3fc');
    this._addLabel('Retina', g.globeCx + g.retR + 0.25, 1.82, 0.1, '#fbbf24');
  }

  _buildBee(g) {
    // Inner basement membrane / optic lobe backing
    this.eyeGroup.add(makeSectionArcBar(g.cx, 0, g.rInner - 0.16, g.rInner, Math.PI - g.fanHalf - 0.12, Math.PI + g.fanHalf + 0.12, 1.0, this.mats.chitin, 28));

    // Each ommatidium: convex facet lens + opaque pigment walls + glowing rhabdom
    for (let i = 0; i < g.facets.length; i++) {
      const f = g.facets[i];
      const lit = g.activeFacets[i] > 0;
      const fx = g.cx + Math.cos(f.theta) * g.rOuter;
      const fy = Math.sin(f.theta) * g.rOuter;

      // Tiny convex lens cap
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), this.mats.glassLens);
      cap.position.set(fx, fy, -0.45);
      cap.scale.set(0.75, 1.0, 2.2);
      cap.rotation.z = f.theta;
      this.eyeGroup.add(cap);

      // Pigment separator wall on edge
      const aWall = f.theta + f.halfAng;
      if (i < g.facets.length - 1) {
        this.eyeGroup.add(makeSectionArcBar(g.cx, 0, g.rInner, g.rOuter, aWall - 0.015, aWall + 0.015, 0.95, this.mats.pigmentShield, 2));
      }

      // Rhabdom receptor tip
      const rMat = lit
        ? new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.95 })
        : new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
      const rx = g.cx + Math.cos(f.theta) * g.rInner;
      const ry = Math.sin(f.theta) * g.rInner;
      const rh = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), rMat);
      rh.position.set(rx, ry, -0.2);
      this.eyeGroup.add(rh);
    }

    this._addLabel('Ommatidia', -0.25, 2.52, 0.1, '#7dd3fc');
    this._addLabel('Pigment Walls', 0.55, -2.52, 0.1, '#94a3b8');
    this._addLabel('Rhabdoms', 1.75, 1.82, 0.1, '#facc15');
  }

  _buildMoth(g) {
    // Wide transparent clear zone band
    this.eyeGroup.add(makeSectionArcBar(g.cx, 0, g.rRetina, g.rCone, Math.PI - g.fanHalf - 0.08, Math.PI + g.fanHalf + 0.08, 0.88, this.mats.clearZone, 28));
    // Curved superposition retina
    this.eyeGroup.add(makeSectionArcBar(g.cx, 0, g.rRetina - 0.12, g.rRetina + 0.04, Math.PI - g.fanHalf - 0.06, Math.PI + g.fanHalf + 0.06, 0.95, this.mats.retina, 26));

    // Facets & crystalline cones
    for (let i = 0; i < g.facets.length; i++) {
      const f = g.facets[i];
      const fx = g.cx + Math.cos(f.theta) * g.rOuter;
      const fy = Math.sin(f.theta) * g.rOuter;
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, g.rOuter - g.rCone, 6), this.mats.glassLens);
      const midR = (g.rOuter + g.rCone) * 0.5;
      cone.position.set(g.cx + Math.cos(f.theta) * midR, Math.sin(f.theta) * midR, -0.45);
      cone.rotation.z = f.theta - Math.PI * 0.5;
      this.eyeGroup.add(cone);

      // When LIGHT-adapted, slide pigment shields deep into the clear zone!
      if (!g.darkAdapted && i < g.facets.length - 1) {
        const aW = f.theta + f.halfAng;
        this.eyeGroup.add(makeSectionArcBar(g.cx, 0, g.rRetina + 0.18, g.rOuter, aW - 0.018, aW + 0.018, 0.92, this.mats.pigmentShield, 2));
      }

      // Outer facet dome
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), this.mats.corneaGlass);
      cap.position.set(fx, fy, -0.45);
      this.eyeGroup.add(cap);
    }

    this._addLabel('Corneal Cones', -0.35, 2.62, 0.1, '#7dd3fc');
    this._addLabel(g.darkAdapted ? 'Clear Zone (Open)' : 'Pigment Shields', 0.85, -2.42, 0.1, g.darkAdapted ? '#bae6fd' : '#f472b6');
    this._addLabel('Retina', 1.95, 1.55, 0.1, '#fbbf24');
  }

  _buildScallop(g) {
    // Iridescent blue scallop shell cup behind mirror
    this.eyeGroup.add(makeCutawayArcShell(g.mirrorCx, g.mirrorR + 0.06, g.mirrorR + 0.24, 0.0, 0.56, 26, this.mats.scallopShell, 1.55));
    // Concave multilayer argentea mirror!
    this.eyeGroup.add(makeCutawayArcShell(g.mirrorCx, g.mirrorR - 0.03, g.mirrorR + 0.05, 0.0, 0.54, 28, this.mats.mirror, 1.48));

    // Dual translucent retinas sitting IN FRONT of the mirror
    this.eyeGroup.add(makeRetinaBand(g.retCx, g.retDistalR, 0.85, 22, this.mats.retinaDual1, 1.25, true));
    this.eyeGroup.add(makeRetinaBand(g.retCx, g.retProximalR, 0.72, 22, this.mats.retinaDual2, 1.18, true));

    // Curved cutaway pupil rim matching scallop cup
    this.eyeGroup.add(makeIrisCollar(g.pupilX, g.pupilHalf, 1.48, this.mats.scallopShell));

    this._addLabel('Dual Retinas', 0.85, 1.98, 0.12, '#4ade80');
    this._addLabel('Argentea Mirror', g.mirrorVertexX + 0.05, -2.12, 0.12, '#7dd3fc');
    this._addLabel('Pupil', g.pupilX, 2.22, 0.1, '#e2e8f0');
  }

  _buildLobster(g) {
    // Wide clear zone & curved superposition retina
    this.eyeGroup.add(makeSectionArcBar(g.cx, 0, g.rRetina, g.rInner, Math.PI - g.fanHalf - 0.06, Math.PI + g.fanHalf + 0.06, 0.9, this.mats.clearZone, 28));
    this.eyeGroup.add(makeSectionArcBar(g.cx, 0, g.rRetina - 0.12, g.rRetina + 0.05, Math.PI - g.fanHalf - 0.08, Math.PI + g.fanHalf + 0.08, 0.98, this.mats.retina, 26));

    // Ring of square orthogonal mirror boxes (rendered as gleaming metallic 3D tubes!)
    for (let i = 0; i < g.boxes.length; i++) {
      const box = g.boxes[i];
      const midR = (g.rOuter + g.rInner) * 0.5;
      const w = g.rOuter * Math.tan(box.halfAng) * 1.92;
      const len = g.rOuter - g.rInner;

      // Upper and lower orthogonal mirror plates of each box
      const plateGeo = new THREE.BoxGeometry(len, 0.032, w);
      const bx = g.cx + Math.cos(box.theta) * midR;
      const by = Math.sin(box.theta) * midR;
      const grp = new THREE.Group();
      grp.position.set(bx, by, -0.45);
      grp.rotation.z = box.theta;

      const top = new THREE.Mesh(plateGeo, this.mats.mirrorBox); top.position.y = w * 0.5;
      const bot = new THREE.Mesh(plateGeo, this.mats.mirrorBox); bot.position.y = -w * 0.5;
      const back = new THREE.Mesh(new THREE.BoxGeometry(len, w, 0.032), this.mats.mirrorBox); back.position.z = -w * 0.5;
      grp.add(top, bot, back);
      this.eyeGroup.add(grp);
    }

    this._addLabel('Mirror Boxes', -0.35, 2.64, 0.1, '#e2e8f0');
    this._addLabel('Clear Zone', 0.92, -2.28, 0.1, '#bae6fd');
    this._addLabel('Retina', 1.95, 1.55, 0.1, '#fbbf24');
  }

  _buildRays(rays) {
    this.rayMeta = [];
    const hitDotsA = [];
    const hitDotsB = [];

    for (const ray of rays) {
      if (ray.blocked && !this.params.showBlocked) continue;
      if (ray.points.length < 2) continue;

      const zOff = ray.sourceIdx === 0 ? 0.02 : -0.02;
      const vpts = ray.points.map(([x, y]) => new THREE.Vector3(x, y, zOff));
      const geo = new THREE.BufferGeometry().setFromPoints(vpts);
      const color = ray.sourceIdx === 0 ? COLOR_A : COLOR_B;
      const isDim = this.params.lightMode === 'dim';
      const dimScale = isDim
        ? (this.animalId === 'moth' || this.animalId === 'lobster' ? 0.85 : 0.34)
        : 1.0;
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: (ray.blocked ? 0.20 : 0.78) * dimScale,
        blending: ray.blocked ? THREE.NormalBlending : THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.rayGroup.add(new THREE.Line(geo, mat));

      // Compute cumulative segment lengths for animated photon pulse travel
      if (!ray.blocked && ray.hitRetina) {
        const segLens = [];
        let total = 0;
        for (let i = 0; i < vpts.length - 1; i++) {
          const l = vpts[i].distanceTo(vpts[i + 1]);
          segLens.push(l);
          total += l;
        }
        this.rayMeta.push({
          pts: vpts,
          segLens,
          totalLen: total,
          color,
          phase: Math.random(),
        });

        if (ray.hitPos) {
          (ray.sourceIdx === 0 ? hitDotsA : hitDotsB).push(ray.hitPos);
        }
      }
    }

    // Glowing retina hit dots
    const dotGeo = new THREE.SphereGeometry(0.062, 10, 10);
    const makeDots = (arr, color) => {
      if (!arr.length) return;
      const m = new THREE.MeshBasicMaterial({ color });
      for (const [hx, hy] of arr) {
        const d = new THREE.Mesh(dotGeo, m);
        d.position.set(hx, hy, 0.04);
        this.rayGroup.add(d);
      }
    };
    makeDots(hitDotsA, COLOR_A);
    makeDots(hitDotsB, COLOR_B);
  }

  resize(w, h) {
    const aspect = w / Math.max(h, 1);
    const prevAspect = this.camera.aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    if ((!this._hasSized || Math.abs(aspect - prevAspect) > 0.04) && !this._userMoved) {
      const z = this._fitDistanceForAspect(aspect);
      this.camera.position.set(this.defaultTarget.x, 0.55, z);
    }
    this._hasSized = true;
  }

  update(dt) {
    this.time += dt;
    this.controls.update();

    if (!this.params.showPulses || this.rayMeta.length === 0) {
      this.pulses.count = 0;
      return;
    }

    const speed = 2.6;
    const count = Math.min(this.pulseMax, this.rayMeta.length);
    this.pulses.count = count;

    for (let i = 0; i < count; i++) {
      const rm = this.rayMeta[i];
      rm.phase = (rm.phase + (dt * speed) / Math.max(rm.totalLen, 0.5)) % 1.0;
      let target = rm.phase * rm.totalLen;
      let px = rm.pts[0].x;
      let py = rm.pts[0].y;
      let pz = rm.pts[0].z;

      for (let s = 0; s < rm.segLens.length; s++) {
        if (target <= rm.segLens[s] || s === rm.segLens.length - 1) {
          const f = rm.segLens[s] > 1e-5 ? target / rm.segLens[s] : 0;
          const a = rm.pts[s];
          const b = rm.pts[s + 1];
          px = a.x + (b.x - a.x) * f;
          py = a.y + (b.y - a.y) * f;
          pz = a.z + (b.z - a.z) * f;
          break;
        }
        target -= rm.segLens[s];
      }

      this.dummy.position.set(px, py, pz + 0.025);
      this.dummy.scale.setScalar(1.0);
      this.dummy.updateMatrix();
      this.pulses.setMatrixAt(i, this.dummy.matrix);
      this.tempColor.setHex(rm.color);
      this.pulses.setColorAt(i, this.tempColor);
    }

    this.pulses.instanceMatrix.needsUpdate = true;
    if (this.pulses.instanceColor) this.pulses.instanceColor.needsUpdate = true;
  }

  render(renderer) {
    renderer.render(this.scene, this.camera);
  }

  // Hit-test Source A / Source B orbs for direct 3D dragging
  hitTestSource(clientX, clientY, domElement) {
    if (this.params.lightMode === 'parallel') return false;
    const rect = domElement.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hits = this.raycaster.intersectObjects([this.srcOrbA, this.srcOrbB], false);
    return hits.length > 0;
  }

  dragSourceTo(clientX, clientY, domElement) {
    const rect = domElement.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    if (this.raycaster.ray.intersectPlane(this.dragPlane, this.dragPoint)) {
      const sep = Math.max(0.10, Math.min(1.40, Math.abs(this.dragPoint.y) * 2));
      this.params.separation = sep;
      this.rebuild();
      return sep;
    }
    return null;
  }

  dispose() {
    this.controls.dispose();
  }
}

// Draw 1D retinal irradiance curve for Source A, Source B, and Total
export function drawRetinaGraph(canvas, profile) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  if (!profile) return;
  const { a, b, peak } = profile;
  const n = a.length;
  const padB = 6;
  const plotH = h - 14;

  // Baseline grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h - padB);
  ctx.lineTo(w, h - padB);
  ctx.stroke();

  const drawCurve = (arr, color, fillAlpha = 0, lw = 1.6) => {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * w;
      const v = arr[i] / peak;
      const y = h - padB - v * plotH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.stroke();
    if (fillAlpha > 0) {
      ctx.lineTo(w, h - padB);
      ctx.lineTo(0, h - padB);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.globalAlpha = fillAlpha;
      ctx.fill();
      ctx.globalAlpha = 1.0;
    }
  };

  const total = new Float32Array(n);
  for (let i = 0; i < n; i++) total[i] = a[i] + b[i];

  drawCurve(total, '#fbbf24', 0.10, 1.3);
  drawCurve(a, '#f472b6', 0.16, 1.9);
  drawCurve(b, '#7dd3fc', 0.16, 1.9);
}
