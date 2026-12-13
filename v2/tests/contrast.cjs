'use strict';
// Checks WCAG 2.x contrast for the colour tokens in style.css and portfolio-share.css,
// in both the light theme and the dark theme. Run: node contrast.cjs (no browser needed).
const { readFileSync } = require('node:fs');
const path = require('node:path');

const read = name => readFileSync(path.join(__dirname, '..', name), 'utf8');
const css = '\n' + read('style.css') + '\n' + read('portfolio-share.css');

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
  ...['canvas', 'paper', 'sunk', 'sunk-strong', 'field', 'soft', 'hover', 'attached', 'mark'].map(bg => ['ink', bg, text]),
  ...['canvas', 'paper', 'sunk', 'sunk-strong', 'field', 'soft'].map(bg => ['muted', bg, text]),
  ...['paper', 'sunk', 'sunk-strong', 'attached'].map(bg => ['accent-ink', bg, text]),
  ...['paper', 'sunk', 'canvas'].map(bg => ['focus', bg, text]),
  ['warn', 'paper', text], ['warn', 'sunk-strong', text],
  ['attached-ink', 'attached', text],
  ['on-lime', 'lime', text], ['on-lime-muted', 'lime', text], ['on-lime', 'lime-hover', text],
  ...['deep', 'teal', 'teal-hover'].map(bg => ['on-deep', bg, text]),
  ['on-deep-muted', 'deep', text], ['on-deep-muted', 'teal', text],
  ['lime', 'deep', ui], ['lime', 'teal', ui],
  ['field-rule', 'field', ui], ['field-rule', 'paper', ui],
  ['lime-rule', 'paper', ui],
  ...['series-0', 'series-1', 'series-2', 'series-3', 'series-other'].map(fg => [fg, 'paper', ui]),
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
