'use strict';

// Display data; orbital truth is the Standish table below (mirrors astrodynamics/ephemeris.py).
const EPHEMERIS = {
  planets: [
    { name: 'Mercury', radius: 1.0, color: 0xaaaaaa, kind: 'rocky', tilt: 0.03,  dayH: 1407.6 },
    { name: 'Venus',   radius: 1.8, color: 0xddb96e, kind: 'venus', tilt: 177.4, dayH: 5832.5 },
    { name: 'Earth',   radius: 1.9, color: 0x2f6ab3, kind: 'earth', tilt: 23.44, dayH: 23.93 },
    { name: 'Mars',    radius: 1.2, color: 0xb5400a, kind: 'rocky', tilt: 25.19, dayH: 24.62 },
    { name: 'Jupiter', radius: 6.0, color: 0xc88b3a, kind: 'gas',   tilt: 3.13,  dayH: 9.93 },
    { name: 'Saturn',  radius: 5.2, color: 0xe4d191, kind: 'gas',   tilt: 26.73, dayH: 10.66, rings: true },
    { name: 'Uranus',  radius: 3.5, color: 0x9bc4e2, kind: 'gas',   tilt: 97.77, dayH: 17.24 },
    { name: 'Neptune', radius: 3.3, color: 0x3e52ba, kind: 'gas',   tilt: 28.32, dayH: 16.11 },
  ],
};

// Standish (JPL approx_pos), valid 1800–2050: J2000 [a AU, e, I°, L°, ϖ°, Ω°] and rates per century.
const ELEMENTS = {
  Mercury: [[0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593],
            [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
  Venus:   [[0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255],
            [0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418]],
  Earth:   [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0],
            [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0.0]],
  Mars:    [[1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
            [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
  Jupiter: [[5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
            [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
  Saturn:  [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
            [-0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
  Uranus:  [[19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503],
            [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589]],
  Neptune: [[30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574],
            [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664]],
};

const J2000_JD = 2451545.0;
const JD_MIN = 2378496.5;   // 1800-01-01
const JD_MAX = 2469807.5;   // 2050-01-01
const DEG = Math.PI / 180;
const jdFromDate = (d) => d.getTime() / 86400000 + 2440587.5;
const dateFromJd = (jd) => new Date((jd - 2440587.5) * 86400000);
const fmtDate = (jd) => dateFromJd(jd).toISOString().slice(0, 10);

function solveKepler(M, e) {
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 30; i++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-12) break;
  }
  return E;
}

function elementsAt(name, jd) {
  const [el, rate] = ELEMENTS[name], T = (jd - J2000_JD) / 36525;
  const [a, e, I, L, w, O] = el.map((v, i) => v + rate[i] * T);
  return { a, e, I: I * DEG, L: L * DEG, varpi: w * DEG, node: O * DEG };
}

// Heliocentric ecliptic J2000 position (AU) for eccentric anomaly E.
function _orbitXYZ({ a, e, I, varpi, node }, E) {
  const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const w = varpi - node, cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(node), sO = Math.sin(node);
  const cI = Math.cos(I), sI = Math.sin(I);
  return [
    (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
    (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
    sw * sI * xp + cw * sI * yp,
  ];
}

function helioAU(name, jd) {
  const el = elementsAt(name, jd);
  let M = (el.L - el.varpi) % (2 * Math.PI);
  if (M > Math.PI) M -= 2 * Math.PI; else if (M < -Math.PI) M += 2 * Math.PI;
  return _orbitXYZ(el, solveKepler(M, el.e));
}

function orbitAU(name, jd, n = 360) {
  const el = elementsAt(name, jd);
  return Array.from({ length: n }, (_, i) => _orbitXYZ(el, (i / n) * 2 * Math.PI));
}

// Compressed heliocentric scale so distant planets stay in frame; direction is preserved.
const auToUnits = (au) => Math.pow(au, 0.52) * 65;
const auVecToUnits = ([x, y, z], out = new THREE.Vector3()) => {
  const r = Math.hypot(x, y, z), s = r ? auToUnits(r) / r : 0;
  return out.set(x * s, z * s, y * s);
};

const simClock = {
  DAYS_PER_SEC: 28,
  jd: Math.min(Math.max(jdFromDate(new Date()), JD_MIN), JD_MAX - 1),
  advance(days) {
    this.jd += days;
    if (this.jd >= JD_MAX) this.jd = JD_MIN + (this.jd - JD_MAX);
    if (this.jd < JD_MIN) this.jd = JD_MAX - (JD_MIN - this.jd);
  },
  today() { this.jd = jdFromDate(new Date()); },
};

// Display spin: real day lengths, compressed so slow rotators still visibly turn.
const spinRate = (dayH) => 0.4 * Math.pow(24 / dayH, 0.35);

const BODY_FACTS = {
  Sun: {
    blurb: 'The G-type main-sequence star at the heart of the system; 99.86% of its mass.',
    rows: [
      ['Type', 'G2V main-sequence'], ['Diameter', '1,391,000 km'], ['Mass', '333,000 × Earth'],
      ['Surface temp', '~5,500 °C'], ['Core temp', '~15,000,000 °C'], ['Rotation', '~25–35 days'],
      ['Composition', '~73% H · 25% He'],
    ],
  },
  Mercury: {
    blurb: 'The smallest planet and closest to the Sun — a cratered, airless world of extremes.',
    rows: [['Mean diameter', '4,879 km'], ['Mass', '0.055 × Earth'], ['Mean density', '5,429 kg/m³'], ['Surface gravity', '3.7 m/s²'],
           ['Escape velocity', '4.3 km/s'], ['Rotation', '58.6 days'], ['Solar day', '175.9 days'], ['Axial tilt', '0.03°'],
           ['Mean temp', '167 °C'], ['Moons', '0']],
  },
  Venus: {
    blurb: 'Earth’s scorching twin, wrapped in thick CO₂ cloud — the hottest planet, spinning backwards.',
    rows: [['Mean diameter', '12,104 km'], ['Mass', '0.815 × Earth'], ['Mean density', '5,243 kg/m³'], ['Surface gravity', '8.9 m/s²'],
           ['Escape velocity', '10.4 km/s'], ['Rotation', '243 days (retrograde)'], ['Solar day', '116.8 days'], ['Axial tilt', '177.4°'],
           ['Mean temp', '464 °C'], ['Moons', '0']],
  },
  Earth: {
    blurb: 'The only known world with life — liquid-water oceans under a protective atmosphere.',
    rows: [['Mean diameter', '12,742 km'], ['Mass', '5.97 × 10²⁴ kg'], ['Mean density', '5,514 kg/m³'], ['Surface gravity', '9.8 m/s²'],
           ['Escape velocity', '11.2 km/s'], ['Rotation', '23 h 56 m'], ['Axial tilt', '23.44°'], ['Mean temp', '15 °C'], ['Moons', '1']],
  },
  Mars: {
    blurb: 'The cold, rust-red desert world — destination of the Starship campaign in the Mars tab.',
    rows: [['Mean diameter', '6,779 km'], ['Mass', '0.107 × Earth'], ['Mean density', '3,934 kg/m³'], ['Surface gravity', '3.7 m/s²'],
           ['Escape velocity', '5.0 km/s'], ['Rotation', '24 h 37 m'], ['Axial tilt', '25.19°'], ['Mean temp', '−65 °C'], ['Moons', '2']],
  },
  Jupiter: {
    blurb: 'The giant of the system — a banded gas world with the centuries-old Great Red Spot.',
    rows: [['Mean diameter', '139,820 km'], ['Mass', '317.8 × Earth'], ['Mean density', '1,326 kg/m³'], ['Gravity (1 bar)', '23.1 m/s²'],
           ['Escape velocity', '59.5 km/s'], ['Rotation', '9.9 h'], ['Axial tilt', '3.1°'], ['Mean temp (1 bar)', '−110 °C'], ['Moons', '95+']],
  },
  Saturn: {
    blurb: 'The ringed jewel — a gas giant circled by ice and rock split by the Cassini Division.',
    rows: [['Mean diameter', '116,460 km'], ['Mass', '95.2 × Earth'], ['Mean density', '687 kg/m³'], ['Gravity (1 bar)', '9.0 m/s²'],
           ['Escape velocity', '35.5 km/s'], ['Rotation', '10.7 h'], ['Axial tilt', '26.7°'], ['Mean temp (1 bar)', '−140 °C'], ['Moons', '274']],
  },
  Uranus: {
    blurb: 'An ice giant tipped on its side, rolling around the Sun at a 98° axial tilt.',
    rows: [['Mean diameter', '50,724 km'], ['Mass', '14.5 × Earth'], ['Mean density', '1,270 kg/m³'], ['Gravity (1 bar)', '8.7 m/s²'],
           ['Escape velocity', '21.3 km/s'], ['Rotation', '17.2 h (retrograde)'], ['Axial tilt', '97.8°'], ['Mean temp (1 bar)', '−195 °C'], ['Moons', '28']],
  },
  Neptune: {
    blurb: 'The windiest planet — a deep-blue ice giant with supersonic storms, farthest from the Sun.',
    rows: [['Mean diameter', '49,244 km'], ['Mass', '17.1 × Earth'], ['Mean density', '1,638 kg/m³'], ['Gravity (1 bar)', '11.0 m/s²'],
           ['Escape velocity', '23.5 km/s'], ['Rotation', '16.1 h'], ['Axial tilt', '28.3°'], ['Mean temp (1 bar)', '−200 °C'], ['Moons', '16']],
  },
};
