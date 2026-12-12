import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { GameOverModal, PauseModal } from './components/PauseAndEndModal';
import { TitleOverlay } from './components/TitleOverlay';
import { UpgradeShopModal } from './components/UpgradeShopModal';
import { SnowPlowEngine, type VirtualInputState } from './game/SnowPlowEngine';
import {
  DEFAULT_UPGRADES,
  UPGRADE_CATALOG,
  type HudSnapshot,
  type PersistedProgress,
  type RoundSummary,
  type UpgradeKey,
} from './game/types';

const STORAGE_KEY = 'frostdrift_save_v1';

function loadSavedProgress(): PersistedProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        bestScore: 0,
        highestRound: 1,
        coins: 0,
        upgrades: { ...DEFAULT_UPGRADES },
        muted: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedProgress>;
    return {
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      highestRound: typeof parsed.highestRound === 'number' ? Math.max(1, parsed.highestRound) : 1,
      coins: typeof parsed.coins === 'number' ? Math.max(0, parsed.coins) : 0,
      upgrades: {
        ...DEFAULT_UPGRADES,
        ...(parsed.upgrades ?? {}),
      },
      muted: Boolean(parsed.muted),
    };
  } catch {
    return {
      bestScore: 0,
      highestRound: 1,
      coins: 0,
      upgrades: { ...DEFAULT_UPGRADES },
      muted: false,
    };
  }
}

function saveProgress(progress: PersistedProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  round: 1,
  levelName: 'Maple Lane',
  levelSubtitle: 'Quiet Village Crossroad',
  clearedPercent: 0,
  targetPercent: 85,
  timeLeft: 72,
  timeLimit: 72,
  score: 0,
  coins: 0,
  comboMultiplier: 1,
  comboProgress: 0,
  comboTimer: 0,
  isDrifting: false,
  boostEnergy: 1,
  isBoosting: false,
  speedKmh: 0,
  calloutText: null,
  calloutKey: 0,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SnowPlowEngine | null>(null);

  const [progress, setProgress] = useState<PersistedProgress>(() => loadSavedProgress());
  const progressRef = useRef(progress);
  progressRef.current = progress;

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    coins: progress.coins,
  }));
  const [roundSummary, setRoundSummary] = useState<RoundSummary | null>(null);
  const [garageOpenFromFail, setGarageOpenFromFail] = useState(false);

  // Mount isolated WebGL Three.js engine once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const initial = progressRef.current;
    const engine = new SnowPlowEngine(
      mount,
      initial.upgrades,
      initial.coins,
      initial.muted,
      {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onRoundEnd: (summary) => {
          setRoundSummary(summary);
          setGarageOpenFromFail(false);
          setProgress((prev) => {
            const next: PersistedProgress = {
              ...prev,
              coins: prev.coins + summary.totalCoinsEarned,
              bestScore: Math.max(prev.bestScore, summary.roundScore),
              highestRound: summary.passed
                ? Math.max(prev.highestRound, summary.round + 1)
                : prev.highestRound,
            };
            saveProgress(next);
            return next;
          });
        },
      }
    );

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStartRound = useCallback((round: number, resetRun: boolean) => {
    setRoundSummary(null);
    setGarageOpenFromFail(false);
    engineRef.current?.startRound(round, resetRun);
  }, []);

  const handleToggleMute = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.audio.unlock();
    const nextMuted = engine.audio.toggleMute();
    setProgress((prev) => {
      const next = { ...prev, muted: nextMuted };
      saveProgress(next);
      return next;
    });
  }, []);

  const handlePause = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.getPhase() === 'playing') {
      engine.setPhase('paused');
    } else if (engine.getPhase() === 'paused') {
      engine.setPhase('playing');
    }
  }, []);

  const handleReturnTitle = useCallback(() => {
    setRoundSummary(null);
    setGarageOpenFromFail(false);
    engineRef.current?.setPhase('title');
  }, []);

  const handleBuyUpgrade = useCallback((key: UpgradeKey) => {
    const def = UPGRADE_CATALOG.find((u) => u.key === key);
    if (!def) return;

    setProgress((prev) => {
      const curLevel = prev.upgrades[key];
      if (curLevel >= 3) return prev;
      const cost = def.costs[curLevel];
      if (prev.coins < cost) return prev;

      const nextUpgrades = {
        ...prev.upgrades,
        [key]: curLevel + 1,
      };
      const nextCoins = prev.coins - cost;
      const next: PersistedProgress = {
        ...prev,
        coins: nextCoins,
        upgrades: nextUpgrades,
      };
      saveProgress(next);

      engineRef.current?.audio.unlock();
      engineRef.current?.audio.playUpgradePurchase();
      engineRef.current?.setUpgrades(nextUpgrades, nextCoins);
      return next;
    });
  }, []);

  const handleResetSave = useCallback(() => {
    const fresh: PersistedProgress = {
      bestScore: 0,
      highestRound: 1,
      coins: 0,
      upgrades: { ...DEFAULT_UPGRADES },
      muted: progressRef.current.muted,
    };
    saveProgress(fresh);
    setProgress(fresh);
    engineRef.current?.setUpgrades(fresh.upgrades, fresh.coins);
  }, []);

  const handleVirtualInput = useCallback((partial: Partial<VirtualInputState>) => {
    engineRef.current?.setVirtualInput(partial);
  }, []);

  // Global keyboard shortcuts (Enter/Space on Title, Esc/P pause, M mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

      if (e.code === 'KeyM') {
        handleToggleMute();
        return;
      }

      if (hud.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        const saved = progressRef.current;
        const startRoundNum = saved.highestRound > 1 ? saved.highestRound : 1;
        handleStartRound(startRoundNum, false);
        return;
      }

      if ((e.code === 'Escape' || e.code === 'KeyP') && (hud.phase === 'playing' || hud.phase === 'paused')) {
        e.preventDefault();
        handlePause();
        return;
      }

      if (hud.phase === 'roundComplete' && roundSummary && e.code === 'Enter') {
        e.preventDefault();
        handleStartRound(roundSummary.round + 1, false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hud.phase, roundSummary, handleStartRound, handlePause, handleToggleMute]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#1a2433]">
      {/* Isolated WebGL canvas container — never re-rendered by HUD/modal state */}
      <div
        ref={canvasMountRef}
        className="fixed inset-0 w-full h-full"
        aria-label="Frostdrift 3D Snow-Plowing Viewport"
      />

      {/* Title Screen */}
      {hud.phase === 'title' && (
        <TitleOverlay
          progress={progress}
          muted={progress.muted}
          onToggleMute={handleToggleMute}
          onStartGame={handleStartRound}
          onResetSave={handleResetSave}
        />
      )}

      {/* Active Gameplay HUD */}
      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <GameHud
          hud={hud}
          muted={progress.muted}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onVirtualInput={handleVirtualInput}
        />
      )}

      {/* Pause Modal */}
      {hud.phase === 'paused' && (
        <PauseModal
          round={hud.round}
          levelName={hud.levelName}
          onResume={handlePause}
          onRestartBlock={() => handleStartRound(hud.round, false)}
          onReturnTitle={handleReturnTitle}
        />
      )}

      {/* Round Complete Workshop Modal (or opened from Game Over) */}
      {((hud.phase === 'roundComplete' && roundSummary) ||
        (hud.phase === 'gameOver' && garageOpenFromFail && roundSummary)) && (
        <UpgradeShopModal
          summary={roundSummary}
          coins={progress.coins}
          upgrades={progress.upgrades}
          onBuyUpgrade={handleBuyUpgrade}
          onNextRound={() =>
            handleStartRound(
              roundSummary.passed ? roundSummary.round + 1 : roundSummary.round,
              false
            )
          }
          onReplayRound={() => handleStartRound(roundSummary.round, false)}
        />
      )}

      {/* Time-Up Game Over Modal */}
      {hud.phase === 'gameOver' && !garageOpenFromFail && roundSummary && (
        <GameOverModal
          summary={roundSummary}
          onRetryBlock={() => handleStartRound(roundSummary.round, false)}
          onOpenGarage={() => setGarageOpenFromFail(true)}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </div>
  );
}
