import { useCallback, useEffect, useRef, useState } from 'react';
import { Zap, AlertTriangle } from 'lucide-react';
import type { GamePhase, GameResultPayload } from '../../types';
import {
  calculateReflexScore,
  computeAverageMs,
  getReflexRank,
} from '../../game/rules';
import { soundEngine } from '../../audio/soundEngine';
import { AnimatedScore } from '../AnimatedScore';

type ReflexState = 'idle' | 'waiting' | 'go' | 'too_soon' | 'result';

const TOTAL_ROUNDS = 5;

interface SpeedReflexGameProps {
  phase: GamePhase;
  resetToken: number;
  onComplete: (result: GameResultPayload) => void;
}

export function SpeedReflexGame({
  phase,
  resetToken,
  onComplete,
}: SpeedReflexGameProps) {
  const [state, setState] = useState<ReflexState>('idle');
  const [samples, setSamples] = useState<number[]>([]);
  const [lastMs, setLastMs] = useState<number | null>(null);
  const [falseStarts, setFalseStarts] = useState(0);
  const [totalScore, setTotalScore] = useState(0);

  const waitTimerRef = useRef<number | null>(null);
  const goTimeRef = useRef<number>(0);
  const stateRef = useRef<ReflexState>('idle');
  stateRef.current = state;

  const clearWaitTimer = useCallback(() => {
    if (waitTimerRef.current !== null) {
      window.clearTimeout(waitTimerRef.current);
      waitTimerRef.current = null;
    }
  }, []);

  // Reset on restart
  useEffect(() => {
    clearWaitTimer();
    setState('idle');
    setSamples([]);
    setLastMs(null);
    setFalseStarts(0);
    setTotalScore(0);
    return clearWaitTimer;
  }, [resetToken, clearWaitTimer]);

  // Cancel wait timer if paused mid-wait
  useEffect(() => {
    if (phase === 'paused' && stateRef.current === 'waiting') {
      clearWaitTimer();
      setState('idle');
    }
  }, [phase, clearWaitTimer]);

  const startRound = useCallback(() => {
    clearWaitTimer();
    soundEngine.playReflexWait();
    setState('waiting');
    setLastMs(null);

    const delayMs = 1500 + Math.random() * 2900;
    waitTimerRef.current = window.setTimeout(() => {
      goTimeRef.current = performance.now();
      setState('go');
      soundEngine.playReflexGo();
    }, delayMs);
  }, [clearWaitTimer]);

  const handleTrigger = useCallback(() => {
    if (phase !== 'playing') return;

    if (stateRef.current === 'idle' || stateRef.current === 'too_soon' || stateRef.current === 'result') {
      startRound();
      return;
    }

    if (stateRef.current === 'waiting') {
      clearWaitTimer();
      setFalseStarts((f) => f + 1);
      setState('too_soon');
      soundEngine.playFalseStart();
      return;
    }

    if (stateRef.current === 'go') {
      const ms = Math.max(85, Math.round(performance.now() - goTimeRef.current));
      soundEngine.playReflexHit(ms);
      const nextSamples = [...samples, ms];
      const roundScore = calculateReflexScore(ms);
      const nextTotalScore = totalScore + roundScore;

      setLastMs(ms);
      setSamples(nextSamples);
      setTotalScore(nextTotalScore);
      setState('result');

      if (nextSamples.length >= TOTAL_ROUNDS) {
        const avgMs = computeAverageMs(nextSamples);
        const bestMs = Math.min(...nextSamples);
        const rankInfo = getReflexRank(avgMs);
        const xpEarned = Math.max(30, Math.round(nextTotalScore * 0.16));

        window.setTimeout(() => {
          onComplete({
            gameId: 'reflex',
            score: nextTotalScore,
            level: 1,
            metricLabel: `${avgMs}ms avg`,
            victory: true,
            xpEarned,
            stats: [
              { label: 'Best', value: `${bestMs}ms` },
              { label: 'Average', value: `${avgMs}ms` },
              { label: 'Rank', value: rankInfo.rank },
            ],
          });
        }, 720);
      }
    }
  }, [phase, samples, totalScore, startRound, clearWaitTimer, onComplete]);

  // Allow Space bar trigger
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && phase === 'playing') {
        e.preventDefault();
        handleTrigger();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, handleTrigger]);

  const currentRank = lastMs !== null ? getReflexRank(lastMs) : null;
  const bestSoFar = samples.length > 0 ? Math.min(...samples) : null;
  const avgSoFar = samples.length > 0 ? computeAverageMs(samples) : null;

  const arenaStyle =
    state === 'go'
      ? {
          background: 'radial-gradient(circle at 50% 45%, #10B981 0%, #047857 70%, #022C22 100%)',
          borderColor: '#6EE7B7',
          boxShadow: '0 0 60px rgba(16,185,129,0.45)',
        }
      : state === 'waiting'
      ? {
          background: 'radial-gradient(circle at 50% 45%, #E11D48 0%, #9F1239 70%, #3B0718 100%)',
          borderColor: '#FB7185',
          boxShadow: '0 0 40px rgba(225,29,72,0.32)',
        }
      : state === 'too_soon'
      ? {
          background: 'radial-gradient(circle at 50% 45%, #D97706 0%, #92400E 70%, #2D1202 100%)',
          borderColor: '#FBBF24',
          boxShadow: '0 0 36px rgba(245,158,11,0.3)',
        }
      : {
          background: 'radial-gradient(circle at 50% 40%, #131E3D 0%, #0B1126 75%, #070A16 100%)',
          borderColor: 'rgba(52,211,153,0.28)',
          boxShadow: 'inset 0 0 60px rgba(52,211,153,0.06)',
        };

  return (
    <div className="flex flex-col h-full w-full max-w-4xl mx-auto px-4 sm:px-6 pb-5">
      {/* Perimeter HUD */}
      <div className="flex items-center justify-between gap-4 py-3 shrink-0">
        <div className="flex items-baseline gap-6 sm:gap-8">
          <div>
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Score</p>
            <AnimatedScore value={totalScore} className="text-2xl sm:text-3xl font-bold text-[#34D399]" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Round</p>
            <p className="font-mono-num text-xl sm:text-2xl font-bold text-[#F4F7FF]">
              {Math.min(TOTAL_ROUNDS, samples.length + (state === 'result' ? 0 : 1))}/{TOTAL_ROUNDS}
            </p>
          </div>
        </div>

        <div className="flex items-baseline gap-6">
          <div className="text-right">
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Best</p>
            <p className="font-mono-num text-xl sm:text-2xl font-bold text-[#22D3EE]">
              {bestSoFar !== null ? `${bestSoFar}ms` : '—'}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Avg</p>
            <p className="font-mono-num text-xl sm:text-2xl font-bold text-[#DCE4F9]">
              {avgSoFar !== null ? `${avgSoFar}ms` : '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Main Interactive Color Arena */}
      <button
        type="button"
        data-testid="reflex-arena"
        onClick={handleTrigger}
        className="flex-1 min-h-[300px] w-full rounded-2xl border-2 flex flex-col items-center justify-center text-center px-6 py-8 transition-all duration-150 cursor-pointer select-none active:scale-[0.995]"
        style={arenaStyle}
      >
        {state === 'idle' && (
          <>
            <Zap className="w-16 h-16 text-[#34D399] mb-4" />
            <h2 className="font-display text-3xl sm:text-5xl font-extrabold text-[#F4F7FF] tracking-tight">
              {samples.length === 0 ? 'Test Your Reflexes' : `Round ${samples.length + 1} Ready`}
            </h2>
            <p className="mt-3 text-base sm:text-lg text-[#B5C4E8] max-w-md">
              Tap anywhere (or press Space). Wait until the screen turns green, then strike instantly.
            </p>
            <span className="mt-7 inline-flex items-center justify-center h-12 px-7 rounded-xl bg-[#34D399] text-[#031F16] font-display text-base font-extrabold shadow-[0_0_24px_rgba(52,211,153,0.45)]">
              Start Round
            </span>
          </>
        )}

        {state === 'waiting' && (
          <div className="animate-reflex-pulse">
            <h2 className="font-display text-4xl sm:text-6xl font-extrabold text-white tracking-tight">
              Wait for Green...
            </h2>
            <p className="mt-3 text-base sm:text-lg text-rose-100/90">
              Hold steady — don&apos;t click early.
            </p>
          </div>
        )}

        {state === 'go' && (
          <div>
            <Zap className="w-16 h-16 text-white mx-auto mb-3" />
            <h2 className="font-display text-5xl sm:text-7xl font-extrabold text-white tracking-tight">
              TAP NOW!
            </h2>
          </div>
        )}

        {state === 'too_soon' && (
          <>
            <AlertTriangle className="w-14 h-14 text-amber-200 mb-3" />
            <h2 className="font-display text-3xl sm:text-5xl font-extrabold text-white">
              Too Soon!
            </h2>
            <p className="mt-3 text-base text-amber-100">
              False starts: {falseStarts}. Tap to try this round again.
            </p>
          </>
        )}

        {state === 'result' && lastMs !== null && currentRank && (
          <>
            <p
              className="text-sm font-bold uppercase tracking-widest mb-1"
              style={{ color: currentRank.color }}
            >
              {currentRank.rank}
            </p>
            <p className="font-mono-num text-6xl sm:text-7xl font-bold text-[#F4F7FF]">
              {lastMs}
              <span className="text-2xl sm:text-3xl text-[#8E9BBF] ml-1">ms</span>
            </p>
            <p className="mt-2 text-sm sm:text-base text-[#A3B1D6]">
              {currentRank.description}
            </p>
            {samples.length < TOTAL_ROUNDS && (
              <span className="mt-7 inline-flex items-center justify-center h-11 px-6 rounded-xl bg-white/12 hover:bg-white/20 text-[#F4F7FF] font-display text-sm font-bold">
                Tap for Round {samples.length + 1}
              </span>
            )}
          </>
        )}
      </button>

      {/* Round Split Strip */}
      <div className="mt-4 grid grid-cols-5 gap-2 shrink-0">
        {Array.from({ length: TOTAL_ROUNDS }, (_, idx) => {
          const val = samples[idx];
          const rank = val !== undefined ? getReflexRank(val) : null;
          return (
            <div
              key={idx}
              className="py-2.5 px-2 rounded-xl bg-[#0F152B]/85 border border-white/10 text-center"
            >
              <p className="text-[10px] text-[#7D8CB3] uppercase">R{idx + 1}</p>
              <p
                className="font-mono-num text-xs sm:text-sm font-bold mt-0.5"
                style={{ color: rank ? rank.color : '#526085' }}
              >
                {val !== undefined ? `${val}ms` : '—'}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
