import { Play, RotateCcw, LayoutGrid, Trophy, Sparkles } from 'lucide-react';
import type { EndStat, GamePhase } from '../types';

interface GameStatusModalProps {
  phase: GamePhase;
  gameTitle: string;
  accentHex: string;
  score: number;
  bestScore: number;
  isNewRecord?: boolean;
  level?: number;
  stats?: EndStat[];
  xpEarned?: number;
  victory?: boolean;
  onResume?: () => void;
  onNextLevel?: () => void;
  onRestart: () => void;
  onExit: () => void;
}

export function GameStatusModal({
  phase,
  gameTitle,
  accentHex,
  score,
  bestScore,
  isNewRecord = false,
  level = 1,
  stats = [],
  xpEarned = 0,
  victory = false,
  onResume,
  onNextLevel,
  onRestart,
  onExit,
}: GameStatusModalProps) {
  if (phase === 'playing') return null;

  const isPause = phase === 'paused';
  const isLevelClear = phase === 'level_clear';

  const heading = isPause
    ? 'Paused'
    : isLevelClear
    ? `Level ${level} Clear!`
    : victory
    ? 'Run Complete!'
    : 'Game Over';

  const subtitle = isPause
    ? `${gameTitle} · Take a breather`
    : isLevelClear
    ? `Awesome focus! Ready for Level ${level + 1}?`
    : isNewRecord
    ? 'New personal best saved to your leaderboard.'
    : `${gameTitle} · Final summary`;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#04060E]/75"
      role="dialog"
      aria-modal="true"
      aria-label={heading}
    >
      <div className="animate-modal-enter w-full max-w-md rounded-2xl bg-[#0F152B] border border-white/15 p-6 sm:p-7 shadow-[0_24px_64px_rgba(0,0,0,0.7)] text-center">
        {isNewRecord && !isPause && (
          <div className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-[#FBBF24] mb-2">
            <Trophy className="w-4 h-4" />
            <span>New Personal Best</span>
          </div>
        )}

        {isLevelClear && (
          <div
            className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide mb-2"
            style={{ color: accentHex }}
          >
            <Sparkles className="w-4 h-4" />
            <span>Level Completed</span>
          </div>
        )}

        <h2 className="font-display text-3xl font-extrabold text-[#F4F7FF] tracking-tight">
          {heading}
        </h2>
        <p className="mt-1.5 text-sm text-[#95A4CC]">{subtitle}</p>

        {!isPause && (
          <div className="mt-6">
            <div className="py-4 px-5 rounded-xl bg-[#090E1E] border border-white/10">
              <p className="text-xs font-medium text-[#8E9BBF]">Score</p>
              <p
                className="font-mono-num text-4xl font-bold mt-0.5"
                style={{ color: accentHex }}
              >
                {score.toLocaleString()}
              </p>
              <p className="mt-1.5 text-xs text-[#8E9BBF]">
                Best <span className="font-mono-num text-[#DCE4F9] font-semibold">{Math.max(bestScore, score).toLocaleString()}</span>
                {xpEarned > 0 && (
                  <>
                    <span className="mx-2 text-white/25" aria-hidden="true">·</span>
                    <span className="text-[#34D399] font-semibold">+{xpEarned} XP</span>
                  </>
                )}
              </p>
            </div>

            {stats.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2">
                {stats.slice(0, 3).map((stat) => (
                  <div
                    key={stat.label}
                    className="py-3 px-2 rounded-xl bg-white/[0.04] border border-white/8"
                  >
                    <p className="text-[11px] text-[#8E9BBF] truncate">{stat.label}</p>
                    <p className="font-mono-num text-sm sm:text-base font-bold text-[#F4F7FF] mt-0.5 truncate">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5">
          {isPause && onResume && (
            <button
              type="button"
              onClick={onResume}
              className="h-12 w-full rounded-xl font-display font-extrabold text-[#05101F] inline-flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer"
              style={{
                backgroundColor: accentHex,
                boxShadow: `0 0 24px ${accentHex}44`,
              }}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Resume</span>
            </button>
          )}

          {isLevelClear && onNextLevel && (
            <button
              type="button"
              onClick={onNextLevel}
              data-start="true"
              className="h-12 w-full rounded-xl font-display font-extrabold text-[#05101F] inline-flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer"
              style={{
                backgroundColor: accentHex,
                boxShadow: `0 0 24px ${accentHex}44`,
              }}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Next Level</span>
            </button>
          )}

          {!isLevelClear && (
            <button
              type="button"
              onClick={onRestart}
              data-start={phase === 'gameover' ? 'true' : undefined}
              className={`h-12 w-full rounded-xl font-display font-extrabold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer ${
                isPause
                  ? 'bg-white/10 hover:bg-white/16 text-[#F4F7FF]'
                  : 'text-[#05101F]'
              }`}
              style={
                isPause
                  ? undefined
                  : {
                      backgroundColor: accentHex,
                      boxShadow: `0 0 24px ${accentHex}44`,
                    }
              }
            >
              <RotateCcw className="w-4 h-4" />
              <span>{isPause ? 'Restart' : 'Play Again'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            className="h-11 w-full rounded-xl bg-white/6 hover:bg-white/12 text-[#CBD5F5] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LayoutGrid className="w-4 h-4" />
            <span>Game Hub</span>
          </button>
        </div>
      </div>
    </div>
  );
}
