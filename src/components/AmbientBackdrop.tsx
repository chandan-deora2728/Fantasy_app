import { useEffect, useRef, useState } from 'react';

const BACKDROP_URL = '/src/assets/images/brain_rush_backdrop_1798125992931.jpg';

interface AmbientParticle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  color: string;
  alpha: number;
}

const COLORS = ['#22D3EE', '#E879F9', '#34D399', '#FB923C', '#A78BFA'];

export function AmbientBackdrop({ showImage = true }: { showImage?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const pool: AmbientParticle[] = Array.from({ length: 38 }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.2 + Math.random() * 2.4,
      vx: (Math.random() - 0.5) * 14,
      vy: -(6 + Math.random() * 14),
      color: COLORS[i % COLORS.length],
      alpha: 0.16 + Math.random() * 0.32,
    }));

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < pool.length; i += 1) {
        const p = pool[i];
        if (!prefersReduced) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.y < -12) {
            p.y = height + 12;
            p.x = Math.random() * width;
          }
          if (p.x < -12) p.x = width + 12;
          if (p.x > width + 12) p.x = -12;
        }
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (!prefersReduced) {
        rafId = requestAnimationFrame(frame);
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[#070914]">
      {showImage && !imgFailed ? (
        <img
          src={BACKDROP_URL}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover object-bottom opacity-85"
        />
      ) : (
        <div
          className="w-full h-full"
          style={{
            background:
              'radial-gradient(circle at 20% 20%, rgba(34,211,238,0.14), transparent 45%), radial-gradient(circle at 80% 25%, rgba(232,121,249,0.12), transparent 45%), #070914',
          }}
        />
      )}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 30%, rgba(7,9,20,0.22) 0%, rgba(7,9,20,0.72) 78%, rgba(7,9,20,0.92) 100%)',
        }}
      />
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
}
