/*!
 * blorp-engine | Copyright (c) 2026 TOLYA
 * SPDX-License-Identifier: AGPL-3.0-only | See LICENSE and NOTICE
 * https://github.com/tgsteep/blorp-engine/tree/6c57643 + local src/tw wrappers
 * 2026-12-25: TypeScript stripped and bundled for browsers.
 */
(() => {
'use strict';

// src/civil/bearing.ts
const GW = 9.81; // unit weight of water [kN/m³]

// src/civil/beam.ts
/**
 * Euler–Bernoulli beam of constant EI on four support cases, loaded by point loads, distributed loads and moments.
 * Cubic Hermite finite elements for deflection and the support reactions; shear force and bending moment by exact statics from the reactions.
 * SI units throughout: m, N, N/m, N·m, Pa, m⁴. Loads act downward; applied moments are clockwise; sagging moment is positive.
 */

                                              // N·m clockwise at x = a

const EPS = 1e-9;

/** Support reactions (upward positive) at positions x with the wall moment (counter-clockwise on the beam) when fixed. */

function solveBeam(p        ) {
  const { L, EI } = p;
  const loads         = [...p.loads.filter((l) => (l.kind === 'udl' ? l.w !== 0 && l.b > l.a : l.kind === 'point' ? l.P !== 0 : l.M !== 0))];
  if (p.wSelf) loads.push({ kind: 'udl', a: 0, b: L, w: p.wSelf });
  // nodes: uniform grid plus every load position, so loads always sit on a node
  const base = p.n ?? 120;
  const xs = Array.from({ length: base + 1 }, (_, i) => (L * i) / base);
  for (const l of loads) { xs.push(l.a); if (l.kind === 'udl') xs.push(l.b); }
  xs.sort((a, b) => a - b);
  const x           = [];
  for (const v of xs) if (!x.length || v - x[x.length - 1] > EPS * L) x.push(Math.min(Math.max(v, 0), L));
  const nn = x.length, nd = 2 * nn;
  const idx = (pos        ) => { let b = 0; for (let i = 0; i < nn; i++) if (Math.abs(x[i] - pos) < Math.abs(x[b] - pos)) b = i; return b; };
  const K = Array.from({ length: nd }, () => new Float64Array(nd));
  const F = new Float64Array(nd);
  for (let e = 0; e < nn - 1; e++) {
    const l = x[e + 1] - x[e], c = EI / (l * l * l), o = 2 * e;
    const k = [
      [12, 6 * l, -12, 6 * l], [6 * l, 4 * l * l, -6 * l, 2 * l * l], [-12, -6 * l, 12, -6 * l], [6 * l, 2 * l * l, -6 * l, 4 * l * l],
    ];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) K[o + i][o + j] += c * k[i][j];
  }
  for (const ld of loads) {
    if (ld.kind === 'point') F[2 * idx(ld.a)] -= ld.P;
    else if (ld.kind === 'moment') F[2 * idx(ld.a) + 1] -= ld.M;
    else {
      for (let e = 0; e < nn - 1; e++) {
        if (x[e] >= ld.a - EPS * L && x[e + 1] <= ld.b + EPS * L) {
          const l = x[e + 1] - x[e], o = 2 * e;
          F[o] -= (ld.w * l) / 2; F[o + 1] -= (ld.w * l * l) / 12; F[o + 2] -= (ld.w * l) / 2; F[o + 3] += (ld.w * l * l) / 12;
        }
      }
    }
  }
  const last = nn - 1;
  const fixed           = p.support === 'simple' ? [0, 2 * last]
    : p.support === 'cantilever' ? [0, 1]
    : p.support === 'fixed' ? [0, 1, 2 * last, 2 * last + 1]
    : [0, 1, 2 * last];
  const K0 = K.map((r) => Float64Array.from(r)), F0 = Float64Array.from(F);
  for (const d of fixed) { for (let j = 0; j < nd; j++) { K[d][j] = 0; K[j][d] = 0; } K[d][d] = 1; F[d] = 0; }
  // banded Gaussian elimination (half-bandwidth 3, no pivoting: the matrix is positive definite)
  const bw = 3;
  for (let k = 0; k < nd; k++) {
    const hi = Math.min(nd - 1, k + bw);
    for (let i = k + 1; i <= hi; i++) {
      const f = K[i][k] / K[k][k];
      if (f === 0) continue;
      for (let j = k; j <= hi; j++) K[i][j] -= f * K[k][j];
      F[i] -= f * F[k];
    }
  }
  const u = new Float64Array(nd);
  for (let i = nd - 1; i >= 0; i--) {
    let s = F[i];
    for (let j = i + 1; j <= Math.min(nd - 1, i + bw); j++) s -= K[i][j] * u[j];
    u[i] = s / K[i][i];
  }
  const v = x.map((_, i) => u[2 * i]), th = x.map((_, i) => u[2 * i + 1]);
  // reactions r = K u − F at the constrained dofs
  const reactions             = [];
  const resid = (d        ) => { let s = -F0[d]; for (let j = 0; j < nd; j++) s += K0[d][j] * u[j]; return s; };
  for (const node of [0, last]) {
    const dv = 2 * node, dt = 2 * node + 1;
    const hasV = fixed.includes(dv), hasT = fixed.includes(dt);
    if (hasV || hasT) reactions.push({ x: x[node], R: hasV ? resid(dv) : 0, Mw: hasT ? resid(dt) : 0 });
  }

  const eps = EPS * L;
  /** Shear force and bending moment at x, from the part of the beam on the left side ('left' = just before x, 'right' = just after). */
  const section = (xc        , side                  ) => {
    const before = (pos        ) => (side === 'left' ? pos < xc - eps : pos <= xc + eps);
    let V = 0, M = 0;
    for (const r of reactions) if (before(r.x)) { V += r.R; M += r.R * (xc - r.x) - r.Mw; }
    for (const ld of loads) {
      if (ld.kind === 'point' && before(ld.a)) { V -= ld.P; M -= ld.P * (xc - ld.a); }
      else if (ld.kind === 'moment' && before(ld.a)) M += ld.M;
      else if (ld.kind === 'udl' && xc > ld.a) {
        const e = Math.min(xc, ld.b), len = e - ld.a;
        V -= ld.w * len; M -= ld.w * len * (xc - ld.a - len / 2);
      }
    }
    return { V, M };
  };
  // plot points: two values at every node so jumps in V (point loads) and M (moments) draw as steps
  const xp           = [], Vp           = [], Mp           = [];
  x.forEach((xc, i) => {
    const a = section(xc, 'left'), b = section(xc, 'right');
    if (i === 0) { xp.push(xc); Vp.push(b.V); Mp.push(b.M); return; }
    xp.push(xc); Vp.push(a.V); Mp.push(a.M);
    if (Math.abs(a.V - b.V) > 1e-9 * (1 + Math.abs(a.V)) || Math.abs(a.M - b.M) > 1e-9 * (1 + Math.abs(a.M))) { xp.push(xc); Vp.push(b.V); Mp.push(b.M); }
  });
  const argmax = (a          , f                       ) => a.reduce((b, t, i) => (f(t) > f(a[b]) ? i : b), 0);
  const iV = argmax(Vp, Math.abs), iM = argmax(Mp, Math.abs), iS = argmax(Mp, (t) => t), iH = argmax(Mp, (t) => -t), iD = argmax(v, Math.abs);
  return {
    x, v, th, reactions, xp, Vp, Mp,
    Vmax: Math.abs(Vp[iV]), xV: xp[iV],
    Mmax: Math.abs(Mp[iM]), xM: xp[iM],
    Msag: Math.max(0, Mp[iS]), xSag: xp[iS], Mhog: Math.max(0, -Mp[iH]), xHog: xp[iH],
    vmax: Math.abs(v[iD]), xv: x[iD],
    section,
  };
}

/* ---------- sections ---------- */

/** Plastic modulus W_pl,y of IPE sections [cm³] (EN 10365 / ArcelorMittal catalogue). */
const IPE_WPL                         = {
  'IPE 80': 23.2, 'IPE 100': 39.4, 'IPE 120': 60.7, 'IPE 140': 88.3, 'IPE 160': 124, 'IPE 180': 166, 'IPE 200': 221, 'IPE 220': 285, 'IPE 240': 367,
  'IPE 270': 484, 'IPE 300': 628, 'IPE 330': 804, 'IPE 360': 1019, 'IPE 400': 1307, 'IPE 450': 1702, 'IPE 500': 2194, 'IPE 550': 2787, 'IPE 600': 3512,
};
/** Standard IPE: h, b, tw, tf [mm], A [cm²], I_y [cm⁴] (from the section tables). */
const IPE                                                                                         = [
  { name: 'IPE 80', h: 80, b: 46, tw: 3.8, tf: 5.2, A: 7.64, I: 80.1 },
  { name: 'IPE 100', h: 100, b: 55, tw: 4.1, tf: 5.7, A: 10.3, I: 171 },
  { name: 'IPE 120', h: 120, b: 64, tw: 4.4, tf: 6.3, A: 13.2, I: 318 },
  { name: 'IPE 140', h: 140, b: 73, tw: 4.7, tf: 6.9, A: 16.4, I: 541 },
  { name: 'IPE 160', h: 160, b: 82, tw: 5.0, tf: 7.4, A: 20.1, I: 869 },
  { name: 'IPE 180', h: 180, b: 91, tw: 5.3, tf: 8.0, A: 23.9, I: 1317 },
  { name: 'IPE 200', h: 200, b: 100, tw: 5.6, tf: 8.5, A: 28.5, I: 1943 },
  { name: 'IPE 220', h: 220, b: 110, tw: 5.9, tf: 9.2, A: 33.4, I: 2772 },
  { name: 'IPE 240', h: 240, b: 120, tw: 6.2, tf: 9.8, A: 39.1, I: 3892 },
  { name: 'IPE 270', h: 270, b: 135, tw: 6.6, tf: 10.2, A: 45.9, I: 5790 },
  { name: 'IPE 300', h: 300, b: 150, tw: 7.1, tf: 10.7, A: 53.8, I: 8356 },
  { name: 'IPE 330', h: 330, b: 160, tw: 7.5, tf: 11.5, A: 62.6, I: 11770 },
  { name: 'IPE 360', h: 360, b: 170, tw: 8.0, tf: 12.7, A: 72.7, I: 16270 },
  { name: 'IPE 400', h: 400, b: 180, tw: 8.6, tf: 13.5, A: 84.5, I: 23130 },
  { name: 'IPE 450', h: 450, b: 190, tw: 9.4, tf: 14.6, A: 98.8, I: 33740 },
  { name: 'IPE 500', h: 500, b: 200, tw: 10.2, tf: 16.0, A: 116, I: 48200 },
  { name: 'IPE 550', h: 550, b: 210, tw: 11.1, tf: 17.2, A: 134, I: 67120 },
  { name: 'IPE 600', h: 600, b: 220, tw: 12.0, tf: 19.0, A: 156, I: 92080 },
];

/** Section properties in SI: A [m²], I [m⁴], c = distance to the extreme fibre [m], W = I/c [m³], depth h and width b [m], outline in mm (y up, z across). */
function sectionProps(s      ) {
  const mm = 1e-3;
  if (s.kind === 'rect') {
    const A = s.b * s.h, I = (s.b * s.h ** 3) / 12;
    return { A: A * mm * mm, I: I * mm ** 4, c: (s.h / 2) * mm, h: s.h * mm, b: s.b * mm, tauK: 1.5, outline: [[-s.h / 2, -s.b / 2], [-s.h / 2, s.b / 2], [s.h / 2, s.b / 2], [s.h / 2, -s.b / 2]]                      , hole: null                              };
  }
  if (s.kind === 'circle') {
    const A = (Math.PI / 4) * s.d * s.d, I = (Math.PI / 64) * s.d ** 4;
    return { A: A * mm * mm, I: I * mm ** 4, c: (s.d / 2) * mm, h: s.d * mm, b: s.d * mm, tauK: 4 / 3, outline: circlePts(s.d / 2), hole: null                              };
  }
  if (s.kind === 'tube') {
    const d = s.D - 2 * s.t, R = s.D / 2, r = d / 2;
    const A = (Math.PI / 4) * (s.D * s.D - d * d), I = (Math.PI / 64) * (s.D ** 4 - d ** 4);
    return { A: A * mm * mm, I: I * mm ** 4, c: R * mm, h: s.D * mm, b: s.D * mm, tauK: ((4 / 3) * (R * R + R * r + r * r)) / (R * R + r * r), outline: circlePts(R), hole: circlePts(r) };
  }
  const e = IPE.find((x) => x.name === s.name) ?? IPE[0];
  const { h, b, tw, tf } = e;
  const outline                     = [
    [-h / 2, -b / 2], [-h / 2, b / 2], [-h / 2 + tf, b / 2], [-h / 2 + tf, tw / 2], [h / 2 - tf, tw / 2], [h / 2 - tf, b / 2],
    [h / 2, b / 2], [h / 2, -b / 2], [h / 2 - tf, -b / 2], [h / 2 - tf, -tw / 2], [-h / 2 + tf, -tw / 2], [-h / 2 + tf, -b / 2],
  ];
  const A = e.A * 1e2, I = e.I * 1e4; // mm², mm⁴
  // first moment of half the section about the neutral axis = W_pl,y/2 from the tables (root fillets included) [mm³]
  const Q = IPE_WPL[e.name] ? (IPE_WPL[e.name] * 1e3) / 2 : (b * tf * (h - tf)) / 2 + (tw * (h / 2 - tf) ** 2) / 2;
  return { A: A * mm * mm, I: I * mm ** 4, c: (h / 2) * mm, h: h * mm, b: b * mm, tauK: (Q * A) / (I * tw), outline, hole: null                              };
}
function circlePts(r        , n = 32)                     {
  return Array.from({ length: n }, (_, i) => [r * Math.sin((2 * Math.PI * i) / n), r * Math.cos((2 * Math.PI * i) / n)]                    );
}

/** Maximum shear stress [Pa] at shear force V [N]: τ = k V/A with k from the section (rectangle 1.5, circle 4/3, tube, I-section from V Q/(I t_w)). */
const shearStress = (s      , V        ) => { const q = sectionProps(s); return (q.tauK * Math.abs(V)) / q.A; };

/* ---------- materials ---------- */

                                                                                                             // Pa, kg/m³, bending strength [Pa], shear strength [Pa]
const MATERIALS             = [
  { id: 's235', name: 'Steel S235', E: 210e9, rho: 7850, f: 235e6, tau: 0.577 * 235e6 },
  { id: 's355', name: 'Steel S355', E: 210e9, rho: 7850, f: 355e6, tau: 0.577 * 355e6 },
  { id: 'al', name: 'Aluminium 6061-T6', E: 69e9, rho: 2700, f: 240e6, tau: 0.577 * 240e6 },
  { id: 'c24', name: 'Timber C24', E: 11e9, rho: 420, f: 24e6, tau: 4e6 },
  { id: 'conc', name: 'Concrete C30/37 (plain)', E: 33e9, rho: 2400, f: 2.0e6, tau: 0.6e6 }, // f_ctk,0.05 (EN 1992-1-1 Table 3.1)
];

const G = 9.80665;

/* ---------- complete analysis ---------- */

function analyseBeam(a            ) {
  const q = sectionProps(a.sect);
  const wSelf = a.selfWeight ? a.mat.rho * G * q.A : 0;
  const r = solveBeam({ L: a.L, support: a.support, loads: a.loads, EI: a.mat.E * q.I, wSelf });
  const sigma = (r.Mmax * q.c) / q.I;
  const tau = shearStress(a.sect, r.Vmax);
  const Leff = a.support === 'cantilever' ? 2 * a.L : a.L;
  const dLim = Leff / a.defl;
  const checks = [
    { ok: sigma <= a.mat.f / a.n, label: 'Bending stress σ ≤ f/n (strength with safety factor)', detail: `${(sigma / 1e6).toFixed(1)} MPa vs ${(a.mat.f / a.n / 1e6).toFixed(1)} MPa` },
    { ok: tau <= a.mat.tau / a.n, label: 'Shear stress τ ≤ τ_allow/n', detail: `${(tau / 1e6).toFixed(2)} MPa vs ${(a.mat.tau / a.n / 1e6).toFixed(2)} MPa` },
    { ok: r.vmax <= dLim, label: a.support === 'cantilever' ? 'Deflection ≤ 2L/n_d (cantilever: twice the length)' : 'Deflection ≤ L/n_d', detail: `${(r.vmax * 1000).toFixed(2)} mm vs ${(dLim * 1000).toFixed(2)} mm` },
  ];
  return { ...r, q, wSelf, sigma, tau, dLim, checks, utilisation: sigma / (a.mat.f / a.n) };
}

const BEAM_INTRO = 'A beam carries load by bending. The bending moment makes the top and bottom fibres pull and push, the shear force slides neighbouring slices past each other, and the beam sags. Orange = highest bending stress at the outer fibres; the sag is drawn exaggerated.';

const BEAM_NOTES = [
  'Euler–Bernoulli beam theory: plane sections stay plane, small deflections, constant EI, linear elastic. Deflection and the support reactions come from cubic Hermite finite elements (exact at the nodes for point and uniform loads); shear force and bending moment follow from exact statics. Reactions, V, M and δ of the standard cases are checked against the beam tables of Gere & Goodno.',
  'Strength: σ = M_max c/I against f/n, τ = k V_max/A (k = 1.5 rectangle, 4/3 circle, V Q/(I t_w) for the I-section) against the shear strength/n. Material values are typical (steel yield, timber C24 characteristic bending strength, plain concrete characteristic tensile strength f_ctk,0.05 = 2.0 MPa; Q of the IPE = W_pl,y/2 from the tables): not design values of a standard; the safety factor n is yours to choose.',
  'Serviceability: deflection limit L/n_d (L/250 is a common general value; cantilevers use twice their length). Section properties of IPE profiles are from the section tables.',
  'Not modelled: shear deformation (Timoshenko), lateral-torsional buckling (an unbraced I-beam can buckle sideways well below the bending check), local buckling, web crippling, bearing, connections, second-order effects, creep (timber, concrete), reinforcement (concrete is plain: unreinforced concrete is weak in tension), dynamic loads.',
];

// src/civil/slope.ts
/**
 * Slope stability (Das, Principles of Foundation Engineering / Craig, Soil Mechanics; Bishop 1955; Taylor 1937):
 * - infinite slope with seepage parallel to the slope (water at m z above the slip plane);
 * - simple slope (toe at the origin, face at angle β, crest at height H) on a firm base at depth D below the toe:
 *   circular slip surfaces, Bishop's simplified method (Fellenius / ordinary method for comparison), phreatic line
 *   from the toe to h_w at the back, uniform surcharge q on the crest, critical-circle search over a grid of centres
 *   with radius sweep and local refinement;
 * - Eurocode 7 GEO check: design strengths (M2: tan φ′/1.25, c′/1.25) and the surcharge × 1.3 (A2) or × 1.5 (A1).
 */

const rad = (d        ) => (d * Math.PI) / 180;
const deg = (r        ) => (r * 180) / Math.PI;

// ---------------- infinite slope ----------------

/** Infinite slope with parallel seepage: water surface at m z above the slip plane (0 ≤ m ≤ 1). */
function infSlope(p       , z = p.z, c = p.c, phi = p.phi) {
  const b = rad(p.beta), cb = Math.cos(b), sb = Math.sin(b), m = Math.min(Math.max(p.m, 0), 1);
  const sv = (p.gamma * (1 - m) + p.gammaSat * m) * z; // total vertical stress on the slip plane
  const u = GW * m * z * cb * cb; // parallel seepage
  const sigma = sv * cb * cb, tau = sv * sb * cb, sig1 = sigma - u;
  const FS = (c + Math.max(sig1, 0) * Math.tan(rad(phi))) / tau;
  return { sigma, tau, u, sig1, FS };
}
function infinite(p       ) {
  const r = infSlope(p);
  const phiD = deg(Math.atan(Math.tan(rad(p.phi)) / 1.25)), d = infSlope(p, p.z, p.c / 1.25, phiD);
  // depth at which FS = 1 (c′ > 0 only), by bisection on z
  let Hcr = Infinity;
  if (p.c > 0 && infSlope(p, 200).FS < 1) { let lo = 1e-3, hi = 200; for (let i = 0; i < 80; i++) { const mz = (lo + hi) / 2; if (infSlope(p, mz).FS > 1) lo = mz; else hi = mz; } Hcr = (lo + hi) / 2; }
  const checks = [
    { ok: r.FS >= p.FSreq, label: `Factor of safety ≥ ${p.FSreq.toFixed(2)}`, detail: `FS ${r.FS.toFixed(2)}` },
    { ok: d.FS >= 1, label: 'Eurocode 7 (M2: tan φ′/1.25, c′/1.25): FS_d ≥ 1', detail: `FS_d ${d.FS.toFixed(2)}` },
  ];
  return { ...r, phiD, FSd: d.FS, Hcr, checks };
}

// ---------------- circular slip, simple slope ----------------

const crestX = (p        ) => p.H / Math.tan(rad(p.beta));
const ground = (p        , x        ) => (x <= 0 ? 0 : x >= crestX(p) ? p.H : x * Math.tan(rad(p.beta)));
/** Phreatic line: from the toe (0, 0) rising straight to h_w at x = crest + H, level beyond; not above the ground. */
const water = (p        , x        ) => (p.hw <= 0 ? -Infinity : x <= 0 ? 0 : Math.min(ground(p, x), (p.hw * Math.min(x, crestX(p) + p.H)) / (crestX(p) + p.H)));

const NSL = 30;
/** Slices of the mass above the circle (largest stretch where the circle is below the ground). */
function slices(p        , C        , n = NSL)                 {
  const x0 = C.xo - C.R, x1 = C.xo + C.R, N = 160;
  let best                          = null, start                = null;
  const tol = 1e-6 * p.H; // a circle through the toe must not split the mass there
  const under = (x        ) => C.yo - Math.sqrt(Math.max(C.R * C.R - (x - C.xo) ** 2, 0)) < ground(p, x) + tol;
  for (let i = 0; i <= N; i++) {
    const x = x0 + ((x1 - x0) * i) / N, u = i > 0 && i < N && under(x);
    if (u && start === null) start = x;
    if ((!u || i === N) && start !== null) { const end = x; if (!best || end - start > best[1] - best[0]) best = [start, end]; start = null; }
  }
  if (!best) return null;
  // both ends must cross the ground surface (a circle whose side stays inside the soil is no mechanism)
  const dx0 = (x1 - x0) / N;
  if (best[0] <= x0 + 1.5 * dx0 || best[1] >= x1 - 0.5 * dx0) return null;
  // refine the two crossings by bisection
  const cross = (a        , b        ) => { for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (under(m) === under(a)) a = m; else b = m; } return (a + b) / 2; };
  const dx = (x1 - x0) / N, xl = cross(Math.max(x0, best[0] - dx), best[0]), xr = cross(best[1] - dx, Math.min(x1, best[1]));
  // equal angle steps along the arc: narrow slices where the circle is steep, exact base length l = R Δα
  const as = (x        ) => Math.asin(Math.max(-1, Math.min(1, (x - C.xo) / C.R)));
  const aL = as(xl), aR = as(xr), out          = [], xc = crestX(p);
  for (let i = 0; i < n; i++) {
    const a1 = aL + ((aR - aL) * i) / n, a2 = aL + ((aR - aL) * (i + 1)) / n;
    const x1 = C.xo + C.R * Math.sin(a1), x2 = C.xo + C.R * Math.sin(a2), b = x2 - x1, x = (x1 + x2) / 2, alpha = (a1 + a2) / 2;
    const yTop = ground(p, x), yBot = C.yo - C.R * Math.cos(alpha);
    const h = Math.max(yTop - yBot, 0), yw = water(p, x), wetH = Math.min(Math.max(yw - yBot, 0), h);
    const W = (p.gamma * (h - wetH) + p.gammaSat * wetH) * b + (x >= xc ? p.q * b : 0);
    out.push({ x, b, l: C.R * (a2 - a1), yTop, yBot, W, u: GW * Math.max(yw - yBot, 0), alpha });
  }
  return out;
}
/** Bishop's simplified method (iterated) and Fellenius' ordinary method for one circle. */
function bishop(p        , C        , c = p.c, phi = p.phi, qf = 1) {
  const pp = qf === 1 ? p : { ...p, q: p.q * qf };
  const S = slices(pp, C);
  if (!S) return null;
  const t = Math.tan(rad(phi));
  const drive = S.reduce((a, s) => a + s.W * Math.sin(s.alpha), 0);
  const area = S.reduce((a, s) => a + (s.yTop - s.yBot) * s.b, 0);
  if (drive <= 1e-9 || area < 0.004 * p.H * p.H) return null;
  const fell = S.reduce((a, s) => a + c * s.l + Math.max(s.W * Math.cos(s.alpha) - s.u * s.l, 0) * t, 0) / drive;
  let F = Math.max(fell, 0.3);
  for (let it = 0; it < 60; it++) {
    let res = 0;
    for (const s of S) {
      const ma = Math.cos(s.alpha) * (1 + (Math.tan(s.alpha) * t) / F);
      if (s.alpha < 0 && ma < 0.2) return null; // m_α too small at the exit: Bishop unreliable for this circle
      const bb = s.l * Math.cos(s.alpha); // horizontal width of the base
      res += (c * bb + Math.max(s.W - s.u * bb, 0) * t) / ma;
    }
    const Fn = res / drive;
    if (Math.abs(Fn - F) < 1e-6) { F = Fn; break; }
    F = Fn;
  }
  return { FS: F, fell, S, drive, area };
}
/** Circle by centre and depth of its lowest point; null if it would cut the firm base. */
const circleOf = (xo        , yo        , yb        )         => ({ xo, yo, R: yo - yb });

function search(p        , c = p.c, phi = p.phi, qf = 1, from         , coarse = false) {
  const xc = crestX(p), H = p.H;
  const gx0 = -0.6 * H, gx1 = xc + 0.6 * H, gy0 = H * 0.7, gy1 = H * 2.6, NX = coarse ? 8 : 15, NY = coarse ? 6 : 12, NR = coarse ? 8 : 14;
  let best                                   = null;
  const grid                                         = [], starts3                              = [];
  const evalC = (C        ) => { if (C.yo - C.R < -p.D - 1e-9 || C.R <= 0.05 * H) return Infinity; const r = bishop(p, C, c, phi, qf); return r ? r.FS : Infinity; };
  if (from) starts3.push({ C: from, FS: evalC(from) });
  else for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) {
    const xo = gx0 + ((gx1 - gx0) * i) / (NX - 1), yo = gy0 + ((gy1 - gy0) * j) / (NY - 1);
    let fmin = Infinity, cmin                = null;
    for (let k = 0; k < NR; k++) {
      const yb = -p.D + ((0.85 * H + p.D) * k) / (NR - 1), C = circleOf(xo, yo, yb), f = evalC(C);
      if (f < fmin) { fmin = f; cmin = C; }
    }
    grid.push({ x: xo, y: yo, FS: fmin });
    if (cmin) starts3.push({ C: cmin, FS: fmin });
    if (cmin && (!best || fmin < best.FS)) best = { C: cmin, FS: fmin };
  }
  if (from && Number.isFinite(starts3[0].FS)) best = starts3[0];
  if (!best) return null;
  // local refinement (pattern search on centre and depth) from the three best grid centres
  const refine = (C0        , f0        ) => {
    let cur = { xo: C0.xo, yo: C0.yo, yb: C0.yo - C0.R }, f = f0, step = 0.08 * H;
    for (let it = 0; it < 150 && step > 0.002 * H; it++) {
      let moved = false;
      for (const [dx, dy, db] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 1, 0], [-1, -1, 0], [1, -1, 0], [-1, 1, 0]]) {
        const n = { xo: cur.xo + dx * step, yo: cur.yo + dy * step, yb: Math.max(cur.yb + db * step, -p.D) };
        if (n.yo - n.yb < 0.05 * H) continue;
        const fn = evalC(circleOf(n.xo, n.yo, n.yb));
        if (fn < f - 1e-7) { cur = n; f = fn; moved = true; }
      }
      if (!moved) step /= 2;
    }
    return { C: circleOf(cur.xo, cur.yo, cur.yb), FS: f };
  };
  const starts = starts3.sort((a, b) => a.FS - b.FS).slice(0, coarse ? 2 : 3);
  const fin = starts.map((st) => refine(st.C, st.FS)).reduce((a, b) => (b.FS < a.FS ? b : a));
  const C = fin.C, f = fin.FS, r = bishop(p, C, c, phi, qf) ;
  return { C, FS: f, r, grid, gx: [gx0, gx1]         , gy: [gy0, gy1]         , NX, NY };
}

/** M2 factor on the cohesion: undrained strength (φ = 0) γ_cu = 1.4, effective cohesion γ_c′ = 1.25 (EN 1997-1 Table A.4). */
const cuFactor = (p                 , gm        ) => (gm === 1 ? 1 : p.phi === 0 ? 1.4 : gm);
const EC7_SLOPE = [
  { name: 'DA1-1', set: 'A1 + M1', qf: 1.5, gm: 1.0 },
  { name: 'DA1-2', set: 'A2 + M2', qf: 1.3, gm: 1.25 },
  { name: 'DA3', set: 'A2 + M2', qf: 1.3, gm: 1.25 },
];
function circular(p        ) {
  const s = search(p);
  const ec = EC7_SLOPE.map((k) => {
    if (k.name === 'DA3') return null; // identical to DA1-2 here (all actions geotechnical)
    const phiD = deg(Math.atan(Math.tan(rad(p.phi)) / k.gm)), cD = p.c / cuFactor(p, k.gm);
    // start from the characteristic critical circle and refine locally (a full grid search per combination is too slow on phones)
    const sd = s && (k.qf !== 1 && p.q > 0 || k.gm !== 1) ? search(p, cD, phiD, k.qf, s.C) : s;
    return { ...k, phiD, cD, FS: sd ? sd.FS : NaN, C: sd?.C };
  });
  ec[2] = ec[1] ? { ...ec[1], name: 'DA3' } : null;
  const ecv = ec.filter((e)                             => !!e);
  const worst = ecv.reduce((a, b) => (b.FS < a.FS ? b : a), ecv[0]);
  const FS = s ? s.FS : NaN;
  const checks = [
    { ok: FS >= p.FSreq, label: `Factor of safety ≥ ${p.FSreq.toFixed(2)} (Bishop, critical circle)`, detail: `FS ${FS.toFixed(2)}${s ? `, Fellenius ${s.r.fell.toFixed(2)}` : ''}` },
    { ok: worst.FS >= 1, label: 'Eurocode 7 GEO: FS_d ≥ 1 with design strengths', detail: `${worst.name} (${worst.set}): FS_d ${worst.FS.toFixed(2)}` },
    { ok: p.beta <= 75, label: 'Slope angle ≤ 75° (the circle search is checked against Taylor’s chart up to 75°; steeper cuts may read a few per cent high)', detail: `β = ${p.beta.toFixed(1)}°` },
  ];
  return { s, FS, ec: ecv, worst, checks };
}

/** Quick pass/fail of all circular-slip checks (coarse search, EC7 refined locally): for slider pass ranges. */
function circularOk(p        ) {
  const s = search(p, p.c, p.phi, 1, undefined, true);
  if (!s || s.FS < p.FSreq) return false;
  for (const k of EC7_SLOPE.slice(0, 2)) {
    const phiD = deg(Math.atan(Math.tan(rad(p.phi)) / k.gm)), cD = p.c / cuFactor(p, k.gm);
    const sd = k.gm === 1 && (k.qf === 1 || p.q === 0) ? s : search(p, cD, phiD, k.qf, s.C);
    if (!sd || sd.FS < 1) return false;
  }
  return true;
}

const SLOPE_INTRO                                          = {
  infinite: 'A long natural slope often fails along a plane parallel to its surface, at the depth of a weaker layer or the rock below. Water flowing down the slope lowers the friction on that plane: many landslides start after heavy rain.',
  circular: 'In a cut or an embankment the soil tends to rotate on a curved surface. The method of slices cuts the moving mass into vertical strips and compares the resisting shear along the curve with the driving weight; the critical circle is the one with the smallest factor of safety.',
};
const SLOPE_NOTES = [
  'Infinite slope: slip plane parallel to the surface at vertical depth z, seepage parallel to the slope with the water surface at m z above the plane, u = γ_w m z cos²β; FS = (c′ + σ′ tan φ′)/τ with σ = γ z cos²β and τ = γ z sin β cos β (γ above and γ_sat below the water surface). Dry and c′ = 0: FS = tan φ′/tan β; full seepage: FS = (γ′/γ_sat) tan φ′/tan β (Das).',
  'Circular slip (Bishop 1955, simplified: horizontal interslice forces): FS = Σ [c′ b + (W − u b) tan φ′]/m_α ÷ Σ W sin α, m_α = cos α (1 + tan α tan φ′/FS), 30 slices, iterated; Fellenius (ordinary method) for comparison. Homogeneous soil on a firm base at depth D below the toe; phreatic line straight from the toe to h_w at the back, pore pressure hydrostatic below it; surcharge q on the whole crest. Critical circle: 15 × 12 grid of centres, 14 depths each, then a local pattern search from the three best; circles with m_α < 0.2 at the exit are skipped. Validation: Taylor’s stability chart for φ = 0 (c/(γ H F) = 0.181 for deep circles at β ≤ 53°, 0.219 at β = 75°); shallow circles in dry sand approach tan φ′/tan β.',
  'Eurocode 7 GEO: the soil weight factor cancels in the frictional terms, so it is left at 1.0 (DA1-2 governs), surcharge × 1.5 (A1) or × 1.3 (A2), strengths tan φ′/1.25 and c′/1.25, undrained strength (φ = 0) c_u/1.4 (M2), resistance factor 1.0 (R1/R3); the critical circle is refined again with the design values, starting from the characteristic one. DA3 equals DA1-2 here because all actions are geotechnical. Not included: layered soils, tension cracks, non-circular surfaces, seismic load, undrained strength profiles, reinforcement.',
];

// src/tw/beam.ts
/** 以台灣常用單位分析等 EI 梁。載重向下為正，反力向上為正，正彎矩使梁下緣受拉。 */

               

function 抗彎剛度({ 跨度_m: L, E_GPa, I_cm4 }     , 欄位 = '跨度_m') {
  if (!Number.isFinite(L) || L <= 0) throw new Error(欄位 + '必須為大於零的有限數值');
  if (!Number.isFinite(E_GPa) || E_GPa <= 0) throw new Error('彈性模數 E_GPa 必須為大於零的有限數值');
  if (!Number.isFinite(I_cm4) || I_cm4 <= 0) throw new Error('截面二次矩 I_cm4 必須為大於零的有限數值');

  return (E_GPa * 1e9) * (I_cm4 * 1e-8);
}

function 分析簡支梁(p     , load      ) {
  const L = p.跨度_m;
  const EI = 抗彎剛度(p);
  const { reactions, Mmax, vmax } = solveBeam({ L, support: 'simple', loads: [load], EI });
  return {
    左反力_kN: reactions[0].R / 1000,
    右反力_kN: reactions[1].R / 1000,
    最大彎矩_kN_m: Mmax / 1000,
    最大撓度_mm: vmax * 1000,
  };
}

function 簡支梁均布載重(p                             ) {
  const w = p.均布載重_kN_m;
  if (!Number.isFinite(w) || w < 0) throw new Error('均布載重必須為非負的有限數值');
  return 分析簡支梁(p, { kind: 'udl', a: 0, b: p.跨度_m, w: w * 1000 });
}

function 簡支梁中央集中載重(p                           ) {
  const P = p.集中載重_kN;
  if (!Number.isFinite(P) || P < 0) throw new Error('集中載重必須為非負的有限數值');
  return 分析簡支梁(p, { kind: 'point', a: p.跨度_m / 2, P: P * 1000 });
}

function 載重轉SI(值        , 欄位        ) {
  if (!Number.isFinite(值) || 值 < 0) throw new Error(欄位 + '必須為非負的有限數值');
  return 值 * 1000;
}

function 集中力(P        , a        )       {
  return { kind: 'point', a, P: 載重轉SI(P, '集中載重_kN') };
}

function 均布力(w        , b        , a = 0)       {
  return { kind: 'udl', a, b, w: 載重轉SI(w, '均布載重_kN_m') };
}

function 單跨結果(r            ) {
  return {
    反力_kN: r.reactions.map(({ R }) => R / 1000),
    最大正彎矩_kN_m: r.Msag / 1000,
    最大負彎矩_kN_m: r.Mhog === 0 ? 0 : -r.Mhog / 1000,
    最大撓度_mm: r.vmax * 1000,
    最大撓度位置_m: r.xv,
  };
}

function 分析懸臂梁(p     , load      ) {
  const r = solveBeam({ L: p.跨度_m, EI: 抗彎剛度(p), support: 'cantilever', loads: [load] });
  // 左固定端內彎矩取牆端右側截面，與牆對梁的反力矩方向相反。
  return { ...單跨結果(r), 固定端彎矩_kN_m: r.section(0, 'right').M / 1000 };
}

function 懸臂梁端部集中載重(p                           ) {
  return 分析懸臂梁(p, 集中力(p.集中載重_kN, p.跨度_m));
}

function 懸臂梁均布載重(p                             ) {
  return 分析懸臂梁(p, 均布力(p.均布載重_kN_m, p.跨度_m));
}

function 固端梁均布載重(p                             ) {
  const L = p.跨度_m;
  return 單跨結果(solveBeam({ L, EI: 抗彎剛度(p), support: 'fixed', loads: [均布力(p.均布載重_kN_m, L)] }));
}

function 固端梁中央集中載重(p                           ) {
  const L = p.跨度_m;
  return 單跨結果(solveBeam({ L, EI: 抗彎剛度(p), support: 'fixed', loads: [集中力(p.集中載重_kN, L / 2)] }));
}

function 簡支梁偏心集中載重(p                                           ) {
  const EI = 抗彎剛度(p);
  const { 跨度_m: L, 載重位置_m: a } = p;
  if (!Number.isFinite(a) || a < 0 || a > L) throw new Error('載重位置_m 必須介於 0 與跨度_m 之間（含兩端）');
  return 單跨結果(solveBeam({ L, EI, support: 'simple', loads: [集中力(p.集中載重_kN, a)] }));
}

function 簡支梁部分均布載重(p                                                         ) {
  const EI = 抗彎剛度(p);
  const { 跨度_m: L, 起點_m: a, 終點_m: b } = p;
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || a >= b || b > L) {
    throw new Error('載重區間須符合 0 ≤ 起點_m < 終點_m ≤ 跨度_m');
  }
  return 單跨結果(solveBeam({ L, EI, support: 'simple', loads: [均布力(p.均布載重_kN_m, b, a)] }));
}

function 簡支梁三角載重(p                                                ) {
  const EI = 抗彎剛度(p);
  const L = p.跨度_m;
  const 左 = 載重轉SI(p.左端強度_kN_m, '左端強度_kN_m');
  const 右 = 載重轉SI(p.右端強度_kN_m, '右端強度_kN_m');
  // 引擎無線性載重，以 240 段等寬均布載重離散近似三角或梯形載重，每段取中點強度。
  const n = 240;
  const loads = Array.from({ length: n }, (_, i)       => ({
    kind: 'udl', a: L * i / n, b: L * (i + 1) / n, w: 左 + (右 - 左) * ((i + 0.5) / n),
  }));
  return 單跨結果(solveBeam({ L, EI, support: 'simple', loads, n }));
}

function 兩跨連續梁均布載重(p                                                                     ) {
  const L = p.單跨跨度_m;
  const EI = 抗彎剛度({ ...p, 跨度_m: L }, '單跨跨度_m');
  // 力法：移除中支承，對全長 2L 的簡支梁分別求解全長均布載重及跨中向上 1 N。
  // 以中支承反力 R 為贅力，令跨中撓度 v均布 + R × v單位 = 0，再逐節點疊加兩解。
  const n = 240;
  const 梁 = { L: 2 * L, EI, support: 'simple', n }         ;
  const 均布 = solveBeam({ ...梁, loads: [均布力(p.均布載重_kN_m, 2 * L)] });
  const 單位 = solveBeam({ ...梁, loads: [{ kind: 'point', a: L, P: -1 }] });
  const 中 = n / 2;
  const R = 均布.v[中] === 0 ? 0 : -均布.v[中] / 單位.v[中];
  const [左, 右] = 均布.reactions.map(({ R: r }, i) => r + R * 單位.reactions[i].R);
  const M = 均布.x.map(x => 均布.section(x, 'right').M + R * 單位.section(x, 'right').M);
  const v = 均布.v.map((d, i) => Math.abs(d + R * 單位.v[i]));
  const vmax = Math.max(...v);
  return {
    反力_kN: [左 / 1000, R / 1000, 右 / 1000],
    最大正彎矩_kN_m: Math.max(0, ...M) / 1000,
    最大負彎矩_kN_m: Math.min(0, ...M) / 1000,
    最大撓度_mm: vmax * 1000,
    最大撓度位置_m: 均布.x[v.indexOf(vmax)],
    中支承彎矩_kN_m: M[中] / 1000,
  };
}

// src/tw/slope.ts
/**
 * 假設均質土、圓弧滑動面，以 Bishop 簡化法搜尋臨界圓，並以同一圓的 Fellenius 安全係數對照。
 * 坡趾為原點，堅硬層深度自坡趾向下量。浸潤線模型由坡趾直線升至坡後水位，水位高為零時視為乾燥。
 * 不支援孔隙水壓比 ru、地震係數 kh、區段超載（僅全坡頂均布）、分層土、非圓弧滑動面、張力裂縫。
 */

const 邊坡不支援項目           = [
  '孔隙水壓比 ru',
  '地震係數 kh',
  '區段超載（僅全坡頂均布）',
  '分層土',
  '非圓弧滑動面',
  '張力裂縫',
];

function 驗證正數(欄位        , 值        ) {
  if (!Number.isFinite(值) || 值 <= 0) throw new Error(`${欄位}必須為大於零的有限數值`);
}

function 驗證非負數(欄位        , 值        ) {
  if (!Number.isFinite(值) || 值 < 0) throw new Error(`${欄位}必須為非負的有限數值`);
}

function 圓弧滑動邊坡分析(p
    
      
       
     
     
     
       
       
        
        
 ) {
  const {
    坡高_m: H, 坡面角度_deg: beta, 堅硬層深度_m: D = 2 * H,
    凝聚力_kPa: c, 摩擦角_deg: phi, 單位重_kN_m3: gamma, 飽和單位重_kN_m3: gammaSat = gamma,
    坡後水位高_m: hw = 0, 坡頂均布超載_kPa: q = 0, 要求安全係數: FSreq = 1.5,
  } = p;

  驗證正數('坡高_m', H);
  驗證正數('單位重_kN_m3', gamma);
  驗證正數('飽和單位重_kN_m3', gammaSat);
  驗證正數('要求安全係數', FSreq);
  驗證非負數('堅硬層深度_m', D);
  驗證非負數('凝聚力_kPa', c);
  驗證非負數('坡後水位高_m', hw);
  驗證非負數('坡頂均布超載_kPa', q);
  if (!Number.isFinite(beta) || beta <= 0 || beta >= 90) throw new Error('坡面角度_deg 必須為大於 0 且小於 90 的有限數值');
  if (!Number.isFinite(phi) || phi < 0 || phi >= 90) throw new Error('摩擦角_deg 必須為大於等於 0 且小於 90 的有限數值');

  const result = search({ H, beta, D, c, phi, gamma, gammaSat, hw, q, FSreq });
  if (!result) throw new Error('找不到臨界圓，請檢查邊坡參數');
  const { FS, r, C } = result;
  return {
    Bishop安全係數: FS,
    Fellenius安全係數: r.fell,
    臨界圓心: { x_m: C.xo, y_m: C.yo },
    臨界半徑_m: C.R,
    是否達要求安全係數: FS >= FSreq,
  };
}

globalThis.BlorpTW = {
  簡支梁均布載重,
  簡支梁中央集中載重,
  懸臂梁端部集中載重,
  懸臂梁均布載重,
  固端梁均布載重,
  固端梁中央集中載重,
  簡支梁偏心集中載重,
  簡支梁部分均布載重,
  簡支梁三角載重,
  兩跨連續梁均布載重,
  邊坡不支援項目,
  圓弧滑動邊坡分析
};
})();
