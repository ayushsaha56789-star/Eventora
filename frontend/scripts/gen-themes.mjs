// Generates src/themes.css: the colour tokens for every theme (grape, sunset, ocean, matcha) in
// light and dark mode, from OKLCH recipes, fitted into the sRGB gamut and written as hex.
// It also checks WCAG contrast for the pairs the UI relies on and exits non-zero if one fails.
//
//   node scripts/gen-themes.mjs          (from frontend/)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// brand: the one colour of the chrome (buttons, links, selection). accent sits 8 degrees away, so a
// brand-to-accent fill reads as one colour with a slight tone shift, never as a rainbow. pop is
// marigold, the festive touch in small doses (the date tile, a rating star, the logo dot).
const THEMES = {
  grape: { label: 'Grape', brand: 322, accent: 330, pop: 75 },
  sunset: { label: 'Sunset', brand: 34, accent: 42, pop: 86 },
  ocean: { label: 'Ocean', brand: 252, accent: 260, pop: 75 },
  matcha: { label: 'Matcha', brand: 152, accent: 160, pop: 80 },
};
const DEFAULT_THEME = 'grape';

// [lightness, chroma] per step. Chroma is the most we ask for; the gamut fit lowers it. Chroma is
// capped low on purpose: deep, inky colours instead of neon.
const RAMP = {
  light: {
    50: [0.972, 0.012], 100: [0.945, 0.026], 200: [0.9, 0.05], 300: [0.82, 0.085],
    400: [0.71, 0.12], 500: [0.61, 0.145], 600: [0.51, 0.155], 700: [0.44, 0.14],
    800: [0.37, 0.115], 900: [0.29, 0.085], 950: [0.22, 0.055],
  },
  // Dark mode: low steps become dark tints, 700+ become light tints for text on dark surfaces,
  // and 600 stays a mid-tone so white text on brand fills keeps AA contrast.
  dark: {
    50: [0.255, 0.03], 100: [0.29, 0.045], 200: [0.35, 0.065], 300: [0.45, 0.09],
    400: [0.63, 0.12], 500: [0.69, 0.125], 600: [0.53, 0.14], 700: [0.82, 0.085],
    800: [0.87, 0.062], 900: [0.92, 0.04], 950: [0.96, 0.02],
  },
};

// Neutrals are the same warm paper ramp in every theme (hue 75, very low chroma), so the pages read
// like an invitation card or a planner's notebook and only the brand colour changes per theme.
// lavender is kept as a name for the raised step, so older templates still get a quiet panel.
const PAPER = 75;
function neutrals(mode, t) {
  const p = PAPER;
  if (mode === 'light') {
    return {
      cream: [0.973, 0.007, p], surface: [0.993, 0.003, p], raised: [0.948, 0.009, p],
      ink: [0.225, 0.012, 60], 'ink-soft': [0.415, 0.015, 65], 'ink-mute': [0.5, 0.014, 65],
      line: [0.912, 0.008, p], edge: [0.85, 0.011, p],
      lavender: [0.948, 0.009, p], peach: [0.955, 0.022, 72], 'peach-strong': [0.86, 0.06, 68],
      blush: [0.952, 0.016, 15], 'blush-strong': [0.62, 0.16, 18], night: [0.2, 0.009, 60],
      success: [0.5, 0.11, 155], 'success-soft': [0.952, 0.03, 155], 'success-strong': [0.5, 0.11, 155],
      warning: [0.5, 0.1, 65], 'warning-soft': [0.958, 0.04, 85], danger: [0.5, 0.165, 27],
      'danger-soft': [0.948, 0.03, 20], 'danger-strong': [0.5, 0.165, 27],
      shadow: [0.25, 0.01, 60], glow: [0.25, 0.01, 60],
      'pop-400': [0.8, 0.135, t.pop], 'pop-600': [0.6, 0.13, t.pop - 10],
    };
  }
  return {
    cream: [0.178, 0.006, p], surface: [0.212, 0.007, p], raised: [0.252, 0.008, p],
    ink: [0.94, 0.012, p], 'ink-soft': [0.79, 0.012, p], 'ink-mute': [0.69, 0.012, p],
    line: [0.29, 0.008, p], edge: [0.37, 0.01, p],
    lavender: [0.252, 0.008, p], peach: [0.265, 0.02, 65], 'peach-strong': [0.4, 0.05, 62],
    blush: [0.262, 0.02, 15], 'blush-strong': [0.72, 0.13, 15], night: [0.2, 0.009, 60],
    success: [0.8, 0.12, 155], 'success-soft': [0.27, 0.04, 155], 'success-strong': [0.5, 0.11, 155],
    warning: [0.83, 0.11, 80], 'warning-soft': [0.28, 0.04, 70], danger: [0.75, 0.13, 22],
    'danger-soft': [0.27, 0.045, 20], 'danger-strong': [0.5, 0.165, 27],
    shadow: [0.05, 0.004, 60], glow: [0.05, 0.004, 60],
    'pop-400': [0.7, 0.12, t.pop], 'pop-600': [0.8, 0.12, t.pop],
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
  for (const bg of ['surface', 'cream', 'raised', 'lavender', 'peach', 'blush', 'brand-50', 'brand-100']) {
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
  need('blush-strong', 'surface', 3, 'icon');
  // In light mode brand-600 is also link and icon ink on the page.
  if (mode === 'light') need('brand-600', 'cream', 4.5, 'text');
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
