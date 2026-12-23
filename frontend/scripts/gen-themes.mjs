// Generates src/themes.css: the colour tokens for every theme (grape, sunset, ocean, matcha) in
// light and dark mode, from OKLCH recipes, fitted into the sRGB gamut and written as hex.
// It also checks WCAG contrast for the pairs the UI relies on and exits non-zero if one fails.
//
//   node scripts/gen-themes.mjs          (from frontend/)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const THEMES = {
  grape: { label: 'Grape', brand: 297, accent: 350, pop: 55 },
  sunset: { label: 'Sunset', brand: 36, accent: 352, pop: 75 },
  ocean: { label: 'Ocean', brand: 255, accent: 205, pop: 170 },
  matcha: { label: 'Matcha', brand: 150, accent: 190, pop: 115 },
};
const DEFAULT_THEME = 'grape';

// [lightness, chroma] per step. Chroma is the most we ask for; the gamut fit lowers it.
const RAMP = {
  light: {
    50: [0.975, 0.016], 100: [0.945, 0.036], 200: [0.895, 0.07], 300: [0.82, 0.12],
    400: [0.71, 0.17], 500: [0.62, 0.2], 600: [0.54, 0.21], 700: [0.46, 0.19],
    800: [0.38, 0.15], 900: [0.29, 0.11], 950: [0.21, 0.07],
  },
  // Dark mode: low steps become dark tints, 700+ become light tints for text on dark surfaces,
  // and 600 stays a mid-tone so white text on brand fills keeps AA contrast.
  dark: {
    50: [0.24, 0.05], 100: [0.28, 0.07], 200: [0.34, 0.09], 300: [0.44, 0.12],
    400: [0.6, 0.16], 500: [0.66, 0.17], 600: [0.54, 0.19], 700: [0.82, 0.11],
    800: [0.87, 0.08], 900: [0.92, 0.05], 950: [0.96, 0.03],
  },
};

function neutrals(mode, t) {
  const b = t.brand;
  if (mode === 'light') {
    return {
      cream: [0.982, 0.014, b], surface: [1, 0, 0], ink: [0.22, 0.03, b], 'ink-soft': [0.38, 0.035, b],
      'ink-mute': [0.48, 0.03, b], line: [0.91, 0.025, b], edge: [0.84, 0.04, b],
      lavender: [0.95, 0.03, b], peach: [0.955, 0.035, 60], 'peach-strong': [0.86, 0.08, 52],
      blush: [0.945, 0.035, 355], 'blush-strong': [0.8, 0.11, 355], night: [0.19, 0.04, b],
      success: [0.5, 0.12, 155], 'success-soft': [0.95, 0.04, 155], 'success-strong': [0.5, 0.12, 155],
      warning: [0.5, 0.11, 65], 'warning-soft': [0.96, 0.05, 85], danger: [0.5, 0.18, 27],
      'danger-soft': [0.94, 0.04, 20], 'danger-strong': [0.5, 0.18, 27],
      shadow: [0.3, 0.08, b], glow: [0.6, 0.2, b],
      'pop-400': [0.78, 0.15, t.pop], 'pop-600': [0.62, 0.17, t.pop],
    };
  }
  return {
    cream: [0.155, 0.02, b], surface: [0.205, 0.025, b], ink: [0.965, 0.01, b], 'ink-soft': [0.86, 0.02, b],
    'ink-mute': [0.74, 0.025, b], line: [0.29, 0.03, b], edge: [0.38, 0.04, b],
    lavender: [0.27, 0.05, b], peach: [0.28, 0.04, 50], 'peach-strong': [0.4, 0.08, 50],
    blush: [0.27, 0.05, 355], 'blush-strong': [0.72, 0.14, 355], night: [0.19, 0.04, b],
    success: [0.8, 0.14, 155], 'success-soft': [0.27, 0.05, 155], 'success-strong': [0.5, 0.12, 155],
    warning: [0.83, 0.13, 80], 'warning-soft': [0.28, 0.05, 70], danger: [0.74, 0.15, 22],
    'danger-soft': [0.27, 0.06, 20], 'danger-strong': [0.5, 0.18, 27],
    shadow: [0.05, 0.02, b], glow: [0.62, 0.2, b],
    'pop-400': [0.6, 0.14, t.pop], 'pop-600': [0.8, 0.14, t.pop],
  };
}

// ---- OKLCH -> sRGB ---------------------------------------------------------------------------
function oklchToLinear(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
const inGamut = (rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
function fit(L, C, h) {
  if (inGamut(oklchToLinear(L, C, h))) return oklchToLinear(L, C, h);
  let lo = 0, hi = C;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToLinear(L, mid, h))) lo = mid; else hi = mid;
  }
  return oklchToLinear(L, lo, h);
}
const encode = (v) => {
  v = Math.min(1, Math.max(0, v));
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
};
const hex = (lin) => '#' + lin.map((v) => Math.round(encode(v) * 255).toString(16).padStart(2, '0')).join('');
const fromHex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
const lum = (h) => { const [r, g, b] = fromHex(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// ---- Build ------------------------------------------------------------------------------------
function build(mode, t) {
  const out = {};
  for (const [name, hue] of [['brand', t.brand], ['accent', t.accent]]) {
    for (const [step, [L, C]] of Object.entries(RAMP[mode])) {
      let l = L;
      let value = hex(fit(l, C, hue));
      // Fills that carry white text must keep 4.5:1; darken until they do.
      if (step === '600') {
        while (contrast(value, '#ffffff') < 4.6) { l -= 0.005; value = hex(fit(l, C, hue)); }
      }
      out[`${name}-${step}`] = value;
    }
  }
  for (const [name, [L, C, h]] of Object.entries(neutrals(mode, t))) out[name] = hex(fit(L, C, h));
  // Stickers put night text on pop-400: keep 4.5:1 by lightening pop-400 until they do.
  let [popL, popC, popH] = neutrals(mode, t)['pop-400'];
  while (contrast(out['pop-400'], out.night) < 4.6) { popL += 0.005; out['pop-400'] = hex(fit(popL, popC, popH)); }
  return out;
}

const failures = [];
function check(theme, mode, c) {
  const need = (fg, bg, min, what) => {
    const r = contrast(c[fg] ?? fg, c[bg] ?? bg);
    if (r < min) failures.push(`${theme}/${mode}: ${what} ${fg} on ${bg} = ${r.toFixed(2)} (< ${min})`);
  };
  for (const bg of ['surface', 'cream', 'lavender', 'peach', 'blush', 'brand-50', 'brand-100']) {
    for (const fg of ['ink', 'ink-soft', 'ink-mute', 'brand-700', 'brand-800']) need(fg, bg, 4.5, 'text');
  }
  for (const s of ['success', 'warning', 'danger']) {
    need(s, `${s}-soft`, 4.5, 'status');
    need(s, 'surface', 4.5, 'status');
    need('#ffffff', `${s}-strong`, 4.5, 'fill');
  }
  for (const f of ['brand-600', 'accent-600', 'night']) need('#ffffff', f, 4.5, 'fill');
  need('pop-600', 'cream', 3, 'large');
  need('night', 'pop-400', 4.5, 'text');
  need('accent-700', 'surface', 4.5, 'text');
}

const header = `/*
 * Colour tokens for every theme, light and dark. GENERATED by scripts/gen-themes.mjs; edit the
 * recipes there and re-run it (node scripts/gen-themes.mjs) instead of editing this file.
 * Default: ${DEFAULT_THEME}, light. Others: html[data-theme='…'] and html.dark. A .dark class on any
 * element also gives that subtree the dark tokens (footer, bands over photos and video).
 */\n`;
const block = (sel, vars, extra = '') =>
  `${sel} {\n${extra}${Object.entries(vars).map(([k, v]) => `  --color-${k}: ${v};`).join('\n')}\n}\n`;

let css = header;
const meta = {};
for (const [name, t] of Object.entries(THEMES)) {
  for (const mode of ['light', 'dark']) {
    const c = build(mode, t);
    check(name, mode, c);
    meta[`${name}-${mode}`] = c.cream;
    const sel =
      name === DEFAULT_THEME
        ? mode === 'light' ? '@theme static' : ':root.dark, .dark'
        : mode === 'light'
          ? `:root[data-theme='${name}']`
          : `:root.dark[data-theme='${name}'], [data-theme='${name}'] .dark`;
    css += '\n' + block(sel, c, mode === 'dark' && name === DEFAULT_THEME ? '  color-scheme: dark;\n' : '');
  }
}

const target = fileURLToPath(new URL('../src/themes.css', import.meta.url));
writeFileSync(target, css);
console.log(`wrote ${target}`);

// The page colour per theme and mode, for <meta name="theme-color"> (mobile browser bars), and
// the swatch colours the theme picker shows.
const swatches = Object.fromEntries(
  Object.entries(THEMES).map(([name, t]) => {
    const c = build('light', t);
    return [name, [c['brand-600'], c['accent-500'], c['pop-400']]];
  }),
);
const ts = `// GENERATED by scripts/gen-themes.mjs. Do not edit by hand.

export const THEME_NAMES = ${JSON.stringify(Object.keys(THEMES))} as const;
export type ThemeName = (typeof THEME_NAMES)[number];
export const DEFAULT_THEME: ThemeName = '${DEFAULT_THEME}';

/** Page background per theme and mode, for <meta name="theme-color">. */
export const PAGE_COLORS: Record<ThemeName, { light: string; dark: string }> = ${JSON.stringify(
  Object.fromEntries(Object.keys(THEMES).map((n) => [n, { light: meta[`${n}-light`], dark: meta[`${n}-dark`] }])),
)};

/** Three colours per theme for the picker's swatch (brand, accent, pop). */
export const THEME_SWATCHES: Record<ThemeName, readonly [string, string, string]> = ${JSON.stringify(swatches)};
`;
const tsTarget = fileURLToPath(new URL('../src/app/core/theme/theme-colors.ts', import.meta.url));
mkdirSync(dirname(tsTarget), { recursive: true });
writeFileSync(tsTarget, ts);
console.log(`wrote ${tsTarget}`);
if (failures.length) {
  console.error('Contrast failures:\n  ' + failures.join('\n  '));
  process.exit(1);
}
console.log('all contrast checks pass');
