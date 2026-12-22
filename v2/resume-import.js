'use strict';

// Reads a résumé from a PDF or Word (.docx) file in the browser and puts its
// text into the interview "Résumé excerpts" field. The résumé builder calls
// extract(file, { headings: true }), which keeps what the builder sorts by:
// section headings, columns and Word's heading levels. Nothing is uploaded: DOCX is
// unzipped with the browser's DecompressionStream and PDF text comes from the
// vendored pdf.js (v2/vendor/pdfjs, Apache-2.0), loaded only when needed.
(() => {
  const maxFileBytes = 8 * 1024 * 1024;
  const maxXmlBytes = 16 * 1024 * 1024;
  const maxPdfPages = 20;
  const maxChars = 40000;
  const wordNs = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const compatibilityNs = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
  const sectionHeadings = new Set([
    'experience', 'work experience', 'professional experience', 'employment', 'employment history',
    'education', 'skills', 'technical skills', 'projects', 'selected projects', 'summary',
    'profile', 'professional summary', 'certifications', 'awards', 'publications', 'interests',
    'languages', 'contact', 'references', 'volunteering', 'volunteer experience',
  ]);

  class ImportError extends Error {}

  // ---- DOCX ---------------------------------------------------------------

  function zipEntry(bytes, wanted) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        end = i;
        break;
      }
    }
    if (end < 0) throw new ImportError('This file is not a valid Word document.');
    const count = view.getUint16(end + 10, true);
    let offset = view.getUint32(end + 16, true);
    for (let index = 0; index < count; index++) {
      if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) break;
      const method = view.getUint16(offset + 10, true);
      const compressed = view.getUint32(offset + 20, true);
      const size = view.getUint32(offset + 24, true);
      const nameLength = view.getUint16(offset + 28, true);
      const extraLength = view.getUint16(offset + 30, true);
      const commentLength = view.getUint16(offset + 32, true);
      const local = view.getUint32(offset + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
      if (name === wanted) {
        if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) break;
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        if (start + compressed > bytes.length) break;
        return { method, size, data: bytes.subarray(start, start + compressed) };
      }
      offset += 46 + nameLength + extraLength + commentLength;
    }
    throw new ImportError('This Word document has no readable text.');
  }

  async function inflate(entry) {
    if (entry.method === 0) return entry.data;
    if (entry.method !== 8 || typeof DecompressionStream !== 'function') {
      throw new ImportError('This browser cannot read this Word document. Paste the text instead.');
    }
    const reader = new Blob([entry.data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxXmlBytes) {
        await reader.cancel();
        throw new ImportError('This Word document is too large to read here.');
      }
      chunks.push(value);
    }
    const out = new Uint8Array(total);
    let position = 0;
    for (const chunk of chunks) {
      out.set(chunk, position);
      position += chunk.length;
    }
    return out;
  }

  function insideFallback(node) {
    for (let parent = node.parentNode; parent; parent = parent.parentNode) {
      if (parent.namespaceURI === compatibilityNs && parent.localName === 'Fallback') return true;
    }
    return false;
  }

  function closestParagraph(node) {
    for (let parent = node.parentNode; parent; parent = parent.parentNode) {
      if (parent.namespaceURI === wordNs && parent.localName === 'p') return parent;
    }
    return null;
  }

  const propertiesOf = paragraph => [...paragraph.childNodes].find(node => node.namespaceURI === wordNs && node.localName === 'pPr');

  // Word's own heading level, from the built-in style ids "Heading1" and so on.
  function headingLevel(paragraph) {
    const style = [...propertiesOf(paragraph)?.childNodes ?? []].find(node => node.namespaceURI === wordNs && node.localName === 'pStyle');
    return Number(/^heading\s?([1-6])$/i.exec(style?.getAttributeNS(wordNs, 'val') ?? '')?.[1] ?? 0);
  }

  // Numbered or bulleted paragraphs carry numPr directly or use a List style.
  function isListParagraph(paragraph) {
    const properties = propertiesOf(paragraph);
    if (!properties) return false;
    for (const child of properties.childNodes) {
      if (child.namespaceURI !== wordNs) continue;
      if (child.localName === 'numPr') return true;
      if (child.localName === 'pStyle' && /^list/iu.test(child.getAttributeNS(wordNs, 'val') ?? '')) return true;
    }
    return false;
  }

  function docxParagraphs(xml) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new ImportError('This Word document could not be read.');
    const paragraphs = new Map();
    for (const node of doc.getElementsByTagNameNS(wordNs, '*')) {
      const { localName } = node;
      if (localName === 'p' && !paragraphs.has(node)) {
        paragraphs.set(node, { parts: [], list: isListParagraph(node), level: headingLevel(node) });
        continue;
      }
      if (localName !== 't' && localName !== 'tab' && localName !== 'br' && localName !== 'cr') continue;
      if (localName === 'tab' && node.parentNode?.localName === 'tabs') continue;
      if (insideFallback(node)) continue;
      const paragraph = paragraphs.get(closestParagraph(node));
      if (!paragraph) continue;
      paragraph.parts.push(localName === 't' ? node.textContent : localName === 'tab' ? '\t' : '\n');
    }
    return [...paragraphs.values()].map(({ parts, list, level }) => ({ text: parts.join(''), list, level }));
  }

  // Heading levels become Markdown marks: sections are "##", entries "###". The
  // name at the top is often a heading too, so the first line never gets one.
  function outline(paragraphs) {
    const top = Math.min(...paragraphs.slice(1).map(({ level }) => level || 9));
    return paragraphs.map(({ text, list, level }, index) =>
      (index && level && text.trim() ? (level === top ? '## ' : '### ') : list ? '- ' : '') + text).join('\n');
  }

  async function readDocx(buffer, { headings = false } = {}) {
    const bytes = new Uint8Array(buffer);
    const xml = new TextDecoder().decode(await inflate(zipEntry(bytes, 'word/document.xml')));
    const paragraphs = docxParagraphs(xml);
    if (headings) return formatBlocks([outline(paragraphs.slice(paragraphs.findIndex(({ text }) => text.trim())))], { headings });
    return formatBlocks(paragraphs.map(({ text, list }) =>
      text.split('\n').map((line, index) => (list && index === 0 ? '- ' : '') + line).join('\n')));
  }

  // ---- PDF ----------------------------------------------------------------

  let pdfModule;
  function loadPdfJs() {
    pdfModule ??= import(new URL('vendor/pdfjs/pdf.min.mjs', document.baseURI).href).then(pdfjs => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
      return pdfjs;
    }).catch(error => {
      pdfModule = undefined;
      throw error;
    });
    return pdfModule;
  }

  // Turns positioned text runs into lines, with a blank line wherever the
  // vertical gap is clearly larger than the normal line spacing.
  function pdfPageBlocks(items, { headings = false } = {}) {
    const lines = [];
    let current;
    let breakNext = true;
    for (const item of items) {
      if (typeof item.str !== 'string' || !Array.isArray(item.transform)) continue;
      const [, , , scaleY, x, y] = item.transform;
      const height = Math.abs(item.height || scaleY) || 10;
      if (item.str.trim()) {
        if (breakNext || !current || Math.abs(current.y - y) > height * 0.5) {
          current = { text: '', y, height, end: x };
          lines.push(current);
        } else if (headings && x - current.end > height * 2) {
          // A wide gap is a column, such as the dates at the end of a line.
          current.text += '\t';
        } else if (current.text && !/\s$/u.test(current.text) && x - current.end > height * 0.15) {
          current.text += ' ';
        }
        current.text += item.str;
        current.end = x + (item.width || 0);
        current.height = Math.max(current.height, height);
        breakNext = false;
      } else if (current && item.str) {
        current.text += ' ';
      }
      if (item.hasEOL) breakNext = true;
    }
    const blocks = [];
    let previous;
    for (const line of lines) {
      const text = headings ? line.text.replace(/ *\t\s*/gu, '\t').replace(/ +/g, ' ').trim() : line.text.replace(/\s+/gu, ' ').trim();
      if (!text) continue;
      if (previous && previous.y - line.y > Math.max(previous.height, line.height) * 1.75) blocks.push('');
      blocks.push(text);
      previous = line;
    }
    return blocks;
  }

  async function readPdf(buffer, pdfjs, options) {
    pdfjs ??= await loadPdfJs();
    let task;
    let pdf;
    try {
      task = pdfjs.getDocument({
        data: new Uint8Array(buffer),
        isEvalSupported: false,
        disableFontFace: true,
        useSystemFonts: false,
        stopAtErrors: false,
        verbosity: 0,
      });
      pdf = await task.promise;
    } catch (error) {
      if (error?.name === 'PasswordException') throw new ImportError('This PDF is password protected. Paste the text instead.');
      throw new ImportError('This PDF could not be read.');
    }
    try {
      const pages = [];
      for (let number = 1; number <= Math.min(pdf.numPages, maxPdfPages); number++) {
        const page = await pdf.getPage(number);
        pages.push(pdfPageBlocks((await page.getTextContent()).items, options).join('\n'));
        page.cleanup();
      }
      return formatBlocks([pages.join('\n\n')], options);
    } finally {
      await task.destroy();
    }
  }

  // ---- Shared -------------------------------------------------------------

  // Normalises extracted lines into the textarea's passage format: bullets
  // start passages, blank lines separate them and section headings are dropped,
  // or kept with a blank line before them. Kept text is not cut either: the
  // builder says so when there is too much of it.
  function formatBlocks(blocks, { headings = false } = {}) {
    const out = [];
    for (const block of blocks) {
      for (const raw of block.split('\n')) {
        const line = raw.replace(headings ? /[ \u00a0]+/g : /[ \t\u00a0]+/g, ' ').replace(/^\s*[•▪◦‣●○■□➢►–]\s*/u, '- ').trim();
        const heading = line.replace(/[:\s]+$/u, '').toLowerCase();
        if (sectionHeadings.has(heading)) {
          if (out.length && out[out.length - 1] !== '') out.push('');
          if (headings) out.push(line);
          continue;
        }
        if (!line) {
          if (out.length && out[out.length - 1] !== '') out.push('');
          continue;
        }
        out.push(line);
      }
      if (out.length && out[out.length - 1] !== '') out.push('');
    }
    while (out.length && out[out.length - 1] === '') out.pop();
    const text = out.join('\n');
    return text.length > maxChars && !headings ? text.slice(0, maxChars) : text;
  }

  function kindOf(file) {
    const name = file.name.toLowerCase();
    if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
    if (file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || name.endsWith('.docx')) return 'docx';
    return '';
  }

  async function extract(file, options) {
    const kind = kindOf(file);
    if (!kind) throw new ImportError('Choose a PDF or Word (.docx) file. Older .doc files are not supported.');
    if (file.size > maxFileBytes) throw new ImportError('This file is larger than 8 MB. Paste the text instead.');
    const buffer = await file.arrayBuffer();
    const text = kind === 'pdf' ? await readPdf(buffer, undefined, options) : await readDocx(buffer, options);
    if (!text.trim()) {
      throw new ImportError(kind === 'pdf'
        ? 'No selectable text was found. Scanned PDFs need to be pasted as text.'
        : 'This Word document has no readable text.');
    }
    return text;
  }

  window.SkillBridgeResumeImport = { ImportError, extract, readDocx, readPdf, formatBlocks, pdfPageBlocks };

  const input = document.getElementById('resume-file');
  const field = document.getElementById('resume');
  const status = document.getElementById('resume-import-status');
  if (!input || !field || !status) return;
  input.addEventListener('change', async () => {
    const [file] = input.files;
    if (!file) return;
    input.disabled = true;
    status.textContent = 'Reading ' + file.name + '…';
    try {
      const text = await extract(file);
      const sample = window.SkillBridgeInterview?.isSample?.() ?? false;
      const replace = !field.value.trim() || sample;
      field.value = replace ? text : field.value.replace(/\s+$/u, '') + '\n\n' + text;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      const passages = text.split(/\n\s*\n|\n(?=- )/u).filter(part => part.trim()).length;
      status.textContent = (replace ? 'Imported ' : 'Added ') + passages + (passages === 1 ? ' passage' : ' passages') +
        ' from ' + file.name + '. Check the text, then remove anything you do not want to practise.';
    } catch (error) {
      status.textContent = error instanceof ImportError ? error.message
        : 'This file could not be read here. Paste the text instead.';
    } finally {
      input.disabled = false;
      input.value = '';
    }
  });
})();
