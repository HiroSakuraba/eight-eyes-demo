# Eight Ways to Build an Eye

An interactive Three.js (WebGL2) + Vite demo exploring eight animal eye optical designs, their spectral & temporal vision ranges, and particle-motion / ultrasonic hearing.

**Live demo:** https://hirosakuraba.github.io/eight-eyes-demo/

## Features

- **3D Eye Optics** — Interactive cutaway 3D models with real-time ray tracing (shadow sorting, Snell's law refraction, concave reflection, and orthogonal mirror boxes), animated photon pulses, draggable light-source orbs (two points, parallel sun, dim light), and a live retinal irradiance profile graph for:
  - **Nautilus** (pinhole)
  - **Ark clam** (dark shadow-sorting tubes)
  - **Octopus** (sliding spherical ball lens)
  - **Human** (cornea + deformable crystalline lens)
  - **Bee** (apposition compound eye)
  - **Moth** (superposition compound eye with dark/light adaptation toggle)
  - **Scallop** (concave argentea mirror + dual retinas, Michael Land 1965)
  - **Lobster / crayfish** (square orthogonal mirror boxes, Klaus Vogt 1975)
- **Animal Vision** — Live GLSL shader preview simulating spatial sampling, UV–visible spectral sensitivity (including hidden flower UV nectar guides), critical flicker fusion (CFF) on a strobe beacon, bokeh blur, polarization, a thermal IR pit overlay (pit viper / python), and a draggable split-screen comparison against another eye. Four procedural scenes: Test Chart, Flower Meadow, Deep Ocean, and Moonlit Night.
- **Webcam / photo input** — Point your webcam at the world, or upload a photo, and see it through the selected animal's vision simulation.
- **Particle Hearing** — 3D near-field particle-velocity simulation (`1/r²`) with animated models for Crayfish sensory hair, Octopus statocyst/statolith (2nd-order oscillator), Bee antenna (Johnston's organ), Moth tympanal membrane (up to 300 kHz), and the Human ear (cochlea), with source distance/angle controls, bio-acoustic presets (predator thump, ripple burst, waggle dance, speech, bat chirp), an oscilloscope readout, and an optional Web Audio tone preview.
- **26-Species Sensory Atlas** — A searchable, filterable atlas (mammals, birds, reptiles, fish, insects) with each species' optics, CFF, spectral peaks, and hearing range; any species can be loaded live into the Vision and Hearing simulators.
- **Bio-Lab** — Six live animations: CFF Race, Hearing Sweep, Pupils & Tilt, λ Rainbow Scan, 6th Senses, and the thermal IR pit overlay.
- **Compare & learn** — A radar trade-off chart comparing two eyes, an "engineering twin" for each design (the human technology that converged on the same trick), a guided 8-step tour of the designs, and a quiz with four challenges.

## Local Development

```bash
npm install
npm run dev
```

Then open the Vite dev URL (default http://localhost:5173/).

## Build

```bash
npm run build
npm run preview
```

Automatically deployed to GitHub Pages via `.github/workflows/deploy.yml` on push to `main`.

## Project Layout

```
index.html                  Page shell and UI markup
src/main.js                 App wiring: modes, tour, quiz, atlas, Bio-Lab
src/data/animals.js         The 8 eye designs and their parameters
src/data/speciesAtlas.js    The 26-species sensory atlas data
src/optics/eyeScene.js      3D cutaway eye models (Three.js)
src/optics/rayPhysics.js    Ray tracing through each optical design
src/vision/visionPreview.js GLSL animal-vision shader, scenes, webcam/photo
src/hearing/hearingScene.js 3D hearing-sensor simulation
src/components/             Bio-Lab animations, radar chart, quiz challenges
src/style.css               Observatory palette and layout
```

## License

MIT — see [LICENSE](LICENSE).
