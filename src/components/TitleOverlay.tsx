import { Volume2, VolumeX } from 'lucide-react';
import type { PersistedProgress } from '../game/types';

interface TitleOverlayProps {
  progress: PersistedProgress;
  muted: boolean;
  onToggleMute: () => void;
  onStartGame: (round: number, resetRun: boolean) => void;
  onResetSave: () => void;
}

export function TitleOverlay({
  progress,
  muted,
  onToggleMute,
  onStartGame,
  onResetSave,
}: TitleOverlayProps) {
  const hasSavedProgress = progress.highestRound > 1 || progress.bestScore > 0 || progress.coins > 0;
  const totalUpgradeLevels =
    progress.upgrades.bladeWidth +
    progress.upgrades.enginePower +
    progress.upgrades.driftChains +
    progress.upgrades.thermalEdge +
    progress.upgrades.saltSpreader;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-6 md:p-10">
      {/* Gentle radial edge vignette for crisp typography contrast while keeping center diorama bright */}
      <div
        className="fixed inset-0 -z-10 pointer-events-none"
        style={{
          background:
            'linear-gradient(105deg, rgba(16, 24, 38, 0.86) 0%, rgba(16, 24, 38, 0.56) 38%, rgba(16, 24, 38, 0.12) 72%, rgba(16, 24, 38, 0.35) 100%)',
        }}
      />

      {/* Top Bar — minimal audio button only */}
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="pointer-events-auto flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#162131]/90 border border-[#f4e4c9]/20 text-[#f5efe4] hover:bg-[#1f2d42] transition-colors cursor-pointer text-xs font-medium whitespace-nowrap shrink-0"
        >
          {muted ? <VolumeX className="w-4 h-4 text-[#e58b73]" /> : <Volume2 className="w-4 h-4 text-[#f5be58]" />}
          <span>{muted ? 'Audio Off' : 'Synth Audio'}</span>
        </button>
      </div>

      {/* Main Hero Lockup positioned cleanly in the calm left zone so the live 3D village gleams to the right */}
      <div className="max-w-lg my-auto pointer-events-auto">
        {/* Bespoke inline SVG alpine plow lockup */}
        <div className="mb-4">
          <svg
            viewBox="0 0 340 94"
            className="w-[300px] sm:w-[340px] h-auto overflow-visible"
            role="img"
            aria-label="Frostdrift"
          >
            {/* Snow-drift swoosh accent */}
            <path
              d="M8 76 C 48 64, 96 86, 154 74 C 210 62, 268 78, 326 68"
              fill="none"
              stroke="#f5be58"
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.9"
            />
            {/* Minimalist snowplow blade icon */}
            <g transform="translate(8, 12)">
              <path
                d="M2 34 L16 14 L26 14 L18 34 Z"
                fill="#f5be58"
              />
              <rect x="22" y="16" width="22" height="18" rx="3" fill="#d94638" />
              <rect x="26" y="19" width="11" height="8" rx="1.5" fill="#ffd894" />
              <circle cx="28" cy="36" r="4.5" fill="#18202c" stroke="#d8e3f0" strokeWidth="1.5" />
              <circle cx="40" cy="36" r="4.5" fill="#18202c" stroke="#d8e3f0" strokeWidth="1.5" />
            </g>
            {/* Display Wordmark */}
            <text
              x="64"
              y="52"
              fill="#fcf8f0"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '50px',
                fontWeight: 700,
                letterSpacing: '-0.02em',
              }}
            >
              Frostdrift
            </text>
          </svg>
        </div>

        <p className="text-[#d4dfec] text-base sm:text-lg leading-relaxed max-w-md mb-6">
          Carve clean drifts through snow-blanketed village blocks, beat the winter clock, and build out your plow in the workshop between rounds.
        </p>

        {/* Clean unboxed saved stats metadata (zero pill enclosures) */}
        {hasSavedProgress && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#c2d1e3] font-mono tabular-nums mb-6">
            <span>Best Score {progress.bestScore.toLocaleString()}</span>
            <span aria-hidden="true" className="text-[#f5be58]/60">·</span>
            <span>Block {progress.highestRound}</span>
            <span aria-hidden="true" className="text-[#f5be58]/60">·</span>
            <span>${progress.coins.toLocaleString()} Coins</span>
            {totalUpgradeLevels > 0 && (
              <>
                <span aria-hidden="true" className="text-[#f5be58]/60">·</span>
                <span>{totalUpgradeLevels} Upgrades</span>
              </>
            )}
          </div>
        )}

        {/* Primary CTA */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onStartGame(hasSavedProgress ? progress.highestRound : 1, false)}
            className="px-7 py-3.5 rounded-xl bg-[#f5be58] hover:bg-[#f8cc76] active:scale-[0.98] text-[#17202e] font-semibold text-base tracking-tight transition-all cursor-pointer shadow-lg shadow-black/25 whitespace-nowrap shrink-0"
          >
            {hasSavedProgress ? `Play Block ${progress.highestRound}` : 'Start Plowing'}
          </button>

          {hasSavedProgress && progress.highestRound > 1 && (
            <button
              type="button"
              onClick={() => onStartGame(1, true)}
              className="px-5 py-3.5 rounded-xl bg-[#162131]/90 hover:bg-[#1f2e43] text-[#eef3f9] border border-[#f4e4c9]/20 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Start from Block 1
            </button>
          )}

          {hasSavedProgress && (
            <button
              type="button"
              onClick={onResetSave}
              className="px-3 py-2 text-xs text-[#9cb0c8] hover:text-[#f5efe4] underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Reset Upgrades
            </button>
          )}
        </div>
      </div>

      {/* Single flat control-hint footer line */}
      <div className="flex items-center justify-between text-xs text-[#bfd0e3] font-mono">
        <span className="truncate">
          WASD / Arrows Drive · Space Clean Drift · Shift Turbo Boost · Esc Pause · M Mute
        </span>
        <span className="hidden sm:inline text-[#f5be58]/90 whitespace-nowrap shrink-0">
          Press Enter or Space to Start
        </span>
      </div>
    </div>
  );
}
