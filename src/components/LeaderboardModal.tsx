import { useState } from 'react';
import { Trophy, X, Trash2 } from 'lucide-react';
import type { GameId, LeaderboardEntry } from '../types';
import { GAMES, getGameMeta } from '../game/rules';

interface LeaderboardModalProps {
  entries: LeaderboardEntry[];
  initialFilter?: 'all' | GameId;
  onClose: () => void;
  onClear: () => void;
}

export function LeaderboardModal({
  entries,
  initialFilter = 'all',
  onClose,
  onClear,
}: LeaderboardModalProps) {
  const [filter, setFilter] = useState<'all' | GameId>(initialFilter);
  const [confirmClear, setConfirmClear] = useState(false);

  const visible = (
    filter === 'all' ? entries : entries.filter((entry) => entry.gameId === filter)
  )
    .slice()
    .sort((a, b) => b.score - a.score || b.createdAt - a.createdAt)
    .slice(0, 15);

  const tabs: Array<{ id: 'all' | GameId; label: string }> = [
    { id: 'all', label: 'All Games' },
    ...GAMES.map((g) => ({ id: g.id, label: g.shortTitle })),
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#04060E]/80"
      role="dialog"
      aria-modal="true"
      aria-label="High-Score Leaderboard"
    >
      <div className="animate-modal-enter w-full max-w-2xl max-h-[86vh] flex flex-col rounded-2xl bg-[#0F152B] border border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-5 border-b border-white/10">
          <div className="flex items-center gap-3">
            <Trophy className="w-6 h-6 text-[#FBBF24]" />
            <div>
              <h2 className="font-display text-2xl font-extrabold text-[#F4F7FF]">
                High Scores
              </h2>
              <p className="text-xs text-[#8E9BBF]">Saved locally on this device</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/12 text-[#DCE4F9] inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter segmented tabs */}
        <div className="px-6 pt-4 pb-3 flex items-center gap-1.5 overflow-x-auto border-b border-white/5">
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#22D3EE] text-[#05101F]'
                    : 'bg-white/5 text-[#A7B4D6] hover:text-white hover:bg-white/10'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Score rows */}
        <div className="flex-1 overflow-y-auto arcade-scroll px-6 py-4">
          {visible.length === 0 ? (
            <div className="py-12 text-center">
              <p className="font-display text-lg font-bold text-[#DCE4F9]">
                No scores recorded yet
              </p>
              <p className="mt-1.5 text-sm text-[#8E9BBF]">
                Finish a run in any mini-game to claim the top spot.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/8">
              {visible.map((entry, index) => {
                const meta = getGameMeta(entry.gameId);
                const rankColor =
                  index === 0
                    ? '#FBBF24'
                    : index === 1
                    ? '#CBD5E1'
                    : index === 2
                    ? '#FB923C'
                    : '#7A89B0';
                return (
                  <div
                    key={entry.id}
                    className="py-3 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span
                        className="font-mono-num text-sm font-bold w-6 text-center shrink-0"
                        style={{ color: rankColor }}
                      >
                        #{index + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-[#F4F7FF] truncate">
                          {entry.nickname}
                        </p>
                        <p className="text-xs text-[#8E9BBF] truncate">
                          <span style={{ color: meta.accentHex }}>{meta.shortTitle}</span>
                          <span className="mx-1.5 text-white/25" aria-hidden="true">·</span>
                          <span>{entry.metricLabel}</span>
                          <span className="mx-1.5 text-white/25" aria-hidden="true">·</span>
                          <span>Lvl {entry.level}</span>
                        </p>
                      </div>
                    </div>

                    <div className="font-mono-num text-lg font-bold text-[#F4F7FF] shrink-0">
                      {entry.score.toLocaleString()}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-white/10 flex items-center justify-between gap-3">
          {entries.length > 0 ? (
            confirmClear ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#FB7185]">Clear all saved scores?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClear();
                    setConfirmClear(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#FB7185] text-[#1A050A] text-xs font-bold cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-1.5 rounded-lg bg-white/10 text-[#DCE4F9] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8E9BBF] hover:text-[#FB7185] transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Reset Board</span>
              </button>
            )
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className="h-10 px-5 rounded-xl bg-white/10 hover:bg-white/18 text-[#F4F7FF] text-sm font-semibold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
