import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

// 3D Particle-Motion & Tympanal "Hearing" Simulator:
// - Vibrating acoustic source on left emitting animated near-field wavefront rings
// - Volumetric instanced particle cloud driven by 1/r^2 near-field displacement
// - 4 distinct animated 3D mechanical sensors on right:
//     * Crayfish sensory hair (Gaussian bandpass around 200 Hz, bw 120 Hz)
//     * Octopus statocyst + statolith (2nd-order ODE damped oscillator, best ~1-100 Hz)
//     * Bee antenna / Johnston's organ (resonant flagellum around 300 Hz, Q = 3)
//     * Moth tympanal membrane (ultrasound sensitive up to 300 kHz!)

export const SENSOR_INFO = {
  hair: {
    name: 'Crayfish Sensory Hair',
    desc: 'Hydrodynamic mechanosensory hairs on body, chelae & antennae bend with water particle velocity. Best sensitivity below 150–300 Hz with Gaussian-like bandpass tuning.',
    threshold: 0.30,
  },
  statolith: {
    name: 'Octopus Statocyst',
    desc: 'A dense statolith crystal rests inside a fluid-filled spherical chamber lined with hair cells, acting as a 2nd-order damped accelerometer tuned to low frequencies (~1–100 Hz).',
    threshold: 0.30,
  },
  bee: {
    name: 'Bee Antenna (Johnston’s Organ)',
    desc: 'The honeybee antenna flagellum resonates to near-field air particle velocity right around the 250–300 Hz waggle-dance frequency (resonance Q ≈ 3).',
    threshold: 0.30,
  },
  moth: {
    name: 'Moth Tympanal Membrane',
    desc: 'Unlike particle-motion sensors, moths evolved thin tympanal ears tuned to ultrasonic pressure waves. The Greater wax moth detects up to ~300 kHz to evade bat echolocation.',
    threshold: 0.30,
  },
};

export function hairResponse(freq, amp) {
  const best = 200;
  const bw = 120;
  const g = Math.exp(-((freq - best) ** 2) / (2 * bw * bw));
  return g * amp;
}

export function statolithResponse(freq, amp) {
  // Low-pass / resonant accelerometer response best around 1–100 Hz
  const f0 = 38;
  const bw = 62;
  const lowShelf = freq < f0 ? 1.0 - 0.12 * ((f0 - freq) / f0) : Math.exp(-((freq - f0) ** 2) / (2 * bw * bw));
  return Math.max(0, lowShelf) * amp * 1.15;
}

export function beeAntennaResponse(freq, amp) {
  const res = 300;
  const Q = 3.0;
  const detune = (freq - res) / (res / (2 * Q));
  const gain = 1.0 / Math.sqrt(1.0 + detune * detune);
  return gain * amp;
}

export function mothTympanalResponse(freq, amp) {
  // Broad ultrasonic sensitivity centered around 80–160 kHz (log-space Gaussian)
  if (freq < 2000) return 0.03 * amp;
  const lf = Math.log10(freq);
  const best = Math.log10(110000);
  const bw = 0.48;
  const g = Math.exp(-((lf - best) ** 2) / (2 * bw * bw));
  return g * amp * 1.1;
}

export function evalSensorResponse(sensor, freq, amp) {
  switch (sensor) {
    case 'hair':      return hairResponse(freq, amp);
    case 'statolith': return statolithResponse(freq, amp);
    case 'bee':       return beeAntennaResponse(freq, amp);
    case 'moth':      return mothTympanalResponse(freq, amp);
    default:          return 0;
  }
}

export class HearingScene {
  constructor(domElement) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060a10);
    this.scene.fog = new THREE.FogExp2(0x060a10, 0.045);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
    this.baseCamZ = 12.2;
    this.camera.position.set(0.0, 2.1, this.baseCamZ);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.target.set(0, 0, 0);
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 26;

    this.sensorMode = 'hair';
    this.freq = 100;
    this.amp = 0.65;
    this.time = 0;
    this.detected = false;
    this.response = 0;

    // 2nd-order ODE state for visual statolith wobble
    this.statoX = 0;
    this.statoV = 0;

    this._setupLights();
    this._buildSource();
    this._buildParticles();
    this._buildSensors();

    // Subtle floor reference grid (low opacity so sensor stays crisp)
    const grid = new THREE.GridHelper(18, 18, 0x162235, 0x0c1422);
    grid.position.y = -2.85;
    grid.material.transparent = true;
    grid.material.opacity = 0.28;
    grid.material.depthWrite = false;
    this.scene.add(grid);

    // Optional Web Audio tone generator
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
    const rim = new THREE.PointLight(0x7dd3fc, 2.4, 18);
    rim.position.set(-4, 2, 4);
    this.scene.add(rim);
    this.sensorLight = new THREE.PointLight(0x4ade80, 0.0, 10);
    this.sensorLight.position.set(2.9, 0.5, 1.8);
    this.scene.add(this.sensorLight);
  }

  _buildSource() {
    this.srcPos = new THREE.Vector3(-3.3, 0, 0);
    const geo = new THREE.SphereGeometry(0.56, 36, 28);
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
      const rGeo = new THREE.RingGeometry(0.85, 0.92, 48);
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xf472b6,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.position.copy(this.srcPos);
      ring.rotation.y = Math.PI * 0.5;
      ring.userData.phase = i / 4;
      this.scene.add(ring);
      this.rings.push(ring);
    }
  }

  _buildParticles() {
    const count = 260;
    this.particleBase = [];
    const geo = new THREE.SphereGeometry(0.055, 8, 8);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.72,
    });
    this.particles = new THREE.InstancedMesh(geo, mat, count);
    this.dummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      // Arrange particles in a 3D cloud between source and sensor
      const x = -2.2 + Math.random() * 4.7;
      const r = 0.25 + Math.random() * 1.95;
      const a = Math.random() * Math.PI * 2;
      const y = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      this.particleBase.push(new THREE.Vector3(x, y, z));
    }
    this.scene.add(this.particles);
  }

  _buildSensors() {
    this.sensorPos = new THREE.Vector3(2.9, 0, 0);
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
    // Tiny secondary plumes along shaft
    for (let i = 0; i < 6; i++) {
      const py = 0.55 + i * 0.35;
      const barb = new THREE.Mesh(
        new THREE.BoxGeometry(0.45 - i * 0.05, 0.025, 0.025),
        new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
      );
      barb.position.y = py;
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
        metalness: 0.0,
        side: THREE.DoubleSide,
      })
    );
    shell.rotation.y = -Math.PI * 0.22;
    this.statoGroup.add(shell);

    const liningRing = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.06, 12, 48), this.activeMat);
    liningRing.rotation.y = Math.PI * 0.5;
    this.statoGroup.add(liningRing);

    // Dense calcium crystal statolith suspended inside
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

    // Tiny receptor hair spikes pointing inward
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const spike = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.04, 0.35, 8),
        this.activeMat
      );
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

    // 4. Moth tympanal membrane
    this.mothGroup = new THREE.Group();
    const frame = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.16, 16, 48),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.35 })
    );
    frame.rotation.y = Math.PI * 0.5;
    this.mothGroup.add(frame);

    const statusHalo = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.055, 12, 48), this.activeMat);
    statusHalo.rotation.y = Math.PI * 0.5;
    this.mothGroup.add(statusHalo);

    this.drumGeo = new THREE.CircleGeometry(1.12, 36);
    this.drumMat = new THREE.MeshStandardMaterial({
      color: 0xa78bfa,
      emissive: 0x3b0764,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.68,
      roughness: 0.15,
      side: THREE.DoubleSide,
    });
    this.drumMesh = new THREE.Mesh(this.drumGeo, this.drumMat);
    this.drumMesh.rotation.y = Math.PI * 0.5;
    this.mothGroup.add(this.drumMesh);
    this.sensorRoot.add(this.mothGroup);

    this.setSensor(this.sensorMode);
  }

  setSensor(mode) {
    this.sensorMode = mode;
    this.hairGroup.visible = mode === 'hair';
    this.statoGroup.visible = mode === 'statolith';
    this.beeGroup.visible = mode === 'bee';
    this.mothGroup.visible = mode === 'moth';
  }

  setParams({ freq, amp }) {
    if (freq !== undefined) this.freq = freq;
    if (amp !== undefined) this.amp = amp;
    if (this.audioOn && this.osc && this.audioCtx) {
      // Map ultrasound > 18 kHz down gracefully so the user can hear a representative pitch
      const audible = this.freq > 18000 ? 1800 + Math.log10(this.freq / 18000) * 1800 : Math.max(30, this.freq);
      this.osc.frequency.setTargetAtTime(audible, this.audioCtx.currentTime, 0.03);
      this.gainNode.gain.setTargetAtTime(Math.min(0.16, this.amp * 0.08), this.audioCtx.currentTime, 0.03);
    }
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
      this.setParams({ freq: this.freq, amp: this.amp });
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
    const scale = aspect < 1.35 ? Math.min(2.1, 1.35 / Math.max(aspect, 0.5)) : 1.0;
    this.camera.position.z = this.baseCamZ * scale;
  }

  update(dt) {
    this.time += dt;
    this.controls.update();

    // Compute perceptual visual oscillation speed from log-frequency
    const visOmega = 2.0 + Math.log10(Math.max(this.freq, 5)) * 5.2;
    const wave = Math.sin(this.time * visOmega);

    // Source vibration scale
    const s = 1.0 + wave * Math.min(0.28, this.amp * 0.16);
    this.srcMesh.scale.setScalar(s);
    this.srcMat.emissiveIntensity = 0.45 + Math.max(0, wave) * this.amp * 0.5;

    // Expanding wavefront rings
    for (const r of this.rings) {
      r.userData.phase = (r.userData.phase + dt * (0.35 + visOmega * 0.025)) % 1.0;
      const p = r.userData.phase;
      r.position.x = this.srcPos.x + p * 6.8;
      r.scale.setScalar(0.55 + p * 1.9);
      r.material.opacity = (1.0 - p) * (0.18 + Math.min(0.35, this.amp * 0.25));
    }

    // 3D particle-velocity field with 1/r^2 near-field decay
    const n = this.particleBase.length;
    for (let i = 0; i < n; i++) {
      const b = this.particleBase[i];
      const dx = b.x - this.srcPos.x;
      const dy = b.y - this.srcPos.y;
      const dz = b.z - this.srcPos.z;
      const d = Math.hypot(dx, dy, dz) + 0.01;
      const ph = Math.sin(this.time * visOmega - d * 1.65);
      const decay = 1.0 / (0.35 + d * d * 0.18);
      const disp = ph * this.amp * 0.42 * decay;
      this.dummy.position.set(
        b.x + (dx / d) * disp,
        b.y + (dy / d) * disp,
        b.z + (dz / d) * disp
      );
      this.dummy.scale.setScalar(0.8 + 0.35 * Math.abs(disp));
      this.dummy.updateMatrix();
      this.particles.setMatrixAt(i, this.dummy.matrix);
    }
    this.particles.instanceMatrix.needsUpdate = true;

    // Evaluate sensor response & threshold
    this.response = evalSensorResponse(this.sensorMode, this.freq, this.amp);
    const thresh = SENSOR_INFO[this.sensorMode].threshold;
    this.detected = this.response >= thresh;

    const targetCol = this.detected ? 0x4ade80 : 0x64748b;
    const targetEmi = this.detected ? 0x16a34a : 0x0f172a;
    this.activeMat.color.setHex(targetCol);
    this.activeMat.emissive.setHex(targetEmi);
    this.activeMat.emissiveIntensity = this.detected ? 0.65 + Math.min(0.6, this.response) : 0.25;
    this.sensorLight.intensity = this.detected ? Math.min(3.5, this.response * 3.0) : 0.0;

    // Animate active sensor mechanically
    const mag = Math.min(1.0, this.response);
    if (this.sensorMode === 'hair') {
      this.hairPivot.rotation.z = -wave * (0.04 + mag * 0.42);
    } else if (this.sensorMode === 'statolith') {
      // 2nd-order damped oscillator: x'' = accel - (b/m)*v - (k/m)*x
      const k = 32.0;
      const c = 4.6;
      const drive = wave * mag * 14.0;
      const accel = drive - c * this.statoV - k * this.statoX;
      const subDt = Math.min(dt, 0.033);
      this.statoV += accel * subDt;
      this.statoX += this.statoV * subDt;
      this.statolith.position.x = Math.max(-0.55, Math.min(0.55, this.statoX));
      this.statolith.position.y = Math.sin(this.time * visOmega * 0.5) * mag * 0.14;
    } else if (this.sensorMode === 'bee') {
      this.beePivot.rotation.z = wave * (0.03 + mag * 0.34);
    } else if (this.sensorMode === 'moth') {
      this.drumMesh.position.x = wave * (0.02 + mag * 0.22);
      this.drumMat.emissive.setHex(this.detected ? 0x16a34a : 0x3b0764);
      this.drumMat.emissiveIntensity = this.detected ? 0.7 : 0.2;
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
export function drawTuningCanvas(canvas, activeSensor, currentFreq, amp) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const fMin = Math.log10(5);
  const fMax = Math.log10(300000);
  const padB = 16;
  const padT = 8;
  const plotH = h - padB - padT;

  // Threshold dashed line
  const thY = h - padB - Math.min(1, 0.30 / 1.4) * plotH;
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
    { id: 'moth', color: '#a78bfa' },
  ];

  for (const s of specs) {
    const isSel = s.id === activeSensor;
    ctx.strokeStyle = s.color;
    ctx.globalAlpha = isSel ? 1.0 : 0.28;
    ctx.lineWidth = isSel ? 2.2 : 1.1;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const f = 10 ** (fMin + (x / w) * (fMax - fMin));
      const val = evalSensorResponse(s.id, f, Math.max(0.65, amp));
      const y = h - padB - Math.min(1.0, val / 1.4) * plotH;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1.0;

  // Current frequency vertical marker
  const cx = ((Math.log10(Math.max(5, Math.min(300000, currentFreq))) - fMin) / (fMax - fMin)) * w;
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, padT);
  ctx.lineTo(cx, h - padB);
  ctx.stroke();

  // Log axis tick labels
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
