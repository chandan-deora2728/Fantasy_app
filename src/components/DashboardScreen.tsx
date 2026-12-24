import { useState } from 'react';
import { Trophy, Volume2, VolumeX, Play, Pencil, Check } from 'lucide-react';
import type { GameId, PlayerProgress } from '../types';
import { GAMES, computePlayerLevel, sanitizeNickname } from '../game/rules';
import { BrainRushLogo, GameEmblem } from './GameIcons';

interface DashboardScreenProps {
  progress: PlayerProgress;
  leaderboardCount: number;
  onSelectGame: (gameId: GameId) => void;
  onOpenLeaderboard: () => void;
  onToggleMute: () => void;
  onUpdateNickname: (nickname: string) => void;
}

export function DashboardScreen({
  progress,
  leaderboardCount,
  onSelectGame,
  onOpenLeaderboard,
  onToggleMute,
  onUpdateNickname,
}: DashboardScreenProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(progress.nickname);

  const lvl = computePlayerLevel(progress.totalXp);

  const commitName = () => {
    onUpdateNickname(sanitizeNickname(draftName));
    setEditingName(false);
  };

  return (
    <div className="relative z-10 flex flex-col h-full w-full max-w-6xl mx-auto px-5 py-5 sm:px-8 sm:py-7 overflow-y-auto arcade-scroll">
      {/* Compact Game Shell perimeter bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 shrink-0">
        <BrainRushLogo compact />

        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={(e) => {
              onOpenLeaderboard();
              e.currentTarget.blur();
            }}
            className="h-11 px-4 rounded-xl bg-[#0F152B]/85 border border-white/12 text-[#E5ECFF] hover:border-amber-400/55 hover:text-white inline-flex items-center gap-2 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trophy className="w-4 h-4 text-[#FBBF24]" />
            <span>Leaderboard</span>
            {leaderboardCount > 0 && (
              <span className="font-mono-num text-xs text-[#9AA9D0]">
                ({leaderboardCount})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={(e) => {
              onToggleMute();
              e.currentTarget.blur();
            }}
            aria-label={progress.muted ? 'Unmute sound effects' : 'Mute sound effects'}
            className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[#0F152B]/85 border border-white/12 text-[#DCE4F9] hover:border-cyan-400/55 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            {progress.muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Player Profile & Level Strip */}
      <section className="mt-6 sm:mt-8 flex flex-col md:flex-row md:items-end justify-between gap-5 pb-5 border-b border-white/10 shrink-0">
        <div>
          <div className="flex items-center gap-2.5">
            {editingName ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitName();
                }}
                className="flex items-center gap-2"
              >
                <label htmlFor="edit-nickname" className="sr-only">
                  Edit nickname
                </label>
                <input
                  id="edit-nickname"
                  type="text"
                  maxLength={18}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  autoFocus
                  className="h-10 px-3 rounded-lg bg-[#0E1428] border border-cyan-400 text-[#F4F7FF] text-lg font-display font-bold w-48"
                />
                <button
                  type="submit"
                  aria-label="Save nickname"
                  className="h-10 w-10 rounded-lg bg-[#22D3EE] text-[#05101F] inline-flex items-center justify-center cursor-pointer"
                >
                  <Check className="w-5 h-5" />
                </button>
              </form>
            ) : (
              <>
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#F4F7FF]">
                  Choose Your Rush
                </h1>
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(progress.nickname);
                    setEditingName(true);
                  }}
                  aria-label="Edit player nickname"
                  className="mt-1 inline-flex items-center gap-1.5 text-sm text-[#8E9BBF] hover:text-cyan-300 transition-colors cursor-pointer"
                >
                  <span>{sanitizeNickname(progress.nickname)}</span>
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
          <p className="mt-1.5 text-sm text-[#95A4CC]">
            <span>Level {lvl.level}</span>
            <span className="mx-2 text-white/25" aria-hidden="true">·</span>
            <span className="font-mono-num">{progress.totalXp.toLocaleString()} XP</span>
            <span className="mx-2 text-white/25" aria-hidden="true">·</span>
            <span>
              <span className="font-mono-num">{progress.gamesPlayed}</span> played
            </span>
          </p>
        </div>

        {/* XP progress bar */}
        <div className="w-full md:w-72 shrink-0">
          <div className="flex items-center justify-between text-xs text-[#9AA9D0] mb-1.5">
            <span>Level {lvl.level} Progress</span>
            <span className="font-mono-num">
              {lvl.currentXp}/{lvl.neededXp} XP
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${Math.max(4, lvl.progressPct)}%`,
                background: 'linear-gradient(90deg, #22D3EE 0%, #A78BFA 55%, #E879F9 100%)',
                boxShadow: '0 0 12px rgba(34,211,238,0.55)',
              }}
            />
          </div>
        </div>
      </section>

      {/* 4 Mini-Game Selection Grid */}
      <main className="mt-6 sm:mt-8 grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 flex-1 content-start pb-6">
        {GAMES.map((game) => {
          const best = progress.bestScores[game.id] ?? 0;
          const highestLvl = progress.highestLevel[game.id] ?? 1;

          return (
            <button
              key={game.id}
              type="button"
              onClick={() => onSelectGame(game.id)}
              className="arcade-card group relative text-left flex flex-col justify-between p-5 sm:p-6 rounded-2xl bg-[#10162E]/90 border border-white/12 hover:border-white/30 overflow-hidden cursor-pointer min-h-[205px]"
              style={{
                boxShadow: `0 12px 32px rgba(2, 6, 23, 0.48)`,
              }}
            >
              {/* Lightweight radial corner glow bloom (zero GPU blur filter) */}
              <div
                className="pointer-events-none absolute inset-0 opacity-20 group-hover:opacity-35 transition-opacity duration-200"
                style={{
                  background: `radial-gradient(circle at 92% 12%, ${game.accentHex} 0%, transparent 48%)`,
                }}
                aria-hidden="true"
              />

              <div className="relative flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <h2 className="font-display text-2xl font-extrabold text-[#F4F7FF] tracking-tight">
                    {game.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#A3B1D6]">
                    {game.tagline}
                  </p>
                </div>
                <div className="shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3">
                  <GameEmblem gameId={game.id} className="w-16 h-16 sm:w-[72px] sm:h-[72px]" />
                </div>
              </div>

              <div className="relative mt-6 pt-4 border-t border-white/10 flex items-center justify-between gap-4">
                <div className="text-xs sm:text-sm text-[#95A4CC] truncate">
                  <span>Best </span>
                  <span className="font-mono-num font-bold text-[#F4F7FF]">
                    {best > 0 ? best.toLocaleString() : '—'}
                  </span>
                  <span className="mx-2 text-white/25" aria-hidden="true">·</span>
                  <span>Lvl </span>
                  <span className="font-mono-num font-semibold text-[#DCE4F9]">
                    {highestLvl}
                  </span>
                </div>

                <span
                  className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl font-display text-sm font-extrabold text-[#060D1D] transition-transform duration-150 group-hover:scale-[1.03] shrink-0 whitespace-nowrap"
                  style={{
                    backgroundColor: game.accentHex,
                    boxShadow: `0 0 18px ${game.accentHex}55`,
                  }}
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play</span>
                </span>
              </div>
            </button>
          );
        })}
      </main>
    </div>
  );
}
