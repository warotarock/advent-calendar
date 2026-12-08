import { GameUiBridge } from '../game/GameUiBridge';
import { useGameSnapshot } from './hooks/useGameSnapshot';
import { TitleScreen } from './screens/TitleScreen';
import { MachineSelectScreen } from './screens/MachineSelectScreen';
import { CourseSelectScreen } from './screens/CourseSelectScreen';
import { RaceConfirmScreen } from './screens/RaceConfirmScreen';
import { RaceResultScreen } from './screens/RaceResultScreen';
import { RaceLoadOverlay } from './overlays/RaceLoadOverlay';
import { RaceHud } from './overlays/RaceHud';
import { StartupFlowOverlay } from './overlays/StartupFlowOverlay';
import { ModelStudioScreen } from './studio/ModelStudioScreen';

interface AppProps {
  bridge: GameUiBridge;
}

export function App({ bridge }: AppProps) {
  const { gameState, customRecords, raceLoad, startup: startupState } = useGameSnapshot(bridge);
  const { actions, studio, hud, startup } = bridge;

  return (
    <>
      <div className="screen-layer">
        {gameState.screen === 'TITLE' && (
          <TitleScreen
            customCount={customRecords.length}
            muted={gameState.muted}
            actions={actions}
          />
        )}
        {gameState.screen === 'MACHINE_SELECT' && (
          <MachineSelectScreen
            selectedMachineId={gameState.selectedMachineId}
            customRecords={customRecords}
            actions={actions}
          />
        )}
        {gameState.screen === 'COURSE_SELECT' && (
          <CourseSelectScreen
            selectedCourseId={gameState.selectedCourseId}
            racerCount={gameState.racerCount}
            actions={actions}
          />
        )}
        {gameState.screen === 'RACE_CONFIRM' && (
          <RaceConfirmScreen
            selectedMachineId={gameState.selectedMachineId}
            selectedCourseId={gameState.selectedCourseId}
            racerCount={gameState.racerCount}
            customRecords={customRecords}
            actions={actions}
          />
        )}
        {gameState.screen === 'RACE_RESULT' && (
          <RaceResultScreen result={gameState.lastResult} actions={actions} />
        )}
      </div>

      <ModelStudioScreen
        visible={gameState.screen === 'MODEL_STUDIO'}
        records={customRecords}
        actions={actions}
        studio={studio}
      />

      <RaceHud hud={hud} />
      <RaceLoadOverlay raceLoad={raceLoad} />
      <StartupFlowOverlay startupState={startupState} startup={startup} />
    </>
  );
}
