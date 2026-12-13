'use strict';
// Static checks for the about, privacy and terms pages: every local link and asset
// exists, and each page keeps the shared head and accessibility basics.
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const app = path.resolve(__dirname, '..');
const pages = ['landing.html', 'privacy.html', 'terms.html'];
const read = name => readFileSync(path.join(app, name), 'utf8');

for (const page of [...pages, 'index.html']) {
  test(page + ' links only to files that exist', () => {
    const html = read(page);
    for (const [, ref] of html.matchAll(/(?:href|src)="(\.\/[^"#?]*)/g)) {
      assert.ok(existsSync(path.join(app, ref)), page + ' refers to missing ' + ref);
    }
  });
}

for (const page of pages) {
  test(page + ' has the shared head, skip link and footer', () => {
    const html = read(page);
    assert.match(html, /<meta http-equiv="Content-Security-Policy"/);
    assert.match(html, /<meta name="color-scheme" content="light dark">/);
    assert.match(html, /<script src="\.\/theme\.js"><\/script>/);
    assert.match(html, /<a class="skip-link" href="#main">/);
    assert.match(html, /<main id="main"/);
    assert.equal(html.match(/<h1>/g)?.length, 1);
    assert.match(html, /<footer class="site-footer">/);
  });
}

test('the workspace footer links to the about, privacy and terms pages', () => {
  const html = read('index.html');
  for (const page of pages) assert.match(html, new RegExp('href="\\./' + page.replace('.', '\\.') + '"'));
});
