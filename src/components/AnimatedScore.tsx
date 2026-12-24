import { useEffect, useRef, useState } from 'react';

export function AnimatedScore({
  value,
  className = '',
}: {
  value: number;
  className?: string;
}) {
  const [display, setDisplay] = useState(value);
  const [popping, setPopping] = useState(false);
  const prevRef = useRef(value);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const startVal = prevRef.current;
    const targetVal = value;
    if (startVal === targetVal) return;

    if (targetVal > startVal) {
      setPopping(true);
    }

    const startTime = performance.now();
    const duration = 220;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(startVal + (targetVal - startVal) * eased);
      setDisplay(next);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        prevRef.current = targetVal;
      }
    };

    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
    const popTimer = window.setTimeout(() => setPopping(false), 230);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.clearTimeout(popTimer);
    };
  }, [value]);

  return (
    <span className={`font-mono-num inline-block ${popping ? 'animate-score-pop' : ''} ${className}`}>
      {display.toLocaleString()}
    </span>
  );
}
