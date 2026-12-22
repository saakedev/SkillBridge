'use strict';

// The résumé behind the builder: one plain object that is validated on the way
// in, saved in this browser, and written out as text, Markdown, JSON Resume or
// Word. No DOM access, so it also loads in Node for tests.
//
//   normalise(untrusted) -> model, never throws
//   load()  -> { ok, found, model, error? }     save(model) -> { ok, model?, error? }
//   clear() -> { ok, error? }                   newItem(section) -> empty entry with an id
//   layout(model) -> the visible résumé as headings, entries and lines. Every
//     exporter reads it, so a preview built from it matches the files.
//   toText, toMarkdown -> string                toJSONResume -> object
//   toDocx -> Uint8Array (type: docxType)       fromPlainText(text) -> model
//   fromJSONResume(objectOrText) -> { ok, model?, error? }
//   checks(model) -> [{ id, level, section, itemId, message, bullet? }]
//   keywordCoverage(model, posting) -> { found: [], missing: [] }
//   merge(base, mine, theirs) -> theirs with the changes made in mine since base
(() => {
  const storageKey = 'skillbridge-resume-v1';
  const maxStoredChars = 400000;
  const maxImportChars = 60000;
  const sectionKeys = ['summary', 'experience', 'projects', 'education', 'skills', 'extras'];
  const templates = ['clear', 'compact', 'classic'];
  const papers = ['a4', 'letter'];
  const limits = {
    links: 8, experience: 30, projects: 30, education: 15, skills: 20, extras: 15,
    bullets: 40, bullet: 600, skillItems: 60, skillItem: 80, extraItems: 120, summary: 3000, detail: 2000,
  };
  const idPrefix = { experience: 'role', projects: 'project', education: 'school', skills: 'skill', extras: 'extra' };
  const repoRef = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}\/(?!\.{1,2}$)[a-z\d_.-]{1,100}$/i;
  const emailShape = /^[^\s@<>"(),;:]+@[^\s@<>"(),;:]+\.[^\s@<>"(),;:.]{2,}$/;
  const toSort = 'Imported text to sort';

  // ---- Cleaning -----------------------------------------------------------

  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const listOf = (value, max) => Array.isArray(value) ? value.slice(0, max) : [];

  // Control characters, lone surrogates and bidi overrides break exports or
  // disguise text, and none of them carry meaning in a résumé.
  function clean(value) {
    const text = typeof value === 'number' && Number.isFinite(value) ? String(value)
      : typeof value === 'string' ? value : '';
    return text.replace(/\r\n?|[\u000b\u000c\u0085\u2028\u2029]/g, '\n')
      .replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufeff\ufffe\uffff]/g, '')
      .replace(/[\ud800-\udfff]/gu, '');
  }

  function cut(text, max) {
    return text.length <= max ? text : text.slice(0, max).replace(/[\ud800-\udbff]$/, '').trimEnd();
  }

  const line = (value, max) => cut(clean(value).replace(/\s+/gu, ' ').trim(), max);
  const paragraphs = (value, max) => cut(clean(value).replace(/[^\S\n]+/gu, ' ').replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n').trim(), max);
  const lines = (value, count, max) => listOf(value, count * 2).map(item => line(item, max)).filter(Boolean).slice(0, count);

  function webUrl(value, protocols = ['https:', 'http:']) {
    let text = line(value, 600);
    if (!text) return '';
    if (/^(?:[a-z\d-]+\.)+[a-z]{2,}(?:[/?#:]|$)/i.test(text)) text = 'https://' + text;
    let url;
    try {
      url = new URL(text);
    } catch {
      return '';
    }
    if (!protocols.includes(url.protocol) || url.username || url.password) return '';
    // Word rejects relationship targets with a stray percent sign.
    const href = url.href.replace(/%(?![\da-f]{2})/gi, '%25');
    if (href.length > 500) return '';
    return text.endsWith('/') ? href : href.replace(/\/$/, '');
  }

  const linkUrl = value => webUrl(value, ['https:', 'http:', 'mailto:']);
  const shortUrl = url => url.replace(/^(?:https?:\/\/(?:www\.)?|mailto:)/i, '').replace(/\/$/, '');
  const repoFromUrl = url => /^https?:\/\/(?:www\.)?github\.com\/([^/?#]+\/[^/?#]+?)(?:\.git)?\/?(?:[?#].*)?$/i.exec(url)?.[1] ?? '';
  const mailto = email => emailShape.test(email) ? 'mailto:' + encodeURIComponent(email).replace('%40', '@') : '';

  // ---- Model --------------------------------------------------------------

  function blank() {
    return {
      version: 1,
      basics: { name: '', headline: '', email: '', phone: '', location: '', links: [] },
      summary: '',
      experience: [], projects: [], education: [], skills: [], extras: [],
      options: { order: [...sectionKeys], hidden: [], template: 'clear', paper: 'a4' },
    };
  }

  const shapes = {
    experience: item => ({
      title: line(item.title, 160), company: line(item.company, 160), location: line(item.location, 120),
      start: line(item.start, 40), end: item.current === true ? '' : line(item.end, 40), current: item.current === true,
      bullets: lines(item.bullets, limits.bullets, limits.bullet),
    }),
    projects: item => ({
      name: line(item.name, 160), url: webUrl(item.url), tech: line(item.tech, 300),
      bullets: lines(item.bullets, limits.bullets, limits.bullet),
      repo: typeof item.repo === 'string' && repoRef.test(item.repo) ? item.repo : '',
    }),
    education: item => ({
      school: line(item.school, 160), degree: line(item.degree, 200),
      start: line(item.start, 40), end: line(item.end, 40), detail: paragraphs(item.detail, limits.detail),
    }),
    skills: item => ({ group: line(item.group, 80), items: lines(item.items, limits.skillItems, limits.skillItem) }),
    extras: item => ({ heading: line(item.heading, 80), items: lines(item.items, limits.extraItems, limits.bullet) }),
  };

  function newItem(section) {
    if (!Object.hasOwn(shapes, section)) return null;
    const random = globalThis.crypto?.randomUUID?.().slice(0, 8) ?? Math.random().toString(36).slice(2, 10);
    return { id: idPrefix[section] + '-' + random, ...shapes[section]({}) };
  }

  function shaped(value) {
    const model = blank();
    if (!isObject(value)) return model;
    const basics = isObject(value.basics) ? value.basics : {};
    Object.assign(model.basics, {
      name: line(basics.name, 120), headline: line(basics.headline, 160), email: line(basics.email, 200),
      phone: line(basics.phone, 60), location: line(basics.location, 120),
      links: listOf(basics.links, 40).filter(isObject)
        .map(link => ({ label: line(link.label, 60), url: linkUrl(link.url) }))
        .filter(link => link.url).slice(0, limits.links),
    });
    model.summary = paragraphs(value.summary, limits.summary);

    const used = new Set();
    for (const section of Object.keys(shapes)) {
      let next = 1;
      model[section] = listOf(value[section], limits[section]).filter(isObject).map(item => {
        let { id } = item;
        if (typeof id !== 'string' || !/^[a-z][\w-]{0,63}$/i.test(id) || used.has(id)) {
          do id = idPrefix[section] + '-' + next++;
          while (used.has(id));
        }
        used.add(id);
        // An entry with nothing in it yet is kept so that a card someone just
        // added survives a reload. Exports leave it out.
        return { id, ...shapes[section](item) };
      });
    }

    const options = isObject(value.options) ? value.options : {};
    const known = list => [...new Set(listOf(list, 50))].filter(key => sectionKeys.includes(key));
    const order = known(options.order);
    model.options = {
      order: [...order, ...sectionKeys.filter(key => !order.includes(key))],
      hidden: known(options.hidden),
      template: templates.includes(options.template) ? options.template : 'clear',
      paper: papers.includes(options.paper) ? options.paper : 'a4',
    };
    return model;
  }

  function normalise(value) {
    try {
      return shaped(value);
    } catch {
      return blank();
    }
  }

  const filled = item => Object.entries(item).some(([key, value]) =>
    key !== 'id' && (Array.isArray(value) ? value.length : value));

  function isEmpty(model) {
    const { basics, summary, ...rest } = normalise(model);
    return !filled(basics) && !summary && Object.keys(shapes).every(section => !rest[section].some(filled));
  }

  // ---- Two copies ----------------------------------------------------------

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function mergeValue(base, mine, theirs) {
    if (same(mine, base)) return theirs;
    if (same(theirs, base) || !isObject(mine) || !isObject(theirs)) return mine;
    return Object.fromEntries(Object.keys(theirs).map(key => [key, mergeValue(base?.[key], mine[key], theirs[key])]));
  }

  // Entries are matched by id, so an edit here survives a reorder there. One
  // removed there stays only if it was changed here.
  function mergeEntries(base, mine, theirs) {
    const find = (list, id) => list.find(item => item.id === id);
    const ids = list => list.map(item => item.id);
    const leading = same(ids(mine), ids(base)) ? theirs : mine;
    const order = [...new Set([...ids(leading), ...ids(theirs), ...ids(mine)])];
    return order.flatMap(id => {
      const [was, here, there] = [base, mine, theirs].map(list => find(list, id));
      if (here && there) return [mergeValue(was, here, there)];
      const only = here ?? there;
      return !was || !same(only, was) ? [only] : [];
    });
  }

  // For two open tabs: what the other tab saved, plus what was typed in this one.
  function merge(base, mine, theirs) {
    const [was, here, there] = [base, mine, theirs].map(normalise);
    const merged = { version: 1 };
    for (const key of ['basics', 'summary', 'options']) merged[key] = mergeValue(was[key], here[key], there[key]);
    for (const section of Object.keys(shapes)) merged[section] = mergeEntries(was[section], here[section], there[section]);
    return normalise(merged);
  }

  // ---- Storage ------------------------------------------------------------

  function load() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw === null) return { ok: true, found: false, model: blank() };
      const saved = JSON.parse(raw);
      if (!isObject(saved) || saved.version !== 1) throw new TypeError('unknown résumé format');
      return { ok: true, found: true, model: normalise(saved) };
    } catch {
      return { ok: false, found: false, model: blank(), error: 'Your saved résumé could not be read in this browser.' };
    }
  }

  function save(value) {
    const model = normalise(value);
    const raw = JSON.stringify(model);
    if (raw.length > maxStoredChars) return { ok: false, error: 'This résumé is too long to save. Shorten or remove some entries.' };
    try {
      localStorage.setItem(storageKey, raw);
      return { ok: true, model };
    } catch {
      return { ok: false, error: 'This browser could not save your résumé. It stays available until you leave this page.' };
    }
  }

  function clear() {
    try {
      localStorage.removeItem(storageKey);
      return { ok: true };
    } catch {
      return { ok: false, error: 'This browser blocked access to your saved résumé.' };
    }
  }

  // ---- Layout -------------------------------------------------------------

  function dateRange({ start, end, current }) {
    return [start, current ? 'Present' : end].filter(Boolean).join(' – ');
  }

  // "GitHub" adds nothing beside github.com/ada, but "Portfolio" explains ada.dev.
  function linkText({ label, url }) {
    const short = shortUrl(url);
    const name = label.toLowerCase().replace(/\s+/g, '');
    return !label || short.toLowerCase().replace(/[-_]/g, '').includes(name) ? short : label + ': ' + short;
  }

  const projectUrl = project => project.url || (project.repo ? 'https://github.com/' + project.repo : '');

  const sectionLayouts = {
    summary: ({ summary }) => summary
      ? [{ heading: 'Summary', paragraphs: summary.split(/\n+/) }] : [],
    experience: ({ experience }) => [{ heading: 'Experience', entries: experience.filter(filled).map(role => ({
      id: role.id, title: role.title || role.company, dates: dateRange(role), url: '', bullets: role.bullets,
      detail: [role.title && role.company, role.location].filter(Boolean).join(', '),
    })) }],
    projects: ({ projects }) => [{ heading: 'Projects', entries: projects.filter(filled).map(project => ({
      id: project.id, title: project.name || project.repo || shortUrl(project.url), dates: '',
      url: projectUrl(project), detail: project.tech, bullets: project.bullets,
    })) }],
    education: ({ education }) => [{ heading: 'Education', entries: education.filter(filled).map(study => ({
      id: study.id, title: study.degree || study.school, dates: dateRange(study), url: '',
      detail: study.degree ? study.school : '', bullets: study.detail.split(/\n+/).filter(Boolean),
    })) }],
    skills: ({ skills }) => [{ heading: 'Skills', groups: skills.filter(group => group.items.length)
      .map(({ id, group, items }) => ({ id, label: group, items })) }],
    extras: ({ extras }) => extras.filter(extra => extra.items.length).map(({ id, heading, items }) =>
      ({ id, heading: heading || 'Additional information', bullets: items })),
  };

  function layout(value) {
    const model = normalise(value);
    const { name, headline, email, phone, location, links } = model.basics;
    return {
      name, headline,
      contact: [
        email && { text: email, url: mailto(email) },
        phone && { text: phone, url: '' },
        location && { text: location, url: '' },
        ...links.map(link => ({ text: linkText(link), url: link.url })),
      ].filter(Boolean),
      sections: model.options.order.filter(key => !model.options.hidden.includes(key))
        .flatMap(key => sectionLayouts[key](model).map(section => ({ key, ...section })))
        .filter(({ paragraphs: text, entries, groups, bullets }) => (text ?? entries ?? groups ?? bullets).length),
      template: model.options.template,
      paper: model.options.paper,
    };
  }

  function filename(model, extension) {
    const stem = normalise(model).basics.name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/[^a-z\d]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    return (stem ? stem + '-' : '') + 'resume.' + extension;
  }

  // ---- Text and Markdown ---------------------------------------------------

  // One column, full addresses and upper-case headings: the layout applicant
  // tracking systems are least likely to misread.
  function toText(model) {
    const { name, headline, contact, sections } = layout(model);
    const details = contact.filter(item => !/^https?:/.test(item.url)).map(item => item.text);
    const links = contact.filter(item => /^https?:/.test(item.url))
      .map(({ text, url }) => (/^[^:/]+: /.exec(text)?.[0] ?? '') + url);
    const blocks = [[name, headline, details.join(' | '), ...links]];
    for (const { key, heading, paragraphs: text, entries, groups, bullets } of sections) {
      const title = heading.toLocaleUpperCase('en');
      if (text) blocks.push([title, ...text]);
      if (bullets) blocks.push([title, ...bullets.map(item => '- ' + item)]);
      if (groups) blocks.push([title, ...groups.map(({ label, items }) => (label ? label + ': ' : '') + items.join(', '))]);
      entries?.forEach((entry, index) => blocks.push([
        index === 0 && title, entry.title,
        entry.detail && (key === 'projects' ? 'Technologies: ' : '') + entry.detail,
        entry.dates.replace(' – ', ' - '), entry.url, ...entry.bullets.map(item => '- ' + item),
      ]));
    }
    const text = blocks.map(block => block.filter(Boolean).join('\n')).filter(Boolean).join('\n\n');
    return text ? text + '\n' : '';
  }

  function escapeMarkdown(text) {
    return text.replace(/[\\`*_[\]<>~|]/g, '\\$&').replace(/&(?=#?\w+;)/g, '&amp;')
      .replace(/^(?=[#+-](?:\s|$|[#-]))/, '\\').replace(/^(\d{1,9})(?=[.)]\s)/, '$1\\');
  }

  function toMarkdown(model) {
    const { name, headline, contact, sections } = layout(model);
    const link = (text, url) => url
      ? '[' + escapeMarkdown(text) + '](' + url.replace(/\(/g, '%28').replace(/\)/g, '%29') + ')' : escapeMarkdown(text);
    const list = items => items.map(item => '- ' + escapeMarkdown(item)).join('\n');
    const out = [name && '# ' + escapeMarkdown(name), headline && '**' + escapeMarkdown(headline) + '**',
      contact.map(item => link(item.text, item.url)).join(' · ')];
    for (const { heading, paragraphs: text, entries, groups, bullets } of sections) {
      out.push('## ' + escapeMarkdown(heading));
      if (text) out.push(...text.map(escapeMarkdown));
      if (bullets) out.push(list(bullets));
      if (groups) {
        out.push(groups.map(({ label, items }) =>
          '- ' + (label ? '**' + escapeMarkdown(label) + ':** ' : '') + escapeMarkdown(items.join(', '))).join('\n'));
      }
      for (const entry of entries ?? []) {
        out.push('### ' + link(entry.title, entry.url),
          [entry.detail, entry.dates].filter(Boolean).map(escapeMarkdown).join(' · '), list(entry.bullets));
      }
    }
    const text = out.filter(Boolean).join('\n\n');
    return text ? text + '\n' : '';
  }

  // ---- Dates --------------------------------------------------------------

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthPattern = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|' +
    'sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b\\.?';
  const yearPattern = '(?:19|20)\\d{2}';
  const pointPattern = '(?:(?:' + monthPattern + '|(?:spring|summer|autumn|fall|winter)\\b),?\\s*' + yearPattern + '\\b' +
    '|(?:0?[1-9]|1[0-2])[/.]' + yearPattern + '\\b|' + yearPattern + '[-/.](?:0[1-9]|1[0-2])\\b|' + yearPattern + '\\b)';
  const presentPattern = '(?:present|now|current(?:ly)?|ongoing|today|to date)\\b';
  const rangeDates = new RegExp('(?:\\b(' + monthPattern + ')|\\b(' + pointPattern + '))\\s*(?:-|–|—|\\bto\\b|\\buntil\\b)\\s*(?:(' +
    pointPattern + ')|(' + presentPattern + '))', 'i');
  const sinceDate = new RegExp('\\bsince\\s+(' + pointPattern + ')', 'i');
  const singleDate = new RegExp('(?:\\b(?:expected|graduating|graduated|class of)\\s*:?\\s*)?\\b' + pointPattern, 'i');

  // Finds the dates in a heading line and returns the line without them.
  function takeDates(text) {
    const strip = match => (text.slice(0, match.index) + ' ' + text.slice(match.index + match[0].length))
      .replace(/\(\s*\)|\[\s*\]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s|,;:·•–—-]+|[\s|,;:·•–—(-]+$/g, '');
    const range = rangeDates.exec(text);
    if (range && (!range[1] || range[3])) {
      // "Jan - Mar 2024" leaves the year to the end date.
      const start = range[2] ?? range[1] + ' ' + new RegExp(yearPattern).exec(range[3])[0];
      return { rest: strip(range), start, end: range[3] ?? '', current: Boolean(range[4]) };
    }
    const since = sinceDate.exec(text);
    if (since) return { rest: strip(since), start: since[1], end: '', current: true };
    const single = singleDate.exec(text);
    if (single) return { rest: strip(single), start: '', end: single[0], current: false };
    return null;
  }

  function isoDate(text) {
    let match = /^(\d{4})(?:-(0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/.exec(text);
    if (match && /^[12]/.test(text)) return text;
    match = /^(0?[1-9]|1[0-2])[/.]((?:19|20)\d{2})$/.exec(text);
    if (match) return match[2] + '-' + match[1].padStart(2, '0');
    match = new RegExp('^(' + monthPattern + '),?\\s*(' + yearPattern + ')$', 'i').exec(text);
    if (!match) return '';
    const month = monthNames.findIndex(name => match[1].toLowerCase().startsWith(name.toLowerCase())) + 1;
    return match[2] + '-' + String(month).padStart(2, '0');
  }

  function readableDate(value) {
    const text = line(value, 40);
    const match = /^(\d{4})-(0[1-9]|1[0-2])(?:-\d{2})?(?:T.*)?$/.exec(text);
    return match ? monthNames[match[2] - 1] + ' ' + match[1] : text;
  }

  // ---- JSON Resume (jsonresume.org, schema v1.0.0) --------------------------

  // The schema only takes ISO dates, and a missing end date means "present".
  // `dateText` keeps the original words when that would change what they say.
  function jsonDates({ start, end, current }) {
    const startDate = isoDate(start);
    const endDate = isoDate(end);
    const exact = readableDate(startDate) === start && readableDate(endDate) === end && (end || current || !start);
    return {
      ...(startDate && { startDate }), ...(endDate && { endDate }),
      ...(!exact && { dateText: { start, end, current: current === true } }),
    };
  }

  function readJsonDates(item) {
    if (isObject(item.dateText)) {
      return { start: item.dateText.start, end: item.dateText.end, current: item.dateText.current === true };
    }
    const start = readableDate(item.startDate);
    const end = readableDate(item.endDate);
    if (/^(?:present|current|now)$/i.test(end)) return { start, end: '', current: true };
    return { start, end, current: Boolean(start && !end) };
  }

  const compact = object => Object.fromEntries(Object.entries(object).filter(([, value]) =>
    Array.isArray(value) ? value.length : isObject(value) ? Object.keys(value).length : value));

  const networks = [['github.com', 'GitHub'], ['gitlab.com', 'GitLab'], ['linkedin.com', 'LinkedIn'], ['twitter.com', 'Twitter'],
    ['x.com', 'X'], ['stackoverflow.com', 'Stack Overflow'], ['codepen.io', 'CodePen'], ['dev.to', 'DEV'],
    ['medium.com', 'Medium'], ['behance.net', 'Behance'], ['dribbble.com', 'Dribbble'], ['kaggle.com', 'Kaggle'],
    ['leetcode.com', 'LeetCode'], ['npmjs.com', 'npm'], ['youtube.com', 'YouTube'], ['bsky.app', 'Bluesky']];

  function networkOf(url) {
    const host = shortUrl(url).split(/[/?#:]/)[0].toLowerCase();
    return networks.find(([domain]) => host === domain || host.endsWith('.' + domain))?.[1] ?? '';
  }

  function toJSONResume(value) {
    const model = normalise(value);
    // Hidden sections stay out of every file that leaves the browser.
    for (const key of model.options.hidden) model[key] = key === 'summary' ? '' : [];
    const { basics } = model;
    const [city, ...region] = basics.location.split(/,\s*/);
    const website = basics.links.find(link => /^https?:/.test(link.url) && !networkOf(link.url));
    return compact({
      $schema: 'https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json',
      basics: compact({
        name: basics.name, label: basics.headline, email: emailShape.test(basics.email) ? basics.email : '',
        phone: basics.phone, url: website?.url, summary: model.summary,
        location: compact({ city, region: region.join(', ') }),
        profiles: basics.links.map(({ label, url }) => compact({
          network: label || networkOf(url) || shortUrl(url).split('/')[0],
          username: networkOf(url) ? /\/@?([\w.-]+)\/?$/.exec(url)?.[1] : '', url,
        })),
      }),
      work: model.experience.filter(filled).map(role => compact({
        name: role.company, position: role.title, location: role.location, ...jsonDates(role), highlights: role.bullets,
      })),
      education: model.education.filter(filled).map(study => {
        const split = /^(.{2,60}?) in (.+)$/.exec(study.degree);
        return compact({
          institution: study.school, studyType: split?.[1], area: split?.[2] ?? study.degree,
          ...jsonDates(study), courses: study.detail.split(/\n+/).filter(Boolean),
        });
      }),
      skills: model.skills.filter(group => group.items.length).map(({ group, items }) => compact({ name: group, keywords: items })),
      projects: model.projects.filter(filled).map(project => compact({
        name: project.name, url: projectUrl(project), keywords: project.tech.split(/,\s*/).filter(Boolean),
        highlights: project.bullets, repo: project.repo,
      })),
      // The schema has no free-form sections, so they travel in `meta`.
      meta: compact({ version: 'v1.0.0', skillbridge: compact({
        extras: model.extras.filter(extra => extra.items.length).map(({ heading, items }) => ({ heading, items })),
      }) }),
    });
  }

  function fromJSONResume(value) {
    const failure = { ok: false, error: 'This is not a JSON Resume file.' };
    try {
      if (typeof value === 'string' && value.length > maxStoredChars * 2) return { ok: false, error: 'This file is too large to import.' };
      const source = typeof value === 'string' ? JSON.parse(value) : value;
      const known = ['basics', 'work', 'education', 'skills', 'projects', 'volunteer', 'awards', 'certificates'];
      if (!isObject(source) || !known.some(key => typeof source[key] === 'object' && source[key])) return failure;
      const model = normalise(readJSONResume(source));
      return isEmpty(model) ? { ok: false, error: 'This JSON Resume file has no details to import.' } : { ok: true, model };
    } catch {
      return failure;
    }
  }

  function readJSONResume(source) {
    const basics = isObject(source.basics) ? source.basics : {};
    const items = key => listOf(source[key], 100).filter(isObject);
    const text = (...values) => values.map(value => line(value, 600)).find(Boolean) ?? '';
    const strings = value => listOf(value, 200).map(item => line(item, 600)).filter(Boolean);
    const join = (...values) => values.map(value => line(value, 300)).filter(Boolean).join(', ');
    const dated = (label, ...dates) => {
      const when = dates.map(readableDate).filter(Boolean).join(' – ');
      return label && when ? label + ' (' + when + ')' : label;
    };

    const place = isObject(basics.location) ? basics.location : {};
    const links = listOf(basics.profiles, 40).filter(isObject).map(profile =>
      ({ label: text(profile.network), url: linkUrl(profile.url) }));
    const website = linkUrl(text(basics.url, basics.website));
    if (website && !links.some(link => link.url === website)) links.unshift({ label: 'Website', url: website });

    const loose = [];
    const skills = [];
    for (const skill of items('skills')) {
      const keywords = strings(skill.keywords);
      if (keywords.length) skills.push({ group: text(skill.name), items: keywords });
      else if (text(skill.name)) loose.push(text(skill.name));
    }
    if (loose.length) skills.push({ group: '', items: loose });

    const extras = [
      ['Volunteering', items('volunteer').flatMap(entry =>
        [dated(join(entry.position, entry.organization), entry.startDate, entry.endDate), text(entry.summary), ...strings(entry.highlights)])],
      ['Certifications', items('certificates').map(entry => dated(join(entry.name, entry.issuer), entry.date))],
      ['Awards', items('awards').flatMap(entry => [dated(join(entry.title, entry.awarder), entry.date), text(entry.summary)])],
      ['Publications', items('publications').flatMap(entry =>
        [dated(join(entry.name, entry.publisher), entry.releaseDate), text(entry.summary)])],
      ['Languages', items('languages').map(entry => text(entry.language) + (text(entry.fluency) ? ' (' + text(entry.fluency) + ')' : ''))],
      ['Interests', items('interests').map(entry => [text(entry.name), strings(entry.keywords).join(', ')].filter(Boolean).join(': '))],
      ['References', items('references').map(entry => [text(entry.name), text(entry.reference)].filter(Boolean).join(': '))],
    ].map(([heading, list]) => ({ heading, items: list.filter(Boolean) })).filter(extra => extra.items.length);

    return {
      basics: {
        name: basics.name, headline: basics.label, email: basics.email, phone: basics.phone, links,
        location: join(place.address, place.city, text(place.region, place.countryCode)),
      },
      summary: basics.summary,
      experience: items('work').map(role => ({
        title: role.position, company: text(role.name, role.company), location: role.location, ...readJsonDates(role),
        bullets: [text(role.summary), ...strings(role.highlights)],
      })),
      education: items('education').map(study => ({
        school: study.institution, degree: [text(study.studyType), text(study.area)].filter(Boolean).join(' in '),
        ...readJsonDates(study), detail: [text(study.score) && 'Grade: ' + text(study.score), ...strings(study.courses)].filter(Boolean).join('\n'),
      })),
      projects: items('projects').map(project => ({
        name: project.name, url: project.url, tech: strings(project.keywords).join(', '),
        repo: project.repo ?? repoFromUrl(text(project.url)),
        bullets: [text(project.description), ...strings(project.highlights)],
      })),
      skills,
      extras: [...extras, ...listOf(source.meta?.skillbridge?.extras, limits.extras)],
    };
  }

  // ---- Word (.docx) ---------------------------------------------------------

  const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const looks = {
    clear: { font: 'Calibri', size: 21, name: 44, heading: 25, accent: '0A5A48', margin: 1080, before: 240 },
    compact: { font: 'Calibri', size: 19, name: 34, heading: 22, accent: '16211E', margin: 794, before: 160 },
    classic: { font: 'Georgia', size: 19, name: 38, heading: 22, accent: '16211E', margin: 1134, before: 220, centred: true },
  };
  const pageSizes = { a4: [11906, 16838], letter: [12240, 15840] };
  const wordNs = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const relationNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const packageNs = 'http://schemas.openxmlformats.org/package/2006/';
  const xmlHead = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const xmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

  // Everything outside XML 1.0's Char production is dropped before escaping.
  const xml = text => text.replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replace(/[&<>"']/g, char => xmlEntities[char]);

  function crc32(bytes) {
    crc32.table ??= Uint32Array.from({ length: 256 }, (_, index) => {
      let value = index;
      for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      return value;
    });
    let crc = 0xffffffff;
    for (const byte of bytes) crc = crc32.table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  // A ZIP with stored (uncompressed) entries: small enough for a résumé and
  // simple enough to need no library.
  function zip(files) {
    const encoder = new TextEncoder();
    const chunks = [];
    const directory = [];
    let offset = 0;
    const record = (signature, fields, name) => {
      const bytes = new Uint8Array(4 + fields.reduce((sum, [size]) => sum + size, 0) + name.length);
      const view = new DataView(bytes.buffer);
      view.setUint32(0, signature, true);
      let at = 4;
      for (const [size, value] of fields) {
        if (size === 2) view.setUint16(at, value, true);
        else view.setUint32(at, value, true);
        at += size;
      }
      bytes.set(name, at);
      return bytes;
    };
    for (const [path, content] of files) {
      const name = encoder.encode(path);
      const data = encoder.encode(content);
      // Version 2.0, no flags, stored, 1 January 1980 (the format's zero date).
      const common = [[2, 20], [2, 0], [2, 0], [2, 0], [2, 0x21], [4, crc32(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
      const local = record(0x04034b50, common, name);
      directory.push(record(0x02014b50, [[2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]], name));
      chunks.push(local, data);
      offset += local.length + data.length;
    }
    const directorySize = directory.reduce((sum, entry) => sum + entry.length, 0);
    chunks.push(...directory, record(0x06054b50,
      [[2, 0], [2, 0], [2, files.length], [2, files.length], [4, directorySize], [4, offset], [2, 0]], new Uint8Array()));
    const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
    let at = 0;
    for (const chunk of chunks) {
      out.set(chunk, at);
      at += chunk.length;
    }
    return out;
  }

  function docxStyles({ font, size, name, heading, accent, before, centred }, width) {
    const centre = centred ? '<w:jc w:val="center"/>' : '';
    const sized = value => '<w:sz w:val="' + value + '"/><w:szCs w:val="' + value + '"/>';
    const colour = value => '<w:color w:val="' + value + '"/>';
    const style = (type, id, label, { based = 'Normal', next, extra = '', paragraph = '', run = '' } = {}) =>
      '<w:style w:type="' + type + '" w:styleId="' + id + '"' + extra + '><w:name w:val="' + label + '"/>' +
      (based && '<w:basedOn w:val="' + based + '"/>') + (next ? '<w:next w:val="' + next + '"/>' : '') + '<w:qFormat/>' +
      (paragraph && '<w:pPr>' + paragraph + '</w:pPr>') + (run && '<w:rPr>' + run + '</w:rPr>') + '</w:style>';
    return xmlHead + '<w:styles xmlns:w="' + wordNs + '"><w:docDefaults><w:rPrDefault><w:rPr>' +
      '<w:rFonts w:ascii="' + font + '" w:hAnsi="' + font + '" w:eastAsia="' + font + '" w:cs="' + font + '"/>' + sized(size) +
      '<w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      style('paragraph', 'Normal', 'Normal', { based: '', extra: ' w:default="1"' }) +
      style('character', 'DefaultParagraphFont', 'Default Paragraph Font', { based: '', extra: ' w:default="1"' }) +
      style('paragraph', 'Title', 'Title', { next: 'Normal', paragraph: '<w:keepNext/><w:spacing w:after="20" w:line="240" w:lineRule="auto"/>' + centre,
        run: '<w:b/><w:bCs/>' + colour(accent) + sized(name) }) +
      style('paragraph', 'Subtitle', 'Subtitle', { next: 'Normal', paragraph: '<w:keepNext/><w:spacing w:after="40"/>' + centre,
        run: colour('404040') + sized(size + 3) }) +
      style('paragraph', 'Contact', 'Contact', { paragraph: '<w:spacing w:after="0"/>' + centre }) +
      style('paragraph', 'Heading1', 'heading 1', { next: 'Normal',
        paragraph: '<w:keepNext/><w:keepLines/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="' + accent + '"/></w:pBdr>' +
          '<w:spacing w:before="' + before + '" w:after="80"/>' + centre + '<w:outlineLvl w:val="0"/>',
        run: '<w:b/><w:bCs/>' + colour(accent) + sized(heading) }) +
      style('paragraph', 'Heading2', 'heading 2', { next: 'Normal',
        paragraph: '<w:keepNext/><w:keepLines/><w:spacing w:before="100" w:after="0"/><w:outlineLvl w:val="1"/>',
        run: '<w:b/><w:bCs/>' + sized(size + 1) }) +
      style('paragraph', 'EntryDetail', 'Entry Detail', {
        paragraph: '<w:tabs><w:tab w:val="right" w:pos="' + width + '"/></w:tabs><w:spacing w:after="40"/>', run: colour('404040') }) +
      style('paragraph', 'ListBullet', 'List Bullet', {
        paragraph: '<w:keepLines/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:spacing w:after="30"/>' }) +
      style('character', 'Hyperlink', 'Hyperlink', { based: 'DefaultParagraphFont', run: colour('0563C1') + '<w:u w:val="single"/>' }) +
      '</w:styles>';
  }

  function toDocx(model) {
    const resume = layout(model);
    const look = looks[resume.template];
    const [pageWidth, pageHeight] = pageSizes[resume.paper];
    const targets = [];
    const run = (text, properties = '') =>
      '<w:r>' + (properties && '<w:rPr>' + properties + '</w:rPr>') + '<w:t xml:space="preserve">' + xml(text) + '</w:t></w:r>';
    const linked = ({ text, url }) => {
      if (!url) return run(text);
      targets.push(url);
      return '<w:hyperlink r:id="rIdLink' + targets.length + '">' + run(text, '<w:rStyle w:val="Hyperlink"/>') + '</w:hyperlink>';
    };
    const paragraph = (style, content, extra = '') =>
      '<w:p>' + (style || extra ? '<w:pPr>' + (style && '<w:pStyle w:val="' + style + '"/>') + extra + '</w:pPr>' : '') + content + '</w:p>';
    const separated = (items, separator) => items.map(linked).join(run(separator));

    const body = [];
    if (resume.name) body.push(paragraph('Title', run(resume.name)));
    if (resume.headline) body.push(paragraph('Subtitle', run(resume.headline)));
    if (resume.contact.length) body.push(paragraph('Contact', separated(resume.contact, '  |  ')));
    for (const { heading, paragraphs: text, entries, groups, bullets } of resume.sections) {
      body.push(paragraph('Heading1', run(heading)));
      for (const item of text ?? []) body.push(paragraph('', run(item)));
      for (const item of bullets ?? []) body.push(paragraph('ListBullet', run(item)));
      for (const { label, items } of groups ?? []) {
        body.push(paragraph('', (label ? run(label + ': ', '<w:b/><w:bCs/>') : '') + run(items.join(', '))));
      }
      for (const entry of entries ?? []) {
        body.push(paragraph('Heading2', run(entry.title)));
        const parts = [entry.detail && { text: entry.detail }, entry.url && { text: shortUrl(entry.url), url: entry.url }].filter(Boolean);
        const detail = separated(parts, '  |  ') + (entry.dates ? (parts.length ? '<w:r><w:tab/></w:r>' : '') + run(entry.dates) : '');
        if (detail) body.push(paragraph('EntryDetail', detail, entry.bullets.length ? '<w:keepNext/>' : ''));
        for (const item of entry.bullets) body.push(paragraph('ListBullet', run(item)));
      }
    }
    const margin = look.margin;
    const part = (path, type) => '<Override PartName="' + path + '" ContentType="application/vnd.openxmlformats-' + type + '+xml"/>';
    const relation = (id, type, target, external = '') =>
      '<Relationship Id="' + id + '" Type="' + type + '" Target="' + xml(target) + '"' + external + '/>';

    return zip([
      ['[Content_Types].xml', xmlHead + '<Types xmlns="' + packageNs + 'content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        part('/word/document.xml', 'officedocument.wordprocessingml.document.main') +
        part('/word/styles.xml', 'officedocument.wordprocessingml.styles') +
        part('/word/numbering.xml', 'officedocument.wordprocessingml.numbering') +
        part('/word/settings.xml', 'officedocument.wordprocessingml.settings') +
        part('/docProps/core.xml', 'package.core-properties') + '</Types>'],
      ['_rels/.rels', xmlHead + '<Relationships xmlns="' + packageNs + 'relationships">' +
        relation('rId1', relationNs + '/officeDocument', 'word/document.xml') +
        relation('rId2', packageNs + 'relationships/metadata/core-properties', 'docProps/core.xml') + '</Relationships>'],
      ['docProps/core.xml', xmlHead + '<cp:coreProperties xmlns:cp="' + packageNs + 'metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
        '<dc:title>' + xml(resume.name ? resume.name + ' résumé' : 'Résumé') + '</dc:title><dc:creator>' + xml(resume.name) + '</dc:creator></cp:coreProperties>'],
      ['word/document.xml', xmlHead + '<w:document xmlns:w="' + wordNs + '" xmlns:r="' + relationNs + '"><w:body>' + body.join('') +
        '<w:sectPr><w:pgSz w:w="' + pageWidth + '" w:h="' + pageHeight + '"/><w:pgMar w:top="' + margin + '" w:right="' + margin +
        '" w:bottom="' + margin + '" w:left="' + margin + '" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>'],
      ['word/_rels/document.xml.rels', xmlHead + '<Relationships xmlns="' + packageNs + 'relationships">' +
        relation('rId1', relationNs + '/styles', 'styles.xml') + relation('rId2', relationNs + '/numbering', 'numbering.xml') +
        relation('rId3', relationNs + '/settings', 'settings.xml') +
        targets.map((url, index) => relation('rIdLink' + (index + 1), relationNs + '/hyperlink', url, ' TargetMode="External"')).join('') +
        '</Relationships>'],
      ['word/styles.xml', docxStyles(look, pageWidth - margin * 2)],
      ['word/numbering.xml', xmlHead + '<w:numbering xmlns:w="' + wordNs + '"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>' +
        '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/>' +
        '<w:pPr><w:ind w:left="340" w:hanging="227"/></w:pPr></w:lvl></w:abstractNum>' +
        '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>'],
      ['word/settings.xml', xmlHead + '<w:settings xmlns:w="' + wordNs + '"><w:compat><w:compatSetting w:name="compatibilityMode" ' +
        'w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>'],
    ]);
  }

  // ---- Plain text import ----------------------------------------------------

  // Best effort only: headings, dates and bullets are recognised by shape, and
  // text that fits nowhere goes to an "Imported text to sort" section.
  const headingNames = {
    summary: ['summary', 'profile', 'professional summary', 'career summary', 'personal profile', 'about', 'about me', 'objective',
      'career objective', 'personal statement'],
    experience: ['experience', 'work experience', 'professional experience', 'relevant experience', 'employment', 'employment history',
      'work history', 'career history', 'internships', 'internship experience'],
    projects: ['projects', 'selected projects', 'personal projects', 'side projects', 'key projects', 'academic projects', 'open source'],
    education: ['education', 'education and training', 'academic background', 'academic qualifications', 'qualifications'],
    skills: ['skills', 'technical skills', 'core skills', 'key skills', 'skills and tools', 'technologies', 'tech stack', 'core competencies'],
    header: ['contact', 'contact details', 'contact information', 'personal details', 'personal information'],
    extras: ['certifications', 'certificates', 'licences and certifications', 'awards', 'honours', 'honors', 'awards and honours',
      'achievements', 'publications', 'interests', 'hobbies', 'hobbies and interests', 'languages', 'references', 'volunteering',
      'volunteer experience', 'courses', 'training', 'activities', 'extracurricular activities', 'additional information', 'other',
      toSort.toLowerCase()],
  };
  const sectionOf = new Map(Object.entries(headingNames).flatMap(([section, names]) => names.map(name => [name, section])));
  const bulletMark = /^(?:[-*+–·]\s+|[•▪◦‣●○■□➢►]\s*|\d{1,2}[.)]\s+)/u;
  const titleWords = /\b(?:engineer|developer|designer|manager|intern|lead|analyst|consultant|architect|administrator|scientist|director|officer|assistant|specialist|freelancer?|founder|teacher|tutor|technician|head of|coordinator|tester|programmer|writer|editor|owner|associate|apprentice|trainee|contractor|volunteer|representative|advis[eo]r|student)\b/i;
  const schoolWords = /\b(?:university|college|school|institute|academy|polytechnic|bootcamp|iit|nit|iiit)\b/i;
  const degreeWords = /\b(?:b\.?\s?sc|bachelor(?:'?s)?|b\.?\s?tech|b\.?eng|master(?:'?s| of)|m\.?\s?sc|m\.?\s?tech|diploma|ph\.?d|degree|certificate|a-levels?|gcses?|hnd|btec|mba|bca|mca|b\.a|m\.a|b\.e|foundation|higher secondary|senior secondary)\b/i;
  const isDegree = text => degreeWords.test(text) || /\b(?:BA|BE|BS|MA|MS)\b/.test(text);
  const placeShape = /^(?:remote|hybrid|[\p{Lu}][\p{L}.'’-]*(?: [\p{L}.'’-]+){0,3}(?:, ?[\p{Lu}][\p{L}.'’ -]{1,30}){1,2})(?: \((?:remote|hybrid)\))?$/iu;
  const isPlace = text => placeShape.test(text) && /^(?:\p{Lu}|remote|hybrid)/u.test(text) && !titleWords.test(text) && !schoolWords.test(text);
  const wordCount = text => text.split(/\s+/).filter(Boolean).length;
  const isSentence = text => text.length > 90 || (/[.!?]$/.test(text) && wordCount(text) >= 6);
  const continuesFrom = (previous, text) => /^[\p{Ll}(&,]/u.test(text) || (previous.length >= 60 && !/[.!?:;]$/.test(previous));

  // Splits text over a field's limit at a space so that nothing is cut off.
  function chunks(text, max) {
    const out = [];
    let rest = text;
    while (rest.length > max) {
      const space = rest.lastIndexOf(' ', max);
      const at = space > max / 2 ? space : max;
      out.push(rest.slice(0, at));
      rest = rest.slice(at).trim();
    }
    return rest ? [...out, rest] : out;
  }

  function readLines(text) {
    let blankBefore = true;
    return clean(text).slice(0, maxImportChars).split('\n').flatMap(raw => {
      let value = raw.replace(/\u00a0/g, ' ').trim();
      if (!value || /^[-_=*─—]{3,}$/.test(value)) {
        blankBefore = true;
        return [];
      }
      const level = /^#{1,6}(?=\s)/.exec(value)?.[0].length ?? 0;
      value = value.slice(level).trim().replace(/\*\*/g, '')
        .replace(/\[([^\]]+)\]\(<?([^)\s>]+)>?\)/g, (_, label, url) => (label.endsWith(shortUrl(url)) ? label.slice(0, -shortUrl(url).length) : label + ' ') + url.replace(/^mailto:/i, ''))
        .replace(/\\([\\`*_[\]<>~|#+.()-])/g, '$1');
      const isBullet = bulletMark.test(value);
      // Tabs and wide gaps separate columns, such as a job title and its dates.
      value = value.replace(bulletMark, '').replace(/\t+| {3,}/g, ' | ').replace(/\s+/g, ' ').trim();
      const item = { text: value, bullet: isBullet, blankBefore, level };
      blankBefore = false;
      return value ? [item] : [];
    });
  }

  function headingOf(item) {
    if (item.bullet || item.text.length > 60) return null;
    const title = item.text.replace(/[:\s]+$/, '');
    const section = sectionOf.get(title.toLowerCase().replace(/\s*&\s*/g, ' and '));
    if (section) return { section, title };
    return item.level === 2 ? { section: 'extras', title } : null;
  }

  const sentenceCase = title => title === title.toUpperCase()
    ? title.charAt(0) + title.slice(1).toLowerCase() : title;

  function splitSections(items) {
    const headings = items.map(headingOf);
    const named = headings.map((heading, index) => heading && items[index].text).filter(Boolean);
    const shouted = named.length > 1 && named.every(text => text === text.toUpperCase());
    const sections = [{ section: 'header', title: '', items: [] }];
    items.forEach((item, index) => {
      let heading = headings[index];
      const current = sections[sections.length - 1];
      // In a résumé whose headings are all in capitals, another short line in
      // capitals is a heading too, unless dates follow as they do for an employer.
      if (!heading && shouted && index > 0 && item.blankBefore && !item.bullet && /^[\p{Lu}][\p{Lu}\s&/,-]{3,40}$/u.test(item.text) &&
          wordCount(item.text) <= 5 && !items.slice(index, index + 3).some(next => takeDates(next.text))) {
        heading = { section: 'extras', title: item.text };
      }
      const inline = !heading && !item.bullet && current.section === 'header' &&
        /^((?:technical |core |key )?skills|technologies|(?:professional )?summary|profile|objective)\s*:\s+(.+)$/i.exec(item.text);
      if (inline) {
        sections.push({ section: sectionOf.get(inline[1].toLowerCase()), title: inline[1], items: [{ ...item, text: inline[2] }] });
      } else if (heading) sections.push({ ...heading, title: sentenceCase(heading.title), items: [] });
      else current.items.push(item);
    });
    return { sections, titled: sections.length > 1 };
  }

  // Without headings (the file importer drops them), blank lines and dates are
  // the only structure left.
  function guessSections(items) {
    const blocks = [];
    for (const item of items) {
      if (item.blankBefore || !blocks.length) blocks.push([]);
      blocks[blocks.length - 1].push(item);
    }
    const found = { header: blocks.shift() ?? [], summary: [], experience: [], education: [], skills: [], extras: [] };
    while (blocks.length && !blocks[0][0].bullet && blocks[0].every(item => item.text.length <= 100 && !takeDates(item.text)) &&
        blocks[0].some(item => /@|https?:|www\.|\.com\/|\+?\d[\d ()-]{8,}/.test(item.text))) found.header.push(...blocks.shift());
    let last;
    for (const block of blocks) {
      const text = block.map(item => item.text).join(' ');
      const heads = block.filter(item => !item.bullet).map(item => item.text);
      const lists = block.map(item => splitList(item.text.replace(/^[^:,]{2,40}:\s*/, '')));
      let target = 'extras';
      if (heads.some(head => takeDates(head)) && !block[0].bullet) {
        target = heads.some(head => schoolWords.test(head) || isDegree(head)) ? 'education' : 'experience';
      } else if (block[0].bullet && (last === 'experience' || last === 'education')) target = last;
      else if (lists.some(parts => parts.length >= 3) && lists.flat().every(part => part.length <= 40) && !/[.!?]$/.test(text)) target = 'skills';
      else if (!last && !block.some(item => item.bullet) && isSentence(text)) target = 'summary';
      if (target !== 'summary' && target !== 'extras') last = target;
      found[target].push(...block);
    }
    return Object.entries(found).filter(([, list]) => list.length)
      .map(([section, list]) => ({ section, title: section === 'extras' ? toSort : '', items: list }));
  }

  // Splits at commas and similar marks, but not inside brackets: "AWS (S3, EC2)".
  function splitList(text) {
    const out = [''];
    let depth = 0;
    for (const char of text) {
      if (char === '(') depth++;
      if (char === ')') depth = Math.max(0, depth - 1);
      if (!depth && /[,;|•·]/.test(char)) out.push('');
      else out[out.length - 1] += char;
    }
    return out.map(part => part.trim().replace(/\.$/, '')).filter(Boolean);
  }

  const urlShape = /\b(?:https?:\/\/|www\.)[^\s|,;<>"']+|\b(?:[a-z\d-]{1,63}\.){1,5}(?:com|dev|io|net|org|me|co|app|in|uk|tech|ai|page|site|xyz|eu|de|ca|au)\b(?:\/[^\s|,;<>"']*)?/;
  const contactLabel = /\b(?:e-?mail|phone|telephone|tel|mobile|mob|cell|website|web|portfolio|blog|github|gitlab|linkedin|twitter|address|location|based in)\s*:?\s*$/i;

  function readHeader(items, model, unsure) {
    const { basics } = model;
    let first = true;
    for (const { text: original } of items) {
      let text = original;
      if (first && /^(?:curriculum vitae|cv|r[eé]sum[eé])$/i.test(text)) continue;
      const take = (match, keep) => {
        const before = text.slice(0, match.index);
        const label = contactLabel.exec(before)?.[0] ?? '';
        text = before.slice(0, before.length - label.length) + ' | ' + text.slice(match.index + match[0].length);
        keep(match[0], label.replace(/[:\s]+$/, ''));
      };
      const email = !basics.email && /[^\s@|,;:()<>"']{1,64}@[^\s@|,;()<>"']{1,190}\.[a-z]{2,24}/i.exec(text);
      if (email) take(email, value => { basics.email = value; });
      for (let match; basics.links.length < limits.links && (match = urlShape.exec(text));) {
        take(match, (value, label) => {
          const url = linkUrl(value.replace(/[).]+$/, ''));
          if (url) basics.links.push({ url, label: networkOf(url) || (label ? sentenceCase(label.charAt(0).toUpperCase() + label.slice(1)) : 'Website') });
          else unsure.push(value);
        });
      }
      const phone = !basics.phone && /(?:\+|\b00)?\(?\d[\d\s().-]{6,}\d/.exec(text);
      if (phone && phone[0].replace(/\D/g, '').length <= 15 && !/^(?:19|20)\d\d\s*[–-]\s*(?:19|20)\d\d$/.test(phone[0])) take(phone, value => { basics.phone = value.trim(); });
      for (const part of text.split(/\s*[|•·]\s*/)) {
        const place = /^(?:location|address|based in)\s*:?\s+(.+)$/i.exec(part)?.[1];
        const piece = (place ?? part).replace(/^[\s,;:/–-]+|[\s,;:/–-]+$/g, '');
        if (!piece) continue;
        if (first && !basics.name && piece.length <= 60 && wordCount(piece) <= 6 && /^[\p{L}\p{M} .'’,-]+$/u.test(piece) && !titleWords.test(piece)) {
          basics.name = piece;
        } else if (!basics.location && (place || isPlace(piece))) basics.location = piece;
        else if (isSentence(piece) || model.summary) model.summary += (model.summary ? '\n' : '') + piece;
        else if (!basics.headline && piece.length <= 160 && /\p{L}/u.test(piece)) basics.headline = piece;
        else unsure.push(piece);
        first = false;
      }
    }
  }

  function groupEntries(items, dated) {
    const entries = [];
    let entry;
    const datesAhead = index => {
      for (let at = index; at < Math.min(index + 4, items.length); at++) {
        if (items[at].bullet || (at > index && items[at].blankBefore)) return false;
        if (takeDates(items[at].text)) return true;
      }
      return false;
    };
    const open = item => {
      entry = { head: item ? [item.text] : [], body: [], titled: item?.level >= 3 };
      entries.push(entry);
    };
    items.forEach((item, index) => {
      const { text } = item;
      if (item.bullet) {
        if (!entry) open();
        entry.body.push(text);
        return;
      }
      const ahead = dated && datesAhead(index);
      if (!entry || item.level >= 3) open(item);
      // Markdown says where each entry starts, so nothing has to be guessed.
      else if (entry.titled) (entry.body.length || isSentence(text) ? entry.body : entry.head).push(text);
      else if (entry.body.length) {
        const last = entry.body.length - 1;
        if (!item.blankBefore && !ahead && continuesFrom(entry.body[last], text)) entry.body[last] += ' ' + text;
        else if (!ahead && (isSentence(text) || text.endsWith(':'))) entry.body.push(text);
        else open(item);
      } else {
        const hasDates = entry.head.some(head => takeDates(head));
        const complete = dated ? hasDates : true;
        if (item.blankBefore && complete && !isSentence(text)) open(item);
        else if (hasDates && takeDates(text)) open(item);
        else if (hasDates && entry.head.length > 2 && ahead) open(item);
        else if (isSentence(text) && !ahead) entry.body.push(text);
        else entry.head.push(text);
      }
    });
    return entries;
  }

  // Pulls the dates out of an entry's heading lines and splits what is left.
  function readHead(head) {
    let dates;
    const pieces = head.flatMap(text => {
      const found = !dates && takeDates(text);
      if (found) dates = found;
      return (found ? found.rest : text).split(/\s*\|\s*|\s+[·•@–—-]\s+/).map(piece => piece.trim()).filter(Boolean);
    });
    return { pieces, start: dates?.start ?? '', end: dates?.end ?? '', current: dates?.current ?? false };
  }

  function takePiece(pieces, test) {
    const index = pieces.findIndex(test);
    return index < 0 ? '' : pieces.splice(index, 1)[0];
  }

  function readRole({ head, body }) {
    const { pieces, ...dates } = readHead(head);
    let title = takePiece(pieces, piece => titleWords.test(piece));
    const at = /^(.+?)\s+at\s+(.+)$/i.exec(title);
    if (at && titleWords.test(at[1])) {
      title = at[1];
      pieces.unshift(at[2]);
    }
    title ||= pieces.length > 1 || !isPlace(pieces[0] ?? '') ? pieces.shift() ?? '' : '';
    const comma = /^([^,]+), +(.+)$/.exec(title);
    if (comma && (!pieces.length || (pieces.length === 1 && isPlace(pieces[0])))) {
      title = comma[1];
      pieces.unshift(comma[2]);
    }
    let company = pieces.shift() ?? '';
    let location = takePiece(pieces, isPlace);
    const parts = /^(.+?), +(?!(?:inc|ltd|llc|llp|gmbh|pvt|co|corp|plc|limited)\b)(.+)$/i.exec(company);
    if (!location && parts) [, company, location] = parts;
    return { title, company, location, ...dates, bullets: [...pieces, ...body].flatMap(text => chunks(text, limits.bullet)) };
  }

  function readStudy({ head, body }) {
    const { pieces, start, end, current } = readHead(head);
    const split = pieces.flatMap(piece => schoolWords.test(piece) && isDegree(piece) ? piece.split(/,\s*/) : [piece]);
    const degree = takePiece(split, piece => isDegree(piece));
    const school = takePiece(split, piece => schoolWords.test(piece)) || (degree ? split.shift() ?? '' : '');
    return { school, degree: degree || (split.shift() ?? ''), start, end: current ? 'Present' : end, detail: [...split, ...body].join('\n') };
  }

  function readProject({ head, body }) {
    const project = { name: '', url: '', tech: '', repo: '', bullets: [] };
    for (const text of head) {
      for (const piece of text.split(/\s*\|\s*/)) {
        const match = urlShape.exec(piece);
        // "Socket.io chat" names a library, so a bare domain has to stand alone.
        const url = match && !project.url && (/^(?:https?:|www\.)|\//.test(match[0]) || match[0] === piece) && webUrl(match[0]);
        const rest = (url ? piece.replace(match[0], '') : piece).replace(/^[\s:–-]+|[\s:(–-]+$/g, '').replace(/\(\s*\)/, '');
        if (url) {
          project.url = url;
          project.repo = repoFromUrl(url);
        }
        const tech = /^(?:tech(?:nologies|nology| stack)?|stack|tools|built with|using)\s*:?\s+(.+)$/i.exec(rest)?.[1];
        if (!rest || /^(?:link|repo|repository|source|demo|url|github)$/i.test(rest)) continue;
        if (!project.name && !tech) project.name = rest;
        else if (!project.tech && (tech || (splitList(rest).length > 1 && !isSentence(rest))) && (tech ?? rest).length <= 300) project.tech = tech ?? rest;
        else project.bullets.push(rest);
      }
    }
    for (const text of body) {
      const tech = !project.tech && /^(?:technologies|tech(?: stack)?|stack|built with)\s*:\s+(.{1,300})$/i.exec(text)?.[1];
      if (tech) project.tech = tech;
      else project.bullets.push(...chunks(text, limits.bullet));
    }
    return project;
  }

  function readSkills(items, unsure) {
    const groups = [];
    let open = false;
    for (const { text, bullet } of items) {
      const labelled = /^([^:,]{2,60}):\s*(.*)$/.exec(text);
      const parts = splitList(labelled ? labelled[2] : text);
      if (parts.some(part => part.length > limits.skillItem)) {
        unsure.push(text);
        continue;
      }
      const loose = groups.find(group => !group.group);
      if (labelled) groups.push({ group: labelled[1].trim(), items: parts });
      else if (open && !bullet) groups[groups.length - 1].items.push(...parts);
      else if (loose) loose.items.push(...parts);
      else groups.push({ group: '', items: parts });
      // A line ending in a comma carries on below.
      open = /,$/.test(text);
    }
    return groups;
  }

  // Joins wrapped lines back together. Prose runs on until a sentence ends; a
  // list of short lines does not.
  function readParagraphs(items, prose = false) {
    const out = [];
    for (const { text, bullet, blankBefore } of items) {
      const last = out[out.length - 1];
      if (last && !bullet && !blankBefore && (continuesFrom(last, text) || (prose && !/[.!?:]$/.test(last)))) out[out.length - 1] += ' ' + text;
      else out.push(text);
    }
    return out;
  }

  function readPlainText(text) {
    const model = blank();
    const unsure = [];
    const split = splitSections(readLines(text));
    for (const { section, title, items } of split.titled ? split.sections : guessSections(split.sections[0].items)) {
      if (!items.length) continue;
      if (section === 'header') readHeader(items, model, unsure);
      else if (section === 'summary') model.summary = [model.summary, ...readParagraphs(items, true)].filter(Boolean).join('\n');
      else if (section === 'skills') model.skills.push(...readSkills(items, unsure));
      else if (section === 'extras') model.extras.push({ heading: title, items: readParagraphs(items).flatMap(item => chunks(item, limits.bullet)) });
      else {
        for (const entry of groupEntries(items, section !== 'projects')) {
          if (section === 'projects' && !entry.head.length) {
            for (const item of entry.body) {
              const named = /^([^:]{2,60}?)(?::| [–-]) +(.+)$/.exec(item);
              model.projects.push(readProject({ head: named ? [named[1]] : [], body: [named ? named[2] : item] }));
            }
          } else if (!entry.head.length) unsure.push(...entry.body);
          else if (section === 'education') model.education.push(readStudy(entry));
          else model[section].push((section === 'projects' ? readProject : readRole)(entry));
        }
      }
    }
    // Whatever is over a limit moves out rather than being cut off.
    if (model.summary.length > limits.summary) {
      const parts = chunks(model.summary, limits.summary);
      model.summary = parts.shift();
      unsure.push(...parts);
    }
    for (const role of model.experience) unsure.push(...role.bullets.splice(limits.bullets));
    for (const project of model.projects) unsure.push(...project.bullets.splice(limits.bullets));
    if (unsure.length) {
      const items = unsure.flatMap(item => chunks(item, limits.bullet));
      const existing = model.extras.find(extra => extra.heading === toSort);
      if (existing) existing.items.push(...items);
      else model.extras.push({ heading: toSort, items });
    }
    return model;
  }

  function fromPlainText(text) {
    try {
      return normalise(readPlainText(text));
    } catch {
      return normalise({ extras: [{ heading: toSort, items: chunks(line(text, maxImportChars), limits.bullet) }] });
    }
  }

  // ---- Checks ---------------------------------------------------------------

  const pageMetrics = { clear: [104, 51], compact: [132, 59], classic: [94, 57] };

  // Counts wrapped lines the way the Word template lays them out. An estimate:
  // fonts and printers differ.
  function estimatePages(model) {
    const { headline, contact, sections, template } = layout(model);
    const [perLine, perPage] = pageMetrics[template];
    const wrapped = text => Math.max(1, Math.ceil(text.length / perLine));
    let total = 2 + (headline ? 1 : 0) + (contact.length ? wrapped(contact.map(item => item.text).join('  |  ')) : 0);
    for (const { paragraphs: text = [], entries = [], groups = [], bullets = [] } of sections) {
      total += 2.2;
      for (const item of [...text, ...bullets]) total += wrapped(item);
      for (const { label, items } of groups) total += wrapped(label + ': ' + items.join(', '));
      for (const entry of entries) {
        total += 1.5 + (entry.detail || entry.url || entry.dates ? 1.2 : 0);
        for (const item of entry.bullets) total += wrapped(item);
      }
    }
    return Math.round(total / perPage * 10) / 10;
  }

  const numberWords = /\d|\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens?|hundreds?|thousands?|millions?|half|halved|twice|doubled|tripled)\b/i;
  const pronouns = new Set(['my', 'me', 'myself', 'mine', 'we', 'our', 'ours', 'ourselves', "i'm", "i've", "i'd", "i'll", "we've", "we're"]);

  // Returns the first pronoun, leaving alone "Phase I", "I/O" and "US".
  function pronounIn(text) {
    const words = text.replace(/’/g, "'").split(/\s+/);
    for (const [index, word] of words.entries()) {
      const bare = word.replace(/^[("“]+|[.,;:!?)"”]+$/g, '');
      if (pronouns.has(bare.toLowerCase()) && !/^[A-Z]{2,}$/.test(bare)) return bare;
      if (bare === 'I' && word === 'I' && /^\p{Ll}/u.test(words[index + 1] ?? '') &&
          (index === 0 || !/^\p{Lu}[\p{L}\d]*$/u.test(words[index - 1]))) return bare;
    }
    return '';
  }

  // Rules of thumb, not a verdict. Hidden sections are left alone because they
  // are not in any export.
  function checks(value) {
    const model = normalise(value);
    const { basics, options } = model;
    const out = [];
    const add = (rule, level, section, item, message, bullet) => out.push({
      id: [rule, item?.id, bullet].filter(part => part !== undefined).join(':'), level, section, itemId: item?.id ?? null, message,
      ...(bullet !== undefined && { bullet }),
    });
    const shown = key => options.hidden.includes(key) ? [] : model[key].filter(filled);

    if (!basics.name) add('missing-name', 'fix', 'basics', null, 'Add your name at the top.');
    if (!basics.email) add('missing-email', 'fix', 'basics', null, 'Add an email address so that people can reply to you.');
    else if (!emailShape.test(basics.email)) add('email-shape', 'fix', 'basics', null, 'Check your email address. It does not look complete.');
    if (!basics.phone) add('missing-phone', 'consider', 'basics', null, 'Consider a phone number. Many application forms ask for one.');
    if (!basics.location) add('missing-location', 'consider', 'basics', null, 'Consider a city or region, or “Remote”. A full address is not needed.');
    if (!basics.links.length) add('missing-link', 'consider', 'basics', null, 'Consider a link to your GitHub profile or portfolio.');
    basics.links.forEach((link, index) => {
      if (/^http:/i.test(link.url)) {
        add('insecure-link-' + (index + 1), 'consider', 'basics', null, 'The link to ' + shortUrl(link.url) + ' starts with http. Use the https address if the site has one.');
      }
    });

    function writing(section, item, text, bullet) {
      const place = bullet === undefined ? 'The summary' : 'This bullet';
      const count = wordCount(text);
      if (bullet !== undefined && count > 30) {
        add('long-bullet', 'consider', section, item, 'This bullet has ' + count + ' words. Under about 30 is easier to scan, so consider splitting it.', bullet);
      }
      if (/^(?:was |were |i was )?responsible for\b/i.test(text)) {
        add('responsible-for', 'consider', section, item, place + ' starts with “Responsible for”. A verb such as “Built” or “Ran” says what you did.', bullet);
      }
      const pronoun = pronounIn(text);
      if (pronoun) add('pronoun', 'consider', section, item, place + ' uses “' + pronoun + '”. Résumés usually leave out I, my and we.', bullet);
    }
    if (model.summary && !options.hidden.includes('summary')) writing('summary', null, model.summary);

    for (const section of ['experience', 'projects']) {
      for (const item of shown(section)) {
        item.bullets.forEach((text, index) => writing(section, item, text, index));
        if (section === 'projects') {
          if (/^http:/i.test(item.url)) {
            add('insecure-link', 'consider', section, item, 'This project link starts with http. Use the https address if the site has one.');
          }
          continue;
        }
        if (!item.start && !item.end && !item.current) add('missing-dates', 'fix', section, item, 'Add dates to this role. A month and year, or just years, are enough.');
        else if (item.start && !item.end && !item.current) add('missing-end', 'consider', section, item, 'Add an end date, or mark this role as current.');
        if (item.bullets.length && !item.bullets.some(text => numberWords.test(text))) {
          add('no-number', 'consider', section, item, 'No bullet in this role has a number. If you know a true one, such as users, time saved or team size, consider adding it.');
        }
      }
    }
    for (const item of shown('education')) {
      if (!item.start && !item.end) add('missing-dates', 'consider', 'education', item, 'Consider a year for this entry. A finish year is enough.');
    }
    for (const extra of shown('extras')) {
      if (extra.heading === toSort) add('to-sort', 'fix', 'extras', extra, 'Move this imported text to the right section, or delete it.');
    }
    const pages = estimatePages(model);
    if (pages > 2) add('length', 'consider', 'document', null, 'This is about ' + pages + ' pages. Two is a common upper limit, so consider trimming older or less relevant entries.');
    return out;
  }

  // ---- Words from a posting ---------------------------------------------------

  const knownTerms = ('.net|a11y|a/b testing|accessibility|agile|airflow|ajax|algorithms|android|angular|ansible|apache|api|apis|api design|' +
    'asp.net|astro|automation|aws|azure|babel|bash|bigquery|bootstrap|c#|c++|caching|cassandra|celery|ci/cd|circleci|clickhouse|' +
    'cloudflare|cloudformation|cloudwatch|code review|code reviews|computer vision|continuous delivery|continuous integration|css|cypress|d3|' +
    'dashboards|data analysis|data modelling|data modeling|data pipelines|data structures|data visualisation|data visualization|databricks|' +
    'datadog|dbt|debugging|deep learning|design patterns|design systems|devops|distributed systems|django|docker|documentation|dynamodb|' +
    'elasticsearch|electron|elixir|end-to-end testing|es6|eslint|etl|event-driven|expo|fastapi|figma|firebase|flutter|gatsby|gcp|git|github|' +
    'github actions|gitlab|google analytics|google cloud|gradle|grafana|graphql|grpc|hadoop|haskell|html|html5|incident response|' +
    'infrastructure as code|integration testing|integration tests|ios|java|javascript|jenkins|jest|jira|jquery|js|json|junit|jwt|kafka|keras|' +
    'kotlin|kubernetes|laravel|linux|llm|llms|load testing|lua|machine learning|mariadb|material ui|matlab|maven|microservices|mlflow|mlops|' +
    'mobile-first|mocha|mongodb|monitoring|mysql|natural language processing|nestjs|next.js|nginx|nlp|node|node.js|nosql|numpy|nuxt|oauth|' +
    'object-oriented programming|observability|on-call|openapi|opentelemetry|oracle|pair programming|pandas|performance testing|perl|php|' +
    'playwright|postgres|postgresql|power bi|powershell|project management|prometheus|pytest|python|pytorch|rabbitmq|react|react native|' +
    'react query|redis|redux|refactoring|regression testing|responsive design|rest|rest api|rest apis|restful|restful apis|rxjs|saas|sass|' +
    'scikit-learn|scrum|scss|security|selenium|seo|serverless|shopify|snowflake|socket.io|spark|spring boot|sql|sqlite|statistics|storybook|' +
    'stripe|supabase|svelte|swiftui|system design|tableau|tailwind|tailwind css|tdd|technical writing|tensorflow|terraform|test automation|' +
    'testing library|three.js|typescript|unit testing|unit tests|user research|ux|version control|vite|vitest|vue|vue.js|wcag|web components|' +
    'webassembly|webgl|webpack|websockets|wordpress|xcode|xml|yaml').split('|');
  // Ordinary words in lower case, so these count only with their capital.
  const casedTerms = ['C', 'R', 'Go', 'Rust', 'Ruby', 'Ruby on Rails', 'Swift', 'Dart', 'Scala', 'Spring', 'Express', 'Flask', 'Unity', 'Excel', 'Helm', 'Rails', 'Slack', 'Notion'];
  const plainCapitals = new Set(('uk us usa eu uae hr cv ceo cto cfo vp pto asap llc ltd inc plc gbp usd eur inr and or not the a an we you your our i ' +
    'if in on at to as is it ok faq eoe id pm am tbc tbd hq bsc msc ba bs ms phd btech degree january february march april may june july august ' +
    'september october november december jan feb mar apr jun jul aug sep sept oct nov dec monday tuesday wednesday thursday friday saturday sunday ' +
    'english remote hybrid').split(' '));
  const boilerplate = new Set(('about above across additional after again against ahead along already also always among annual another anyone apply ' +
    'applicants application applications around based because become before being believe below benefits best better between beyond both bonus bring ' +
    'build building business candidate candidates career change clear closely colleagues collaborate collaborative come comfortable commercial ' +
    'committed communicate communication company competitive complex contribute could create culture current customers daily deliver delivering ' +
    'demonstrated describe description desirable detail develop developer developers developing development different diverse drive during each ' +
    'employee employees employer employment engineer engineering engineers ensure environment equal essential every everyone excellent excited ' +
    'existing experience experienced experiences familiar familiarity features first flexible focus following fully further good great group grow ' +
    'growing growth hands happy have having help helping high highly hiring holiday hours ideal ideally impact improve including industry ' +
    'information interest interested interview issues join just keep knowledge large latest lead leading learn learning least level like looking love ' +
    'made maintain maintaining make making manage members minimum modern more most multiple must need needs never offer office once open ' +
    'opportunities opportunity other others over package part passion passionate people perks person place platform please plus position ' +
    'possible practices preferred previous problem problems process processes product products professional proficiency proficient program ' +
    'programming project projects proven provide quality quickly range related relevant required requirement requirements responsibilities ' +
    'responsible right role roles running salary self senior service services several share shared similar since skill skills small software solid ' +
    'solution solutions solve some stakeholders start status strong successful such support supportive system systems take team teams technical ' +
    'technologies technology than that their them then there these they thing things think this those through time tools together total training ' +
    'under understand understanding until upon used users using value values various very want week well were what when where whether which while ' +
    'will willing with within without work working works world would write writing year years your yourself').split(' '));

  const escapePattern = text => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/ /g, '\\s+');

  // Whole terms only: "Java" is not found in "JavaScript", nor "C" in "C++".
  function termPattern(term, flags) {
    const letter = term.length === 1;
    return new RegExp('(^|[^\\p{L}\\p{N}' + (letter ? '\\-&' : '') + '])(' + escapePattern(term) + ')(?![\\p{L}\\p{N}+#' + (letter ? '\\-&\'’' : '') + '])', flags + 'u');
  }

  function postingTerms(posting) {
    const terms = new Map();
    let text = clean(posting).slice(0, maxImportChars);
    const add = (term, at) => {
      const key = term.toLowerCase();
      if (!terms.has(key) || terms.get(key).at > at) terms.set(key, { term: term.replace(/\s+/g, ' '), at });
    };
    const scan = (list, flags) => {
      for (const term of [...list].sort((a, b) => b.length - a.length)) {
        const pattern = termPattern(term, flags);
        // Blanking a match keeps "React Native" from also counting as "React".
        text = text.replace(pattern, (match, before, found, at) => {
          if (term === 'Go' && /^\s+(?!(?:and|or|is|developer|engineer|experience|programming|backend|services?)\b)\p{Ll}/u.test(text.slice(at + match.length))) return match;
          add(found, at + before.length);
          return before + '\u0001'.repeat(found.length);
        });
      }
    };
    scan(knownTerms, 'gi');
    scan(casedTerms, 'g');

    // Names of the employer are capitalised too, but are no use in a résumé.
    const employers = new Set(Array.from(text.matchAll(/\b(?:[Aa]t|[Jj]oin|[Jj]oining|[Aa]bout|(?:based|office|offices|company|team|located) in) (\p{Lu}[\p{L}\p{N}]+)/gu), match => match[1].toLowerCase()));
    const words = [];
    for (const row of text.matchAll(/[^\n]+/g)) {
      if (/^\W*(?:location|salary|benefits|posted|deadline|company|job title|about us)\b/i.test(row[0])) continue;
      let starts = true;
      let previous;
      for (const match of row[0].matchAll(/([\p{L}\p{N}][\p{L}\p{N}'’+#]*(?:[./-][\p{L}\p{N}+#]+)*)|[.!?:•·*–—-]+(?=\s)|\S/gu)) {
        if (!match[1]) {
          if (/[.!?:•·*–—-]/.test(match[0])) starts = true;
          previous = undefined;
          continue;
        }
        const word = { text: match[1], at: row.index + match.index, starts };
        const mixed = /\p{Ll}\p{Lu}|\p{L}\d|\d\p{L}{2}|[+#]/u.test(word.text) || /^\p{Lu}{2,}s?$/u.test(word.text);
        word.named = (mixed || (!starts && /^\p{Lu}/u.test(word.text))) && !/^\d/.test(word.text);
        starts = false;
        if (word.named && previous?.named && row[0].slice(previous.at + previous.text.length - row.index, match.index) === ' ' &&
            wordCount(previous.text) < 3 && !plainCapitals.has(word.text.toLowerCase())) {
          previous.text += ' ' + word.text;
        } else {
          words.push(word);
          previous = word;
        }
      }
    }
    const counts = new Map();
    for (const { text: word } of words) counts.set(word.toLowerCase(), (counts.get(word.toLowerCase()) ?? 0) + 1);
    for (const { text: word, at, named } of words) {
      const key = word.toLowerCase().replace(/['’]s$/, '');
      if (word.length > 60 || plainCapitals.has(key) || boilerplate.has(key) || employers.has(key.split(' ')[0])) continue;
      if (named || (counts.get(key) > 1 && key.length >= 5 && !/['’\d]/.test(key))) add(word.replace(/['’]s$/, ''), at);
    }
    return [...terms.values()].sort((a, b) => a.at - b.at).map(item => item.term).slice(0, 40);
  }

  // Compares spelling only. It cannot tell that "Postgres" and "PostgreSQL" are
  // the same thing, or how well a term is backed up.
  function keywordCoverage(model, posting) {
    const resume = toText(model);
    const result = { found: [], missing: [] };
    for (const term of postingTerms(posting)) {
      const present = termPattern(term, casedTerms.includes(term) ? '' : 'i').test(resume);
      result[present ? 'found' : 'missing'].push(term);
    }
    return result;
  }

  window.SkillBridgeResume = {
    storageKey, sectionKeys, templates, papers, limits, docxType,
    blank, normalise, isEmpty, load, save, clear, newItem, layout, filename,
    toText, toMarkdown, toJSONResume, fromJSONResume, toDocx, fromPlainText,
    checks, estimatePages, keywordCoverage, merge,
    webUrl, linkUrl, splitList, chunks, maxImportChars, toSortHeading: toSort,
  };
})();
