(() => {
  'use strict';

  // The legacy site redirects the stable entry to a versioned index without a
  // fragment of its own. Move to the sibling visitor document before mounting.
  if (/^\/lab\/skillbridge\/r-[a-f0-9]{12}\/(?:index\.html)?$/.test(location.pathname) &&
      /^#portfolio-v\d/.test(location.hash)) {
    const visitor = new URL('portfolio.html', location.href);
    visitor.hash = location.hash;
    document.documentElement.hidden = true;
    location.replace(visitor.href);
    return;
  }

  // The visitor page: everything it shows comes from the part of the address after
  // "#" and from GitHub's public API. It stores nothing.
  function mountVisitor(root) {
    const { decode } = window.SkillBridgePortfolioCodec;
    const { create, load } = window.SkillBridgePortfolioPage;
    const holder = root.querySelector('#public-portfolio-page');
    const message = root.querySelector('#public-portfolio-status');
    const availability = root.querySelector('#public-portfolio-availability');
    const retry = root.querySelector('#public-portfolio-retry');
    const plainTitle = document.title;
    let pending;

    async function fill(page, refs) {
      pending?.abort();
      const { signal } = pending = new AbortController();
      const unfinished = new Set();
      retry.hidden = true;
      await load(refs, { signal, onDetails(ref, details) {
        page.show(ref, details);
        if (['limited', 'unavailable'].includes(details.state) || details.problem === 'limited') unfinished.add(ref);
      } });
      if (signal.aborted || !unfinished.size) return;
      retry.hidden = false;
      retry.onclick = () => {
        for (const ref of unfinished) page.show(ref, { state: 'loading' });
        void fill(page, [...unfinished]);
      };
    }

    function render() {
      pending?.abort();
      const { data, error } = decode(location.hash);
      const page = create({ data: data ?? { n: '', h: '', a: '', l: [], r: [] } });
      page.list.id = 'public-projects';
      page.list.hidden = Boolean(error);
      holder.replaceChildren(page.root);
      root.dataset.state = error ? 'error' : 'ready';
      availability.hidden = Boolean(error);
      retry.hidden = true;
      message.hidden = !error;
      message.textContent = error ? error + ' Ask the sender for a new link.' : '';
      document.title = data?.n ? data.n + ', project portfolio' : plainTitle;
      if (data) void fill(page, data.r.map(([ref]) => ref));
    }

    document.querySelector('#public-portfolio-print').addEventListener('click', () => window.print());
    window.addEventListener('hashchange', render);
    render();
  }

  function mount() {
    const visitor = document.getElementById('public-portfolio');
    if (visitor) mountVisitor(visitor);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})();
