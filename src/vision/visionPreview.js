import * as THREE from 'three';

// Full-screen Three.js WebGL shader view simulating "Through the Animal's Eyes":
// - Procedural scene containing a flower with hidden UV nectar guides,
//   high-contrast radial resolution chart, red/blue/green markers, deep-water
//   silhouettes, and a live flickering strobe beacon whose perceived flicker
//   fuses smoothly when frequency exceeds the animal's CFF.
// - Supports split-screen comparison against Human trichromatic reference.

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform vec2 uResolution;
  uniform float uTime;
  uniform int uMode;          // 0..7 matching ANIMALS array
  uniform float uStrobeHz;
  uniform float uCffHz;
  uniform float uLight;
  uniform float uFocus;
  uniform float uSplit;       // 0..1
  uniform int uCompare;       // 0 or 1
  uniform int uInvert;        // 0 or 1

  const float PI = 3.14159265359;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  // Computes physical radiance in 4 bands: vec4(R, G, B, UV)
  // Strobe modulation is passed in so each animal computes its OWN CFF response.
  vec4 sampleWorld(vec2 uv, float strobeMod, float lightScale) {
    vec2 p = uv * 2.0 - 1.0;
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    // Keep world framed inside a comfortable region
    vec2 wp = vec2(p.x * min(aspect, 1.75), p.y);

    // Rich dark-to-teal natural meadow/water gradient backdrop
    float sky = smoothstep(-0.9, 0.9, wp.y);
    vec3 rgb = mix(vec3(0.04, 0.09, 0.14), vec3(0.07, 0.17, 0.28), sky);
    float uvBand = 0.06 * sky;

    // Subtle moving caustic / foliage wave in background
    float wave = 0.5 + 0.5 * sin(wp.x * 5.0 + uTime * 1.1) * cos(wp.y * 4.0 - uTime * 0.7);
    rgb += vec3(0.01, 0.03, 0.045) * wave;

    // 1. FLOWER (center-left) with hidden UV nectar bullseye & guides
    vec2 fc = wp - vec2(-0.42, 0.02);
    float fr = length(fc);
    float fa = atan(fc.y, fc.x) + uTime * 0.12;
    float petalEdge = 0.24 + 0.17 * pow(abs(cos(fa * 3.0)), 0.75);
    if (fr < petalEdge) {
      float inner = smoothstep(0.08, 0.28, fr);
      vec3 petalCol = mix(vec3(0.95, 0.80, 0.12), vec3(0.98, 0.74, 0.16), inner);
      rgb = petalCol;
      // Hidden UV pattern! Dark to humans, brilliantly glowing to bees & moths
      float bullseye = smoothstep(0.18, 0.06, fr);
      float nectarGuide = pow(max(0.0, cos(fa * 6.0)), 8.0) * smoothstep(0.36, 0.12, fr);
      uvBand = 0.95 * bullseye + 0.85 * nectarGuide + 0.18 * (1.0 - bullseye);
      // Center stamen dot
      if (fr < 0.085) {
        rgb = vec3(0.32, 0.16, 0.04);
        uvBand = 0.05;
      }
    }

    // 2. RED BERRY / TARGET (bottom-left) — tests red sensitivity (dark to bees!)
    vec2 rc = wp - vec2(-0.82, -0.45);
    float rr = length(rc);
    if (rr < 0.16) {
      float shade = 0.65 + 0.35 * (1.0 - rr / 0.16);
      rgb = vec3(0.96, 0.10, 0.14) * shade;
      uvBand = 0.02;
    }

    // 3. HIGH-CONTRAST RESOLUTION CHART (center-right)
    vec2 tc = wp - vec2(0.46, -0.26);
    if (abs(tc.x) < 0.26 && abs(tc.y) < 0.26) {
      float chk = mod(floor(tc.x * 16.0) + floor(tc.y * 16.0), 2.0);
      float stripe = smoothstep(-0.08, 0.08, sin(tc.y * 65.0));
      float pat = tc.x < 0.0 ? chk : stripe;
      rgb = mix(vec3(0.06, 0.08, 0.11), vec3(0.92, 0.95, 0.98), pat);
      uvBand = pat * 0.25;
      // Thin cyan border
      if (max(abs(tc.x), abs(tc.y)) > 0.242) {
        rgb = vec3(0.35, 0.78, 0.98);
      }
    }

    // 4. MOVING PREY / FISH SILHOUETTE (sweeping across upper-middle)
    vec2 mc = wp - vec2(sin(uTime * 0.85) * 0.78, 0.56 + cos(uTime * 1.4) * 0.06);
    vec2 fish = vec2(mc.x / 0.17, mc.y / 0.085);
    if (dot(fish, fish) < 1.0) {
      rgb = vec3(0.06, 0.12, 0.20);
      uvBand = 0.04;
    }
    vec2 tail = mc - vec2(cos(uTime * 0.85) >= 0.0 ? -0.17 : 0.17, 0.0);
    if (length(tail) < 0.075 && abs(tail.y) < abs(tail.x) * 0.95 + 0.02) {
      rgb = vec3(0.06, 0.12, 0.20);
    }

    // 5. FLICKERING BIOLUMINESCENT / STROBE BEACON (top-right)
    vec2 bc = wp - vec2(0.56, 0.36);
    float br = length(bc);
    float halo = exp(-br * br * 18.0);
    vec3 beaconCol = vec3(0.28, 0.92, 1.0);
    rgb += beaconCol * halo * (0.28 + 1.05 * strobeMod);
    uvBand += 0.65 * halo * strobeMod;
    if (br < 0.115) {
      rgb = mix(vec3(0.08, 0.22, 0.30), vec3(0.88, 1.0, 1.0), strobeMod);
      uvBand = 0.9 * strobeMod;
    }

    // 6. DEEP-BLUE GLOWING DOT (bottom-right)
    vec2 dc = wp - vec2(0.86, -0.45);
    float dr = length(dc);
    if (dr < 0.12) {
      rgb = vec3(0.14, 0.54, 1.0);
      uvBand = 0.45;
    }

    return vec4(rgb * lightScale, uvBand * lightScale);
  }

  // Perceived flicker modulation based on stimulus strobe vs animal's CFF.
  // Visually slowed down so users can directly compare flickering (<CFF) vs fused (>=CFF)!
  float getStrobeMod(float cff) {
    float ratio = uStrobeHz / max(cff, 1.0);
    // Modulation depth collapses smoothly to 0 as strobe hits CFF
    float depth = clamp(1.0 - smoothstep(0.62, 1.02, ratio), 0.0, 1.0);
    // Visual display frequency scaled down cleanly so it's readable on a 60 Hz monitor
    float visHz = mix(2.0, 14.0, clamp(uStrobeHz / 220.0, 0.0, 1.0));
    float wave = 0.5 + 0.5 * sin(uTime * visHz * 2.0 * PI);
    return mix(0.55, wave, depth);
  }

  // Spectral remapping from (R, G, B, UV) into display sRGB
  vec3 mapSpectrum(vec4 bands, int mode) {
    float r = bands.r;
    float g = bands.g;
    float b = bands.b;
    float uv = bands.a;

    if (mode == 0) {
      // Nautilus: monochromatic 466 nm deep blue
      float lum = b * 0.72 + g * 0.28 + r * 0.04;
      return vec3(0.12, 0.56, 1.0) * lum * 1.15;
    }
    if (mode == 1) {
      // Ark clam: coarse blue-green luminance detector
      float lum = g * 0.52 + b * 0.42 + r * 0.06;
      return vec3(0.18, 0.85, 0.76) * lum;
    }
    if (mode == 2) {
      // Octopus: monochromatic 478 nm blue-green
      float lum = b * 0.56 + g * 0.40 + r * 0.04;
      return vec3(0.22, 0.84, 0.96) * lum * 1.15;
    }
    if (mode == 3) {
      // Human: S-M-L trichromatic (blind to UV!)
      return vec3(r, g, b);
    }
    if (mode == 4) {
      // Bee: UV–blue–green trichromatic (poor deep-red sensitivity!)
      // Remap bee UV->magenta-violet, blue->cyan-blue, green->warm yellow-green
      float beeUV = uv;
      float beeB = b * 0.88 + g * 0.10;
      float beeG = g * 0.86 + r * 0.16;
      vec3 col = vec3(beeUV * 0.98 + beeG * 0.34, beeG * 0.92 + beeB * 0.18, beeUV * 1.0 + beeB * 0.95);
      // Darken pure deep red patches where bees are nearly blind
      col *= mix(1.0, 0.32, smoothstep(0.45, 0.85, r - g - b));
      return col;
    }
    if (mode == 5) {
      // Moth: brighter nocturnal UV + blue-green
      float mUV = uv;
      float mBG = g * 0.58 + b * 0.42;
      return vec3(mUV * 0.85 + r * 0.14, mBG * 1.08, mUV * 0.92 + b * 0.85);
    }
    if (mode == 6) {
      // Scallop: dual-retina offset peaks 480 nm (cyan-blue) & 540 nm (green)
      float p480 = b * 0.68 + g * 0.32;
      float p540 = g * 0.78 + r * 0.18;
      return vec3(p540 * 0.25, p540 * 0.92 + p480 * 0.25, p480 * 1.02);
    }
    // mode == 7: Lobster / crayfish (green / yellow-green + weak UV)
    float lG = g * 0.74 + r * 0.36 + b * 0.08;
    return vec3(lG * 0.58 + uv * 0.35, lG * 0.96, lG * 0.20 + uv * 0.55);
  }

  // Soft 9-tap box/gaussian blur helper
  vec4 sampleBlurred(vec2 uv, float radius, float strobe, float light) {
    vec4 acc = vec4(0.0);
    acc += sampleWorld(uv, strobe, light) * 0.20;
    acc += sampleWorld(uv + vec2( radius,  0.0), strobe, light) * 0.11;
    acc += sampleWorld(uv + vec2(-radius,  0.0), strobe, light) * 0.11;
    acc += sampleWorld(uv + vec2( 0.0,  radius), strobe, light) * 0.11;
    acc += sampleWorld(uv + vec2( 0.0, -radius), strobe, light) * 0.11;
    acc += sampleWorld(uv + vec2( radius,  radius) * 0.707, strobe, light) * 0.09;
    acc += sampleWorld(uv + vec2(-radius,  radius) * 0.707, strobe, light) * 0.09;
    acc += sampleWorld(uv + vec2( radius, -radius) * 0.707, strobe, light) * 0.09;
    acc += sampleWorld(uv + vec2(-radius, -radius) * 0.707, strobe, light) * 0.09;
    return acc;
  }

  // Hexagonal cell center for apposition / superposition bee & moth mosaic
  vec2 hexSnap(vec2 uv, float scale, out float edgeDist) {
    vec2 s = vec2(1.0, 1.7320508);
    vec2 p = uv * scale;
    vec4 hC = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
    vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s);
    vec2 local = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw;
    vec2 center = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? hC.xy * s : (hC.zw + 0.5) * s;
    edgeDist = length(local);
    return center / scale;
  }

  vec3 renderForMode(vec2 uv, int mode, float cff) {
    float strobe = getStrobeMod(cff);
    vec2 sampleUv = (uInvert == 1 && (mode == 0 || mode == 2 || mode == 3 || mode == 6))
      ? vec2(1.0 - uv.x, 1.0 - uv.y)
      : uv;

    // Slight dimness modeling for pinhole vs superposition
    float light = uLight;
    vec4 bands;

    if (mode == 0) {
      // Nautilus: pinhole blur scales with aperture slider (focus), very dim
      float blurR = mix(0.014, 0.068, uFocus);
      float bright = mix(0.32, 0.92, uFocus);
      bands = sampleBlurred(sampleUv, blurR, strobe, light * bright);
    } else if (mode == 1) {
      // Ark clam: very coarse directional tube grid
      float cols = mix(10.0, 22.0, 1.0 - uFocus * 0.5);
      vec2 grid = (floor(sampleUv * cols) + 0.5) / cols;
      vec2 local = fract(sampleUv * cols) - 0.5;
      float mask = smoothstep(0.49, 0.34, length(local));
      bands = sampleBlurred(grid, 0.032, strobe, light) * mask;
    } else if (mode == 2) {
      // Octopus: ball lens, sharpest near uFocus = 0.55
      float defocus = abs(uFocus - 0.55) * 0.085;
      bands = sampleBlurred(sampleUv, 0.002 + defocus, strobe, light * 1.05);
    } else if (mode == 3) {
      // Human: sharp cornea + lens accommodation
      float defocus = abs(uFocus - 0.55) * 0.06;
      bands = sampleBlurred(sampleUv, 0.001 + defocus, strobe, light);
    } else if (mode == 4) {
      // Bee: crisp hexagonal apposition mosaic
      float edgeDist = 0.0;
      float facetCount = mix(30.0, 56.0, uFocus);
      vec2 hUv = hexSnap(sampleUv, facetCount, edgeDist);
      float gap = smoothstep(0.56, 0.42, edgeDist);
      bands = sampleWorld(hUv, strobe, light) * mix(0.42, 1.0, gap);
    } else if (mode == 5) {
      // Moth: brighter softer superposition hexagonal mosaic (boosted in low light!)
      float edgeDist = 0.0;
      float facetCount = mix(22.0, 40.0, uFocus);
      vec2 hUv = hexSnap(sampleUv, facetCount, edgeDist);
      float gain = mix(2.2, 1.25, light);
      bands = sampleBlurred(hUv, 0.018, strobe, light * gain);
      // Mild low-light photon shot noise
      float n = (hash21(hUv * 120.0 + floor(uTime * 16.0)) - 0.5) * 0.14 * (1.0 - light * 0.65);
      bands = max(vec4(0.0), bands + vec4(n));
    } else if (mode == 6) {
      // Scallop: concave mirror reflection with slight spherical haze
      float haze = 0.008 + abs(uFocus - 0.55) * 0.065;
      vec4 core = sampleWorld(sampleUv, strobe, light);
      vec4 soft = sampleBlurred(sampleUv, haze * 1.8, strobe, light);
      bands = mix(core, soft, 0.58);
    } else {
      // Lobster / crayfish: square orthogonal mirror-box mosaic + faint cross glare!
      float cells = mix(24.0, 44.0, uFocus);
      vec2 sUv = (floor(sampleUv * cells) + 0.5) / cells;
      vec2 loc = abs(fract(sampleUv * cells) - 0.5);
      float border = smoothstep(0.50, 0.40, max(loc.x, loc.y));
      vec4 mainB = sampleBlurred(sUv, 0.010, strobe, light * 1.15);
      // Signature faint orthogonal cross-glare from square mirror boxes
      vec4 crossH = sampleWorld(sampleUv + vec2(0.032, 0.0), strobe, light) + sampleWorld(sampleUv - vec2(0.032, 0.0), strobe, light);
      vec4 crossV = sampleWorld(sampleUv + vec2(0.0, 0.032), strobe, light) + sampleWorld(sampleUv - vec2(0.0, 0.032), strobe, light);
      bands = (mainB + (crossH + crossV) * 0.055) * mix(0.62, 1.0, border);
    }

    vec3 col = mapSpectrum(bands, mode);
    // Subtle dark vignette like an eye field of view
    float vig = smoothstep(1.18, 0.55, length(uv * 2.0 - 1.0));
    return col * mix(0.68, 1.0, vig);
  }

  void main() {
    vec3 color;
    if (uCompare == 1 && vUv.x < uSplit) {
      color = renderForMode(vUv, 3, 55.0);
    } else {
      color = renderForMode(vUv, uMode, uCffHz);
    }

    // Crisp split divider line
    if (uCompare == 1) {
      float dx = abs(vUv.x - uSplit) * uResolution.x;
      if (dx < 1.5) {
        color = vec3(0.49, 0.83, 0.99);
      }
    }

    // Tone curve & gentle sRGB lift
    color = pow(clamp(color, 0.0, 1.0), vec3(0.92));
    gl_FragColor = vec4(color, 1.0);
  }
`;

export class VisionPreview {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.uniforms = {
      uResolution: { value: new THREE.Vector2(800, 600) },
      uTime: { value: 0 },
      uMode: { value: 0 },
      uStrobeHz: { value: 60 },
      uCffHz: { value: 55 },
      uLight: { value: 0.85 },
      uFocus: { value: 0.55 },
      uSplit: { value: 0.45 },
      uCompare: { value: 1 },
      uInvert: { value: 0 },
    };

    const geo = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.scene.add(this.mesh);
  }

  setAnimal(animal) {
    this.uniforms.uMode.value = animal.sensory.visionMode;
    this.uniforms.uCffHz.value = animal.sensory.cffHz;
  }

  setParams(p) {
    if (p.strobeHz !== undefined) this.uniforms.uStrobeHz.value = p.strobeHz;
    if (p.light !== undefined) this.uniforms.uLight.value = p.light;
    if (p.focus !== undefined) this.uniforms.uFocus.value = p.focus;
    if (p.split !== undefined) this.uniforms.uSplit.value = p.split;
    if (p.compare !== undefined) this.uniforms.uCompare.value = p.compare ? 1 : 0;
    if (p.invert !== undefined) this.uniforms.uInvert.value = p.invert ? 1 : 0;
  }

  resize(w, h) {
    this.uniforms.uResolution.value.set(w, h);
  }

  update(dt) {
    this.uniforms.uTime.value += dt;
  }

  render(renderer) {
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

// Helper to draw spectral sensitivity curve into the overlay mini-canvas
export function drawSpectrumCanvas(canvas, animal) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Subtle rainbow spectrum strip along the bottom (320 nm UV → 700 nm red)
  const nmMin = 300;
  const nmMax = 700;
  const barY = h - 10;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, '#581c87');   // UV 300
  grad.addColorStop(0.18, '#a855f7');  // 370 UV/violet
  grad.addColorStop(0.32, '#3b82f6');  // 430 blue
  grad.addColorStop(0.48, '#06b6d4');  // 490 cyan
  grad.addColorStop(0.60, '#22c55e');  // 540 green
  grad.addColorStop(0.74, '#eab308');  // 595 yellow
  grad.addColorStop(0.88, '#ef4444');  // 650 red
  grad.addColorStop(1.0, '#450a0a');   // 700 deep red
  ctx.fillStyle = grad;
  ctx.fillRect(0, barY, w, 6);

  // UV divider line at 380 nm
  const uvX = ((380 - nmMin) / (nmMax - nmMin)) * w;
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)';
  ctx.setLineDash([2, 2]);
  ctx.beginPath();
  ctx.moveTo(uvX, 4);
  ctx.lineTo(uvX, barY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(192, 132, 252, 0.75)';
  ctx.font = '9px JetBrains Mono, monospace';
  ctx.fillText('UV', 4, 11);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.fillText('Visible', uvX + 4, 11);

  // Draw Gaussian tuning curves for each peak
  for (const peak of animal.sensory.peaks) {
    ctx.strokeStyle = peak.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const nm = nmMin + (x / w) * (nmMax - nmMin);
      const bw = peak.nm < 400 ? 28 : 42;
      const v = Math.exp(-((nm - peak.nm) ** 2) / (2 * bw * bw));
      const y = barY - 3 - v * (barY - 17);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    const px = ((peak.nm - nmMin) / (nmMax - nmMin)) * w;
    ctx.fillStyle = peak.color;
    ctx.font = '9px JetBrains Mono, monospace';
    ctx.fillText(peak.label, Math.min(w - 40, Math.max(2, px - 14)), barY - 26);
  }
}
