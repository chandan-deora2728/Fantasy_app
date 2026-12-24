import { useCallback, useEffect, useRef, useState } from 'react';
import { Heart, Flame } from 'lucide-react';
import type { GamePhase, GameResultPayload, NinjaQuestion } from '../../types';
import {
  calculateNinjaAnswerScore,
  generateNinjaQuestion,
} from '../../game/rules';
import { soundEngine } from '../../audio/soundEngine';
import { AnimatedScore } from '../AnimatedScore';

const QUESTION_SECONDS = 10;
const MAX_LIVES = 3;
const SOLVES_PER_LEVEL = 5;

interface NumberNinjaGameProps {
  phase: GamePhase;
  resetToken: number;
  onComplete: (result: GameResultPayload) => void;
  onLevelUpToast: (level: number) => void;
}

export function NumberNinjaGame({
  phase,
  resetToken,
  onComplete,
  onLevelUpToast,
}: NumberNinjaGameProps) {
  const [level, setLevel] = useState(1);
  const [question, setQuestion] = useState<NinjaQuestion>(() => generateNinjaQuestion(1));
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [solved, setSolved] = useState(0);
  const [lives, setLives] = useState(MAX_LIVES);
  const [timeLeft, setTimeLeft] = useState(QUESTION_SECONDS);
  const [feedback, setFeedback] = useState<'none' | 'correct' | 'wrong'>('none');
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);

  const timerRef = useRef<number | null>(null);
  const advanceRef = useRef<number | null>(null);
  const endedRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (advanceRef.current !== null) {
      window.clearTimeout(advanceRef.current);
      advanceRef.current = null;
    }
  }, []);

  // Reset on restart
  useEffect(() => {
    clearTimers();
    endedRef.current = false;
    setLevel(1);
    setQuestion(generateNinjaQuestion(1));
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setSolved(0);
    setLives(MAX_LIVES);
    setTimeLeft(QUESTION_SECONDS);
    setFeedback('none');
    setSelectedChoice(null);
    setLocked(false);
    return clearTimers;
  }, [resetToken, clearTimers]);

  const finishGame = useCallback(
    (finalScore: number, finalLevel: number, finalSolved: number, finalBestStreak: number) => {
      if (endedRef.current) return;
      endedRef.current = true;
      clearTimers();
      const xpEarned = Math.max(25, Math.round(finalScore * 0.22 + finalSolved * 8));
      onComplete({
        gameId: 'ninja',
        score: finalScore,
        level: finalLevel,
        metricLabel: `${finalSolved} solved`,
        victory: false,
        xpEarned,
        stats: [
          { label: 'Solved', value: `${finalSolved}` },
          { label: 'Best Streak', value: `${finalBestStreak}` },
          { label: 'Level', value: `${finalLevel}` },
        ],
      });
    },
    [clearTimers, onComplete]
  );

  const handleAnswer = useCallback(
    (choice: number | null) => {
      if (phase !== 'playing' || locked || endedRef.current) return;
      setLocked(true);
      setSelectedChoice(choice);

      const isCorrect = choice !== null && choice === question.answer;

      if (isCorrect) {
        const nextStreak = streak + 1;
        const nextBestStreak = Math.max(bestStreak, nextStreak);
        const nextSolved = solved + 1;
        const gained = calculateNinjaAnswerScore(level, nextStreak, timeLeft);
        const nextScore = score + gained;
        const nextLevel = 1 + Math.floor(nextSolved / SOLVES_PER_LEVEL);

        setStreak(nextStreak);
        setBestStreak(nextBestStreak);
        setSolved(nextSolved);
        setScore(nextScore);
        setFeedback('correct');
        soundEngine.playCorrect(nextStreak);

        if (nextLevel > level) {
          setLevel(nextLevel);
          soundEngine.playLevelUp();
          onLevelUpToast(nextLevel);
        }

        advanceRef.current = window.setTimeout(() => {
          setQuestion(generateNinjaQuestion(nextLevel));
          setTimeLeft(QUESTION_SECONDS);
          setFeedback('none');
          setSelectedChoice(null);
          setLocked(false);
        }, 360);
      } else {
        const nextLives = lives - 1;
        setStreak(0);
        setLives(nextLives);
        setFeedback('wrong');
        soundEngine.playWrong();

        advanceRef.current = window.setTimeout(() => {
          if (nextLives <= 0) {
            finishGame(score, level, solved, bestStreak);
            return;
          }
          setQuestion(generateNinjaQuestion(level));
          setTimeLeft(QUESTION_SECONDS);
          setFeedback('none');
          setSelectedChoice(null);
          setLocked(false);
        }, 560);
      }
    },
    [
      phase,
      locked,
      question.answer,
      streak,
      bestStreak,
      solved,
      level,
      timeLeft,
      score,
      lives,
      finishGame,
      onLevelUpToast,
    ]
  );

  // Smooth 10-second fuse countdown
  useEffect(() => {
    if (phase !== 'playing' || locked || endedRef.current) return;

    timerRef.current = window.setInterval(() => {
      setTimeLeft((prev) => {
        const next = Math.max(0, prev - 0.1);
        return next;
      });
    }, 100);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [phase, locked, question]);

  // Trigger timeout miss when fuse hits 0
  useEffect(() => {
    if (phase === 'playing' && !locked && timeLeft <= 0 && !endedRef.current) {
      handleAnswer(null);
    }
  }, [phase, locked, timeLeft, handleAnswer]);

  // Keyboard shortcuts 1–4
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase !== 'playing' || locked) return;
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx !== -1 && question.choices[idx] !== undefined) {
        e.preventDefault();
        handleAnswer(question.choices[idx]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, locked, question.choices, handleAnswer]);

  const pct = (timeLeft / QUESTION_SECONDS) * 100;

  return (
    <div className="flex flex-col h-full w-full max-w-3xl mx-auto px-4 sm:px-6 pb-6">
      {/* Perimeter HUD */}
      <div className="flex items-center justify-between gap-4 py-3 shrink-0">
        <div className="flex items-baseline gap-6 sm:gap-8">
          <div>
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Score</p>
            <AnimatedScore value={score} className="text-2xl sm:text-3xl font-bold text-[#FB923C]" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Streak</p>
            <p className="inline-flex items-center gap-1 font-mono-num text-xl sm:text-2xl font-bold text-[#FACC15]">
              {streak >= 2 && <Flame className="w-4 h-4 text-[#FB923C]" />}
              {streak}
            </p>
          </div>
          <div className="hidden sm:block">
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Level</p>
            <p className="font-mono-num text-xl font-bold text-[#DCE4F9]">{level}</p>
          </div>
        </div>

        {/* Lives */}
        <div className="flex items-center gap-1.5" aria-label={`${lives} lives remaining`}>
          {Array.from({ length: MAX_LIVES }, (_, idx) => (
            <Heart
              key={idx}
              className={`w-6 h-6 transition-transform duration-150 ${
                idx < lives
                  ? 'text-[#FB7185] fill-[#FB7185] scale-100'
                  : 'text-white/15 scale-90'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Main Question Card */}
      <div className="flex-1 flex flex-col justify-center min-h-0">
        <div
          className={`rounded-2xl bg-[#0F162E]/92 border-2 p-6 sm:p-9 text-center transition-all duration-150 ${
            feedback === 'correct'
              ? 'border-[#34D399] shadow-[0_0_40px_rgba(52,211,153,0.3)]'
              : feedback === 'wrong'
              ? 'border-[#FB7185] shadow-[0_0_40px_rgba(251,113,133,0.3)] animate-shake-soft'
              : 'border-orange-400/25 shadow-[0_18px_48px_rgba(2,6,23,0.55)]'
          }`}
        >
          {/* 10-second fuse bar */}
          <div className="flex items-center justify-between text-xs text-[#95A4CC] mb-2">
            <span>
              Level {level} · {question.tierLabel}
            </span>
            <span
              className={`font-mono-num font-bold ${
                timeLeft <= 3 ? 'text-[#FB7185]' : 'text-[#FACC15]'
              }`}
            >
              {timeLeft.toFixed(1)}s
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden mb-8">
            <div
              className="h-full rounded-full transition-all duration-100"
              style={{
                width: `${pct}%`,
                backgroundColor: timeLeft <= 3 ? '#FB7185' : '#FB923C',
              }}
            />
          </div>

          {/* Expression */}
          <p
            data-testid="ninja-expression"
            className="font-mono-num text-4xl sm:text-6xl font-bold tracking-tight text-[#F4F7FF] select-none"
          >
            {question.expression} = ?
          </p>

          <p className="mt-3 text-sm text-[#8E9BBF] min-h-[20px]">
            {feedback === 'correct'
              ? 'Sharp slice!'
              : feedback === 'wrong'
              ? selectedChoice === null
                ? `Time up! Answer was ${question.answer}`
                : `Missed! Answer was ${question.answer}`
              : `${SOLVES_PER_LEVEL - (solved % SOLVES_PER_LEVEL)} more to reach Level ${level + 1}`}
          </p>

          {/* 4 Tactile Answer Buttons */}
          <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-4">
            {question.choices.map((choice, idx) => {
              const isRight = choice === question.answer;
              const isPicked = choice === selectedChoice;
              let btnClasses =
                'bg-[#172142] hover:bg-[#1F2C57] border-white/14 hover:border-orange-400/70 text-[#F4F7FF]';

              if (feedback !== 'none') {
                if (isRight) {
                  btnClasses = 'bg-[#064E3B] border-[#34D399] text-[#ECFDF5]';
                } else if (isPicked) {
                  btnClasses = 'bg-[#4C0519] border-[#FB7185] text-[#FFE4E6]';
                } else {
                  btnClasses = 'bg-[#121933] border-white/8 text-[#64748B]';
                }
              }

              return (
                <button
                  key={`${question.expression}-${choice}-${idx}`}
                  type="button"
                  data-testid="ninja-choice"
                  disabled={locked}
                  onClick={() => handleAnswer(choice)}
                  className={`relative h-16 sm:h-20 rounded-xl border-2 font-mono-num text-2xl sm:text-3xl font-bold transition-all duration-150 active:scale-[0.97] cursor-pointer disabled:cursor-default ${btnClasses}`}
                >
                  <span className="absolute top-2 left-3 text-[11px] font-medium text-[#7D8CB3]">
                    {idx + 1}
                  </span>
                  {choice}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
