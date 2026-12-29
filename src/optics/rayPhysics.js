// 2D exact ray-optics helpers & tracers for all 8 animal eye designs.
// Optical axis is +X. Light sources sit on the left (x = -4.0).
// Every tracer returns { rays, retinaArc, retinaSamples, geometry }.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

function normalize2(vx, vy) {
  const l = Math.hypot(vx, vy) || 1;
  return [vx / l, vy / l];
}

function dot2(ax, ay, bx, by) {
  return ax * bx + ay * by;
}

// Snell's law in 2D: I is unit incoming vector, N is unit normal pointing AGAINST I
export function refract2(ix, iy, nx, ny, eta) {
  let cosi = dot2(-ix, -iy, nx, ny);
  if (cosi < 0) {
    nx = -nx;
    ny = -ny;
    cosi = -cosi;
  }
  const k = 1 - eta * eta * (1 - cosi * cosi);
  if (k < 0) return null; // Total internal reflection
  const c = eta * cosi - Math.sqrt(k);
  return normalize2(eta * ix + c * nx, eta * iy + c * ny);
}

export function reflect2(ix, iy, nx, ny) {
  const d = 2 * dot2(ix, iy, nx, ny);
  return normalize2(ix - d * nx, iy - d * ny);
}

// Ray-circle intersection returning all positive t sorted ascending
function intersectCircleAll(ox, oy, dx, dy, cx, cy, r) {
  const ocx = ox - cx;
  const ocy = oy - cy;
  const b = ocx * dx + ocy * dy;
  const c = ocx * ocx + ocy * ocy - r * r;
  const disc = b * b - c;
  if (disc < 0) return [];
  const s = Math.sqrt(disc);
  const res = [];
  const t1 = -b - s;
  const t2 = -b + s;
  if (t1 > 1e-4) res.push(t1);
  if (t2 > 1e-4) res.push(t2);
  return res;
}

function intersectCircleNearest(ox, oy, dx, dy, cx, cy, r) {
  const ts = intersectCircleAll(ox, oy, dx, dy, cx, cy, r);
  return ts.length ? ts[0] : null;
}

// Intersect ray with arc centered at (cx, cy), radius r, angular span [aMin, aMax]
// where angle = atan2(y - cy, x - cx). Handles angles near PI via target side check.
function intersectArc(ox, oy, dx, dy, cx, cy, r, checkFn) {
  const ts = intersectCircleAll(ox, oy, dx, dy, cx, cy, r);
  for (const t of ts) {
    const hx = ox + dx * t;
    const hy = oy + dy * t;
    if (!checkFn || checkFn(hx, hy)) {
      return { t, x: hx, y: hy };
    }
  }
  return null;
}

function intersectPlaneX(ox, oy, dx, dy, xPlane) {
  if (Math.abs(dx) < 1e-6) return null;
  const t = (xPlane - ox) / dx;
  if (t <= 1e-4) return null;
  return { t, x: xPlane, y: oy + dy * t };
}

// Intersect ray with line segment AB
function intersectSegment(ox, oy, dx, dy, ax, ay, bx, by) {
  const sx = bx - ax;
  const sy = by - ay;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-7) return null;
  const qpx = ax - ox;
  const qpy = ay - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * dy - qpy * dx) / denom;
  if (t > 1e-4 && u >= 0 && u <= 1) {
    return { t, x: ox + dx * t, y: oy + dy * t, u };
  }
  return null;
}

function buildSources(separation) {
  return [
    { x: -4.0, y: separation * 0.5, color: 0xf472b6, idx: 0 },
    { x: -4.0, y: -separation * 0.5, color: 0x7dd3fc, idx: 1 },
  ];
}

// -----------------------------------------------------------------------------
// 1. NAUTILUS — Pinhole camera eye
// -----------------------------------------------------------------------------
function traceNautilus(params) {
  const { aperture, separation, rayCount } = params;
  const sources = buildSources(separation);
  const wallX = -0.35;
  const halfGap = lerp(0.06, 0.72, aperture);
  const retCx = 0.05;
  const retR = 2.05;
  const rays = [];

  for (const src of sources) {
    const targetSpan = Math.min(1.38, halfGap + 0.55);
    for (let i = 0; i < rayCount; i++) {
      const f = rayCount === 1 ? 0 : (i / (rayCount - 1)) * 2 - 1;
      const aimY = f * targetSpan;
      const [dx, dy] = normalize2(wallX - src.x, aimY - src.y);
      const wallHit = intersectPlaneX(src.x, src.y, dx, dy, wallX);
      if (!wallHit) continue;

      if (Math.abs(wallHit.y) > halfGap) {
        rays.push({
          sourceIdx: src.idx,
          points: [[src.x, src.y], [wallHit.x, wallHit.y]],
          hitRetina: false,
          blocked: true,
          retinaCoord: null,
        });
        continue;
      }

      const retHit = intersectArc(
        wallHit.x, wallHit.y, dx, dy, retCx, 0, retR,
        (hx, hy) => hx > wallX + 0.1 && Math.abs(hy) < 1.85
      );
      if (retHit) {
        const ang = Math.atan2(retHit.y, retHit.x - retCx);
        rays.push({
          sourceIdx: src.idx,
          points: [[src.x, src.y], [wallHit.x, wallHit.y], [retHit.x, retHit.y]],
          hitRetina: true,
          blocked: false,
          retinaCoord: clamp(ang / 1.0, -1, 1),
          hitPos: [retHit.x, retHit.y],
        });
      }
    }
  }

  return {
    rays,
    geometry: { wallX, halfGap, retCx, retR },
  };
}

// -----------------------------------------------------------------------------
// 2. ARK CLAM — Fan of dark shadow-sorting tubes
// -----------------------------------------------------------------------------
function traceArkClam(params) {
  const { aperture, separation, rayCount } = params;
  const sources = buildSources(separation);
  const cx = 2.15;
  const rOuter = 2.65;
  const rInner = 1.88;
  const numTubes = 7;
  const fanHalf = 0.72; // radians (~41 deg)
  const spacing = (fanHalf * 2) / (numTubes - 1);
  const tubeHalfAng = spacing * lerp(0.22, 0.44, aperture);

  const tubes = [];
  for (let i = 0; i < numTubes; i++) {
    const theta = Math.PI - fanHalf + i * spacing; // pointing left around PI
    tubes.push({ theta, halfAng: tubeHalfAng });
  }

  const rays = [];
  const activeTubes = new Array(numTubes).fill(0);

  for (const src of sources) {
    // Fan rays across the whole mantle arc
    for (let i = 0; i < rayCount; i++) {
      const f = rayCount === 1 ? 0 : (i / (rayCount - 1)) * 2 - 1;
      const aimAng = Math.PI + f * (fanHalf + 0.04);
      const ax = cx + Math.cos(aimAng) * rOuter;
      const ay = Math.sin(aimAng) * rOuter;
      const [dx, dy] = normalize2(ax - src.x, ay - src.y);

      const outerHit = intersectArc(
        src.x, src.y, dx, dy, cx, 0, rOuter,
        (hx) => hx < cx
      );
      if (!outerHit) continue;

      const hitAng = Math.atan2(outerHit.y, outerHit.x - cx);
      let rel = hitAng < 0 ? hitAng + Math.PI * 2 : hitAng;
      let matched = -1;
      for (let tIdx = 0; tIdx < tubes.length; tIdx++) {
        if (Math.abs(rel - tubes[tIdx].theta) <= tubes[tIdx].halfAng) {
          matched = tIdx;
          break;
        }
      }

      if (matched < 0) {
        rays.push({
          sourceIdx: src.idx,
          points: [[src.x, src.y], [outerHit.x, outerHit.y]],
          hitRetina: false,
          blocked: true,
          retinaCoord: null,
        });
        continue;
      }

      // Check collision with the two flat side walls of the matched tube
      const tube = tubes[matched];
      const a1 = tube.theta - tube.halfAng;
      const a2 = tube.theta + tube.halfAng;
      const w1o = [cx + Math.cos(a1) * rOuter, Math.sin(a1) * rOuter];
      const w1i = [cx + Math.cos(a1) * rInner, Math.sin(a1) * rInner];
      const w2o = [cx + Math.cos(a2) * rOuter, Math.sin(a2) * rOuter];
      const w2i = [cx + Math.cos(a2) * rInner, Math.sin(a2) * rInner];

      const h1 = intersectSegment(outerHit.x, outerHit.y, dx, dy, w1o[0], w1o[1], w1i[0], w1i[1]);
      const h2 = intersectSegment(outerHit.x, outerHit.y, dx, dy, w2o[0], w2o[1], w2i[0], w2i[1]);
      let wallT = Infinity;
      let wallPt = null;
      if (h1 && h1.t < wallT) { wallT = h1.t; wallPt = [h1.x, h1.y]; }
      if (h2 && h2.t < wallT) { wallT = h2.t; wallPt = [h2.x, h2.y]; }

      const floorHit = intersectArc(
        outerHit.x, outerHit.y, dx, dy, cx, 0, rInner,
        (hx) => hx < cx
      );

      if (floorHit && floorHit.t < wallT) {
        activeTubes[matched] += 1;
        const coord = clamp((tube.theta - Math.PI) / fanHalf, -1, 1);
        rays.push({
          sourceIdx: src.idx,
          points: [[src.x, src.y], [outerHit.x, outerHit.y], [floorHit.x, floorHit.y]],
          hitRetina: true,
          blocked: false,
          retinaCoord: coord,
          hitPos: [floorHit.x, floorHit.y],
          tubeIdx: matched,
        });
      } else if (wallPt) {
        rays.push({
          sourceIdx: src.idx,
          points: [[src.x, src.y], [outerHit.x, outerHit.y], wallPt],
          hitRetina: false,
          blocked: true,
          retinaCoord: null,
        });
      }
    }
  }

  return {
    rays,
    geometry: { cx, rOuter, rInner, tubes, fanHalf, activeTubes },
  };
}

// -----------------------------------------------------------------------------
// 3. OCTOPUS — Spherical ball lens, moves forward/back to focus
// -----------------------------------------------------------------------------
function traceOctopus(params) {
  const { aperture, separation, focus, rayCount } = params;
  const sources = buildSources(separation);
  const lensR = 0.86;
  // Effective index relative to seawater calibrated so focus=0.52 lands sharply on the retina
  const nRel = 1.49;
  // Focus slider translates the ball lens like a camera objective
  const lensCx = lerp(-0.55, 0.55, focus);
  const pupilX = -1.08;
  const pupilHalf = lerp(0.18, 0.84, aperture);
  const retCx = 0.25;
  const retR = 1.92;

  const rays = [];

  for (const src of sources) {
    const aimSpan = Math.min(1.05, pupilHalf + 0.14);
    for (let i = 0; i < rayCount; i++) {
      const f = rayCount === 1 ? 0 : (i / (rayCount - 1)) * 2 - 1;
      const aimY = f * aimSpan;
      const [dx0, dy0] = normalize2(pupilX - src.x, aimY - src.y);

      const pHit = intersectPlaneX(src.x, src.y, dx0, dy0, pupilX);
      if (!pHit) continue;
      if (Math.abs(pHit.y) > pupilHalf) {
        rays.push({
          sourceIdx: src.idx,
          points: [[src.x, src.y], [pHit.x, pHit.y]],
          hitRetina: false,
          blocked: true,
          retinaCoord: null,
        });
        continue;
      }

      // Entry hit on spherical ball lens
      const t1 = intersectCircleNearest(pHit.x, pHit.y, dx0, dy0, lensCx, 0, lensR);
      if (t1 === null) {
        rays.push({
          sourceIdx: src.idx,
          points: [[src.x, src.y], [pHit.x, pHit.y], [pHit.x + dx0 * 3, pHit.y + dy0 * 3]],
          hitRetina: false,
          blocked: true,
          retinaCoord: null,
        });
        continue;
      }
      const h1x = pHit.x + dx0 * t1;
      const h1y = pHit.y + dy0 * t1;
      const [n1x, n1y] = normalize2(h1x - lensCx, h1y);
      const r1 = refract2(dx0, dy0, n1x, n1y, 1.0 / nRel);
      if (!r1) continue;

      // Exit hit on back of ball lens
      const t2 = intersectCircleNearest(h1x + r1[0] * 0.002, h1y + r1[1] * 0.002, r1[0], r1[1], lensCx, 0, lensR);
      if (t2 === null) continue;
      const h2x = h1x + r1[0] * (t2 + 0.002);
      const h2y = h1y + r1[1] * (t2 + 0.002);
      const [n2x, n2y] = normalize2(lensCx - h2x, -h2y); // inward normal
      const r2 = refract2(r1[0], r1[1], n2x, n2y, nRel);
      if (!r2) continue;

      const retHit = intersectArc(
        h2x, h2y, r2[0], r2[1], retCx, 0, retR,
        (hx) => hx > lensCx + 0.1
      );
      if (retHit) {
        const ang = Math.atan2(retHit.y, retHit.x - retCx);
        rays.push({
          sourceIdx: src.idx,
          points: [[src.x, src.y], [h1x, h1y], [h2x, h2y], [retHit.x, retHit.y]],
          hitRetina: true,
          blocked: false,
          retinaCoord: clamp(ang / 0.95, -1, 1),
          hitPos: [retHit.x, retHit.y],
        });
      }
    }
  }

  return {
    rays,
    geometry: { lensCx, lensR, pupilX, pupilHalf, retCx, retR },
  };
}

// -----------------------------------------------------------------------------
// 4. HUMAN — Cornea (main refraction) + deformable crystalline lens
// -----------------------------------------------------------------------------
function traceHuman(params) {
  const { aperture, separation, focus, rayCount } = params;
  const sources = buildSources(separation);

  // Globe center and retina
  const globeCx = 0.55;
  const retR = 1.62;

  // Cornea front & back spherical caps
  const corneaCx = -0.30;
  const corneaR = 0.94;
  const corneaInCx = -0.26;
  const corneaInR = 0.84;

  // Iris diaphragm
  const irisX = -0.60;
  const pupilHalf = lerp(0.16, 0.68, aperture);

  // Deformable biconvex crystalline lens centered at lensX
  const lensX = -0.22;
  const lensHalfH = 0.66;
  const lensHalfThick = lerp(0.16, 0.34, focus);
  // Radius of curvature decreases as lens bulges (focus increases)
  const frontR = lerp(1.55, 0.78, focus);
  const backR = lerp(1.38, 0.72, focus);
  const frontCx = lensX - lensHalfThick + frontR;
  const backCx = lensX + lensHalfThick - backR;

  const nAir = 1.0;
  const nCornea = 1.376;
  const nAqueous = 1.336;
  const nLens = lerp(1.48, 1.56, focus); // effective accommodation power

  const rays = [];

  for (const src of sources) {
    const aimSpan = Math.min(0.84, pupilHalf + 0.14);
    for (let i = 0; i < rayCount; i++) {
      const f = rayCount === 1 ? 0 : (i / (rayCount - 1)) * 2 - 1;
      const aimY = f * aimSpan;
      const [dx0, dy0] = normalize2(irisX - src.x, aimY - src.y);

      // Hit cornea outer surface
      const c1 = intersectArc(
        src.x, src.y, dx0, dy0, corneaCx, 0, corneaR,
        (hx, hy) => hx < corneaCx - 0.1 && Math.abs(hy) < 0.86
      );
      if (!c1) continue;
      const [cn1x, cn1y] = normalize2(c1.x - corneaCx, c1.y);
      const d1 = refract2(dx0, dy0, cn1x, cn1y, nAir / nCornea);
      if (!d1) continue;

      // Hit cornea inner surface
      const c2 = intersectArc(
        c1.x + d1[0] * 0.001, c1.y + d1[1] * 0.001, d1[0], d1[1], corneaInCx, 0, corneaInR,
        (hx) => hx < corneaInCx
      );
      let px = c1.x, py = c1.y, d2 = d1;
      const pts = [[src.x, src.y], [c1.x, c1.y]];
      if (c2) {
        const [cn2x, cn2y] = normalize2(corneaInCx - c2.x, -c2.y);
        const refr = refract2(d1[0], d1[1], cn2x, cn2y, nCornea / nAqueous);
        if (!refr) continue;
        px = c2.x; py = c2.y; d2 = refr;
        pts.push([px, py]);
      }

      // Check iris aperture
      const irisHit = intersectPlaneX(px, py, d2[0], d2[1], irisX);
      if (!irisHit) continue;
      if (Math.abs(irisHit.y) > pupilHalf) {
        pts.push([irisHit.x, irisHit.y]);
        rays.push({
          sourceIdx: src.idx,
          points: pts,
          hitRetina: false,
          blocked: true,
          retinaCoord: null,
        });
        continue;
      }

      // Hit lens front surface
      const l1 = intersectArc(
        irisHit.x, irisHit.y, d2[0], d2[1], frontCx, 0, frontR,
        (hx, hy) => hx < lensX + 0.05 && Math.abs(hy) <= lensHalfH
      );
      if (!l1) continue;
      const [ln1x, ln1y] = normalize2(l1.x - frontCx, l1.y);
      const d3 = refract2(d2[0], d2[1], ln1x, ln1y, nAqueous / nLens);
      if (!d3) continue;
      pts.push([l1.x, l1.y]);

      // Hit lens back surface
      const l2 = intersectArc(
        l1.x + d3[0] * 0.001, l1.y + d3[1] * 0.001, d3[0], d3[1], backCx, 0, backR,
        (hx) => hx > lensX - 0.05
      );
      if (!l2) continue;
      const [ln2x, ln2y] = normalize2(backCx - l2.x, -l2.y);
      const d4 = refract2(d3[0], d3[1], ln2x, ln2y, nLens / nAqueous);
      if (!d4) continue;
      pts.push([l2.x, l2.y]);

      // Retina hit
      const retHit = intersectArc(
        l2.x, l2.y, d4[0], d4[1], globeCx, 0, retR,
        (hx) => hx > globeCx - 0.1
      );
      if (retHit) {
        pts.push([retHit.x, retHit.y]);
        const ang = Math.atan2(retHit.y, retHit.x - globeCx);
        rays.push({
          sourceIdx: src.idx,
          points: pts,
          hitRetina: true,
          blocked: false,
          retinaCoord: clamp(ang / 0.9, -1, 1),
          hitPos: [retHit.x, retHit.y],
        });
      }
    }
  }

  return {
    rays,
    geometry: {
      globeCx,
      retR,
      corneaCx,
      corneaR,
      corneaInCx,
      corneaInR,
      irisX,
      pupilHalf,
      lensX,
      lensHalfH,
      lensHalfThick,
      frontCx,
      frontR,
      backCx,
      backR,
    },
  };
}

// -----------------------------------------------------------------------------
// 5. BEE — Apposition compound eye (each ommatidium isolates 1 direction)
// -----------------------------------------------------------------------------
function traceBee(params) {
  const { aperture, separation, rayCount } = params;
  const sources = buildSources(separation);
  const cx = 2.55;
  const rOuter = 2.75;
  const rInner = 1.48;
  const numOmmatidia = 13;
  const fanHalf = 0.86;
  const spacing = (fanHalf * 2) / (numOmmatidia - 1);
  // Acceptance angle controlled by aperture slider
  const acceptCos = Math.cos(lerp(0.08, 0.28, aperture));

  const facets = [];
  for (let i = 0; i < numOmmatidia; i++) {
    const theta = Math.PI - fanHalf + i * spacing;
    facets.push({ theta, halfAng: spacing * 0.48 });
  }

  const rays = [];
  const activeFacets = new Array(numOmmatidia).fill(0);

  for (const src of sources) {
    for (let i = 0; i < rayCount; i++) {
      const f = rayCount === 1 ? 0 : (i / (rayCount - 1)) * 2 - 1;
      const aimAng = Math.PI + f * fanHalf;
      const ax = cx + Math.cos(aimAng) * rOuter;
      const ay = Math.sin(aimAng) * rOuter;
      const [dx, dy] = normalize2(ax - src.x, ay - src.y);

      const outerHit = intersectArc(src.x, src.y, dx, dy, cx, 0, rOuter, (hx) => hx < cx);
      if (!outerHit) continue;
      let hitAng = Math.atan2(outerHit.y, outerHit.x - cx);
      if (hitAng < 0) hitAng += Math.PI * 2;

      // Nearest ommatidium
      let best = 0;
      let bestDiff = Infinity;
      for (let k = 0; k < facets.length; k++) {
        const d = Math.abs(hitAng - facets[k].theta);
        if (d < bestDiff) { bestDiff = d; best = k; }
      }
      const facet = facets[best];
      // Inward optical axis of this ommatidium
      const oxDir = -Math.cos(facet.theta);
      const oyDir = -Math.sin(facet.theta);
      const alignment = dot2(dx, dy, oxDir, oyDir);

      if (alignment >= acceptCos) {
        // Facet lens focuses tightly onto its own rhabdom tip
        const rhabX = cx + Math.cos(facet.theta) * rInner;
        const rhabY = Math.sin(facet.theta) * rInner;
        activeFacets[best] += 1;
        rays.push({
          sourceIdx: src.idx,
          points: [[src.x, src.y], [outerHit.x, outerHit.y], [rhabX, rhabY]],
          hitRetina: true,
          blocked: false,
          retinaCoord: clamp((facet.theta - Math.PI) / fanHalf, -1, 1),
          hitPos: [rhabX, rhabY],
          facetIdx: best,
        });
      } else {
        // Off-axis ray absorbed by opaque pigment wall ~30% down the tube
        const stopR = rOuter - (rOuter - rInner) * 0.36;
        const [bx, by] = normalize2(dx * 0.8 + oxDir * 0.2, dy * 0.8 + oyDir * 0.2);
        const wallPt = intersectArc(outerHit.x, outerHit.y, bx, by, cx, 0, stopR, (hx) => hx < cx);
        rays.push({
          sourceIdx: src.idx,
          points: [
            [src.x, src.y],
            [outerHit.x, outerHit.y],
            wallPt ? [wallPt.x, wallPt.y] : [outerHit.x + bx * 0.4, outerHit.y + by * 0.4],
          ],
          hitRetina: false,
          blocked: true,
          retinaCoord: null,
        });
      }
    }
  }

  return {
    rays,
    geometry: { cx, rOuter, rInner, facets, fanHalf, activeFacets },
  };
}

// -----------------------------------------------------------------------------
// 6. MOTH — Refracting superposition compound eye (wide clear zone)
// -----------------------------------------------------------------------------
function traceMoth(params) {
  const { aperture, separation, rayCount, darkAdapted = true } = params;
  const sources = buildSources(separation);
  const cx = 2.55;
  const rOuter = 2.90;
  const rCone = 2.22;
  const rRetina = 1.24;
  const numFacets = 13;
  const fanHalf = 0.88;
  const spacing = (fanHalf * 2) / (numFacets - 1);

  const facets = [];
  for (let i = 0; i < numFacets; i++) {
    const theta = Math.PI - fanHalf + i * spacing;
    facets.push({ theta, halfAng: spacing * 0.46 });
  }

  // How many adjacent facets contribute when dark-adapted
  const maxAcceptAngle = darkAdapted ? lerp(0.28, 0.72, aperture) : 0.14;
  const rays = [];

  for (const src of sources) {
    for (let i = 0; i < rayCount; i++) {
      const f = rayCount === 1 ? 0 : (i / (rayCount - 1)) * 2 - 1;
      const aimAng = Math.PI + f * fanHalf;
      const ax = cx + Math.cos(aimAng) * rOuter;
      const ay = Math.sin(aimAng) * rOuter;
      const [dx, dy] = normalize2(ax - src.x, ay - src.y);

      const outerHit = intersectArc(src.x, src.y, dx, dy, cx, 0, rOuter, (hx) => hx < cx);
      if (!outerHit) continue;
      let hitAng = Math.atan2(outerHit.y, outerHit.x - cx);
      if (hitAng < 0) hitAng += Math.PI * 2;

      let best = 0;
      let bestDiff = Infinity;
      for (let k = 0; k < facets.length; k++) {
        const d = Math.abs(hitAng - facets[k].theta);
        if (d < bestDiff) { bestDiff = d; best = k; }
      }
      const facet = facets[best];
      const axisAng = facet.theta + Math.PI; // inward radial angle
      const inAng = Math.atan2(dy, dx);
      // Angle difference relative to inward optical axis
      let relAng = inAng - (axisAng > Math.PI ? axisAng - Math.PI * 2 : axisAng);
      while (relAng > Math.PI) relAng -= Math.PI * 2;
      while (relAng < -Math.PI) relAng += Math.PI * 2;

      const coneX = cx + Math.cos(facet.theta) * rCone;
      const coneY = Math.sin(facet.theta) * rCone;

      if (Math.abs(relAng) > maxAcceptAngle) {
        rays.push({
          sourceIdx: src.idx,
          points: [[src.x, src.y], [outerHit.x, outerHit.y], [coneX, coneY]],
          hitRetina: false,
          blocked: true,
          retinaCoord: null,
        });
        continue;
      }

      // GRIN crystalline cone behaves like an afocal inverting telescope:
      // reflects the incoming angle across the local radial axis so all rays
      // from a distant point converge on the curved retina (R ≈ 0.5 * R_cone)!
      const outAng = (axisAng > Math.PI ? axisAng - Math.PI * 2 : axisAng) - relAng * 1.0;
      const odx = Math.cos(outAng);
      const ody = Math.sin(outAng);

      const retHit = intersectArc(
        coneX, coneY, odx, ody, cx, 0, rRetina,
        (hx) => hx < cx
      );
      if (retHit) {
        let ra = Math.atan2(retHit.y, retHit.x - cx);
        if (ra < 0) ra += Math.PI * 2;
        rays.push({
          sourceIdx: src.idx,
          points: [[src.x, src.y], [outerHit.x, outerHit.y], [coneX, coneY], [retHit.x, retHit.y]],
          hitRetina: true,
          blocked: false,
          retinaCoord: clamp((ra - Math.PI) / fanHalf, -1, 1),
          hitPos: [retHit.x, retHit.y],
        });
      }
    }
  }

  return {
    rays,
    geometry: { cx, rOuter, rCone, rRetina, facets, fanHalf, darkAdapted },
  };
}

// -----------------------------------------------------------------------------
// 7. SCALLOP — Concave multilayer mirror (argentea) behind dual retinas
// -----------------------------------------------------------------------------
function traceScallop(params) {
  const { aperture, separation, focus, rayCount } = params;
  const sources = buildSources(separation);

  const pupilX = -0.92;
  const pupilHalf = lerp(0.24, 0.88, aperture);

  // Concave spherical mirror at the very back
  const mirrorVertexX = 2.15;
  const mirrorR = lerp(2.05, 3.10, focus);
  const mirrorCx = mirrorVertexX - mirrorR;

  // Dual translucent retinas in front of the mirror (distal + proximal)
  const retCx = -0.25;
  const retDistalR = 1.05;   // crosses axis at x = 0.80
  const retProximalR = 1.38; // crosses axis at x = 1.13

  const rays = [];

  for (const src of sources) {
    const aimSpan = Math.min(1.05, pupilHalf + 0.14);
    for (let i = 0; i < rayCount; i++) {
      const f = rayCount === 1 ? 0 : (i / (rayCount - 1)) * 2 - 1;
      const aimY = f * aimSpan;
      const [dx, dy] = normalize2(pupilX - src.x, aimY - src.y);

      const pHit = intersectPlaneX(src.x, src.y, dx, dy, pupilX);
      if (!pHit) continue;
      if (Math.abs(pHit.y) > pupilHalf) {
        rays.push({
          sourceIdx: src.idx,
          points: [[src.x, src.y], [pHit.x, pHit.y]],
          hitRetina: false,
          blocked: true,
          retinaCoord: null,
        });
        continue;
      }

      // Passes straight through translucent dual retinas to concave mirror
      const mHit = intersectArc(
        pHit.x, pHit.y, dx, dy, mirrorCx, 0, mirrorR,
        (hx, hy) => hx > 0.7 && Math.abs(hy) < 1.38
      );
      if (!mHit) continue;

      // Inward mirror normal points toward mirrorCx
      const [nx, ny] = normalize2(mirrorCx - mHit.x, -mHit.y);
      const [rdx, rdy] = reflect2(dx, dy, nx, ny);

      // Reflected ray converges back onto the distal retina
      const retHit = intersectArc(
        mHit.x + rdx * 0.002, mHit.y + rdy * 0.002, rdx, rdy, retCx, 0, retDistalR,
        (hx) => hx > retCx - 0.1
      );

      if (retHit) {
        const ang = Math.atan2(retHit.y, retHit.x - retCx);
        rays.push({
          sourceIdx: src.idx,
          points: [[src.x, src.y], [mHit.x, mHit.y], [retHit.x, retHit.y]],
          hitRetina: true,
          blocked: false,
          retinaCoord: clamp(ang / 0.9, -1, 1),
          hitPos: [retHit.x, retHit.y],
        });
      }
    }
  }

  return {
    rays,
    geometry: {
      pupilX,
      pupilHalf,
      mirrorCx,
      mirrorR,
      mirrorVertexX,
      retCx,
      retDistalR,
      retProximalR,
    },
  };
}

// -----------------------------------------------------------------------------
// 8. LOBSTER / CRAYFISH — Ring of square orthogonal mirror boxes (Vogt 1975)
// -----------------------------------------------------------------------------
function traceLobster(params) {
  const { aperture, separation, rayCount } = params;
  const sources = buildSources(separation);
  const cx = 2.55;
  const rOuter = 2.90;
  const boxLen = lerp(0.55, 1.10, aperture);
  const rInner = rOuter - boxLen;
  // Vogt (1975): curved superposition focal surface lies at ~half the box-ring radius
  const rRetina = (rOuter + rInner) * 0.25 + 0.14;
  const numBoxes = 13;
  const fanHalf = 0.88;
  const spacing = (fanHalf * 2) / (numBoxes - 1);

  const boxes = [];
  for (let i = 0; i < numBoxes; i++) {
    const theta = Math.PI - fanHalf + i * spacing;
    boxes.push({ theta, halfAng: spacing * 0.44 });
  }

  const rays = [];

  for (const src of sources) {
    for (let i = 0; i < rayCount; i++) {
      const f = rayCount === 1 ? 0 : (i / (rayCount - 1)) * 2 - 1;
      const aimAng = Math.PI + f * fanHalf;
      const ax = cx + Math.cos(aimAng) * rOuter;
      const ay = Math.sin(aimAng) * rOuter;
      const [dx0, dy0] = normalize2(ax - src.x, ay - src.y);

      const outerHit = intersectArc(src.x, src.y, dx0, dy0, cx, 0, rOuter, (hx) => hx < cx);
      if (!outerHit) continue;

      let hitAng = Math.atan2(outerHit.y, outerHit.x - cx);
      if (hitAng < 0) hitAng += Math.PI * 2;
      let best = 0;
      let bestDiff = Infinity;
      for (let k = 0; k < boxes.length; k++) {
        const d = Math.abs(hitAng - boxes[k].theta);
        if (d < bestDiff) { bestDiff = d; best = k; }
      }
      const box = boxes[best];
      // Define parallel flat silvered mirror walls for this box
      const ux = Math.cos(box.theta);
      const uy = Math.sin(box.theta);
      const vx = -uy;
      const vy = ux;
      const halfW = rOuter * Math.tan(box.halfAng);

      const w1o = [cx + ux * rOuter + vx * halfW, uy * rOuter + vy * halfW];
      const w1i = [cx + ux * rInner + vx * halfW, uy * rInner + vy * halfW];
      const w2o = [cx + ux * rOuter - vx * halfW, uy * rOuter - vy * halfW];
      const w2i = [cx + ux * rInner - vx * halfW, uy * rInner - vy * halfW];

      const pts = [[src.x, src.y], [outerHit.x, outerHit.y]];
      let ox = outerHit.x, oy = outerHit.y, dx = dx0, dy = dy0;

      // Exact multi-bounce reflection inside the mirror box (up to 3 bounces)
      for (let b = 0; b < 3; b++) {
        const h1 = intersectSegment(ox, oy, dx, dy, w1o[0], w1o[1], w1i[0], w1i[1]);
        const h2 = intersectSegment(ox, oy, dx, dy, w2o[0], w2o[1], w2i[0], w2i[1]);
        const exitHit = intersectArc(ox, oy, dx, dy, cx, 0, rInner, (hx) => hx < cx);

        const t1 = h1 ? h1.t : Infinity;
        const t2 = h2 ? h2.t : Infinity;
        const tExit = exitHit ? exitHit.t : Infinity;

        if (tExit <= t1 && tExit <= t2) {
          if (exitHit) {
            pts.push([exitHit.x, exitHit.y]);
            ox = exitHit.x;
            oy = exitHit.y;
          }
          break;
        }
        if (t1 < t2) {
          pts.push([h1.x, h1.y]);
          [dx, dy] = reflect2(dx, dy, -vx, -vy);
          ox = h1.x + dx * 0.002;
          oy = h1.y + dy * 0.002;
        } else {
          pts.push([h2.x, h2.y]);
          [dx, dy] = reflect2(dx, dy, vx, vy);
          ox = h2.x + dx * 0.002;
          oy = h2.y + dy * 0.002;
        }
      }

      // Now trace across the clear zone to the curved superposition retina
      const retHit = intersectArc(ox, oy, dx, dy, cx, 0, rRetina, (hx) => hx < cx);
      if (retHit) {
        pts.push([retHit.x, retHit.y]);
        let ra = Math.atan2(retHit.y, retHit.x - cx);
        if (ra < 0) ra += Math.PI * 2;
        rays.push({
          sourceIdx: src.idx,
          points: pts,
          hitRetina: true,
          blocked: false,
          retinaCoord: clamp((ra - Math.PI) / fanHalf, -1, 1),
          hitPos: [retHit.x, retHit.y],
        });
      } else {
        pts.push([ox + dx * 2.0, oy + dy * 2.0]);
        rays.push({
          sourceIdx: src.idx,
          points: pts,
          hitRetina: false,
          blocked: true,
          retinaCoord: null,
        });
      }
    }
  }

  return {
    rays,
    geometry: { cx, rOuter, rInner, rRetina, boxes, fanHalf, boxLen },
  };
}

// Compute 1D smoothed irradiance profile along retina [-1, +1]
export function computeRetinaProfile(rays, bins = 80) {
  const a = new Float32Array(bins);
  const b = new Float32Array(bins);
  const sigma = 0.065;
  const inv2s2 = 1 / (2 * sigma * sigma);

  for (const r of rays) {
    if (!r.hitRetina || r.retinaCoord === null) continue;
    const arr = r.sourceIdx === 0 ? a : b;
    const c = r.retinaCoord;
    for (let i = 0; i < bins; i++) {
      const x = (i / (bins - 1)) * 2 - 1;
      const d = x - c;
      arr[i] += Math.exp(-(d * d) * inv2s2);
    }
  }

  let peak = 0.001;
  for (let i = 0; i < bins; i++) {
    peak = Math.max(peak, a[i] + b[i]);
  }

  // Compute separation quality (mean gap vs spread)
  let sumA = 0, cntA = 0, sumB = 0, cntB = 0;
  for (const r of rays) {
    if (!r.hitRetina || r.retinaCoord === null) continue;
    if (r.sourceIdx === 0) { sumA += r.retinaCoord; cntA++; }
    else { sumB += r.retinaCoord; cntB++; }
  }
  const meanA = cntA ? sumA / cntA : 0;
  const meanB = cntB ? sumB / cntB : 0;
  let varSum = 0, varCnt = 0;
  for (const r of rays) {
    if (!r.hitRetina || r.retinaCoord === null) continue;
    const m = r.sourceIdx === 0 ? meanA : meanB;
    varSum += (r.retinaCoord - m) ** 2;
    varCnt++;
  }
  const std = varCnt ? Math.sqrt(varSum / varCnt) : 1;
  const dist = Math.abs(meanA - meanB);
  const resolvable = cntA > 0 && cntB > 0 && dist > Math.max(0.08, std * 1.9);

  return { a, b, peak, resolvable, std, dist, hitsA: cntA, hitsB: cntB };
}

export function traceEye(animalId, params) {
  let result;
  switch (animalId) {
    case 'nautilus': result = traceNautilus(params); break;
    case 'arkclam':  result = traceArkClam(params); break;
    case 'octopus':  result = traceOctopus(params); break;
    case 'human':    result = traceHuman(params); break;
    case 'bee':      result = traceBee(params); break;
    case 'moth':     result = traceMoth(params); break;
    case 'scallop':  result = traceScallop(params); break;
    case 'lobster':  result = traceLobster(params); break;
    default:         result = traceNautilus(params);
  }
  result.profile = computeRetinaProfile(result.rays);
  return result;
}
