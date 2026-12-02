import { useId } from 'react';

import { cn } from '@/shared/lib/cn';

/**
 * Illustrated cricket banner for every auth screen — a floodlit night match, a six
 * climbing off the square over the stands. Vector, so it stays crisp
 * from a 375×170 phone strip to a 780×900 desktop panel.
 *
 * Sized like `slice` (the 800-unit art fills the hero's height) but **capped** so at least
 * stage x 100–700 stays on screen — both floodlights survive any phone; a taller hero
 * then shows more outfield instead of cropping. Anchored top, centred. The art lives in
 * the top 800 units; outfield + pitch run on to `H`. Needs the hero to be a size
 * container (`AuthHero`); without container units it falls back to plain width-fit.
 * - top ~45% — floodlights, ball in flight, stands, far stumps
 * - below    — outfield, where the wordmark / headline / scorebug sit (hero clips the rest)
 */

const W = 800;
/** Art is composed on 800×800; the stage runs on (outfield only) for tall heroes. */
/** Narrowest slice of the stage a hero may show — keeps both lamp heads (x 134–666) in with margin. */
const SAFE_W = 600;
const ART_H = 800;
const H = 2000;
const HORIZON = 372;
const TOWERS = [176, 624] as const;

/** Night sky — deep navy → stadium cobalt (no purple). */
const SKY = ['#01040a', '#07152c', '#0c274f'] as const;
/** Outfield under tungsten spill → shadow. */
const FIELD = ['#1a5c3a', '#03140c'] as const;
const HAZE = '#6aa3e8';
const WARM = '#fff4d6';

/** Deterministic PRNG — the crowd looks random but never shifts between renders. */
function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** y of the stands' top / bottom edge at x (gentle bowl curve). */
const standsTop = (x: number) => 292 + ((x - W / 2) / (W / 2)) ** 2 * 26;
const standsBottom = (x: number) => HORIZON + ((x - W / 2) / (W / 2)) ** 2 * 10;

/** Whites / cool blues dominate; sparse brand + warm phone LEDs. */
const CROWD = (() => {
  const next = rng(7);
  const colors = ['#dce8f8', '#ffffff', '#7fb6ee', '#5ac14f', '#ffd27a', '#e0705f'];
  return Array.from({ length: 380 }, () => {
    const x = next() * W;
    const top = standsTop(x) + 8;
    const bottom = standsBottom(x) - 6;
    const warm = next() > 0.82;
    return {
      x,
      y: top + next() * (bottom - top),
      r: 0.85 + next() * 1.15,
      c: warm ? '#ffd9a0' : (colors[Math.floor(next() * colors.length)] ?? '#ffffff'),
      o: 0.14 + next() * 0.42,
    };
  });
})();

/** Phone-camera flashes twinkling in the stands. */
const FLASHES = (() => {
  const next = rng(29);
  return Array.from({ length: 10 }, (_, i) => {
    const x = 40 + next() * (W - 80);
    const top = standsTop(x) + 12;
    return {
      x,
      y: top + next() * (standsBottom(x) - 10 - top),
      s: 3.5 + next() * 4.5,
      delay: `${(i * 0.47) % 3.2}s`,
      dur: `${2.4 + next() * 1.8}s`,
    };
  });
})();

/** Sparse night sky — kept clear of the brand aurora band. */
const STARS = (() => {
  const next = rng(41);
  return Array.from({ length: 36 }, () => ({
    x: next() * W,
    y: 18 + next() * 210,
    r: 0.4 + next() * 1.1,
    o: 0.25 + next() * 0.55,
  }));
})();

/** Pitch side at y — the 800-stage wedge (±16 at the crease → ±78 at y 800) carried on. */
const pitchEdge = (y: number, side: 1 | -1) =>
  W / 2 + side * (16 + ((78 - 16) * (y - (HORIZON + 16))) / (ART_H - (HORIZON + 16)));

/** Perspective mowing bands — thin near the horizon, wide at the bottom. */
const STRIPE_COUNT = 18;
const STRIPES = Array.from({ length: STRIPE_COUNT }, (_, i) => {
  const at = (k: number) => HORIZON + (H - HORIZON) * (k / STRIPE_COUNT) ** 1.75;
  return { y: at(i), h: at(i + 1) - at(i), on: i % 2 === 0 };
});

type Id = (name: string) => string;

export function AuthScene({ className }: { className?: string | undefined }) {
  const uid = useId().replace(/:/g, '');
  const id: Id = (name) => `${uid}-${name}`;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMin meet"
      aria-hidden
      focusable="false"
      className={cn('auth-scene absolute top-0 left-1/2 h-auto w-full max-w-none -translate-x-1/2', className)}
      style={{ width: `min(max(100cqw, 100cqh), ${((W / SAFE_W) * 100).toFixed(3)}cqw)` }}
    >
      <defs>
        <linearGradient id={id('sky')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={SKY[0]} />
          <stop offset="0.48" stopColor={SKY[1]} />
          <stop offset="1" stopColor={SKY[2]} />
        </linearGradient>
        <radialGradient
          id={id('field')}
          gradientUnits="userSpaceOnUse"
          cx={W / 2}
          cy={HORIZON + 21}
          r={840}
          gradientTransform={`translate(0 ${HORIZON + 21}) scale(1 ${449 / 840}) translate(0 ${-(HORIZON + 21)})`}
        >
          <stop offset="0" stopColor={FIELD[0]} />
          <stop offset="0.55" stopColor="#0a3a24" />
          <stop offset="1" stopColor={FIELD[1]} />
        </radialGradient>
        <linearGradient id={id('pitch')} gradientUnits="userSpaceOnUse" x1="0" y1={HORIZON + 16} x2="0" y2={ART_H}>
          <stop offset="0" stopColor="#d4c49a" stopOpacity="0.9" />
          <stop offset="0.45" stopColor="#a89068" stopOpacity="0.72" />
          <stop offset="1" stopColor="#5c4a32" stopOpacity="0.55" />
        </linearGradient>
        <radialGradient id={id('glow')}>
          <stop offset="0" stopColor={WARM} stopOpacity="0.95" />
          <stop offset="0.2" stopColor="#ffe9b8" stopOpacity="0.45" />
          <stop offset="0.48" stopColor={HAZE} stopOpacity="0.14" />
          <stop offset="1" stopColor={HAZE} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id('haze')} cx="0.5" cy="1" r="0.85">
          <stop offset="0" stopColor={HAZE} stopOpacity="0.38" />
          <stop offset="1" stopColor={HAZE} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('cone')} gradientUnits="userSpaceOnUse" x1="0" y1="166" x2="0" y2={HORIZON + 54}>
          <stop offset="0" stopColor={WARM} stopOpacity="0.26" />
          <stop offset="0.5" stopColor="#dbe8ff" stopOpacity="0.08" />
          <stop offset="1" stopColor={WARM} stopOpacity="0.1" />
        </linearGradient>
        <radialGradient id={id('pool')}>
          <stop offset="0" stopColor={WARM} stopOpacity="0.22" />
          <stop offset="1" stopColor={WARM} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('flare')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#9cc4ff" stopOpacity="0" />
          <stop offset="0.5" stopColor={WARM} stopOpacity="0.75" />
          <stop offset="1" stopColor="#9cc4ff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id('trail')} x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="0.55" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="1" stopColor={WARM} stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id={id('aurora')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#5ac14f" stopOpacity="0" />
          <stop offset="0.28" stopColor="#5ac14f" stopOpacity="0.45" />
          <stop offset="0.55" stopColor="#008bbf" stopOpacity="0.5" />
          <stop offset="0.78" stopColor="#0a78de" stopOpacity="0.4" />
          <stop offset="1" stopColor="#0a78de" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={id('ball')} cx="0.32" cy="0.3">
          <stop offset="0" stopColor="#ff8a7a" />
          <stop offset="0.55" stopColor="#c41e2e" />
          <stop offset="1" stopColor="#6e0a14" />
        </radialGradient>
        <radialGradient id={id('ground-spill')} cx="0.5" cy="0" r="0.7">
          <stop offset="0" stopColor={WARM} stopOpacity="0.14" />
          <stop offset="1" stopColor={WARM} stopOpacity="0" />
        </radialGradient>
        <radialGradient
          id={id('vignette')}
          gradientUnits="userSpaceOnUse"
          cx={W / 2}
          cy={ART_H * 0.28}
          r={ART_H * 0.82}
        >
          <stop offset="0.45" stopColor="#000000" stopOpacity="0" />
          <stop offset="0.78" stopColor="#000000" stopOpacity="0.28" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.62" />
        </radialGradient>
        <filter id={id('soft')} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.2" />
        </filter>
      </defs>

      {/* Sky + stars + horizon haze */}
      <rect width={W} height={HORIZON + 24} fill={`url(#${id('sky')})`} />
      {STARS.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#ffffff" opacity={s.o} />
      ))}
      <ellipse cx={W / 2} cy={HORIZON} rx={W * 0.78} ry={200} fill={`url(#${id('haze')})`} />

      {/* Brand aurora — soft green→cyan→blue wash, not a hard logo stripe */}
      <path
        d="M-60 208 Q 360 88 880 172"
        fill="none"
        stroke={`url(#${id('aurora')})`}
        strokeWidth="18"
        strokeLinecap="round"
        opacity="0.35"
        filter={`url(#${id('soft')})`}
      />
      <path
        d="M-40 222 Q 370 108 860 182"
        fill="none"
        stroke={`url(#${id('aurora')})`}
        strokeWidth="3.5"
        strokeLinecap="round"
        opacity="0.55"
      />

      <Floodlights id={id} />

      {/* Stands bowl */}
      <path
        d={`M0 ${standsTop(0)} Q ${W / 2} ${292 - 26} ${W} ${standsTop(W)} L ${W} ${standsBottom(W)} Q ${W / 2} ${HORIZON - 10} 0 ${standsBottom(0)} Z`}
        fill="#050b18"
      />
      {[0.2, 0.45, 0.7].map((t) => (
        <path
          key={t}
          d={`M0 ${standsTop(0) + (standsBottom(0) - standsTop(0)) * t} Q ${W / 2} ${266 + (HORIZON - 10 - 266) * t} ${W} ${standsTop(W) + (standsBottom(W) - standsTop(W)) * t}`}
          fill="none"
          stroke="#1a2f58"
          strokeWidth="1"
          opacity="0.65"
        />
      ))}
      {CROWD.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r={d.r} fill={d.c} opacity={d.o} />
      ))}
      {FLASHES.map((f, i) => (
        <Sparkle key={i} x={f.x} y={f.y} s={f.s} delay={f.delay} dur={f.dur} />
      ))}
      {/* Roof catching warm spill */}
      <path
        d={`M0 ${standsTop(0) - 3} Q ${W / 2} ${263} ${W} ${standsTop(W) - 3}`}
        fill="none"
        stroke={WARM}
        strokeOpacity="0.22"
        strokeWidth="2.25"
      />
      {/* Soft atmosphere over the bowl */}
      <ellipse cx={W / 2} cy={HORIZON - 8} rx={W * 0.55} ry={48} fill="#0c274f" opacity="0.25" />

      {/* Outfield + tungsten ground spill + stripes + boundary */}
      <rect y={HORIZON} width={W} height={H - HORIZON} fill={`url(#${id('field')})`} />
      <ellipse cx={W / 2} cy={HORIZON + 70} rx={W * 0.55} ry={120} fill={`url(#${id('ground-spill')})`} />
      {STRIPES.filter((s) => s.on).map((s) => (
        <rect key={s.y} x="0" y={s.y} width={W} height={s.h} fill="#2f9a5c" opacity="0.13" />
      ))}
      {/* Double boundary rope */}
      <ellipse
        cx={W / 2}
        cy={HORIZON + 24}
        rx={W * 0.64}
        ry={36}
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.12"
        strokeWidth="5"
      />
      <ellipse
        cx={W / 2}
        cy={HORIZON + 24}
        rx={W * 0.64}
        ry={36}
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.32"
        strokeWidth="1.25"
        strokeDasharray="7 5"
      />

      {/* Pitch wedge + creases + stumps */}
      <polygon
        points={`384,${HORIZON + 16} 416,${HORIZON + 16} ${pitchEdge(H, 1)},${H} ${pitchEdge(H, -1)},${H}`}
        fill={`url(#${id('pitch')})`}
      />
      <line
        x1="376"
        y1={HORIZON + 28}
        x2="424"
        y2={HORIZON + 28}
        stroke="#ffffff"
        strokeOpacity="0.75"
        strokeWidth="1.5"
      />
      <line
        x1="372"
        y1={HORIZON + 40}
        x2="428"
        y2={HORIZON + 40}
        stroke="#ffffff"
        strokeOpacity="0.35"
        strokeWidth="1"
      />
      <FarStumps y={HORIZON + 16} />

      <FloodBeams id={id} />

      <BallInFlight id={id} />

      <rect width={W} height={H} fill={`url(#${id('vignette')})`} />
    </svg>
  );
}

function Floodlights({ id }: { id: Id }) {
  return (
    <g className="auth-scene-flood">
      {TOWERS.map((x) => (
        <g key={x}>
          <Tower x={x} />
          <circle cx={x} cy={148} r={210} fill={`url(#${id('glow')})`} className="auth-scene-glow" />
          <Lamps x={x} />
          <ellipse cx={x} cy={148} rx={240} ry={2.2} fill={`url(#${id('flare')})`} />
          <ellipse cx={x} cy={148} rx={118} ry={6} fill={`url(#${id('flare')})`} opacity="0.32" />
        </g>
      ))}
    </g>
  );
}

/** Where both cones converge — the square, just past the far crease. */
const SPOT = { x: W / 2, y: HORIZON + 44 } as const;

/**
 * Light shafts from each lamp face down onto the square. Drawn over the stands (screen
 * blend) so the light visibly crosses the bowl and lands on the pitch, the way haze
 * catches real floodlights. Each cone's centre line runs lamp → `SPOT`; the two mirror.
 */
function FloodBeams({ id }: { id: Id }) {
  const lampY = 170;
  return (
    <g style={{ mixBlendMode: 'screen' }} pointerEvents="none">
      {TOWERS.map((x) => {
        const inward = x < SPOT.x ? 1 : -1;
        // Lamp face edges (the inner edge sits a touch lower — the head tilts to the pitch).
        const outer = { x: x - inward * 36, y: lampY - 4 };
        const inner = { x: x + inward * 36, y: lampY + 4 };
        // Footprint straddles the pitch: core ±70 around the square, soft fill ±170.
        const core = [SPOT.x - inward * 70, SPOT.x + inward * 70];
        const soft = [SPOT.x - inward * 170, SPOT.x + inward * 170];
        return (
          <g key={x}>
            <polygon
              points={`${outer.x},${outer.y} ${inner.x},${inner.y} ${soft[1]},${SPOT.y + 10} ${soft[0]},${SPOT.y + 10}`}
              fill={`url(#${id('cone')})`}
              opacity="0.45"
            />
            <polygon
              points={`${outer.x + inward * 14},${outer.y + 2} ${inner.x - inward * 10},${inner.y} ${core[1]},${SPOT.y} ${core[0]},${SPOT.y}`}
              fill={`url(#${id('cone')})`}
            />
          </g>
        );
      })}
      {/* Pool of light where the cones meet */}
      <ellipse cx={SPOT.x} cy={SPOT.y} rx={190} ry={30} fill={`url(#${id('pool')})`} />
    </g>
  );
}

function Tower({ x }: { x: number }) {
  return (
    <g>
      <polygon
        points={`${x - 6},174 ${x + 6},174 ${x + 14},${standsTop(x)} ${x - 14},${standsTop(x)}`}
        fill="#080f1c"
      />
      {[198, 228, 258].map((y) => (
        <line key={y} x1={x - 8} y1={y} x2={x + 8} y2={y + 18} stroke="#1a2740" strokeWidth="1.5" />
      ))}
    </g>
  );
}

function Lamps({ x }: { x: number }) {
  const cols = 5;
  const rows = 3;
  return (
    <g>
      <rect x={x - 42} y={122} width={84} height={52} rx={6} fill="#0a1428" stroke={WARM} strokeOpacity="0.4" />
      {Array.from({ length: cols * rows }, (_, i) => (
        <circle key={i} cx={x - 32 + (i % cols) * 16} cy={134 + Math.floor(i / cols) * 14} r={5} fill={WARM} />
      ))}
    </g>
  );
}

function Sparkle({ x, y, s, delay, dur }: { x: number; y: number; s: number; delay: string; dur: string }) {
  return (
    <path
      className="auth-scene-flash"
      style={{ animationDelay: delay, animationDuration: dur }}
      d={`M${x} ${y - s} Q ${x} ${y} ${x + s} ${y} Q ${x} ${y} ${x} ${y + s} Q ${x} ${y} ${x - s} ${y} Q ${x} ${y} ${x} ${y - s} Z`}
      fill="#ffffff"
      opacity="0.8"
    />
  );
}

function FarStumps({ y }: { y: number }) {
  return (
    <g stroke="#f5e8c8" strokeWidth="2" strokeLinecap="round">
      <line x1="394" y1={y - 15} x2="394" y2={y} />
      <line x1="400" y1={y - 15} x2="400" y2={y} />
      <line x1="406" y1={y - 15} x2="406" y2={y} />
      <line x1="392" y1={y - 16} x2="408" y2={y - 16} strokeWidth="1.5" />
    </g>
  );
}

/** Lofted six off the square, climbing over the stands toward the left floodlight. */
function BallInFlight({ id }: { id: Id }) {
  const d = 'M404 386 Q 430 110 300 96';
  const ball = { x: 300, y: 96, r: 11.5 };
  return (
    <g>
      <path d={d} fill="none" stroke={`url(#${id('trail')})`} strokeWidth="7" strokeLinecap="round" opacity="0.9" />
      <path d={d} fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="1.25" strokeLinecap="round" />
      {[
        [326, 80, 354, 74],
        [328, 102, 360, 102],
      ].map(([x1, y1, x2, y2]) => (
        <line
          key={`${x1}-${y1}`}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke="#ffffff"
          strokeOpacity="0.5"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      ))}
      <circle
        cx={ball.x}
        cy={ball.y}
        r={ball.r * 3.2}
        fill={`url(#${id('glow')})`}
        opacity="0.55"
        className="auth-scene-ball-glow"
      />
      <circle cx={ball.x} cy={ball.y} r={ball.r} fill={`url(#${id('ball')})`} />
      <path
        d={`M${ball.x - ball.r * 0.75} ${ball.y - ball.r * 0.62} Q ${ball.x} ${ball.y + ball.r * 0.1} ${ball.x + ball.r * 0.62} ${ball.y + ball.r * 0.75}`}
        fill="none"
        stroke="#ffe9e9"
        strokeOpacity="0.9"
        strokeWidth={ball.r * 0.14}
        strokeDasharray={`${ball.r * 0.18} ${ball.r * 0.16}`}
      />
    </g>
  );
}
