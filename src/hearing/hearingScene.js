import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

// Upgraded 3D Particle-Motion & Tympanal Hearing Simulator:
// - Unified physics: analytical 2nd-order oscillator for Octopus statocyst matches
//   its tuning curve AND drives real phase-lagged 3D deflection + oscilloscope!
// - Source Distance slider (1.5..6.8): demonstrates 1/r^2 near-field particle
//   motion decay vs 1/r far-field pressure wave decay.
// - Source Angle slider (-90..+90 deg): demonstrates directional cosine vector
//   sensitivity on Crayfish sensory hair & Bee antenna.
// - Wave Mode: Auto (by sensor) | Particle Motion (1/r^2) | Pressure Wave (1/r)
// - 4 Bio-Acoustic Stimulus Presets (both 3D animation + synthesized Web Audio):
//     * Predator Thump (~38 Hz underwater pulse)
//     * Ripple Burst (~200 Hz water tail-flick bursts)
//     * Waggle Dance (~275 Hz honeybee wing bursts)
//     * Bat Chirp (120 kHz -> 40 kHz FM ultrasonic sweep)
// - Custom radial standing-wave GLSL shader on Moth tympanal drum membrane!
// - Directional particle streaks oriented radially from the vibrating source.
// - Live dual-trace oscilloscope (Stimulus vs Sensor deflection + phase lag).

export const SENSOR_INFO = {
  hair: {
    name: 'Crayfish Sensory Hair',
    wave: 'particle',
    desc: 'Dual-innervated mechanosensory hairs bend with water particle velocity (1/r² near-field). Gaussian bandpass centered near 200 Hz with directional cosine sensitivity.',
    threshold: 0.28,
  },
  statolith: {
    name: 'Octopus Statocyst',
    wave: 'particle',
    desc: 'A dense statolith crystal sits inside a fluid chamber acting as a 2nd-order damped accelerometer (f₀ ≈ 38 Hz, ζ ≈ 0.65). Detects low-frequency kinetic acceleration with real phase lag.',
    threshold: 0.28,
  },
  bee: {
    name: 'Bee Antenna (Johnston’s Organ)',
    wave: 'particle',
    desc: 'The antenna flagellum resonates to near-field air particle velocity right around the 250–300 Hz waggle-dance frequency (resonance Q ≈ 3, directional pivot).',
    threshold: 0.28,
  },
  moth: {
    name: 'Moth Tympanal Membrane',
    wave: 'pressure',
    desc: 'Thin tympanal eardrum driven by far-field pressure waves (1/r decay). Greater wax moth detects up to ~300 kHz — try the Bat Chirp FM sweep preset!',
    threshold: 0.28,
  },
  human: {
    name: 'Human Ear (Cochlea)',
    wave: 'pressure',
    desc: 'Pressure-wave hearing (20 Hz – 20 kHz) via eardrum, ossicles, and spiral cochlea. Different frequencies excite distinct spots along the tonotopic spiral (low = apex, high = base).',
    threshold: 0.26,
  },
};

export const STIMULUS_PRESETS = {
  manual: { label: 'Manual', freq: 100, amp: 0.65 },
  thump:  { label: 'Predator Thump', freq: 38, amp: 1.05 },
  ripple: { label: 'Ripple Burst', freq: 200, amp: 0.95 },
  waggle: { label: 'Waggle Dance', freq: 275, amp: 0.90 },
  speech: { label: 'Human Speech', freq: 1100, amp: 0.92 },
  bat:    { label: 'Bat Chirp', freq: 95000, amp: 1.05 },
};

// Analytical 2nd-order damped accelerometer magnitude & phase for Octopus statocyst
function statolithTransfer(freq) {
  const f0 = 38;
  const zeta = 0.65;
  const r = Math.max(0.01, freq / f0);
  const denom = Math.sqrt((1 - r * r) ** 2 + (2 * zeta * r) ** 2);
  // Phase lag in radians [0..PI]
  const phase = Math.atan2(2 * zeta * r, 1 - r * r);
  // Accelerometer gain normalized so low-freq response sits cleanly around ~0.95..1.15
  const mag = Math.min(1.25, 1.0 / denom);
  return { mag, phase };
}

export function hairResponse(freq, amp) {
  const best = 200;
  const bw = 120;
  return Math.exp(-((freq - best) ** 2) / (2 * bw * bw)) * amp;
}

export function statolithResponse(freq, amp) {
  return statolithTransfer(freq).mag * amp;
}

export function beeAntennaResponse(freq, amp) {
  const res = 300;
  const Q = 3.0;
  const detune = (freq - res) / (res / (2 * Q));
  return (1.0 / Math.sqrt(1.0 + detune * detune)) * amp;
}

export function mothTympanalResponse(freq, amp) {
  if (freq < 2000) return 0.03 * amp;
  const lf = Math.log10(freq);
  const best = Math.log10(110000);
  const bw = 0.48;
  return Math.exp(-((lf - best) ** 2) / (2 * bw * bw)) * amp * 1.1;
}

export function humanEarResponse(freq, amp) {
  // Smooth log-frequency audiogram covering 20 Hz – 20 kHz, peaking around 2–4 kHz speech band
  if (freq < 16 || freq > 22000) return 0.02 * amp;
  const lf = Math.log10(freq);
  const best = Math.log10(2600);
  const bw = lf < best ? 0.95 : 0.48;
  return Math.exp(-((lf - best) ** 2) / (2 * bw * bw)) * amp * 1.05;
}

export function evalSensorResponse(sensor, freq, amp, distance = 5.6, angleDeg = 0, waveMode = 'auto') {
  const effectiveWave = waveMode === 'auto' ? SENSOR_INFO[sensor].wave : waveMode;
  const normD = Math.max(1.2, distance) / 5.6;
  const distGain = effectiveWave === 'particle'
    ? Math.min(2.2, 1.0 / (normD * normD))
    : Math.min(1.7, 1.0 / normD);

  const angRad = (angleDeg * Math.PI) / 180;
  const dirGain = (sensor === 'hair' || sensor === 'bee')
    ? 0.25 + 0.75 * Math.abs(Math.cos(angRad))
    : 1.0;

  let base = 0;
  switch (sensor) {
    case 'hair':      base = hairResponse(freq, amp); break;
    case 'statolith': base = statolithResponse(freq, amp); break;
    case 'bee':       base = beeAntennaResponse(freq, amp); break;
    case 'moth':      base = mothTympanalResponse(freq, amp); break;
    case 'human':     base = humanEarResponse(freq, amp); break;
  }
  return base * distGain * dirGain;
}

// Radial standing-wave GLSL shader for Moth tympanal membrane
const DRUM_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uAmp;
  uniform float uFreqNorm;
  varying float vDisp;
  varying float vRad;
  void main() {
    vec2 p = uv * 2.0 - 1.0;
    float r = length(p);
    vRad = r;
    float mode = 2.6 + uFreqNorm * 5.2;
    float env = max(0.0, 1.0 - r * r);
    float disp = env * cos(r * mode) * sin(uTime) * uAmp * 0.34;
    vDisp = disp;
    vec3 pos = position + vec3(0.0, 0.0, disp);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const DRUM_FRAG = /* glsl */ `
  uniform float uDetected;
  varying float vDisp;
  varying float vRad;
  void main() {
    vec3 baseCol = mix(vec3(0.45, 0.28, 0.85), vec3(0.22, 0.90, 0.48), uDetected);
    vec3 waveCol = baseCol + vec3(0.35, 0.42, 0.50) * abs(vDisp) * 4.5;
    float rim = smoothstep(0.98, 0.88, vRad);
    float ring = smoothstep(0.05, 0.0, abs(fract(vRad * 4.0) - 0.5)) * 0.14;
    gl_FragColor = vec4((waveCol + ring) * mix(0.4, 1.0, rim), 0.82);
  }
`;

export class HearingScene {
  constructor(domElement) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060a10);
    this.scene.fog = new THREE.FogExp2(0x060a10, 0.04);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
    this.baseCamZ = 12.6;
    this.camera.position.set(0.0, 2.3, this.baseCamZ);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.target.set(0, 0, 0);
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 28;

    this.sensorMode = 'hair';
    this.freq = 100;
    this.liveFreq = 100; // dynamic freq during FM bat chirp!
    this.amp = 0.65;
    this.distance = 5.6;
    this.angleDeg = 0;
    this.waveMode = 'auto';
    this.preset = 'manual';

    this.time = 0;
    this.detected = false;
    this.response = 0;

    // Rolling oscilloscope buffers (120 samples)
    this.scopeLen = 120;
    this.scopeStim = new Float32Array(this.scopeLen);
    this.scopeResp = new Float32Array(this.scopeLen);
    this.scopeIdx = 0;

    this._setupLights();
    this._buildSource();
    this._buildParticles();
    this._buildSensors();

    // Subtle floor reference grid
    const grid = new THREE.GridHelper(18, 18, 0x162235, 0x0c1422);
    grid.position.y = -2.85;
    grid.material.transparent = true;
    grid.material.opacity = 0.25;
    grid.material.depthWrite = false;
    this.scene.add(grid);

    // Optional Web Audio
    this.audioCtx = null;
    this.osc = null;
    this.gainNode = null;
    this.audioOn = false;
  }

  _setupLights() {
    this.scene.add(new THREE.AmbientLight(0x94a3b8, 0.65));
    const key = new THREE.DirectionalLight(0xe2e8f0, 1.3);
    key.position.set(5, 7, 6);
    this.scene.add(key);
    const rim = new THREE.PointLight(0x7dd3fc, 2.2, 20);
    rim.position.set(-4, 2, 4);
    this.scene.add(rim);
    this.sensorLight = new THREE.PointLight(0x4ade80, 0.0, 10);
    this.sensorLight.position.set(2.8, 0.5, 1.8);
    this.scene.add(this.sensorLight);
  }

  _buildSource() {
    this.sensorPos = new THREE.Vector3(2.8, 0, 0);
    this.srcPos = new THREE.Vector3(-2.8, 0, 0);

    const geo = new THREE.SphereGeometry(0.50, 32, 24);
    this.srcMat = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: 0xbe185d,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.2,
    });
    this.srcMesh = new THREE.Mesh(geo, this.srcMat);
    this.srcMesh.position.copy(this.srcPos);
    this.scene.add(this.srcMesh);

    // Expanding wavefront rings
    this.rings = [];
    for (let i = 0; i < 4; i++) {
      const rGeo = new THREE.RingGeometry(0.75, 0.82, 48);
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xf472b6,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.userData.phase = i / 4;
      this.scene.add(ring);
      this.rings.push(ring);
    }

    this._updateSourcePosition();
  }

  _updateSourcePosition() {
    const rad = (this.angleDeg * Math.PI) / 180;
    this.srcPos.set(
      this.sensorPos.x - Math.cos(rad) * this.distance,
      0,
      Math.sin(rad) * this.distance
    );
    this.srcMesh.position.copy(this.srcPos);
  }

  _buildParticles() {
    const count = 210;
    this.particleBase = [];
    // Directional slender capsule streaks pointing radially from source
    const geo = new THREE.CapsuleGeometry(0.032, 0.14, 4, 8);
    geo.rotateZ(Math.PI * 0.5); // align length along local +X
    const mat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.72,
    });
    this.particles = new THREE.InstancedMesh(geo, mat, count);
    this.dummy = new THREE.Object3D();
    this.xAxis = new THREE.Vector3(1, 0, 0);
    this.tmpDir = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
      const x = -2.4 + Math.random() * 4.8;
      const r = 0.28 + Math.random() * 2.0;
      const a = Math.random() * Math.PI * 2;
      this.particleBase.push(new THREE.Vector3(x, Math.sin(a) * r, Math.cos(a) * r));
    }
    this.scene.add(this.particles);
  }

  _buildSensors() {
    this.sensorRoot = new THREE.Group();
    this.sensorRoot.position.copy(this.sensorPos);
    this.scene.add(this.sensorRoot);

    this.activeMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      emissive: 0x0f172a,
      emissiveIntensity: 0.4,
      roughness: 0.3,
      metalness: 0.25,
    });

    // 1. Crayfish sensory hair
    this.hairGroup = new THREE.Group();
    const socket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.85, 0.42, 28),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.2 })
    );
    socket.position.y = -1.35;
    this.hairGroup.add(socket);

    this.hairRing = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.08, 12, 32), this.activeMat);
    this.hairRing.rotation.x = Math.PI * 0.5;
    this.hairRing.position.y = -1.14;
    this.hairGroup.add(this.hairRing);

    this.hairPivot = new THREE.Group();
    this.hairPivot.position.y = -1.15;
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.14, 2.75, 16),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 })
    );
    shaft.position.y = 1.375;
    this.hairPivot.add(shaft);
    for (let i = 0; i < 6; i++) {
      const barb = new THREE.Mesh(
        new THREE.BoxGeometry(0.45 - i * 0.05, 0.025, 0.025),
        new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
      );
      barb.position.y = 0.55 + i * 0.35;
      this.hairPivot.add(barb);
    }
    this.hairGroup.add(this.hairPivot);
    this.sensorRoot.add(this.hairGroup);

    // 2. Octopus statocyst + statolith
    this.statoGroup = new THREE.Group();
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(1.38, 36, 28, 0, Math.PI * 1.45),
      new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        roughness: 0.12,
        side: THREE.DoubleSide,
      })
    );
    shell.rotation.y = -Math.PI * 0.22;
    this.statoGroup.add(shell);

    const liningRing = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.06, 12, 48), this.activeMat);
    liningRing.rotation.y = Math.PI * 0.5;
    this.statoGroup.add(liningRing);

    this.statolith = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.44, 1),
      new THREE.MeshStandardMaterial({
        color: 0xfde68a,
        emissive: 0x78350f,
        emissiveIntensity: 0.25,
        roughness: 0.32,
        metalness: 0.35,
      })
    );
    this.statoGroup.add(this.statolith);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.04, 0.35, 8), this.activeMat);
      spike.position.set(Math.cos(a) * 1.18, Math.sin(a) * 1.18, 0);
      spike.rotation.z = a + Math.PI * 0.5;
      this.statoGroup.add(spike);
    }
    this.sensorRoot.add(this.statoGroup);

    // 3. Bee antenna + Johnston's organ
    this.beeGroup = new THREE.Group();
    const pedicel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.54, 0.85, 24),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.42, metalness: 0.2 })
    );
    pedicel.position.y = -1.25;
    this.beeGroup.add(pedicel);

    this.johnstonRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.09, 12, 32), this.activeMat);
    this.johnstonRing.rotation.x = Math.PI * 0.5;
    this.johnstonRing.position.y = -0.82;
    this.beeGroup.add(this.johnstonRing);

    this.beePivot = new THREE.Group();
    this.beePivot.position.y = -0.85;
    for (let seg = 0; seg < 7; seg++) {
      const sMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14 - seg * 0.012, 0.16 - seg * 0.012, 0.34, 16),
        new THREE.MeshStandardMaterial({ color: seg % 2 === 0 ? 0x1e293b : 0x334155, roughness: 0.5 })
      );
      sMesh.position.y = 0.22 + seg * 0.35;
      this.beePivot.add(sMesh);
    }
    this.beeGroup.add(this.beePivot);
    this.sensorRoot.add(this.beeGroup);

    // 4. Moth tympanal membrane with radial standing-wave GLSL shader!
    this.mothGroup = new THREE.Group();
    const frame = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.15, 16, 48),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.35 })
    );
    frame.rotation.y = Math.PI * 0.5;
    this.mothGroup.add(frame);

    const statusHalo = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.055, 12, 48), this.activeMat);
    statusHalo.rotation.y = Math.PI * 0.5;
    this.mothGroup.add(statusHalo);

    this.drumMat = new THREE.ShaderMaterial({
      vertexShader: DRUM_VERT,
      fragmentShader: DRUM_FRAG,
      transparent: true,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uAmp: { value: 0.5 },
        uFreqNorm: { value: 0.5 },
        uDetected: { value: 0.0 },
      },
    });
    this.drumMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.26, 2.26, 36, 36), this.drumMat);
    this.drumMesh.rotation.y = Math.PI * 0.5;
    this.mothGroup.add(this.drumMesh);
    this.sensorRoot.add(this.mothGroup);

    // 5. Human Ear / Tonotopic Spiral Cochlea (20 Hz – 20 kHz pressure wave!)
    this.humanGroup = new THREE.Group();
    this.cochleaNodes = [];
    const spiralPts = [];
    const nodeCount = 26;
    for (let i = 0; i < nodeCount; i++) {
      const t = i / (nodeCount - 1);
      const ang = t * Math.PI * 4.4;
      const rad = 1.38 * (1 - t * 0.74);
      const x = Math.cos(ang) * rad;
      const y = Math.sin(ang) * rad;
      spiralPts.push(new THREE.Vector3(x, y, t * 0.42 - 0.21));
      const nMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        emissive: 0x0f172a,
        emissiveIntensity: 0.35,
        roughness: 0.35,
      });
      const nMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11 - t * 0.035, 12, 10), nMat);
      nMesh.position.set(x, y, t * 0.42 - 0.21);
      this.humanGroup.add(nMesh);
      this.cochleaNodes.push({ mesh: nMesh, mat: nMat, t }); // t=0 base (20 kHz), t=1 apex (20 Hz)
    }
    const curve = new THREE.CatmullRomCurve3(spiralPts);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 64, 0.14, 12, false),
      new THREE.MeshPhysicalMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.22,
        roughness: 0.2,
      })
    );
    this.humanGroup.add(tube);
    this.humanGroup.rotation.y = -0.35;
    this.sensorRoot.add(this.humanGroup);

    this.setSensor(this.sensorMode);
  }

  setSensor(mode) {
    this.sensorMode = mode;
    this.hairGroup.visible = mode === 'hair';
    this.statoGroup.visible = mode === 'statolith';
    this.beeGroup.visible = mode === 'bee';
    this.mothGroup.visible = mode === 'moth';
    this.humanGroup.visible = mode === 'human';
  }

  setParams({ freq, amp, distance, angleDeg, waveMode, preset }) {
    if (freq !== undefined) this.freq = freq;
    if (amp !== undefined) this.amp = amp;
    if (distance !== undefined) {
      this.distance = distance;
      this._updateSourcePosition();
    }
    if (angleDeg !== undefined) {
      this.angleDeg = angleDeg;
      this._updateSourcePosition();
    }
    if (waveMode !== undefined) this.waveMode = waveMode;
    if (preset !== undefined) this.preset = preset;
  }

  toggleAudio() {
    if (!this.audioOn) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.audioCtx = new AC();
      this.osc = this.audioCtx.createOscillator();
      this.gainNode = this.audioCtx.createGain();
      this.osc.type = 'sine';
      this.osc.connect(this.gainNode);
      this.gainNode.connect(this.audioCtx.destination);
      this.gainNode.gain.value = 0;
      this.osc.start();
      this.audioOn = true;
    } else {
      this.audioOn = false;
      if (this.osc) {
        this.osc.stop();
        this.osc.disconnect();
        this.osc = null;
      }
      if (this.audioCtx) {
        this.audioCtx.close();
        this.audioCtx = null;
      }
    }
    return this.audioOn;
  }

  stopAudio() {
    if (this.audioOn) this.toggleAudio();
  }

  resize(w, h) {
    const aspect = w / Math.max(h, 1);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const scale = aspect < 1.35 ? Math.min(2.15, 1.35 / Math.max(aspect, 0.5)) : 1.0;
    this.camera.position.z = this.baseCamZ * scale;
  }

  // Compute instantaneous bio-acoustic envelope & dynamic frequency for presets
  _evalStimulus(t) {
    let f = this.freq;
    let env = 1.0;
    if (this.preset === 'thump') {
      const cyc = (t * 1.1) % 1.0;
      env = cyc < 0.35 ? Math.sin((cyc / 0.35) * Math.PI) : 0.08;
      f = 38;
    } else if (this.preset === 'ripple') {
      const cyc = (t * 2.2) % 1.0;
      env = cyc < 0.42 ? Math.sin((cyc / 0.42) * Math.PI) : 0.04;
      f = 200;
    } else if (this.preset === 'waggle') {
      const cyc = (t * 3.8) % 1.0;
      env = cyc < 0.55 ? 0.25 + 0.75 * Math.sin((cyc / 0.55) * Math.PI) : 0.08;
      f = 275;
    } else if (this.preset === 'speech') {
      const cyc = (t * 1.8) % 1.0;
      env = 0.25 + 0.75 * Math.abs(Math.sin(t * 5.4));
      f = 400 + 1800 * (0.5 + 0.5 * Math.sin(cyc * Math.PI * 2));
    } else if (this.preset === 'bat') {
      const cyc = (t * 2.6) % 1.0;
      // Realistic FM bat echolocation sweep 120 kHz → 40 kHz!
      f = cyc < 0.28 ? 120000 - (cyc / 0.28) * 80000 : 40000;
      env = cyc < 0.28 ? Math.sin((cyc / 0.28) * Math.PI) : 0.02;
    }
    return { f, env };
  }

  update(dt) {
    this.time += dt;
    this.controls.update();

    const { f, env } = this._evalStimulus(this.time);
    this.liveFreq = f;
    const effAmp = this.amp * env;

    // Visual wave speed scaled smoothly in log space
    const visOmega = 2.6 + Math.log10(Math.max(f, 5)) * 5.0;
    const wave = Math.sin(this.time * visOmega);
    const stimSample = wave * effAmp;

    // Update optional Web Audio synthesizer
    if (this.audioOn && this.osc && this.audioCtx) {
      const audible = f > 18000
        ? 1600 + ((f - 18000) / 282000) * 3400
        : Math.max(30, f);
      this.osc.frequency.setTargetAtTime(audible, this.audioCtx.currentTime, 0.02);
      this.gainNode.gain.setTargetAtTime(Math.min(0.16, effAmp * 0.09), this.audioCtx.currentTime, 0.02);
    }

    // Effective wave propagation mode (particle 1/r^2 vs pressure 1/r)
    const effWave = this.waveMode === 'auto' ? SENSOR_INFO[this.sensorMode].wave : this.waveMode;
    this.particles.material.color.setHex(effWave === 'particle' ? 0x7dd3fc : 0xa78bfa);

    // Source vibration scale
    const s = 1.0 + stimSample * Math.min(0.32, 0.20);
    this.srcMesh.scale.setScalar(s);
    this.srcMat.emissiveIntensity = 0.35 + Math.max(0, stimSample) * 0.9;

    // Expanding wavefront rings oriented from source toward sensor
    const dirToSensor = new THREE.Vector3().subVectors(this.sensorPos, this.srcPos).normalize();
    const qRing = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dirToSensor);
    for (const r of this.rings) {
      r.userData.phase = (r.userData.phase + dt * (0.35 + visOmega * 0.025)) % 1.0;
      const p = r.userData.phase;
      r.position.copy(this.srcPos).addScaledVector(dirToSensor, p * (this.distance + 1.2));
      r.quaternion.copy(qRing);
      r.scale.setScalar(0.5 + p * 2.1);
      r.material.color.setHex(effWave === 'particle' ? 0xf472b6 : 0xa78bfa);
      r.material.opacity = (1.0 - p) * (0.12 + Math.min(0.4, effAmp * 0.32));
    }

    // Directional particle streaks oriented radially from source
    const n = this.particleBase.length;
    for (let i = 0; i < n; i++) {
      const b = this.particleBase[i];
      this.tmpDir.subVectors(b, this.srcPos);
      const d = Math.max(0.4, this.tmpDir.length());
      this.tmpDir.divideScalar(d);
      const ph = Math.sin(this.time * visOmega - d * 1.55);
      const decay = effWave === 'particle'
        ? 1.0 / (0.32 + d * d * 0.20)
        : 1.0 / (0.65 + d * 0.42);
      const disp = ph * effAmp * 0.44 * decay;

      this.dummy.position.set(
        b.x + this.tmpDir.x * disp,
        b.y + this.tmpDir.y * disp,
        b.z + this.tmpDir.z * disp
      );
      this.dummy.quaternion.setFromUnitVectors(this.xAxis, this.tmpDir);
      const stretch = 0.65 + Math.min(1.6, Math.abs(disp) * 2.4);
      this.dummy.scale.set(stretch, 1.0, 1.0);
      this.dummy.updateMatrix();
      this.particles.setMatrixAt(i, this.dummy.matrix);
    }
    this.particles.instanceMatrix.needsUpdate = true;

    // Unified sensor response & phase lag
    this.response = evalSensorResponse(this.sensorMode, f, effAmp, this.distance, this.angleDeg, this.waveMode);
    const thresh = SENSOR_INFO[this.sensorMode].threshold;
    this.detected = this.response >= thresh;

    let phaseLag = 0.25;
    if (this.sensorMode === 'statolith') phaseLag = statolithTransfer(f).phase;
    else if (this.sensorMode === 'bee') phaseLag = Math.atan2(f - 300, 100) + Math.PI * 0.5;
    else if (this.sensorMode === 'moth') phaseLag = 0.15;

    const respSample = Math.sin(this.time * visOmega - phaseLag) * this.response;

    // Record into oscilloscope ring buffer
    this.scopeStim[this.scopeIdx] = stimSample;
    this.scopeResp[this.scopeIdx] = respSample;
    this.scopeIdx = (this.scopeIdx + 1) % this.scopeLen;

    // Color & glow active sensor
    this.activeMat.color.setHex(this.detected ? 0x4ade80 : 0x64748b);
    this.activeMat.emissive.setHex(this.detected ? 0x16a34a : 0x0f172a);
    this.activeMat.emissiveIntensity = this.detected ? 0.6 + Math.min(0.6, this.response) : 0.25;
    this.sensorLight.intensity = this.detected ? Math.min(3.5, this.response * 3.0) : 0.0;

    // Mechanically drive active 3D sensor using the SAME unified response wave!
    const clampedResp = Math.max(-1.0, Math.min(1.0, respSample));
    if (this.sensorMode === 'hair') {
      this.hairPivot.rotation.z = -clampedResp * 0.48;
    } else if (this.sensorMode === 'statolith') {
      this.statolith.position.x = clampedResp * 0.56;
      this.statolith.position.y = Math.sin(this.time * visOmega * 0.5) * Math.abs(clampedResp) * 0.12;
    } else if (this.sensorMode === 'bee') {
      this.beePivot.rotation.z = clampedResp * 0.40;
    } else if (this.sensorMode === 'moth') {
      this.drumMat.uniforms.uTime.value = this.time * visOmega;
      this.drumMat.uniforms.uAmp.value = Math.min(1.2, this.response);
      this.drumMat.uniforms.uFreqNorm.value = Math.max(0, Math.min(1, (Math.log10(Math.max(f, 5)) - 0.7) / 4.7));
      this.drumMat.uniforms.uDetected.value = this.detected ? 1.0 : 0.0;
    } else if (this.sensorMode === 'human') {
      // Tonotopic mapping: 20 kHz = base (t=0) → 20 Hz = apex (t=1)
      const lf = Math.max(Math.log10(20), Math.min(Math.log10(20000), Math.log10(Math.max(f, 1))));
      const targetT = 1.0 - (lf - Math.log10(20)) / (Math.log10(20000) - Math.log10(20));
      for (const nd of this.cochleaNodes) {
        const match = Math.exp(-((nd.t - targetT) ** 2) / 0.016) * (this.detected ? 1.0 : 0.15);
        const s = 1.0 + match * 0.65 * Math.abs(respSample);
        nd.mesh.scale.setScalar(s);
        nd.mat.color.setHex(match > 0.35 ? 0x4ade80 : 0x334155);
        nd.mat.emissive.setHex(match > 0.35 ? 0x16a34a : 0x0f172a);
        nd.mat.emissiveIntensity = 0.25 + match * 1.1;
      }
    }
  }

  render(renderer) {
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.stopAudio();
    this.controls.dispose();
  }
}

// Draw logarithmic frequency tuning curves for all 4 sensors (5 Hz – 300 kHz)
export function drawTuningCanvas(canvas, activeSensor, currentFreq, amp, distance = 5.6, angleDeg = 0, waveMode = 'auto') {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const fMin = Math.log10(5);
  const fMax = Math.log10(300000);
  const padB = 16;
  const padT = 8;
  const plotH = h - padB - padT;

  const thY = h - padB - Math.min(1, 0.28 / 1.5) * plotH;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(0, thY);
  ctx.lineTo(w, thY);
  ctx.stroke();
  ctx.setLineDash([]);

  const specs = [
    { id: 'statolith', color: '#38bdf8' },
    { id: 'hair', color: '#f472b6' },
    { id: 'bee', color: '#facc15' },
    { id: 'human', color: '#fb923c' },
    { id: 'moth', color: '#a78bfa' },
  ];

  for (const s of specs) {
    const isSel = s.id === activeSensor;
    ctx.strokeStyle = s.color;
    ctx.globalAlpha = isSel ? 1.0 : 0.26;
    ctx.lineWidth = isSel ? 2.2 : 1.1;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const f = 10 ** (fMin + (x / w) * (fMax - fMin));
      const val = evalSensorResponse(s.id, f, Math.max(0.65, amp), distance, angleDeg, waveMode);
      const y = h - padB - Math.min(1.0, val / 1.5) * plotH;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1.0;

  const cx = ((Math.log10(Math.max(5, Math.min(300000, currentFreq))) - fMin) / (fMax - fMin)) * w;
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, padT);
  ctx.lineTo(cx, h - padB);
  ctx.stroke();

  ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
  ctx.font = '9px JetBrains Mono, monospace';
  const ticks = [
    { f: 10, lbl: '10' },
    { f: 100, lbl: '100' },
    { f: 1000, lbl: '1k' },
    { f: 10000, lbl: '10k' },
    { f: 100000, lbl: '100k' },
  ];
  for (const tk of ticks) {
    const tx = ((Math.log10(tk.f) - fMin) / (fMax - fMin)) * w;
    ctx.fillText(tk.lbl, Math.max(2, Math.min(w - 22, tx - 8)), h - 4);
  }
}

// Draw live dual-trace oscilloscope (Stimulus vs Sensor Deflection)
export function drawOscilloscopeCanvas(canvas, stimArr, respArr, headIdx, detected) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const mid = h * 0.5;
  const scale = h * 0.34;
  const n = stimArr.length;

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, mid);
  ctx.lineTo(w, mid);
  ctx.stroke();

  const drawTrace = (arr, color, lw) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const idx = (headIdx + i) % n;
      const x = (i / (n - 1)) * w;
      const y = mid - Math.max(-1.25, Math.min(1.25, arr[idx])) * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  drawTrace(stimArr, 'rgba(244, 114, 182, 0.72)', 1.4);
  drawTrace(respArr, detected ? '#4ade80' : '#7dd3fc', 2.0);
}
