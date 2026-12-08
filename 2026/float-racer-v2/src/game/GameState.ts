import { GameScreen, RaceResultSummary } from './types';

export interface GameStateSnapshot {
  screen: GameScreen;
  selectedMachineId: string;
  selectedCourseId: string;
  racerCount: number;
  lastResult: RaceResultSummary | null;
  muted: boolean;
}

type StateListener = (state: GameStateSnapshot, prevScreen: GameScreen) => void;

/**
 * Central state machine enforcing the game flow:
 * TITLE -> MACHINE_SELECT -> COURSE_SELECT -> RACE_CONFIRM -> RACE -> RACE_RESULT -> COURSE_SELECT
 */
export class GameStateManager {
  private state: GameStateSnapshot;
  private listeners = new Set<StateListener>();

  constructor(initialMachineId: string, initialCourseId: string, defaultRacerCount = 40) {
    this.state = {
      screen: 'TITLE',
      selectedMachineId: initialMachineId,
      selectedCourseId: initialCourseId,
      racerCount: defaultRacerCount,
      lastResult: null,
      muted: false,
    };
  }

  public getState(): Readonly<GameStateSnapshot> {
    return this.state;
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public transitionTo(nextScreen: GameScreen): void {
    const prevScreen = this.state.screen;
    if (prevScreen === nextScreen) return;
    this.state = { ...this.state, screen: nextScreen };
    this.emit(prevScreen);
  }

  public setSelectedMachine(machineId: string): void {
    this.state = { ...this.state, selectedMachineId: machineId };
    this.emit(this.state.screen);
  }

  public setSelectedCourse(courseId: string): void {
    this.state = { ...this.state, selectedCourseId: courseId };
    this.emit(this.state.screen);
  }

  public setRacerCount(count: number): void {
    const clamped = Math.max(30, Math.min(50, Math.round(count)));
    this.state = { ...this.state, racerCount: clamped };
    this.emit(this.state.screen);
  }

  public setRaceResult(result: RaceResultSummary): void {
    const prevScreen = this.state.screen;
    this.state = {
      ...this.state,
      lastResult: result,
      screen: 'RACE_RESULT',
    };
    this.emit(prevScreen);
  }

  public setMuted(muted: boolean): boolean {
    if (this.state.muted === muted) return this.state.muted;
    this.state = { ...this.state, muted };
    this.emit(this.state.screen);
    return muted;
  }

  public toggleMute(): boolean {
    return this.setMuted(!this.state.muted);
  }

  private emit(prevScreen: GameScreen): void {
    for (const listener of this.listeners) {
      listener(this.state, prevScreen);
    }
  }
}
