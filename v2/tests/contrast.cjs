'use strict';
// Checks WCAG 2.x contrast for the colour tokens in style.css, portfolio-share.css and resume.css,
// in both the light theme and the dark theme. Run: node contrast.cjs (no browser needed).
const { readFileSync } = require('node:fs');
const path = require('node:path');

const read = name => readFileSync(path.join(__dirname, '..', name), 'utf8');
const css = '\n' + read('style.css') + '\n' + read('portfolio-share.css') + '\n' + read('resume.css');

function block(selector) {
  const tokens = {};
  // Only top-level rules that start a line; media-query and print overrides are indented.
  const head = '\n' + selector + ' {';
  let at = 0;
  while ((at = css.indexOf(head, at)) !== -1) {
    const body = css.slice(at + head.length, css.indexOf('}', at));
    for (const [, name, value] of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) tokens[name] = value.trim();
    at += head.length;
  }
  return tokens;
}

const light = block(':root');
const dark = block(':root[data-theme="dark"]');
const themes = { light, dark: { ...light, ...dark } };

// The system-preference copy of the dark tokens must match the toggle copy.
let failures = 0;
const system = {};
for (const [, body] of css.matchAll(/:root:not\(\[data-theme="light"\]\) \{([^}]*)\}/g)) {
  for (const [, name, value] of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) system[name] = value.trim();
}
for (const name of new Set([...Object.keys(system), ...Object.keys(dark)])) {
  if (system[name] !== dark[name]) {
    failures += 1;
    console.log('FAIL dark token ' + name + ' differs between prefers-color-scheme and [data-theme="dark"]');
  }
}

function luminance(hex) {
  const value = hex.replace('#', '').slice(0, 6);
  const [r, g, b] = [0, 2, 4].map(i => parseInt(value.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

// [foreground, background, minimum]: 4.5 for body text, 3 for large text and UI boundaries.
const text = 4.5, ui = 3;
const pairs = [
  ...['canvas', 'paper', 'sunk', 'soft', 'hover', 'field', 'mark', 'brand-soft', 'signal-soft'].map(bg => ['ink', bg, text]),
  ...['canvas', 'paper', 'sunk', 'soft', 'field', 'hover', 'brand-soft'].map(bg => ['muted', bg, text]),
  ...['canvas', 'paper', 'sunk', 'soft', 'hover', 'brand-soft'].map(bg => ['brand-text', bg, text]),
  ['deep', 'on-deep', text], ['deep', 'on-deep-muted', text],
  ['brand-ink', 'brand', text], ['brand-ink', 'brand-hover', text],
  ['signal-ink', 'signal', text], ['signal-text', 'signal-soft', text], ['signal-text', 'paper', text],
  ...['paper', 'canvas', 'sunk', 'danger-soft'].map(bg => ['danger', bg, text]),
  ...['deep', 'deep-2'].flatMap(bg => [['on-deep', bg, text], ['on-deep-muted', bg, text], ['signal', bg, text], ['on-deep-rule', bg, ui]]),
  ...['canvas', 'paper', 'sunk', 'soft'].map(bg => ['focus', bg, ui]),
  ['field-rule', 'field', ui], ['field-rule', 'paper', ui],
  ['brand', 'paper', ui], ['brand', 'canvas', ui], ['brand', 'sunk', ui], ['brand', 'brand-soft', ui], ['danger-rule', 'paper', ui], ['signal-rule', 'paper', ui],
  ...['sheet', 'sheet-mark'].flatMap(bg => ['sheet-ink', 'sheet-muted', 'sheet-accent'].map(fg => [fg, bg, text])),
  ...['series-0', 'series-1', 'series-2', 'series-3', 'series-other'].flatMap(fg => [[fg, 'paper', ui], [fg, 'canvas', ui]]),
];

for (const [theme, tokens] of Object.entries(themes)) {
  for (const [fg, bg, minimum] of pairs) {
    const value = ratio(tokens['--' + fg], tokens['--' + bg]);
    const ok = value >= minimum;
    if (!ok) failures += 1;
    if (!ok || process.argv.includes('--verbose')) {
      console.log((ok ? 'ok  ' : 'FAIL') + ' ' + theme.padEnd(5) + ' ' + (fg + ' on ' + bg).padEnd(30) +
        value.toFixed(2) + ' (needs ' + minimum + ')');
    }
  }
}
console.log(failures ? failures + ' colour problem(s) found' : 'All ' + pairs.length * 2 + ' colour pairs meet WCAG AA');
process.exitCode = failures ? 1 : 0;
