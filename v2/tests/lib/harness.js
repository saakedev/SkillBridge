// Shared Chrome harness for the feature suites. Serves v2/ from a loopback
// server (same CSP as the main suite) and fails a scenario on page errors or
// unexpected network requests outside the GitHub API.
const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const { serve, launch } = require('../skillbridge.cjs');

function suite() {
  let host;
  let browser;
  before(async () => {
    host = await serve();
    browser = await launch();
  });
  after(async () => {
    await browser?.close();
    await new Promise(resolve => host?.server.close(resolve) ?? resolve());
  });

  function scenario(name, exercise, options = {}) {
    test(name, async () => {
      const context = await browser.newContext(options);
      context.setDefaultTimeout(5000);
      // Nothing in these suites may reach the real GitHub API.
      await context.route('https://api.github.com/**', route => route.abort('internetdisconnected'));
      const page = await context.newPage();
      const faults = [];
      const external = [];
      page.on('pageerror', error => faults.push(error.message));
      page.on('console', message => {
        if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) faults.push(message.text());
      });
      page.on('request', request => {
        const url = new URL(request.url());
        if (url.origin !== new URL(host.root).origin && url.origin !== 'https://api.github.com') external.push(request.url());
      });
      try {
        await exercise(page, host);
        assert.deepEqual(faults, []);
        assert.deepEqual(external, []);
      } finally {
        await context.close();
      }
    });
  }
  return { scenario, host: () => host };
}

module.exports = { suite };
