import React, { useEffect, useRef } from 'react';

export type NoiseType = 'white' | 'brown' | 'pink';
export type VisualizerStyle = 'dots' | 'lines' | 'none';

// ─────────────────────────────────────────────────────────────────────────────
// Ícones próprios dos tipos de ruído (cor = cor do texto do botão):
//  • Branco: ziguezague agudo (chiado);
//  • Rosa: barras que diminuem (graves mais fortes que agudos);
//  • Marrom: onda suave e grave.
// ─────────────────────────────────────────────────────────────────────────────
const ICON_PATHS: Record<NoiseType, string> = {
  white: 'M1 8 L2.6 3 L4.2 12.5 L5.8 4 L7.4 13 L9 3.5 L10.6 12 L12.2 5 L13.6 11 L15 8',
  pink: 'M2.5 3v10M5.5 5v8M8.5 7v6M11.5 9v4M14 11v2',
  brown: 'M1 10 C4 2.5, 6.5 2.5, 8.5 8.5 S12.5 13.5, 15 6',
};

export function NoiseIcon({ type, size = 16 }: { type: NoiseType; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      <path d={ICON_PATHS[type]} />
    </svg>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Animação radial atrás do Play. Lê o som real (AnalyserNode, forma de onda no
// tempo): o ruído branco muda de amostra em amostra e fica espinhoso; o marrom
// varia devagar e forma ondas grandes e suaves. Sem som, mostra o anel parado.
// ─────────────────────────────────────────────────────────────────────────────
const COLUMNS = 96;
const DOT_ROWS = 9;
const LINE_LAYERS = 12;

interface Props {
  analyser: AnalyserNode | null;
  playing: boolean;
  style: VisualizerStyle;
  size: number;
  /** Raio livre no centro (botão Play + anel do temporizador). */
  innerRadius: number;
}

export function RadialVisualizer({ analyser, playing, style, size, innerRadius }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const levelsRef = useRef<Float32Array>(new Float32Array(COLUMNS * LINE_LAYERS));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || style === 'none' || size <= 0) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null; // ambiente sem canvas (testes)
    }
    if (!ctx) return;

    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(size * ratio);
    canvas.height = Math.round(size * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const samples = analyser ? new Float32Array(analyser.fftSize) : null;
    const levels = levelsRef.current;
    const center = size / 2;
    const room = Math.max(4, center - innerRadius - 2);
    let color = '';
    let frame = 0;
    let raf = 0;
    let last = 0;

    const readColor = () => {
      color = getComputedStyle(canvas).getPropertyValue('--widget-accent').trim() || getComputedStyle(canvas).color;
    };

    /** Atualiza os níveis (0–1) de cada coluna e camada a partir do som. */
    const sample = () => {
      if (!playing || !analyser || !samples) {
        for (let i = 0; i < levels.length; i++) levels[i] *= 0.85; // assenta devagar ao pausar
        return;
      }
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
      const rms = Math.sqrt(sum / samples.length) || 1;
      const stride = Math.floor(samples.length / (COLUMNS + LINE_LAYERS * 2));
      for (let layer = 0; layer < LINE_LAYERS; layer++) {
        for (let col = 0; col < COLUMNS; col++) {
          // Fecha o círculo misturando o fim com o começo.
          const t = col / COLUMNS;
          const a = samples[(col + layer * 2) * stride] ?? 0;
          const b = samples[(layer * 2) * stride] ?? 0;
          const raw = t > 0.9 ? a + (b - a) * ((t - 0.9) / 0.1) : a;
          const target = Math.min(1, Math.abs(raw) / (rms * 2.2));
          const index = layer * COLUMNS + col;
          levels[index] += (target - levels[index]) * 0.35;
        }
      }
    };

    const drawDots = (c: CanvasRenderingContext2D) => {
      const gap = room / DOT_ROWS;
      const dot = Math.max(0.8, Math.min(1.6, gap * 0.32));
      c.fillStyle = color;
      for (let col = 0; col < COLUMNS; col++) {
        const angle = (col / COLUMNS) * Math.PI * 2 - Math.PI / 2;
        const level = 0.12 + levels[col] * 0.88;
        const count = Math.max(1, Math.round(level * DOT_ROWS));
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        for (let row = 0; row < count; row++) {
          const radius = innerRadius + 3 + row * gap;
          c.globalAlpha = (playing ? 0.95 : 0.45) * (1 - row / (DOT_ROWS + 1));
          c.beginPath();
          c.arc(center + cos * radius, center + sin * radius, dot * (1 - row * 0.05), 0, Math.PI * 2);
          c.fill();
        }
      }
    };

    const drawLines = (c: CanvasRenderingContext2D) => {
      c.strokeStyle = color;
      c.lineWidth = 0.9;
      for (let layer = 0; layer < LINE_LAYERS; layer++) {
        const q = layer / (LINE_LAYERS - 1);
        c.globalAlpha = (playing ? 0.5 : 0.25) * (0.45 + 0.55 * (1 - q));
        c.beginPath();
        for (let col = 0; col <= COLUMNS; col++) {
          const k = col % COLUMNS;
          const angle = (k / COLUMNS) * Math.PI * 2 - Math.PI / 2;
          const radius = innerRadius + 4 + q * room * 0.2 + levels[layer * COLUMNS + k] * room * (0.35 + 0.45 * q);
          const x = center + Math.cos(angle) * radius;
          const y = center + Math.sin(angle) * radius;
          if (col === 0) c.moveTo(x, y);
          else c.lineTo(x, y);
        }
        c.closePath();
        c.stroke();
      }
    };

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      // ~30 quadros/s; com "reduzir movimento", 2 quadros/s.
      if (now - last < (reducedMotion ? 500 : 33)) return;
      last = now;
      if (frame++ % 60 === 0) readColor();
      sample();
      const c = ctx!;
      c.clearRect(0, 0, size, size);
      if (style === 'dots') drawDots(c);
      else drawLines(c);
      c.globalAlpha = 1;
      // Parado e assentado: um último quadro e para de animar.
      if (!playing && levels.every((value) => value < 0.01)) cancelAnimationFrame(raf);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [analyser, playing, style, size, innerRadius]);

  if (style === 'none') return null;
  return <canvas ref={canvasRef} aria-hidden style={{ position: 'absolute', inset: 0, width: size, height: size, pointerEvents: 'none' }} />;
}

/** Anel do temporizador em volta do Play (fração restante). */
export function TimerRing({ size, radius, fraction }: { size: number; radius: number; fraction: number }) {
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;
  return (
    <svg width={size} height={size} aria-hidden focusable="false" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <circle cx={center} cy={center} r={radius} fill="none" stroke="var(--widget-accent)" strokeOpacity={0.2} strokeWidth={3} />
      <circle
        cx={center}
        cy={center}
        r={radius}
        fill="none"
        stroke="var(--widget-accent)"
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray={`${circumference * Math.max(0, Math.min(1, fraction))} ${circumference}`}
        transform={`rotate(-90 ${center} ${center})`}
        style={{ transition: 'stroke-dasharray 0.9s linear' }}
      />
    </svg>
  );
}
