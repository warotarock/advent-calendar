import { SongData } from '../SongTypes';

export const RESULT_SONG: SongData = {
  "id": "result",
  "title": "TWILIGHT PODIUM",
  "courseTheme": "レース終了後リザルト（落ち着いたラウンジ調）",
  "profile": "RESULT",
  "bpm": 104,
  "key": "C",
  "scale": [
    "C",
    "D",
    "E",
    "F",
    "G",
    "A",
    "B"
  ],
  "loopStartSectionId": "sec_a_melo",
  "instruments": {
    "ch1": "crystalBell",
    "ch2": "synthBrass",
    "ch3": "electricBass"
  },
  "sections": [
    {
      "id": "sec_a_melo",
      "type": "A_MELO",
      "roleMap": {
        "ch1": "SUSTAIN",
        "ch2": "SUSTAIN",
        "ch3": "SUSTAIN",
        "ch4": "DRIVE"
      },
      "intent": "穏やかなラウンジコードと控えめなクリスタルメロディ",
      "bars": [
        {
          "barIndex": 0,
          "chord": "Fmaj7",
          "ch1": [
            {
              "beat": 1,
              "duration": 2,
              "pitch": "E5",
              "velocity": 0.31,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "E4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "F2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "C3",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "F3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 1,
          "chord": "Em7",
          "ch1": [
            {
              "beat": 1,
              "duration": 2,
              "pitch": "D5",
              "velocity": 0.3,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "D4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "E2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "B2",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "E3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "G2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 2,
          "chord": "Dm7",
          "ch1": [
            {
              "beat": 1,
              "duration": 2.5,
              "pitch": "C5",
              "velocity": 0.3,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "D4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "D2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "A2",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "D3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "F2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 3,
          "chord": "Cmaj7",
          "ch1": [
            {
              "beat": 1,
              "duration": 2,
              "pitch": "B4",
              "velocity": 0.29,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "E4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "C2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "G2",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "C3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 4,
          "chord": "Fmaj7",
          "ch1": [
            {
              "beat": 1,
              "duration": 1.5,
              "pitch": "E5",
              "velocity": 0.31,
              "fx": "VIBRATO"
            },
            {
              "beat": 3,
              "duration": 1.5,
              "pitch": "G5",
              "velocity": 0.32,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "E4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "F2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "C3",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "F3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 5,
          "chord": "Em7",
          "ch1": [
            {
              "beat": 1,
              "duration": 2.5,
              "pitch": "E5",
              "velocity": 0.3,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "D4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "E2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "B2",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "E3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "G2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 6,
          "chord": "Dm7",
          "ch1": [
            {
              "beat": 2,
              "duration": 2,
              "pitch": "D5",
              "velocity": 0.29,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "D4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "D2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "A2",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "D3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "G2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 7,
          "chord": "G7",
          "ch1": [],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "D4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "G2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "D3",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "G3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "B2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        }
      ]
    },
    {
      "id": "sec_b_melo",
      "type": "B_MELO",
      "roleMap": {
        "ch1": "SUSTAIN",
        "ch2": "SUSTAIN",
        "ch3": "SUSTAIN",
        "ch4": "DRIVE"
      },
      "intent": "余韻を残しながら静かにループへ戻る後半セクション",
      "bars": [
        {
          "barIndex": 0,
          "chord": "Fmaj7",
          "ch1": [
            {
              "beat": 2,
              "duration": 2,
              "pitch": "G5",
              "velocity": 0.31,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "E4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "F2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "C3",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "F3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 1,
          "chord": "Em7",
          "ch1": [
            {
              "beat": 2,
              "duration": 2,
              "pitch": "E5",
              "velocity": 0.3,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "D4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "E2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "B2",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "E3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "G2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 2,
          "chord": "Am7",
          "ch1": [
            {
              "beat": 2,
              "duration": 2.5,
              "pitch": "C5",
              "velocity": 0.3,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "E4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "A2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "E3",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "A3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "G2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 3,
          "chord": "Dm7",
          "ch1": [
            {
              "beat": 2,
              "duration": 2,
              "pitch": "D5",
              "velocity": 0.29,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "D4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "D2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "A2",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "D3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "F2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 4,
          "chord": "Fmaj7",
          "ch1": [
            {
              "beat": 2,
              "duration": 2,
              "pitch": "E5",
              "velocity": 0.31,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "E4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "F2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "C3",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "F3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 5,
          "chord": "G5",
          "ch1": [
            {
              "beat": 2,
              "duration": 1.5,
              "pitch": "D5",
              "velocity": 0.29,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "D4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "G2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "D3",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "G3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "B2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 6,
          "chord": "Cmaj7",
          "ch1": [
            {
              "beat": 1,
              "duration": 3.5,
              "pitch": "C5",
              "velocity": 0.31,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "E4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "C2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "G2",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "C3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        },
        {
          "barIndex": 7,
          "chord": "Cmaj7",
          "ch1": [],
          "ch2": [
            {
              "beat": 0,
              "duration": 3.5,
              "pitch": "E4",
              "velocity": 0.35
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "C2",
              "velocity": 0.71
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "G2",
              "velocity": 0.62
            },
            {
              "beat": 2.5,
              "duration": 1,
              "pitch": "C3",
              "velocity": 0.64
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.6
            }
          ],
          "ch4": {
            "preset": "CHILL_LOUNGE",
            "velocity": 0.52
          }
        }
      ]
    }
  ]
};
