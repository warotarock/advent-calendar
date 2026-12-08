import { parseChord, parseKey } from './MusicTheory';
import { ExpandedSectionTracks, expandSectionTracks, NormalizedNote } from './SongExpander';
import { ChannelRole, InterludeStyle, Section, SongData } from './SongTypes';

export type Severity = 'ERROR' | 'WARN';

export type Diagnostic = {
  severity: Severity;
  rule: string;
  location: string;
  message: string;
  fixHint: string;
};

export type SectionMetrics = {
  sectionId: string;
  type: Section['type'];
  barCount: number;
  ch1SoundRatio: number;
  sustainRatio: number | null;
  speedContrast: number | null;
  registerOverlapRatio: number;
};

export type LintReport = {
  songId: SongData['id'];
  title: string;
  bpm: number;
  score: number;
  passed: boolean;
  errorCount: number;
  warnCount: number;
  diagnostics: Diagnostic[];
  metrics: SectionMetrics[];
};

/** 0.5拍以上の隙間（ブレス）で区切られたメロディのフレーズ単位 */
export type MelodicPhrase = {
  notes: NormalizedNote[];
  startBeat: number;
  endBeat: number;
  followingRestBeats: number;
};

const PITCHED_CHANNELS = ['ch1', 'ch2', 'ch3'] as const;
type PitchedCh = (typeof PITCHED_CHANNELS)[number];

/**
 * Main Music Linter entry point.
 * Implements all rules in docs/MUSIC_LINTER_SPEC.md:
 * - Role coverage, variety, reality (SUSTAIN / DRIVE / STAB), speed contrast
 * - Phrase-level evaluation (MAX_PHRASE_SPAN, BREATH_SIZE, DENSE_ATTACK_RUN, PHRASE_ENDING_RATIO, PHRASE_CADENCE_QUALITY)
 * - Melody / harmony / groove (LONG_TONE_HARMONY + color-note balance, SYNCOPATION_CHECK + beat 3.0 bias,
 *   PHRASE_FLOW, MOTIF_REPETITION, MELODY_STEP_RATIO, MELODY_LEAP_PRESENCE, MELODY_GAP_FILL,
 *   MELODY_CONTOUR_CLARITY, MELODY_PINGPONG, MELODY_CONSECUTIVE_SAME, MELODY_AMBITUS, MELODY_SINGLE_APEX)
 * - Interlude / break profile rules (MAX_RHYTHM_ONLY_BARS, RHYTHM_VARIATION, RHYTHM_BUILDUP, TRANSITION_LEAD_IN)
 * - Mixing & structure (REGISTER_OVERLAP, VELOCITY_HIERARCHY, LOOP_CONTINUITY, BPM_RANGE)
 */
export function lintSong(song: SongData): LintReport {
  const diagnostics: Diagnostic[] = [];
  const metrics: SectionMetrics[] = [];
  const isResult = song.profile === 'RESULT';
  const secPerBeat = 60 / song.bpm;

  // Expand all sections once
  const expandedMap = new Map<string, ExpandedSectionTracks>();
  for (const sec of song.sections) {
    expandedMap.set(sec.id, expandSectionTracks(sec));
  }

  // 1. Global rules (BPM, Role Variety, Syncopation & beat 3.0 bias, Long-Tone Color Ratio, Loop Continuity)
  diagnostics.push(...checkGlobalRules(song, expandedMap, isResult));

  // 2. Per-section rules (profile-branched)
  for (const section of song.sections) {
    const expanded = expandedMap.get(section.id)!;
    const isInterlude = section.type === 'BRIDGE' || section.type === 'INTERLUDE';
    const style: InterludeStyle | null = isInterlude
      ? (section.interludeStyle ?? 'TENSION_BREAK')
      : null;

    // 2-1. Register overlap & velocity hierarchy (common across all sections)
    const { diags: regDiags, overlapRatio } = checkRegisterOverlap(section, expanded);
    diagnostics.push(...regDiags);
    diagnostics.push(...checkVelocityHierarchy(section, expanded));

    // 2-2. Role reality (SUSTAIN / DRIVE / STAB) & speed contrast
    const { diags: roleDiags, sustainRatio, speedContrast } = checkRoleRealityAndContrast(
      section,
      expanded,
      isResult,
      style
    );
    diagnostics.push(...roleDiags);

    // 2-3. Per-note long tone harmony check (all pitched channels, all sections)
    diagnostics.push(...checkLongToneHarmonyPerNote(section, expanded));

    const ch1SoundRatio = computeCh1SoundRatio(expanded.ch1, expanded.totalBeats);

    // 2-4. Interlude / break profile branch
    if (!isResult && (style === 'RHYTHM_ATTACK' || style === 'TENSION_BREAK')) {
      diagnostics.push(...checkInterludeSection(section, expanded, style));
      metrics.push({
        sectionId: section.id,
        type: section.type,
        barCount: section.bars.length,
        ch1SoundRatio,
        sustainRatio,
        speedContrast,
        registerOverlapRatio: overlapRatio,
      });
      continue;
    }

    // 2-5. Regular sections (A_MELO / B_MELO / CHORUS) / SOLO_SHOWCASE / INTRO
    if (!isResult && section.type !== 'INTRO') {
      diagnostics.push(...checkRoleCoverage(section));
    }

    if (!isResult && section.roleMap.ch1 !== 'REST' && section.roleMap.ch1 !== 'STAB') {
      const phrases = extractPhrases(expanded.ch1, expanded.totalBeats, 0.5);
      diagnostics.push(
        ...checkPhraseMetrics(
          section,
          expanded,
          phrases,
          secPerBeat,
          style === 'SOLO_SHOWCASE',
          song,
          expandedMap
        )
      );
      diagnostics.push(...checkMelodyQuality(section, expanded, phrases));
    }

    if (!isResult && (section.type === 'INTRO' || style === 'SOLO_SHOWCASE')) {
      diagnostics.push(...checkTransitionLeadIn(section, expanded));
    }

    metrics.push({
      sectionId: section.id,
      type: section.type,
      barCount: section.bars.length,
      ch1SoundRatio,
      sustainRatio,
      speedContrast,
      registerOverlapRatio: overlapRatio,
    });
  }

  const errorCount = diagnostics.filter((d) => d.severity === 'ERROR').length;
  const warnCount = diagnostics.filter((d) => d.severity === 'WARN').length;
  const score = Math.max(0, 100 - errorCount * 15 - warnCount * 5);

  return {
    songId: song.id,
    title: song.title,
    bpm: song.bpm,
    score,
    passed: errorCount === 0 && score >= 80,
    errorCount,
    warnCount,
    diagnostics,
    metrics,
  };
}

function isNormalMelodySection(sec: Section): boolean {
  return sec.type === 'A_MELO' || sec.type === 'B_MELO' || sec.type === 'CHORUS';
}

function checkGlobalRules(
  song: SongData,
  expandedMap: Map<string, ExpandedSectionTracks>,
  isResult: boolean
): Diagnostic[] {
  const diags: Diagnostic[] = [];

  // BPM_RANGE
  if (!isResult && (song.bpm < 145 || song.bpm > 185)) {
    diags.push({
      severity: 'WARN',
      rule: 'BPM_RANGE',
      location: song.id,
      message: `BPM ${song.bpm} はレース／タイトル推奨帯域（145〜185）外です。`,
      fixHint: 'スピード感を確保するため BPM を 145〜185 の範囲に設定してください。',
    });
  }

  // ROLE_VARIETY (2+ normal sections -> >= 2 unique roleMap patterns)
  if (!isResult) {
    const normalSecs = song.sections.filter(isNormalMelodySection);
    if (normalSecs.length >= 2) {
      const uniqueMaps = new Set(
        normalSecs.map(
          (s) => `${s.roleMap.ch1}|${s.roleMap.ch2}|${s.roleMap.ch3}|${s.roleMap.ch4}`
        )
      );
      if (uniqueMaps.size < 2) {
        diags.push({
          severity: 'WARN',
          rule: 'ROLE_VARIETY',
          location: song.id,
          message: `通常セクション（${normalSecs.length}区間）すべてで roleMap が 1 パターンしか使われておらず単調です。`,
          fixHint:
            'Aメロ（例: ch1=HYBRID + ch2=SUSTAIN/PAD_HOLD）とサビ（ch1=SUSTAIN + ch2=DRIVE/ARP16）で役割を入れ替えてください。',
        });
      }
    }
  }

  // SYNCOPATION_CHECK:
  // 1) Each active A_MELO / CHORUS section should have >= 1 off-beat long tone or off-beat bar-crossing anticipation
  // 2) Song-wide bar-crossing notes (>= 3 occurrences) must not be >= 70% beat 3.0 starts
  if (!isResult) {
    let totalCrossings = 0;
    let beat3Crossings = 0;

    for (const sec of song.sections) {
      const ch1 = expandedMap.get(sec.id)!.ch1;
      let secOffBeatCount = 0;

      for (const n of ch1) {
        const frac = n.beat - Math.floor(n.beat);
        const isOffBeat = frac > 0.05 && frac < 0.95;
        const crossesBar = n.beat + n.duration > 4.001;

        if (isOffBeat && (n.duration >= 1.5 || crossesBar)) {
          secOffBeatCount++;
        }
        if (crossesBar) {
          totalCrossings++;
          if (Math.abs(n.beat - 3.0) < 0.05) {
            beat3Crossings++;
          }
        }
      }

      const requiresSyncopation =
        (sec.type === 'A_MELO' || sec.type === 'CHORUS') &&
        sec.roleMap.ch1 !== 'REST' &&
        sec.roleMap.ch1 !== 'STAB';

      if (requiresSyncopation && secOffBeatCount < 1) {
        diags.push({
          severity: 'WARN',
          rule: 'SYNCOPATION_CHECK',
          location: `${sec.id} / ch1`,
          message: `${sec.id} に裏拍開始のロングトーンまたは裏拍からの小節跨ぎ食い音符がありません。`,
          fixHint:
            '4拍目裏(beat: 3.5)から次小節へ跨ぐ食い音符や、裏拍(beat: 0.5 / 1.5)開始の 1.5拍以上ロングトーンを1箇所以上入れてください。',
        });
      }
    }

    if (totalCrossings >= 3 && beat3Crossings / totalCrossings >= 0.7) {
      diags.push({
        severity: 'WARN',
        rule: 'SYNCOPATION_CHECK',
        location: `${song.id} / ch1`,
        message: `小節跨ぎ音符の ${Math.round((beat3Crossings / totalCrossings) * 100)}%（${beat3Crossings}/${totalCrossings}箇所）が 3拍目表(beat: 3.0)開始に偏っており、歌謡曲的に重く聞こえます。`,
        fixHint: '小節跨ぎの一部を 4拍目裏(beat: 3.5) 開始の鋭い食い込みへ変更してください。',
      });
    }
  }

  // LONG_TONE_HARMONY (song-wide root ratio > 70% or root+5th > 80% -> WARN)
  let totalCh1LongTones = 0;
  let rootCh1LongTones = 0;
  let rootOrFifthCh1LongTones = 0;
  for (const sec of song.sections) {
    const ch1 = expandedMap.get(sec.id)!.ch1;
    for (const n of ch1) {
      if (n.duration >= 1.5 && n.midi >= 0) {
        totalCh1LongTones++;
        const chord = parseChord(n.chord);
        const pc = ((n.midi % 12) + 12) % 12;
        const fifthPc = (chord.rootPc + 7) % 12;
        if (pc === chord.rootPc) {
          rootCh1LongTones++;
          rootOrFifthCh1LongTones++;
        } else if (pc === fifthPc) {
          rootOrFifthCh1LongTones++;
        }
      }
    }
  }

  if (totalCh1LongTones >= 3 && rootCh1LongTones / totalCh1LongTones > 0.7) {
    diags.push({
      severity: 'WARN',
      rule: 'LONG_TONE_HARMONY',
      location: `${song.id} / ch1`,
      message: `曲全体の Ch1 ロングトーンのうち ${Math.round((rootCh1LongTones / totalCh1LongTones) * 100)}% がルート音です（基準: 70%以下）。`,
      fixHint: 'ロングトーンの着地音をルート音ではなくコードの 3度・7度・9度 に変更して伸びやかな響きにしてください。',
    });
  } else if (!isResult && totalCh1LongTones >= 4 && rootOrFifthCh1LongTones / totalCh1LongTones > 0.8) {
    diags.push({
      severity: 'WARN',
      rule: 'LONG_TONE_HARMONY',
      location: `${song.id} / ch1`,
      message: `曲全体の Ch1 ロングトーンのうち ${Math.round((rootOrFifthCh1LongTones / totalCh1LongTones) * 100)}% がルート・5度に偏っており和声の色彩が乏しいです（基準: 80%以下）。`,
      fixHint: 'コードの 3度・7度・9度・導音（カラーノート）でのロングトーン着地を増やして豊かな響きにしてください。',
    });
  }

  // LOOP_CONTINUITY
  if (song.sections.length > 0) {
    const loopSec =
      song.sections.find((s) => s.id === song.loopStartSectionId) ?? song.sections[0];
    const lastSec = song.sections[song.sections.length - 1];
    if (loopSec.bars.length > 0 && lastSec.bars.length > 0) {
      const firstChord = parseChord(loopSec.bars[0].chord);
      const lastBar = lastSec.bars[lastSec.bars.length - 1];
      const lastChord = parseChord(lastBar.chord);
      const lastExpanded = expandedMap.get(lastSec.id)!;
      const lastBarStart = (lastSec.bars.length - 1) * 4;
      const beat3Start = lastBarStart + 3.0;
      const beat4End = lastBarStart + 4.0;

      const anySoundInBeat4 = (['ch1', 'ch2', 'ch3', 'ch4'] as const).some((ch) =>
        lastExpanded[ch].some((n) => n.absEnd > beat3Start + 0.01 && n.absStart < beat4End - 0.01)
      );

      if (
        lastChord.rootPc === firstChord.rootPc &&
        lastChord.quality === firstChord.quality &&
        !anySoundInBeat4
      ) {
        diags.push({
          severity: 'WARN',
          rule: 'LOOP_CONTINUITY',
          location: `${lastSec.id} / bar ${lastBar.barIndex}`,
          message: '最終小節がループ先頭と同じトニック和音で終止し、4拍目が無音のためループが途切れます。',
          fixHint:
            '最終小節をドミナント(V7)や経過和音(VII/G/B等)に変更し、4拍目にフィルインまたは食い助走を入れてください。',
        });
      }
    }
  }

  return diags;
}

function checkRoleCoverage(section: Section): Diagnostic[] {
  const diags: Diagnostic[] = [];
  const { ch1, ch2, ch3, ch4 } = section.roleMap;

  const pitchedRoles: ChannelRole[] = [ch1, ch2, ch3];
  const hasSustainOrHybrid = pitchedRoles.some((r) => r === 'SUSTAIN' || r === 'HYBRID');
  const pitchedDriveCount = pitchedRoles.filter((r) => r === 'DRIVE' || r === 'HYBRID').length;
  const totalDriveCount =
    pitchedRoles.filter((r) => r === 'DRIVE').length + (ch4 === 'DRIVE' ? 1 : 0);

  if (!hasSustainOrHybrid) {
    diags.push({
      severity: 'ERROR',
      rule: 'ROLE_COVERAGE',
      location: section.id,
      message: 'Ch1〜Ch3 に伸び役（SUSTAIN または HYBRID）が1つも割り当てられていません。',
      fixHint: 'Ch1〜Ch3 のいずれかに SUSTAIN（または HYBRID）を割り当てて伸びやかさを確保してください。',
    });
  }

  if (totalDriveCount < 2 || pitchedDriveCount < 1) {
    diags.push({
      severity: 'ERROR',
      rule: 'ROLE_COVERAGE',
      location: section.id,
      message: `テンポ役（DRIVE）が不足しています（合計 ${totalDriveCount}ch、うち音程楽器 ${pitchedDriveCount}ch。基準: 合計2ch以上・音程楽器1ch以上）。`,
      fixHint:
        'Ch2(アルペジオ)やCh3(ベース)を DRIVE に設定し、Ch4ドラムと合わせて2チャンネル以上で駆動してください。',
    });
  }

  return diags;
}

function checkRoleRealityAndContrast(
  section: Section,
  tracks: ExpandedSectionTracks,
  isResult: boolean,
  interludeStyle: InterludeStyle | null
): { diags: Diagnostic[]; sustainRatio: number | null; speedContrast: number | null } {
  const diags: Diagnostic[] = [];
  const totalBeats = Math.max(4, tracks.totalBeats);
  const barCount = Math.max(1, section.bars.length);
  const densities: Partial<Record<PitchedCh, number>> = {};
  let reportedSustainRatio: number | null = null;

  for (const ch of PITCHED_CHANNELS) {
    const role = section.roleMap[ch];
    const notes = tracks[ch];
    densities[ch] = notes.length / barCount;

    if (role === 'SUSTAIN') {
      const longToneBeats = notes
        .filter((n) => n.duration >= 1.5)
        .reduce((sum, n) => sum + n.duration, 0);
      const ratio = longToneBeats / totalBeats;
      if (reportedSustainRatio === null || ch === 'ch1') {
        reportedSustainRatio = ratio;
      }
      const target = isResult ? 0.25 : section.type === 'CHORUS' && ch === 'ch1' ? 0.4 : 0.35;

      if (ratio < target) {
        diags.push({
          severity: 'ERROR',
          rule: 'SUSTAIN_REALITY',
          location: `${section.id} / ${ch}`,
          message: `roleMapでSUSTAIN宣言されていますが、1.5拍以上のロングトーン占有率が ${Math.round(ratio * 100)}% です（基準: ${Math.round(target * 100)}%以上）。`,
          fixHint: `${ch} の細かい音符を減らし、コードの3度・5度・7度で 2.0〜3.5拍 伸ばす音符を各2〜4小節に1回以上配置してください。`,
        });
      }
    }

    if (role === 'DRIVE' && !isResult) {
      const avgDuration =
        notes.length > 0
          ? notes.reduce((sum, n) => sum + n.duration, 0) / notes.length
          : 4.0;
      if (avgDuration > 0.55 || (densities[ch] ?? 0) < 6) {
        diags.push({
          severity: 'ERROR',
          rule: 'DRIVE_REALITY',
          location: `${section.id} / ${ch}`,
          message: `roleMapでDRIVE宣言されていますが、平均音価 ${avgDuration.toFixed(2)}拍・1小節平均 ${(densities[ch] ?? 0).toFixed(1)}音で推進力が不足しています（基準: 平均0.55拍以下・6音/小節以上）。`,
          fixHint:
            '8分音符(0.5拍)や16分音符(0.25拍)の刻み、または ARP16_UP / OCTAVE_8TH / SYNCOPATED_16TH プリセットに変更してください。',
        });
      }
    }

    if (role === 'STAB' && !isResult) {
      const shortCount = notes.filter(
        (n) => n.duration <= 0.501 || n.fx === 'STACCATO'
      ).length;
      const stabRatio = notes.length > 0 ? shortCount / notes.length : 0;
      if (notes.length === 0 || stabRatio < 0.75) {
        diags.push({
          severity: 'WARN',
          rule: 'STAB_REALITY',
          location: `${section.id} / ${ch}`,
          message: `roleMapでSTAB宣言されていますが、短い合いの手音符（0.5拍以下またはSTACCATO）の割合が ${Math.round(stabRatio * 100)}%（全${notes.length}音）です（基準: 75%以上）。`,
          fixHint: `${ch} を 0.25〜0.5拍の STACCATO 合いの手中心に整えるか、主旋律を弾く場合は roleMap を変更してください。`,
        });
      }
    }
  }

  let speedContrast: number | null = null;
  const sustainCh = PITCHED_CHANNELS.find((c) => section.roleMap[c] === 'SUSTAIN');
  const driveChs = PITCHED_CHANNELS.filter((c) => section.roleMap[c] === 'DRIVE');

  if (
    !isResult &&
    interludeStyle !== 'RHYTHM_ATTACK' &&
    interludeStyle !== 'TENSION_BREAK' &&
    sustainCh &&
    driveChs.length > 0
  ) {
    const sustainDensity = Math.max(0.5, densities[sustainCh] ?? 0.5);
    const maxDriveDensity = Math.max(...driveChs.map((c) => densities[c] ?? 0));
    speedContrast = maxDriveDensity / sustainDensity;
    const minContrast = section.type === 'CHORUS' ? 2.5 : 2.0;

    if (speedContrast < minContrast) {
      diags.push({
        severity: 'WARN',
        rule: 'SPEED_CONTRAST',
        location: section.id,
        message: `伸び役(${sustainCh})とテンポ役の発音密度比が ${speedContrast.toFixed(1)}倍 で、速度のコントラストが弱いです（基準: ${minContrast}倍以上）。`,
        fixHint: `${sustainCh} の音数をさらに絞って長く伸ばすか、テンポ役を16分音符ベースに細分化してください。`,
      });
    }
  }

  return { diags, sustainRatio: reportedSustainRatio, speedContrast };
}

function checkLongToneHarmonyPerNote(
  section: Section,
  tracks: ExpandedSectionTracks
): Diagnostic[] {
  const diags: Diagnostic[] = [];

  for (const ch of PITCHED_CHANNELS) {
    for (const n of tracks[ch]) {
      if (n.duration >= 1.5 && n.midi >= 0) {
        const chord = parseChord(n.chord);
        const pc = ((n.midi % 12) + 12) % 12;
        const ok = chord.chordTones.includes(pc) || chord.tensions.includes(pc);
        if (!ok) {
          diags.push({
            severity: 'ERROR',
            rule: 'LONG_TONE_HARMONY',
            location: `${section.id} / bar ${n.barIndex} / ${ch}`,
            message: `コード ${n.chord} 上で ${n.pitch}（${n.duration}拍）が構成音・テンションから外れています。`,
            fixHint: `${n.pitch} をコード ${n.chord} の 3度・5度・7度・9度 のいずれかに修正してください。`,
          });
        }
        // If note crosses into next bar for >= 0.5 beats, also validate against next bar's chord
        const nextBarIdx = n.barIndex + 1;
        const nextBarStart = nextBarIdx * 4;
        if (nextBarIdx < section.bars.length && n.absEnd >= nextBarStart + 0.5) {
          const nextChordStr = section.bars[nextBarIdx].chord;
          const nextChord = parseChord(nextChordStr);
          const okNext = nextChord.chordTones.includes(pc) || nextChord.tensions.includes(pc);
          if (!okNext) {
            diags.push({
              severity: 'ERROR',
              rule: 'LONG_TONE_HARMONY',
              location: `${section.id} / bar ${n.barIndex}->${nextBarIdx} / ${ch}`,
              message: `小節跨ぎロングトーン ${n.pitch} が跨ぎ先コード ${nextChordStr} の構成音・テンションから外れています。`,
              fixHint: `${n.pitch} を ${n.chord} と ${nextChordStr} の共通構成音・テンションに変更するか、音価を調整してください。`,
            });
          }
        }
      }
    }
  }

  return diags;
}

function computeCh1SoundRatio(ch1: NormalizedNote[], totalBeats: number): number {
  const safeTotal = Math.max(4, totalBeats);
  const soundingIntervals = ch1
    .map((n) => [Math.max(0, n.absStart), Math.min(safeTotal, n.absEnd)] as [number, number])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  let coveredBeats = 0;
  let curStart = -1;
  let curEnd = -1;
  for (const [s, e] of soundingIntervals) {
    if (curStart < 0) {
      curStart = s;
      curEnd = e;
    } else if (s <= curEnd) {
      curEnd = Math.max(curEnd, e);
    } else {
      coveredBeats += curEnd - curStart;
      curStart = s;
      curEnd = e;
    }
  }
  if (curStart >= 0) coveredBeats += curEnd - curStart;
  return coveredBeats / safeTotal;
}

/**
 * Splits a sorted Ch1 note array into MelodicPhrases wherever a rest gap >= breathThresholdBeats occurs.
 */
export function extractPhrases(
  notes: NormalizedNote[],
  sectionTotalBeats: number,
  breathThresholdBeats = 0.5
): MelodicPhrase[] {
  const pitched = notes.filter((n) => n.midi >= 0).sort((a, b) => a.absStart - b.absStart);
  if (pitched.length === 0) return [];

  const phrases: MelodicPhrase[] = [];
  let current: NormalizedNote[] = [pitched[0]];
  let currentMaxEnd = pitched[0].absEnd;

  for (let i = 1; i < pitched.length; i++) {
    const next = pitched[i];
    const gap = next.absStart - currentMaxEnd;

    if (gap >= breathThresholdBeats - 0.001) {
      phrases.push({
        notes: current,
        startBeat: current[0].absStart,
        endBeat: currentMaxEnd,
        followingRestBeats: gap,
      });
      current = [next];
      currentMaxEnd = next.absEnd;
    } else {
      current.push(next);
      currentMaxEnd = Math.max(currentMaxEnd, next.absEnd);
    }
  }

  phrases.push({
    notes: current,
    startBeat: current[0].absStart,
    endBeat: currentMaxEnd,
    followingRestBeats: Math.max(0, sectionTotalBeats - currentMaxEnd),
  });

  return phrases;
}

function hasFinalBarDrumFill(section: Section, expanded: ExpandedSectionTracks): boolean {
  if (section.bars.length === 0) return false;
  const lastBar = section.bars[section.bars.length - 1];
  if (!Array.isArray(lastBar.ch4) && lastBar.ch4.preset === 'FILL_IN') {
    return true;
  }
  const lastBarStart = (section.bars.length - 1) * 4;
  const fillHits = expanded.ch4.filter(
    (n) =>
      n.absStart >= lastBarStart + 2.0 - 0.01 &&
      n.absStart < lastBarStart + 4.0 &&
      (n.pitch === 'SNARE' || n.pitch === 'TOM_HI' || n.pitch === 'TOM_LO')
  ).length;
  return fillHits >= 4;
}

function findNextStrongBeatCh1Note(
  song: SongData,
  section: Section,
  expanded: ExpandedSectionTracks,
  expandedMap: Map<string, ExpandedSectionTracks>,
  endBar: number
): NormalizedNote | null {
  if (endBar + 1 < section.bars.length) {
    const nextBarStart = (endBar + 1) * 4;
    const hit = expanded.ch1.find(
      (n) => n.midi >= 0 && n.absStart >= nextBarStart - 0.01 && n.absStart < nextBarStart + 0.5
    );
    return hit ?? null;
  }

  const secIdx = song.sections.findIndex((s) => s.id === section.id);
  const nextSec =
    secIdx >= 0 && secIdx + 1 < song.sections.length
      ? song.sections[secIdx + 1]
      : song.sections.find((s) => s.id === song.loopStartSectionId) ?? song.sections[0];
  if (!nextSec) return null;
  const nextExpanded = expandedMap.get(nextSec.id);
  if (!nextExpanded) return null;
  const hit = nextExpanded.ch1.find((n) => n.midi >= 0 && n.absStart < 0.5);
  return hit ?? null;
}

function checkPhraseMetrics(
  section: Section,
  expanded: ExpandedSectionTracks,
  phrases: MelodicPhrase[],
  secPerBeat: number,
  isSolo: boolean,
  song: SongData,
  expandedMap: Map<string, ExpandedSectionTracks>
): Diagnostic[] {
  const diags: Diagnostic[] = [];
  const maxDenseRunBeats = isSolo ? 8.0 : 6.0;
  const maxDenseRunSec = isSolo ? 3.3 : 2.5;
  const finalBarHasFill = hasFinalBarDrumFill(section, expanded);
  const isNormal = isNormalMelodySection(section);
  const { tonicPc: songTonicPc } = parseKey(song.key);

  for (let idx = 0; idx < phrases.length; idx++) {
    const ph = phrases[idx];
    const isLastPhrase = idx === phrases.length - 1;
    const spanBeats = ph.endBeat - ph.startBeat;
    const spanSec = spanBeats * secPerBeat;
    const endNote = ph.notes[ph.notes.length - 1];
    const endBar = Math.max(0, Math.floor((ph.endBeat - 0.01) / 4));

    // 1. MAX_PHRASE_SPAN
    if (spanBeats > 16.0 + 0.01 || spanSec > 6.2) {
      diags.push({
        severity: 'ERROR',
        rule: 'MAX_PHRASE_SPAN',
        location: `${section.id} / bar ${ph.notes[0].barIndex}..${endBar} / ch1`,
        message: `ブレスなしで ${spanBeats.toFixed(1)}拍（${spanSec.toFixed(2)}秒）連続しています（上限: 16拍 / 6.2秒）。`,
        fixHint: '2〜4小節の区切り位置に 0.5〜1.0拍の休符（ブレス）を挿入してください。',
      });
    }

    // 2. BREATH_SIZE (normal melody sections only; exempt final bar fill-in reception)
    if (isNormal && ph.followingRestBeats > 2.0 + 0.01 && !(isLastPhrase && finalBarHasFill)) {
      diags.push({
        severity: 'WARN',
        rule: 'BREATH_SIZE',
        location: `${section.id} / bar ${endBar} / ch1`,
        message: `フレーズ直後の休符が ${ph.followingRestBeats.toFixed(1)}拍 あり間延びしています（標準: 0.5〜1.0拍、上限: 2.0拍）。`,
        fixHint: `末尾音（${endNote.pitch}）の duration を伸ばし、直後の休符を 0.5〜1.0拍に引き締めてください。`,
      });
    }

    // 3. PHRASE_ENDING_RATIO
    if (ph.followingRestBeats >= 0.49 && endNote.fx !== 'STACCATO') {
      const endSec = endNote.duration * secPerBeat;
      const isMajorEnding = (endBar + 1) % 4 === 0 && spanBeats >= 8.0;
      const isPhraseEnding = spanBeats >= 4.0 - 0.01 || ph.followingRestBeats >= 1.0 - 0.01;
      const minEndSec = isMajorEnding ? 1.15 : 0.75;
      const inverted = endNote.duration < ph.followingRestBeats - 0.01;
      const tooShort = isPhraseEnding && endSec < minEndSec - 0.005;

      if (tooShort || inverted) {
        const recBeats = Math.max(
          isPhraseEnding ? Math.ceil((minEndSec / secPerBeat) * 2) / 2 : 0.5,
          Math.ceil(ph.followingRestBeats * 2) / 2
        );
        diags.push({
          severity: 'WARN',
          rule: 'PHRASE_ENDING_RATIO',
          location: `${section.id} / bar ${endNote.barIndex} / beat ${endNote.beat}`,
          message: `フレーズ着地音(${endNote.duration}拍 / ${endSec.toFixed(2)}秒)が短く、直後の休符(${ph.followingRestBeats.toFixed(1)}拍)に対して詰まって聞こえます（基準: ${isPhraseEnding ? `${minEndSec.toFixed(2)}秒以上 かつ ` : ''}着地音 >= 直後休符）。`,
          fixHint: `着地音を ${recBeats.toFixed(1)}拍以上へ伸ばし、直後の休符を 0.5〜1.0拍に収めてください。`,
        });
      }
    }

    // 4. PHRASE_CADENCE_QUALITY (stable triad ending & no hanging high-register upward cadence)
    if (
      isNormal &&
      ph.followingRestBeats >= 0.49 &&
      endNote.fx !== 'STACCATO' &&
      endNote.duration >= 2.0 - 0.01 &&
      endNote.midi >= 0 &&
      (spanBeats >= 6.0 - 0.01 || isLastPhrase)
    ) {
      const nextBarIdx = endNote.barIndex + 1;
      const crossesIntoNext =
        nextBarIdx < section.bars.length && endNote.absEnd >= nextBarIdx * 4 + 0.5;
      const landingChordStr = crossesIntoNext ? section.bars[nextBarIdx].chord : endNote.chord;
      const landingChord = parseChord(landingChordStr);
      const endPc = ((endNote.midi % 12) + 12) % 12;

      if (!landingChord.triadTones.includes(endPc)) {
        diags.push({
          severity: 'WARN',
          rule: 'PHRASE_CADENCE_QUALITY',
          location: `${section.id} / bar ${endBar} / ch1`,
          message: `フレーズ終止音 ${endNote.pitch} が着地先コード ${landingChordStr} のトライアド（1・3・5度）外の不安定音（7度・6度・テンション等）で止まっており、解決感が弱いです。`,
          fixHint: `フレーズ終止（大着地）は ${landingChordStr} の安定トライアド（1度・3度・5度）へ降りて着地させ、7度・9度のカラーノートはフレーズ途中のロングトーンで使ってください。`,
        });
      } else if (ph.notes.length >= 2) {
        const prevNote = ph.notes[ph.notes.length - 2];
        const phraseMaxMidi = Math.max(...ph.notes.map((n) => n.midi));
        const upwardToHigh =
          prevNote.midi >= 0 &&
          endNote.midi > prevNote.midi &&
          endNote.midi >= phraseMaxMidi - 2;

        if (upwardToHigh && endPc !== songTonicPc) {
          const nextStrong = findNextStrongBeatCh1Note(song, section, expanded, expandedMap, endBar);
          const resolvesUpwardToStrong =
            nextStrong !== null &&
            nextStrong.midi > endNote.midi &&
            nextStrong.midi - endNote.midi <= 2;

          if (!resolvesUpwardToStrong) {
            diags.push({
              severity: 'WARN',
              rule: 'PHRASE_CADENCE_QUALITY',
              location: `${section.id} / bar ${endBar} / ch1`,
              message: `フレーズ終止音 ${endNote.pitch}（${landingChordStr}）が直前音(${prevNote.pitch})から上昇して高音域で宙吊り終止しており、納得感・解決感が弱いです。`,
              fixHint: `フレーズ終止は下降してトニック主音や安定トライアドへ落ち着かせるか、導音で止める場合は直後の小節頭(beat 0)で半音〜全音上の主音へ必ず解決させてください。`,
            });
          }
        }
      }
    }

    // 5. DENSE_ATTACK_RUN (IOI <= 0.5 beat without >= 1.5 beat sustain or rest, including tail flush!)
    let runStart = ph.notes[0].absStart;
    let runReported = false;
    const checkDenseRun = (runEndBeat: number, barIdx: number): void => {
      if (runReported) return;
      const runBeats = runEndBeat - runStart;
      const runSec = runBeats * secPerBeat;
      if (runBeats > maxDenseRunBeats + 0.01 || runSec > maxDenseRunSec + 0.01) {
        runReported = true;
        diags.push({
          severity: 'ERROR',
          rule: 'DENSE_ATTACK_RUN',
          location: `${section.id} / bar ${barIdx} / ch1`,
          message: `短い音符のアタックが解放なしで ${runBeats.toFixed(1)}拍（${runSec.toFixed(2)}秒）連続しています（上限: ${maxDenseRunBeats}拍 / ${maxDenseRunSec}秒）。`,
          fixHint: '途中に 1.5〜2.5拍のロングトーンまたは 0.5拍以上のブレスを挟んで緩急をつけてください。',
        });
      }
    };

    for (let i = 0; i < ph.notes.length; i++) {
      const n = ph.notes[i];
      const next = ph.notes[i + 1];
      const ioi = next ? next.absStart - n.absStart : n.duration;

      if (n.duration >= 1.5 || ioi > 0.5 + 0.001) {
        checkDenseRun(n.absStart, n.barIndex);
        if (next) runStart = next.absStart;
        else runStart = n.absEnd;
      } else if (!next) {
        // Tail flush: entire phrase ended in short dense notes without release
        checkDenseRun(n.absEnd, n.barIndex);
      }
    }
  }

  return diags;
}

function checkMelodyQuality(
  section: Section,
  tracks: ExpandedSectionTracks,
  phrases: MelodicPhrase[]
): Diagnostic[] {
  const diags: Diagnostic[] = [];
  const ch1 = tracks.ch1;

  // 1. PHRASE_FLOW (prevent 1-bar mechanical chopping: >= 40% of internal barlines should flow continuously)
  if (section.bars.length >= 4) {
    const internalBoundaries = section.bars.length - 1;
    let bridgedCount = 0;
    for (let b = 1; b < section.bars.length; b++) {
      const boundary = b * 4;
      const crossedBySustain = ch1.some(
        (n) => n.absStart < boundary - 0.01 && n.absEnd > boundary + 0.05
      );
      const bridgedByPickup =
        ch1.some((n) => n.absEnd >= boundary - 0.05 && n.absEnd <= boundary + 0.05) &&
        ch1.some((n) => n.absStart >= boundary - 0.01 && n.absStart <= boundary + 0.51);
      if (crossedBySustain || bridgedByPickup) {
        bridgedCount++;
      }
    }
    const flowRatio = bridgedCount / internalBoundaries;
    if (flowRatio < 0.4) {
      diags.push({
        severity: 'WARN',
        rule: 'PHRASE_FLOW',
        location: `${section.id} / ch1`,
        message: `小節境界を跨いで繋がるフレーズ比率が ${Math.round(flowRatio * 100)}%（${bridgedCount}/${internalBoundaries}箇所）で、1小節単位のぶつ切り感があります（基準: 40%以上）。`,
        fixHint:
          '毎小節末尾で休符を入れず、小節線を跨ぐロングトーンや 3.5拍→次小節0.0拍の連結で2〜4小節単位の大きなフレーズにしてください。',
      });
    }
  }

  // 2. MOTIF_REPETITION (phraseForm-aware block repetition check for 8-bar sections)
  if (section.bars.length >= 8) {
    const rhythmSetForBars = (barIndices: number[]): Set<string> => {
      const set = new Set<string>();
      for (let local = 0; local < barIndices.length; local++) {
        const bar = section.bars[barIndices[local]];
        if (!bar) continue;
        for (const n of bar.ch1) {
          const b = Math.round((local * 4 + n.beat) * 4) / 4;
          const d = Math.round(n.duration * 4) / 4;
          set.add(`${b}:${d}`);
        }
      }
      return set;
    };

    const jaccard = (a: Set<string>, b: Set<string>): number => {
      if (a.size === 0 || b.size === 0) return 0;
      let inter = 0;
      for (const k of a) if (b.has(k)) inter++;
      const union = new Set([...a, ...b]).size;
      return union > 0 ? inter / union : 0;
    };

    const form = section.phraseForm;
    if (form === 'REPEAT_4X2') {
      const sim = jaccard(rhythmSetForBars([0, 1, 2]), rhythmSetForBars([4, 5, 6]));
      if (sim < 0.6) {
        diags.push({
          severity: 'WARN',
          rule: 'MOTIF_REPETITION',
          location: `${section.id} / ch1`,
          message: `phraseForm=REPEAT_4X2 指定ですが、前半(Bar 0〜2)と後半(Bar 4〜6)のリズム反復率が ${Math.round(sim * 100)}% です（基準: 60%以上）。`,
          fixHint:
            'Bar 0〜2 の印象的なフレーズリズムを Bar 4〜6 に繰り返し、Bar 7 だけ高音解決やターンアラウンドに変奏してください。',
        });
      }
    } else if (form === 'REPEAT_2X2_2X2') {
      const simFirst = jaccard(rhythmSetForBars([0, 1]), rhythmSetForBars([2, 3]));
      const simSecond = jaccard(rhythmSetForBars([4, 5]), rhythmSetForBars([6, 7]));
      const bestBlockSim = Math.max(simFirst, simSecond);
      if (bestBlockSim < 0.6) {
        diags.push({
          severity: 'WARN',
          rule: 'MOTIF_REPETITION',
          location: `${section.id} / ch1`,
          message: `phraseForm=REPEAT_2X2_2X2 指定ですが、2小節ペア反復率（0-1 vs 2-3 / 4-5 vs 6-7）の最大値が ${Math.round(bestBlockSim * 100)}% です（基準: 60%以上）。`,
          fixHint:
            'Bar 0〜1 の2小節モチーフを Bar 2〜3 に調子を変えて反復し、後半も Bar 4〜5 と Bar 6〜7 で対になる構造にしてください。',
        });
      }
    } else {
      let bestSim = 0;
      for (let i = 0; i < section.bars.length; i++) {
        const sI = rhythmSetForBars([i]);
        if (sI.size === 0) continue;
        for (let j = i + 1; j < section.bars.length; j++) {
          const sJ = rhythmSetForBars([j]);
          const sim = jaccard(sI, sJ);
          if (sim > bestSim) bestSim = sim;
        }
      }
      if (bestSim < 0.6) {
        diags.push({
          severity: 'WARN',
          rule: 'MOTIF_REPETITION',
          location: `${section.id} / ch1`,
          message: `8小節セクション内でリズム配列の一致率が60%以上の小節ペアがありません（最大 ${Math.round(bestSim * 100)}%）。`,
          fixHint:
            'Bar 0〜1 のリズムモチーフを Bar 4〜5 に反復（音高だけ変奏）して記憶に残るメロディにしてください。',
        });
      }
    }
  }

  // 3. Melody Pitch-Motion & Contour Guardrails (within each extracted MelodicPhrase)
  const pitched = ch1.filter((n) => n.midi >= 0).sort((a, b) => a.absStart - b.absStart);
  if (pitched.length >= 4) {
    let totalIntervals = 0;
    let stepIntervals = 0;
    let nonZeroIntervals = 0;
    let adjacentStepIntervals = 0;
    let largeLeapCount = 0;
    let gapFillViolBar: number | null = null;
    let maxSameRun = 1;
    let reportedSameBar: number | null = null;
    let pingPongCount = 0;
    let firstPingPongBar: number | null = null;
    let worstContourBar: number | null = null;
    let worstContourRatio = 0;
    const sameLimit = section.roleMap.ch1 === 'DRIVE' ? 5 : 4;

    for (const ph of phrases) {
      const notes = ph.notes;
      let curSameRun = 1;
      let sameRunBar = notes[0].barIndex;
      const dirs: number[] = [];

      for (let i = 1; i < notes.length; i++) {
        const prev = notes[i - 1];
        const curr = notes[i];
        const diff = curr.midi - prev.midi;
        const absDiff = Math.abs(diff);

        totalIntervals++;
        if (absDiff <= 4) {
          stepIntervals++;
        }
        if (absDiff > 0) {
          nonZeroIntervals++;
          dirs.push(diff > 0 ? 1 : -1);
          if (absDiff <= 2) {
            adjacentStepIntervals++;
          } else if (absDiff >= 5) {
            largeLeapCount++;
          }
        }

        if (diff === 0) {
          curSameRun++;
          if (curSameRun > maxSameRun) maxSameRun = curSameRun;
          if (curSameRun >= sameLimit && reportedSameBar === null) {
            reportedSameBar = sameRunBar;
          }
        } else {
          curSameRun = 1;
          sameRunBar = curr.barIndex;
        }

        // Gap-Fill check within same phrase (allow chord-tone arpeggio within 1 octave)
        if (i >= 2 && gapFillViolBar === null) {
          const prev2 = notes[i - 2];
          const prevDiff = prev.midi - prev2.midi;
          if (Math.abs(prevDiff) >= 5) {
            const sameDirection = (prevDiff > 0 && diff > 0) || (prevDiff < 0 && diff < 0);
            const consecutiveLeap = absDiff >= 5;
            if (sameDirection || consecutiveLeap) {
              const chord = parseChord(curr.chord);
              const isChordArp =
                Math.abs(curr.midi - prev2.midi) <= 12 &&
                chord.chordTones.includes(((prev2.midi % 12) + 12) % 12) &&
                chord.chordTones.includes(((prev.midi % 12) + 12) % 12) &&
                chord.chordTones.includes(((curr.midi % 12) + 12) % 12);
              if (!isChordArp) {
                gapFillViolBar = curr.barIndex;
              }
            }
          }
        }
      }

      // MELODY_CONTOUR_CLARITY: detect excessive zigzag direction changes within a phrase
      if (dirs.length >= 5) {
        let turns = 0;
        for (let d = 1; d < dirs.length; d++) {
          if (dirs[d] !== dirs[d - 1]) turns++;
        }
        const turnRatio = turns / (dirs.length - 1);
        if (turnRatio >= 0.55 && turnRatio > worstContourRatio) {
          worstContourRatio = turnRatio;
          worstContourBar = notes[0].barIndex;
        }
      }

      // MELODY_PINGPONG: detect 4+ alternating notes between 2 neighboring pitches (a, b, a, b)
      let pIdx = 0;
      while (pIdx + 3 < notes.length) {
        const a = notes[pIdx].midi;
        const b = notes[pIdx + 1].midi;
        if (
          a !== b &&
          Math.abs(a - b) <= 4 &&
          notes[pIdx + 2].midi === a &&
          notes[pIdx + 3].midi === b
        ) {
          pingPongCount++;
          if (firstPingPongBar === null) firstPingPongBar = notes[pIdx].barIndex;
          // Advance past the entire alternating run so one run is counted once
          let endIdx = pIdx + 4;
          while (endIdx < notes.length && notes[endIdx].midi === ((endIdx - pIdx) % 2 === 0 ? a : b)) {
            endIdx++;
          }
          pIdx = endIdx - 1;
        } else {
          pIdx++;
        }
      }
    }

    if (totalIntervals >= 4) {
      const stepRatio = stepIntervals / totalIntervals;
      if (stepRatio < 0.65) {
        diags.push({
          severity: 'WARN',
          rule: 'MELODY_STEP_RATIO',
          location: `${section.id} / ch1`,
          message: `Ch1 の同一フレーズ内・順次進行（4半音以内）の割合が ${Math.round(stepRatio * 100)}% です（基準: 65%以上）。`,
          fixHint: '跳躍が多すぎて不自然です。音と音の間をスケール上の隣り合う音で埋めて滑らかにしてください。',
        });
      }
    }

    // MELODY_LEAP_PRESENCE: prevent stepwise-only dull melodies in 8+ bar normal sections
    if (isNormalMelodySection(section) && section.bars.length >= 8 && nonZeroIntervals >= 8) {
      const adjacentRatio = adjacentStepIntervals / nonZeroIntervals;
      if (largeLeapCount === 0 || adjacentRatio > 0.75) {
        diags.push({
          severity: 'WARN',
          rule: 'MELODY_LEAP_PRESENCE',
          location: `${section.id} / ch1`,
          message: `跳躍が不足し隣移動に偏っています（5半音以上の跳躍: ${largeLeapCount}回［基準: 1回以上］、1〜2半音隣移動率: ${Math.round(adjacentRatio * 100)}%［基準: 75%以下］）。`,
          fixHint:
            'フレーズの立ち上がりや頂点・解決にトライアド分散和音（1→3→5）や完全4度・5度（5〜7半音）の爽快な跳躍を1〜3箇所入れて野暮ったさを払拭してください。',
        });
      }
    }

    if (gapFillViolBar !== null) {
      diags.push({
        severity: 'WARN',
        rule: 'MELODY_GAP_FILL',
        location: `${section.id} / bar ${gapFillViolBar} / ch1`,
        message: `bar ${gapFillViolBar} 付近で5半音以上の跳躍直後に同方向へ進んだか、大跳躍が連続しています（コード分散和音外）。`,
        fixHint:
          '5半音以上大きく跳躍した直後は反対方向へ1〜3半音戻すギャップ・フィルにするか、コード構成音トライアドによる1オクターブ以内のアルペジオ跳躍に整えてください。',
      });
    }

    if (worstContourBar !== null) {
      diags.push({
        severity: 'WARN',
        rule: 'MELODY_CONTOUR_CLARITY',
        location: `${section.id} / bar ${worstContourBar} / ch1`,
        message: `bar ${worstContourBar} からのフレーズ内で上下の方向転換率が ${Math.round(worstContourRatio * 100)}% に達しており、ジグザグに迷走する印象になっています（基準: 55%未満）。`,
        fixHint:
          '毎音上下に折り返さず、「上がる時は3〜4音続けて上がり、下がる時は一方向にスッと降りる」明快な弧（アーク）で輪郭を整えてください。',
      });
    }

    if (pingPongCount >= 2) {
      diags.push({
        severity: 'WARN',
        rule: 'MELODY_PINGPONG',
        location: `${section.id} / bar ${firstPingPongBar ?? 0} / ch1`,
        message: `隣り合う2音間を4音以上連続で交互往復するパターンがセクション内で ${pingPongCount}回 出現しています（上限: 1回まで）。`,
        fixHint: '小刻みな2音往復を減らし、迷いのない一方向のアーチや階段輪郭で歌わせてください。',
      });
    }

    if (reportedSameBar !== null) {
      diags.push({
        severity: 'WARN',
        rule: 'MELODY_CONSECUTIVE_SAME',
        location: `${section.id} / bar ${reportedSameBar} / ch1`,
        message: `同じ音高が ${maxSameRun}音連続して単調です（上限: ${sameLimit - 1}音）。`,
        fixHint: '3音目または4音目を3度上や隣の音へ動かして歌心を保ってください。',
      });
    }

    const midis = pitched.map((n) => n.midi);
    const minMidi = Math.min(...midis);
    const maxMidi = Math.max(...midis);
    const ambitus = maxMidi - minMidi;

    if (section.bars.length >= 4 && (ambitus <= 6 || ambitus >= 16)) {
      diags.push({
        severity: 'WARN',
        rule: 'MELODY_AMBITUS',
        location: `${section.id} / ch1`,
        message: `Ch1 のセクション内音域幅が ${ambitus}半音 です（推奨: 7〜15半音）。`,
        fixHint:
          ambitus <= 6
            ? '音域幅が狭く単調です。後半パートの音高を3〜5半音上げて山を作ってください。'
            : '音域幅が広すぎて散漫です。極端な高低差を1オクターブ前後に収めてください。',
      });
    }

    if (section.bars.length >= 8) {
      const apexBars = new Set(pitched.filter((n) => n.midi === maxMidi).map((n) => n.barIndex));
      if (apexBars.size >= 3) {
        diags.push({
          severity: 'WARN',
          rule: 'MELODY_SINGLE_APEX',
          location: `${section.id} / ch1`,
          message: `セクション最高音（MIDI ${maxMidi}）が異なる ${apexBars.size}小節に出現しており、クライマックスがぼやけています（上限: 2小節以下）。`,
          fixHint: '最高音ピークは後半（5〜7小節目）の聴かせどころ1箇所に絞り、それ以外の箇所は2〜3度下げてください。',
        });
      }
    }
  }

  return diags;
}

function checkInterludeSection(
  section: Section,
  expanded: ExpandedSectionTracks,
  style: 'RHYTHM_ATTACK' | 'TENSION_BREAK'
): Diagnostic[] {
  const diags: Diagnostic[] = [];
  const barCount = section.bars.length;
  const isDrumOnly =
    section.roleMap.ch1 === 'REST' &&
    section.roleMap.ch2 === 'REST' &&
    section.roleMap.ch3 === 'REST';

  // 1. MAX_RHYTHM_ONLY_BARS
  const maxBars = style === 'TENSION_BREAK' ? 4 : isDrumOnly ? 4 : 8;
  if (barCount > maxBars) {
    diags.push({
      severity: 'WARN',
      rule: 'MAX_RHYTHM_ONLY_BARS',
      location: section.id,
      message: `${style} が ${barCount}小節 ありダレる恐れがあります（上限目安: ${maxBars}小節）。`,
      fixHint: `${maxBars}小節以内に凝縮し、次セクションへの展開を早めてください。`,
    });
  }

  // 2. RHYTHM_VARIATION (no monotonous copy-paste in RHYTHM_ATTACK)
  if (style === 'RHYTHM_ATTACK' && barCount >= 2) {
    const drumSigs = new Set(
      section.bars.map((b) => (Array.isArray(b.ch4) ? `CUSTOM:${b.ch4.length}` : b.ch4.preset))
    );
    const bassSigs = new Set(
      section.bars.map((b) => (Array.isArray(b.ch3) ? `CUSTOM:${b.ch3.length}` : b.ch3.preset))
    );
    if (drumSigs.size < 2 && bassSigs.size < 2) {
      diags.push({
        severity: 'ERROR',
        rule: 'RHYTHM_VARIATION',
        location: `${section.id} / ch4`,
        message: 'RHYTHM_ATTACK 全小節が同一のドラム／ベースパターン反復になっており「ミュート事故」に聞こえます。',
        fixHint:
          '前半と後半でドラムまたはベースプリセットを切り替えるか、後半に手書きのタム／スネア連打や FILL_IN を配置してください。',
      });
    }
  }

  // 3. RHYTHM_BUILDUP (check hits OR average velocity OR active channel count growth, plus stall guard)
  const halfBeat = (barCount * 4) / 2;
  const firstHalfHits = expanded.ch4.filter((n) => n.absStart < halfBeat).length;
  const secondHalfHits = expanded.ch4.filter((n) => n.absStart >= halfBeat).length;

  const avgVelIn = (start: number, end: number): number => {
    const all = [...expanded.ch1, ...expanded.ch2, ...expanded.ch3, ...expanded.ch4].filter(
      (n) => n.absStart >= start && n.absStart < end
    );
    return all.length > 0 ? all.reduce((s, n) => s + n.velocity, 0) / all.length : 0;
  };
  const activeChsIn = (start: number, end: number): number =>
    (['ch1', 'ch2', 'ch3', 'ch4'] as const).filter((ch) =>
      expanded[ch].some((n) => n.absEnd > start + 0.01 && n.absStart < end - 0.01)
    ).length;

  const firstHalfVel = avgVelIn(0, halfBeat);
  const secondHalfVel = avgVelIn(halfBeat, barCount * 4);
  const firstHalfChs = activeChsIn(0, halfBeat);
  const secondHalfChs = activeChsIn(halfBeat, barCount * 4);

  if (style === 'TENSION_BREAK' && expanded.ch4.length === 0) {
    diags.push({
      severity: 'WARN',
      rule: 'RHYTHM_BUILDUP',
      location: `${section.id} / ch4`,
      message: 'TENSION_BREAK でドラムが完全無音になっており、レースの疾走感がエンストしています。',
      fixHint: 'ch4 に BREAKDOWN_HAT（裏打ちハット）を入れ、最終小節に FILL_IN を配置してください。',
    });
  } else if (barCount >= 2) {
    const hasBuildup =
      secondHalfHits > firstHalfHits ||
      secondHalfVel >= firstHalfVel + 0.02 ||
      secondHalfChs > firstHalfChs;
    if (!hasBuildup) {
      diags.push({
        severity: 'WARN',
        rule: 'RHYTHM_BUILDUP',
        location: section.id,
        message: `間奏の前半→後半で展開（Ch4打点 ${firstHalfHits}→${secondHalfHits} / 平均音量 ${firstHalfVel.toFixed(2)}→${secondHalfVel.toFixed(2)} / 稼働Ch ${firstHalfChs}→${secondHalfChs}）が増えていません。`,
        fixHint: '後半小節でスネア連打・velocity上昇・ベース8分駆動や稼働Ch追加を行いビルドアップを作ってください。',
      });
    }
  }

  // 4. TRANSITION_LEAD_IN
  diags.push(...checkTransitionLeadIn(section, expanded));

  return diags;
}

function checkTransitionLeadIn(
  section: Section,
  expanded: ExpandedSectionTracks
): Diagnostic[] {
  if (section.bars.length === 0) return [];
  const lastBar = section.bars[section.bars.length - 1];
  const lastBarStart = (section.bars.length - 1) * 4;
  const tailStart = lastBarStart + 2.0;
  const tailEnd = lastBarStart + 4.0;

  const isFillPreset = !Array.isArray(lastBar.ch4) && lastBar.ch4.preset === 'FILL_IN';
  const tailFillHits = expanded.ch4.filter(
    (n) =>
      n.absStart >= tailStart - 0.01 &&
      n.absStart < tailEnd &&
      (n.pitch === 'SNARE' || n.pitch === 'TOM_HI' || n.pitch === 'TOM_LO')
  );
  const hasDenseDrumFill = tailFillHits.length >= 3;
  const hasCh1Pickup = expanded.ch1.some(
    (n) => n.absStart >= tailStart - 0.01 && n.absStart < tailEnd
  );
  // Intentional dramatic stop/break in the last 1.5 beats after sounding earlier in the bar
  const soundedEarlier = (['ch1', 'ch2', 'ch3', 'ch4'] as const).some((ch) =>
    expanded[ch].some((n) => n.absStart >= lastBarStart - 0.01 && n.absStart < lastBarStart + 2.5)
  );
  const tailSilentBreak =
    soundedEarlier &&
    (['ch1', 'ch2', 'ch3', 'ch4'] as const).every(
      (ch) => !expanded[ch].some((n) => n.absEnd > lastBarStart + 2.51 && n.absStart < tailEnd)
    );

  if (!isFillPreset && !hasDenseDrumFill && !hasCh1Pickup && !tailSilentBreak) {
    return [
      {
        severity: 'WARN',
        rule: 'TRANSITION_LEAD_IN',
        location: `${section.id} / bar ${lastBar.barIndex}`,
        message: '最終小節の後半（beat 2.0〜4.0）に次セクションへ繋ぐフィルイン／キメ／ピックアップがありません。',
        fixHint:
          '最終小節に FILL_IN プリセット、スネア・タム連打、意図的ブレイク、または Ch1 ピックアップを配置してください。',
      },
    ];
  }

  return [];
}

function checkRegisterOverlap(
  section: Section,
  tracks: ExpandedSectionTracks
): { diags: Diagnostic[]; overlapRatio: number } {
  const diags: Diagnostic[] = [];
  const totalSlices = Math.max(1, Math.round(tracks.totalBeats / 0.25));
  let overlapSlices = 0;

  const activeMidiAt = (notes: NormalizedNote[], t: number): number | null => {
    let best: number | null = null;
    for (const n of notes) {
      if (n.midi >= 0 && n.absStart <= t + 0.001 && n.absEnd > t + 0.001) {
        if (best === null || n.midi > best) best = n.midi;
      }
    }
    return best;
  };

  for (let s = 0; s < totalSlices; s++) {
    const t = s * 0.25 + 0.02;
    const m1 = activeMidiAt(tracks.ch1, t);
    const m2 = activeMidiAt(tracks.ch2, t);
    const m3 = activeMidiAt(tracks.ch3, t);

    const ch2OverCh1 = m1 !== null && m2 !== null && m2 >= m1;
    const ch3OverCh2 = m2 !== null && m3 !== null && m3 >= m2;
    if (ch2OverCh1 || ch3OverCh2) {
      overlapSlices++;
    }
  }

  const overlapRatio = overlapSlices / totalSlices;
  if (overlapRatio >= 0.15) {
    diags.push({
      severity: 'ERROR',
      rule: 'REGISTER_OVERLAP',
      location: section.id,
      message: `帯域衝突（Ch2 >= Ch1 または Ch3 >= Ch2）がセクション全体の ${Math.round(overlapRatio * 100)}% で発生しています（上限: 15%未満）。`,
      fixHint:
        'Ch2 の octaveOffset を -1 に下げるか、Ch1 のメロディを 1 オクターブ上げて音域序列（Ch1 > Ch2 > Ch3）を確保してください。',
    });
  }

  return { diags, overlapRatio };
}

function checkVelocityHierarchy(
  section: Section,
  tracks: ExpandedSectionTracks
): Diagnostic[] {
  const diags: Diagnostic[] = [];
  if (tracks.ch1.length === 0 || tracks.ch2.length === 0) return diags;
  const avg = (arr: NormalizedNote[]): number =>
    arr.reduce((s, n) => s + n.velocity, 0) / arr.length;

  const v1 = avg(tracks.ch1);
  const v2 = avg(tracks.ch2);

  if (v2 > v1 + 0.05) {
    diags.push({
      severity: 'WARN',
      rule: 'VELOCITY_HIERARCHY',
      location: `${section.id} / ch2`,
      message: `Ch2 の平均音量(${v2.toFixed(2)})が Ch1(${v1.toFixed(2)})を上回っています。`,
      fixHint: '主旋律が埋もれないよう Ch2 の velocity を 0.55〜0.75 の範囲に下げてください。',
    });
  }
  return diags;
}
