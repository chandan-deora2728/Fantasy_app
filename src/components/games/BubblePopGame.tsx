import { useCallback, useEffect, useRef, useState } from 'react';
import type { GamePhase, GameResultPayload } from '../../types';
import { calculateBubblePoints, getBubbleDifficulty } from '../../game/rules';
import { soundEngine } from '../../audio/soundEngine';
import { AnimatedScore } from '../AnimatedScore';

interface Bubble {
  active: boolean;
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  maxRadius: number;
  radius: number;
  age: number;
  lifetime: number;
  isGolden: boolean;
  huePrimary: string;
  hueDark: string;
  glow: string;
  wobblePhase: number;
}

interface PopParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  age: number;
  life: number;
}

interface ShockRing {
  active: boolean;
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  age: number;
  life: number;
}

interface FloatText {
  active: boolean;
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  life: number;
}

const ROUND_DURATION = 30;
const BUBBLE_PALETTES = [
  { primary: '#22D3EE', dark: '#0369A1', glow: 'rgba(34,211,238,0.45)' },
  { primary: '#E879F9', dark: '#7E22CE', glow: 'rgba(232,121,249,0.45)' },
  { primary: '#34D399', dark: '#047857', glow: 'rgba(52,211,153,0.45)' },
  { primary: '#FB7185', dark: '#BE123C', glow: 'rgba(251,113,133,0.45)' },
  { primary: '#60A5FA', dark: '#1D4ED8', glow: 'rgba(96,165,250,0.45)' },
];

interface BubblePopGameProps {
  phase: GamePhase;
  resetToken: number;
  onComplete: (result: GameResultPayload) => void;
  onLevelUpToast: (level: number) => void;
}

export function BubblePopGame({
  phase,
  resetToken,
  onComplete,
  onLevelUpToast,
}: BubblePopGameProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(ROUND_DURATION);
  const [combo, setCombo] = useState(0);
  const [level, setLevel] = useState(1);
  const [popped, setPopped] = useState(0);
  const [goldenPopped, setGoldenPopped] = useState(0);

  const phaseRef = useRef(phase);
  const onCompleteRef = useRef(onComplete);
  const onLevelUpRef = useRef(onLevelUpToast);

  phaseRef.current = phase;
  onCompleteRef.current = onComplete;
  onLevelUpRef.current = onLevelUpToast;

  const simRef = useRef({
    score: 0,
    elapsed: 0,
    spawnTimer: 0,
    combo: 0,
    maxCombo: 0,
    popped: 0,
    goldenPopped: 0,
    clicks: 0,
    level: 1,
    nextId: 1,
    shake: 0,
    ended: false,
    width: 800,
    height: 520,
    bubbles: [] as Bubble[],
    particles: [] as PopParticle[],
    rings: [] as ShockRing[],
    floats: [] as FloatText[],
  });

  // Pre-allocate object pools once
  const initPools = useCallback(() => {
    const s = simRef.current;
    s.bubbles = Array.from({ length: 24 }, () => ({
      active: false,
      id: 0,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      maxRadius: 34,
      radius: 10,
      age: 0,
      lifetime: 2.5,
      isGolden: false,
      huePrimary: '#22D3EE',
      hueDark: '#0369A1',
      glow: 'rgba(34,211,238,0.45)',
      wobblePhase: 0,
    }));
    s.particles = Array.from({ length: 160 }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      r: 3,
      color: '#22D3EE',
      age: 0,
      life: 0.5,
    }));
    s.rings = Array.from({ length: 20 }, () => ({
      active: false,
      x: 0,
      y: 0,
      r: 10,
      maxR: 60,
      color: '#22D3EE',
      age: 0,
      life: 0.35,
    }));
    s.floats = Array.from({ length: 24 }, () => ({
      active: false,
      x: 0,
      y: 0,
      text: '+10',
      color: '#F4F7FF',
      age: 0,
      life: 0.65,
    }));
  }, []);

  const spawnBurst = useCallback((x: number, y: number, color: string, count: number, maxR: number) => {
    const s = simRef.current;
    let spawned = 0;
    for (let i = 0; i < s.particles.length && spawned < count; i += 1) {
      const p = s.particles[i];
      if (!p.active) {
        const angle = (Math.PI * 2 * spawned) / count + (Math.random() - 0.5) * 0.4;
        const speed = 90 + Math.random() * 210;
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed;
        p.r = 2.5 + Math.random() * 4.5;
        p.color = color;
        p.age = 0;
        p.life = 0.35 + Math.random() * 0.25;
        spawned += 1;
      }
    }

    for (let i = 0; i < s.rings.length; i += 1) {
      const ring = s.rings[i];
      if (!ring.active) {
        ring.active = true;
        ring.x = x;
        ring.y = y;
        ring.r = maxR * 0.45;
        ring.maxR = maxR * 1.9;
        ring.color = color;
        ring.age = 0;
        ring.life = 0.32;
        break;
      }
    }
  }, []);

  const spawnFloat = useCallback((x: number, y: number, text: string, color: string) => {
    const s = simRef.current;
    for (let i = 0; i < s.floats.length; i += 1) {
      const f = s.floats[i];
      if (!f.active) {
        f.active = true;
        f.x = x;
        f.y = y;
        f.text = text;
        f.color = color;
        f.age = 0;
        f.life = 0.7;
        break;
      }
    }
  }, []);

  const spawnBubble = useCallback(() => {
    const s = simRef.current;
    const diff = getBubbleDifficulty(s.elapsed);
    const activeCount = s.bubbles.reduce((acc, b) => acc + (b.active ? 1 : 0), 0);
    if (activeCount >= diff.maxActive) return;

    const slot = s.bubbles.find((b) => !b.active);
    if (!slot) return;

    const isGolden = Math.random() < diff.goldenChance;
    const baseMin = Math.max(26, Math.min(34, s.width * 0.04));
    const maxRadius = isGolden
      ? baseMin * 0.96
      : baseMin + Math.random() * 18;
    const pad = maxRadius + 18;
    const x = pad + Math.random() * Math.max(40, s.width - pad * 2);
    const y = pad + Math.random() * Math.max(40, s.height - pad * 2);
    const palette = BUBBLE_PALETTES[Math.floor(Math.random() * BUBBLE_PALETTES.length)];

    slot.active = true;
    slot.id = s.nextId++;
    slot.x = x;
    slot.y = y;
    slot.vx = (Math.random() - 0.5) * 32;
    slot.vy = -12 - Math.random() * 26;
    slot.maxRadius = maxRadius;
    slot.radius = maxRadius * 0.25;
    slot.age = 0;
    slot.lifetime = (isGolden ? 1.85 : 2.35 + Math.random() * 0.85) * diff.lifetimeScale;
    slot.isGolden = isGolden;
    slot.huePrimary = isGolden ? '#FACC15' : palette.primary;
    slot.hueDark = isGolden ? '#B45309' : palette.dark;
    slot.glow = isGolden ? 'rgba(250,204,21,0.58)' : palette.glow;
    slot.wobblePhase = Math.random() * Math.PI * 2;
  }, []);

  // Reset game state whenever resetToken changes
  useEffect(() => {
    initPools();
    const s = simRef.current;
    s.score = 0;
    s.elapsed = 0;
    s.spawnTimer = 0.05;
    s.combo = 0;
    s.maxCombo = 0;
    s.popped = 0;
    s.goldenPopped = 0;
    s.clicks = 0;
    s.level = 1;
    s.shake = 0;
    s.ended = false;

    setScore(0);
    setTimeLeft(ROUND_DURATION);
    setCombo(0);
    setLevel(1);
    setPopped(0);
    setGoldenPopped(0);

    // Seed 3 initial bubbles immediately for instant first-frame action
    for (let i = 0; i < 3; i += 1) {
      spawnBubble();
    }
  }, [resetToken, initPools, spawnBubble]);

  // Main isolated 60fps canvas loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(240, Math.floor(rect.height));
      simRef.current.width = w;
      simRef.current.height = h;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    let rafId = 0;
    let lastNow = performance.now();
    let lastHudSec = ROUND_DURATION;

    const loop = (now: number) => {
      const rawDt = (now - lastNow) / 1000;
      lastNow = now;
      const dt = Math.min(rawDt, 0.05);
      const s = simRef.current;

      if (phaseRef.current === 'playing' && !s.ended) {
        s.elapsed += dt;
        const remaining = Math.max(0, ROUND_DURATION - s.elapsed);
        const roundedSec = Math.ceil(remaining);
        if (roundedSec !== lastHudSec) {
          lastHudSec = roundedSec;
          setTimeLeft(roundedSec);
        }

        const diff = getBubbleDifficulty(s.elapsed);
        if (diff.level > s.level) {
          s.level = diff.level;
          setLevel(diff.level);
          soundEngine.playLevelUp();
          onLevelUpRef.current(diff.level);
        }

        s.spawnTimer -= dt;
        if (s.spawnTimer <= 0) {
          spawnBubble();
          s.spawnTimer = diff.spawnInterval;
        }

        if (s.shake > 0) {
          s.shake = Math.max(0, s.shake - dt * 24);
        }

        // Update bubbles
        for (let i = 0; i < s.bubbles.length; i += 1) {
          const b = s.bubbles[i];
          if (!b.active) continue;
          b.age += dt;
          if (b.age >= b.lifetime) {
            b.active = false;
            continue;
          }
          const t = b.age / b.lifetime;
          // Inflate quickly, hold, then shrink smoothly before expiring
          let scale = 1;
          if (t < 0.16) {
            scale = 0.25 + (t / 0.16) * 0.75;
          } else if (t > 0.78) {
            scale = Math.max(0.1, (1 - t) / 0.22);
          }
          b.radius = b.maxRadius * scale;
          b.x += (b.vx + Math.sin(b.age * 3.2 + b.wobblePhase) * 14) * dt;
          b.y += b.vy * dt;

          // Keep softly inside arena bounds
          if (b.x < b.maxRadius + 10) {
            b.x = b.maxRadius + 10;
            b.vx = Math.abs(b.vx);
          } else if (b.x > s.width - b.maxRadius - 10) {
            b.x = s.width - b.maxRadius - 10;
            b.vx = -Math.abs(b.vx);
          }
          if (b.y < b.maxRadius + 10) {
            b.y = b.maxRadius + 10;
            b.vy = Math.abs(b.vy) * 0.6;
          }
        }

        // Update particles
        for (let i = 0; i < s.particles.length; i += 1) {
          const p = s.particles[i];
          if (!p.active) continue;
          p.age += dt;
          if (p.age >= p.life) {
            p.active = false;
            continue;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 260 * dt;
          p.vx *= 0.96;
        }

        // Update rings
        for (let i = 0; i < s.rings.length; i += 1) {
          const ring = s.rings[i];
          if (!ring.active) continue;
          ring.age += dt;
          if (ring.age >= ring.life) {
            ring.active = false;
            continue;
          }
          const p = ring.age / ring.life;
          ring.r = ring.maxR * (0.25 + 0.75 * p);
        }

        // Update floating score texts
        for (let i = 0; i < s.floats.length; i += 1) {
          const f = s.floats[i];
          if (!f.active) continue;
          f.age += dt;
          if (f.age >= f.life) {
            f.active = false;
            continue;
          }
          f.y -= 48 * dt;
        }

        // Check round end
        if (remaining <= 0) {
          s.ended = true;
          const accuracy = s.clicks > 0 ? Math.round((s.popped / s.clicks) * 100) : 0;
          const xpEarned = Math.max(25, Math.round(s.score * 0.28 + s.popped * 3));
          onCompleteRef.current({
            gameId: 'bubble',
            score: s.score,
            level: s.level,
            metricLabel: `${s.popped} popped`,
            victory: true,
            xpEarned,
            stats: [
              { label: 'Popped', value: `${s.popped}` },
              { label: 'Golden', value: `${s.goldenPopped}` },
              { label: 'Accuracy', value: `${accuracy}%` },
            ],
          });
        }
      }

      // Render frame
      ctx.clearRect(0, 0, s.width, s.height);

      ctx.save();
      if (s.shake > 0.2) {
        const sx = (Math.random() - 0.5) * s.shake;
        const sy = (Math.random() - 0.5) * s.shake;
        ctx.translate(sx, sy);
      }

      // Subtle arena grid floor accents
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.06)';
      ctx.lineWidth = 1;
      const gridStep = 64;
      for (let x = gridStep; x < s.width; x += gridStep) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, s.height);
        ctx.stroke();
      }
      for (let y = gridStep; y < s.height; y += gridStep) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(s.width, y);
        ctx.stroke();
      }

      // Draw shock rings
      for (let i = 0; i < s.rings.length; i += 1) {
        const ring = s.rings[i];
        if (!ring.active) continue;
        const alpha = Math.max(0, 1 - ring.age / ring.life);
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
        ctx.strokeStyle = ring.color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.lineWidth = 3 * alpha;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Draw bubbles
      for (let i = 0; i < s.bubbles.length; i += 1) {
        const b = s.bubbles[i];
        if (!b.active) continue;

        const progress = b.age / b.lifetime;
        // Urgency ring showing remaining life before pop
        if (progress > 0.2) {
          ctx.beginPath();
          ctx.arc(
            b.x,
            b.y,
            b.radius + 5,
            -Math.PI / 2,
            -Math.PI / 2 + Math.PI * 2 * (1 - progress)
          );
          ctx.strokeStyle = b.isGolden ? '#FDE047' : b.huePrimary;
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = b.isGolden ? 2.8 : 2;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        // Lightweight additive glow halo (faster than shadowBlur across mobile/software renderers)
        const halo = ctx.createRadialGradient(
          b.x,
          b.y,
          b.radius * 0.65,
          b.x,
          b.y,
          b.radius * (b.isGolden ? 1.55 : 1.38)
        );
        halo.addColorStop(0, b.glow);
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius * (b.isGolden ? 1.55 : 1.38), 0, Math.PI * 2);
        ctx.fill();

        const grad = ctx.createRadialGradient(
          b.x - b.radius * 0.34,
          b.y - b.radius * 0.36,
          b.radius * 0.12,
          b.x,
          b.y,
          b.radius
        );
        grad.addColorStop(0, b.isGolden ? '#FEF9C3' : '#FFFFFF');
        grad.addColorStop(0.32, b.huePrimary);
        grad.addColorStop(1, b.hueDark);

        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();

        // Crisp rim highlight
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.strokeStyle = b.isGolden ? '#FEF08A' : 'rgba(255,255,255,0.45)';
        ctx.lineWidth = b.isGolden ? 2.2 : 1.4;
        ctx.stroke();

        // Glossy specular oval
        ctx.save();
        ctx.translate(b.x - b.radius * 0.32, b.y - b.radius * 0.34);
        ctx.rotate(-0.55);
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.beginPath();
        ctx.ellipse(0, 0, b.radius * 0.28, b.radius * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Golden star emblem
        if (b.isGolden && b.radius > 16) {
          ctx.fillStyle = '#78350F';
          ctx.font = `800 ${Math.round(b.radius * 0.62)}px Outfit, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('★', b.x, b.y + 1);
        }
      }

      // Draw pop particles
      for (let i = 0; i < s.particles.length; i += 1) {
        const p = s.particles[i];
        if (!p.active) continue;
        const alpha = Math.max(0, 1 - p.age / p.life);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * alpha + 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Draw floating pop texts
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < s.floats.length; i += 1) {
        const f = s.floats[i];
        if (!f.active) continue;
        const alpha = Math.max(0, 1 - f.age / f.life);
        ctx.globalAlpha = alpha;
        ctx.font = '800 20px Outfit, sans-serif';
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
      }
      ctx.globalAlpha = 1;

      ctx.restore();
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [spawnBubble]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phaseRef.current !== 'playing') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const s = simRef.current;
    s.clicks += 1;

    // Check from largest/newest bubble first
    let hitBubble: Bubble | null = null;
    for (let i = s.bubbles.length - 1; i >= 0; i -= 1) {
      const b = s.bubbles[i];
      if (!b.active) continue;
      const dx = px - b.x;
      const dy = py - b.y;
      const hitRadius = b.radius + 10; // generous arcade hit forgiveness
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        hitBubble = b;
        break;
      }
    }

    if (hitBubble) {
      hitBubble.active = false;
      const ratio = hitBubble.maxRadius / 50;
      const pts = calculateBubblePoints({
        isGolden: hitBubble.isGolden,
        combo: s.combo,
        radiusRatio: ratio,
      });

      s.combo += 1;
      s.maxCombo = Math.max(s.maxCombo, s.combo);
      s.popped += 1;
      if (hitBubble.isGolden) s.goldenPopped += 1;
      s.score += pts;
      s.shake = hitBubble.isGolden ? 10 : 4;

      soundEngine.playBubblePop(s.combo, hitBubble.isGolden);
      spawnBurst(
        hitBubble.x,
        hitBubble.y,
        hitBubble.isGolden ? '#FACC15' : hitBubble.huePrimary,
        hitBubble.isGolden ? 20 : 12,
        hitBubble.maxRadius
      );
      spawnFloat(
        hitBubble.x,
        hitBubble.y,
        hitBubble.isGolden ? `+${pts} GOLD!` : `+${pts}`,
        hitBubble.isGolden ? '#FDE047' : '#F4F7FF'
      );

      setScore(s.score);
      setCombo(s.combo);
      setPopped(s.popped);
      setGoldenPopped(s.goldenPopped);
    } else {
      s.combo = 0;
      setCombo(0);
      soundEngine.playMiss();
      spawnBurst(px, py, '#64748B', 4, 14);
    }
  };

  return (
    <div className="flex flex-col h-full w-full max-w-5xl mx-auto px-4 sm:px-6 pb-4">
      {/* Compact Perimeter HUD */}
      <div className="flex items-center justify-between gap-4 py-3 shrink-0">
        <div className="flex items-baseline gap-6 sm:gap-8">
          <div>
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Score</p>
            <AnimatedScore value={score} className="text-2xl sm:text-3xl font-bold text-[#22D3EE]" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Combo</p>
            <p className="font-mono-num text-xl sm:text-2xl font-bold text-[#F4F7FF]">
              {combo}x
            </p>
          </div>
          <div className="hidden sm:block">
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Popped</p>
            <p className="font-mono-num text-xl font-bold text-[#DCE4F9]">
              {popped}
              {goldenPopped > 0 && (
                <span className="ml-1.5 text-sm text-[#FACC15]">({goldenPopped}★)</span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-baseline gap-6">
          <div className="text-right">
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Level</p>
            <p className="font-mono-num text-xl sm:text-2xl font-bold text-[#DCE4F9]">{level}</p>
          </div>
          <div className="text-right min-w-[64px]">
            <p className="text-[11px] font-medium text-[#8E9BBF] uppercase tracking-wider">Time</p>
            <p
              className={`font-mono-num text-2xl sm:text-3xl font-bold ${
                timeLeft <= 6 ? 'text-[#FB7185]' : 'text-[#F4F7FF]'
              }`}
            >
              {timeLeft}s
            </p>
          </div>
        </div>
      </div>

      {/* Timer bar */}
      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden mb-3 shrink-0">
        <div
          className="h-full rounded-full transition-all duration-150"
          style={{
            width: `${Math.max(0, (timeLeft / ROUND_DURATION) * 100)}%`,
            backgroundColor: timeLeft <= 6 ? '#FB7185' : '#22D3EE',
          }}
        />
      </div>

      {/* Dedicated Playfield Arena */}
      <div
        ref={containerRef}
        className="relative flex-1 min-h-[340px] rounded-2xl bg-[#0A1023]/90 border border-cyan-400/20 overflow-hidden shadow-[inset_0_0_60px_rgba(34,211,238,0.06)]"
      >
        <canvas
          ref={canvasRef}
          data-testid="bubble-canvas"
          onPointerDown={handlePointerDown}
          className="w-full h-full block cursor-crosshair touch-none"
          aria-label="Bubble Pop Challenge arena. Tap colorful and golden bubbles before they disappear."
        />
      </div>
    </div>
  );
}
