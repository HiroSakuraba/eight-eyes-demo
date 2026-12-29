# Eight Ways to Build an Eye

An interactive Three.js (WebGL2) + Vite demo exploring eight animal eye optical designs, their spectral & temporal vision ranges, and particle-motion / ultrasonic hearing.

## Features

- **3D Eye Optics** — Interactive cutaway 3D models with real-time ray tracing (shadow sorting, Snell's law refraction, concave reflection, and orthogonal mirror boxes), animated photon pulses, and a live retinal irradiance profile graph for:
  - **Nautilus** (pinhole)
  - **Ark clam** (dark shadow-sorting tubes)
  - **Octopus** (sliding spherical ball lens)
  - **Human** (cornea + deformable crystalline lens)
  - **Bee** (apposition compound eye)
  - **Moth** (superposition compound eye with dark/light adaptation toggle)
  - **Scallop** (concave argentea mirror + dual retinas, Michael Land 1965)
  - **Lobster / crayfish** (square orthogonal mirror boxes, Klaus Vogt 1975)
- **Animal Vision** — Live GLSL shader preview simulating spatial sampling, UV–visible spectral sensitivity (including hidden flower UV nectar guides), critical flicker fusion (CFF) on a strobe beacon, and side-by-side Human comparison.
- **Particle Hearing** — 3D near-field particle-velocity simulation (`1/r²`) with animated models for Crayfish sensory hair, Octopus statocyst/statolith (2nd-order oscillator), Bee antenna (Johnston's organ), and Moth tympanal membrane (up to 300 kHz), plus an optional Web Audio tone preview.

## Local Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run preview
```

Automatically deployed to GitHub Pages via `.github/workflows/deploy.yml` on push to `main`.
