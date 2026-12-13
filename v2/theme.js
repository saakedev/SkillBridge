'use strict';

// Colour theme: follows the system unless the visitor picks Light or Dark.
// Only an explicit choice is saved; returning to System removes the key.
(() => {
  const key = 'skillbridge-theme';
  const order = ['system', 'light', 'dark'];
  const labels = { system: 'System', light: 'Light', dark: 'Dark' };
  const root = document.documentElement;

  function stored() {
    try {
      const value = localStorage.getItem(key);
      return value === 'light' || value === 'dark' ? value : 'system';
    } catch {
      return 'system';
    }
  }

  function apply(choice) {
    if (choice === 'system') delete root.dataset.theme;
    else root.dataset.theme = choice;
    for (const button of document.querySelectorAll('[data-theme-toggle]')) {
      button.querySelector('[data-theme-label]').textContent = labels[choice];
      button.setAttribute('aria-label', 'Colour theme: ' + labels[choice] + '. Change theme');
    }
  }

  function choose(choice) {
    try {
      if (choice === 'system') localStorage.removeItem(key);
      else localStorage.setItem(key, choice);
    } catch {
      // Without storage the choice still applies until the page closes.
    }
    apply(choice);
  }

  apply(stored());
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(stored());
  });
  document.addEventListener('DOMContentLoaded', () => {
    apply(root.dataset.theme ?? 'system');
    for (const button of document.querySelectorAll('[data-theme-toggle]')) {
      button.addEventListener('click', () => {
        const current = root.dataset.theme ?? 'system';
        choose(order[(order.indexOf(current) + 1) % order.length]);
      });
    }
  });
})();
