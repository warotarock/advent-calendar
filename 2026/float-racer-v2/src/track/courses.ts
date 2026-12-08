import { CourseControlPoint, CourseSpec } from '../game/types';

/**
 * Generates an ultra-smooth circular vertical loop with 11 equal-angle loop points (36 deg steps)
 * plus C1-smooth smoothstep lateral easing and dual chord-matched flat tangent anchors at entry/exit
 * so the road connects seamlessly with zero bump or kink.
 */
function createVerticalLoopPoints(opts: {
  startX: number;
  startY: number;
  startZ: number;
  dirX: number;
  dirZ: number;
  sideX: number;
  sideZ: number;
  radius: number;
  lateralShift: number;
}): CourseControlPoint[] {
  const { startX, startY, startZ, dirX, dirZ, sideX, sideZ, radius, lateralShift } = opts;
  const pts: CourseControlPoint[] = [];
  const steps = 10; // 11 points on the loop (k = 0..10, 36 deg each)
  const chordLen = 2 * radius * Math.sin(Math.PI / steps);

  // Single chord-matched flat lead-in anchor (centripetal spline handles spacing seamlessly)
  pts.push({
    x: Math.round(startX - dirX * chordLen),
    y: Math.round(startY),
    z: Math.round(startZ - dirZ * chordLen),
    roll: 0,
    leftWall: 'low',
    rightWall: 'low',
  });

  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const theta = t * Math.PI * 2;
    const fwd = radius * Math.sin(theta);
    const up = radius * (1 - Math.cos(theta));
    // Smoothstep lateral shift has 0 derivative at both t=0 and t=1 (zero sideways kink!)
    const smoothT = t * t * (3 - 2 * t);
    const lat = lateralShift * smoothT;
    pts.push({
      x: Math.round(startX + dirX * fwd + sideX * lat),
      y: Math.round(startY + up),
      z: Math.round(startZ + dirZ * fwd + sideZ * lat),
      roll: 0,
      leftWall: k === 0 || k === steps ? 'low' : 'high',
      rightWall: k === 0 ? 'low' : 'high',
    });
  }

  // Single chord-matched flat lead-out anchor
  pts.push({
    x: Math.round(startX + dirX * chordLen + sideX * lateralShift),
    y: Math.round(startY),
    z: Math.round(startZ + dirZ * chordLen + sideZ * lateralShift),
    roll: 0,
    leftWall: 'low',
    rightWall: 'high',
  });

  return pts;
}

/**
 * 6 distinct retro-SF courses with unique layouts, wall variations, boost pads, and 3D themes:
 * 1. SKYLINE CIRCUIT   (Daytime clear sky, white cloud sea, glass skyscrapers)
 * 2. HYPER HELIX LOOP  (Neon night 9-point smooth vertical loop & twists)
 * 3. SOLAR CANYON      (Sunset mesa canyon, signature off-camber 45-deg outward-banked slalom)
 * 4. ORBITAL RING      (Deep space planet & station rings, dual opposite-spin 1.5x-wide straight corkscrews)
 * 5. TEMPEST JUNGLE    (Ominous grey-yellow storm sky, jungle & ruins, technical hairpins with scenic open walls)
 * 6. ARCTIC AURORA     (Polar aurora snow clouds & ice crystals, grand jump + dual 9-point extra-large vertical loops)
 */
export const COURSES: CourseSpec[] = [
  {
    id: 'skyline-circuit',
    name: 'SKYLINE CIRCUIT',
    subtitle: 'DAYLIGHT CLOUD HIGHWAY',
    difficulty: 'STANDARD',
    laps: 3,
    halfWidth: 22,
    racerCount: 40,
    wallHeights: { low: 1.5, high: 6.5 },
    environmentTheme: 'skyline_day',
    skyColor: '#48a4ee',
    fogColor: '#a6d2f5',
    cloudColor: '#eef4fa',
    cityColor: '#8eb8d9',
    description:
      '晴天の青空と白い雲海、ガラス張りの超高層ビル群の上空を駆け抜ける標準高速コース。視界の良い低い壁とダッシュプレートで構成。',
    controlPoints: [
      { x: 0, y: 0, z: 0, roll: 0, leftWall: 'low', rightWall: 'low' },
      { x: 0, y: 0, z: -320, roll: 0, leftWall: 'low', rightWall: 'low' },
      { x: 140, y: 30, z: -620, roll: -0.45, leftWall: 'low', rightWall: 'low' },
      { x: 430, y: 55, z: -720, roll: -0.55, leftWall: 'low', rightWall: 'low' },
      { x: 680, y: 15, z: -500, roll: -0.35, leftWall: 'low', rightWall: 'low' },
      { x: 635, y: -12, z: -180, roll: 0.15, leftWall: 'low', rightWall: 'low' },
      { x: 495, y: 20, z: 95, roll: 0.32, leftWall: 'low', rightWall: 'low' },
      { x: 515, y: 8, z: 380, roll: -0.35, leftWall: 'low', rightWall: 'low' },
      { x: 260, y: -10, z: 540, roll: -0.3, leftWall: 'low', rightWall: 'low' },
      { x: 20, y: 0, z: 340, roll: 0, leftWall: 'low', rightWall: 'low' },
    ],
    boostPads: [
      { distanceRatio: 0.08, lateral: 0, length: 24, width: 7.5 },
      { distanceRatio: 0.27, lateral: 9.5, length: 24, width: 7.0 },
      { distanceRatio: 0.50, lateral: -8.5, length: 24, width: 7.0 },
      { distanceRatio: 0.72, lateral: 9.0, length: 24, width: 7.0 },
      { distanceRatio: 0.90, lateral: 0, length: 26, width: 8.0 },
    ],
  },
  {
    id: 'hyper-helix-loop',
    name: 'HYPER HELIX LOOP',
    subtitle: 'GRAVITY INVERSION ZONE',
    difficulty: 'EXPERT',
    laps: 3,
    halfWidth: 22,
    racerCount: 40,
    wallHeights: { low: 1.5, high: 6.5 },
    environmentTheme: 'neon_helix',
    skyColor: '#1a0c33',
    fogColor: '#271347',
    cloudColor: '#664099',
    cityColor: '#3b2466',
    description:
      '紫ネオンの夜景上空にそびえる滑らかな真円縦ループと大胆なねじれ（バンク）の立体コース。低い壁と高い壁（2種類）を組み合わせた構成。',
    controlPoints: [
      { x: 0, y: 0, z: 0, roll: 0, leftWall: 'low', rightWall: 'low' },
      // 9-point ultra-smooth circular vertical loop along -Z (radius 96m, height 192m)
      ...createVerticalLoopPoints({
        startX: 0,
        startY: 0,
        startZ: -290,
        dirX: 0,
        dirZ: -1,
        sideX: 1,
        sideZ: 0,
        radius: 96,
        lateralShift: 112,
      }),
      { x: 125, y: 0, z: -540, roll: -0.18, leftWall: 'low', rightWall: 'high' },
      { x: 420, y: 42, z: -720, roll: -0.7, leftWall: 'low', rightWall: 'low' },
      { x: 700, y: 76, z: -480, roll: -0.5, leftWall: 'high', rightWall: 'low' },
      { x: 690, y: 20, z: -40, roll: 0.45, leftWall: 'low', rightWall: 'high' },
      { x: 430, y: -14, z: 340, roll: -0.45, leftWall: 'low', rightWall: 'low' },
      { x: 110, y: -6, z: 420, roll: -0.25, leftWall: 'low', rightWall: 'low' },
      { x: 0, y: 0, z: 240, roll: 0, leftWall: 'low', rightWall: 'low' },
    ],
    boostPads: [
      { distanceRatio: 0.05, lateral: 0, length: 26, width: 8.0 },
      { distanceRatio: 0.42, lateral: 7.5, length: 24, width: 7.0 },
      { distanceRatio: 0.58, lateral: 9.5, length: 24, width: 7.0 },
      { distanceRatio: 0.78, lateral: -8.0, length: 24, width: 7.0 },
      { distanceRatio: 0.93, lateral: 0, length: 26, width: 8.0 },
    ],
  },
  {
    id: 'solar-canyon',
    name: 'SOLAR CANYON',
    subtitle: 'OFF-CAMBER MESA SLALOM',
    difficulty: 'STANDARD+',
    laps: 3,
    halfWidth: 23,
    racerCount: 40,
    wallHeights: { low: 1.5, high: 6.5 },
    environmentTheme: 'solar_canyon',
    skyColor: '#8c2d19',
    fogColor: '#b84a27',
    cloudColor: '#6b2919',
    cityColor: '#9c4223',
    description:
      '夕焼けに染まる赤褐色の巨大メサ渓谷を縫う高速スラロームコース。カーブ外側へ最大45°も傾くスリリングな逆バンク（オフキャンバー）が最大の特徴。',
    controlPoints: [
      { x: 0, y: 0, z: 0, roll: 0, leftWall: 'low', rightWall: 'low' },
      { x: 0, y: 8, z: -380, roll: 0, leftWall: 'low', rightWall: 'low' },
      // Off-camber #1: Left bend tilted +44 deg outward (roll +0.76)
      { x: -165, y: 26, z: -740, roll: 0.76, leftWall: 'high', rightWall: 'low' },
      // Off-camber #2: Right bend tilted -45 deg outward (roll -0.78)
      { x: 120, y: 38, z: -1040, roll: -0.78, leftWall: 'low', rightWall: 'high' },
      { x: 500, y: 20, z: -920, roll: -0.62, leftWall: 'low', rightWall: 'low' },
      { x: 700, y: -10, z: -540, roll: 0.35, leftWall: 'low', rightWall: 'low' },
      // Off-camber #3: Left bend tilted +45 deg outward (roll +0.78)
      { x: 510, y: 14, z: -160, roll: 0.78, leftWall: 'high', rightWall: 'low' },
      // Off-camber #4: Right bend tilted -42 deg outward (roll -0.73)
      { x: 670, y: 8, z: 220, roll: -0.73, leftWall: 'low', rightWall: 'high' },
      { x: 400, y: -12, z: 500, roll: -0.4, leftWall: 'low', rightWall: 'low' },
      { x: 60, y: -4, z: 360, roll: -0.15, leftWall: 'low', rightWall: 'low' },
    ],
    boostPads: [
      { distanceRatio: 0.08, lateral: 0, length: 26, width: 8.0 },
      { distanceRatio: 0.24, lateral: -9.0, length: 24, width: 7.5 },
      { distanceRatio: 0.44, lateral: 9.0, length: 24, width: 7.5 },
      { distanceRatio: 0.65, lateral: -9.5, length: 24, width: 7.5 },
      { distanceRatio: 0.86, lateral: 8.0, length: 26, width: 8.0 },
    ],
  },
  {
    id: 'orbital-ring',
    name: 'ORBITAL RING',
    subtitle: 'DUAL-SPIN CORKSCREW',
    difficulty: 'HIGH-SPEED',
    laps: 3,
    halfWidth: 24,
    racerCount: 40,
    wallHeights: { low: 1.5, high: 6.5 },
    environmentTheme: 'orbital_ring',
    skyColor: '#050814',
    fogColor: '#091026',
    cloudColor: '#12244a',
    cityColor: '#29e3ff',
    description:
      '深宇宙と星雲の下に惑星を望む超高速軌道リング。フラットなスタート直線の先、幅1.5倍の正回転＆逆回転360°コークスクリューを2か所に備える。',
    controlPoints: [
      // 1. Flat straight start/finish corridor (zero twist on grid)
      { x: 0, y: 0, z: 0, roll: 0, widthScale: 1.0, leftWall: 'low', rightWall: 'low' },
      { x: 0, y: 0, z: -420, roll: 0, widthScale: 1.0, leftWall: 'low', rightWall: 'low' },
      // Sweeping north turn into straight East Corkscrew #1
      { x: 340, y: 10, z: -860, roll: -0.22, widthScale: 1.0, leftWall: 'low', rightWall: 'high' },
      { x: 860, y: 16, z: -920, roll: 0, widthScale: 1.15, leftWall: 'high', rightWall: 'high' },
      // 2. Corkscrew #1 (+360 deg clockwise, 1.5x wide, nearly straight along +Z)
      { x: 1120, y: 20, z: -600, roll: Math.PI * 0.5, widthScale: 1.5, leftWall: 'high', rightWall: 'high' },
      { x: 1140, y: 20, z: -240, roll: Math.PI * 1.0, widthScale: 1.5, leftWall: 'high', rightWall: 'high' },
      { x: 1140, y: 18, z: 120, roll: Math.PI * 1.5, widthScale: 1.5, leftWall: 'high', rightWall: 'high' },
      { x: 1100, y: 12, z: 480, roll: Math.PI * 2.0, widthScale: 1.2, leftWall: 'high', rightWall: 'low' },
      // 3. Long scenic southern breather & wide turn separating the two corkscrews
      { x: 960, y: 4, z: 960, roll: Math.PI * 2.0, widthScale: 1.0, leftWall: 'low', rightWall: 'high' },
      { x: 460, y: 0, z: 1420, roll: Math.PI * 2.0, widthScale: 1.0, leftWall: 'low', rightWall: 'low' },
      { x: -160, y: 0, z: 1640, roll: Math.PI * 2.0, widthScale: 1.0, leftWall: 'low', rightWall: 'high' },
      // 4. Reverse Corkscrew #2 (-360 deg counter-clockwise: 2PI -> 0, 1.5x wide, straight along -Z)
      { x: -480, y: 4, z: 1460, roll: Math.PI * 2.0, widthScale: 1.15, leftWall: 'high', rightWall: 'high' },
      { x: -500, y: 10, z: 1180, roll: Math.PI * 1.5, widthScale: 1.5, leftWall: 'high', rightWall: 'high' },
      { x: -500, y: 12, z: 900, roll: Math.PI * 1.0, widthScale: 1.5, leftWall: 'high', rightWall: 'high' },
      { x: -480, y: 8, z: 620, roll: Math.PI * 0.5, widthScale: 1.5, leftWall: 'high', rightWall: 'high' },
      { x: -340, y: 2, z: 420, roll: 0, widthScale: 1.15, leftWall: 'high', rightWall: 'low' },
      // 5. Smooth merge into flat start straight
      { x: -100, y: 0, z: 360, roll: 0, widthScale: 1.0, leftWall: 'low', rightWall: 'low' },
      { x: 0, y: 0, z: 260, roll: 0, widthScale: 1.0, leftWall: 'low', rightWall: 'low' },
    ],
    boostPads: [
      { distanceRatio: 0.05, lateral: 0, length: 26, width: 8.0 },
      { distanceRatio: 0.23, lateral: 0, length: 30, width: 10.0 },
      { distanceRatio: 0.45, lateral: 10.0, length: 28, width: 8.5 },
      { distanceRatio: 0.68, lateral: 0, length: 30, width: 10.0 },
      { distanceRatio: 0.88, lateral: -9.5, length: 26, width: 8.0 },
    ],
  },
  {
    id: 'tempest-jungle',
    name: 'TEMPEST JUNGLE',
    subtitle: 'ANCIENT MONOLITH CORRIDOR',
    difficulty: 'TECHNICAL',
    laps: 3,
    halfWidth: 18.5,
    racerCount: 40,
    wallHeights: { low: 1.5, high: 6.5 },
    environmentTheme: 'tempest_jungle',
    skyColor: '#4a4e4b',
    fogColor: '#61645c',
    cloudColor: '#102b16',
    cityColor: '#4e5242',
    description:
      '嵐の迫る灰黄色の空と果てしない密林、古代遺跡群を縫う狭幅テクニカルコース。開けたカーブ外側からは遺跡群を望みつつ緻密なイン取りが問われる。',
    controlPoints: [
      { x: 0, y: 0, z: 0, roll: 0, leftWall: 'high', rightWall: 'high' },
      { x: 0, y: 0, z: -280, roll: 0, leftWall: 'low', rightWall: 'low' },
      // Right hairpin: outer (left) wall lowered for jungle/ruin vista
      { x: 190, y: 10, z: -480, roll: -0.22, leftWall: 'low', rightWall: 'high' },
      { x: 430, y: 12, z: -410, roll: -0.24, leftWall: 'high', rightWall: 'high' },
      { x: 470, y: 4, z: -150, roll: -0.18, leftWall: 'low', rightWall: 'low' },
      // Left S-bend: outer (right) wall lowered for stepped pyramid vista
      { x: 260, y: -2, z: -10, roll: 0.18, leftWall: 'high', rightWall: 'low' },
      { x: 230, y: 0, z: 250, roll: 0.18, leftWall: 'high', rightWall: 'low' },
      // Right hairpin: outer (left) wall lowered
      { x: 450, y: 0, z: 430, roll: -0.22, leftWall: 'low', rightWall: 'high' },
      { x: 240, y: -6, z: 590, roll: -0.2, leftWall: 'high', rightWall: 'high' },
      { x: 15, y: -2, z: 360, roll: -0.1, leftWall: 'low', rightWall: 'high' },
    ],
    boostPads: [
      { distanceRatio: 0.07, lateral: 0, length: 24, width: 6.8 },
      { distanceRatio: 0.30, lateral: 7.0, length: 24, width: 6.5 },
      { distanceRatio: 0.54, lateral: -7.0, length: 24, width: 6.5 },
      { distanceRatio: 0.78, lateral: 7.0, length: 24, width: 6.5 },
      { distanceRatio: 0.92, lateral: 0, length: 24, width: 7.0 },
    ],
  },
  {
    id: 'arctic-aurora',
    name: 'ARCTIC AURORA',
    subtitle: 'GRAND GLACIER TWIN-LOOP',
    difficulty: 'MASTER',
    laps: 3,
    halfWidth: 22,
    racerCount: 40,
    wallHeights: { low: 1.5, high: 6.5 },
    environmentTheme: 'arctic_aurora',
    skyColor: '#050e1f',
    fogColor: '#1b476b',
    cloudColor: '#e8f4fc',
    cityColor: '#8ad8f5',
    description:
      'オーロラ輝く極夜の空と氷晶渓谷を巡る雄大な超ロングコース。開放的な氷河コーナー、正面着地の大ジャンプ、中盤・終盤の滑らかな特大2連縦ループを備えた総合マスターコース。',
    controlPoints: [
      // 1. Panoramic glacier opening (no start loop — completely distinct from HYPER HELIX LOOP)
      { x: 0, y: 0, z: 0, roll: 0, leftWall: 'low', rightWall: 'low' },
      { x: 0, y: 0, z: -380, roll: 0, leftWall: 'low', rightWall: 'low' },
      { x: 260, y: 12, z: -760, roll: -0.3, leftWall: 'low', rightWall: 'high' },
      { x: 640, y: 20, z: -880, roll: -0.22, leftWall: 'low', rightWall: 'low' },
      // 2. Grand Glacier Jump (+X direction) with 420m straight-ahead landing runway
      { x: 960, y: 26, z: -880, roll: 0, leftWall: 'high', rightWall: 'high' },
      { x: 1150, y: 86, z: -880, roll: 0, leftWall: 'high', rightWall: 'high' },
      { x: 1380, y: 8, z: -880, roll: 0, leftWall: 'high', rightWall: 'high' },
      { x: 1680, y: 0, z: -880, roll: 0, leftWall: 'low', rightWall: 'low' },
      // 3. Sweeping glacier corner into 9-point Extra-Large Vertical Loop #1 (+Z direction)
      { x: 1920, y: 0, z: -660, roll: -0.28, leftWall: 'low', rightWall: 'high' },
      ...createVerticalLoopPoints({
        startX: 1920,
        startY: 0,
        startZ: -310,
        dirX: 0,
        dirZ: 1,
        sideX: -1,
        sideZ: 0,
        radius: 132,
        lateralShift: 130,
      }),
      // 4. Sweeping Glacier S-Curves across the Southern Ice Shelf
      { x: 1740, y: 0, z: 220, roll: -0.22, leftWall: 'low', rightWall: 'high' },
      { x: 1440, y: -4, z: 540, roll: -0.22, leftWall: 'low', rightWall: 'high' },
      { x: 1140, y: -2, z: 420, roll: -0.1, leftWall: 'high', rightWall: 'low' },
      // 5. 9-point Large Smooth Vertical Loop #2 (-X direction, radius 122m)
      ...createVerticalLoopPoints({
        startX: 830,
        startY: 0,
        startZ: 490,
        dirX: -1,
        dirZ: 0,
        sideX: 0,
        sideZ: -1,
        radius: 122,
        lateralShift: 115,
      }),
      // 6. Final smooth glacier bend returning to start straight
      { x: 520, y: 0, z: 375, roll: 0, leftWall: 'low', rightWall: 'low' },
      { x: 220, y: 0, z: 400, roll: -0.12, leftWall: 'low', rightWall: 'high' },
      { x: 0, y: 0, z: 260, roll: 0, leftWall: 'low', rightWall: 'low' },
    ],
    boostPads: [
      { distanceRatio: 0.05, lateral: 0, length: 28, width: 8.5 },
      { distanceRatio: 0.19, lateral: 0, length: 28, width: 8.5 },
      { distanceRatio: 0.36, lateral: 0, length: 28, width: 8.5 },
      { distanceRatio: 0.56, lateral: 9.0, length: 26, width: 8.0 },
      { distanceRatio: 0.72, lateral: 0, length: 28, width: 8.5 },
      { distanceRatio: 0.91, lateral: 0, length: 28, width: 8.5 },
    ],
  },
];

export function getCourseById(id: string): CourseSpec {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}
