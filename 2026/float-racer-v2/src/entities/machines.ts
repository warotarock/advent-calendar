import { MachineSpec } from '../game/types';
import { CustomMachineRecord } from '../storage/CustomModelDB';

type PerformanceStats = Pick<
  MachineSpec,
  'maxSpeedKmh' | 'acceleration' | 'handling' | 'mass' | 'adhesion'
>;

/**
 * 既存4種類の検証済み性能プリセット。
 * 追加マシンおよびカスタムマシンの性能継承元はすべてこの4種に統一する。
 */
const PERF_BALANCED: PerformanceStats = {
  maxSpeedKmh: 1320,
  acceleration: 470,
  handling: 1.08,
  mass: 1.0,
  adhesion: 1.0,
};

const PERF_SPEED: PerformanceStats = {
  maxSpeedKmh: 1410,
  acceleration: 410,
  handling: 0.96,
  mass: 1.25,
  adhesion: 0.94,
};

const PERF_AGILE: PerformanceStats = {
  maxSpeedKmh: 1270,
  acceleration: 540,
  handling: 1.28,
  mass: 0.88,
  adhesion: 1.12,
};

const PERF_HEAVY: PerformanceStats = {
  maxSpeedKmh: 1360,
  acceleration: 430,
  handling: 1.0,
  mass: 1.45,
  adhesion: 1.05,
};

/**
 * 既存4機（カスタムマシンの性能継承元・コース解析の検証対象としても使用）
 */
export const BASE_PERFORMANCE_MACHINES: MachineSpec[] = [
  {
    id: 'falcon-x',
    name: 'BLUE EAGLE Z',
    code: 'EZ-01',
    primaryColor: '#1f6bff',
    accentColor: '#ff2a7a',
    ...PERF_BALANCED,
    modelUrl: './models/machine_001.vmodel.json',
    thumbnailUrl: './models/machine_001_thumb.png',
    description: 'バランス型の標準フロートマシン。安定した旋回と扱いやすい推力。',
  },
  {
    id: 'crimson-bolt',
    name: 'NOVA INTERCEPTOR',
    code: 'CB-09',
    primaryColor: '#d8e4f5',
    accentColor: '#ff7a1a',
    ...PERF_SPEED,
    modelUrl: './models/machine_014.vmodel.json',
    thumbnailUrl: './models/machine_014_thumb.png',
    description: '最高速特化の重スラスター機。高速域で伸びが強くタックルも強力。',
  },
  {
    id: 'emerald-dart',
    name: 'CYBER TWIN-POD',
    code: 'ED-04',
    primaryColor: '#18d4e8',
    accentColor: '#ff2a85',
    ...PERF_AGILE,
    modelUrl: './models/machine_003.vmodel.json',
    thumbnailUrl: './models/machine_003_thumb.png',
    description: '軽量・高旋回ツインポッド機。インコース取りと加速復帰に優れる。',
  },
  {
    id: 'solar-titan',
    name: 'SOLAR RING-WING',
    code: 'ST-77',
    primaryColor: '#ffe033',
    accentColor: '#cc1f66',
    ...PERF_HEAVY,
    modelUrl: './models/machine_002.vmodel.json',
    thumbnailUrl: './models/machine_002_thumb.png',
    description: '高質量のリングウィング装甲機。マシン同士の接触で押し負けにくい。',
  },
];

function createExtraMachine(
  num: number,
  name: string,
  code: string,
  primaryColor: string,
  accentColor: string,
  perf: PerformanceStats,
  description: string
): MachineSpec {
  const padded = String(num).padStart(3, '0');
  return {
    id: `machine-${padded}`,
    name,
    code,
    primaryColor,
    accentColor,
    ...perf,
    modelUrl: `./models/machine_${padded}.vmodel.json`,
    thumbnailUrl: `./models/machine_${padded}_thumb.png`,
    description,
  };
}

export const MACHINES: MachineSpec[] = [
  ...BASE_PERFORMANCE_MACHINES,
  createExtraMachine(
    4,
    'VERDANT VIPER',
    'VV-04',
    '#44cc22',
    '#1aa3d8',
    PERF_BALANCED,
    '鮮やかな緑と蒼の流線型ダート機。癖のない挙動で幅広いコースに対応するバランス仕様。'
  ),
  createExtraMachine(
    5,
    'PEARL ORBITER',
    'PO-05',
    '#d8e4ee',
    '#5a768a',
    PERF_BALANCED,
    '丸みを帯びた白銀の軌道カプセル型フロート機。安定した姿勢制御と扱いやすさが持ち味。'
  ),
  createExtraMachine(
    6,
    'SCARLET VANGUARD',
    'SV-06',
    '#e64518',
    '#e8eef5',
    PERF_SPEED,
    '高い垂直尾翼と鋭利な主翼を備えた真紅の星間戦闘機型。直線番長の最高速セッティング。'
  ),
  createExtraMachine(
    7,
    'MANTIS SCYTHE',
    'MS-07',
    '#18f0c8',
    '#cc2233',
    PERF_AGILE,
    '前方へ突き出すシアンブレードが特徴の鋭角機。鋭い切れ込みと高加速でインコースを制す。'
  ),
  createExtraMachine(
    8,
    'NIGHTFALL STALKER',
    'NS-08',
    '#263266',
    '#b82830',
    PERF_SPEED,
    '濃紺と深紅の重装甲ツインポッド・インターセプター。大口径スラスターで高速域を駆け抜ける。'
  ),
  createExtraMachine(
    9,
    'AQUA DOLPHIN',
    'AD-09',
    '#1898f0',
    '#66f0ff',
    PERF_AGILE,
    '滑らかな空力ボディと大型バブルキャノピーの蒼色流線機。軽快なハンドリングと復帰力が強み。'
  ),
  createExtraMachine(
    10,
    'AMBER HORNET',
    'AH-10',
    '#f2b824',
    '#8c2228',
    PERF_BALANCED,
    '黄金と臙脂のカナード翼を備えた高機動レーサー。速度と旋回を高次元で両立した万能型。'
  ),
  createExtraMachine(
    11,
    'IRON BEHEMOTH',
    'IB-11',
    '#687484',
    '#2c3440',
    PERF_HEAVY,
    '重厚なガンメタル装甲の要塞級フロートクルーザー。圧倒的質量で乱戦の接触を弾き返す。'
  ),
  createExtraMachine(
    12,
    'NEON VALKYRIE',
    'NV-12',
    '#f054a8',
    '#38f0ff',
    PERF_SPEED,
    'ネオンピンクとシアンが映える6連スラスター・サイバー機。高出力推力でトップスピードへ到達。'
  ),
  createExtraMachine(
    13,
    'JUNGLE BASTION',
    'JB-13',
    '#5e6e3e',
    '#3a4424',
    PERF_HEAVY,
    '迷彩塗装の重装甲ミリタリー・ホバータンク機。頑強な車体と力強いタックルが武器の重量型。'
  ),
  createExtraMachine(
    15,
    'BLAZE HAMMER',
    'BH-15',
    '#f06818',
    '#882410',
    PERF_SPEED,
    '双発インテークと肉厚装甲の灼熱オレンジ重推力機。高速域での伸びと押し出しの強さを誇る。'
  ),
  createExtraMachine(
    16,
    'SOLAR FANG',
    'SF-16',
    '#ff8818',
    '#58d840',
    PERF_AGILE,
    '鋭い双叉フォークノーズが風を切り裂く軽量アタック機。俊敏なコーナリングと加速性能が光る。'
  ),
  createExtraMachine(
    17,
    'APEX SHUTTLE',
    'AS-17',
    '#dce4ee',
    '#e85820',
    PERF_BALANCED,
    'デルタ翼リフティングボディの軌道シャトル型マシン。クセのない安定巡航で初心者にも扱いやすい。'
  ),
  createExtraMachine(
    18,
    'SYNTHWAVE PHANTOM',
    'SP-18',
    '#e844c8',
    '#28a0ff',
    PERF_SPEED,
    'マゼンタとブルーの電脳双胴フォルムを持つ6発スラスター機。高速巡航に特化した電脳レーサー。'
  ),
  createExtraMachine(
    19,
    'CRIMSON FORMULA',
    'CF-19',
    '#d82420',
    '#28d0c8',
    PERF_SPEED,
    'フロントウィングを備えた真紅のフォーミュラ機。極限まで絞ったノーズで最高速領域へ突入する。'
  ),
  createExtraMachine(
    20,
    'GOLDEN HANIWA',
    'GH-20',
    '#e8b428',
    '#7a4818',
    PERF_HEAVY,
    '古代のロマンを乗せて音速で駆ける黄金の埴輪フロート機。見た目通りのどっしりとした重量装甲仕様。'
  ),
  createExtraMachine(
    21,
    'ROYAL PHOENIX',
    'RP-21',
    '#c82028',
    '#f0c428',
    PERF_HEAVY,
    '真紅と黄金の重厚な翼を纏うフラッグシップ機。高い質量と安定感で混戦を堂々と突破する。'
  ),
  createExtraMachine(
    22,
    'MECHA STRIDER',
    'MS-22',
    '#1878f0',
    '#e82838',
    PERF_BALANCED,
    '人型ロボットが飛行形態へ変形した6連スラスター可変機。あらゆる局面をそつなくこなす万能機。'
  ),
  createExtraMachine(
    23,
    'OLIVE GOLIATH',
    'OG-23',
    '#687844',
    '#384428',
    PERF_HEAVY,
    'オリーブドラブの重装甲と大口径単発エンジンを備えた強襲機。接触戦での安定性が抜群。'
  ),
  createExtraMachine(
    24,
    'VOLT CHARGER',
    'VC-24',
    '#f2d020',
    '#2058e8',
    PERF_BALANCED,
    'イエローとブルーの鮮烈なレーシングストライプ機。素直なステアリングと加速のバランスが絶妙。'
  ),
  createExtraMachine(
    25,
    'COBALT DELTA',
    'CD-25',
    '#3888ff',
    '#98d0ff',
    PERF_SPEED,
    '鋭いデルタ翼で高速巡航に特化したコバルトブルー機。4連スラスターによる伸びやかな最高速が魅力。'
  ),
  createExtraMachine(
    26,
    'MIDNIGHT GT',
    'MG-26',
    '#1c2860',
    '#e81878',
    PERF_BALANCED,
    'マゼンタラインが走る近未来スーパーカー型ホバー機。安定した挙動でテクニカル区間も快適に走破。'
  ),
  createExtraMachine(
    27,
    'VENOM REAPER',
    'VR-27',
    '#881848',
    '#b8e838',
    PERF_SPEED,
    '深紫のボディに毒々しいライムアイが光る高速重装機。攻撃的なフォルムそのままのトップスピード型。'
  ),
  createExtraMachine(
    28,
    'GYRO HALO',
    'GH-28',
    '#8898a8',
    '#c8f028',
    PERF_HEAVY,
    '垂直ジャイロリングにより驚異の安定姿勢を保つ特殊機。重量級の推進力と高い路面追従性を兼備。'
  ),
  createExtraMachine(
    29,
    'ORBITAL RING',
    'OR-29',
    '#78889c',
    '#b8d0e4',
    PERF_HEAVY,
    '機体全周を囲む水平リング翼で路面に張り付く巡航機。重厚なフレームで他機との競り合いに強い。'
  ),
  createExtraMachine(
    30,
    'AZURE BLADE',
    'AB-30',
    '#38a8ff',
    '#28d8d0',
    PERF_AGILE,
    'オープンコックピットと前方ブレードを備えた軽量スピード機。鋭い旋回とダッシュ復帰が持ち味。'
  ),
  createExtraMachine(
    31,
    'EMERALD ARROW',
    'EA-31',
    '#20d878',
    '#e02828',
    PERF_SPEED,
    'エメラルドグリーンの矢尻フォルムで空気抵抗を抑えた高速機。直線区間でライバルを一気に突き放す。'
  ),
  createExtraMachine(
    32,
    'GOLD SCORPION',
    'GS-32',
    '#e8b820',
    '#c85818',
    PERF_BALANCED,
    '黄金とブロンズの堅牢なフレームを持つ中量級レーサー。安定したトラクションで堅実に上位を狙える。'
  ),
  createExtraMachine(
    33,
    'SHADOW ECLIPSE',
    'SE-33',
    '#48586c',
    '#88ff20',
    PERF_AGILE,
    '三日月ブレードと緑の発光コアを備えた漆黒のステルス機。軽量高旋回で複雑なコーナーを華麗に抜ける。'
  ),
  createExtraMachine(
    34,
    'STAR X-WING',
    'SX-34',
    '#2868e8',
    '#f08048',
    PERF_BALANCED,
    '4枚のX字翼と航法ドロイドを搭載したスターファイター型。空中・路面ともに高いバランスを誇る。'
  ),
  createExtraMachine(
    35,
    'CANYON RUNNER',
    'CR-35',
    '#e86820',
    '#782028',
    PERF_BALANCED,
    '双胴ノーズと低重心ボディで荒れた路面も安定走破する機体。高速コーナーと直線のバランスが良好。'
  ),
  createExtraMachine(
    36,
    'LADYBUG TURBO',
    'LT-36',
    '#e02424',
    '#f0d838',
    PERF_AGILE,
    '愛らしいテントウムシ型ボディに4連ターボを秘めた俊敏機。圧倒的な旋回性能とロケット加速が武器。'
  ),
  createExtraMachine(
    37,
    'TITAN VOYAGER',
    'TV-37',
    '#c8d8e8',
    '#506480',
    PERF_HEAVY,
    '重厚な白銀フレームに6連スラスターを並べた大型ボイジャー機。圧倒的存在感と装甲で前線を押し切る。'
  ),
  createExtraMachine(
    38,
    'OBSIDIAN GT',
    'OG-38',
    '#2a2e34',
    '#d8a828',
    PERF_SPEED,
    '漆黒と金ラインが妖しく光る6発スラスター・ハイパーカー。最高速域での伸びを突き詰めた漆黒の弾丸。'
  ),
  createExtraMachine(
    39,
    'QUADRO VECTOR',
    'QV-39',
    '#2478e8',
    '#e83038',
    PERF_AGILE,
    '四隅のホバーリングで自在にコーナリングするクアッド機。高旋回と路面吸着でタイトコーナーを制圧。'
  ),
  createExtraMachine(
    40,
    'PHANTOM BAT',
    'PB-40',
    '#682090',
    '#c01838',
    PERF_AGILE,
    '蝙蝠の翼を思わせる紫紅のシルエットを持つナイトインターセプター。軽快な切り返しで死角から抜く。'
  ),
  createExtraMachine(
    41,
    'SOLAR SAUCER',
    'SS-41',
    '#ff7818',
    '#68e8f8',
    PERF_HEAVY,
    '太陽のコロナを象った円盤ボディの特殊UFO機。高質量と高吸着により接触にも起伏にも動じない。'
  ),
  createExtraMachine(
    42,
    'CRESCENT MOON',
    'CM-42',
    '#f8e020',
    '#68e8ff',
    PERF_AGILE,
    '三日月型の優美なフォルムで鋭いインコース取りを得意とする軽量特殊機。高い加速復帰力を備える。'
  ),
];

export const CPU_COLOR_PALETTE: Array<{ primary: string; accent: string }> = [
  { primary: '#38bdf8', accent: '#facc15' },
  { primary: '#f43f5e', accent: '#f8fafc' },
  { primary: '#34d399', accent: '#0f172a' },
  { primary: '#fb923c', accent: '#38bdf8' },
  { primary: '#a855f7', accent: '#fde047' },
  { primary: '#ec4899', accent: '#67e8f9' },
  { primary: '#eab308', accent: '#1e293b' },
  { primary: '#2dd4bf', accent: '#fb7185' },
  { primary: '#818cf8', accent: '#fef08a' },
  { primary: '#e2e8f0', accent: '#ef4444' },
];

export function customRecordToMachineSpec(record: CustomMachineRecord): MachineSpec {
  const base =
    BASE_PERFORMANCE_MACHINES.find((m) => m.id === record.basePresetId) ??
    BASE_PERFORMANCE_MACHINES[0];
  return {
    ...base,
    id: record.id,
    name: record.name,
    code: record.code || 'CUSTOM',
    primaryColor: '#29e3ff',
    accentColor: '#ffe44d',
    modelUrl: undefined,
    thumbnailUrl: undefined,
    isCustom: true,
    description: `カスタム6面図モデル（ベース: ${base.name} / ${record.modelData.voxelCount} voxels, ${record.modelData.faceCount} tris）`,
  };
}

export function getMachineById(id: string, customRecords: CustomMachineRecord[] = []): MachineSpec {
  const builtin = MACHINES.find((m) => m.id === id);
  if (builtin) return builtin;
  const custom = customRecords.find((r) => r.id === id);
  if (custom) return customRecordToMachineSpec(custom);
  return MACHINES[0];
}

/**
 * Calibrates CPU cruise speed consistently across the 30-50 car field (1100 - 1315 km/h)
 * regardless of which base chassis a CPU is assigned, ensuring skilled players can win
 * with any of the 4 performance archetypes while hands-free drivers fall behind.
 */
export function computeCpuSkill(gridIndex: number, spec: MachineSpec): number {
  const tier = ((gridIndex * 37 + 13) % 100) / 100; // deterministic spread [0, 1)
  // Top aces cruise around ~1330 km/h; mid-pack ~1230 km/h; backmarkers ~1130 km/h
  const targetCruiseKmh = 1130 + tier * 200;
  return targetCruiseKmh / spec.maxSpeedKmh;
}
