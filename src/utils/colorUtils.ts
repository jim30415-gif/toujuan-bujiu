/**
 * Pure color helpers for custom mind-map node cards, text colors,
 * freehand brush colors, and translucent highlighters.
 */

export const COLOR_WHEEL_GRADIENT =
  'conic-gradient(from 0deg, #E85D5D, #F2B84B, #6BBF7A, #5B9BE0, #9B74D6, #E85D8D, #E85D5D)';

export const LIGHT_SURFACE_INK = '#221F1D';
export const LIGHT_SURFACE_PLACEHOLDER = 'rgba(34, 31, 29, 0.52)';
export const DARK_SURFACE_INK = '#F7F4EE';
export const DARK_SURFACE_PLACEHOLDER = 'rgba(247, 244, 238, 0.65)';

export interface RgbChannels {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function byteToHex(n: number): string {
  return clampByte(n).toString(16).padStart(2, '0').toUpperCase();
}

/**
 * Normalizes `#RGB` or `#RRGGBB` strings into uppercase `#RRGGBB`.
 * Returns `null` if empty or not a valid hex color.
 */
export function normalizeHexColor(value: string | undefined | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const shortMatch = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const fullMatch = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
  if (fullMatch) {
    return `#${fullMatch[1].toUpperCase()}`;
  }
  return null;
}

export function hexToRgb(hex: string): RgbChannels | null {
  const norm = normalizeHexColor(hex);
  if (!norm) return null;
  const intVal = Number.parseInt(norm.slice(1), 16);
  return {
    r: (intVal >> 16) & 255,
    g: (intVal >> 8) & 255,
    b: intVal & 255,
  };
}

export function rgbToHex({ r, g, b }: RgbChannels): string {
  return `#${byteToHex(r)}${byteToHex(g)}${byteToHex(b)}`;
}

/**
 * Computes WCAG 2.x relative luminance to decide whether white ink
 * or dark charcoal ink provides stronger contrast on a custom node fill.
 */
export function isDarkHexColor(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const luminance =
    0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
  return luminance < 0.32;
}

/**
 * Derives a refined companion border color for a custom node background:
 * subtly darkened on light/pastel cards, subtly lifted on dark cards.
 */
export function deriveNodeBorderColor(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#DFD8CE';
  const dark = isDarkHexColor(hex);
  const target = dark ? { r: 255, g: 255, b: 255 } : { r: 34, g: 31, b: 29 };
  const weight = dark ? 0.24 : 0.22;
  return rgbToHex({
    r: rgb.r + (target.r - rgb.r) * weight,
    g: rgb.g + (target.g - rgb.g) * weight,
    b: rgb.b + (target.b - rgb.b) * weight,
  });
}

/**
 * Converts a picked `#RRGGBB` color into a translucent highlighter `rgba(...)` string.
 */
export function hexToHighlighterRgba(hex: string, alpha = 0.52): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(247, 227, 140, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

/**
 * Converts either `#HEX` or `rgb()/rgba()` into a lowercase `#rrggbb` string
 * safe for `<input type="color" value={...} />`.
 */
export function colorStringToHexInput(color: string | undefined | null, fallback = '#221F1D'): string {
  const direct = normalizeHexColor(color);
  if (direct) return direct.toLowerCase();

  if (color) {
    const rgbaMatch = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(color);
    if (rgbaMatch) {
      return rgbToHex({
        r: Number(rgbaMatch[1]),
        g: Number(rgbaMatch[2]),
        b: Number(rgbaMatch[3]),
      }).toLowerCase();
    }
  }
  return (normalizeHexColor(fallback) ?? '#221F1D').toLowerCase();
}

/**
 * Compares two color strings (hex or rgba) case-insensitively and ignoring spaces.
 */
export function colorsMatch(a: string | undefined | null, b: string | undefined | null): boolean {
  if (!a || !b) return !a && !b;
  const normA = normalizeHexColor(a);
  const normB = normalizeHexColor(b);
  if (normA && normB) return normA === normB;
  return a.replace(/\s+/g, '').toLowerCase() === b.replace(/\s+/g, '').toLowerCase();
}
