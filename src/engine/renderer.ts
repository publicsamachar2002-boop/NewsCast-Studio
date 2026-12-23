import {
  AnimationDirection,
  BrandingSettings,
  BroadcastTheme,
  FxSettings,
  Slide,
} from '../types';
import { formatTimecode } from './parser';

export interface RenderParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  globalTime: number;
  totalDuration: number;
  slide: Slide;
  slideIndex: number;
  totalSlides: number;
  localTime: number;
  theme: BroadcastTheme;
  fx: FxSettings;
  branding: BrandingSettings;
  tickerText: string;
  audioLevel?: number; // 0..1 live energy from analyzed audio track
  slideImage?: HTMLImageElement | null;
}

const FONT_DISPLAY = '"Barlow Condensed", "Noto Sans Devanagari", sans-serif';
const FONT_BODY = '"Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
const FONT_MONO = '"JetBrains Mono", monospace';

// Smooth easing curves for broadcast motion graphics
function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInCubic(t: number): number {
  return t * t * t;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Deterministic particle seed so preview and export frames match identically
const PARTICLES = Array.from({ length: 42 }, (_, i) => {
  const s1 = Math.sin(i * 12.9898) * 43758.5453;
  const s2 = Math.sin(i * 78.233 + 1.4) * 24634.6345;
  const s3 = Math.sin(i * 39.425 + 4.1) * 19532.3123;
  const r1 = s1 - Math.floor(s1);
  const r2 = s2 - Math.floor(s2);
  const r3 = s3 - Math.floor(s3);
  return {
    x: r1,
    y: r2,
    size: 1.5 + r3 * 3.8,
    speedX: (r1 - 0.5) * 0.018,
    speedY: -0.008 - r2 * 0.018,
    alpha: 0.25 + r3 * 0.55,
  };
});

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        // Single very long word — slice gracefully
        let slice = word;
        while (slice.length > 1 && ctx.measureText(slice + '…').width > maxWidth) {
          slice = slice.slice(0, -1);
        }
        lines.push(slice);
        current = '';
      }
      if (lines.length === maxLines - 1) {
        // Pack remaining words into last line with ellipsis if needed
        const rest = [current, ...words.slice(i + 1)].filter(Boolean).join(' ');
        let finalLine = rest;
        if (ctx.measureText(finalLine).width > maxWidth) {
          while (finalLine.length > 1 && ctx.measureText(finalLine + '…').width > maxWidth) {
            finalLine = finalLine.slice(0, -1);
          }
          finalLine = finalLine.trim() + '…';
        }
        lines.push(finalLine);
        return lines;
      }
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

// Deterministic bokeh & star seeds shared across preview and export
const BOKEH_DISCS = Array.from({ length: 18 }, (_, i) => {
  const s1 = Math.sin(i * 41.31 + 2.1) * 43758.5453;
  const s2 = Math.sin(i * 91.73 + 0.7) * 24634.6345;
  const s3 = Math.sin(i * 23.17 + 3.9) * 19532.3123;
  return {
    x: s1 - Math.floor(s1),
    y: s2 - Math.floor(s2),
    r: 0.055 + (s3 - Math.floor(s3)) * 0.14,
    speedX: ((s1 - Math.floor(s1)) - 0.5) * 0.02,
    speedY: ((s2 - Math.floor(s2)) - 0.5) * 0.015,
    alpha: 0.05 + (s3 - Math.floor(s3)) * 0.08,
  };
});

function drawBackgroundPattern(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
  theme: BroadcastTheme,
  driftX: number,
  driftY: number,
) {
  const minDim = Math.min(width, height);
  const strokePrimary = theme.isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.07)';
  const strokeAccent = theme.gridColor;

  ctx.save();

  switch (theme.pattern) {
    case 'studio-rays': {
      const cx = width * 0.5 + driftX * 0.6;
      const cy = height * 0.45 + driftY * 0.5;
      const maxR = Math.hypot(width, height) * 0.75;
      const rays = 16;
      ctx.translate(cx, cy);
      ctx.rotate(time * 0.06);
      for (let i = 0; i < rays; i++) {
        const a0 = (i / rays) * Math.PI * 2;
        const a1 = a0 + (Math.PI / rays) * 0.72;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, maxR, a0, a1);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0
          ? (theme.isLight ? 'rgba(15, 23, 42, 0.04)' : 'rgba(255, 255, 255, 0.038)')
          : 'transparent';
        ctx.fill();
      }
      ctx.strokeStyle = strokeAccent;
      ctx.lineWidth = Math.max(1, width * 0.0012);
      ctx.beginPath();
      ctx.arc(0, 0, minDim * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'diagonal-stripes': {
      const step = Math.max(52, minDim * 0.095);
      const shift = (time * 38) % (step * 2);
      ctx.fillStyle = theme.isLight ? 'rgba(15, 23, 42, 0.04)' : 'rgba(255, 255, 255, 0.035)';
      const slant = height * 0.55;
      for (let x = -slant - step * 2 + shift; x < width + slant + step * 2; x += step * 2) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + step * 0.85, 0);
        ctx.lineTo(x + step * 0.85 - slant, height);
        ctx.lineTo(x - slant, height);
        ctx.closePath();
        ctx.fill();
      }
      // Subtle bold accent sweep line
      ctx.strokeStyle = theme.accent;
      ctx.globalAlpha = theme.isLight ? 0.1 : 0.18;
      ctx.lineWidth = Math.max(2, width * 0.003);
      const lineX = ((time * 130) % (width + slant * 1.4)) - slant * 0.7;
      ctx.beginPath();
      ctx.moveTo(lineX, 0);
      ctx.lineTo(lineX - slant, height);
      ctx.stroke();
      break;
    }

    case 'concentric-radar': {
      const cx = width * 0.52 + driftX * 0.4;
      const cy = height * 0.5 + driftY * 0.4;
      const maxR = Math.hypot(width, height) * 0.55;
      ctx.strokeStyle = strokeAccent;
      ctx.lineWidth = Math.max(1.2, width * 0.0014);
      for (let i = 0; i < 6; i++) {
        const phase = ((time * 0.16 + i / 6) % 1);
        const r = phase * maxR;
        ctx.globalAlpha = (1 - phase) * (theme.isLight ? 0.35 : 0.65);
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(8, r), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = theme.isLight ? 0.16 : 0.25;
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.lineTo(width, cy);
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, height);
      ctx.stroke();
      // Rotating radar sweep wedge
      const angle = time * 0.65;
      ctx.globalAlpha = theme.isLight ? 0.07 : 0.12;
      ctx.fillStyle = theme.accent;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, maxR, angle, angle + 0.45);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'perspective-floor': {
      const horizonY = height * 0.44 + driftY * 0.35;
      ctx.strokeStyle = theme.accentSecondary;
      ctx.globalAlpha = theme.isLight ? 0.16 : 0.22;
      ctx.lineWidth = Math.max(1, width * 0.0013);
      // Horizon line glow
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(width, horizonY);
      ctx.stroke();
      // Radiating perspective columns
      const vanishX = width * 0.5 + driftX * 0.4;
      const cols = 14;
      ctx.beginPath();
      for (let i = -cols; i <= cols; i++) {
        const bx = vanishX + i * (width / 7.5);
        ctx.moveTo(vanishX, horizonY);
        ctx.lineTo(bx, height);
      }
      // Receding horizontal rows
      const rows = 9;
      for (let r = 0; r < rows; r++) {
        const t = ((r / rows) + (time * 0.22) % (1 / rows));
        const depth = Math.pow(Math.min(1, t), 2.15);
        const y = horizonY + depth * (height - horizonY);
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
      break;
    }

    case 'soft-bokeh': {
      for (let i = 0; i < BOKEH_DISCS.length; i++) {
        const b = BOKEH_DISCS[i];
        const bx = (((b.x + b.speedX * time) % 1) + 1) % 1;
        const by = (((b.y + b.speedY * time) % 1) + 1) % 1;
        const pulse = 0.78 + 0.22 * Math.sin(time * 0.9 + i * 1.7);
        ctx.globalAlpha = b.alpha * pulse * (theme.isLight ? 1.15 : 1);
        ctx.fillStyle = i % 2 === 0 ? theme.accent : theme.accentSecondary;
        ctx.beginPath();
        ctx.arc(bx * width, by * height, b.r * minDim, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'wave-ribbons': {
      const waveCount = 4;
      for (let w = 0; w < waveCount; w++) {
        const baseY = height * (0.28 + w * 0.17);
        const amp = minDim * (0.045 + w * 0.012);
        const freq = 0.0042 + w * 0.001;
        const speed = (w % 2 === 0 ? 1 : -0.8) * (0.9 + w * 0.15);
        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let x = 0; x <= width; x += Math.max(24, width / 28)) {
          const y = baseY + Math.sin(x * freq + time * speed + w * 1.4) * amp;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width, height);
        ctx.closePath();
        ctx.fillStyle = w % 2 === 0 ? theme.accent : theme.accentSecondary;
        ctx.globalAlpha = theme.isLight ? 0.055 : 0.065;
        ctx.fill();
        ctx.strokeStyle = w % 2 === 0 ? theme.accent : theme.accentSecondary;
        ctx.globalAlpha = theme.isLight ? 0.12 : 0.2;
        ctx.lineWidth = Math.max(1.5, width * 0.0016);
        ctx.stroke();
      }
      break;
    }

    case 'hex-lattice': {
      const r = Math.max(28, minDim * 0.062);
      const dx = r * 1.5;
      const dy = r * Math.sqrt(3);
      const shiftX = (time * 16) % (dx * 2);
      const shiftY = (time * 9) % dy;
      ctx.strokeStyle = strokeAccent;
      ctx.lineWidth = Math.max(1, width * 0.0012);
      ctx.beginPath();
      for (let col = -2; col < width / dx + 3; col++) {
        const cx = col * dx - shiftX;
        const colOff = (col & 1) ? dy * 0.5 : 0;
        for (let row = -2; row < height / dy + 3; row++) {
          const cy = row * dy + colOff - shiftY;
          for (let s = 0; s < 6; s++) {
            const ang = (Math.PI / 3) * s;
            const px = cx + r * 0.92 * Math.cos(ang);
            const py = cy + r * 0.92 * Math.sin(ang);
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        }
      }
      ctx.stroke();
      break;
    }

    case 'prism-beams': {
      ctx.globalCompositeOperation = theme.isLight ? 'multiply' : 'screen';
      const beamCount = 5;
      for (let i = 0; i < beamCount; i++) {
        const sway = Math.sin(time * (0.28 + i * 0.08) + i * 1.5) * width * 0.18;
        const topX = width * (0.12 + i * 0.2) + sway;
        const botX = topX + (i % 2 === 0 ? 1 : -1) * width * 0.22;
        const bw = width * (0.09 + (i % 3) * 0.03);
        ctx.fillStyle = i % 2 === 0 ? theme.accent : theme.accentSecondary;
        ctx.globalAlpha = theme.isLight ? 0.045 : 0.075;
        ctx.beginPath();
        ctx.moveTo(topX - bw * 0.4, 0);
        ctx.lineTo(topX + bw * 0.4, 0);
        ctx.lineTo(botX + bw, height);
        ctx.lineTo(botX - bw, height);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }

    case 'starfield-drift': {
      const cx = width * 0.5;
      const cy = height * 0.5;
      for (let i = 0; i < PARTICLES.length; i++) {
        const p = PARTICLES[i];
        const z = ((p.y * 1.3 + time * (0.12 + p.alpha * 0.18)) % 1) + 0.08;
        const sx = cx + (p.x - 0.5) * width * (1.25 / z);
        const sy = cy + (((p.size / 6) - 0.5) * height) * (1.15 / z);
        if (sx < -20 || sx > width + 20 || sy < -20 || sy > height + 20) continue;
        const sr = Math.max(1.2, (1 - z) * minDim * 0.0085 + 0.8);
        ctx.globalAlpha = Math.min(0.85, (1 - z * 0.65) * 0.75);
        ctx.fillStyle = i % 3 === 0 ? theme.accentSecondary : theme.particleColor;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'aurora-curtain': {
      for (let i = 0; i < 4; i++) {
        const cx = width * (0.18 + i * 0.22) + Math.sin(time * 0.24 + i * 1.9) * width * 0.1;
        const bandW = width * 0.28;
        const grad = ctx.createLinearGradient(cx - bandW, 0, cx + bandW, height);
        grad.addColorStop(0, 'transparent');
        grad.addColorStop(0.5, i % 2 === 0 ? theme.accent : theme.accentSecondary);
        grad.addColorStop(1, 'transparent');
        ctx.globalAlpha = theme.isLight ? 0.09 : 0.16;
        ctx.fillStyle = grad;
        ctx.fillRect(cx - bandW, 0, bandW * 2, height);
      }
      break;
    }

    case 'halftone-matrix': {
      const step = Math.max(30, Math.round(minDim / 15));
      const cols = Math.ceil(width / step) + 1;
      const rows = Math.ceil(height / step) + 1;
      ctx.fillStyle = theme.accentSecondary;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * step + step * 0.5;
          const y = r * step + step * 0.5;
          const wave = Math.sin(c * 0.45 + r * 0.35 - time * 1.8) * 0.5 + 0.5;
          const rad = (1.2 + wave * 3.8) * (minDim / 720);
          ctx.globalAlpha = (theme.isLight ? 0.07 : 0.1) + wave * (theme.isLight ? 0.08 : 0.14);
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'globe-grid':
    default: {
      ctx.strokeStyle = strokeAccent;
      ctx.lineWidth = Math.max(1, width * 0.0012);

      const gridStep = Math.max(48, Math.round(minDim / 10));
      const offsetX = (time * 14) % gridStep;
      const offsetY = (time * 7) % gridStep;

      ctx.beginPath();
      for (let x = -gridStep + offsetX; x < width + gridStep; x += gridStep) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = -gridStep + offsetY; y < height + gridStep; y += gridStep) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      // Rotating subtle broadcast globe meridian rings
      const cx = width * 0.78 + driftX * 0.5;
      const cy = height * 0.48 + driftY * 0.5;
      const r = minDim * 0.42;
      ctx.strokeStyle = strokePrimary;
      ctx.lineWidth = Math.max(1.2, width * 0.0015);

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.72, time * 0.12, time * 0.12 + Math.PI * 1.45);
      ctx.stroke();

      for (let m = 0; m < 3; m++) {
        const phase = ((time * 0.1 + m / 3) % 1) * Math.PI;
        const rx = Math.max(4, Math.abs(Math.cos(phase)) * r);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, r, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Sweeping diagonal broadcast light ribbon
      ctx.fillStyle = theme.isLight ? 'rgba(220, 38, 38, 0.04)' : 'rgba(255, 255, 255, 0.03)';
      const ribbonX = ((time * 95) % (width + height * 1.2)) - height * 0.6;
      ctx.beginPath();
      ctx.moveTo(ribbonX, 0);
      ctx.lineTo(ribbonX + width * 0.12, 0);
      ctx.lineTo(ribbonX + width * 0.12 - height * 0.45, height);
      ctx.lineTo(ribbonX - height * 0.45, height);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }

  ctx.restore();
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
  theme: BroadcastTheme,
  fx: FxSettings,
) {
  // Subtle Ken Burns drift coordinates
  const driftX = fx.cameraDrift ? Math.sin(time * 0.14) * width * 0.035 : 0;
  const driftY = fx.cameraDrift ? Math.cos(time * 0.11) * height * 0.03 : 0;

  // Base gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, theme.bgPrimary);
  grad.addColorStop(0.55, theme.bgSecondary);
  grad.addColorStop(1, theme.bgPrimary);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Studio ambient spotlight glows
  const glowR = Math.max(width, height) * 0.65;
  const spot1 = ctx.createRadialGradient(
    width * 0.2 + driftX,
    height * 0.25 + driftY,
    0,
    width * 0.2 + driftX,
    height * 0.25 + driftY,
    glowR,
  );
  spot1.addColorStop(0, theme.bgAccentGlow);
  spot1.addColorStop(1, 'transparent');
  ctx.fillStyle = spot1;
  ctx.fillRect(0, 0, width, height);

  const spot2 = ctx.createRadialGradient(
    width * 0.85 - driftX,
    height * 0.78 - driftY,
    0,
    width * 0.85 - driftX,
    height * 0.78 - driftY,
    glowR * 0.85,
  );
  spot2.addColorStop(0, theme.isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.05)');
  spot2.addColorStop(1, 'transparent');
  ctx.fillStyle = spot2;
  ctx.fillRect(0, 0, width, height);

  // Distinct animated procedural background pattern for each of the 56 themes
  if (fx.gridMotion) {
    drawBackgroundPattern(ctx, width, height, time, theme, driftX, driftY);
  }

  // Drifting ambient studio particles
  if (fx.particles && theme.pattern !== 'starfield-drift') {
    ctx.save();
    const scale = Math.min(width, height) / 720;
    for (let i = 0; i < PARTICLES.length; i++) {
      const p = PARTICLES[i];
      const px = (((p.x + p.speedX * time) % 1) + 1) % 1;
      const py = (((p.y + p.speedY * time) % 1) + 1) % 1;
      ctx.globalAlpha = p.alpha * (0.65 + 0.35 * Math.sin(time * 2 + i));
      ctx.fillStyle = theme.particleColor;
      ctx.beginPath();
      ctx.arc(px * width, py * height, p.size * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

interface MotionTransform {
  offsetX: number;
  offsetY: number;
  scale: number;
  alpha: number;
  skewX: number;
  clipMode: 'none' | 'split-curtain' | 'typewriter';
  clipProgress: number;
  sweepX: number; // -1 to 2 for speed bar sheen
}

function computeMotion(
  direction: AnimationDirection,
  enterProgress: number,
  exitProgress: number,
  width: number,
  height: number,
): MotionTransform {
  const eIn = easeOutExpo(enterProgress);
  const eOut = easeInCubic(exitProgress);
  const invIn = 1 - eIn;

  let offsetX = 0;
  let offsetY = 0;
  let scale = 1;
  let alpha = clamp01(enterProgress * 3.2) * (1 - eOut);
  let skewX = 0;
  let clipMode: MotionTransform['clipMode'] = 'none';
  let clipProgress = 1;

  switch (direction) {
    case 'from-left':
      offsetX = -invIn * width * 0.85 + eOut * width * 0.65;
      skewX = -invIn * 0.14;
      break;
    case 'from-right':
      offsetX = invIn * width * 0.85 - eOut * width * 0.65;
      skewX = invIn * 0.14;
      break;
    case 'from-top':
      offsetY = -invIn * height * 0.68 + eOut * height * 0.52;
      break;
    case 'from-bottom':
      offsetY = invIn * height * 0.68 - eOut * height * 0.52;
      break;
    case 'zoom-burst':
      scale = 1 + invIn * 0.34 - eOut * 0.18;
      break;
    case 'split-curtain':
      clipMode = 'split-curtain';
      clipProgress = eIn * (1 - eOut);
      alpha = 1;
      break;
    case 'typewriter':
      clipMode = 'typewriter';
      clipProgress = easeOutCubic(enterProgress);
      offsetY = -eOut * height * 0.12;
      alpha = 1 - eOut;
      break;
    case 'angle-sweep':
      offsetX = -invIn * width * 0.55 + eOut * width * 0.55;
      offsetY = invIn * height * 0.35 - eOut * height * 0.25;
      skewX = -invIn * 0.22 + eOut * 0.15;
      break;
  }

  return {
    offsetX,
    offsetY,
    scale,
    alpha: clamp01(alpha),
    skewX,
    clipMode,
    clipProgress: clamp01(clipProgress),
    sweepX: enterProgress * 1.8 - 0.4,
  };
}

function drawTopBug(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  globalTime: number,
  theme: BroadcastTheme,
  fx: FxSettings,
  branding: BrandingSettings,
) {
  if (!fx.showTopBug) return;
  const isVertical = height > width * 1.15;
  const unit = Math.min(width, height);
  const padX = isVertical ? width * 0.065 : width * 0.045;
  const topTickerOffset = getTopTickerHeight(width, height, fx);
  const padY = topTickerOffset + (isVertical ? height * 0.024 : height * 0.028);
  const barH = Math.max(30, unit * (isVertical ? 0.068 : 0.064));
  const fontSize = Math.max(13, barH * 0.48);

  ctx.save();

  // Channel brand block (only when user enters a channel name)
  const channelLabel = branding.channelName.trim().toUpperCase();
  let nextLeftX = padX;
  if (channelLabel) {
    ctx.font = `800 ${fontSize}px ${FONT_DISPLAY}`;
    const channelW = ctx.measureText(channelLabel).width + fontSize * 1.5;

    drawRoundedRect(ctx, padX, padY, channelW, barH, 4);
    ctx.fillStyle = theme.surface;
    ctx.fill();
    ctx.strokeStyle = theme.surfaceBorder;
    ctx.lineWidth = Math.max(1, unit * 0.002);
    ctx.stroke();

    // Crimson accent tab on left of channel name
    ctx.fillStyle = theme.accent;
    ctx.fillRect(padX, padY, Math.max(4, barH * 0.13), barH);

    ctx.fillStyle = theme.textPrimary;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(channelLabel, padX + fontSize * 0.85, padY + barH / 2 + 1);
    nextLeftX = padX + channelW + barH * 0.18;
  }

  // Adjacent Live tag block
  if (branding.liveLabel.trim()) {
    const liveLabel = branding.liveLabel.trim().toUpperCase();
    ctx.font = `700 ${fontSize * 0.8}px ${FONT_DISPLAY}`;
    const liveW = ctx.measureText(liveLabel).width + fontSize * 1.8;
    const liveX = nextLeftX;

    drawRoundedRect(ctx, liveX, padY, liveW, barH, 4);
    ctx.fillStyle = theme.accent;
    ctx.fill();

    // Subtle pulsing white broadcast dot
    const dotPulse = 0.55 + 0.45 * Math.sin(globalTime * 5);
    ctx.save();
    ctx.globalAlpha = dotPulse;
    ctx.fillStyle = theme.textOnAccent;
    ctx.beginPath();
    ctx.arc(liveX + fontSize * 0.65, padY + barH / 2, Math.max(3, barH * 0.11), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = theme.textOnAccent;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(liveLabel, liveX + fontSize * 1.15, padY + barH / 2 + 1);
  }

  // Right side: Location + Tabular Studio Clock
  if (fx.showClock || branding.locationLabel.trim()) {
    const rightParts: string[] = [];
    if (branding.locationLabel.trim() && !isVertical) {
      rightParts.push(branding.locationLabel.trim().toUpperCase());
    }
    if (fx.showClock) {
      rightParts.push(formatTimecode(globalTime));
    }
    const rightText = rightParts.join('  ·  ');
    ctx.font = `600 ${fontSize * 0.78}px ${FONT_MONO}`;
    const rightW = ctx.measureText(rightText).width + fontSize * 1.3;
    const rightX = width - padX - rightW;

    drawRoundedRect(ctx, rightX, padY, rightW, barH, 4);
    ctx.fillStyle = theme.surface;
    ctx.fill();
    ctx.strokeStyle = theme.surfaceBorder;
    ctx.lineWidth = Math.max(1, unit * 0.002);
    ctx.stroke();

    ctx.fillStyle = theme.textSecondary;
    ctx.textAlign = 'center';
    ctx.fillText(rightText, rightX + rightW / 2, padY + barH / 2 + 1);
  }

  ctx.restore();
}

function drawAudioEqualizer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  globalTime: number,
  theme: BroadcastTheme,
  fx: FxSettings,
  audioLevel: number,
) {
  if (!fx.audioReactive || audioLevel <= 0.01) return;
  const unit = Math.min(width, height);
  const isVertical = height > width * 1.15;
  const barCount = 12;
  const barW = Math.max(3, unit * 0.0065);
  const gap = Math.max(2, unit * 0.004);
  const maxBarH = Math.max(18, unit * 0.055);
  const baseY = fx.showTicker
    ? height - Math.max(38, unit * (isVertical ? 0.088 : 0.082)) - Math.max(10, unit * 0.022)
    : height - Math.max(16, unit * 0.032);
  const startX = isVertical ? width * 0.065 : width * 0.045;

  ctx.save();
  for (let i = 0; i < barCount; i++) {
    const wave = 0.45 + 0.55 * Math.abs(Math.sin(globalTime * 8.5 + i * 0.72));
    const h = Math.max(3, maxBarH * Math.min(1, audioLevel * 1.25) * wave);
    ctx.fillStyle = i % 3 === 0 ? theme.accentSecondary : theme.accent;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(startX + i * (barW + gap), baseY - h, barW, h);
  }
  ctx.restore();
}

function drawBottomTicker(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  globalTime: number,
  totalDuration: number,
  theme: BroadcastTheme,
  fx: FxSettings,
  branding: BrandingSettings,
  tickerText: string,
) {
  const unit = Math.min(width, height);
  const isVertical = height > width * 1.15;
  const tickerH = fx.showTicker ? Math.max(38, unit * (isVertical ? 0.088 : 0.082)) : 0;
  const progH = fx.showProgressBar ? Math.max(4, unit * 0.008) : 0;
  const tickerY = height - tickerH;

  if (fx.showTicker) {
    ctx.save();
    // Solid base strip
    ctx.fillStyle = theme.tickerBg;
    ctx.fillRect(0, tickerY, width, tickerH);

    // Thin top accent line
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, tickerY, width, Math.max(2, tickerH * 0.07));

    // Measure prefix label
    const prefix = (branding.tickerPrefix || 'BREAKING').toUpperCase();
    const prefixFontSize = Math.max(13, tickerH * 0.44);
    ctx.font = `800 ${prefixFontSize}px ${FONT_DISPLAY}`;
    const prefixW = ctx.measureText(prefix).width + prefixFontSize * 1.8;

    // Scrolling text zone clipped cleanly behind prefix
    ctx.save();
    ctx.beginPath();
    ctx.rect(prefixW, tickerY, width - prefixW, tickerH);
    ctx.clip();

    const textFontSize = Math.max(13, tickerH * 0.41);
    ctx.font = `600 ${textFontSize}px ${FONT_BODY}`;
    const segment = `${tickerText}   ◆   `;
    const segW = Math.max(120, ctx.measureText(segment).width);
    const speedPx = fx.tickerSpeed * (unit / 720);
    const scrollOffset = (globalTime * speedPx) % segW;

    ctx.fillStyle = theme.tickerText;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    let drawX = prefixW - scrollOffset;
    while (drawX < width + segW) {
      ctx.fillText(segment, drawX, tickerY + tickerH * 0.54);
      drawX += segW;
    }
    ctx.restore();

    // Pinned angled prefix block on the left
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.moveTo(0, tickerY);
    ctx.lineTo(prefixW + tickerH * 0.25, tickerY);
    ctx.lineTo(prefixW - tickerH * 0.05, tickerY + tickerH);
    ctx.lineTo(0, tickerY + tickerH);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = theme.textOnAccent;
    ctx.font = `800 ${prefixFontSize}px ${FONT_DISPLAY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(prefix, prefixFontSize * 0.72, tickerY + tickerH * 0.53);

    ctx.restore();
  }

  // Video progress bar above ticker (or at very bottom if ticker off)
  if (fx.showProgressBar) {
    const progress = totalDuration > 0 ? clamp01(globalTime / totalDuration) : 0;
    const py = fx.showTicker ? tickerY - progH : height - progH;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(0, py, width, progH);
    ctx.fillStyle = theme.accentSecondary;
    ctx.fillRect(0, py, width * progress, progH);
  }
}

function getTopTickerHeight(width: number, height: number, fx: FxSettings): number {
  if (!fx.showTopTicker) return 0;
  const isVertical = height > width * 1.15;
  const unit = Math.min(width, height);
  const scale = Math.max(0.85, Math.min(1.7, fx.topTickerScale ?? 1.25));
  return Math.max(44, Math.round(unit * (isVertical ? 0.088 : 0.112) * (scale / 1.25)));
}

function drawTopTicker(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  globalTime: number,
  theme: BroadcastTheme,
  fx: FxSettings,
  branding: BrandingSettings,
  fallbackTickerText: string,
) {
  if (!fx.showTopTicker) return;
  const unit = Math.min(width, height);
  const barH = getTopTickerHeight(width, height, fx);
  const accentH = Math.max(3, Math.round(barH * 0.065));
  const rawText = (branding.topTickerText || '').trim() || fallbackTickerText;
  if (!rawText) return;

  ctx.save();

  // High-contrast top broadcast ribbon
  ctx.fillStyle = theme.tickerBg;
  ctx.fillRect(0, 0, width, barH);

  // Subtle top tint sheen for depth
  const sheen = ctx.createLinearGradient(0, 0, 0, barH);
  sheen.addColorStop(0, 'rgba(255,255,255,0.08)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, width, barH);

  // Bold bottom rule separating scrolling headline strip from video stage
  ctx.fillStyle = theme.accentSecondary;
  ctx.fillRect(0, barH - accentH, width, accentH);

  const prefix = (branding.topTickerPrefix || '').trim().toUpperCase();
  let prefixW = 0;
  const prefixFontSize = Math.max(15, Math.round(barH * 0.48));
  if (prefix) {
    ctx.font = `800 ${prefixFontSize}px ${FONT_DISPLAY}`;
    prefixW = ctx.measureText(prefix).width + prefixFontSize * 1.65;
  }

  // Big, bold scrolling letters clipped cleanly inside the top strip
  ctx.save();
  ctx.beginPath();
  ctx.rect(prefixW, 0, width - prefixW, barH - accentH);
  ctx.clip();

  const textFontSize = Math.max(20, Math.round(barH * 0.62));
  ctx.font = `800 ${textFontSize}px ${FONT_DISPLAY}`;
  const displayText = rawText.replace(/\s+/g, ' ').trim();
  const segment = `${displayText}   ★   `;
  const segW = Math.max(180, ctx.measureText(segment).width);
  const speedPx = fx.tickerSpeed * 1.12 * (unit / 720);
  const scrollOffset = (globalTime * speedPx) % segW;

  ctx.fillStyle = theme.tickerText;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  let drawX = prefixW - scrollOffset;
  const textCenterY = (barH - accentH) * 0.54;
  while (drawX < width + segW) {
    ctx.fillText(segment, drawX, textCenterY);
    drawX += segW;
  }
  ctx.restore();

  // Optional pinned left angled label if user typed a prefix
  if (prefix && prefixW > 0) {
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(prefixW + barH * 0.2, 0);
    ctx.lineTo(prefixW - barH * 0.08, barH - accentH);
    ctx.lineTo(0, barH - accentH);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = theme.textOnAccent;
    ctx.font = `800 ${prefixFontSize}px ${FONT_DISPLAY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(prefix, prefixFontSize * 0.62, textCenterY);
  }

  ctx.restore();
}

function drawSlideContent(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  slide: Slide,
  slideIndex: number,
  totalSlides: number,
  localTime: number,
  theme: BroadcastTheme,
  fx: FxSettings,
) {
  const isVertical = height > width * 1.15;
  const isSquare = !isVertical && width / height < 1.2;
  const unit = Math.min(width, height);

  const transDur = Math.min(fx.transitionSpeed, slide.duration * 0.35);
  const exitDur = Math.min(0.42, slide.duration * 0.2);

  const enterProgress = transDur > 0 ? clamp01(localTime / transDur) : 1;
  const exitProgress = exitDur > 0 ? clamp01((localTime - (slide.duration - exitDur)) / exitDur) : 0;

  const motion = computeMotion(slide.animation, enterProgress, exitProgress, width, height);

  // Safe interior region excluding top scrolling bar, top bug, and bottom ticker
  const padX = isVertical ? width * 0.075 : width * 0.065;
  const topTickerH = getTopTickerHeight(width, height, fx);
  const topSafe =
    topTickerH + (fx.showTopBug ? (isVertical ? height * 0.11 : height * 0.13) : height * 0.055);
  const bottomSafe = fx.showTicker ? (isVertical ? height * 0.14 : height * 0.17) : height * 0.09;
  const availH = height - topSafe - bottomSafe;
  const maxContentW = width - padX * 2;

  // Dynamic font sizing proportional to aspect ratio
  const headlineBase = isVertical
    ? unit * 0.098
    : isSquare
      ? unit * 0.088
      : unit * 0.086;
  const bodyBase = isVertical
    ? unit * 0.044
    : isSquare
      ? unit * 0.036
      : unit * 0.034;

  const headlineLengthFactor =
    slide.headline.length > 90 ? 0.72 : slide.headline.length > 60 ? 0.84 : slide.headline.length > 35 ? 0.94 : 1.05;

  const headlineSize = Math.max(20, Math.round(headlineBase * headlineLengthFactor * fx.fontScale));
  const bodySize = Math.max(14, Math.round(bodyBase * fx.fontScale));
  const tagSize = Math.max(12, Math.round(unit * 0.026 * fx.fontScale));

  const cardPadX = Math.max(20, unit * 0.048);
  const cardPadY = Math.max(18, unit * 0.042);
  const textMaxW = maxContentW - cardPadX * 2;

  // Pre-wrap text to know exact card height
  ctx.font = `800 ${headlineSize}px ${FONT_DISPLAY}`;
  const headlineLineH = headlineSize * 1.16;
  const headlineLines = wrapText(ctx, slide.headline, textMaxW, isVertical ? 5 : 3);

  let visibleHeadline = slide.headline;
  if (motion.clipMode === 'typewriter') {
    const count = Math.ceil(slide.headline.length * motion.clipProgress);
    visibleHeadline = slide.headline.slice(0, count);
  }
  const renderedHeadlineLines =
    motion.clipMode === 'typewriter'
      ? wrapText(ctx, visibleHeadline || ' ', textMaxW, isVertical ? 5 : 3)
      : headlineLines;

  ctx.font = `500 ${bodySize}px ${FONT_BODY}`;
  const bodyLineH = bodySize * 1.48;
  const bodyLines = slide.body ? wrapText(ctx, slide.body, textMaxW, isVertical ? 5 : 3) : [];

  const tagBlockH = tagSize * 1.8;
  const gapAfterTag = unit * 0.022;
  const gapAfterHeadline = bodyLines.length > 0 ? unit * 0.028 : 0;
  const dividerH = bodyLines.length > 0 ? Math.max(3, unit * 0.006) : 0;
  const headlineBlockH = headlineLines.length * headlineLineH;
  const bodyBlockH = bodyLines.length * bodyLineH;

  const totalCardH =
    cardPadY * 2 +
    tagBlockH +
    gapAfterTag +
    headlineBlockH +
    (bodyLines.length > 0 ? gapAfterHeadline + dividerH + gapAfterHeadline * 0.8 + bodyBlockH : 0);

  const cardX = padX;
  let cardY = topSafe + (availH - totalCardH) * 0.5;
  if (slide.layout === 'lower-third' && !isVertical) {
    cardY = height - bottomSafe - totalCardH - unit * 0.02;
  } else if (slide.layout === 'breaking') {
    cardY = topSafe + (availH - totalCardH) * 0.48;
  }
  const minCardY = topSafe;
  const maxCardY = Math.max(minCardY, height - bottomSafe - totalCardH);
  cardY = Math.max(minCardY, Math.min(maxCardY, cardY));

  ctx.save();

  // Apply center-out split curtain clip if active
  if (motion.clipMode === 'split-curtain') {
    const halfH = (totalCardH / 2 + unit * 0.06) * motion.clipProgress;
    const midY = cardY + totalCardH / 2;
    ctx.beginPath();
    ctx.rect(0, midY - halfH, width, halfH * 2);
    ctx.clip();
  }

  // Apply transform around card center
  const centerX = cardX + maxContentW / 2;
  const centerY = cardY + totalCardH / 2;
  ctx.globalAlpha = motion.alpha;
  ctx.translate(centerX + motion.offsetX, centerY + motion.offsetY);
  if (motion.skewX !== 0) {
    ctx.transform(1, 0, motion.skewX, 1, 0, 0);
  }
  ctx.scale(motion.scale, motion.scale);
  ctx.translate(-centerX, -centerY);

  // Subtle shadow glow behind card
  if (fx.textShadowGlow > 0) {
    ctx.shadowColor = theme.isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = Math.round(unit * 0.055 * fx.textShadowGlow);
    ctx.shadowOffsetY = Math.round(unit * 0.014);
  }

  // Broadcast graphic panel backdrop
  const isBreakingLayout = slide.layout === 'breaking';
  const radius = Math.max(4, unit * 0.012);
  drawRoundedRect(ctx, cardX, cardY, maxContentW, totalCardH, radius);
  ctx.fillStyle = theme.surface;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Crisp hairline frame
  ctx.strokeStyle = isBreakingLayout ? theme.accent : theme.surfaceBorder;
  ctx.lineWidth = Math.max(1.5, unit * (isBreakingLayout ? 0.004 : 0.0022));
  ctx.stroke();

  // Left vertical broadcast rail accent (classic newsroom graphic signature)
  const railW = Math.max(6, unit * 0.014);
  ctx.fillStyle = isBreakingLayout ? theme.accentSecondary : theme.accent;
  ctx.fillRect(cardX, cardY, railW, totalCardH);

  // Kinetic light sweep sheen across the headline card during entrance
  if (fx.lightSweep && enterProgress > 0.05 && enterProgress < 0.98) {
    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, maxContentW, totalCardH, radius);
    ctx.clip();

    const sheenX = cardX + maxContentW * motion.sweepX;
    const sheenW = maxContentW * 0.28;
    const sheenGrad = ctx.createLinearGradient(sheenX, cardY, sheenX + sheenW, cardY + totalCardH * 0.4);
    sheenGrad.addColorStop(0, 'transparent');
    sheenGrad.addColorStop(0.5, theme.isLight ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.16)');
    sheenGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(sheenX - sheenW, cardY, sheenW * 3, totalCardH);
    ctx.restore();
  }

  // Draw Tag Strip + Slide Index
  let cursorY = cardY + cardPadY;
  const textX = cardX + cardPadX + railW * 0.4;

  const tagLabel = (slide.tag || 'HEADLINE').toUpperCase();
  ctx.font = `800 ${tagSize}px ${FONT_DISPLAY}`;
  const tagTextW = ctx.measureText(tagLabel).width;
  const tagBoxW = tagTextW + tagSize * 1.4;

  ctx.fillStyle = isBreakingLayout ? theme.accent : theme.accentSecondary;
  ctx.fillRect(textX, cursorY, tagBoxW, tagBlockH);

  ctx.fillStyle = isBreakingLayout ? theme.textOnAccent : theme.isLight ? '#FFFFFF' : '#0B0E14';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(tagLabel, textX + tagSize * 0.7, cursorY + tagBlockH / 2 + 1);

  // Subtle unboxed slide index counter on the far right of tag row
  ctx.font = `500 ${Math.max(11, tagSize * 0.85)}px ${FONT_MONO}`;
  ctx.fillStyle = theme.textSecondary;
  ctx.textAlign = 'right';
  ctx.fillText(
    `${String(slideIndex + 1).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`,
    cardX + maxContentW - cardPadX,
    cursorY + tagBlockH / 2 + 1,
  );

  cursorY += tagBlockH + gapAfterTag;

  // Draw Quote decorative glyph if quote layout
  if (slide.layout === 'quote') {
    ctx.save();
    ctx.fillStyle = theme.accent;
    ctx.globalAlpha = motion.alpha * 0.35;
    ctx.font = `800 ${headlineSize * 1.6}px ${FONT_DISPLAY}`;
    ctx.textAlign = 'right';
    ctx.fillText('”', cardX + maxContentW - cardPadX * 0.7, cursorY + headlineSize * 0.4);
    ctx.restore();
  }

  // Draw Headline lines
  ctx.font = `800 ${headlineSize}px ${FONT_DISPLAY}`;
  ctx.fillStyle = theme.textPrimary;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  for (let i = 0; i < renderedHeadlineLines.length; i++) {
    const lineY = cursorY + i * headlineLineH;
    let lineText = renderedHeadlineLines[i];
    if (
      motion.clipMode === 'typewriter' &&
      i === renderedHeadlineLines.length - 1 &&
      Math.floor(localTime * 6) % 2 === 0 &&
      enterProgress < 1
    ) {
      lineText += ' ▌';
    }
    ctx.fillText(lineText, textX, lineY);
  }

  cursorY += headlineBlockH;

  // Draw Body strap if present
  if (bodyLines.length > 0) {
    cursorY += gapAfterHeadline;

    // Animated expanding accent divider line
    const lineProg = easeOutCubic(clamp01((enterProgress - 0.12) * 1.4));
    ctx.fillStyle = theme.accent;
    ctx.fillRect(textX, cursorY, textMaxW * 0.42 * lineProg, dividerH);
    cursorY += dividerH + gapAfterHeadline * 0.8;

    ctx.font = `500 ${bodySize}px ${FONT_BODY}`;
    ctx.fillStyle = theme.textSecondary;
    ctx.globalAlpha = motion.alpha * clamp01((enterProgress - 0.08) * 1.8);

    for (let i = 0; i < bodyLines.length; i++) {
      ctx.fillText(bodyLines[i], textX, cursorY + i * bodyLineH);
    }
  }

  ctx.restore();

  // Breaking impact flash overlay when slide arrives
  if (fx.flashImpact && localTime < 0.28) {
    const flashAlpha = (1 - localTime / 0.28) * (slide.layout === 'breaking' ? 0.24 : 0.12);
    ctx.save();
    ctx.fillStyle = slide.layout === 'breaking' ? theme.accent : '#FFFFFF';
    ctx.globalAlpha = flashAlpha;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

const scanlineTileCache = new Map<string, HTMLCanvasElement>();

function getScanlineTile(height: number, isLight: boolean): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const step = Math.max(3, Math.round(height / 240));
  const key = `${step}-${isLight ? 'l' : 'd'}`;
  const existing = scanlineTileCache.get(key);
  if (existing) return existing;

  const tile = document.createElement('canvas');
  tile.width = 4;
  tile.height = step * 2;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.fillStyle = isLight ? 'rgba(0,0,0,0.02)' : 'rgba(0,0,0,0.12)';
  tctx.fillRect(0, 0, 4, 1);
  scanlineTileCache.set(key, tile);
  return tile;
}

function drawAtmosphere(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: BroadcastTheme,
  fx: FxSettings,
) {
  // Broadcast scanlines (cached single pattern fill call)
  if (fx.scanlines) {
    const tile = getScanlineTile(height, theme.isLight);
    if (tile) {
      const pattern = ctx.createPattern(tile, 'repeat');
      if (pattern) {
        ctx.save();
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    }
  }

  // Vignette framing
  if (fx.vignette) {
    const vig = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.34,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72,
    );
    vig.addColorStop(0, 'transparent');
    vig.addColorStop(1, theme.isLight ? 'rgba(15, 23, 42, 0.18)' : 'rgba(0, 0, 0, 0.5)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }
}

function drawImageFitted(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number,
  fit: 'cover' | 'contain',
) {
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  if (imgW <= 0 || imgH <= 0) return;

  const imgRatio = imgW / imgH;
  const frameRatio = width / height;

  if (fit === 'cover') {
    let drawW = width;
    let drawH = height;
    if (imgRatio > frameRatio) {
      drawH = height;
      drawW = height * imgRatio;
    } else {
      drawW = width;
      drawH = width / imgRatio;
    }
    ctx.drawImage(img, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
  } else {
    let drawW = width;
    let drawH = height;
    if (imgRatio > frameRatio) {
      drawW = width;
      drawH = width / imgRatio;
    } else {
      drawH = height;
      drawW = height * imgRatio;
    }
    ctx.drawImage(img, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
  }
}

function drawSlideImageLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  slide: Slide,
  img: HTMLImageElement,
  localTime: number,
  slideIndex: number,
  fx: FxSettings,
  isMixedWithText: boolean,
) {
  const transDur = Math.min(fx.transitionSpeed, slide.duration * 0.35);
  const exitDur = Math.min(0.42, slide.duration * 0.2);
  const enterProgress = transDur > 0 ? clamp01(localTime / transDur) : 1;
  const exitProgress = exitDur > 0 ? clamp01((localTime - (slide.duration - exitDur)) / exitDur) : 0;
  const lifeProgress = slide.duration > 0 ? clamp01(localTime / slide.duration) : 0;

  const motion = computeMotion(
    slide.animation === 'typewriter' ? 'zoom-burst' : slide.animation,
    enterProgress,
    exitProgress,
    width,
    height,
  );

  const fit = slide.imageFit ?? 'cover';
  const kenBurns = slide.imageKenBurns !== false;
  const kbZoom = kenBurns ? 1 + lifeProgress * 0.09 : 1;
  const kbDir = slideIndex % 2 === 0 ? 1 : -1;
  const kbPanX = kenBurns ? kbDir * (lifeProgress - 0.5) * width * 0.03 : 0;

  ctx.save();

  if (motion.clipMode === 'split-curtain') {
    const halfH = (height / 2) * motion.clipProgress;
    const midY = height / 2;
    ctx.beginPath();
    ctx.rect(0, midY - halfH, width, halfH * 2);
    ctx.clip();
  }

  ctx.globalAlpha = motion.alpha;
  ctx.translate(width / 2 + motion.offsetX * 0.55, height / 2 + motion.offsetY * 0.55);
  ctx.scale(motion.scale, motion.scale);
  ctx.translate(-width / 2, -height / 2);

  // Soft dark background behind 'contain' photos so letterboxing feels broadcast-grade
  if (fit === 'contain') {
    ctx.save();
    ctx.globalAlpha = motion.alpha * 0.32;
    ctx.translate(width / 2, height / 2);
    ctx.scale(1.12, 1.12);
    ctx.translate(-width / 2, -height / 2);
    drawImageFitted(ctx, img, width, height, 'cover');
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,0.52)';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.save();
  ctx.translate(width / 2 + kbPanX, height / 2);
  ctx.scale(kbZoom, kbZoom);
  ctx.translate(-width / 2, -height / 2);
  drawImageFitted(ctx, img, width, height, fit);
  ctx.restore();

  // Measured contrast scrim when overlaying broadcast text on top of image
  if (isMixedWithText) {
    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, 'rgba(6, 10, 18, 0.38)');
    scrim.addColorStop(0.5, 'rgba(6, 10, 18, 0.52)');
    scrim.addColorStop(1, 'rgba(6, 10, 18, 0.78)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

export function renderBroadcastFrame(params: RenderParams) {
  const {
    ctx,
    width,
    height,
    globalTime,
    totalDuration,
    slide,
    slideIndex,
    totalSlides,
    localTime,
    theme,
    fx,
    branding,
    tickerText,
    audioLevel = 0,
    slideImage = null,
  } = params;

  const hasLoadedImage = Boolean(
    slideImage && slideImage.complete && (slideImage.naturalWidth || slideImage.width) > 0,
  );
  const effectiveMode = slide.mediaMode ?? (hasLoadedImage ? 'both' : 'text');
  const showImage = hasLoadedImage && (effectiveMode === 'image' || effectiveMode === 'both');
  const showTextCard = effectiveMode === 'text' || effectiveMode === 'both' || !hasLoadedImage;

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  drawBackground(ctx, width, height, globalTime, theme, fx);
  if (showImage && slideImage) {
    drawSlideImageLayer(
      ctx,
      width,
      height,
      slide,
      slideImage,
      localTime,
      slideIndex,
      fx,
      showTextCard,
    );
  }
  if (fx.audioReactive && audioLevel > 0.05) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.18, audioLevel * 0.16);
    const pulseGrad = ctx.createRadialGradient(
      width / 2,
      height / 2,
      0,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.65,
    );
    pulseGrad.addColorStop(0, theme.accent);
    pulseGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = pulseGrad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  if (showTextCard) {
    drawSlideContent(ctx, width, height, slide, slideIndex, totalSlides, localTime, theme, fx);
  } else if (fx.flashImpact && localTime < 0.28) {
    // Keep subtle impact flash on image-only transitions too
    const flashAlpha = (1 - localTime / 0.28) * 0.16;
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.globalAlpha = flashAlpha;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  drawTopTicker(ctx, width, height, globalTime, theme, fx, branding, tickerText);
  drawTopBug(ctx, width, height, globalTime, theme, fx, branding);
  drawAudioEqualizer(ctx, width, height, globalTime, theme, fx, audioLevel);
  drawBottomTicker(ctx, width, height, globalTime, totalDuration, theme, fx, branding, tickerText);
  drawAtmosphere(ctx, width, height, theme, fx);

  ctx.restore();
}
