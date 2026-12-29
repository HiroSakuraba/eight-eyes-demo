import * as THREE from 'three';

// Upgraded full-screen Three.js WebGL shader view simulating "Through the Animal's Eyes":
// - 4 rich procedural scenes:
//     0: Test Chart (UV flower, red berry, resolution chart, strobe beacon, moving fish)
//     1: Flower Meadow (UV nectar guides, buzzing darting target, sunlit foliage, red poppies)
//     2: Deep Ocean (bioluminescent flashes, distance blue attenuation, looming predator shadow)
//     3: Moonlit Night (dim starry forest highlighting Moth superposition sensitivity gain)
// - 16-tap golden-angle disk bokeh kernel (eliminates boxy blur artifacts)
// - Temporal CFF motion blur on moving targets (high-CFF Bee tracks sharply; low-CFF smears)
// - Polarization overlay mode (E-vector skylight & water glare bands)
// - Scallop dual-retina mode (Proximal sustained image vs Distal motion off-response)
// - Split-screen comparison: ANY Animal vs ANY Animal (draggable directly on canvas!)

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
  uniform int uMode;           // right eye (0..7)
  uniform int uLeftMode;       // left reference eye (0..7)
  uniform float uCffHz;        // right eye CFF
  uniform float uLeftCffHz;    // left eye CFF
  uniform int uScene;          // 0=chart, 1=meadow, 2=ocean, 3=night
  uniform float uStrobeHz;
  uniform float uLight;
  uniform float uFocus;
  uniform float uSplit;        // 0..1
  uniform int uCompare;        // 0 or 1
  uniform int uInvert;         // 0 or 1
  uniform int uPolarize;       // 0 or 1
  uniform float uIrBlend;      // 0..1 Pit Viper / Python thermal IR pit overlay
  uniform int uScallopRetina;  // 0 = proximal (image), 1 = distal (motion off-response)
  uniform sampler2D uCustomTex;
  uniform int uUseCustom;
  uniform float uCustomAspect;

  const float PI = 3.14159265359;
  const float GOLDEN = 2.39996323;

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

  // Returns vec4(R, G, B, UV) AND outputs polarization degree+angle in polOut = vec2(deg, angle)
  vec4 sampleSceneAt(vec2 uv, float t, float strobeMod, float lightScale, out vec2 polOut) {
    vec2 p = uv * 2.0 - 1.0;
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 wp = vec2(p.x * min(aspect, 1.78), p.y);
    polOut = vec2(0.0);

    if (uUseCustom == 1) {
      // Aspect-preserving cover mapping for uploaded photo or live webcam
      vec2 cuv = uv - 0.5;
      float r = aspect / max(uCustomAspect, 0.2);
      if (r > 1.0) cuv.y /= r;
      else cuv.x *= r;
      cuv += 0.5;
      vec3 texRgb = texture2D(uCustomTex, clamp(cuv, 0.0, 1.0)).rgb;
      // Approximate UV reflectance from bright yellow/violet/blue features (gives fun bee contrast!)
      float uvEst = clamp(texRgb.b * 0.85 + max(0.0, texRgb.r - texRgb.g) * 0.35, 0.0, 1.0);
      // Estimate polarization from local luminance gradient & sky blue
      float lum = dot(texRgb, vec3(0.299, 0.587, 0.114));
      polOut = vec2(clamp(texRgb.b * 0.6 + abs(lum - 0.5) * 0.5, 0.0, 1.0), atan(cuv.y - 0.5, cuv.x - 0.5));
      return vec4(texRgb * lightScale, uvEst * lightScale);
    }

    vec3 rgb = vec3(0.0);
    float uvBand = 0.0;

    if (uScene == 0) {
      // ---------- SCENE 0: TEST CHART ----------
      float sky = smoothstep(-0.9, 0.9, wp.y);
      rgb = mix(vec3(0.04, 0.09, 0.14), vec3(0.08, 0.18, 0.30), sky);
      uvBand = 0.07 * sky;
      // Rayleigh sky polarization band (strongest 90 deg from simulated sun at top-left)
      float sunAng = atan(wp.y - 0.85, wp.x + 0.95);
      polOut = vec2(0.55 * sky, sunAng + PI * 0.5);

      float wave = 0.5 + 0.5 * sin(wp.x * 5.0 + t * 1.1) * cos(wp.y * 4.0 - t * 0.7);
      rgb += vec3(0.01, 0.03, 0.045) * wave;

      // Flower with hidden UV nectar bullseye & guides
      vec2 fc = wp - vec2(-0.42, 0.02);
      float fr = length(fc);
      float fa = atan(fc.y, fc.x) + t * 0.12;
      float petalEdge = 0.24 + 0.17 * pow(abs(cos(fa * 3.0)), 0.75);
      if (fr < petalEdge) {
        rgb = vec3(0.96, 0.78, 0.14);
        float bullseye = smoothstep(0.18, 0.06, fr);
        float nectarGuide = pow(max(0.0, cos(fa * 6.0)), 8.0) * smoothstep(0.36, 0.12, fr);
        uvBand = 0.95 * bullseye + 0.85 * nectarGuide + 0.16 * (1.0 - bullseye);
        polOut = vec2(0.35 * nectarGuide, fa);
        if (fr < 0.085) {
          rgb = vec3(0.32, 0.16, 0.04);
          uvBand = 0.05;
        }
      }

      // Red berry / deep-red target
      vec2 rc = wp - vec2(-0.82, -0.45);
      float rr = length(rc);
      if (rr < 0.16) {
        rgb = vec3(0.96, 0.10, 0.14) * (0.65 + 0.35 * (1.0 - rr / 0.16));
        uvBand = 0.02;
      }

      // Resolution chart (checkerboard + horizontal bars)
      vec2 tc = wp - vec2(0.46, -0.26);
      if (abs(tc.x) < 0.26 && abs(tc.y) < 0.26) {
        float chk = mod(floor(tc.x * 16.0) + floor(tc.y * 16.0), 2.0);
        float stripe = smoothstep(-0.08, 0.08, sin(tc.y * 65.0));
        float pat = tc.x < 0.0 ? chk : stripe;
        rgb = mix(vec3(0.06, 0.08, 0.11), vec3(0.92, 0.95, 0.98), pat);
        uvBand = pat * 0.24;
        if (max(abs(tc.x), abs(tc.y)) > 0.242) {
          rgb = vec3(0.35, 0.78, 0.98);
        }
      }

      // Fast moving fish / prey target (shows CFF motion blur!)
      vec2 mc = wp - vec2(sin(t * 2.1) * 0.80, 0.56 + cos(t * 3.0) * 0.05);
      vec2 fish = vec2(mc.x / 0.17, mc.y / 0.085);
      if (dot(fish, fish) < 1.0) {
        rgb = vec3(0.05, 0.11, 0.18);
        uvBand = 0.04;
        polOut = vec2(0.85, 0.35); // shiny polarized scales!
      }
      vec2 tail = mc - vec2(cos(t * 2.1) >= 0.0 ? -0.17 : 0.17, 0.0);
      if (length(tail) < 0.075 && abs(tail.y) < abs(tail.x) * 0.95 + 0.02) {
        rgb = vec3(0.05, 0.11, 0.18);
      }

      // Flickering strobe beacon
      vec2 bc = wp - vec2(0.56, 0.36);
      float br = length(bc);
      float halo = exp(-br * br * 18.0);
      rgb += vec3(0.28, 0.92, 1.0) * halo * (0.28 + 1.05 * strobeMod);
      uvBand += 0.65 * halo * strobeMod;
      if (br < 0.115) {
        rgb = mix(vec3(0.08, 0.22, 0.30), vec3(0.88, 1.0, 1.0), strobeMod);
        uvBand = 0.9 * strobeMod;
      }

      // Deep-blue marker
      vec2 dc = wp - vec2(0.86, -0.45);
      if (length(dc) < 0.12) {
        rgb = vec3(0.14, 0.54, 1.0);
        uvBand = 0.45;
      }
    } else if (uScene == 1) {
      // ---------- SCENE 1: FLOWER MEADOW ----------
      if (wp.y > -0.12) {
        float sk = smoothstep(-0.12, 1.0, wp.y);
        rgb = mix(vec3(0.32, 0.64, 0.95), vec3(0.12, 0.32, 0.72), sk);
        uvBand = 0.42 * sk + 0.18;
        float sunD = length(wp - vec2(0.75, 0.72));
        rgb += vec3(1.0, 0.94, 0.78) * exp(-sunD * sunD * 9.0);
        float eAng = atan(wp.y - 0.72, wp.x - 0.75) + PI * 0.5;
        polOut = vec2(clamp(sunD * 0.75, 0.0, 0.9), eAng);
      } else {
        float gr = smoothstep(-1.0, -0.12, wp.y);
        float blade = 0.5 + 0.5 * sin(wp.x * 38.0 + sin(wp.y * 8.0 + t * 1.4));
        rgb = mix(vec3(0.08, 0.22, 0.07), vec3(0.24, 0.52, 0.14), gr * 0.7 + blade * 0.3);
        uvBand = 0.05;
      }

      // Three flowers: large yellow daisy (strong UV bullseye), violet bloom, red poppy (dark to bee!)
      vec2 f1 = wp - vec2(-0.48, -0.22);
      float r1 = length(f1);
      float a1 = atan(f1.y, f1.x) + sin(t * 0.8) * 0.05;
      if (r1 < 0.24 + 0.13 * pow(abs(cos(a1 * 4.0)), 0.7)) {
        rgb = vec3(0.98, 0.84, 0.12);
        float bull = smoothstep(0.20, 0.07, r1);
        float stripes = pow(max(0.0, cos(a1 * 8.0)), 6.0) * smoothstep(0.35, 0.10, r1);
        uvBand = 0.95 * bull + 0.80 * stripes;
        polOut = vec2(0.4 * stripes, a1);
        if (r1 < 0.08) { rgb = vec3(0.35, 0.18, 0.04); uvBand = 0.04; }
      }

      vec2 f2 = wp - vec2(0.18, -0.36);
      float r2 = length(f2);
      float a2 = atan(f2.y, f2.x);
      if (r2 < 0.16 + 0.09 * abs(cos(a2 * 2.5))) {
        rgb = vec3(0.72, 0.36, 0.96);
        uvBand = 0.78 * smoothstep(0.24, 0.05, r2);
        polOut = vec2(0.3, a2);
      }

      vec2 f3 = wp - vec2(0.72, -0.28);
      float r3 = length(f3);
      float a3 = atan(f3.y, f3.x);
      if (r3 < 0.17 + 0.08 * abs(sin(a3 * 2.0))) {
        rgb = vec3(0.96, 0.12, 0.10);
        uvBand = 0.03; // invisible red poppy to bees!
        if (r3 < 0.055) { rgb = vec3(0.08, 0.04, 0.04); }
      }

      // Darting pollinator / beetle (shows CFF sharpness!)
      vec2 bug = wp - vec2(sin(t * 2.8) * 0.76, 0.28 + sin(t * 5.2) * 0.16);
      if (length(bug) < 0.07) {
        rgb = vec3(0.10, 0.10, 0.08);
        polOut = vec2(0.7, 0.8);
      }
      // Flickering sunlit dewdrop / strobe beacon
      vec2 dd = wp - vec2(-0.82, 0.42);
      float dr = length(dd);
      rgb += vec3(0.85, 0.96, 1.0) * exp(-dr * dr * 45.0) * (0.2 + 0.9 * strobeMod);
      uvBand += 0.6 * exp(-dr * dr * 35.0) * strobeMod;
    } else if (uScene == 2) {
      // ---------- SCENE 2: DEEP OCEAN / REEF ----------
      float depth = smoothstep(-1.0, 1.0, wp.y);
      rgb = mix(vec3(0.01, 0.03, 0.09), vec3(0.03, 0.28, 0.48), depth);
      // Underwater caustic shafts + strong horizontal Snell's window polarization!
      float shafts = pow(max(0.0, sin(wp.x * 5.5 + wp.y * 2.4 + t * 0.7)), 6.0) * depth;
      rgb += vec3(0.05, 0.24, 0.38) * shafts;
      uvBand = 0.15 * depth + 0.22 * shafts;
      polOut = vec2(0.72 * (0.4 + 0.6 * depth), 0.0); // horizontal e-vector under water

      // Silhouetted sandy sea floor & coral
      if (wp.y < -0.58 + 0.09 * sin(wp.x * 4.2)) {
        rgb = vec3(0.02, 0.05, 0.09);
        uvBand = 0.02;
      }

      // Looming predator silhouette (dramatic for Scallop & Ark clam!)
      float px = mod(t * 0.65, 3.4) - 1.7;
      vec2 sh = wp - vec2(px, 0.16 + sin(t * 1.6) * 0.08);
      vec2 body = vec2(sh.x / 0.34, sh.y / 0.13);
      if (dot(body, body) < 1.0) {
        rgb = vec3(0.01, 0.02, 0.04);
        polOut = vec2(0.88, 0.78); // silvery polarized flank
      }
      vec2 fin = sh - vec2(-0.34, 0.0);
      if (length(fin) < 0.15 && abs(fin.y) < abs(fin.x) * 1.1) {
        rgb = vec3(0.01, 0.02, 0.04);
      }

      // Bioluminescent flashing comb-jellies / blue orbs
      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        vec2 jp = vec2(sin(fi * 2.3 + t * 0.35) * 0.85, -0.25 + cos(fi * 1.7 + t * 0.28) * 0.45);
        float jr = length(wp - jp);
        float flash = i == 0 ? strobeMod : (0.5 + 0.5 * sin(t * (2.2 + fi * 0.7) + fi * 1.8));
        rgb += vec3(0.08, 0.78, 1.0) * exp(-jr * jr * 36.0) * (0.25 + 1.1 * flash);
        uvBand += 0.5 * exp(-jr * jr * 32.0) * flash;
      }
    } else {
      // ---------- SCENE 3: MOONLIT NIGHT (shows Moth superposition gain!) ----------
      float sky = smoothstep(-0.6, 1.0, wp.y);
      rgb = mix(vec3(0.01, 0.015, 0.03), vec3(0.03, 0.05, 0.11), sky);
      uvBand = 0.04 * sky;
      // Moon + faint polarization ring
      vec2 moon = wp - vec2(-0.62, 0.56);
      float mr = length(moon);
      rgb += vec3(0.28, 0.34, 0.46) * exp(-mr * mr * 42.0);
      if (mr < 0.13) { rgb = vec3(0.45, 0.50, 0.60); uvBand = 0.18; }
      polOut = vec2(0.45 * sky, atan(moon.y, moon.x) + PI * 0.5);

      // Stars
      vec2 sg = floor(wp * 16.0);
      float st = hash21(sg);
      if (st > 0.965 && wp.y > -0.2) {
        vec2 loc = fract(wp * 16.0) - 0.5;
        rgb += vec3(0.32, 0.38, 0.48) * smoothstep(0.25, 0.02, length(loc));
      }

      // Dark tree silhouettes
      float tree = -0.35 + 0.25 * sin(wp.x * 7.5) + 0.12 * cos(wp.x * 19.0);
      if (wp.y < tree) {
        rgb = vec3(0.008, 0.014, 0.018);
      }

      // Pale nocturnal jasmine blossom (high UV+blue-green reflectance in dim light!)
      vec2 fl = wp - vec2(0.38, -0.26);
      float fr = length(fl);
      float fa = atan(fl.y, fl.x);
      if (fr < 0.18 + 0.08 * cos(fa * 5.0)) {
        rgb = vec3(0.16, 0.22, 0.20);
        uvBand = 0.36;
      }

      // Faintly flickering firefly / beacon
      vec2 ff = wp - vec2(sin(t * 1.9) * 0.55 + 0.1, 0.14 + cos(t * 2.7) * 0.18);
      float ffr = length(ff);
      rgb += vec3(0.26, 0.45, 0.14) * exp(-ffr * ffr * 45.0) * (0.2 + 0.9 * strobeMod);
      uvBand += 0.25 * exp(-ffr * ffr * 40.0) * strobeMod;
    }

    // Dim everything gently for the moonlit night scene so Moth superposition gain pops dramatically
    float nightDim = uScene == 3 ? 0.55 : 1.0;
    return vec4(rgb * lightScale * nightDim, uvBand * lightScale * nightDim);
  }

  float getStrobeMod(float cff) {
    float ratio = uStrobeHz / max(cff, 1.0);
    float depth = clamp(1.0 - smoothstep(0.62, 1.02, ratio), 0.0, 1.0);
    float visHz = mix(2.0, 14.0, clamp(uStrobeHz / 220.0, 0.0, 1.0));
    float wave = 0.5 + 0.5 * sin(uTime * visHz * 2.0 * PI);
    return mix(0.55, wave, depth);
  }

  // Temporal persistence / motion blur coupled to CFF!
  // Higher CFF (Bee ~200 Hz) → crisp instant frame. Lower CFF (Crayfish ~53 Hz) → motion smear.
  vec4 sampleWorld(vec2 uv, float strobeMod, float lightScale, float cff, out vec2 polOut) {
    float lag = clamp((195.0 - cff) / 160.0, 0.0, 1.0) * 0.14;
    if (lag < 0.015) {
      return sampleSceneAt(uv, uTime, strobeMod, lightScale, polOut);
    }
    vec2 p0, p1, p2, p3;
    vec4 c0 = sampleSceneAt(uv, uTime, strobeMod, lightScale, p0);
    vec4 c1 = sampleSceneAt(uv, uTime - lag * 0.35, strobeMod, lightScale, p1);
    vec4 c2 = sampleSceneAt(uv, uTime - lag * 0.70, strobeMod, lightScale, p2);
    vec4 c3 = sampleSceneAt(uv, uTime - lag * 1.05, strobeMod, lightScale, p3);
    polOut = p0;
    return c0 * 0.44 + c1 * 0.27 + c2 * 0.18 + c3 * 0.11;
  }

  // 16-tap golden-angle Poisson disk bokeh blur (smooth optical PSF, zero boxy artifacts)
  vec4 sampleBokeh(vec2 uv, float radius, float strobe, float light, float cff, out vec2 polOut) {
    polOut = vec2(0.0);
    if (radius < 0.0015) {
      return sampleWorld(uv, strobe, light, cff, polOut);
    }
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 rad = vec2(radius / max(aspect, 0.5), radius);
    vec4 acc = vec4(0.0);
    vec2 dummyPol;
    for (int i = 0; i < 16; i++) {
      float fi = float(i);
      float r = sqrt((fi + 0.5) / 16.0);
      float a = fi * GOLDEN;
      vec2 off = vec2(cos(a), sin(a)) * r * rad;
      vec2 p;
      acc += sampleWorld(uv + off, strobe, light, cff, p);
      if (i == 0) polOut = p;
    }
    dummyPol = polOut;
    return acc / 16.0;
  }

  // Spectral remapping from (R, G, B, UV) into display sRGB
  vec3 mapSpectrum(vec4 bands, int mode) {
    float r = bands.r;
    float g = bands.g;
    float b = bands.b;
    float uv = bands.a;

    if (mode == 0) {
      float lum = b * 0.72 + g * 0.28 + r * 0.04;
      return vec3(0.12, 0.56, 1.0) * lum * 1.15;
    }
    if (mode == 1) {
      float lum = g * 0.52 + b * 0.42 + r * 0.06;
      return vec3(0.18, 0.85, 0.76) * lum;
    }
    if (mode == 2) {
      float lum = b * 0.56 + g * 0.40 + r * 0.04;
      return vec3(0.22, 0.84, 0.96) * lum * 1.15;
    }
    if (mode == 3) {
      return vec3(r, g, b);
    }
    if (mode == 4) {
      float beeUV = uv;
      float beeB = b * 0.88 + g * 0.10;
      float beeG = g * 0.86 + r * 0.16;
      vec3 col = vec3(beeUV * 0.98 + beeG * 0.34, beeG * 0.92 + beeB * 0.18, beeUV * 1.0 + beeB * 0.95);
      col *= mix(1.0, 0.30, smoothstep(0.45, 0.85, r - g - b));
      return col;
    }
    if (mode == 5) {
      float mUV = uv;
      float mBG = g * 0.58 + b * 0.42;
      return vec3(mUV * 0.85 + r * 0.14, mBG * 1.08, mUV * 0.92 + b * 0.85);
    }
    if (mode == 6) {
      float p480 = b * 0.68 + g * 0.32;
      float p540 = g * 0.78 + r * 0.18;
      return vec3(p540 * 0.25, p540 * 0.92 + p480 * 0.25, p480 * 1.02);
    }
    float lG = g * 0.74 + r * 0.36 + b * 0.08;
    return vec3(lG * 0.58 + uv * 0.35, lG * 0.96, lG * 0.20 + uv * 0.55);
  }

  // Hexagonal cell snap for Bee / Moth compound eye mosaics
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

    float light = uLight;
    vec4 bands;
    vec2 pol = vec2(0.0);

    if (mode == 0) {
      float blurR = mix(0.015, 0.072, uFocus);
      float bright = mix(0.30, 0.92, uFocus);
      bands = sampleBokeh(sampleUv, blurR, strobe, light * bright, cff, pol);
    } else if (mode == 1) {
      float cols = mix(10.0, 22.0, 1.0 - uFocus * 0.5);
      vec2 grid = (floor(sampleUv * cols) + 0.5) / cols;
      vec2 local = fract(sampleUv * cols) - 0.5;
      float mask = smoothstep(0.49, 0.34, length(local));
      bands = sampleBokeh(grid, 0.030, strobe, light, cff, pol) * mask;
    } else if (mode == 2) {
      float defocus = abs(uFocus - 0.55) * 0.088;
      bands = sampleBokeh(sampleUv, 0.001 + defocus, strobe, light * 1.05, cff, pol);
    } else if (mode == 3) {
      float defocus = abs(uFocus - 0.55) * 0.065;
      bands = sampleBokeh(sampleUv, 0.001 + defocus, strobe, light, cff, pol);
    } else if (mode == 4) {
      float edgeDist = 0.0;
      float facetCount = mix(30.0, 56.0, uFocus);
      vec2 hUv = hexSnap(sampleUv, facetCount, edgeDist);
      float gap = smoothstep(0.56, 0.42, edgeDist);
      bands = sampleWorld(hUv, strobe, light, cff, pol) * mix(0.42, 1.0, gap);
    } else if (mode == 5) {
      float edgeDist = 0.0;
      float facetCount = mix(22.0, 40.0, uFocus);
      vec2 hUv = hexSnap(sampleUv, facetCount, edgeDist);
      // Huge low-light sensitivity boost for superposition eyes in moonlit night!
      float gain = uScene == 3 ? mix(4.2, 2.5, light) : mix(2.2, 1.25, light);
      bands = sampleBokeh(hUv, 0.018, strobe, light * gain, cff, pol);
      float n = (hash21(hUv * 120.0 + floor(uTime * 16.0)) - 0.5) * 0.12 * (1.0 - light * 0.65);
      bands = max(vec4(0.0), bands + vec4(n));
    } else if (mode == 6) {
      // Scallop: Proximal sustained image vs Distal motion "off-response" edge detector!
      if (uScallopRetina == 1) {
        vec2 pNow, pPrev;
        vec4 nowB = sampleBokeh(sampleUv, 0.012, strobe, light, cff, pNow);
        vec4 prevB = sampleSceneAt(sampleUv, uTime - 0.14, strobe, light, pPrev);
        float diff = length(nowB.gb - prevB.gb) * 3.8;
        float lumEdge = length(nowB.gb - sampleSceneAt(sampleUv + vec2(0.012, 0.0), uTime, strobe, light, pPrev).gb) * 2.2;
        bands = vec4(diff * 0.25, diff * 0.95 + lumEdge * 0.55, lumEdge * 0.95 + nowB.b * 0.14, 0.0);
        pol = pNow;
      } else {
        float haze = 0.008 + abs(uFocus - 0.55) * 0.068;
        vec4 core = sampleWorld(sampleUv, strobe, light, cff, pol);
        vec4 soft = sampleBokeh(sampleUv, haze * 1.9, strobe, light, cff, pol);
        bands = mix(core, soft, 0.52);
      }
    } else {
      float cells = mix(24.0, 44.0, uFocus);
      vec2 sUv = (floor(sampleUv * cells) + 0.5) / cells;
      vec2 loc = abs(fract(sampleUv * cells) - 0.5);
      float border = smoothstep(0.50, 0.40, max(loc.x, loc.y));
      vec4 mainB = sampleBokeh(sUv, 0.010, strobe, light * 1.15, cff, pol);
      vec2 dp;
      vec4 crossH = sampleWorld(sampleUv + vec2(0.032, 0.0), strobe, light, cff, dp) + sampleWorld(sampleUv - vec2(0.032, 0.0), strobe, light, cff, dp);
      vec4 crossV = sampleWorld(sampleUv + vec2(0.0, 0.032), strobe, light, cff, dp) + sampleWorld(sampleUv - vec2(0.0, 0.032), strobe, light, cff, dp);
      bands = (mainB + (crossH + crossV) * 0.055) * mix(0.62, 1.0, border);
    }

    vec3 col = mapSpectrum(bands, mode);

    // Optional Polarization Vision overlay (highlights E-vector angle in shimmering false-color bands)
    if (uPolarize == 1) {
      float deg = pol.x;
      float sensitivity = (mode == 2 || mode == 4 || mode == 7) ? 0.92 :
                          (mode == 5 || mode == 6) ? 0.65 : 0.14;
      float band = 0.5 + 0.5 * cos(pol.y * 2.0 + sin(uv.x * 12.0 + uv.y * 9.0) * 0.25);
      vec3 polCol = mix(vec3(0.08, 0.92, 0.85), vec3(0.95, 0.28, 0.88), band);
      col = mix(col, polCol, deg * sensitivity * 0.68);
    }

    // Optional Pit Viper / Python Thermal IR Pit Overlay (5-10 um warm-blooded prey heat map!)
    if (uIrBlend > 0.01) {
      vec2 p = uv * 2.0 - 1.0;
      float asp = uResolution.x / max(uResolution.y, 1.0);
      vec2 wp = vec2(p.x * min(asp, 1.78), p.y);
      // Warm-blooded moving mouse/prey silhouette + glowing ambient heat gradient
      vec2 prey = wp - vec2(sin(uTime * 1.15) * 0.72, -0.34 + abs(sin(uTime * 2.3)) * 0.07);
      float bodyHeat = exp(-dot(prey / vec2(0.16, 0.10), prey / vec2(0.16, 0.10)) * 1.6);
      float headHeat = exp(-dot((prey - vec2(cos(uTime * 1.15) >= 0.0 ? 0.15 : -0.15, 0.04)) / vec2(0.08, 0.07), (prey - vec2(cos(uTime * 1.15) >= 0.0 ? 0.15 : -0.15, 0.04)) / vec2(0.08, 0.07)) * 2.0);
      float sceneWarm = clamp(dot(bands.rgb, vec3(0.35, 0.28, 0.12)) * 0.45, 0.0, 0.55);
      float heat = clamp(sceneWarm + bodyHeat * 0.95 + headHeat * 0.85, 0.0, 1.0);
      // Ironbow scientific thermal palette (indigo -> magenta -> orange -> yellow-white)
      vec3 irCol = mix(vec3(0.07, 0.03, 0.22), vec3(0.68, 0.10, 0.58), smoothstep(0.0, 0.42, heat));
      irCol = mix(irCol, vec3(0.98, 0.48, 0.06), smoothstep(0.38, 0.74, heat));
      irCol = mix(irCol, vec3(1.0, 0.98, 0.72), smoothstep(0.72, 1.0, heat));
      col = mix(col, irCol, uIrBlend);
    }

    float vig = smoothstep(1.22, 0.55, length(uv * 2.0 - 1.0));
    return col * mix(0.68, 1.0, vig);
  }

  void main() {
    vec3 color;
    if (uCompare == 1 && vUv.x < uSplit) {
      color = renderForMode(vUv, uLeftMode, uLeftCffHz);
    } else {
      color = renderForMode(vUv, uMode, uCffHz);
    }

    // Crisp draggable split handle divider line
    if (uCompare == 1) {
      float dx = abs(vUv.x - uSplit) * uResolution.x;
      if (dx < 1.5) {
        color = vec3(0.49, 0.83, 0.99);
      }
      // Subtle center drag knob circle on divider
      vec2 knob = vec2((vUv.x - uSplit) * uResolution.x, (vUv.y - 0.5) * uResolution.y);
      float kd = length(knob);
      if (kd < 14.0 && kd > 11.5) {
        color = vec3(0.88, 0.96, 1.0);
      } else if (kd <= 11.5) {
        color = mix(color, vec3(0.08, 0.15, 0.25), 0.72);
      }
    }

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
      uLeftMode: { value: 3 }, // Human default
      uCffHz: { value: 45 },
      uLeftCffHz: { value: 55 },
      uScene: { value: 0 },
      uStrobeHz: { value: 60 },
      uLight: { value: 0.85 },
      uFocus: { value: 0.55 },
      uSplit: { value: 0.45 },
      uCompare: { value: 1 },
      uInvert: { value: 0 },
      uPolarize: { value: 0 },
      uIrBlend: { value: 0.0 },
      uScallopRetina: { value: 0 },
      uCustomTex: { value: new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1) },
      uUseCustom: { value: 0 },
      uCustomAspect: { value: 1.33 },
    };
    this.videoEl = null;
    this.mediaStream = null;
    this.customTex = null;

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

  setLeftAnimal(animal) {
    this.uniforms.uLeftMode.value = animal.sensory.visionMode;
    this.uniforms.uLeftCffHz.value = animal.sensory.cffHz;
  }

  setParams(p) {
    if (p.scene !== undefined) this.uniforms.uScene.value = p.scene;
    if (p.strobeHz !== undefined) this.uniforms.uStrobeHz.value = p.strobeHz;
    if (p.light !== undefined) this.uniforms.uLight.value = p.light;
    if (p.focus !== undefined) this.uniforms.uFocus.value = p.focus;
    if (p.split !== undefined) this.uniforms.uSplit.value = p.split;
    if (p.compare !== undefined) this.uniforms.uCompare.value = p.compare ? 1 : 0;
    if (p.invert !== undefined) this.uniforms.uInvert.value = p.invert ? 1 : 0;
    if (p.polarize !== undefined) this.uniforms.uPolarize.value = p.polarize ? 1 : 0;
    if (p.irBlend !== undefined) this.uniforms.uIrBlend.value = p.irBlend;
    if (p.scallopRetina !== undefined) this.uniforms.uScallopRetina.value = p.scallopRetina ? 1 : 0;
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

  async startWebcam() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Webcam API unavailable on this browser');
    }
    this.stopCustomMedia();
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    const tex = new THREE.VideoTexture(video);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    this.mediaStream = stream;
    this.videoEl = video;
    this.customTex = tex;
    this.uniforms.uCustomTex.value = tex;
    this.uniforms.uCustomAspect.value = (video.videoWidth || 16) / Math.max(video.videoHeight || 9, 1);
    this.uniforms.uUseCustom.value = 1;
  }

  loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        this.stopCustomMedia();
        const tex = new THREE.Texture(img);
        tex.needsUpdate = true;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        this.customTex = tex;
        this.uniforms.uCustomTex.value = tex;
        this.uniforms.uCustomAspect.value = img.naturalWidth / Math.max(img.naturalHeight, 1);
        this.uniforms.uUseCustom.value = 1;
        URL.revokeObjectURL(url);
        resolve();
      };
      img.onerror = (err) => { URL.revokeObjectURL(url); reject(err); };
      img.src = url;
    });
  }

  stopCustomMedia() {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
      this.videoEl = null;
    }
    if (this.customTex) {
      this.customTex.dispose();
      this.customTex = null;
    }
    this.uniforms.uUseCustom.value = 0;
  }

  dispose() {
    this.stopCustomMedia();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

// Helper to draw spectral sensitivity curve into the panel mini-canvas
export function drawSpectrumCanvas(canvas, animal) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const nmMin = 300;
  const nmMax = 700;
  const barY = h - 10;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, '#581c87');
  grad.addColorStop(0.18, '#a855f7');
  grad.addColorStop(0.32, '#3b82f6');
  grad.addColorStop(0.48, '#06b6d4');
  grad.addColorStop(0.60, '#22c55e');
  grad.addColorStop(0.74, '#eab308');
  grad.addColorStop(0.88, '#ef4444');
  grad.addColorStop(1.0, '#450a0a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, barY, w, 6);

  const uvX = ((380 - nmMin) / (nmMax - nmMin)) * w;
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)';
  ctx.setLineDash([2, 2]);
  ctx.beginPath();
  ctx.moveTo(uvX, 4);
  ctx.lineTo(uvX, barY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(192, 132, 252, 0.78)';
  ctx.font = '9px JetBrains Mono, monospace';
  ctx.fillText('UV', 4, 11);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.60)';
  ctx.fillText('Visible', uvX + 4, 11);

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
    ctx.fillText(peak.label, Math.min(w - 42, Math.max(2, px - 14)), barY - 26);
  }
}
