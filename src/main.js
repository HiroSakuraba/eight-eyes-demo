import './style.css';
import * as THREE from 'three';
import { ANIMALS, ANIMAL_MAP } from './data/animals.js';
import { EyeScene, drawRetinaGraph } from './optics/eyeScene.js';
import { VisionPreview, drawSpectrumCanvas } from './vision/visionPreview.js';
import {
  HearingScene,
  SENSOR_INFO,
  STIMULUS_PRESETS,
  drawTuningCanvas,
  drawOscilloscopeCanvas,
} from './hearing/hearingScene.js';

// ---------- Shared Renderer ----------
const canvas = document.getElementById('main-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

// ---------- Sub-Scenes ----------
const eyeScene = new EyeScene(canvas);
const visionPreview = new VisionPreview();
const hearingScene = new HearingScene(canvas);

// ---------- App State ----------
let currentMode = 'optics'; // 'optics' | 'vision' | 'hearing'
let currentAnimalId = 'nautilus';
let currentLeftAnimalId = 'human';
let currentSceneId = 0;
let draggingSplit = false;

// Helper: log mapping for frequency slider (0..1000 → 5 Hz .. 300,000 Hz)
const LOG_MIN = Math.log10(5);
const LOG_MAX = Math.log10(300000);
const sliderToFreq = (v) => 10 ** (LOG_MIN + (v / 1000) * (LOG_MAX - LOG_MIN));
const freqToSlider = (f) => Math.round(((Math.log10(Math.max(5, Math.min(300000, f))) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * 1000);
const formatFreq = (f) => (f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 0 : 1)} kHz` : `${Math.round(f)} Hz`);

// ---------- DOM References ----------
const el = {
  animalList: document.getElementById('animal-list'),
  modeTabs: document.querySelectorAll('.mode-tab'),
  badgePrinciple: document.getElementById('badge-principle'),
  badgeAnimal: document.getElementById('badge-animal'),
  viewportHint: document.getElementById('viewport-hint'),

  // Docked Graphs / Overlays
  retinaInset: document.getElementById('retina-inset'),
  retinaGraph: document.getElementById('retina-graph'),
  sepStatus: document.getElementById('sep-status'),
  visionLabels: document.getElementById('vision-labels'),
  vlabelLeft: document.getElementById('vlabel-left'),
  vlabelRight: document.getElementById('vlabel-right'),
  visionLegend: document.getElementById('vision-legend'),
  visionCffTag: document.getElementById('vision-cff-tag'),
  spectrumCanvas: document.getElementById('spectrum-canvas'),
  visionNote: document.getElementById('vision-note'),
  hearingInset: document.getElementById('hearing-inset'),
  tuningCanvas: document.getElementById('tuning-canvas'),
  scopeCanvas: document.getElementById('scope-canvas'),
  hearingStatus: document.getElementById('hearing-status'),

  // Animal info
  infoPrincipleLabel: document.getElementById('info-principle-label'),
  infoTitle: document.getElementById('info-title'),
  infoDesc: document.getElementById('info-desc'),
  infoHistory: document.getElementById('info-history'),
  specCff: document.getElementById('spec-cff'),
  specLight: document.getElementById('spec-light'),
  specSound: document.getElementById('spec-sound'),

  // Control sections
  ctrlOptics: document.getElementById('controls-optics'),
  ctrlVision: document.getElementById('controls-vision'),
  ctrlHearing: document.getElementById('controls-hearing'),

  // Optics inputs
  lblAperture: document.getElementById('lbl-aperture'),
  slAperture: document.getElementById('sl-aperture'),
  valAperture: document.getElementById('val-aperture'),
  slSeparation: document.getElementById('sl-separation'),
  valSeparation: document.getElementById('val-separation'),
  ctrlFocus: document.getElementById('ctrl-focus'),
  lblFocus: document.getElementById('lbl-focus'),
  slFocus: document.getElementById('sl-focus'),
  valFocus: document.getElementById('val-focus'),
  slRays: document.getElementById('sl-rays'),
  valRays: document.getElementById('val-rays'),
  chkPulses: document.getElementById('chk-pulses'),
  chkBlocked: document.getElementById('chk-blocked'),
  chkLabels: document.getElementById('chk-labels'),
  rowAdapt: document.getElementById('row-adapt'),
  chkDarkAdapt: document.getElementById('chk-dark-adapt'),
  btnResetCam: document.getElementById('btn-reset-cam'),
  opticsKeypoints: document.getElementById('optics-keypoints'),

  // Vision inputs
  scenePills: document.querySelectorAll('#scene-pills .pill'),
  selCompare: document.getElementById('sel-compare'),
  ctrlComparePick: document.getElementById('ctrl-compare-pick'),
  slStrobe: document.getElementById('sl-strobe'),
  valStrobe: document.getElementById('val-strobe'),
  strobeHint: document.getElementById('strobe-hint'),
  slLight: document.getElementById('sl-light'),
  valLight: document.getElementById('val-light'),
  slSplit: document.getElementById('sl-split'),
  valSplit: document.getElementById('val-split'),
  slVisionFocus: document.getElementById('sl-vision-focus'),
  valVisionFocus: document.getElementById('val-vision-focus'),
  chkCompare: document.getElementById('chk-compare'),
  chkPolarize: document.getElementById('chk-polarize'),
  rowScallopRetina: document.getElementById('row-scallop-retina'),
  chkScallopDistal: document.getElementById('chk-scallop-distal'),
  chkInvert: document.getElementById('chk-invert'),

  // Hearing inputs
  sensorPills: document.querySelectorAll('#sensor-pills .pill'),
  stimPresets: document.querySelectorAll('#stim-presets .btn-chip'),
  slFreq: document.getElementById('sl-freq'),
  valFreq: document.getElementById('val-freq'),
  slAmp: document.getElementById('sl-amp'),
  valAmp: document.getElementById('val-amp'),
  slDist: document.getElementById('sl-dist'),
  valDist: document.getElementById('val-dist'),
  slAngle: document.getElementById('sl-angle'),
  valAngle: document.getElementById('val-angle'),
  selWave: document.getElementById('sel-wave'),
  btnAudio: document.getElementById('btn-audio'),
  hearResp: document.getElementById('hear-resp'),
  hearState: document.getElementById('hear-state'),
  hearingDesc: document.getElementById('hearing-desc'),
};

// ---------- Populate Animal Rail & Compare Picker ----------
for (const animal of ANIMALS) {
  const btn = document.createElement('button');
  btn.className = 'animal-btn';
  btn.dataset.id = animal.id;
  btn.innerHTML = `
    <div class="animal-btn-top">
      <span class="animal-name">${animal.name}</span>
      <span class="animal-tag">${animal.tag}</span>
    </div>
    <div class="animal-mech">${animal.shortMech}</div>
  `;
  btn.addEventListener('click', () => selectAnimal(animal.id));
  el.animalList.appendChild(btn);

  const opt = document.createElement('option');
  opt.value = animal.id;
  opt.textContent = `${animal.name} (${animal.tag})`;
  if (animal.id === currentLeftAnimalId) opt.selected = true;
  el.selCompare.appendChild(opt);
}

// ---------- Mode Switching ----------
function setMode(mode) {
  currentMode = mode;
  if (mode !== 'hearing') hearingScene.stopAudio();
  el.btnAudio.classList.remove('active');
  el.btnAudio.textContent = '♪ Play Demo Tone';

  el.modeTabs.forEach((t) => {
    const active = t.dataset.mode === mode;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', String(active));
  });

  eyeScene.controls.enabled = mode === 'optics';
  hearingScene.controls.enabled = mode === 'hearing';
  canvas.style.cursor = mode === 'vision' ? 'ew-resize' : 'grab';

  el.ctrlOptics.classList.toggle('hidden', mode !== 'optics');
  el.ctrlVision.classList.toggle('hidden', mode !== 'vision');
  el.ctrlHearing.classList.toggle('hidden', mode !== 'hearing');

  el.retinaInset.classList.toggle('hidden', mode !== 'optics');
  el.visionLabels.classList.toggle('hidden', mode !== 'vision' || !el.chkCompare.checked);
  el.visionLegend.classList.toggle('hidden', mode !== 'vision');
  el.hearingInset.classList.toggle('hidden', mode !== 'hearing');

  if (mode === 'optics') {
    el.viewportHint.textContent = 'Drag to orbit · Scroll to zoom';
    updateBadge(ANIMAL_MAP[currentAnimalId]);
  } else if (mode === 'vision') {
    el.viewportHint.textContent = 'Drag divider on canvas to compare eyes';
    updateVisionUI();
    updateBadge(ANIMAL_MAP[currentAnimalId]);
  } else {
    el.viewportHint.textContent = 'Drag to orbit 3D sensor · Try bio-acoustic presets';
    el.badgePrinciple.textContent = 'Acoustic Sensing';
    el.badgeAnimal.textContent = SENSOR_INFO[hearingScene.sensorMode].name;
    updateHearingUI();
  }
}

el.modeTabs.forEach((t) => t.addEventListener('click', () => setMode(t.dataset.mode)));

// ---------- Animal Selection ----------
function updateBadge(animal) {
  el.badgePrinciple.textContent = currentMode === 'vision' ? 'Animal Vision' : animal.tag;
  el.badgeAnimal.textContent = animal.name;
}

function selectAnimal(id) {
  currentAnimalId = id;
  const animal = ANIMAL_MAP[id];

  document.querySelectorAll('.animal-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.id === id);
  });

  el.infoPrincipleLabel.textContent = animal.principle.toUpperCase();
  el.infoTitle.textContent = animal.name;
  el.infoDesc.textContent = animal.description;
  if (animal.history) {
    el.infoHistory.textContent = animal.history;
    el.infoHistory.classList.remove('hidden');
  } else {
    el.infoHistory.classList.add('hidden');
  }

  el.specCff.textContent = animal.sensory.cff;
  el.specLight.textContent = animal.sensory.light;
  el.specSound.textContent = animal.sensory.sound;

  // Optics defaults & controls
  const d = animal.opticsDefaults;
  el.lblAperture.textContent = d.apertureLabel;
  el.slAperture.value = d.aperture;
  el.valAperture.textContent = d.aperture.toFixed(2);
  el.slSeparation.value = d.separation;
  el.valSeparation.textContent = d.separation.toFixed(2);
  el.ctrlFocus.classList.toggle('hidden', !d.showFocus);
  if (d.showFocus) {
    el.lblFocus.textContent = d.focusLabel || 'Focus';
    el.slFocus.value = d.focus;
    el.valFocus.textContent = d.focus.toFixed(2);
  }
  el.slRays.value = d.rays;
  el.valRays.textContent = d.rays;
  el.rowAdapt.classList.toggle('hidden', !d.showAdapt);
  el.chkDarkAdapt.checked = true;

  el.opticsKeypoints.innerHTML = animal.keyPoints.map((k) => `<div class="key-point">${k}</div>`).join('');

  eyeScene.setAnimal(id, { ...d, darkAdapted: true });
  refreshRetinaGraph();

  // Vision preview update
  el.rowScallopRetina.classList.toggle('hidden', id !== 'scallop');
  visionPreview.setAnimal(animal);
  updateVisionUI();

  // Sync hearing sensor nicely with selected animal
  setSensor(animal.sensory.defaultSensor);

  if (currentMode !== 'hearing') updateBadge(animal);
}

function refreshRetinaGraph() {
  const trace = eyeScene.lastTrace;
  if (!trace || !trace.profile) return;
  drawRetinaGraph(el.retinaGraph, trace.profile);
  if (trace.profile.resolvable) {
    el.sepStatus.textContent = 'Separated';
    el.sepStatus.style.color = '#4ade80';
  } else {
    el.sepStatus.textContent = 'Overlapping';
    el.sepStatus.style.color = '#fbbf24';
  }
}

// ---------- Optics Controls Wiring ----------
el.slAperture.addEventListener('input', () => {
  const v = +el.slAperture.value;
  el.valAperture.textContent = v.toFixed(2);
  eyeScene.setParams({ aperture: v });
  refreshRetinaGraph();
});
el.slSeparation.addEventListener('input', () => {
  const v = +el.slSeparation.value;
  el.valSeparation.textContent = v.toFixed(2);
  eyeScene.setParams({ separation: v });
  refreshRetinaGraph();
});
el.slFocus.addEventListener('input', () => {
  const v = +el.slFocus.value;
  el.valFocus.textContent = v.toFixed(2);
  eyeScene.setParams({ focus: v });
  refreshRetinaGraph();
});
el.slRays.addEventListener('input', () => {
  const v = +el.slRays.value;
  el.valRays.textContent = v;
  eyeScene.setParams({ rayCount: v });
  refreshRetinaGraph();
});
el.chkPulses.addEventListener('change', () => eyeScene.setParams({ showPulses: el.chkPulses.checked }));
el.chkBlocked.addEventListener('change', () => eyeScene.setParams({ showBlocked: el.chkBlocked.checked }));
el.chkLabels.addEventListener('change', () => eyeScene.setParams({ showLabels: el.chkLabels.checked }));
el.chkDarkAdapt.addEventListener('change', () => {
  eyeScene.setParams({ darkAdapted: el.chkDarkAdapt.checked });
  refreshRetinaGraph();
});
el.btnResetCam.addEventListener('click', () => {
  eyeScene._userMoved = false;
  eyeScene.resetCamera();
});

// Auto-fade drag hint + interactive Vision split drag directly on canvas!
function updateSplitFromPointer(clientX) {
  const rect = canvas.getBoundingClientRect();
  const frac = Math.max(0.02, Math.min(0.98, (clientX - rect.left) / Math.max(rect.width, 1)));
  const pct = Math.round(frac * 100);
  el.slSplit.value = pct;
  el.valSplit.textContent = `${pct}%`;
  visionPreview.setParams({ split: frac });
}

canvas.addEventListener('pointerdown', (e) => {
  el.viewportHint.classList.add('faded');
  eyeScene._userMoved = true;
  if (currentMode === 'vision' && el.chkCompare.checked) {
    draggingSplit = true;
    canvas.setPointerCapture(e.pointerId);
    updateSplitFromPointer(e.clientX);
  }
}, { passive: true });

canvas.addEventListener('pointermove', (e) => {
  if (draggingSplit && currentMode === 'vision') {
    updateSplitFromPointer(e.clientX);
  }
});

canvas.addEventListener('pointerup', (e) => {
  if (draggingSplit) {
    draggingSplit = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  }
});
canvas.addEventListener('pointercancel', () => { draggingSplit = false; });

// ---------- Vision Controls Wiring ----------
function updateVisionUI() {
  const animal = ANIMAL_MAP[currentAnimalId];
  const leftAnimal = ANIMAL_MAP[currentLeftAnimalId];
  const strobe = +el.slStrobe.value;
  const cff = animal.sensory.cffHz;

  el.valStrobe.textContent = `${strobe} Hz`;
  el.vlabelLeft.textContent = leftAnimal.name;
  el.vlabelRight.textContent = animal.name;
  el.visionCffTag.textContent = animal.sensory.cffKnown ? `CFF ≈ ${cff} Hz` : 'CFF est.';
  el.visionNote.textContent = animal.sensory.visionNote;

  if (strobe >= cff) {
    el.strobeHint.textContent = `≥ ${cff} Hz CFF → fused steady light`;
    el.strobeHint.style.color = '#fbbf24';
  } else {
    el.strobeHint.textContent = `< ${cff} Hz CFF → distinct flicker visible`;
    el.strobeHint.style.color = '#4ade80';
  }

  el.ctrlComparePick.classList.toggle('hidden', !el.chkCompare.checked);
  el.visionLabels.classList.toggle('hidden', currentMode !== 'vision' || !el.chkCompare.checked);
  drawSpectrumCanvas(el.spectrumCanvas, animal);

  visionPreview.setLeftAnimal(leftAnimal);
  visionPreview.setParams({
    scene: currentSceneId,
    strobeHz: strobe,
    light: +el.slLight.value,
    split: +el.slSplit.value / 100,
    focus: +el.slVisionFocus.value,
    compare: el.chkCompare.checked,
    polarize: el.chkPolarize.checked,
    scallopRetina: currentAnimalId === 'scallop' && el.chkScallopDistal.checked,
    invert: el.chkInvert.checked,
  });
}

el.scenePills.forEach((p) => {
  p.addEventListener('click', () => {
    currentSceneId = +p.dataset.scene;
    el.scenePills.forEach((b) => b.classList.toggle('active', b === p));
    updateVisionUI();
  });
});

el.selCompare.addEventListener('change', () => {
  currentLeftAnimalId = el.selCompare.value;
  updateVisionUI();
});
el.slStrobe.addEventListener('input', updateVisionUI);
el.slLight.addEventListener('input', () => {
  el.valLight.textContent = (+el.slLight.value).toFixed(2);
  updateVisionUI();
});
el.slSplit.addEventListener('input', () => {
  el.valSplit.textContent = `${el.slSplit.value}%`;
  updateVisionUI();
});
el.slVisionFocus.addEventListener('input', () => {
  el.valVisionFocus.textContent = (+el.slVisionFocus.value).toFixed(2);
  updateVisionUI();
});
el.chkCompare.addEventListener('change', updateVisionUI);
el.chkPolarize.addEventListener('change', updateVisionUI);
el.chkScallopDistal.addEventListener('change', updateVisionUI);
el.chkInvert.addEventListener('change', updateVisionUI);

// ---------- Hearing Controls Wiring ----------
function setSensor(sensorId) {
  hearingScene.setSensor(sensorId);
  el.sensorPills.forEach((p) => p.classList.toggle('active', p.dataset.sensor === sensorId));
  el.hearingDesc.textContent = SENSOR_INFO[sensorId].desc;
  if (currentMode === 'hearing') {
    el.badgeAnimal.textContent = SENSOR_INFO[sensorId].name;
  }
  updateHearingUI();
}

function updateHearingUI() {
  const freq = sliderToFreq(+el.slFreq.value);
  const amp = +el.slAmp.value;
  const distance = +el.slDist.value;
  const angleDeg = +el.slAngle.value;
  const waveMode = el.selWave.value;

  el.valFreq.textContent = formatFreq(freq);
  el.valAmp.textContent = amp.toFixed(2);
  el.valDist.textContent = distance.toFixed(1);
  el.valAngle.textContent = `${angleDeg}°`;

  hearingScene.setParams({ freq, amp, distance, angleDeg, waveMode });
  drawTuningCanvas(el.tuningCanvas, hearingScene.sensorMode, freq, amp, distance, angleDeg, waveMode);
}

el.sensorPills.forEach((p) => p.addEventListener('click', () => setSensor(p.dataset.sensor)));

el.stimPresets.forEach((chip) => {
  chip.addEventListener('click', () => {
    const presetKey = chip.dataset.preset;
    el.stimPresets.forEach((c) => c.classList.toggle('active', c === chip));
    const pr = STIMULUS_PRESETS[presetKey];
    hearingScene.setParams({ preset: presetKey });
    if (presetKey !== 'manual') {
      el.slFreq.value = freqToSlider(pr.freq);
      el.slAmp.value = pr.amp;
      if (presetKey === 'thump') setSensor('statolith');
      else if (presetKey === 'ripple') setSensor('hair');
      else if (presetKey === 'waggle') setSensor('bee');
      else if (presetKey === 'bat') setSensor('moth');
    }
    updateHearingUI();
  });
});

// Moving freq slider manually exits preset mode cleanly
el.slFreq.addEventListener('input', () => {
  hearingScene.setParams({ preset: 'manual' });
  el.stimPresets.forEach((c) => c.classList.toggle('active', c.dataset.preset === 'manual'));
  updateHearingUI();
});
el.slAmp.addEventListener('input', updateHearingUI);
el.slDist.addEventListener('input', updateHearingUI);
el.slAngle.addEventListener('input', updateHearingUI);
el.selWave.addEventListener('change', updateHearingUI);

el.btnAudio.addEventListener('click', () => {
  const on = hearingScene.toggleAudio();
  el.btnAudio.classList.toggle('active', on);
  el.btnAudio.textContent = on ? '■ Stop Demo Tone' : '♪ Play Demo Tone';
});

// ---------- Resize Handling ----------
const wrap = document.querySelector('.viewport-wrap');
function handleResize() {
  const rect = wrap.getBoundingClientRect();
  const w = Math.max(1, Math.floor(rect.width));
  const h = Math.max(1, Math.floor(rect.height));
  renderer.setSize(w, h, false);
  eyeScene.resize(w, h);
  visionPreview.resize(w, h);
  hearingScene.resize(w, h);
}
window.addEventListener('resize', handleResize);
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(handleResize).observe(wrap);
}

// ---------- Initialize ----------
el.slFreq.value = freqToSlider(100);
selectAnimal('nautilus');
setMode('optics');
handleResize();

// ---------- Main Loop ----------
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (currentMode === 'optics') {
    eyeScene.update(dt);
    eyeScene.render(renderer);
  } else if (currentMode === 'vision') {
    visionPreview.update(dt);
    visionPreview.render(renderer);
  } else {
    hearingScene.update(dt);
    hearingScene.render(renderer);
    el.hearResp.textContent = hearingScene.response.toFixed(2);
    el.hearState.textContent = hearingScene.detected ? 'DETECTED' : 'Below';
    el.hearState.classList.toggle('detected', hearingScene.detected);
    el.hearingStatus.textContent = hearingScene.detected ? 'DETECTED' : 'BELOW';
    el.hearingStatus.style.color = hearingScene.detected ? '#4ade80' : '#94a3b8';

    // Live oscilloscope + dynamic frequency readout during Bat Chirp FM sweep!
    drawOscilloscopeCanvas(
      el.scopeCanvas,
      hearingScene.scopeStim,
      hearingScene.scopeResp,
      hearingScene.scopeIdx,
      hearingScene.detected
    );
    if (hearingScene.preset === 'bat') {
      el.valFreq.textContent = formatFreq(hearingScene.liveFreq);
      drawTuningCanvas(
        el.tuningCanvas,
        hearingScene.sensorMode,
        hearingScene.liveFreq,
        hearingScene.amp,
        hearingScene.distance,
        hearingScene.angleDeg,
        hearingScene.waveMode
      );
    }
  }
}
animate();
