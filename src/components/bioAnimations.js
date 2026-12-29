// 6 Interactive Bio-Animations powered by the 26-Species Sensory Atlas:
// 1. CFF "Time-Perception Race" (subjective frame rate & motion trail comparison)
// 2. Acoustic Spectrum Sweep (0.5 Hz -> 300 kHz horizontal range bars)
// 3. Dynamic Pupil Morph & Goat Cyclorotation (vertical slit + tapetum, horizon-locked rect pupil)
// 4. (Thermal IR overlay lives directly inside visionPreview.js GLSL shader!)
// 5. Rainbow Wavelength Scan (300 nm UV -> 700 nm red photoreceptor firing comparator)
// 6. Hidden 6th-Sense Micro-Animations (Shark electro-pores, Alligator ripple domes, Owl Δt ears, Chameleon turret lock)

export const SWEEP_SPECIES = [
  { name: 'Pigeon', min: 0.5, max: 10000, color: '#38bdf8', note: 'Infrasound!' },
  { name: 'Baleen Whale', min: 7, max: 22000, color: '#22d3ee', note: 'Ocean songs' },
  { name: 'Shark', min: 20, max: 1500, color: '#2dd4bf', note: 'Low thumps' },
  { name: 'Pit Viper / Snake', min: 20, max: 1000, color: '#4ade80', note: 'Jawbone' },
  { name: 'Alligator / Croc', min: 100, max: 3000, color: '#a3e635', note: 'Bellows' },
  { name: 'Bee (Antenna)', min: 10, max: 500, color: '#facc15', note: 'Waggle 275 Hz' },
  { name: 'Owl', min: 200, max: 12000, color: '#fb923c', note: '3D ears' },
  { name: 'Human', min: 20, max: 20000, color: '#f8fafc', note: 'Pressure' },
  { name: 'Dog', min: 67, max: 45000, color: '#f472b6', note: 'Ultrasound' },
  { name: 'Cat', min: 45, max: 64000, color: '#fb7185', note: 'Mice squeaks' },
  { name: 'Bat / Toothed Whale', min: 1000, max: 123000, color: '#a78bfa', note: 'Echolocation' },
  { name: 'Wax Moth', min: 10000, max: 300000, color: '#c084fc', note: '300 kHz!' },
];

export const CFF_RACERS = [
  { name: 'Turtle', hz: 18, color: '#34d399', tag: '18 Hz' },
  { name: 'Cat', hz: 50, color: '#fb7185', tag: '50 Hz' },
  { name: 'Human', hz: 55, color: '#f8fafc', tag: '55 Hz' },
  { name: 'Squirrel', hz: 112, color: '#fbbf24', tag: '112 Hz' },
  { name: 'Honeybee', hz: 200, color: '#38bdf8', tag: '200 Hz' },
  { name: 'Dragonfly', hz: 280, color: '#c084fc', tag: '280 Hz' },
];

export const LAMBDA_SPECIES = [
  { name: 'Human', peaks: [420, 534, 564], color: '#f8fafc' },
  { name: 'Cat (dichromat)', peaks: [443, 552], color: '#fb7185' },
  { name: 'Honeybee (UV)', peaks: [344, 436, 548], color: '#38bdf8' },
  { name: 'Garter Snake (UV)', peaks: [360, 482, 553], color: '#34d399' },
  { name: 'Red-Eared Slider', peaks: [372, 458, 515, 617], color: '#fbbf24' },
  { name: 'Dragonfly (ventral)', peaks: [345, 435, 530, 605], color: '#c084fc' },
  { name: 'Whale (deep blue)', peaks: [489], color: '#22d3ee' },
];

export function wavelengthToRgb(nm) {
  if (nm < 380) return 'rgb(142, 68, 255)'; // UV false-color violet
  let r = 0, g = 0, b = 0;
  if (nm < 440) { r = -(nm - 440) / 60; b = 1; }
  else if (nm < 490) { g = (nm - 440) / 50; b = 1; }
  else if (nm < 510) { g = 1; b = -(nm - 510) / 20; }
  else if (nm < 580) { r = (nm - 510) / 70; g = 1; }
  else if (nm < 645) { r = 1; g = -(nm - 645) / 65; }
  else { r = 1; }
  const f = nm > 660 ? Math.max(0.35, 1 - (nm - 660) / 65) : 1;
  return `rgb(${Math.round(r * f * 255)}, ${Math.round(g * f * 255)}, ${Math.round(b * f * 255)})`;
}

// 1. Draw CFF Time-Perception Race
export function drawCffRace(canvas, simTime, speedMult = 1.0) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const laneH = h / CFF_RACERS.length;
  const trackX0 = 112;
  const trackW = w - trackX0 - 24;

  // Target true position oscillates swiftly across the track
  const omega = 2.6 * speedMult;
  const posAt = (t) => trackX0 + (0.5 + 0.45 * Math.sin(t * omega)) * trackW;

  CFF_RACERS.forEach((r, i) => {
    const y = i * laneH + laneH * 0.5;

    // Alternating subtle lane bands
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'transparent';
    ctx.fillRect(0, i * laneH, w, laneH);

    // Track line
    ctx.strokeStyle = 'rgba(182, 197, 218, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(trackX0, y);
    ctx.lineTo(trackX0 + trackW, y);
    ctx.stroke();

    // Label
    ctx.fillStyle = r.color;
    ctx.font = '600 12px Inter, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(r.name, 10, y - 6);
    ctx.fillStyle = '#9db0cb';
    ctx.font = '500 10px JetBrains Mono, monospace';
    ctx.fillText(r.tag, 10, y + 8);

    // Quantize subjective sample time to illustrate lower vs higher CFF clearly
    const step = 1.8 / r.hz; // visually slowed down proportionally so differences pop on 60 Hz screens!
    const qTime = Math.floor(simTime / step) * step;

    // Motion persistence trail (longer smear for lower CFF!)
    const persistence = Math.max(0.015, 3.2 / r.hz);
    const ghosts = 7;
    for (let g = ghosts; g >= 1; g--) {
      const gt = qTime - (g / ghosts) * persistence;
      const gx = posAt(gt);
      ctx.fillStyle = r.color;
      ctx.globalAlpha = (1 - g / (ghosts + 1)) * 0.24;
      ctx.beginPath();
      ctx.arc(gx, y, 8.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Crisp sampled target dot
    const tx = posAt(qTime);
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.arc(tx, y, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0a0f1a';
    ctx.beginPath();
    ctx.arc(tx, y, 3, 0, Math.PI * 2);
    ctx.fill();
  });
}

// 2. Draw Acoustic Spectrum Sweep (0.5 Hz -> 300 kHz)
export function drawHearingSweep(canvas, freqHz) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const fMin = Math.log10(0.4);
  const fMax = Math.log10(350000);
  const toX = (f) => 136 + ((Math.log10(Math.max(0.4, f)) - fMin) / (fMax - fMin)) * (w - 152);

  const padT = 18;
  const padB = 22;
  const rowH = (h - padT - padB) / SWEEP_SPECIES.length;

  // Vertical log grid ticks
  ctx.font = '10px JetBrains Mono, monospace';
  ctx.textAlign = 'center';
  for (const tk of [1, 10, 100, 1000, 10000, 100000]) {
    const x = toX(tk);
    ctx.strokeStyle = 'rgba(182, 197, 218, 0.12)';
    ctx.beginPath();
    ctx.moveTo(x, padT - 4);
    ctx.lineTo(x, h - padB);
    ctx.stroke();
    ctx.fillStyle = '#8fa4c2';
    ctx.fillText(tk >= 1000 ? `${tk / 1000}k` : `${tk}`, x, h - 7);
  }

  let activeCount = 0;
  SWEEP_SPECIES.forEach((sp, i) => {
    const y = padT + i * rowH + rowH * 0.5;
    const hears = freqHz >= sp.min && freqHz <= sp.max;
    if (hears) activeCount++;

    ctx.fillStyle = hears ? '#f8fafc' : '#8fa4c2';
    ctx.font = hears ? '700 11px Inter, system-ui, sans-serif' : '500 11px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(sp.name, 8, y);

    const x1 = toX(sp.min);
    const x2 = toX(sp.max);
    ctx.fillStyle = sp.color;
    ctx.globalAlpha = hears ? 0.92 : 0.22;
    ctx.beginPath();
    ctx.roundRect(x1, y - 5, Math.max(4, x2 - x1), 10, 5);
    ctx.fill();
    ctx.globalAlpha = 1;

    if (hears) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(x1, y - 5, Math.max(4, x2 - x1), 10, 5);
      ctx.stroke();
    }
  });

  // Glowing playhead cursor
  const cx = toX(freqHz);
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx, padT - 6);
  ctx.lineTo(cx, h - padB + 2);
  ctx.stroke();

  return activeCount;
}

// 3. Draw Dynamic Pupil Morph & Goat Cyclorotation
export function drawPupilMorph(canvas, lightLevel, headTiltDeg) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const dark = 1 - lightLevel; // 0 = bright sun, 1 = pitch night
  const eyes = [
    { label: 'Human', sub: 'Round iris', cx: w * 0.18, type: 'round', iris: '#38bdf8' },
    { label: 'Cat / Viper', sub: 'Vertical slit + tapetum', cx: w * 0.50, type: 'slit', iris: '#eab308' },
    { label: 'Goat / Horse', sub: 'Horizon-locked rect.', cx: w * 0.82, type: 'rect', iris: '#d97706' },
  ];
  const cy = h * 0.46;
  const r = Math.min(w * 0.115, h * 0.28);

  for (const e of eyes) {
    ctx.save();
    ctx.translate(e.cx, cy);

    // Sclera / eye opening
    ctx.fillStyle = '#0e1624';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.18, r * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(182, 197, 218, 0.32)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Colored iris disc
    const irisGrad = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 0.88);
    irisGrad.addColorStop(0, e.iris);
    irisGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
    ctx.fill();

    // Pupil geometry reacts live to lightLevel AND headTiltDeg!
    ctx.fillStyle = '#020408';
    if (e.type === 'round') {
      const pr = r * (0.20 + dark * 0.52);
      ctx.beginPath();
      ctx.arc(0, 0, pr, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.type === 'slit') {
      // Tilts with head normally
      ctx.rotate((headTiltDeg * Math.PI) / 180);
      const pw = r * (0.08 + dark * 0.66);
      const ph = r * (0.76 + dark * 0.04);
      ctx.beginPath();
      ctx.ellipse(0, 0, pw, ph, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tapetum lucidum eye-shine fades in when dark!
      if (dark > 0.25) {
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, pw * 0.9);
        g.addColorStop(0, `rgba(74, 222, 128, ${(dark - 0.25) * 0.85})`);
        g.addColorStop(1, 'rgba(74, 222, 128, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(0, 0, pw * 0.9, ph * 0.8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Goat/Horse cyclorotation keeps rectangular pupil LEVEL with horizon!
      const counter = -Math.max(-45, Math.min(45, headTiltDeg * 0.88));
      const drawTilt = ((headTiltDeg + counter) * Math.PI) / 180;
      ctx.rotate(drawTilt);
      const pw = r * 0.72;
      const ph = r * (0.14 + dark * 0.40);
      ctx.beginPath();
      ctx.roundRect(-pw, -ph, pw * 2, ph * 2, ph * 0.6);
      ctx.fill();
    }

    // Restore transform cleanly before specular highlight & label
    ctx.restore();

    // Specular highlight
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.arc(e.cx - r * 0.28, cy - r * 0.28, Math.max(2.5, r * 0.11), 0, Math.PI * 2);
    ctx.fill();

    // Label
    ctx.fillStyle = '#f1f5fb';
    ctx.font = '700 12px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(e.label, e.cx, h - 30);
    ctx.fillStyle = '#9db0cb';
    ctx.font = '500 10px Inter, system-ui, sans-serif';
    ctx.fillText(e.sub, e.cx, h - 14);
  }
}

// 5. Draw Rainbow Wavelength Scan (300 nm UV -> 700 nm red)
export function drawLambdaScan(canvas, nm) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const nmMin = 300;
  const nmMax = 700;
  const x0 = 132;
  const barW = w - x0 - 16;
  const toX = (v) => x0 + ((v - nmMin) / (nmMax - nmMin)) * barW;

  // Top spectrum gradient bar
  const grad = ctx.createLinearGradient(x0, 0, x0 + barW, 0);
  grad.addColorStop(0.0, '#6d28d9');
  grad.addColorStop(0.20, '#a855f7');
  grad.addColorStop(0.32, '#3b82f6');
  grad.addColorStop(0.48, '#06b6d4');
  grad.addColorStop(0.60, '#22c55e');
  grad.addColorStop(0.75, '#eab308');
  grad.addColorStop(0.90, '#ef4444');
  grad.addColorStop(1.0, '#7f1d1d');
  ctx.fillStyle = grad;
  ctx.fillRect(x0, 12, barW, 12);

  // UV divider
  const uvX = toX(380);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.setLineDash([2, 2]);
  ctx.beginPath();
  ctx.moveTo(uvX, 10);
  ctx.lineTo(uvX, h - 16);
  ctx.stroke();
  ctx.setLineDash([]);

  const padT = 34;
  const rowH = (h - padT - 18) / LAMBDA_SPECIES.length;

  LAMBDA_SPECIES.forEach((sp, i) => {
    const y = padT + i * rowH + rowH * 0.5;
    let maxResp = 0;
    for (const pk of sp.peaks) {
      const bw = pk < 400 ? 28 : 40;
      maxResp = Math.max(maxResp, Math.exp(-((nm - pk) ** 2) / (2 * bw * bw)));
    }

    ctx.fillStyle = maxResp > 0.45 ? '#f8fafc' : '#8fa4c2';
    ctx.font = maxResp > 0.45 ? '700 11px Inter, system-ui, sans-serif' : '500 11px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(sp.name, 8, y);

    // Draw receptor response curves
    for (const pk of sp.peaks) {
      const bw = pk < 400 ? 28 : 40;
      const resp = Math.exp(-((nm - pk) ** 2) / (2 * bw * bw));
      const px = toX(pk);
      ctx.fillStyle = wavelengthToRgb(pk);
      ctx.globalAlpha = 0.25 + resp * 0.75;
      ctx.beginPath();
      ctx.arc(px, y, 5 + resp * 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (resp > 0.55) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  });

  // Scanning beam cursor
  const cx = toX(nm);
  ctx.strokeStyle = wavelengthToRgb(nm);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx, 8);
  ctx.lineTo(cx, h - 14);
  ctx.stroke();
}

// 6. Draw 2x2 Hidden Sixth-Sense Micro-Animations
export function drawSixthSenses(canvas, t) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const hw = w * 0.5;
  const hh = h * 0.5;

  // Panel dividers
  ctx.strokeStyle = 'rgba(182, 197, 218, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(hw, 0); ctx.lineTo(hw, h);
  ctx.moveTo(0, hh); ctx.lineTo(w, hh);
  ctx.stroke();

  // ---- Q1: Shark Ampullae of Lorenzini (electroreception) ----
  ctx.save();
  const sCx = hw * 0.5;
  const sCy = hh * 0.54;
  // Buried fish dipole target
  const fx = sCx + Math.sin(t * 1.1) * 28;
  const fy = sCy + 26;
  for (let i = 0; i < 4; i++) {
    const p = (t * 0.9 + i * 0.25) % 1;
    ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - p) * 0.65})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(fx, fy, 8 + p * 56, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.ellipse(fx, fy, 11, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Shark snout silhouette with glowing electro-pores
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(sCx - 52, sCy - 20);
  ctx.quadraticCurveTo(sCx, sCy - 46, sCx + 52, sCy - 20);
  ctx.lineTo(sCx + 38, sCy + 2);
  ctx.lineTo(sCx - 38, sCy + 2);
  ctx.closePath();
  ctx.fill();
  for (let p = -3; p <= 3; p++) {
    const px = sCx + p * 9;
    const py = sCy - 18 + Math.abs(p) * 2;
    const dist = Math.hypot(px - fx, py - fy);
    const glow = Math.max(0.15, 1 - dist / 70);
    ctx.fillStyle = `rgba(52, 211, 153, ${glow})`;
    ctx.beginPath();
    ctx.arc(px, py, 2.5 + glow * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f1f5fb';
  ctx.font = '700 11px Inter, system-ui, sans-serif';
  ctx.fillText('Shark · Electroreception (µV)', 12, 18);
  ctx.restore();

  // ---- Q2: Alligator Jaw Ripple Domes ----
  ctx.save();
  const aCx = hw + hw * 0.5;
  const aCy = hh * 0.54;
  const dropX = aCx - 42 + Math.sin(t * 0.7) * 20;
  const dropY = aCy - 18;
  for (let i = 0; i < 4; i++) {
    const p = (t * 0.8 + i * 0.25) % 1;
    ctx.strokeStyle = `rgba(163, 230, 53, ${(1 - p) * 0.6})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(dropX, dropY, 4 + p * 75, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Jawline with dome pressure receptors
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(aCx - 58, aCy + 22);
  ctx.quadraticCurveTo(aCx, aCy + 8, aCx + 58, aCy + 22);
  ctx.stroke();
  for (let k = -4; k <= 4; k++) {
    const kx = aCx + k * 12;
    const ky = aCy + 16 + Math.abs(k) * 1.4;
    const d = Math.hypot(kx - dropX, ky - dropY);
    const wave = Math.max(0, Math.sin(d * 0.22 - t * 6.5));
    ctx.fillStyle = `rgba(52, 211, 153, ${0.25 + wave * 0.75})`;
    ctx.beginPath();
    ctx.arc(kx, ky, 2.5 + wave * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f1f5fb';
  ctx.font = '700 11px Inter, system-ui, sans-serif';
  ctx.fillText('Alligator · Ripple Dome Receptors', hw + 12, 18);
  ctx.restore();

  // ---- Q3: Barn Owl Asymmetric Ears (Δt localization) ----
  ctx.save();
  const oCx = hw * 0.5;
  const oCy = hh + hh * 0.56;
  const preyX = oCx + Math.sin(t * 0.9) * 58;
  const preyY = oCy + 34;
  ctx.fillStyle = '#fb923c';
  ctx.beginPath();
  ctx.arc(preyX, preyY, 4.5, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const p = (t * 1.1 + i * 0.33) % 1;
    ctx.strokeStyle = `rgba(251, 146, 60, ${(1 - p) * 0.55})`;
    ctx.beginPath();
    ctx.arc(preyX, preyY, 6 + p * 65, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Owl head disc with offset L/R ear openings
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(oCx, oCy - 12, 26, 0, Math.PI * 2);
  ctx.fill();
  const lEar = { x: oCx - 24, y: oCy - 6 }; // lower
  const rEar = { x: oCx + 24, y: oCy - 20 }; // higher!
  const dl = Math.hypot(lEar.x - preyX, lEar.y - preyY);
  const dr = Math.hypot(rEar.x - preyX, rEar.y - preyY);
  const dtUs = Math.round((dl - dr) * 2.9);
  for (const ear of [lEar, rEar]) {
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(ear.x, ear.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f1f5fb';
  ctx.font = '700 11px Inter, system-ui, sans-serif';
  ctx.fillText(`Owl · Asymmetric Ears (Δt ≈ ${dtUs >= 0 ? '+' : ''}${dtUs} µs)`, 12, hh + 18);
  ctx.restore();

  // ---- Q4: Chameleon Independent Turrets → Stereo Lock ----
  ctx.save();
  const cCx = hw + hw * 0.5;
  const cCy = hh + hh * 0.56;
  const lockPhase = Math.sin(t * 0.75) > 0.25;
  const flyX = cCx + Math.sin(t * 1.4) * 32;
  const flyY = cCy - 28 + Math.cos(t * 2.3) * 10;
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(flyX, flyY, 4, 0, Math.PI * 2);
  ctx.fill();

  const lAng = lockPhase ? Math.atan2(flyY - (cCy + 14), flyX - (cCx - 26)) : -2.1 + Math.sin(t * 1.8) * 0.7;
  const rAng = lockPhase ? Math.atan2(flyY - (cCy + 14), flyX - (cCx + 26)) : -0.9 + Math.cos(t * 2.2) * 0.7;

  for (const [ex, ang] of [[cCx - 26, lAng], [cCx + 26, rAng]]) {
    const ey = cCy + 14;
    // Sight beam
    ctx.strokeStyle = lockPhase ? 'rgba(52, 211, 153, 0.7)' : 'rgba(182, 197, 218, 0.32)';
    ctx.lineWidth = lockPhase ? 2 : 1.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex + Math.cos(ang) * 58, ey + Math.sin(ang) * 58);
    ctx.stroke();
    ctx.setLineDash([]);
    // Turret eye sphere
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(ex, ey, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = lockPhase ? '#34d399' : '#38bdf8';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#020408';
    ctx.beginPath();
    ctx.arc(ex + Math.cos(ang) * 6, ey + Math.sin(ang) * 6, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f1f5fb';
  ctx.font = '700 11px Inter, system-ui, sans-serif';
  ctx.fillText(lockPhase ? 'Chameleon · Stereo Telephoto LOCK!' : 'Chameleon · Independent Scan', hw + 12, hh + 18);
  ctx.restore();
}
