import { SongData } from '../SongTypes';

/**
 * Course 4 (ORBITAL RING) BGM: "AZURE HORIZON DX"
 * Preserves the beloved Em -> F#m/A main theme & structure, adds a 4-bar rising intro, and fixes chord/rest/ch2 anti-patterns.
 */
export const ORBITAL_RING_SONG: SongData = {
  "id": "orbital-ring",
  "title": "AZURE HORIZON DX",
  "courseTheme": "ORBITAL RING（宇宙軌道リング・コズミック高速ロック）",
  "profile": "RACE",
  "bpm": 158,
  "key": "Em",
  "scale": [
    "E",
    "F#",
    "G",
    "A",
    "B",
    "C",
    "D"
  ],
  "loopStartSectionId": "sec_a_melo",
  "instruments": {
    "ch1": "overdriveLead",
    "ch2": "synthBrass",
    "ch3": "electricBass"
  },
  "sections": [
    {
      "id": "sec_intro",
      "type": "INTRO",
      "roleMap": {
        "ch1": "SUSTAIN",
        "ch2": "DRIVE",
        "ch3": "DRIVE",
        "ch4": "DRIVE"
      },
      "intent": "予感に満ちた4小節の右上がり前奏（Em7→F#m7/E→Gmaj7/E→A6/E）から名テーマへ突入",
      "bars": [
        {
          "barIndex": 0,
          "chord": "Em7",
          "ch1": [
            {
              "beat": 0,
              "duration": 2,
              "pitch": "E5",
              "velocity": 0.88,
              "fx": "VIBRATO"
            },
            {
              "beat": 2,
              "duration": 1,
              "pitch": "F#5",
              "velocity": 0.9
            },
            {
              "beat": 3,
              "duration": 1,
              "pitch": "G5",
              "velocity": 0.92
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.56
          },
          "ch3": {
            "preset": "ROOT_8TH_DRIVE",
            "velocity": 0.82
          },
          "ch4": {
            "preset": "HALF_TIME",
            "velocity": 0.78,
            "crashOnBeat0": true
          }
        },
        {
          "barIndex": 1,
          "chord": "F#m7/E",
          "ch1": [
            {
              "beat": 0,
              "duration": 2,
              "pitch": "A5",
              "velocity": 0.92,
              "fx": "VIBRATO"
            },
            {
              "beat": 2,
              "duration": 1,
              "pitch": "G5",
              "velocity": 0.9
            },
            {
              "beat": 3,
              "duration": 1,
              "pitch": "A5",
              "velocity": 0.94
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.6
          },
          "ch3": {
            "preset": "ROOT_8TH_DRIVE",
            "velocity": 0.84
          },
          "ch4": {
            "preset": "HALF_TIME",
            "velocity": 0.8
          }
        },
        {
          "barIndex": 2,
          "chord": "Gmaj7/E",
          "ch1": [
            {
              "beat": 0,
              "duration": 2,
              "pitch": "B5",
              "velocity": 0.96,
              "fx": "BEND_UP"
            },
            {
              "beat": 2,
              "duration": 1,
              "pitch": "A5",
              "velocity": 0.94
            },
            {
              "beat": 3,
              "duration": 1,
              "pitch": "B5",
              "velocity": 0.96
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.64
          },
          "ch3": {
            "preset": "OCTAVE_8TH",
            "velocity": 0.86
          },
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.84
          }
        },
        {
          "barIndex": 3,
          "chord": "B7",
          "ch1": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "D#6",
              "velocity": 1,
              "fx": "VIBRATO"
            },
            {
              "beat": 1.5,
              "duration": 1,
              "pitch": "B5",
              "velocity": 0.94
            }
          ],
          "ch2": {
            "preset": "ARP16_UPDOWN",
            "octaveOffset": 0,
            "velocity": 0.68
          },
          "ch3": {
            "preset": "OCTAVE_8TH",
            "velocity": 0.88
          },
          "ch4": {
            "preset": "FILL_IN",
            "velocity": 0.9
          }
        }
      ]
    },
    {
      "id": "sec_a_melo",
      "type": "A_MELO",
      "roleMap": {
        "ch1": "SUSTAIN",
        "ch2": "REST",
        "ch3": "DRIVE",
        "ch4": "DRIVE"
      },
      "intent": "重厚なオクターブベースと伸びやかな宇宙メインテーマ",
      "bars": [
        {
          "barIndex": 0,
          "chord": "Em",
          "ch1": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E5",
              "velocity": 0.92,
              "fx": "STACCATO"
            },
            {
              "beat": 0.5,
              "duration": 0.5,
              "pitch": "G5",
              "velocity": 0.95,
              "fx": "STACCATO"
            },
            {
              "beat": 1,
              "duration": 2,
              "pitch": "B5",
              "velocity": 1,
              "fx": "BEND_UP"
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "A5",
              "velocity": 0.95
            },
            {
              "beat": 3.5,
              "duration": 1.5,
              "pitch": "G5",
              "velocity": 0.95,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "E3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "B2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "G2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82,
            "crashOnBeat0": true
          }
        },
        {
          "barIndex": 1,
          "chord": "C",
          "ch1": [
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "E5",
              "velocity": 0.9,
              "fx": "STACCATO"
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "G5",
              "velocity": 0.95
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "A5",
              "velocity": 0.95
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "B5",
              "velocity": 0.95
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "C6",
              "velocity": 0.95
            }
          ],
          "ch2": [],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "C2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "C3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "C2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "C2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "C3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "C2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "C2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "G2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "C3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 2,
          "chord": "D",
          "ch1": [
            {
              "beat": 0,
              "duration": 2,
              "pitch": "A5",
              "velocity": 1,
              "fx": "BEND_UP"
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "F#5",
              "velocity": 0.95
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "G5",
              "velocity": 0.95
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "A5",
              "velocity": 0.95
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "B5",
              "velocity": 0.95
            }
          ],
          "ch2": [],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "D3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "F#2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 3,
          "chord": "Em",
          "ch1": [
            {
              "beat": 0,
              "duration": 2,
              "pitch": "E5",
              "velocity": 0.95,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "E3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "B2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 4,
          "chord": "Em",
          "ch1": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "G5",
              "velocity": 0.94,
              "fx": "STACCATO"
            },
            {
              "beat": 0.5,
              "duration": 0.5,
              "pitch": "B5",
              "velocity": 0.96,
              "fx": "STACCATO"
            },
            {
              "beat": 1,
              "duration": 2,
              "pitch": "E6",
              "velocity": 1,
              "fx": "BEND_UP"
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "D6",
              "velocity": 0.95
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "B5",
              "velocity": 0.95
            }
          ],
          "ch2": [],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "E3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "B2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "G2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 5,
          "chord": "C",
          "ch1": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "C6",
              "velocity": 0.95,
              "fx": "VIBRATO"
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "B5",
              "velocity": 0.95
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "A5",
              "velocity": 0.95
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "G5",
              "velocity": 0.95
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "A5",
              "velocity": 0.95
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "B5",
              "velocity": 0.95
            }
          ],
          "ch2": [],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "C2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "C3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "C2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "C2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "C3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "C2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "C2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "G2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "C3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 6,
          "chord": "D",
          "ch1": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "D6",
              "velocity": 1,
              "fx": "BEND_UP"
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "C6",
              "velocity": 0.95
            },
            {
              "beat": 2,
              "duration": 1,
              "pitch": "B5",
              "velocity": 0.95
            },
            {
              "beat": 3,
              "duration": 1,
              "pitch": "A5",
              "velocity": 0.95
            }
          ],
          "ch2": [],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "D3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "F#2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 7,
          "chord": "Bm",
          "ch1": [
            {
              "beat": 0,
              "duration": 2.5,
              "pitch": "F#5",
              "velocity": 0.95,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "B1",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "B2",
              "velocity": 0.76
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "B1",
              "velocity": 0.73
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "B1",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "F#2",
              "velocity": 0.79
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "B2",
              "velocity": 0.84
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "F#2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.79
            },
            {
              "beat": 3.25,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.82
            },
            {
              "beat": 3.5,
              "duration": 0.25,
              "pitch": "F#2",
              "velocity": 0.84
            },
            {
              "beat": 3.75,
              "duration": 0.25,
              "pitch": "D#2",
              "velocity": 0.86
            }
          ],
          "ch4": {
            "preset": "FILL_IN",
            "velocity": 0.82
          }
        }
      ]
    },
    {
      "id": "sec_bridge",
      "type": "BRIDGE",
      "roleMap": {
        "ch1": "REST",
        "ch2": "HYBRID",
        "ch3": "DRIVE",
        "ch4": "DRIVE"
      },
      "intent": "リード休止・ブラス掛け合い間奏からC#7転調ピボット",
      "bars": [
        {
          "barIndex": 0,
          "chord": "Em",
          "ch1": [],
          "ch2": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "G4",
              "velocity": 0.64
            },
            {
              "beat": 0.75,
              "duration": 0.5,
              "pitch": "G4",
              "velocity": 0.56
            },
            {
              "beat": 1.5,
              "duration": 0.75,
              "pitch": "G4",
              "velocity": 0.61
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "G4",
              "velocity": 0.57
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "E3",
              "velocity": 0.77
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.81
            },
            {
              "beat": 1.5,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.76
            },
            {
              "beat": 1.75,
              "duration": 0.25,
              "pitch": "B2",
              "velocity": 0.79
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.84
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.83
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "G2",
              "velocity": 0.79
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82,
            "crashOnBeat0": true
          }
        },
        {
          "barIndex": 1,
          "chord": "E5",
          "ch1": [],
          "ch2": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "A4",
              "velocity": 0.64
            },
            {
              "beat": 0.75,
              "duration": 0.5,
              "pitch": "A4",
              "velocity": 0.56
            },
            {
              "beat": 1.5,
              "duration": 0.75,
              "pitch": "A4",
              "velocity": 0.61
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "A4",
              "velocity": 0.57
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "E3",
              "velocity": 0.77
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.81
            },
            {
              "beat": 1.5,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.76
            },
            {
              "beat": 1.75,
              "duration": 0.25,
              "pitch": "B2",
              "velocity": 0.79
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.84
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.83
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.79
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 2,
          "chord": "C",
          "ch1": [],
          "ch2": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E4",
              "velocity": 0.64
            },
            {
              "beat": 0.75,
              "duration": 0.5,
              "pitch": "E4",
              "velocity": 0.56
            },
            {
              "beat": 1.5,
              "duration": 0.75,
              "pitch": "E4",
              "velocity": 0.61
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E4",
              "velocity": 0.57
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "C2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "C3",
              "velocity": 0.77
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "C2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "C3",
              "velocity": 0.81
            },
            {
              "beat": 1.5,
              "duration": 0.25,
              "pitch": "C2",
              "velocity": 0.76
            },
            {
              "beat": 1.75,
              "duration": 0.25,
              "pitch": "G2",
              "velocity": 0.79
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "C2",
              "velocity": 0.84
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "A#2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "C3",
              "velocity": 0.83
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.79
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 3,
          "chord": "D",
          "ch1": [],
          "ch2": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "F#4",
              "velocity": 0.64
            },
            {
              "beat": 0.75,
              "duration": 0.5,
              "pitch": "F#4",
              "velocity": 0.56
            },
            {
              "beat": 1.5,
              "duration": 0.75,
              "pitch": "F#4",
              "velocity": 0.61
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "F#4",
              "velocity": 0.57
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "D3",
              "velocity": 0.77
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.81
            },
            {
              "beat": 1.5,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.76
            },
            {
              "beat": 1.75,
              "duration": 0.25,
              "pitch": "A2",
              "velocity": 0.79
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.84
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "C3",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.83
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.79
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 4,
          "chord": "Em",
          "ch1": [],
          "ch2": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "G4",
              "velocity": 0.64
            },
            {
              "beat": 0.75,
              "duration": 0.5,
              "pitch": "G4",
              "velocity": 0.56
            },
            {
              "beat": 1.5,
              "duration": 0.75,
              "pitch": "G4",
              "velocity": 0.61
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "G4",
              "velocity": 0.57
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "E3",
              "velocity": 0.77
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.81
            },
            {
              "beat": 1.5,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.76
            },
            {
              "beat": 1.75,
              "duration": 0.25,
              "pitch": "B2",
              "velocity": 0.79
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.84
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.83
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "G2",
              "velocity": 0.79
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 5,
          "chord": "C",
          "ch1": [],
          "ch2": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E4",
              "velocity": 0.64
            },
            {
              "beat": 0.75,
              "duration": 0.5,
              "pitch": "E4",
              "velocity": 0.56
            },
            {
              "beat": 1.5,
              "duration": 0.75,
              "pitch": "E4",
              "velocity": 0.61
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E4",
              "velocity": 0.57
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "C2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "C3",
              "velocity": 0.77
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "C2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "C3",
              "velocity": 0.81
            },
            {
              "beat": 1.5,
              "duration": 0.25,
              "pitch": "C2",
              "velocity": 0.76
            },
            {
              "beat": 1.75,
              "duration": 0.25,
              "pitch": "G2",
              "velocity": 0.79
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "C2",
              "velocity": 0.84
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "A#2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "C3",
              "velocity": 0.83
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.79
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 6,
          "chord": "D",
          "ch1": [],
          "ch2": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "F#4",
              "velocity": 0.64
            },
            {
              "beat": 0.75,
              "duration": 0.5,
              "pitch": "F#4",
              "velocity": 0.56
            },
            {
              "beat": 1.5,
              "duration": 0.75,
              "pitch": "F#4",
              "velocity": 0.61
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "F#4",
              "velocity": 0.57
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "D3",
              "velocity": 0.77
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.81
            },
            {
              "beat": 1.5,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.76
            },
            {
              "beat": 1.75,
              "duration": 0.25,
              "pitch": "A2",
              "velocity": 0.79
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.84
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "C3",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.83
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.79
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 7,
          "chord": "C#7",
          "ch1": [
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "E5",
              "velocity": 0.92,
              "fx": "STACCATO"
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "F#5",
              "velocity": 0.95,
              "fx": "STACCATO"
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "A5",
              "velocity": 0.98
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 0.75,
              "pitch": "F4",
              "velocity": 0.7
            },
            {
              "beat": 1,
              "duration": 0.75,
              "pitch": "F4",
              "velocity": 0.72
            },
            {
              "beat": 2,
              "duration": 1.25,
              "pitch": "F4",
              "velocity": 0.72
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "C#2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "C#3",
              "velocity": 0.76
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "C#2",
              "velocity": 0.73
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "C#2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "G#2",
              "velocity": 0.79
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "C#3",
              "velocity": 0.84
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "G#2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.79
            },
            {
              "beat": 3.25,
              "duration": 0.25,
              "pitch": "F#2",
              "velocity": 0.82
            },
            {
              "beat": 3.5,
              "duration": 0.25,
              "pitch": "G#2",
              "velocity": 0.84
            },
            {
              "beat": 3.75,
              "duration": 0.25,
              "pitch": "F2",
              "velocity": 0.86
            }
          ],
          "ch4": {
            "preset": "FILL_IN",
            "velocity": 0.82
          }
        }
      ]
    },
    {
      "id": "sec_chorus",
      "type": "CHORUS",
      "roleMap": {
        "ch1": "SUSTAIN",
        "ch2": "DRIVE",
        "ch3": "DRIVE",
        "ch4": "DRIVE"
      },
      "intent": "F#m/A転調による爽快で雄大な第2メロディ",
      "bars": [
        {
          "barIndex": 0,
          "chord": "D",
          "ch1": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "C#6",
              "velocity": 0.96,
              "fx": "STACCATO"
            },
            {
              "beat": 0.5,
              "duration": 0.5,
              "pitch": "D6",
              "velocity": 0.98,
              "fx": "STACCATO"
            },
            {
              "beat": 1,
              "duration": 2.5,
              "pitch": "F#6",
              "velocity": 1,
              "fx": "BEND_UP"
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "E6",
              "velocity": 0.95
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.62
          },
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "D3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82,
            "crashOnBeat0": true
          }
        },
        {
          "barIndex": 1,
          "chord": "E",
          "ch1": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "E6",
              "velocity": 1,
              "fx": "VIBRATO"
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "C#6",
              "velocity": 0.95
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "B5",
              "velocity": 0.95
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "C#6",
              "velocity": 0.95
            },
            {
              "beat": 3,
              "duration": 1,
              "pitch": "E6",
              "velocity": 0.95
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.62
          },
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "E3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "B2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "G#2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 2,
          "chord": "A",
          "ch1": [
            {
              "beat": 0,
              "duration": 1,
              "pitch": "A5",
              "velocity": 0.95
            },
            {
              "beat": 1,
              "duration": 2,
              "pitch": "C#6",
              "velocity": 1,
              "fx": "BEND_UP"
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "B5",
              "velocity": 0.95
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "A5",
              "velocity": 0.95
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.62
          },
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "A3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "A2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "A3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "A2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "A2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "A3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "G#2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 3,
          "chord": "F#m",
          "ch1": [
            {
              "beat": 0,
              "duration": 2,
              "pitch": "F#5",
              "velocity": 0.95,
              "fx": "VIBRATO"
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.62
          },
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "F#2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "F#3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "F#2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "F#2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "F#3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "F#2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "F#2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "C#3",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "F#3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 4,
          "chord": "D",
          "ch1": [
            {
              "beat": 0,
              "duration": 2,
              "pitch": "D6",
              "velocity": 1,
              "fx": "BEND_UP"
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "C#6",
              "velocity": 0.95
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "B5",
              "velocity": 0.95
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "A5",
              "velocity": 0.95
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "B5",
              "velocity": 0.95
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.62
          },
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "D3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 5,
          "chord": "E",
          "ch1": [
            {
              "beat": 0,
              "duration": 2,
              "pitch": "E6",
              "velocity": 1,
              "fx": "BEND_UP"
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "D6",
              "velocity": 0.95
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "C#6",
              "velocity": 0.95
            },
            {
              "beat": 3,
              "duration": 1,
              "pitch": "E6",
              "velocity": 0.95
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.62
          },
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "E3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "B2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "G#2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 6,
          "chord": "C#m",
          "ch1": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "C#6",
              "velocity": 0.95,
              "fx": "VIBRATO"
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "B5",
              "velocity": 0.95
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "C#6",
              "velocity": 0.95
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "E6",
              "velocity": 0.95
            },
            {
              "beat": 3,
              "duration": 1,
              "pitch": "F#6",
              "velocity": 1,
              "fx": "BEND_UP"
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.62
          },
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "C#2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "C#3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "C#2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "C#2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "C#3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "C#2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "C#2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "G#2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "C#3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 7,
          "chord": "F#m",
          "ch1": [
            {
              "beat": 0,
              "duration": 2,
              "pitch": "C#6",
              "velocity": 0.95,
              "fx": "VIBRATO"
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.62
          },
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "F#2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "F#3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "F#2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "F#2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "F#3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "F#2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "F#2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "C#3",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "F#3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 8,
          "chord": "D",
          "ch1": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "D6",
              "velocity": 0.96,
              "fx": "STACCATO"
            },
            {
              "beat": 0.5,
              "duration": 0.5,
              "pitch": "E6",
              "velocity": 0.98,
              "fx": "STACCATO"
            },
            {
              "beat": 1,
              "duration": 2,
              "pitch": "F#6",
              "velocity": 1,
              "fx": "BEND_UP"
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E6",
              "velocity": 0.95
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "D6",
              "velocity": 0.95
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.62
          },
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "D3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82,
            "crashOnBeat0": true
          }
        },
        {
          "barIndex": 9,
          "chord": "E",
          "ch1": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "G#6",
              "velocity": 1,
              "fx": "BEND_UP"
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "F#6",
              "velocity": 0.95
            },
            {
              "beat": 2,
              "duration": 1,
              "pitch": "E6",
              "velocity": 0.95
            },
            {
              "beat": 3,
              "duration": 1,
              "pitch": "D6",
              "velocity": 0.95
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.62
          },
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "E3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "B2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "G#2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 10,
          "chord": "F#m",
          "ch1": [
            {
              "beat": 0,
              "duration": 1,
              "pitch": "C#6",
              "velocity": 0.95
            },
            {
              "beat": 1,
              "duration": 1,
              "pitch": "E6",
              "velocity": 0.95
            },
            {
              "beat": 2,
              "duration": 2,
              "pitch": "F#6",
              "velocity": 1,
              "fx": "BEND_UP"
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.62
          },
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "F#2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "F#3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "F#2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "F#2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "F#3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "F#2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "F#2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "C#3",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "F#3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 11,
          "chord": "E",
          "ch1": [
            {
              "beat": 0,
              "duration": 1.5,
              "pitch": "E6",
              "velocity": 0.95,
              "fx": "VIBRATO"
            }
          ],
          "ch2": {
            "preset": "ARP16_UP",
            "octaveOffset": 0,
            "velocity": 0.62
          },
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "E3",
              "velocity": 0.72
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.77
            },
            {
              "beat": 2,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.83
            },
            {
              "beat": 2.25,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.69
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "B2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E3",
              "velocity": 0.79
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "F#2",
              "velocity": 0.76
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        }
      ]
    },
    {
      "id": "sec_outro",
      "type": "BRIDGE",
      "roleMap": {
        "ch1": "REST",
        "ch2": "HYBRID",
        "ch3": "DRIVE",
        "ch4": "DRIVE"
      },
      "intent": "Emへ滑らかに戻る帰還ブリッジ",
      "bars": [
        {
          "barIndex": 0,
          "chord": "D",
          "ch1": [
            {
              "beat": 0,
              "duration": 2,
              "pitch": "F#5",
              "velocity": 0.95,
              "fx": "VIBRATO"
            }
          ],
          "ch2": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "F#4",
              "velocity": 0.61
            },
            {
              "beat": 0.75,
              "duration": 0.5,
              "pitch": "F#4",
              "velocity": 0.54
            },
            {
              "beat": 1.5,
              "duration": 0.75,
              "pitch": "F#4",
              "velocity": 0.58
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "F#4",
              "velocity": 0.55
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "D3",
              "velocity": 0.77
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.81
            },
            {
              "beat": 1.5,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.76
            },
            {
              "beat": 1.75,
              "duration": 0.25,
              "pitch": "A2",
              "velocity": 0.79
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.84
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "C3",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "D3",
              "velocity": 0.83
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "C2",
              "velocity": 0.79
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 1,
          "chord": "C",
          "ch1": [],
          "ch2": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "E4",
              "velocity": 0.65
            },
            {
              "beat": 0.75,
              "duration": 0.5,
              "pitch": "E4",
              "velocity": 0.57
            },
            {
              "beat": 1.5,
              "duration": 0.75,
              "pitch": "E4",
              "velocity": 0.61
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "E4",
              "velocity": 0.58
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "C2",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "C3",
              "velocity": 0.77
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "C2",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "C3",
              "velocity": 0.81
            },
            {
              "beat": 1.5,
              "duration": 0.25,
              "pitch": "C2",
              "velocity": 0.76
            },
            {
              "beat": 1.75,
              "duration": 0.25,
              "pitch": "G2",
              "velocity": 0.79
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "C2",
              "velocity": 0.84
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "A#2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "C3",
              "velocity": 0.83
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "B1",
              "velocity": 0.79
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 2,
          "chord": "B",
          "ch1": [],
          "ch2": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "D#4",
              "velocity": 0.68
            },
            {
              "beat": 0.75,
              "duration": 0.5,
              "pitch": "D#4",
              "velocity": 0.59
            },
            {
              "beat": 1.5,
              "duration": 0.75,
              "pitch": "D#4",
              "velocity": 0.64
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "D#4",
              "velocity": 0.61
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "B1",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "B2",
              "velocity": 0.77
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "B1",
              "velocity": 0.74
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "B2",
              "velocity": 0.81
            },
            {
              "beat": 1.5,
              "duration": 0.25,
              "pitch": "B1",
              "velocity": 0.76
            },
            {
              "beat": 1.75,
              "duration": 0.25,
              "pitch": "F#2",
              "velocity": 0.79
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "B1",
              "velocity": 0.84
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "A2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.5,
              "pitch": "B2",
              "velocity": 0.83
            },
            {
              "beat": 3.5,
              "duration": 0.5,
              "pitch": "D2",
              "velocity": 0.79
            }
          ],
          "ch4": {
            "preset": "FAST_ROCK",
            "velocity": 0.82
          }
        },
        {
          "barIndex": 3,
          "chord": "B",
          "ch1": [],
          "ch2": [
            {
              "beat": 0,
              "duration": 0.75,
              "pitch": "D#4",
              "velocity": 0.71
            },
            {
              "beat": 1,
              "duration": 0.75,
              "pitch": "D#4",
              "velocity": 0.72
            },
            {
              "beat": 2,
              "duration": 1.25,
              "pitch": "D#4",
              "velocity": 0.72
            }
          ],
          "ch3": [
            {
              "beat": 0,
              "duration": 0.5,
              "pitch": "B1",
              "velocity": 0.86
            },
            {
              "beat": 0.5,
              "duration": 0.25,
              "pitch": "B2",
              "velocity": 0.76
            },
            {
              "beat": 0.75,
              "duration": 0.25,
              "pitch": "B1",
              "velocity": 0.73
            },
            {
              "beat": 1,
              "duration": 0.5,
              "pitch": "B1",
              "velocity": 0.83
            },
            {
              "beat": 1.5,
              "duration": 0.5,
              "pitch": "F#2",
              "velocity": 0.79
            },
            {
              "beat": 2,
              "duration": 0.5,
              "pitch": "B2",
              "velocity": 0.84
            },
            {
              "beat": 2.5,
              "duration": 0.5,
              "pitch": "F#2",
              "velocity": 0.79
            },
            {
              "beat": 3,
              "duration": 0.25,
              "pitch": "D2",
              "velocity": 0.79
            },
            {
              "beat": 3.25,
              "duration": 0.25,
              "pitch": "E2",
              "velocity": 0.82
            },
            {
              "beat": 3.5,
              "duration": 0.25,
              "pitch": "F#2",
              "velocity": 0.84
            },
            {
              "beat": 3.75,
              "duration": 0.25,
              "pitch": "D#2",
              "velocity": 0.86
            }
          ],
          "ch4": {
            "preset": "FILL_IN",
            "velocity": 0.82
          }
        }
      ]
    }
  ]
};
