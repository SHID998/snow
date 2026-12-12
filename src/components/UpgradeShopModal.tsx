import { ArrowRight, Coins, Flame, Gauge, RotateCcw, Shield, Sparkles, Star, Wrench } from 'lucide-react';
import {
  UPGRADE_CATALOG,
  type RoundSummary,
  type UpgradeKey,
  type UpgradeLevels,
} from '../game/types';

interface UpgradeShopModalProps {
  summary: RoundSummary;
  coins: number;
  upgrades: UpgradeLevels;
  onBuyUpgrade: (key: UpgradeKey) => void;
  onNextRound: () => void;
  onReplayRound: () => void;
}

function getUpgradeIcon(key: UpgradeKey) {
  switch (key) {
    case 'bladeWidth':
      return <Wrench className="w-4 h-4 text-[#f5be58]" />;
    case 'enginePower':
      return <Gauge className="w-4 h-4 text-[#f5be58]" />;
    case 'driftChains':
      return <Shield className="w-4 h-4 text-[#7dd3fc]" />;
    case 'thermalEdge':
      return <Flame className="w-4 h-4 text-[#fb923c]" />;
    case 'saltSpreader':
      return <Sparkles className="w-4 h-4 text-[#6ee7b7]" />;
  }
}

export function UpgradeShopModal({
  summary,
  coins,
  upgrades,
  onBuyUpgrade,
  onNextRound,
  onReplayRound,
}: UpgradeShopModalProps) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-4 sm:p-6 bg-[#0f1724]/82">
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[#182334] border border-[#f4e4c9]/22 shadow-2xl shadow-black/50 p-6 sm:p-7 text-[#f8f5ef]">
        {/* Header & Star Rating */}
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#f4e4c9]/12">
          <div>
            <div className="text-xs font-mono text-[#9db4cd] mb-1">
              {summary.passed
                ? `Block ${summary.round} Complete · Plow Workshop`
                : `Block ${summary.round} · Plow Workshop`}
            </div>
            <h2
              className="text-2xl sm:text-3xl font-bold text-[#fcf8f0] tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {summary.passed ? `${summary.levelName} Cleared` : `Tune Up for ${summary.levelName}`}
            </h2>
          </div>

          <div className="flex items-center gap-1.5" aria-label={`${summary.stars} out of 3 stars`}>
            {[1, 2, 3].map((n) => (
              <Star
                key={n}
                className={`w-6 h-6 ${
                  n <= summary.stars
                    ? 'text-[#f5be58] fill-[#f5be58]'
                    : 'text-[#394b66]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Round Breakdown Strip (clean tabular numbers, no pill boxes) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-b border-[#f4e4c9]/12 font-mono tabular-nums">
          <div>
            <div className="text-[11px] font-sans text-[#9db4cd]">Snow Cleared</div>
            <div className={`text-lg font-bold ${summary.passed ? 'text-[#6ee7b7]' : 'text-[#e58b73]'}`}>
              {summary.clearedPercent.toFixed(1)}%
            </div>
          </div>
          <div>
            <div className="text-[11px] font-sans text-[#9db4cd]">Max Drift Combo</div>
            <div className="text-lg font-bold text-[#fcf8f0]">{summary.maxCombo}x</div>
          </div>
          <div>
            <div className="text-[11px] font-sans text-[#9db4cd]">Round Payout</div>
            <div className="text-lg font-bold text-[#f5be58]">+${summary.totalCoinsEarned}</div>
          </div>
          <div>
            <div className="text-[11px] font-sans text-[#9db4cd]">Workshop Balance</div>
            <div className="flex items-center gap-1.5 text-lg font-bold text-[#f5be58]">
              <Coins className="w-4 h-4" />
              ${coins.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Upgrade Grid */}
        <div className="py-5">
          <div className="flex items-baseline justify-between mb-3.5">
            <h3 className="text-sm font-semibold text-[#e6eef8]">
              Plow Upgrades
            </h3>
            <span className="text-xs text-[#9db4cd]">
              Installed parts appear directly on your truck
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {UPGRADE_CATALOG.map((item) => {
              const level = upgrades[item.key];
              const isMaxed = level >= 3;
              const cost = isMaxed ? 0 : item.costs[level];
              const canAfford = !isMaxed && coins >= cost;

              return (
                <div
                  key={item.key}
                  className="flex flex-col justify-between p-4 rounded-xl bg-[#1f2d42] border border-[#f4e4c9]/12"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2">
                        {getUpgradeIcon(item.key)}
                        <span className="font-semibold text-sm text-[#fcf8f0]">
                          {item.name}
                        </span>
                      </div>

                      {/* 3-pip level indicator */}
                      <div className="flex items-center gap-1" aria-label={`Level ${level} of 3`}>
                        {[0, 1, 2].map((pip) => (
                          <span
                            key={pip}
                            className={`w-2.5 h-1.5 rounded-sm ${
                              pip < level ? 'bg-[#f5be58]' : 'bg-[#364964]'
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    <p className="text-xs text-[#b5c7dc] leading-relaxed mb-3">
                      {item.tagline}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#f4e4c9]/10">
                    <div className="text-xs font-mono tabular-nums text-[#c8d8ea]">
                      <span className="text-[#8ea6c0] font-sans mr-1.5">{item.statLabel}:</span>
                      <span className="text-[#fcf8f0] font-semibold">{item.statValues[level]}</span>
                      {!isMaxed && (
                        <span className="text-[#6ee7b7]"> → {item.statValues[level + 1]}</span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onBuyUpgrade(item.key)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-semibold tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                        isMaxed
                          ? 'bg-[#25364e] text-[#8ba2bc] cursor-default'
                          : canAfford
                          ? 'bg-[#f5be58] hover:bg-[#f8cd7b] text-[#17202e] cursor-pointer'
                          : 'bg-[#25364e] text-[#7c92ad] cursor-not-allowed'
                      }`}
                    >
                      {isMaxed ? 'Maxed' : `$${cost}`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#f4e4c9]/12">
          {summary.passed ? (
            <button
              type="button"
              onClick={onReplayRound}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#223148] hover:bg-[#2b3e5b] text-[#e7eff8] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Replay Block {summary.round}
            </button>
          ) : (
            <span className="text-xs text-[#9db4cd]">
              Equip upgrades and head back out
            </span>
          )}

          <button
            type="button"
            onClick={onNextRound}
            className="flex items-center gap-2 px-6 py-3 rounded-xl bg-[#f5be58] hover:bg-[#f8cc76] text-[#17202e] text-sm sm:text-base font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>
              {summary.passed
                ? `Next Block (${summary.round + 1})`
                : `Retry Block ${summary.round}`}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
