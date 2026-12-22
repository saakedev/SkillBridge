'use strict';

// Small DOM helpers shared by the workspace views.
window.SkillBridgeDom = (() => {
  const byId = id => document.getElementById(id);

  // make('p', 'help', 'Text') or make('a', { className: 'x', href: '…' }, child, 'text')
  function make(tag, options, ...children) {
    const node = document.createElement(tag);
    if (typeof options === 'string') node.className = options;
    else if (options) {
      for (const [name, value] of Object.entries(options)) {
        if (value === undefined || value === null || value === false) continue;
        if (name === 'dataset') Object.assign(node.dataset, value);
        else if (name in node && !name.startsWith('aria')) node[name] = value;
        else node.setAttribute(name, value === true ? '' : value);
      }
    }
    node.append(...children.flat().filter(child => child || child === 0));
    return node;
  }

  // Links outside the workspace open in a new tab, so say so to screen readers.
  function externalLink(label, url, className = '') {
    return make('a', { className, href: url, target: '_blank', rel: 'noopener noreferrer' }, label);
  }

  // Icons are symbols in icons.svg markup at the top of index.html.
  function icon(name, className = '') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', ('icon ' + className).trim());
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#i-' + name);
    svg.append(use);
    return svg;
  }

  function button(label, options = {}) {
    const { icon: glyph, className = 'button', onClick, ...rest } = options;
    const node = make('button', { type: 'button', className, ...rest }, glyph && icon(glyph), label);
    if (onClick) node.addEventListener('click', onClick);
    return node;
  }

  // Starts a download from text or bytes. Returns false when the browser refuses.
  function download(filename, content, type = 'text/plain;charset=utf-8') {
    let url;
    const anchor = make('a');
    try {
      url = URL.createObjectURL(new Blob([content], { type }));
      anchor.href = url;
      anchor.download = filename;
      document.body.append(anchor);
      anchor.click();
      return true;
    } catch {
      return false;
    } finally {
      anchor.remove();
      if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  return { byId, make, externalLink, icon, button, download };
})();
