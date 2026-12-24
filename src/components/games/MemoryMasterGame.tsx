import { useCallback, useEffect, useRef, useState } from 'react';
import type { GamePhase, GameResultPayload, MemoryCard } from '../../types';
import {
  calculateMemoryClearBonus,
  calculateMemoryMatchScore,
  createMemoryDeck,
  getMemoryLevelConfig,
} from '../../game/rules';
import { soundEngine } from '../../audio/soundEngine';
import { MemorySymbolSvg } from '../GameIcons';
import { AnimatedScore } from '../AnimatedScore';

interface MemoryMasterGameProps {
  phase: GamePhase;
  level: number;
  resetToken: number;
  cumulativeScore: number;
  onScoreChange: (newTotalScore: number) => void;
  onLevelComplete: (payload: {
    level: number;
    score: number;
    moves: number;
    elapsedSec: number;
    bonus: number;
  }) => void;
  onComplete: (result: GameResultPayload) => void;
}

export function MemoryMasterGame({
  phase,
  level,
  resetToken,
  cumulativeScore,
  onScoreChange,
  onLevelComplete,
}: MemoryMasterGameProps) {
  const [deck, setDeck] = useState<MemoryCard[]>(() => createMemoryDeck(level));
  const [flippedIds, setFlippedIds] = useState<string[]>([]);
  const [moves, setMoves] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [streak, setStreak] = useState(0);
  const [locked, setLocked] = useState(false);

  const timersRef = useRef<number[]>([]);
  const config = getMemoryLevelConfig(level);
  const matchedPairs = deck.filter((c) => c.matched).length / 2;

  const clearPendingTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  // Re-deal deck on new level or restart
  useEffect(() => {
    clearPendingTimers();
    setDeck(createMemoryDeck(level));
    setFlippedIds([]);
    setMoves(0);
    setElapsedSec(0);
    setStreak(0);
    setLocked(false);
    return clearPendingTimers;
  }, [level, resetToken, clearPendingTimers]);

  // Elapsed timer stops when paused or level clear
  useEffect(() => {
    if (phase !== 'playing') return;
    const interval = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [phase]);

  const handleCardClick = (cardId: string) => {
    if (phase !== 'playing' || locked) return;
    const clicked = deck.find((c) => c.id === cardId);
    if (!clicked || clicked.flipped || clicked.matched) return;
    if (flippedIds.length >= 2) return;

    soundEngine.playFlip();
    const nextDeck = deck.map((c) => (c.id === cardId ? { ...c, flipped: true } : c));
    const nextFlipped = [...flippedIds, cardId];
    setDeck(nextDeck);
    setFlippedIds(nextFlipped);

    if (nextFlipped.length === 2) {
      setMoves((m) => m + 1);
      setLocked(true);

      const first = nextDeck.find((c) => c.id === nextFlipped[0]);
      const second = nextDeck.find((c) => c.id === nextFlipped[1]);

      if (first && second && first.pairId === second.pairId) {
        const nextStreak = streak + 1;
        setStreak(nextStreak);
        const gained = calculateMemoryMatchScore(nextStreak, level);
        const nextScore = cumulativeScore + gained;
        onScoreChange(nextScore);

        const matchTimer = window.setTimeout(() => {
          soundEngine.playMatch(nextStreak);
          const updated = nextDeck.map((c) =>
            c.pairId === first.pairId ? { ...c, matched: true, flipped: true } : c
          );
          setDeck(updated);
          setFlippedIds([]);
          setLocked(false);

          // Check if entire level is matched
          const allMatched = updated.every((c) => c.matched);
          if (allMatched) {
            const finalMoves = moves + 1;
            const bonus = calculateMemoryClearBonus(
              config.pairs,
              finalMoves,
              elapsedSec,
              level
            );
            onScoreChange(nextScore + bonus);
            soundEngine.playLevelUp();
            onLevelComplete({
              level,
              score: nextScore + bonus,
              moves: finalMoves,
              elapsedSec,
              bonus,
            });
          }
        }, 280);
        timersRef.current.push(matchTimer);
      } else {
        setStreak(0);
        const mismatchTimer = window.setTimeout(() => {
          soundEngine.playMismatch();
          setDeck((curr) =>
            curr.map((c) =>
              nextFlipped.includes(c.id) ? { ...c, flipped: false } : c
            )
          );
          setFlippedIds([]);
          setLocked(false);
        }, 680);
        timersRef.current.push(mismatchTimer);
      }
    }
  };

  const formatTime = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const s = sec % 60;
    return `${mins}:${s.toString().padStart(2, '0')}`;
  };

  const gridColsClass =
    config.cols === 6
      ? 'grid-cols-4 sm:grid-cols-6'
      : config.cols === 5
      ? 'grid-cols-4 sm:grid-cols-5'
      : 'grid-cols-4';

  return (
    <div className="flex flex-col h-full w-full max-w-4xl mx-auto px-4 sm:px-6 pb-5">
      {/* Perimeter HUD */}
      <div className="flex items-center justify-between gap-4 py-3 shrink-0">
        <div className="flex items-baseline gap-5 sm:gap-8">
          <div>
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Score</p>
            <AnimatedScore value={cumulativeScore} className="text-2xl sm:text-3xl font-bold text-[#E879F9]" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Moves</p>
            <p className="font-mono-num text-xl sm:text-2xl font-bold text-[#F4F7FF]">{moves}</p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Pairs</p>
            <p className="font-mono-num text-xl sm:text-2xl font-bold text-[#DCE4F9]">
              {matchedPairs}/{config.pairs}
            </p>
          </div>
        </div>

        <div className="flex items-baseline gap-5 sm:gap-7">
          <div className="text-right">
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Level</p>
            <p className="font-mono-num text-xl sm:text-2xl font-bold text-[#DCE4F9]">{level}</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Time</p>
            <p className="font-mono-num text-xl sm:text-2xl font-bold text-[#F4F7FF]">
              {formatTime(elapsedSec)}
            </p>
          </div>
        </div>
      </div>

      {/* Card Board Arena */}
      <div className="flex-1 flex items-center justify-center min-h-0">
        <div className={`grid ${gridColsClass} gap-2.5 sm:gap-3.5 w-full max-w-3xl`}>
          {deck.map((card, idx) => {
            const revealed = card.flipped || card.matched;
            return (
              <button
                key={card.id}
                type="button"
                data-testid="memory-card"
                onClick={() => handleCardClick(card.id)}
                disabled={card.matched}
                aria-label={
                  revealed
                    ? `Card ${idx + 1}: ${card.symbol}${card.matched ? ', matched' : ''}`
                    : `Flip card ${idx + 1}`
                }
                className="perspective-1000 relative aspect-[4/5] sm:aspect-square min-h-[68px] cursor-pointer focus-visible:rounded-2xl disabled:cursor-default"
              >
                <div
                  className={`preserve-3d relative w-full h-full transition-transform duration-300 ease-out ${
                    revealed ? 'rotate-y-180' : ''
                  }`}
                >
                  {/* Card Back */}
                  <div className="backface-hidden absolute inset-0 rounded-xl sm:rounded-2xl bg-[#131A38] border border-violet-400/25 hover:border-fuchsia-400/60 hover:bg-[#192247] flex items-center justify-center shadow-[0_8px_20px_rgba(2,6,23,0.45)] transition-colors">
                    <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg border border-fuchsia-400/35 rotate-45 flex items-center justify-center bg-fuchsia-500/10">
                      <span className="-rotate-45 font-display text-sm sm:text-base font-extrabold text-fuchsia-300">
                        ?
                      </span>
                    </div>
                  </div>

                  {/* Card Front */}
                  <div
                    className={`backface-hidden rotate-y-180 absolute inset-0 rounded-xl sm:rounded-2xl flex items-center justify-center border-2 transition-all ${
                      card.matched
                        ? 'bg-[#17213E] scale-[0.97] opacity-90'
                        : 'bg-[#1A163A]'
                    }`}
                    style={{
                      borderColor: card.matched ? '#34D399' : card.color,
                      boxShadow: card.matched
                        ? '0 0 18px rgba(52,211,153,0.3)'
                        : `0 0 22px ${card.color}40`,
                    }}
                  >
                    <MemorySymbolSvg
                      symbol={card.symbol}
                      color={card.color}
                      className="w-9 h-9 sm:w-12 sm:h-12"
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
