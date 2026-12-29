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
import { drawRadarChart, CHALLENGES } from './components/widgets.js';
import { SPECIES_ATLAS } from './data/speciesAtlas.js';
import {
  drawCffRace,
  drawHearingSweep,
  drawPupilMorph,
  drawLambdaScan,
  drawSixthSenses,
  wavelengthToRgb,
} from './components/bioAnimations.js';

// ---------- Shared Renderer ----------
const canvas = document.getElementById('main-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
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
let dragging3DSource = false;

// Guided tour state
let tourActive = false;
let tourIdx = 0;

// Quiz state
let quizIdx = 0;
let quizScore = 0;
let quizAnswered = 0;

// Atlas override state (lets any of the 26 Atlas species drive Vision / Hearing directly)
let activeAtlasSpecies = null;
let atlasGroup = 'All';

// Bio-Lab animations state
let labOpen = false;
let labTab = 'cff';
let labTime = 0;
let labCffPlaying = true;
let labSweepAuto = true;
let labLamAuto = true;

// Log mapping for frequency slider (0..1000 → 5 Hz .. 300,000 Hz)
const LOG_MIN = Math.log10(5);
const LOG_MAX = Math.log10(300000);
const sliderToFreq = (v) => 10 ** (LOG_MIN + (v / 1000) * (LOG_MAX - LOG_MIN));
const freqToSlider = (f) => Math.round(((Math.log10(Math.max(5, Math.min(300000, f))) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * 1000);
const formatFreq = (f) => (f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 0 : 1)} kHz` : `${Math.round(f)} Hz`);

// ---------- DOM References ----------
const el = {
  animalList: document.getElementById('animal-list'),
  modeTabs: document.querySelectorAll('.mode-tab'),
  btnTour: document.getElementById('btn-tour'),
  btnQuiz: document.getElementById('btn-quiz'),
  btnLab: document.getElementById('btn-lab'),
  labBackdrop: document.getElementById('lab-backdrop'),
  labClose: document.getElementById('lab-close'),
  labTabs: document.querySelectorAll('#lab-tabs .btn-chip'),
  labCanvas: document.getElementById('lab-canvas'),
  labCaption: document.getElementById('lab-caption'),
  labCtrlCff: document.getElementById('lab-ctrl-cff'),
  labCtrlSweep: document.getElementById('lab-ctrl-sweep'),
  labCtrlPupils: document.getElementById('lab-ctrl-pupils'),
  labCtrlLambda: document.getElementById('lab-ctrl-lambda'),
  labCtrlSixth: document.getElementById('lab-ctrl-sixth'),
  slLabSpeed: document.getElementById('sl-lab-speed'),
  btnLabCffPlay: document.getElementById('btn-lab-cff-play'),
  btnLabSweepPlay: document.getElementById('btn-lab-sweep-play'),
  slLabSweep: document.getElementById('sl-lab-sweep'),
  valLabSweep: document.getElementById('val-lab-sweep'),
  valLabListeners: document.getElementById('val-lab-listeners'),
  slLabLight: document.getElementById('sl-lab-light'),
  slLabTilt: document.getElementById('sl-lab-tilt'),
  valLabTilt: document.getElementById('val-lab-tilt'),
  btnLabLamPlay: document.getElementById('btn-lab-lam-play'),
  slLabLam: document.getElementById('sl-lab-lam'),
  labSwatch: document.getElementById('lab-swatch'),
  valLabLam: document.getElementById('val-lab-lam'),
  slIr: document.getElementById('sl-ir'),
  valIr: document.getElementById('val-ir'),
  btnAtlas: document.getElementById('btn-atlas'),
  atlasBackdrop: document.getElementById('atlas-backdrop'),
  atlasClose: document.getElementById('atlas-close'),
  atlasSearch: document.getElementById('atlas-search'),
  atlasFilters: document.querySelectorAll('#atlas-filters .btn-chip'),
  atlasGrid: document.getElementById('atlas-grid'),
  badgePrinciple: document.getElementById('badge-principle'),
  badgeAnimal: document.getElementById('badge-animal'),
  viewportHint: document.getElementById('viewport-hint'),

  // Tour
  tourBar: document.getElementById('tour-bar'),
  tourStep: document.getElementById('tour-step'),
  tourText: document.getElementById('tour-text'),
  tourPrev: document.getElementById('tour-prev'),
  tourNext: document.getElementById('tour-next'),
  tourClose: document.getElementById('tour-close'),

  // Quiz
  quizBackdrop: document.getElementById('quiz-backdrop'),
  quizBadge: document.getElementById('quiz-badge'),
  quizScore: document.getElementById('quiz-score'),
  quizClose: document.getElementById('quiz-close'),
  quizTitle: document.getElementById('quiz-title'),
  quizPrompt: document.getElementById('quiz-prompt'),
  quizOptions: document.getElementById('quiz-options'),
  quizFeedback: document.getElementById('quiz-feedback'),
  quizTry: document.getElementById('quiz-try'),
  quizNext: document.getElementById('quiz-next'),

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
  radarCanvas: document.getElementById('radar-canvas'),
  radarLblMain: document.getElementById('radar-lbl-main'),
  radarLblCmp: document.getElementById('radar-lbl-cmp'),

  // Animal info
  infoPrincipleLabel: document.getElementById('info-principle-label'),
  infoTitle: document.getElementById('info-title'),
  infoDesc: document.getElementById('info-desc'),
  infoHistory: document.getElementById('info-history'),
  twinTitle: document.getElementById('twin-title'),
  twinNote: document.getElementById('twin-note'),
  specCff: document.getElementById('spec-cff'),
  specLight: document.getElementById('spec-light'),
  specSound: document.getElementById('spec-sound'),

  // Control sections
  ctrlOptics: document.getElementById('controls-optics'),
  ctrlVision: document.getElementById('controls-vision'),
  ctrlHearing: document.getElementById('controls-hearing'),

  // Optics inputs
  lightModePills: document.querySelectorAll('#light-mode-pills .btn-chip'),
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
  btnWebcam: document.getElementById('btn-webcam'),
  inpPhoto: document.getElementById('inp-photo'),
  btnStopMedia: document.getElementById('btn-stop-media'),
  mediaStatus: document.getElementById('media-status'),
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
  btn.addEventListener('click', () => {
    const idx = ANIMALS.findIndex((a) => a.id === animal.id);
    if (tourActive && idx >= 0) {
      tourIdx = idx;
      renderTour();
    }
    selectAnimal(animal.id);
  });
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
  if (mode !== 'hearing') {
    hearingScene.stopAudio();
    el.btnAudio.classList.remove('active');
    el.btnAudio.textContent = '♪ Play Demo Tone';
  }
  if (mode !== 'vision' && visionPreview.mediaStream) {
    stopCustomMedia();
  }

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
    el.viewportHint.textContent = 'Drag to orbit · Drag A/B orbs · Scroll to zoom';
    updateBadge(ANIMAL_MAP[currentAnimalId]);
  } else if (mode === 'vision') {
    el.viewportHint.textContent = 'Drag divider on canvas to compare eyes';
    updateVisionUI();
    updateBadge(activeAtlasSpecies ? { tag: activeAtlasSpecies.group, name: activeAtlasSpecies.name } : ANIMAL_MAP[currentAnimalId]);
  } else {
    el.viewportHint.textContent = 'Drag to orbit 3D sensor · Try bio-acoustic presets';
    el.badgePrinciple.textContent = 'Acoustic Sensing';
    el.badgeAnimal.textContent = activeAtlasSpecies ? `${activeAtlasSpecies.name} → ${SENSOR_INFO[hearingScene.sensorMode].name}` : SENSOR_INFO[hearingScene.sensorMode].name;
    updateHearingUI();
  }
}

el.modeTabs.forEach((t) => t.addEventListener('click', () => setMode(t.dataset.mode)));

// ---------- Radar Chart Refresh ----------
function refreshRadar() {
  const main = ANIMAL_MAP[currentAnimalId];
  const cmp = ANIMAL_MAP[currentLeftAnimalId];
  drawRadarChart(el.radarCanvas, main, cmp);
  el.radarLblMain.textContent = main.name;
  el.radarLblCmp.textContent = cmp.id === main.id ? '—' : cmp.name;
}

// ---------- Animal Selection ----------
function updateBadge(animal) {
  el.badgePrinciple.textContent = currentMode === 'vision' ? 'Animal Vision' : animal.tag;
  el.badgeAnimal.textContent = animal.name;
}

function selectAnimal(id, clearAtlas = true) {
  if (clearAtlas) activeAtlasSpecies = null;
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
  el.twinTitle.textContent = animal.techTwin.title;
  el.twinNote.textContent = animal.techTwin.note;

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
  refreshRadar();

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
el.lightModePills.forEach((chip) => {
  chip.addEventListener('click', () => {
    const lmode = chip.dataset.lmode;
    el.lightModePills.forEach((c) => c.classList.toggle('active', c === chip));
    eyeScene.setParams({ lightMode: lmode });
    refreshRetinaGraph();
  });
});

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

// Canvas pointer handling: Vision split-drag AND 3D Source A/B orb drag!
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
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    updateSplitFromPointer(e.clientX);
    return;
  }

  if (currentMode === 'optics' && eyeScene.hitTestSource(e.clientX, e.clientY, canvas)) {
    dragging3DSource = true;
    eyeScene.controls.enabled = false;
    canvas.style.cursor = 'ns-resize';
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  }
}, { passive: true });

canvas.addEventListener('pointermove', (e) => {
  if (draggingSplit && currentMode === 'vision') {
    updateSplitFromPointer(e.clientX);
  } else if (dragging3DSource && currentMode === 'optics') {
    const sep = eyeScene.dragSourceTo(e.clientX, e.clientY, canvas);
    if (sep !== null) {
      el.slSeparation.value = sep.toFixed(2);
      el.valSeparation.textContent = sep.toFixed(2);
      refreshRetinaGraph();
    }
  }
});

function endCanvasDrag(e) {
  if (draggingSplit) {
    draggingSplit = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  }
  if (dragging3DSource) {
    dragging3DSource = false;
    eyeScene.controls.enabled = currentMode === 'optics';
    canvas.style.cursor = 'grab';
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  }
}
canvas.addEventListener('pointerup', endCanvasDrag);
canvas.addEventListener('pointercancel', endCanvasDrag);

// ---------- Vision Controls & Custom Media (Webcam / Photo) ----------
function stopCustomMedia() {
  visionPreview.stopCustomMedia();
  el.btnStopMedia.classList.add('hidden');
  el.mediaStatus.classList.add('hidden');
}

el.btnWebcam.addEventListener('click', async () => {
  try {
    el.mediaStatus.textContent = 'Requesting camera…';
    el.mediaStatus.style.color = '#7dd3fc';
    el.mediaStatus.classList.remove('hidden');
    await visionPreview.startWebcam();
    el.mediaStatus.textContent = 'Live camera active';
    el.mediaStatus.style.color = '#4ade80';
    el.btnStopMedia.classList.remove('hidden');
    el.scenePills.forEach((b) => b.classList.remove('active'));
  } catch (err) {
    el.mediaStatus.textContent = `Camera unavailable: ${err.message || 'permission denied'}`;
    el.mediaStatus.style.color = '#fbbf24';
  }
});

el.inpPhoto.addEventListener('change', async () => {
  const file = el.inpPhoto.files?.[0];
  if (!file) return;
  try {
    await visionPreview.loadImageFile(file);
    el.mediaStatus.textContent = `Photo: ${file.name}`;
    el.mediaStatus.style.color = '#4ade80';
    el.mediaStatus.classList.remove('hidden');
    el.btnStopMedia.classList.remove('hidden');
    el.scenePills.forEach((b) => b.classList.remove('active'));
  } catch {
    el.mediaStatus.textContent = 'Could not load image file.';
    el.mediaStatus.style.color = '#fbbf24';
    el.mediaStatus.classList.remove('hidden');
  }
  el.inpPhoto.value = '';
});

el.btnStopMedia.addEventListener('click', () => {
  stopCustomMedia();
  el.scenePills.forEach((b) => b.classList.toggle('active', +b.dataset.scene === currentSceneId));
});

function updateVisionUI() {
  const baseAnimal = ANIMAL_MAP[currentAnimalId];
  const animal = activeAtlasSpecies
    ? {
        name: activeAtlasSpecies.name,
        sensory: {
          cffHz: activeAtlasSpecies.cffHz,
          cffKnown: !activeAtlasSpecies.est,
          visionMode: activeAtlasSpecies.visionMode,
          peaks: activeAtlasSpecies.peaks,
          visionNote: `${activeAtlasSpecies.sci} — ${activeAtlasSpecies.note}`,
        },
      }
    : baseAnimal;
  const leftAnimal = ANIMAL_MAP[currentLeftAnimalId];
  const strobe = +el.slStrobe.value;
  const cff = animal.sensory.cffHz;

  el.valStrobe.textContent = `${strobe} Hz`;
  el.vlabelLeft.textContent = leftAnimal.name;
  el.vlabelRight.textContent = animal.name;
  el.visionCffTag.textContent = animal.sensory.cffKnown ? `CFF ≈ ${cff} Hz` : `CFF ~${cff} Hz (est.)`;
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
  refreshRadar();

  visionPreview.setAnimal(animal);
  visionPreview.setLeftAnimal(leftAnimal);
  visionPreview.setParams({
    scene: currentSceneId,
    strobeHz: strobe,
    light: +el.slLight.value,
    split: +el.slSplit.value / 100,
    focus: +el.slVisionFocus.value,
    compare: el.chkCompare.checked,
    polarize: el.chkPolarize.checked,
    irBlend: +el.slIr.value / 100,
    scallopRetina: !activeAtlasSpecies && currentAnimalId === 'scallop' && el.chkScallopDistal.checked,
    invert: el.chkInvert.checked,
  });
}

el.scenePills.forEach((p) => {
  p.addEventListener('click', () => {
    stopCustomMedia();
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
el.slIr.addEventListener('input', () => {
  el.valIr.textContent = `${el.slIr.value}%`;
  updateVisionUI();
});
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
      else if (presetKey === 'speech') setSensor('human');
      else if (presetKey === 'bat') setSensor('moth');
    }
    updateHearingUI();
  });
});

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

// ---------- Guided 8-Step Tour ----------
function renderTour() {
  const animal = ANIMALS[tourIdx];
  el.tourStep.textContent = `${tourIdx + 1} / ${ANIMALS.length}`;
  el.tourText.textContent = `${animal.name}: ${animal.tourBlurb}`;
  el.tourPrev.disabled = tourIdx === 0;
  el.tourNext.textContent = tourIdx === ANIMALS.length - 1 ? 'Restart ↺' : 'Next →';
}

function startTour() {
  tourActive = true;
  tourIdx = 0;
  setMode('optics');
  el.tourBar.classList.remove('hidden');
  el.viewportHint.classList.add('faded');
  selectAnimal(ANIMALS[0].id);
  renderTour();
}

el.btnTour.addEventListener('click', startTour);
el.tourClose.addEventListener('click', () => {
  tourActive = false;
  el.tourBar.classList.add('hidden');
});
el.tourPrev.addEventListener('click', () => {
  if (tourIdx > 0) {
    tourIdx--;
    selectAnimal(ANIMALS[tourIdx].id);
    renderTour();
  }
});
el.tourNext.addEventListener('click', () => {
  tourIdx = (tourIdx + 1) % ANIMALS.length;
  selectAnimal(ANIMALS[tourIdx].id);
  renderTour();
});

// ---------- 26-Species Sensory Atlas Modal ----------
function renderAtlas() {
  const q = el.atlasSearch.value.trim().toLowerCase();
  const list = SPECIES_ATLAS.filter((s) => {
    if (atlasGroup !== 'All' && s.group !== atlasGroup) return false;
    if (!q) return true;
    return [s.name, s.sci, s.group, s.optic, s.light, s.hearing, s.badge, s.note]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  el.atlasGrid.innerHTML = '';
  for (const s of list) {
    const card = document.createElement('div');
    card.className = 'sp-card';
    const peaksHtml = s.peaks
      .map((p) => `<span class="pk-pill" style="color:${p.color}">${p.label}</span>`)
      .join('');
    card.innerHTML = `
      <div class="sp-top">
        <div>
          <div class="sp-name">${s.name}</div>
          <div class="sp-sci">${s.sci}</div>
        </div>
        <span class="sp-badge">${s.badge}</span>
      </div>
      <div class="sp-meta">
        <div><strong>Optics:</strong> ${s.optic}</div>
        <div><strong>CFF:</strong> ${s.cff}${s.est ? '<span class="sp-est">est.</span>' : ''}</div>
        <div><strong>Hearing:</strong> ${s.hearing}</div>
      </div>
      <div class="sp-peaks">${peaksHtml}</div>
      <div class="sp-note">${s.note}</div>
      <div class="sp-actions">
        <button data-act="vision">Preview Vision</button>
        <button data-act="hearing">Load Hearing</button>
      </div>
    `;
    card.querySelector('[data-act="vision"]').addEventListener('click', () => {
      activeAtlasSpecies = s;
      currentAnimalId = s.eyeModel;
      document.querySelectorAll('.animal-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.id === s.eyeModel);
      });
      // Automatically showcase thermal IR overlay for Pit viper & Python!
      if (s.id === 'pitviper' || s.id === 'python') {
        el.slIr.value = 65;
        el.valIr.textContent = '65%';
      } else {
        el.slIr.value = 0;
        el.valIr.textContent = '0%';
      }
      el.atlasBackdrop.classList.add('hidden');
      setMode('vision');
      el.specCff.textContent = `${s.cff}${s.est ? ' (est.)' : ''}`;
      el.specLight.textContent = s.light;
      el.specSound.textContent = s.hearing;
      el.infoTitle.textContent = s.name;
      el.infoPrincipleLabel.textContent = `${s.group.toUpperCase()} · ${s.sci.toUpperCase()}`;
      el.infoDesc.textContent = `${s.optic}. ${s.note}`;
      el.infoHistory.classList.add('hidden');
      updateVisionUI();
    });
    card.querySelector('[data-act="hearing"]').addEventListener('click', () => {
      activeAtlasSpecies = s;
      el.atlasBackdrop.classList.add('hidden');
      el.slFreq.value = freqToSlider(s.sampleFreq);
      el.stimPresets.forEach((c) => c.classList.toggle('active', c.dataset.preset === 'manual'));
      hearingScene.setParams({ preset: 'manual' });
      setSensor(s.sensor);
      setMode('hearing');
      el.specCff.textContent = `${s.cff}${s.est ? ' (est.)' : ''}`;
      el.specLight.textContent = s.light;
      el.specSound.textContent = s.hearing;
      el.infoTitle.textContent = s.name;
      el.infoPrincipleLabel.textContent = `${s.group.toUpperCase()} · ${s.sci.toUpperCase()}`;
      el.infoDesc.textContent = `${s.optic}. ${s.note}`;
      el.infoHistory.classList.add('hidden');
    });
    el.atlasGrid.appendChild(card);
  }
}

el.btnAtlas.addEventListener('click', () => {
  renderAtlas();
  el.atlasBackdrop.classList.remove('hidden');
});
el.atlasClose.addEventListener('click', () => el.atlasBackdrop.classList.add('hidden'));
el.atlasBackdrop.addEventListener('click', (e) => {
  if (e.target === el.atlasBackdrop) el.atlasBackdrop.classList.add('hidden');
});
el.atlasSearch.addEventListener('input', renderAtlas);
el.atlasFilters.forEach((btn) => {
  btn.addEventListener('click', () => {
    atlasGroup = btn.dataset.group;
    el.atlasFilters.forEach((b) => b.classList.toggle('active', b === btn));
    renderAtlas();
  });
});

// ---------- Mini-Challenges Modal ----------
function renderQuiz() {
  const ch = CHALLENGES[quizIdx];
  el.quizBadge.textContent = ch.badge;
  el.quizScore.textContent = `Score: ${quizScore} / ${quizAnswered}`;
  el.quizTitle.textContent = ch.title;
  el.quizPrompt.textContent = ch.prompt;
  el.quizFeedback.classList.add('hidden');
  el.quizTry.classList.add('hidden');
  el.quizTry.textContent = ch.actionLabel;
  el.quizOptions.innerHTML = '';

  ch.options.forEach((opt) => {
    const b = document.createElement('button');
    b.className = 'quiz-opt';
    b.textContent = opt.label;
    b.addEventListener('click', () => {
      const all = el.quizOptions.querySelectorAll('.quiz-opt');
      all.forEach((btn) => { btn.disabled = true; });
      quizAnswered++;
      if (opt.correct) {
        quizScore++;
        b.classList.add('correct');
      } else {
        b.classList.add('wrong');
        ch.options.forEach((o, idx) => {
          if (o.correct) all[idx].classList.add('correct');
        });
      }
      el.quizScore.textContent = `Score: ${quizScore} / ${quizAnswered}`;
      el.quizFeedback.textContent = ch.explain;
      el.quizFeedback.classList.remove('hidden');
      el.quizTry.classList.remove('hidden');
    });
    el.quizOptions.appendChild(b);
  });
}

el.btnQuiz.addEventListener('click', () => {
  renderQuiz();
  el.quizBackdrop.classList.remove('hidden');
});
el.quizClose.addEventListener('click', () => el.quizBackdrop.classList.add('hidden'));
el.quizBackdrop.addEventListener('click', (e) => {
  if (e.target === el.quizBackdrop) el.quizBackdrop.classList.add('hidden');
});
el.quizNext.addEventListener('click', () => {
  quizIdx = (quizIdx + 1) % CHALLENGES.length;
  renderQuiz();
});
el.quizTry.addEventListener('click', () => {
  const id = CHALLENGES[quizIdx].id;
  el.quizBackdrop.classList.add('hidden');
  if (id === 'flicker') {
    currentLeftAnimalId = 'human';
    el.selCompare.value = 'human';
    selectAnimal('bee');
    el.slStrobe.value = 120;
    setMode('vision');
  } else if (id === 'uv') {
    currentSceneId = 1;
    el.scenePills.forEach((b) => b.classList.toggle('active', +b.dataset.scene === 1));
    currentLeftAnimalId = 'human';
    el.selCompare.value = 'human';
    selectAnimal('bee');
    setMode('vision');
  } else if (id === 'hearing') {
    setMode('hearing');
    el.stimPresets.forEach((c) => c.classList.toggle('active', c.dataset.preset === 'bat'));
    hearingScene.setParams({ preset: 'bat' });
    setSensor('moth');
  } else if (id === 'focus') {
    setMode('optics');
    selectAnimal('octopus');
    el.slFocus.value = 0.22;
    el.valFocus.textContent = '0.22';
    eyeScene.setParams({ focus: 0.22 });
    refreshRetinaGraph();
  }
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

// ---------- Bio-Lab Interactive Animations Controller ----------
const LAB_CAPTIONS = {
  cff: 'All six lanes track the exact same moving target simultaneously, quantized to each species’ published CFF (Turtle ~18 Hz vs Dragonfly ~280 Hz).',
  sweep: 'A log-scale playhead sweeps from 0.5 Hz (Pigeon infrasound) to 300 kHz (Wax moth bat-evasion ultrasound). Highlighted bars can hear the current pitch!',
  pupils: 'Dim the light to watch Cat/Viper slit pupils widen with green tapetum eye-shine. Tilt the head to watch Goat/Horse pupils counter-rotate level with the horizon!',
  lambda: 'Watch which photoreceptors fire as a rainbow beam sweeps from UV (300 nm) to deep red (700 nm). Notice Bee & Garter Snake glow in UV; Turtle reaches 617 nm red!',
  sixth: 'Bonus non-standard senses from the 26-species atlas: Shark microvolt electro-pores, Alligator jaw ripple domes, Owl asymmetric ear timing, and Chameleon turret lock.',
};

const SWEEP_MIN = Math.log10(0.5);
const SWEEP_MAX = Math.log10(300000);
const sweepSliderToHz = (v) => 10 ** (SWEEP_MIN + (v / 1000) * (SWEEP_MAX - SWEEP_MIN));

function switchLabTab(tab) {
  labTab = tab;
  el.labTabs.forEach((b) => b.classList.toggle('active', b.dataset.lab === tab));
  el.labCtrlCff.classList.toggle('hidden', tab !== 'cff');
  el.labCtrlSweep.classList.toggle('hidden', tab !== 'sweep');
  el.labCtrlPupils.classList.toggle('hidden', tab !== 'pupils');
  el.labCtrlLambda.classList.toggle('hidden', tab !== 'lambda');
  el.labCtrlSixth.classList.toggle('hidden', tab !== 'sixth');
  el.labCaption.textContent = LAB_CAPTIONS[tab];
}

el.btnLab.addEventListener('click', () => {
  labOpen = true;
  el.labBackdrop.classList.remove('hidden');
  switchLabTab(labTab);
});
el.labClose.addEventListener('click', () => {
  labOpen = false;
  el.labBackdrop.classList.add('hidden');
});
el.labBackdrop.addEventListener('click', (e) => {
  if (e.target === el.labBackdrop) {
    labOpen = false;
    el.labBackdrop.classList.add('hidden');
  }
});
el.labTabs.forEach((b) => b.addEventListener('click', () => switchLabTab(b.dataset.lab)));

el.btnLabCffPlay.addEventListener('click', () => {
  labCffPlaying = !labCffPlaying;
  el.btnLabCffPlay.textContent = labCffPlaying ? 'Pause' : 'Play';
  el.btnLabCffPlay.classList.toggle('active', labCffPlaying);
});
el.btnLabSweepPlay.addEventListener('click', () => {
  labSweepAuto = !labSweepAuto;
  el.btnLabSweepPlay.classList.toggle('active', labSweepAuto);
});
el.slLabSweep.addEventListener('input', () => {
  labSweepAuto = false;
  el.btnLabSweepPlay.classList.remove('active');
});
el.btnLabLamPlay.addEventListener('click', () => {
  labLamAuto = !labLamAuto;
  el.btnLabLamPlay.classList.toggle('active', labLamAuto);
});
el.slLabLam.addEventListener('input', () => {
  labLamAuto = false;
  el.btnLabLamPlay.classList.remove('active');
});

function tickBioLab(dt) {
  if (!labOpen) return;
  if (labCffPlaying) labTime += dt;

  if (labTab === 'cff') {
    drawCffRace(el.labCanvas, labTime, +el.slLabSpeed.value);
  } else if (labTab === 'sweep') {
    if (labSweepAuto) {
      const v = ((+el.slLabSweep.value) + dt * 115) % 1000;
      el.slLabSweep.value = Math.round(v);
    }
    const f = sweepSliderToHz(+el.slLabSweep.value);
    el.valLabSweep.textContent = formatFreq(f);
    const active = drawHearingSweep(el.labCanvas, f);
    el.valLabListeners.textContent = `${active} / 12 hearing`;
  } else if (labTab === 'pupils') {
    const tilt = +el.slLabTilt.value;
    el.valLabTilt.textContent = `${tilt}° (Goat stays level!)`;
    drawPupilMorph(el.labCanvas, +el.slLabLight.value, tilt);
  } else if (labTab === 'lambda') {
    if (labLamAuto) {
      let nm = +el.slLabLam.value + dt * 55;
      if (nm > 700) nm = 300;
      el.slLabLam.value = Math.round(nm);
    }
    const nm = +el.slLabLam.value;
    el.valLabLam.textContent = `${nm} nm${nm < 380 ? ' (UV)' : ''}`;
    el.labSwatch.style.background = wavelengthToRgb(nm);
    drawLambdaScan(el.labCanvas, nm);
  } else {
    drawSixthSenses(el.labCanvas, labTime);
  }
}

// ---------- Main Loop ----------
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  tickBioLab(dt);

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

    drawOscilloscopeCanvas(
      el.scopeCanvas,
      hearingScene.scopeStim,
      hearingScene.scopeResp,
      hearingScene.scopeIdx,
      hearingScene.detected
    );
    if (hearingScene.preset === 'bat' || hearingScene.preset === 'speech') {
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
