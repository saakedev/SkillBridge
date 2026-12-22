'use strict';

// The app shell: which view is on screen, its address, its heading, and short
// messages. Each view has its own fragment route (#/plan, #/jobs, #/jobs/<id>,
// #/resume, #/interview, #/interview/job ...) so it can be linked, reloaded
// and reached with back and forward. Fragments survive the legacy saake.dev 307
// and need no server rewrites.
window.SkillBridgeShell = (() => {
  const { byId, make } = window.SkillBridgeDom;

  // path: first part of the route. id: the section it shows. tabs: second part of
  // the route -> the name the view gives that tab ('' is the default tab).
  // item: what the second part looks like when it names one saved thing. The view
  // gets that name as its tab, and the navigation goes to the default tab.
  const views = {
    plan: { id: 'career', title: 'Career plan',
      description: 'See what your target role asks for, what your public work already shows and what to build next.' },
    jobs: { id: 'jobs', title: 'Jobs',
      description: 'What you applied to, what comes next and how each posting compares with your skills.',
      tabs: { '': 'list', add: 'add' }, item: /^[a-z]{10}$/ },
    portfolio: { id: 'showcase', title: 'Portfolio',
      description: 'Choose the projects that make your case, say what you did in each one, and share them as one page.' },
    resume: { id: 'resume-view', title: 'Résumé',
      description: 'Write it once, see the page as it prints, then send it as a PDF or a Word file.',
      tabs: { '': 'edit', check: 'check', compare: 'compare', preview: 'preview' } },
    interview: { id: 'interview', title: 'Interview prep',
      description: 'Find a real example for each requirement, then practise telling the story.',
      tabs: { '': 'workbench', job: 'sources', practice: 'practice', packet: 'packet' } },
  };
  const currentTab = {};
  for (const [path, view] of Object.entries(views)) if (view.tabs) currentTab[path] = '';
  let active;

  function parse(hash) {
    if (hash === '' || hash === '#' || hash === '#/') return { path: 'plan' };
    const match = /^#\/([a-z]+)(?:\/([a-z-]+))?\/?$/.exec(hash);
    if (!match || !Object.hasOwn(views, match[1])) return null;
    const [, path, tab = ''] = match;
    const { tabs, item } = views[path];
    if (tab && !(tabs && Object.hasOwn(tabs, tab)) && !item?.test(tab)) return null;
    return { path, tab: tabs ? tab : undefined };
  }

  const addressOf = (path, tab = currentTab[path]) => '#/' + path + (tab ? '/' + tab : '');

  // Views listen for skillbridge:view to update themselves when they come on screen.
  function show(path, focus = false) {
    active = path;
    const view = views[path];
    for (const [name, other] of Object.entries(views)) byId(other.id).hidden = name !== path;
    for (const link of document.querySelectorAll('[data-view]')) {
      if (link.dataset.view === path) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
      link.setAttribute('href', views[link.dataset.view].item ? addressOf(link.dataset.view, '') : addressOf(link.dataset.view));
    }
    document.body.dataset.view = path;
    byId('workspace-heading').textContent = view.title;
    byId('workspace-description').textContent = view.description;
    document.title = view.title + ' · SkillBridge';
    const tab = view.tabs?.[currentTab[path]] ?? currentTab[path];
    window.dispatchEvent(new CustomEvent('skillbridge:view', { detail: { path, tab, focus } }));
    if (focus && !view.tabs) byId('workspace-heading').focus({ preventScroll: true });
  }

  // Moves to a view and adds a history entry, unless it is already on screen.
  function open(path, { tab, focus = true } = {}) {
    if (tab !== undefined && views[path].tabs) currentTab[path] = tab;
    const address = addressOf(path);
    if (location.hash !== address) history.pushState(null, '', address);
    const changed = active !== path;
    show(path, focus);
    if (changed) window.scrollTo(0, 0);
  }

  // A view tells the shell that its own tab changed, by the view's name for it.
  function tabChanged(path, name) {
    const tab = Object.keys(views[path].tabs).find(key => views[path].tabs[key] === name);
    if (tab === undefined) return;
    currentTab[path] = tab;
    if (active !== path) return;
    const address = addressOf(path);
    if (location.hash !== address) history.pushState(null, '', address);
    for (const link of document.querySelectorAll('[data-view="' + path + '"]')) link.setAttribute('href', address);
  }

  function followLocation() {
    const route = parse(location.hash);
    if (!route) return;
    const sameTab = route.tab === undefined || route.tab === currentTab[route.path];
    if (route.path === active && sameTab) return;
    if (route.tab !== undefined) currentTab[route.path] = route.tab;
    show(route.path, true);
  }

  function start() {
    const route = parse(location.hash);
    if (route?.tab !== undefined) currentTab[route.path] = route.tab;
    show(route?.path ?? 'plan');
    window.addEventListener('popstate', followLocation);
    window.addEventListener('hashchange', followLocation);
  }

  const plainClick = event => event.button === 0 && !event.defaultPrevented &&
    !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

  document.addEventListener('click', event => {
    const anchor = event.target.closest?.('a[href^="#"]');
    const href = anchor?.getAttribute('href');
    if (!href || !plainClick(event)) return;
    if (href.startsWith('#/')) {
      const route = parse(href);
      if (!route) return;
      event.preventDefault();
      open(route.path, { tab: route.tab });
      return;
    }
    // In-page links (skip link, "Rehearse") move focus without replacing the
    // view's route in the address bar.
    let target;
    try {
      target = document.getElementById(decodeURIComponent(href.slice(1)));
    } catch {
      return;
    }
    if (!target) return;
    event.preventDefault();
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
    target.scrollIntoView({ block: 'start' });
    target.focus({ preventScroll: true });
  });

  function announce(message) {
    byId('announcement').textContent = message;
  }

  // A short confirmation in the corner, with an optional action such as Undo.
  function toast(message, { action, onAction, seconds = 5 } = {}) {
    const note = make('div', 'toast', make('span', '', message));
    let timer;
    const close = () => { clearTimeout(timer); note.remove(); };
    if (action) {
      const button = make('button', { type: 'button' }, action);
      button.addEventListener('click', () => { close(); onAction(); });
      note.append(button);
    }
    byId('toasts').replaceChildren(note);
    timer = setTimeout(close, (action ? Math.max(seconds, 8) : seconds) * 1000);
    return close;
  }

  // Deferred scripts have all run by now, so every view is listening.
  document.addEventListener('DOMContentLoaded', start);

  return { open, tabChanged, announce, toast, addressOf, get active() { return active; } };
})();
