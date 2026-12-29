// Reusable UI widgets: 5-axis Evolutionary Trade-Offs Radar Chart
// + Interactive Mini-Challenges controller.

export function drawRadarChart(canvas, animal, compareAnimal = null) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.52;
  const maxR = Math.min(w, h) * 0.34;

  const axes = [
    { key: 'resolution',  label: 'Resolution' },
    { key: 'sensitivity', label: 'Dim Light' },
    { key: 'speed',       label: 'Speed (CFF)' },
    { key: 'spectrum',    label: 'Color / UV' },
    { key: 'fov',         label: 'Field of View' },
  ];

  const n = axes.length;
  const angleAt = (i) => -Math.PI * 0.5 + (i / n) * Math.PI * 2;

  // Concentric pentagon grid rings
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  for (const ring of [0.25, 0.5, 0.75, 1.0]) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = angleAt(i);
      const x = cx + Math.cos(a) * maxR * ring;
      const y = cy + Math.sin(a) * maxR * ring;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Axis spokes + crisp labels
  ctx.font = '600 9px Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < n; i++) {
    const a = angleAt(i);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
    ctx.stroke();

    const lx = cx + Math.cos(a) * (maxR + 22);
    const ly = cy + Math.sin(a) * (maxR + 16);
    ctx.fillText(axes[i].label, lx, ly);
  }

  const drawPoly = (scores, stroke, fill) => {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = angleAt(i);
      const r = (scores[axes[i].key] / 100) * maxR;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  };

  if (compareAnimal && compareAnimal.id !== animal.id) {
    drawPoly(compareAnimal.scores, 'rgba(251, 191, 36, 0.85)', 'rgba(251, 191, 36, 0.14)');
  }
  drawPoly(animal.scores, '#7dd3fc', 'rgba(125, 211, 252, 0.24)');
}

// ---------- Mini-Challenges Data ----------
export const CHALLENGES = [
  {
    id: 'flicker',
    badge: 'CFF Quiz',
    title: 'Beat the Flicker Test',
    prompt: 'A neon beacon flashes at 120 Hz. Which of these animals STILL perceives it as distinct flickering rather than steady light?',
    options: [
      { label: 'Human (~55 Hz CFF)', correct: false },
      { label: 'Crayfish (~53 Hz CFF)', correct: false },
      { label: 'Honeybee (~200 Hz CFF)', correct: true },
      { label: 'Octopus (~72 Hz CFF)', correct: false },
    ],
    explain: 'At 120 Hz, humans, crayfish, and octopuses all fuse the beacon into a steady glow — only the honeybee (~200 Hz CFF) sees every individual flash!',
    actionLabel: 'Test in Vision Tab →',
  },
  {
    id: 'uv',
    badge: 'Spectral',
    title: 'UV Flower Detective',
    prompt: 'In the sunlit Flower Meadow, there is a bright yellow daisy, a violet bloom, and a vivid red poppy. Which flower effectively vanishes into dark shadow for a honeybee?',
    options: [
      { label: 'The yellow daisy', correct: false },
      { label: 'The violet bloom', correct: false },
      { label: 'The deep-red poppy', correct: true },
      { label: 'All three vanish', correct: false },
    ],
    explain: 'Bees see UV (344 nm), blue (436 nm), and green (548 nm) — they lack a red receptor! Pure deep-red flowers look dark to bees unless they also reflect UV.',
    actionLabel: 'See Meadow Comparison →',
  },
  {
    id: 'hearing',
    badge: 'Acoustics',
    title: 'Who Heard That?',
    prompt: 'A predator emits a crisp ultrasonic FM sweep dropping from 120 kHz down to 40 kHz in pitch-black air. Which sensor lights up?',
    options: [
      { label: 'Octopus statocyst (1–100 Hz)', correct: false },
      { label: 'Human cochlea (20 Hz–20 kHz)', correct: false },
      { label: 'Bee antenna (~275 Hz)', correct: false },
      { label: 'Wax moth tympanum (up to 300 kHz)', correct: true },
    ],
    explain: 'Both humans and particle-motion sensors are completely deaf at 120 kHz. The greater wax moth’s tympanal ear hears nearly 300 kHz to evade bats!',
    actionLabel: 'Play Bat Chirp Preset →',
  },
  {
    id: 'focus',
    badge: 'Optics',
    title: 'Be the Focus Doctor',
    prompt: 'An octopus swims close to a glowing pair of bioluminescent dots, but the image is slightly soft. How does the octopus bring them into sharp focus?',
    options: [
      { label: 'Squishes its cornea flatter', correct: false },
      { label: 'Slides its rigid ball lens forward/back', correct: true },
      { label: 'Spins its mirror boxes 45°', correct: false },
      { label: 'Opens its pinhole wider', correct: false },
    ],
    explain: 'Seawater matches the cornea’s index, so the spherical ball lens does all the bending. Like a camera lens, it translates back and forth to focus!',
    actionLabel: 'Try Sliding the Ball Lens →',
  },
];
