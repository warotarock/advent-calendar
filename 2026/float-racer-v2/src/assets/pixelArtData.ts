import { PixelArtTextureJson } from './PixelTextureGenerator';

/**
 * Low-resolution JSON pixel-art definitions for Phase 1.
 * Designed to be easily edited or replaced with detailed pixel art in later phases.
 */
export const PIXEL_ART_DATA = {
  /** Track road surface (16x16 tiled across width and along length) */
  trackRoad: {
    name: 'track_road',
    width: 16,
    height: 16,
    palette: {
      '.': '#1b2438',
      a: '#232f48',
      b: '#2d3d5c',
      c: '#29e3ff',
      y: '#ffe44d',
      w: '#d9f6ff',
    },
    pixels: [
      'ca.....yy.....ac',
      'ca.....yy.....ac',
      'ca..a..aa..a..ac',
      'ca..a..aa..a..ac',
      'ca..a..aa..a..ac',
      'ca..a..aa..a..ac',
      'ca.....aa.....ac',
      'ca.....aa.....ac',
      'ca.....yy.....ac',
      'ca.....yy.....ac',
      'ca.....aa.....ac',
      'ca.....aa.....ac',
      'ca.....aa.....ac',
      'ca.....aa.....ac',
      'ca.....aa.....ac',
      'ca.....aa.....ac',
    ],
  } satisfies PixelArtTextureJson,

  /** Low-detail distant road surface (uniform along V to prevent distant moire/flicker) */
  trackRoadLowDetail: {
    name: 'track_road_low_detail',
    width: 16,
    height: 16,
    palette: {
      '.': '#1b2438',
      a: '#232f48',
      c: '#29e3ff',
      m: '#5a5c49',
    },
    pixels: Array.from({ length: 16 }, () => 'ca.....mm.....ac'),
  } satisfies PixelArtTextureJson,

  /** Start/Goal checkered strip (16x8) */
  startLine: {
    name: 'start_line',
    width: 16,
    height: 8,
    palette: {
      w: '#ffffff',
      k: '#111827',
      c: '#29e3ff',
    },
    pixels: [
      'cccccccccccccccc',
      'wwkkwwkkwwkkwwkk',
      'wwkkwwkkwwkkwwkk',
      'kkwwkkwwkkwwkkww',
      'kkwwkkwwkkwwkkww',
      'wwkkwwkkwwkkwwkk',
      'wwkkwwkkwwkkwwkk',
      'cccccccccccccccc',
    ],
  } satisfies PixelArtTextureJson,

  /** Low guard wall (16x8) - sleek glowing rail */
  wallLow: {
    name: 'wall_low',
    width: 16,
    height: 8,
    palette: {
      d: '#18243a',
      m: '#2c4166',
      c: '#29e3ff',
      o: '#ff8a2a',
    },
    pixels: [
      'cccccccccccccccc',
      'dddddddddddddddd',
      'mmmooooommmooooom'.slice(0, 16),
      'mmmmmmmmmmmmmmmm',
      'dddddddddddddddd',
      'mmmmmmmmmmmmmmmm',
      'dddddddddddddddd',
      'dddddddddddddddd',
    ],
  } satisfies PixelArtTextureJson,

  /** High barrier wall (16x16) - industrial retro-SF shield panels */
  wallHigh: {
    name: 'wall_high',
    width: 16,
    height: 16,
    palette: {
      d: '#151e33',
      m: '#273a5e',
      l: '#3d588a',
      c: '#29e3ff',
      p: '#ff2a7a',
    },
    pixels: [
      'pppppppppppppppp',
      'dddddddddddddddd',
      'dmmmmmmddmmmmmm d'.replace(' ', ''),
      'dmllllmddmllllmd',
      'dmllllmddmllllmd',
      'dmmmmmmddmmmmmm d'.replace(' ', ''),
      'dddddddddddddddd',
      'cccccccccccccccc',
      'dddddddddddddddd',
      'dmmmmmmddmmmmmm d'.replace(' ', ''),
      'dmllllmddmllllmd',
      'dmllllmddmllllmd',
      'dmllllmddmllllmd',
      'dmmmmmmddmmmmmm d'.replace(' ', ''),
      'dddddddddddddddd',
      'dddddddddddddddd',
    ],
  } satisfies PixelArtTextureJson,

  /** Base machine hull pattern (16x16) - recolored per machine */
  machineHull: {
    name: 'machine_hull',
    width: 16,
    height: 16,
    palette: {
      p: '#29e3ff',
      a: '#ffe44d',
      d: '#121a2b',
      w: '#e8faff',
    },
    pixels: [
      'dddddddddddddddd',
      'dppppppppppppppd',
      'dppaaaaaaaaaappd',
      'dppppppppppppppd',
      'dppddddddddddppd',
      'dppdwwwwwwwwdppd',
      'dppdwwwwwwwwdppd',
      'dppddddddddddppd',
      'dppppppppppppppd',
      'dppppaawwaappppd',
      'dppppaawwaappppd',
      'dppppppppppppppd',
      'dppddddddddddppd',
      'dppaaaaaaaaaappd',
      'dppppppppppppppd',
      'dddddddddddddddd',
    ],
  } satisfies PixelArtTextureJson,

  /** Cloud sea pixel tile (16x16) */
  cloudSea: {
    name: 'cloud_sea',
    width: 16,
    height: 16,
    palette: {
      '.': '#162847',
      a: '#203a66',
      b: '#2e528c',
      c: '#4673b5',
    },
    pixels: [
      '....aaaa........',
      '..aabbbbaa......',
      '.abbbccbbba.....',
      '.aabbbbbbaa.....',
      '...aaaaaa...aa..',
      '...........abba.',
      '..........abccba',
      '..........aabbaa',
      '....aa..........',
      '..aabbaa........',
      '.abccbbba...aa..',
      '.aabbbbaa..abba.',
      '...aaaa...abbbba',
      '..........aabbaa',
      '............aa..',
      '................',
    ],
    repeatX: 48,
    repeatY: 48,
  } satisfies PixelArtTextureJson,

  /** Distant city building facade pixel tile (8x16) */
  cityBuilding: {
    name: 'city_building',
    width: 8,
    height: 16,
    palette: {
      d: '#0e1729',
      m: '#182642',
      c: '#29e3ff',
      y: '#ffe44d',
      p: '#ff4d94',
    },
    pixels: [
      'dddddddd',
      'dmcmymmd',
      'dddddddd',
      'dmmcmcmd',
      'dddddddd',
      'dyymmmmd',
      'dddddddd',
      'dmpmcmmd',
      'dddddddd',
      'dmmmmcmd',
      'dddddddd',
      'dcmmymmd',
      'dddddddd',
      'dmmpmmmd',
      'dddddddd',
      'dddddddd',
    ],
    repeatX: 1,
    repeatY: 3,
  } satisfies PixelArtTextureJson,

  /** Retro-SF sky grid/star dome pattern (16x16 tiled) */
  skyPattern: {
    name: 'sky_pattern',
    width: 16,
    height: 16,
    palette: {
      '.': '#081024',
      g: '#102040',
      s: '#7deaff',
      p: '#ff66a3',
    },
    pixels: [
      'gggggggggggggggg',
      'g...............',
      'g...s...........',
      'g...............',
      'g.............s.',
      'g...............',
      'g.......p.......',
      'g...............',
      'g...............',
      'g..s............',
      'g...............',
      'g..........s....',
      'g...............',
      'g.....s.........',
      'g...............',
      'g...............',
    ],
    repeatX: 24,
    repeatY: 12,
  } satisfies PixelArtTextureJson,

  /** Boost pad / dash plate glowing retro-SF chevrons (16x16) */
  boostPad: {
    name: 'boost_pad',
    width: 16,
    height: 16,
    palette: {
      '.': '#0b1c36',
      b: '#133a6b',
      c: '#00f0ff',
      y: '#ffe44d',
      w: '#ffffff',
    },
    pixels: [
      'ccccccyyyycccccc',
      'b....cywwyc....b',
      'b...cyw..wyc...b',
      'b..cyw....wyc..b',
      'b.cyw..yy..wyc.b',
      'b.cw..ywwy..wc.b',
      'b....yw..wy....b',
      'b...yw....wy...b',
      'b..cyw....wyc..b',
      'b.cyw..cc..wyc.b',
      'b.cw..cwwc..wc.b',
      'b....cw..wc....b',
      'b...cw....wc...b',
      'b..cw......wc..b',
      'b.cb........bc.b',
      'ccccccyyyycccccc',
    ],
  } satisfies PixelArtTextureJson,

  /** Clear daytime panoramic sky dome (128x64 dithered, repeatX=2, repeatY=1) for SKYLINE CIRCUIT */
  daySkyPattern: (() => {
    const W = 128;
    const H = 64;
    const rows: string[] = [];
    const bands = ['z', 'z', 'b', 'b', 'c', 'c', 's', 's', 'h', 'm', 'm', 'h', 's', 'c', 'b', 'z'];
    // Non-repetitive cumulus puffs around the panoramic horizon
    const clouds = [
      { cx: 14, cy: 31, rx: 11, ry: 3.4 },
      { cx: 21, cy: 29, rx: 7, ry: 3.2 },
      { cx: 48, cy: 25, rx: 13, ry: 2.8 },
      { cx: 56, cy: 27, rx: 8, ry: 2.2 },
      { cx: 82, cy: 33, rx: 14, ry: 3.8 },
      { cx: 91, cy: 30, rx: 9, ry: 3.5 },
      { cx: 114, cy: 27, rx: 10, ry: 2.6 },
    ];
    for (let y = 0; y < H; y++) {
      let row = '';
      const fy = (y / (H - 1)) * (bands.length - 1);
      const bi = Math.min(bands.length - 2, Math.floor(fy));
      const frac = fy - bi;
      for (let x = 0; x < W; x++) {
        const bayer = ((x & 1) * 2 + (y & 1)) * 0.25 + 0.125;
        let ch = frac > bayer ? bands[bi + 1] : bands[bi];
        // High wispy cirrus streaks (rows 12..21)
        if (y >= 12 && y <= 21) {
          const w1 = 16 + Math.sin((x / W) * Math.PI * 2) * 2.1 + Math.sin((x / W) * Math.PI * 6 + 1.4) * 1.1;
          if (Math.abs(y - w1) < 0.7 && ((x * 7) % 128) < 42 && ((x + y) & 1) === 0) ch = 'w';
        }
        // Varied cumulus clouds (rows 22..38)
        for (let i = 0; i < clouds.length; i++) {
          const cl = clouds[i];
          let dx = Math.abs(x - cl.cx);
          if (dx > W * 0.5) dx = W - dx;
          const dy = y - cl.cy;
          const d = (dx * dx) / (cl.rx * cl.rx) + (dy * dy) / (cl.ry * cl.ry);
          if (d < 1.0) {
            if (dy > cl.ry * 0.35) ch = 'g';
            else if (dy > -cl.ry * 0.15) ch = 'l';
            else ch = 'w';
          }
        }
        row += ch;
      }
      rows.push(row);
    }
    return {
      name: 'day_sky_pattern',
      width: W,
      height: H,
      palette: {
        z: '#1968c9', // deep cobalt zenith
        b: '#2b82e0', // clear azure
        c: '#46a0f0', // bright sky blue
        s: '#73bff8', // soft lower sky
        h: '#a8dcfb', // horizon mist
        m: '#d4eefd', // bright pale horizon
        w: '#ffffff', // sunlit cloud top
        l: '#e2eff8', // cloud body
        g: '#b4cce0', // cloud underside shadow
      },
      pixels: rows,
      repeatX: 2,
      repeatY: 1,
    } satisfies PixelArtTextureJson;
  })(),

  /** White to light-gray cloud sea pixel tile (16x16) */
  cloudSeaWhite: {
    name: 'cloud_sea_white',
    width: 16,
    height: 16,
    palette: {
      '.': '#b8c6d4',
      a: '#cdd8e3',
      b: '#e2eaf2',
      c: '#f5f9fc',
    },
    pixels: [
      '....aaaa........',
      '..aabbbbaa......',
      '.abbbccbbba.....',
      '.aabbbbbbaa.....',
      '...aaaaaa...aa..',
      '...........abba.',
      '..........abccba',
      '..........aabbaa',
      '....aa..........',
      '..aabbaa........',
      '.abccbbba...aa..',
      '.aabbbbaa..abba.',
      '...aaaa...abbbba',
      '..........aabbaa',
      '............aa..',
      '................',
    ],
    repeatX: 46,
    repeatY: 46,
  } satisfies PixelArtTextureJson,

  /** Glass skyscraper facade 1 - bright cyan curtain wall (8x16) */
  glassTower1: {
    name: 'glass_tower_1',
    width: 8,
    height: 16,
    palette: {
      f: '#4c627a',
      g: '#7ec4e8',
      h: '#bce8ff',
      d: '#33485e',
    },
    pixels: [
      'ffffffff',
      'fghgghgf',
      'fggggggf',
      'fdddddd f'.replace(' ', ''),
      'fghgghgf',
      'fggggggf',
      'ffffffff',
      'fggghhgf',
      'fggggggf',
      'fddddddf',
      'fghgghgf',
      'fggggggf',
      'ffffffff',
      'fggghhgf',
      'fggggggf',
      'fddddddf',
    ],
    repeatX: 1,
    repeatY: 3,
  } satisfies PixelArtTextureJson,

  /** Glass skyscraper facade 2 - silver-steel vertical bands (8x16) */
  glassTower2: {
    name: 'glass_tower_2',
    width: 8,
    height: 16,
    palette: {
      s: '#8fa3b8',
      g: '#5c9ec4',
      h: '#a6dcfa',
      d: '#3b4e63',
    },
    pixels: [
      'ssgshgss',
      'ssggdgss',
      'ssgshgss',
      'dddddddd',
      'ssgshgss',
      'ssggdgss',
      'ssgshgss',
      'dddddddd',
      'ssgshgss',
      'ssggdgss',
      'ssgshgss',
      'dddddddd',
      'ssgshgss',
      'ssggdgss',
      'ssgshgss',
      'dddddddd',
    ],
    repeatX: 1,
    repeatY: 3,
  } satisfies PixelArtTextureJson,

  /** Glass skyscraper facade 3 - white-framed azure tower (8x16) */
  glassTower3: {
    name: 'glass_tower_3',
    width: 8,
    height: 16,
    palette: {
      w: '#d5e2ed',
      g: '#4a8ec2',
      h: '#92d2f7',
      d: '#2c4561',
    },
    pixels: [
      'wwwwwwww',
      'wghwwhgw',
      'wgdwwdgw',
      'wghwwhgw',
      'wwwwwwww',
      'wghwwhgw',
      'wgdwwdgw',
      'wghwwhgw',
      'wwwwwwww',
      'wghwwhgw',
      'wgdwwdgw',
      'wghwwhgw',
      'wwwwwwww',
      'wghwwhgw',
      'wgdwwdgw',
      'wwwwwwww',
    ],
    repeatX: 1,
    repeatY: 3,
  } satisfies PixelArtTextureJson,

  /** Ominous grey-yellow storm panoramic sky dome (128x64 dithered, repeatX=2, repeatY=1) for TEMPEST JUNGLE */
  stormSkyPattern: (() => {
    const W = 128;
    const H = 64;
    const rows: string[] = [];
    const bands = ['k', 'k', 'd', 'd', 'g', 'g', 'm', 'm', 'y', 'o', 'y', 'm', 'g', 'd', 'k', 'k'];
    for (let y = 0; y < H; y++) {
      let row = '';
      const fy = (y / (H - 1)) * (bands.length - 1);
      const bi = Math.min(bands.length - 2, Math.floor(fy));
      const frac = fy - bi;
      for (let x = 0; x < W; x++) {
        const bayer = ((x & 1) * 2 + (y & 1)) * 0.25 + 0.125;
        let ch = frac > bayer ? bands[bi + 1] : bands[bi];
        // Billowing multi-frequency dark grey thunderheads (rows 10..36)
        const p = (x / W) * Math.PI * 2;
        const n1 = Math.sin(p * 2 + 0.4) * 3.2 + Math.sin(p * 5 - 1.1) * 1.9 + Math.cos(p * 9 + 0.7) * 1.1;
        const n2 = Math.cos(p * 3 - 0.6) * 2.6 + Math.sin(p * 7 + 1.8) * 1.4;
        if (y >= 10 && y <= 35) {
          const distTop = y - (18 + n1);
          const distLow = y - (29 + n2);
          if (Math.abs(distTop) < 3.2) {
            ch = distTop < -1.0 ? 'k' : distTop < 1.2 ? 'd' : 'g';
          }
          if (Math.abs(distLow) < 2.8) {
            ch = distLow < -0.6 ? 'd' : distLow < 1.2 ? 'm' : 'y';
          }
          // Subtle ominous dull-yellow cloud-break glow between storm banks
          if (distTop > 3.2 && distLow < -2.8 && ((x + y) & 1) === 0 && Math.sin(p * 3 + 0.9) > 0.15) {
            ch = 'l';
          }
        }
        row += ch;
      }
      rows.push(row);
    }
    return {
      name: 'storm_sky_pattern',
      width: W,
      height: H,
      palette: {
        k: '#252829', // brooding dark slate zenith
        d: '#363a3a', // heavy storm cloud shadow
        g: '#4a4e4b', // overcast grey
        m: '#61645c', // warm-grey mid cloud
        y: '#7d7a5e', // grey-yellow storm haze
        o: '#968f63', // muted yellow-ochre horizon
        l: '#b2a66b', // subtle ominous yellow break
      },
      pixels: rows,
      repeatX: 2,
      repeatY: 1,
    } satisfies PixelArtTextureJson;
  })(),

  /** Endless green-to-black jungle canopy ground tile (16x16) */
  jungleCanopy: {
    name: 'jungle_canopy',
    width: 16,
    height: 16,
    palette: {
      '.': '#07140b',
      a: '#0d2614',
      b: '#163d1e',
      c: '#215728',
      d: '#2d6e30',
    },
    pixels: [
      '.aabba....aabb..',
      'aabccba..aabcca.',
      'abcdcba..abccba.',
      '.aabba....aaaa..',
      '.....aabba......',
      '....aabccba..aa.',
      '.aa.abcdcba.abba',
      'abb..aabba..abca',
      'abca........aaba',
      '.aa..aabb.......',
      '....aabccba..aa.',
      '..a.abcdcba.abca',
      '.ab..aabba..abba',
      '.aba........aaa.',
      '..aa...aabba....',
      '......aabccba...',
    ],
    repeatX: 56,
    repeatY: 56,
  } satisfies PixelArtTextureJson,

  /** Weathered ancient monolithic ruin stone + moss + amber glyphs (8x16) */
  ancientRuin: {
    name: 'ancient_ruin',
    width: 8,
    height: 16,
    palette: {
      d: '#292b24',
      m: '#45473a',
      l: '#636552',
      g: '#1d4d25',
      y: '#c4a83b',
    },
    pixels: [
      'dddddddd',
      'dmmllmm d'.replace(' ', ''),
      'dggllmgd',
      'dddddddd',
      'dmmyymmd',
      'dmlmmlmd',
      'dddddddd',
      'dggmmggd',
      'dmmllmm d'.replace(' ', ''),
      'dddddddd',
      'dmlmmlmd',
      'dmmyymmd',
      'dddddddd',
      'dggmmggd',
      'dmmmmmm d'.replace(' ', ''),
      'dddddddd',
    ],
    repeatX: 1,
    repeatY: 2,
  } satisfies PixelArtTextureJson,

  /** Red-brown striated canyon mesa rock (8x16) for SOLAR CANYON */
  canyonMesa: {
    name: 'canyon_mesa',
    width: 8,
    height: 16,
    palette: {
      d: '#4d1f14',
      m: '#7a331e',
      l: '#a84d2a',
      h: '#cc713b',
    },
    pixels: [
      'hhhhhhhh',
      'llllllll',
      'lmlmmlml',
      'mmmmmmmm',
      'dddddddd',
      'mmmmmmmm',
      'llllllll',
      'hhlhhhlh',
      'llllllll',
      'mmmmmmmm',
      'mdmddmdm',
      'dddddddd',
      'mmmmmmmm',
      'llllllll',
      'mmmmmmmm',
      'dddddddd',
    ],
    repeatX: 2,
    repeatY: 2,
  } satisfies PixelArtTextureJson,

  /** Cyan/white ice crystal pillar texture (8x16) for ARCTIC AURORA */
  iceCrystal: {
    name: 'ice_crystal',
    width: 8,
    height: 16,
    palette: {
      d: '#2c7da0',
      m: '#61b5d9',
      l: '#a9e4f7',
      w: '#ebfbff',
    },
    pixels: [
      'wwllmmdd',
      'wllmmddd',
      'llmmddml',
      'lmmddmll',
      'mmddmllw',
      'mddmllww',
      'ddmllwwl',
      'dmllwwll',
      'wwllmmdd',
      'wllmmddd',
      'llmmddml',
      'lmmddmll',
      'mmddmllw',
      'mddmllww',
      'ddmllwwl',
      'dmllwwll',
    ],
    repeatX: 1,
    repeatY: 2,
  } satisfies PixelArtTextureJson,

  /** Retro-SF planet surface texture (16x16) for ORBITAL RING */
  planetSurface: {
    name: 'planet_surface',
    width: 16,
    height: 16,
    palette: {
      o: '#0e366b',
      b: '#185499',
      g: '#2a856e',
      c: '#d4e8ff',
    },
    pixels: [
      'cccccccccccccccc',
      'oobbbccbbboobboo',
      'obggbbbggbbboooo',
      'obgggbbgggbbbooo',
      'oobggbbggbbbccoo',
      'ooobbbbbbbcccooo',
      'ooooobbbbooooooo',
      'ooobgggbboobbooo',
      'oobgggggbbggbboo',
      'oobggggbbgggbboo',
      'ooobggbbbggbbooo',
      'oocccbbbbbbboooo',
      'ooocccbbbooooooo',
      'oooobbbboobboooo',
      'oobbbccbbboobboo',
      'cccccccccccccccc',
    ],
    repeatX: 2,
    repeatY: 1,
  } satisfies PixelArtTextureJson,

  /** Sunset canyon panoramic sky dome (64x64 dithered, repeatX=4, repeatY=1) for SOLAR CANYON */
  sunsetSkyPattern: (() => {
    const W = 64;
    const H = 64;
    const rows: string[] = [];
    const bands = ['z', 'z', 'v', 'v', 'm', 'm', 'r', 'r', 'o', 'a', 'g', 'g', 'a', 'o', 'r', 'm'];
    for (let y = 0; y < H; y++) {
      let row = '';
      const fy = (y / (H - 1)) * (bands.length - 1);
      const bi = Math.min(bands.length - 2, Math.floor(fy));
      const frac = fy - bi;
      for (let x = 0; x < W; x++) {
        // Ordered 2x2 Bayer dither for authentic 16-bit retro sky gradient
        const bayer = ((x & 1) * 2 + (y & 1)) * 0.25 + 0.125;
        let ch = frac > bayer ? bands[bi + 1] : bands[bi];
        // Sleek horizontal sunset cloud streaks in upper/mid sky (rows 18..38)
        if (y >= 18 && y <= 38) {
          const wave1 = Math.sin((x / W) * Math.PI * 2) * 2.2 + Math.sin((x / W) * Math.PI * 6 + 1.1) * 1.1;
          if (Math.abs(y - (24 + wave1)) < 1.1 && (x % 32) < 19) ch = 'c';
          if (Math.abs(y - (25.5 + wave1)) < 0.8 && (x % 32) < 17) ch = 'd';
          const wave2 = Math.cos((x / W) * Math.PI * 4 + 0.6) * 1.6;
          if (Math.abs(y - (33 + wave2)) < 0.9 && ((x + 14) % 28) < 15) ch = 'c';
        }
        row += ch;
      }
      rows.push(row);
    }
    return {
      name: 'sunset_sky_pattern',
      width: W,
      height: H,
      palette: {
        z: '#170f2e',
        v: '#361745',
        m: '#692149',
        r: '#ad343d',
        o: '#e5642a',
        a: '#ffa238',
        g: '#ffd366',
        c: '#ff9654',
        d: '#4d1a38',
      },
      pixels: rows,
      repeatX: 4,
      repeatY: 1,
    } satisfies PixelArtTextureJson;
  })(),

  /** Deep space pinpoint starfield + subtle diagonal nebula (64x64, repeatX=6, repeatY=3) for ORBITAL RING */
  spaceSkyPattern: (() => {
    const W = 64;
    const H = 64;
    const rows: string[] = [];
    let seed = 42019;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let y = 0; y < H; y++) {
      let row = '';
      for (let x = 0; x < W; x++) {
        // Soft diagonal Milky Way nebula ribbon
        const diag = Math.sin(((x + y * 0.75) / W) * Math.PI * 2);
        const ripple = Math.sin((x * 0.25) - (y * 0.18)) * 0.35;
        const neb = diag + ripple;
        const dither = ((x + y) & 1) === 0;
        let ch = '.';
        if (neb > 0.78) ch = dither ? 'c' : 'p';
        else if (neb > 0.48) ch = dither ? 'n' : '.';
        // Crisp 1-pixel stars
        const r = rand();
        if (r < 0.008) ch = 'w';
        else if (r < 0.014) ch = 'b';
        else if (r < 0.018) ch = 'y';
        row += ch;
      }
      rows.push(row);
    }
    return {
      name: 'space_sky_pattern',
      width: W,
      height: H,
      palette: {
        '.': '#03050d',
        n: '#0a1530',
        p: '#1b1642',
        c: '#12335c',
        w: '#ffffff',
        b: '#8ce6ff',
        y: '#ffe499',
      },
      pixels: rows,
      repeatX: 6,
      repeatY: 3,
    } satisfies PixelArtTextureJson;
  })(),

  /** Polar aurora ribbons + crisp starry arctic night sky dome (64x64, repeatX=4, repeatY=1) for ARCTIC AURORA */
  auroraSkyPattern: (() => {
    const W = 64;
    const H = 64;
    const rows: string[] = [];
    let seed = 77311;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let y = 0; y < H; y++) {
      let row = '';
      for (let x = 0; x < W; x++) {
        let ch = y > 40 ? 'h' : y > 32 ? 'd' : '.';
        // Graceful waving aurora curtains across rows 10..33
        const phase = (x / W) * Math.PI * 2;
        const cur1 = 22 + Math.sin(phase) * 4.5 + Math.sin(phase * 3 + 0.8) * 1.8;
        const cur2 = 16 + Math.cos(phase * 2 + 1.2) * 3.5;
        const dist1 = y - cur1;
        const dist2 = y - cur2;
        const shimmer = ((x * 3 + y) % 5) !== 0;

        if (dist1 >= -1.2 && dist1 <= 2.4 && shimmer) {
          ch = dist1 < 0.8 ? 'e' : 'c';
        } else if (dist1 > 2.4 && dist1 <= 5.0 && ((x + y) & 1) === 0) {
          ch = 'g';
        } else if (dist1 >= -4.2 && dist1 < -1.2 && ((x + y) & 1) === 0) {
          ch = 'p';
        } else if (dist2 >= -0.8 && dist2 <= 1.8 && shimmer) {
          ch = dist2 < 0.6 ? 'c' : 'e';
        } else if (dist2 >= -3.0 && dist2 < -0.8 && ((x + y) & 1) === 0) {
          ch = 'p';
        }

        // Crisp 1-pixel polar stars in dark night regions
        if ((ch === '.' || ch === 'd') && rand() < 0.022) {
          ch = 'w';
        }
        row += ch;
      }
      rows.push(row);
    }
    return {
      name: 'aurora_sky_pattern',
      width: W,
      height: H,
      palette: {
        '.': '#050d1e',
        d: '#091a34',
        h: '#163a5c',
        w: '#e8f7ff',
        p: '#6e38d6',
        c: '#22c2f0',
        e: '#2be89c',
        g: '#105c52',
      },
      pixels: rows,
      repeatX: 4,
      repeatY: 1,
    } satisfies PixelArtTextureJson;
  })(),
};
