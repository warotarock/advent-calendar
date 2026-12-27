import { ThemeColors } from './theme';

export interface ResolvedGroupColors {
  background: string;
  border: string;
  label: string;
}

// Lightweight cache to avoid repeated canvas parsing
const colorCache = new Map<string, [number, number, number] | null>();
let cachedCtx: CanvasRenderingContext2D | null = null;

function getMeasuringContext(): CanvasRenderingContext2D | null {
  if (cachedCtx) return cachedCtx;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    cachedCtx = canvas.getContext('2d', { willReadFrequently: true });
  }
  return cachedCtx;
}

/**
 * Parses any CSS color string (web color name, hex, rgb, hsl, etc.) into [r, g, b].
 */
export function parseCssColor(colorStr: string): [number, number, number] | null {
  const trimmed = colorStr.trim().toLowerCase();
  if (colorCache.has(trimmed)) {
    return colorCache.get(trimmed)!;
  }

  const ctx = getMeasuringContext();
  if (!ctx) {
    // Fallback: simple hex matching if running outside DOM
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed)) {
      let hex = trimmed.slice(1);
      if (hex.length === 3) {
        hex = hex.split('').map((c) => c + c).join('');
      }
      const num = parseInt(hex, 16);
      const rgb: [number, number, number] = [(num >> 16) & 255, (num >> 8) & 255, num & 255];
      colorCache.set(trimmed, rgb);
      return rgb;
    }
    return null;
  }

  // Clear and test fillStyle
  ctx.fillStyle = '#000000';
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = trimmed;
  ctx.fillRect(0, 0, 1, 1);
  const data = ctx.getImageData(0, 0, 1, 1).data;
  const rgb: [number, number, number] = [data[0], data[1], data[2]];
  colorCache.set(trimmed, rgb);
  return rgb;
}

/**
 * Brightens a base RGB value towards 255.
 * factor between 0.0 (no change) and 1.0 (white).
 */
export function brightenRgb(
  [r, g, b]: [number, number, number],
  factor = 0.35
): [number, number, number] {
  return [
    Math.round(r + (255 - r) * factor),
    Math.round(g + (255 - g) * factor),
    Math.round(b + (255 - b) * factor),
  ];
}

/**
 * Resolves background, border, and label colors for a group.
 */
export function resolveGroupColors(
  color: string | undefined,
  explicitBorderColor: string | undefined,
  theme: ThemeColors,
  colorMode = 'dark'
): ResolvedGroupColors {
  if (!color) {
    return {
      background: theme.groupBg,
      border: explicitBorderColor || theme.groupBorder,
      label: theme.groupLabel,
    };
  }

  const trimmedColor = color.trim();
  const rgb = parseCssColor(trimmedColor);

  let bg: string;
  let border: string;
  let label: string;

  if (rgb) {
    const [r, g, b] = rgb;
    // If color already has an alpha (e.g. rgba(..., 0.x)), respect it
    if (trimmedColor.startsWith('rgba') || trimmedColor.startsWith('hsla')) {
      bg = trimmedColor;
    } else {
      // Automatic gentle translucent background
      const alpha = colorMode === 'light' ? 0.09 : 0.14;
      bg = 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
    }

    if (explicitBorderColor) {
      border = explicitBorderColor;
    } else {
      if (colorMode === 'light') {
        // Light mode: solid or slightly vibrant border
        border = 'rgba(' + r + ', ' + g + ', ' + b + ', 0.65)';
      } else {
        // Dark mode: brighten slightly to pop against dark backgrounds
        const [br, bgVal, bb] = brightenRgb([r, g, b], 0.3);
        border = 'rgba(' + br + ', ' + bgVal + ', ' + bb + ', 0.85)';
      }
    }

    if (colorMode === 'light') {
      label = 'rgb(' + Math.round(r * 0.7) + ', ' + Math.round(g * 0.7) + ', ' + Math.round(b * 0.7) + ')';
    } else {
      const [lr, lg, lb] = brightenRgb([r, g, b], 0.5);
      label = 'rgb(' + lr + ', ' + lg + ', ' + lb + ')';
    }
  } else {
    // Unparseable color string, pass directly
    bg = trimmedColor;
    border = explicitBorderColor || theme.groupBorder;
    label = theme.groupLabel;
  }

  return { background: bg, border, label };
}
