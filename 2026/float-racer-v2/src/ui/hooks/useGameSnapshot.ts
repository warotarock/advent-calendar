import { useSyncExternalStore } from 'react';
import { GameUiBridge, GameUiSnapshot } from '../../game/GameUiBridge';

export function useGameSnapshot(bridge: GameUiBridge): GameUiSnapshot {
  return useSyncExternalStore(bridge.subscribe, bridge.getSnapshot);
}
