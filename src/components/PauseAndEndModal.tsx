import { Home, Play, RotateCcw, Wrench } from 'lucide-react';
import type { RoundSummary } from '../game/types';

interface PauseModalProps {
  round: number;
  levelName: string;
  onResume: () => void;
  onRestartBlock: () => void;
  onReturnTitle: () => void;
}

export function PauseModal({
  round,
  levelName,
  onResume,
  onRestartBlock,
  onReturnTitle,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-[#0f1724]/80">
      <div className="w-full max-w-sm rounded-2xl bg-[#182334] border border-[#f4e4c9]/22 shadow-2xl shadow-black/50 p-6 text-[#fcf8f0]">
        <div className="text-xs font-mono text-[#9db4cd] mb-1">
          Block {round} · {levelName}
        </div>
        <h2
          className="text-2xl font-bold mb-5"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Paused
        </h2>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[#f5be58] hover:bg-[#f8cc76] text-[#17202e] font-semibold text-sm transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Resume Plowing
          </button>

          <button
            type="button"
            onClick={onRestartBlock}
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-[#223148] hover:bg-[#2c3f5c] text-[#eef4fa] font-medium text-sm transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Restart Block
          </button>

          <button
            type="button"
            onClick={onReturnTitle}
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-transparent hover:bg-[#223148] text-[#b4c6dc] font-medium text-sm transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Title Screen
          </button>
        </div>
      </div>
    </div>
  );
}

interface GameOverModalProps {
  summary: RoundSummary;
  onRetryBlock: () => void;
  onOpenGarage: () => void;
  onReturnTitle: () => void;
}

export function GameOverModal({
  summary,
  onRetryBlock,
  onOpenGarage,
  onReturnTitle,
}: GameOverModalProps) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-[#0f1724]/82">
      <div className="w-full max-w-md rounded-2xl bg-[#182334] border border-[#f4e4c9]/22 shadow-2xl shadow-black/50 p-6 sm:p-7 text-[#fcf8f0]">
        <div className="text-xs font-mono text-[#e58b73] mb-1">
          Time Up · Block {summary.round}
        </div>
        <h2
          className="text-2xl sm:text-3xl font-bold mb-2"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Almost Clear!
        </h2>
        <p className="text-sm text-[#b9cbe0] mb-5">
          You cleared <span className="font-mono font-semibold text-[#fcf8f0] tabular-nums">{summary.clearedPercent.toFixed(1)}%</span> of {summary.levelName} (needed {summary.targetPercent}%). You still earned <span className="font-mono font-semibold text-[#f5be58] tabular-nums">+${summary.totalCoinsEarned}</span> for the effort.
        </p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onRetryBlock}
            className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[#f5be58] hover:bg-[#f8cc76] text-[#17202e] font-semibold text-sm transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Retry {summary.levelName}
          </button>

          <button
            type="button"
            onClick={onOpenGarage}
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-[#223148] hover:bg-[#2d405e] text-[#eef4fa] font-medium text-sm transition-colors cursor-pointer"
          >
            <Wrench className="w-4 h-4 text-[#f5be58]" />
            Visit Plow Workshop
          </button>

          <button
            type="button"
            onClick={onReturnTitle}
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-transparent hover:bg-[#223148] text-[#b4c6dc] font-medium text-sm transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Title Screen
          </button>
        </div>
      </div>
    </div>
  );
}
