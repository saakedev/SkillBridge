'use strict';

// The résumé as sheets of paper. The sheets on screen are the ones that print:
// real millimetres and points, scaled down to fit, with page breaks worked out
// here so that the preview and the PDF break in the same places.
//
//   breaks(boxes, height) -> index of the first box on each page. A box is
//     { top, bottom, keep }, where keep holds it on the page of the box after it.
//   create(host, bench) -> { draw(layout, options), mark(edit), setZoom(actual),
//     count, fill }. bench is any element on screen: the résumé is measured in
//     it, so the pages are right even while the preview itself is hidden.
window.SkillBridgeResumePaper = (() => {
  // ---- Page breaks ---------------------------------------------------------

  function breaks(boxes, height) {
    const starts = boxes.length ? [0] : [];
    let start = 0;
    for (let index = 0; index < boxes.length; index++) {
      while (index > start && boxes[index].bottom - boxes[start].top > height) {
        let at = index;
        while (at > start && boxes[at - 1].keep) at--;
        // A chain that fills the whole page has to break somewhere.
        start = at > start ? at : index;
        starts.push(start);
      }
    }
    return starts;
  }

  if (typeof document === 'undefined' || !window.SkillBridgeDom) return { breaks };
  const { make } = window.SkillBridgeDom;

  // ---- From layout to pieces -------------------------------------------------

  // A new tab, so that following a link never closes the editor.
  const anchor = (text, url) => url
    ? make('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text) : text;

  const shortAddress = url => url.replace(/^https?:\/\/(?:www\.)?/i, '').replace(/\/$/, '');

  // Each piece stays in one part: a heading, the top of an entry, one bullet.
  // `edit` names the part of the editor that a click on it opens.
  function piecesOf({ name, headline, contact, sections }) {
    const pieces = [];
    if (name || headline || contact.length) {
      pieces.push({ group: -1, key: 'basics', edit: 'basics', node: make('header', 'cv-head',
        name && make('h2', { className: 'cv-name', dataset: name.length > 26 ? { long: '' } : {} }, name),
        headline && make('p', 'cv-headline', headline),
        contact.length > 0 && make('ul', 'cv-contact', contact.map(({ text, url }) => make('li', '', anchor(text, url))))) });
    }
    sections.forEach(({ key, id: sectionId, heading, paragraphs = [], entries = [], groups = [], bullets = [] }, group) => {
      const add = (node, details) => pieces.push({ node, group, key, edit: key === 'summary' ? key : key + ':' + sectionId, ...details });
      const addBullets = (items, details) => items.forEach((text, index) => add(make('li', '', text),
        // The last two bullets travel together: one alone looks left behind.
        { ...details, bullet: true, keep: items.length > 2 && index === items.length - 2 }));
      add(make('h3', 'cv-heading', heading), { keep: true, ...(!sectionId && key !== 'summary' && { edit: key }) });
      for (const text of paragraphs) add(make('p', 'cv-text', text));
      for (const { id, label, items } of groups) {
        add(make('p', 'cv-group', label && make('strong', '', label + ': '), items.join(', ')), { edit: key + ':' + id });
      }
      addBullets(bullets);
      for (const { id, title, dates, url, detail, bullets: lines } of entries) {
        const details = { entry: id, edit: key + ':' + id };
        const address = shortAddress(url);
        // A long address would squeeze the title, so it gets a line of its own.
        const below = url && (dates || address.length > 44);
        const aside = dates || (url && !below && anchor(address, url));
        // Title, detail, dates: the order in which other programs read the PDF.
        add(make('div', 'cv-entry-head', make('div', 'cv-lead', make('h4', 'cv-title', anchor(title, url)), detail && make('p', 'cv-detail', detail)),
          below && make('p', 'cv-address', anchor(address, url)),
          aside && make('p', 'cv-aside', aside)), { ...details, keep: lines.length > 0 });
        addBullets(lines, details);
      }
    });
    return pieces;
  }

  // Puts pieces back into sections, entries and lists. The widest box that
  // belongs to one place in the editor carries its name.
  function compose(pieces) {
    const flow = make('div', 'cv-flow');
    let last = {};
    let section;
    let entry;
    let bullets;
    for (const piece of pieces) {
      const whole = piece.key === 'summary' || piece.key === 'extras' || piece.key === 'basics';
      const { edit } = piece;
      if (piece.group !== last.group) {
        section = make('div', { className: 'cv-section', dataset: { key: piece.key, ...(whole && { edit }) } });
        flow.append(section);
        entry = bullets = undefined;
      }
      if (piece.entry !== last.entry || !entry) {
        entry = piece.entry ? make('div', { className: 'cv-entry', dataset: { edit } }) : section;
        if (piece.entry) section.append(entry);
        bullets = undefined;
      }
      if (piece.bullet) {
        if (!bullets) {
          bullets = make('ul', 'cv-bullets');
          entry.append(bullets);
        }
        bullets.append(piece.node);
      } else {
        bullets = undefined;
        if (!whole && !piece.entry) piece.node.dataset.edit = edit;
        entry.append(piece.node);
      }
      last = piece;
    }
    return flow;
  }

  // ---- Drawing -------------------------------------------------------------

  function create(host, bench) {
    const ruler = make('div', { className: 'paper-ruler', 'aria-hidden': 'true' });
    const measure = make('div', 'paper paper-bench', ruler);
    const pages = make('div', 'paper-pages');
    const frame = make('div', 'paper-frame', pages);
    host.append(frame);
    bench.append(measure);
    let actual = false;
    let state = { count: 0, fill: 0 };

    // Transforms leave the layout alone, so lines break the same at any size.
    function fit() {
      const room = host.clientWidth;
      if (!room || !pages.offsetWidth) return;
      const scale = actual ? 1 : Math.min(1, room / pages.offsetWidth);
      pages.style.transform = scale === 1 ? 'none' : 'scale(' + scale + ')';
      frame.style.inlineSize = Math.floor(pages.offsetWidth * scale) + 'px';
      frame.style.blockSize = Math.ceil(pages.offsetHeight * scale) + 'px';
    }

    function draw(layout, { example = false, editing = '' } = {}) {
      for (const node of [host, measure]) Object.assign(node.dataset, { template: layout.template, paper: layout.paper });
      host.toggleAttribute('data-example', example);
      const { height } = ruler.getBoundingClientRect();
      if (!height) return null;
      const pieces = piecesOf(layout);
      ruler.replaceChildren(compose(pieces));
      const boxes = pieces.map(({ node, keep }) => {
        const { top, bottom } = node.getBoundingClientRect();
        return { top, bottom, keep };
      });
      const starts = breaks(boxes, height);
      const sheets = (starts.length ? starts : [0]).map((start, index) => {
        const part = compose(pieces.slice(start, starts[index + 1]));
        return make('div', { className: 'sheet', role: 'group', 'aria-label': 'Page ' + (index + 1) + ' of ' + Math.max(1, starts.length), inert: example }, part);
      });
      pages.replaceChildren(...sheets);
      ruler.replaceChildren();
      const last = boxes.at(-1);
      state = { count: starts.length, fill: last && height ? (last.bottom - boxes[starts.at(-1)].top) / height : 0 };
      mark(editing);
      fit();
      return state;
    }

    function mark(editing) {
      for (const node of pages.querySelectorAll('[data-edit]')) node.toggleAttribute('data-editing', Boolean(editing) && node.dataset.edit === editing);
    }

    new ResizeObserver(fit).observe(host);
    return {
      draw, mark,
      setZoom(value) { actual = value; host.toggleAttribute('data-actual', value); fit(); },
      get count() { return state.count; },
      get fill() { return state.fill; },
    };
  }

  return { breaks, create };
})();
