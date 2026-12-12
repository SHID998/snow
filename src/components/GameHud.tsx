import { Clock, Coins, Flame, Pause, Snowflake, Volume2, VolumeX, Zap } from 'lucide-react';
import type { HudSnapshot } from '../game/types';
import type { VirtualInputState } from '../game/SnowPlowEngine';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onVirtualInput: (partial: Partial<VirtualInputState>) => void;
}

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function GameHud({
  hud,
  muted,
  onToggleMute,
  onPause,
  onVirtualInput,
}: GameHudProps) {
  const targetMet = hud.clearedPercent >= hud.targetPercent;
  const urgentTime = hud.timeLeft <= 10;
  const warnTime = hud.timeLeft <= 20 && !urgentTime;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3.5 sm:p-5">
      {/* TOP PERIMETER CLUSTER */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Block Title & Snow Clearance Progress */}
        <div className="bg-[#152030]/92 border border-[#f4e4c9]/18 rounded-xl px-4 py-2.5 min-w-[210px] sm:min-w-[250px] shadow-md shadow-black/25">
          <div className="flex items-baseline justify-between gap-3 mb-1.5">
            <span className="text-sm font-semibold text-[#fbf6ed] tracking-tight truncate">
              {hud.round}. {hud.levelName}
            </span>
            <span
              className={`font-mono text-sm font-bold tabular-nums whitespace-nowrap shrink-0 ${
                targetMet ? 'text-[#6ee7b7]' : 'text-[#f5be58]'
              }`}
            >
              {hud.clearedPercent.toFixed(1)}%
            </span>
          </div>

          {/* Progress Track with Target Marker */}
          <div className="relative h-2 w-full rounded-full bg-[#24344c] overflow-hidden">
            <div
              className={`h-full rounded-full transition-transform duration-150 origin-left ${
                targetMet ? 'bg-[#52d19b]' : 'bg-[#f5be58]'
              }`}
              style={{
                transform: `scaleX(${Math.min(1, hud.clearedPercent / 100)})`,
              }}
            />
            {/* Target threshold tick */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-[#fcf8f0]"
              style={{ left: `${hud.targetPercent}%` }}
              aria-hidden="true"
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#aec2d8] mt-1 font-mono tabular-nums">
            <span className="flex items-center gap-1">
              <Snowflake className="w-3 h-3 text-[#9bd4f5]" />
              {targetMet ? 'Quota Met' : `Goal ${hud.targetPercent}%`}
            </span>
            <span>{hud.speedKmh} km/h</span>
          </div>
        </div>

        {/* Top-Center: Countdown Clock & Dynamic Callout */}
        <div className="flex flex-col items-center gap-2">
          <div
            className={`flex items-center gap-2 px-4 py-2 rounded-xl border shadow-md shadow-black/25 font-mono tabular-nums ${
              urgentTime
                ? 'bg-[#4d1e24]/95 border-[#f87171]/60 text-[#fecaca]'
                : warnTime
                ? 'bg-[#3d2d18]/95 border-[#f5be58]/50 text-[#fde68a]'
                : 'bg-[#152030]/92 border-[#f4e4c9]/18 text-[#fbf6ed]'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span className="text-xl sm:text-2xl font-bold leading-none">
              {formatClock(hud.timeLeft)}
            </span>
            {urgentTime && (
              <span className="text-[11px] font-sans font-semibold tracking-tight">
                Hurry
              </span>
            )}
          </div>

          {/* Brief Floating Action Callout */}
          {hud.calloutText && (
            <div
              key={hud.calloutKey}
              className="px-3.5 py-1 rounded-lg bg-[#1a283b]/95 border border-[#f5be58]/45 text-[#fde6a8] text-xs sm:text-sm font-semibold tracking-tight shadow-md shadow-black/25"
            >
              {hud.calloutText}
            </div>
          )}
        </div>

        {/* Top-Right: Score, Coins & Controls */}
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-4 bg-[#152030]/92 border border-[#f4e4c9]/18 rounded-xl px-4 py-2.5 shadow-md shadow-black/25 font-mono tabular-nums">
            <div className="text-right">
              <div className="text-[10px] font-sans text-[#9db3cb] leading-none mb-0.5">
                Score
              </div>
              <div className="text-sm font-bold text-[#fbf6ed] leading-none">
                {hud.score.toLocaleString()}
              </div>
            </div>
            <div className="w-px h-6 bg-[#f4e4c9]/15" aria-hidden="true" />
            <div className="text-right">
              <div className="text-[10px] font-sans text-[#9db3cb] leading-none mb-0.5">
                Coins
              </div>
              <div className="flex items-center gap-1 text-sm font-bold text-[#f5be58] leading-none">
                <Coins className="w-3.5 h-3.5" />
                {hud.coins.toLocaleString()}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="pointer-events-auto p-2.5 rounded-xl bg-[#152030]/92 hover:bg-[#1f2f45] border border-[#f4e4c9]/18 text-[#f5efe4] transition-colors cursor-pointer shadow-md shadow-black/25"
          >
            {muted ? <VolumeX className="w-4 h-4 text-[#e58b73]" /> : <Volume2 className="w-4 h-4 text-[#f5be58]" />}
          </button>

          <button
            type="button"
            onClick={onPause}
            aria-label="Pause game"
            className="pointer-events-auto p-2.5 rounded-xl bg-[#152030]/92 hover:bg-[#1f2f45] border border-[#f4e4c9]/18 text-[#f5efe4] transition-colors cursor-pointer shadow-md shadow-black/25"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* BOTTOM PERIMETER CLUSTER */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Left: Clean-Drift Combo & Turbo Boost Gauge */}
        <div className="flex flex-col gap-2">
          {/* Combo Multiplier Readout */}
          {(hud.comboMultiplier > 1 || hud.comboProgress > 0.05 || hud.isDrifting) && (
            <div
              className={`bg-[#152030]/92 border rounded-xl px-3.5 py-2 min-w-[175px] shadow-md shadow-black/25 ${
                hud.isDrifting
                  ? 'border-[#f5be58]/70'
                  : 'border-[#f4e4c9]/18'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2 mb-1">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#f5be58]">
                  <Flame className="w-3.5 h-3.5" />
                  {hud.isDrifting ? 'Clean Drift' : 'Combo Chain'}
                </span>
                <span className="font-mono text-xl font-bold text-[#fbf6ed] tabular-nums leading-none">
                  {hud.comboMultiplier}x
                </span>
              </div>

              {/* Next multiplier charge bar */}
              <div className="h-1.5 w-full rounded-full bg-[#24344c] overflow-hidden mb-1">
                <div
                  className="h-full bg-[#f5be58] origin-left transition-transform duration-100"
                  style={{ transform: `scaleX(${hud.comboProgress})` }}
                />
              </div>

              {/* Combo decay bar */}
              <div className="h-1 w-full rounded-full bg-[#24344c] overflow-hidden">
                <div
                  className="h-full bg-[#7dd3fc] origin-left"
                  style={{ transform: `scaleX(${hud.comboTimer})` }}
                />
              </div>
            </div>
          )}

          {/* Compact Turbo Boost Meter */}
          <div className="bg-[#152030]/92 border border-[#f4e4c9]/18 rounded-xl px-3.5 py-2 min-w-[175px] shadow-md shadow-black/25">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#c8d8e8] mb-1">
              <span className="flex items-center gap-1">
                <Zap className={`w-3.5 h-3.5 ${hud.isBoosting ? 'text-[#f5be58]' : 'text-[#7dd3fc]'}`} />
                Turbo Boost
              </span>
              <span className="font-mono tabular-nums text-[11px] text-[#9eb4cc]">
                {Math.round(hud.boostEnergy * 100)}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#24344c] overflow-hidden">
              <div
                className={`h-full origin-left ${hud.isBoosting ? 'bg-[#f5be58]' : 'bg-[#60a5fa]'}`}
                style={{ transform: `scaleX(${hud.boostEnergy})` }}
              />
            </div>
          </div>
        </div>

        {/* Bottom-Center: Discreet single-line control hint on desktop */}
        <div className="hidden md:block text-[11px] font-mono text-[#c8d7e8]/85 bg-[#152030]/82 border border-[#f4e4c9]/12 rounded-lg px-3 py-1.5 whitespace-nowrap">
          WASD / Arrows Drive · Space Hold Drift · Shift Boost · Esc Pause
        </div>

        {/* Touch controls for mobile / tablet viewports */}
        <div className="flex md:hidden items-end gap-2 pointer-events-auto">
          <div className="flex gap-1.5">
            <button
              type="button"
              onPointerDown={() => onVirtualInput({ steer: 1 })}
              onPointerUp={() => onVirtualInput({ steer: 0 })}
              onPointerLeave={() => onVirtualInput({ steer: 0 })}
              className="w-12 h-12 rounded-xl bg-[#152030]/92 border border-[#f4e4c9]/25 text-[#fbf6ed] font-bold text-lg active:bg-[#243650]"
              aria-label="Steer Left"
            >
              ◀
            </button>
            <button
              type="button"
              onPointerDown={() => onVirtualInput({ steer: -1 })}
              onPointerUp={() => onVirtualInput({ steer: 0 })}
              onPointerLeave={() => onVirtualInput({ steer: 0 })}
              className="w-12 h-12 rounded-xl bg-[#152030]/92 border border-[#f4e4c9]/25 text-[#fbf6ed] font-bold text-lg active:bg-[#243650]"
              aria-label="Steer Right"
            >
              ▶
            </button>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onPointerDown={() => onVirtualInput({ drift: true, throttle: 1 })}
              onPointerUp={() => onVirtualInput({ drift: false })}
              onPointerLeave={() => onVirtualInput({ drift: false })}
              className="px-3 h-12 rounded-xl bg-[#f5be58] text-[#17202e] font-semibold text-xs active:bg-[#f7cd7c]"
            >
              Drift
            </button>
            <button
              type="button"
              onPointerDown={() => onVirtualInput({ throttle: 1 })}
              onPointerUp={() => onVirtualInput({ throttle: 0 })}
              onPointerLeave={() => onVirtualInput({ throttle: 0 })}
              className="px-4 h-12 rounded-xl bg-[#d94638] text-[#fbf6ed] font-semibold text-xs active:bg-[#e5594c]"
            >
              Gas
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
