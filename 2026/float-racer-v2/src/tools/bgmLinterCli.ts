import { ALL_SONGS } from '../audio/BgmTracks';
import { lintSong, LintReport } from '../audio/MusicLinter';
import { SongData } from '../audio/SongTypes';

/**
 * Self-test using the "Anti-pattern (Bad) vs Improved (Good)" examples from
 * docs/BGM_COMPOSITION_AND_LINTER_GUIDE.md & docs/MUSIC_LINTER_SPEC.md
 * (including phrase-level rules, cadence quality, leap presence, contour clarity, & RHYTHM_ATTACK interlude).
 */
function runGuideSelfTest(): boolean {
  // Bad 1: Dense attack run + register overlap + pedal bass stall
  const badExample1: SongData = {
    id: 'orbital-ring',
    title: 'GUIDE_BAD_EXAMPLE_1',
    courseTheme: 'Self-test Anti-pattern 1',
    profile: 'RACE',
    bpm: 154,
    key: 'Am',
    scale: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
    loopStartSectionId: 'sec_chorus',
    instruments: { ch1: 'overdriveLead', ch2: 'crystalBell', ch3: 'electricBass' },
    sections: [
      {
        id: 'sec_chorus',
        type: 'CHORUS',
        roleMap: { ch1: 'SUSTAIN', ch2: 'DRIVE', ch3: 'DRIVE', ch4: 'DRIVE' },
        intent: 'Anti-pattern 1 test',
        bars: [
          {
            barIndex: 0,
            chord: 'Fmaj7',
            ch1: [
              { beat: 0.0, duration: 0.5, pitch: 'F4', velocity: 1.0 },
              { beat: 0.5, duration: 0.5, pitch: 'G4', velocity: 1.0 },
              { beat: 1.0, duration: 0.5, pitch: 'A4', velocity: 1.0 },
              { beat: 1.5, duration: 0.5, pitch: 'F5', velocity: 1.0 },
              { beat: 2.0, duration: 0.5, pitch: 'C5', velocity: 1.0 },
              { beat: 2.5, duration: 0.5, pitch: 'B4', velocity: 1.0 },
              { beat: 3.0, duration: 0.5, pitch: 'A4', velocity: 1.0 },
              { beat: 3.5, duration: 0.5, pitch: 'F4', velocity: 1.0 },
            ],
            ch2: { preset: 'ARP16_UP', octaveOffset: 1, velocity: 0.95 },
            ch3: { preset: 'PEDAL_WHOLE', velocity: 0.8 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.8 },
          },
          {
            barIndex: 1,
            chord: 'G',
            ch1: [
              { beat: 0.0, duration: 0.5, pitch: 'G4', velocity: 1.0 },
              { beat: 0.5, duration: 0.5, pitch: 'A4', velocity: 1.0 },
              { beat: 1.0, duration: 0.5, pitch: 'B4', velocity: 1.0 },
              { beat: 1.5, duration: 0.5, pitch: 'G4', velocity: 1.0 },
              { beat: 2.0, duration: 0.5, pitch: 'B4', velocity: 1.0 },
              { beat: 2.5, duration: 0.5, pitch: 'D5', velocity: 1.0 },
              { beat: 3.0, duration: 0.5, pitch: 'B4', velocity: 1.0 },
              { beat: 3.5, duration: 0.5, pitch: 'G4', velocity: 1.0 },
            ],
            ch2: { preset: 'ARP16_UP', octaveOffset: 1, velocity: 0.95 },
            ch3: { preset: 'PEDAL_WHOLE', velocity: 0.8 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.8 },
          },
        ],
      },
    ],
  };

  // Bad 2: Truncated ending + huge 2.5-beat rest + beat 3.0 crossing
  const badExample2: SongData = {
    id: 'orbital-ring',
    title: 'GUIDE_BAD_EXAMPLE_2',
    courseTheme: 'Self-test Anti-pattern 2 (breath/ending)',
    profile: 'RACE',
    bpm: 154,
    key: 'Am',
    scale: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
    loopStartSectionId: 'sec_chorus',
    instruments: { ch1: 'overdriveLead', ch2: 'crystalBell', ch3: 'electricBass' },
    sections: [
      {
        id: 'sec_chorus',
        type: 'CHORUS',
        roleMap: { ch1: 'SUSTAIN', ch2: 'DRIVE', ch3: 'DRIVE', ch4: 'DRIVE' },
        intent: 'Anti-pattern 2 test',
        bars: [
          {
            barIndex: 0,
            chord: 'Fmaj7',
            ch1: [
              { beat: 0.0, duration: 1.5, pitch: 'A4', velocity: 0.95 },
              { beat: 1.5, duration: 0.5, pitch: 'G4', velocity: 0.9 },
              { beat: 2.0, duration: 0.5, pitch: 'A4', velocity: 0.92 },
              { beat: 3.0, duration: 2.5, pitch: 'G4', velocity: 0.94 },
            ],
            ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.62 },
            ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
          },
          {
            barIndex: 1,
            chord: 'G',
            ch1: [],
            ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.62 },
            ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
          },
        ],
      },
    ],
  };

  // Bad 3: Stepwise-only dull walk (0 leaps >= 5st) + zigzag contour + hanging non-triad high cadence
  const badExample3: SongData = {
    id: 'orbital-ring',
    title: 'GUIDE_BAD_EXAMPLE_3',
    courseTheme: 'Self-test Anti-pattern 3 (cadence/leap/contour)',
    profile: 'RACE',
    bpm: 154,
    key: 'Am',
    scale: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
    loopStartSectionId: 'sec_a_melo',
    instruments: { ch1: 'overdriveLead', ch2: 'synthBrass', ch3: 'electricBass' },
    sections: [
      {
        id: 'sec_a_melo',
        type: 'A_MELO',
        phraseForm: 'REPEAT_4X2',
        roleMap: { ch1: 'SUSTAIN', ch2: 'SUSTAIN', ch3: 'DRIVE', ch4: 'DRIVE' },
        intent: 'Anti-pattern 3 test',
        bars: [
          {
            barIndex: 0,
            chord: 'Dm7',
            ch1: [
              { beat: 0.0, duration: 1.5, pitch: 'A4', velocity: 0.94 },
              { beat: 1.5, duration: 0.5, pitch: 'G4', velocity: 0.92 },
              { beat: 2.0, duration: 1.0, pitch: 'A4', velocity: 0.94 },
              { beat: 3.0, duration: 1.0, pitch: 'G4', velocity: 0.92 },
            ],
            ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.55 },
            ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.9 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
          },
          {
            barIndex: 1,
            chord: 'G7',
            ch1: [
              { beat: 0.0, duration: 1.5, pitch: 'A4', velocity: 0.94 },
              { beat: 1.5, duration: 0.5, pitch: 'B4', velocity: 0.92 },
              { beat: 2.0, duration: 1.0, pitch: 'A4', velocity: 0.94 },
              { beat: 3.0, duration: 1.0, pitch: 'B4', velocity: 0.94 },
            ],
            ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.55 },
            ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.9 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
          },
          {
            barIndex: 2,
            chord: 'Cmaj7',
            ch1: [
              { beat: 0.0, duration: 1.5, pitch: 'C5', velocity: 0.95 },
              { beat: 1.5, duration: 0.5, pitch: 'B4', velocity: 0.92 },
              { beat: 2.0, duration: 1.0, pitch: 'C5', velocity: 0.95 },
              { beat: 3.0, duration: 1.0, pitch: 'D5', velocity: 0.95 },
            ],
            ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.55 },
            ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.9 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
          },
          {
            barIndex: 3,
            chord: 'G7',
            ch1: [
              { beat: 0.0, duration: 3.0, pitch: 'F5', velocity: 0.98, fx: 'VIBRATO' }, // G7 短7度（非トライアド）
            ],
            ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.55 },
            ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.9 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
          },
          {
            barIndex: 4,
            chord: 'Dm7',
            ch1: [
              { beat: 0.0, duration: 1.5, pitch: 'A4', velocity: 0.94 },
              { beat: 1.5, duration: 0.5, pitch: 'G4', velocity: 0.92 },
              { beat: 2.0, duration: 1.0, pitch: 'A4', velocity: 0.94 },
              { beat: 3.0, duration: 1.0, pitch: 'G4', velocity: 0.92 },
            ],
            ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.55 },
            ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.9 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
          },
          {
            barIndex: 5,
            chord: 'G7',
            ch1: [
              { beat: 0.0, duration: 1.5, pitch: 'A4', velocity: 0.94 },
              { beat: 1.5, duration: 0.5, pitch: 'B4', velocity: 0.92 },
              { beat: 2.0, duration: 1.0, pitch: 'A4', velocity: 0.94 },
              { beat: 3.0, duration: 1.0, pitch: 'B4', velocity: 0.94 },
            ],
            ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.55 },
            ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.9 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
          },
          {
            barIndex: 6,
            chord: 'Cmaj7',
            ch1: [
              { beat: 0.0, duration: 1.5, pitch: 'C5', velocity: 0.95 },
              { beat: 1.5, duration: 0.5, pitch: 'B4', velocity: 0.92 },
              { beat: 2.0, duration: 1.0, pitch: 'C5', velocity: 0.95 },
              { beat: 3.0, duration: 1.0, pitch: 'D5', velocity: 0.95 },
            ],
            ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.55 },
            ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.9 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
          },
          {
            barIndex: 7,
            chord: 'G7',
            ch1: [
              { beat: 0.0, duration: 3.0, pitch: 'F5', velocity: 0.98, fx: 'VIBRATO' },
            ],
            ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.55 },
            ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.9 },
            ch4: { preset: 'FILL_IN', velocity: 0.88 },
          },
        ],
      },
    ],
  };

  // Good: Section A (HYBRID + PAD_HOLD) -> Section Chorus (SUSTAIN + ARP16, beat 3.5 anticipation, 2.5-beat ending + 0.5-beat breath) -> RHYTHM_ATTACK Interlude with STAB
  const goodExample: SongData = {
    id: 'orbital-ring',
    title: 'GUIDE_GOOD_EXAMPLE',
    courseTheme: 'Self-test Good Example',
    profile: 'RACE',
    bpm: 154,
    key: 'Am',
    scale: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
    loopStartSectionId: 'sec_a_melo',
    instruments: { ch1: 'overdriveLead', ch2: 'crystalBell', ch3: 'electricBass' },
    sections: [
      {
        id: 'sec_a_melo',
        type: 'A_MELO',
        roleMap: { ch1: 'HYBRID', ch2: 'SUSTAIN', ch3: 'DRIVE', ch4: 'DRIVE' },
        intent: 'Good Example B: A-melo HYBRID + PAD_HOLD + beat 3.5 crossing into 3.5-beat ending + 1.0-beat breath',
        bars: [
          {
            barIndex: 0,
            chord: 'Fmaj7',
            ch1: [
              { beat: 0.0, duration: 0.5, pitch: 'A4', velocity: 0.94, fx: 'STACCATO' },
              { beat: 0.5, duration: 0.5, pitch: 'C5', velocity: 0.92 },
              { beat: 1.0, duration: 0.5, pitch: 'D5', velocity: 0.96 },
              { beat: 1.5, duration: 1.5, pitch: 'E5', velocity: 0.98 },
              { beat: 3.5, duration: 3.5, pitch: 'D5', velocity: 0.96, fx: 'VIBRATO' },
            ],
            ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.55 },
            ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.9 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
          },
          {
            barIndex: 1,
            chord: 'G',
            ch1: [],
            ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.55 },
            ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.9 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
          },
        ],
      },
      {
        id: 'sec_chorus',
        type: 'CHORUS',
        roleMap: { ch1: 'SUSTAIN', ch2: 'DRIVE', ch3: 'DRIVE', ch4: 'DRIVE' },
        intent: 'Good Example A: Chorus SUSTAIN + ARP16 + beat 3.5 crossing + 2.5-beat ending + 0.5-beat breath',
        bars: [
          {
            barIndex: 0,
            chord: 'Fmaj7',
            ch1: [
              { beat: 0.0, duration: 0.5, pitch: 'A4', velocity: 0.88 },
              { beat: 0.5, duration: 0.5, pitch: 'C5', velocity: 0.94 },
              { beat: 1.0, duration: 2.0, pitch: 'E5', velocity: 1.0, fx: 'VIBRATO' },
              { beat: 3.5, duration: 1.5, pitch: 'D5', velocity: 0.96 },
            ],
            ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.62 },
            ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
          },
          {
            barIndex: 1,
            chord: 'G',
            ch1: [{ beat: 1.0, duration: 2.5, pitch: 'B4', velocity: 0.96, fx: 'VIBRATO' }],
            ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.62 },
            ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
            ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
          },
        ],
      },
      {
        id: 'sec_interlude',
        type: 'INTERLUDE',
        interludeStyle: 'RHYTHM_ATTACK',
        roleMap: { ch1: 'STAB', ch2: 'REST', ch3: 'DRIVE', ch4: 'DRIVE' },
        intent: 'Good Example C: RHYTHM_ATTACK with STAB + buildup + FILL_IN',
        bars: [
          {
            barIndex: 0,
            chord: 'Am7',
            ch1: [
              { beat: 0.0, duration: 0.25, pitch: 'A4', velocity: 0.94, fx: 'STACCATO' },
              { beat: 2.5, duration: 0.25, pitch: 'C5', velocity: 0.92, fx: 'STACCATO' },
            ],
            ch2: [],
            ch3: { preset: 'SYNCOPATED_16TH', velocity: 0.9 },
            ch4: { preset: 'TRIBAL_BREAK', velocity: 0.86, crashOnBeat0: true },
          },
          {
            barIndex: 1,
            chord: 'E7',
            ch1: [{ beat: 3.5, duration: 0.5, pitch: 'E5', velocity: 1.0, fx: 'BEND_UP' }],
            ch2: [],
            ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.96 },
            ch4: { preset: 'FILL_IN', velocity: 0.96 },
          },
        ],
      },
    ],
  };

  const badRep1 = lintSong(badExample1);
  const badRep2 = lintSong(badExample2);
  const badRep3 = lintSong(badExample3);
  const goodRep = lintSong(goodExample);

  const bad2CaughtBreath = badRep2.diagnostics.some(
    (d) => d.rule === 'BREATH_SIZE' || d.rule === 'PHRASE_ENDING_RATIO'
  );
  const bad1CaughtDense = badRep1.diagnostics.some((d) => d.rule === 'DENSE_ATTACK_RUN');
  const bad3CaughtCadence = badRep3.diagnostics.some((d) => d.rule === 'PHRASE_CADENCE_QUALITY');
  const bad3CaughtLeap = badRep3.diagnostics.some((d) => d.rule === 'MELODY_LEAP_PRESENCE');
  const bad3CaughtContour = badRep3.diagnostics.some((d) => d.rule === 'MELODY_CONTOUR_CLARITY');

  const ok =
    !badRep1.passed &&
    bad1CaughtDense &&
    bad2CaughtBreath &&
    bad3CaughtCadence &&
    bad3CaughtLeap &&
    bad3CaughtContour &&
    goodRep.passed &&
    goodRep.score === 100 &&
    goodRep.errorCount === 0;

  console.log(
    `[SELF-TEST] BadExample1: score=${badRep1.score} errors=${badRep1.errorCount} denseCaught=${bad1CaughtDense} passed=${badRep1.passed}`
  );
  console.log(
    `[SELF-TEST] BadExample2: score=${badRep2.score} errors=${badRep2.errorCount} warns=${badRep2.warnCount} breathCaught=${bad2CaughtBreath} passed=${badRep2.passed}`
  );
  console.log(
    `[SELF-TEST] BadExample3: score=${badRep3.score} cadence=${bad3CaughtCadence} leap=${bad3CaughtLeap} contour=${bad3CaughtContour} passed=${badRep3.passed}`
  );
  console.log(
    `[SELF-TEST] GoodExample: score=${goodRep.score} errors=${goodRep.errorCount} warns=${goodRep.warnCount} passed=${goodRep.passed}`
  );
  if (!goodRep.passed || goodRep.warnCount > 0) {
    for (const d of goodRep.diagnostics) {
      console.log(`  [GoodDiag ${d.severity}] ${d.rule} @ ${d.location}: ${d.message}`);
    }
  }
  return ok;
}

export function runBgmLinterCli(
  songIdFilter?: string,
  jsonMode = false,
  selfTest = false
): number {
  if (selfTest) {
    const ok = runGuideSelfTest();
    return ok ? 0 : 1;
  }

  const targets = songIdFilter
    ? ALL_SONGS.filter((s) => s.id === songIdFilter)
    : ALL_SONGS;

  if (targets.length === 0) {
    console.error(`Song not found: "${songIdFilter}"`);
    return 1;
  }

  const reports: LintReport[] = targets.map((song) => lintSong(song));

  if (jsonMode) {
    console.log(JSON.stringify(reports, null, 2));
    return reports.every((r) => r.passed) ? 0 : 1;
  }

  console.log('=== HYPER FLOAT GP — Music Linter Report ===\n');
  console.log(
    `${'SONG ID'.padEnd(18)} | ${'TITLE'.padEnd(26)} | ${'BPM'.padStart(3)} | ${'SCORE'.padStart(5)} | ${'ERR'.padStart(3)} | ${'WRN'.padStart(3)} | STATUS`
  );
  console.log('-'.repeat(84));

  for (const r of reports) {
    const status = r.passed ? 'PASS' : 'FAIL';
    console.log(
      `${r.songId.padEnd(18)} | ${r.title.padEnd(26)} | ${String(r.bpm).padStart(3)} | ${String(r.score).padStart(5)} | ${String(r.errorCount).padStart(3)} | ${String(r.warnCount).padStart(3)} | ${status}`
    );
  }

  console.log('\n--- Detailed Diagnostics ---');
  for (const r of reports) {
    console.log(`\n[${r.songId}] ${r.title} (score=${r.score}, errors=${r.errorCount}, warns=${r.warnCount})`);
    if (r.diagnostics.length === 0) {
      console.log('  (no issues)');
      continue;
    }
    for (const d of r.diagnostics) {
      console.log(`  [${d.severity}] ${d.rule} @ ${d.location}`);
      console.log(`    ${d.message}`);
      console.log(`    Hint: ${d.fixHint}`);
    }
  }

  return reports.every((r) => r.passed) ? 0 : 1;
}
