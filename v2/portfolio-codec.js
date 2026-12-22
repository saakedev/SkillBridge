'use strict';

// Packs a shared portfolio into the part of a link after "#", which browsers
// do not send to the server.
//
//   #portfolio-v1=owner/repo,owner/repo          links made before v2
//   #portfolio-v2=<base64url of UTF-8 JSON>      name, headline, notes, order
//
// Data is { n: name, h: headline, a: about, l: [https links], r: [[owner/repo, note]] }.
//   encode(data) -> { hash } or { error }            always a v2 link
//   shortest(data) -> { hash, version } or { error }  v1 while there is no text
//   decode(hash) -> { data, version } or { error }
//   isRepository('owner/repo') -> boolean, safeLink(text) -> https address or ''
// Anyone can write a link, so decode accepts only what encode could have made.
// None of these throws.
(() => {
  const limits = { name: 60, headline: 120, about: 400, note: 160, links: 3, link: 200, repositories: 12, hash: 3900 };
  const maxV1Hash = 1720;
  const missing = 'This portfolio link is missing its project list.';
  const invalid = 'This portfolio link is invalid or incomplete.';
  const unsupported = 'This portfolio link uses an unsupported version.';
  const ownerPattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
  const repoPattern = /^[A-Za-z0-9_.-]{1,100}$/;
  // Controls, line separators, bidi overrides and isolates, and lone surrogates.
  const unsafe = /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ufeff\ufffe\uffff\ud800-\udfff]/u;

  class LinkError extends Error {}

  function isRepository(ref) {
    if (typeof ref !== 'string') return false;
    const parts = ref.split('/');
    if (parts.length !== 2) return false;
    const [owner, repo] = parts;
    return ownerPattern.test(owner) && repoPattern.test(repo) && repo !== '.' && repo !== '..';
  }

  const areUnique = refs => new Set(refs.map(ref => ref.toLowerCase())).size === refs.length;

  function safeLink(value) {
    if (typeof value !== 'string' || !value || value.length > limits.link || unsafe.test(value) || /\s/.test(value)) return '';
    try {
      const url = new URL(value);
      const { href } = url;
      return url.protocol === 'https:' && !url.username && !url.password && url.hostname.includes('.') &&
        href.length <= limits.link ? href : '';
    } catch {
      return '';
    }
  }

  function toBase64Url(text) {
    let binary = '';
    for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(value) {
    const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
  }

  // ---- Writing ----------------------------------------------------------------

  function field(value, name, max) {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') throw new LinkError('The ' + name + ' has to be text.');
    const text = value.replace(/[\t\n\r ]+/g, ' ').trim();
    if (unsafe.test(text)) throw new LinkError('The ' + name + ' contains hidden characters. Type it again instead of pasting it.');
    if (text.length > max) throw new LinkError('Keep the ' + name + ' to ' + max + ' characters. It has ' + text.length + '.');
    return text;
  }

  function pack(data) {
    if (data === null || typeof data !== 'object') throw new LinkError('Select a public repository to create a link.');
    const list = (value, name) => {
      if (value === undefined || value === null) return [];
      if (!Array.isArray(value)) throw new LinkError('The ' + name + ' could not be read.');
      return value;
    };
    const links = list(data.l, 'links').filter(link => typeof link !== 'string' || link.trim());
    if (links.length > limits.links) throw new LinkError('Add up to ' + limits.links + ' links.');
    const repositories = list(data.r, 'repositories');
    if (!repositories.length) throw new LinkError('Select a public repository to create a link.');
    if (repositories.length > limits.repositories) throw new LinkError('Select up to ' + limits.repositories + ' repositories to create a link.');

    const r = repositories.map(item => {
      const [ref, note] = Array.isArray(item) ? item : [];
      if (!isRepository(ref)) throw new LinkError('One of the repositories does not have a valid owner/name.');
      return [ref, field(note, 'note for ' + ref, limits.note)];
    });
    if (!areUnique(r.map(([ref]) => ref))) throw new LinkError('The same repository is selected twice.');
    const l = links.map(link => {
      const href = typeof link === 'string' ? safeLink(link.trim()) : '';
      if (!href) throw new LinkError('Links have to start with https:// and be under ' + limits.link + ' characters.');
      return href;
    });
    const n = field(data.n, 'display name', limits.name);
    const h = field(data.h, 'headline', limits.headline);
    const a = field(data.a, 'about text', limits.about);
    // Empty parts are left out to keep the link short.
    return { ...(n && { n }), ...(h && { h }), ...(a && { a }), ...(l.length && { l }), r };
  }

  function encode(data) {
    try {
      const hash = '#portfolio-v2=' + toBase64Url(JSON.stringify(pack(data)));
      return hash.length > limits.hash
        ? { error: 'This portfolio is too long for one link. Shorten the notes or select fewer repositories.' } : { hash };
    } catch (error) {
      return { error: error instanceof LinkError ? error.message : 'This portfolio could not be turned into a link.' };
    }
  }

  // A portfolio without any text keeps the older format: it is much shorter, and
  // people can see what it holds.
  function shortest(data) {
    const { hash, error } = encode(data);
    if (error) return { error };
    const { n, h, a, l, r } = decode(hash).data;
    if (n || h || a || l.length || r.some(([, note]) => note)) return { hash, version: 'v2' };
    return { hash: '#portfolio-v1=' + r.map(([ref]) => ref).join(','), version: 'v1' };
  }

  // ---- Reading ----------------------------------------------------------------

  function unpack(payload) {
    if (!/^[A-Za-z0-9_-]+$/.test(payload)) return null;
    const data = JSON.parse(fromBase64Url(payload));
    if (data === null || typeof data !== 'object' || Array.isArray(data) ||
        Object.keys(data).some(key => !['n', 'h', 'a', 'l', 'r'].includes(key))) return null;
    const { n = '', h = '', a = '', l = [], r } = data;
    const isText = (value, max) => typeof value === 'string' && value.length <= max && !unsafe.test(value);
    if (!isText(n, limits.name) || !isText(h, limits.headline) || !isText(a, limits.about)) return null;
    if (!Array.isArray(l) || l.length > limits.links || !l.every(safeLink)) return null;
    if (!Array.isArray(r) || !r.length || r.length > limits.repositories || !r.every(item =>
      Array.isArray(item) && item.length <= 2 && isRepository(item[0]) && isText(item[1] ?? '', limits.note))) return null;
    if (!areUnique(r.map(([ref]) => ref))) return null;
    return { n, h, a, l: l.map(safeLink), r: r.map(([ref, note]) => [ref, note ?? '']) };
  }

  function decode(hash) {
    try {
      if (typeof hash !== 'string' || !hash) return { error: missing };
      const match = /^#portfolio-(v\d+)=(.*)$/.exec(hash);
      if (!match) return { error: invalid };
      const [, version, payload] = match;
      if (version === 'v1') {
        const refs = payload.split(',');
        return hash.length <= maxV1Hash && refs.length <= limits.repositories && refs.every(isRepository) && areUnique(refs)
          ? { data: { n: '', h: '', a: '', l: [], r: refs.map(ref => [ref, '']) }, version } : { error: invalid };
      }
      if (version !== 'v2') return { error: unsupported };
      const data = hash.length <= limits.hash ? unpack(payload) : null;
      return data ? { data, version } : { error: invalid };
    } catch {
      return { error: invalid };
    }
  }

  window.SkillBridgePortfolioCodec = { limits, encode, shortest, decode, isRepository, safeLink };
})();
