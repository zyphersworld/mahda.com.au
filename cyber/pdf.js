/* Tiny PDF writer for the Cyber Watch help sheets. No libraries.
   Builds an A4 PDF with Helvetica, wrapped text, coloured headings,
   clickable links and page numbers. window.CyberPDF.make(blocks, meta) -> Blob
   blocks: {h1|h2|p|small|li|link|rule|gap} objects, see app.js. */
(function () {
  'use strict';
  // Helvetica and Helvetica-Bold widths for character codes 32..126 (per 1000 units)
  const W = {
    F1: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584],
    F2: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584]
  };
  // characters outside ASCII that WinAnsi can show, with their byte and width
  const EXTRA = { '‘': [0x91, 222], '’': [0x92, 222], '“': [0x93, 333], '”': [0x94, 333], '–': [0x96, 556], '—': [0x97, 1000], '…': [0x85, 1000], '•': [0x95, 350], '·': [0xB7, 278], '€': [0x80, 556], '£': [0xA3, 556], '©': [0xA9, 737], '°': [0xB0, 400], '×': [0xD7, 584], '›': [0x9B, 333], '‹': [0x8B, 333] };

  // turn text into WinAnsi bytes we can measure and print
  function enc(s) {
    const out = [];
    for (const ch of String(s).normalize('NFC')) {
      const c = ch.codePointAt(0);
      if (c >= 32 && c <= 126) out.push(c);
      else if (EXTRA[ch]) out.push(EXTRA[ch][0]);
      else if (c >= 0xA0 && c <= 0xFF) out.push(c);
      else if (c === 10 || c === 9) out.push(32);
      else if (/\p{L}/u.test(ch)) { const b = ch.normalize('NFD')[0].codePointAt(0); out.push(b >= 32 && b <= 126 ? b : 63); }
      // emoji and other symbols are dropped
    }
    return out;
  }
  const BYTE_W = {}; for (const [, [b, w]] of Object.entries(EXTRA)) BYTE_W[b] = w;
  const width = (bytes, font, size) => bytes.reduce((t, b) => t + (b >= 32 && b <= 126 ? W[font][b - 32] : BYTE_W[b] || 556), 0) * size / 1000;
  const lit = bytes => '(' + bytes.map(b => b === 40 || b === 41 || b === 92 ? '\\' + String.fromCharCode(b) : b < 32 || b > 126 ? '\\' + b.toString(8).padStart(3, '0') : String.fromCharCode(b)).join('') + ')';

  function wrap(text, font, size, max) {
    const words = enc(text).reduce((a, b) => { if (b === 32) a.push([]); else a[a.length - 1].push(b); return a; }, [[]]).filter(w => w.length);
    const lines = []; let cur = [];
    const sp = width([32], font, size);
    for (let w of words) {
      // a single word longer than the line gets broken
      while (width(w, font, size) > max) {
        let n = w.length; while (n > 1 && width(w.slice(0, n), font, size) > max) n--;
        if (cur.length) { lines.push(cur); cur = []; }
        lines.push(w.slice(0, n)); w = w.slice(n);
      }
      if (cur.length && width(cur, font, size) + sp + width(w, font, size) > max) { lines.push(cur); cur = []; }
      cur = cur.length ? cur.concat([32], w) : w.slice();
    }
    if (cur.length) lines.push(cur);
    return lines;
  }

  const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255].map(v => v.toFixed(3)).join(' '); };

  function make(blocks, meta) {
    const PW = 595.28, PH = 841.89, M = 48, CW = PW - M * 2, TOP = PH - M, BOTTOM = M + 30;
    const pages = []; let ops, annots, y;
    const newPage = () => { ops = []; annots = []; pages.push({ ops, annots }); y = TOP; };
    newPage();
    const need = h => { if (y - h < BOTTOM) newPage(); };
    const text = (bytes, x, yy, font, size, color) => ops.push(`BT /${font} ${size} Tf ${rgb(color)} rg ${x.toFixed(2)} ${yy.toFixed(2)} Td ${lit(bytes)} Tj ET`);
    const link = (url, x, yy, w, h) => { if (/^(https:|tel:|mailto:)/.test(url)) annots.push({ url, r: [x, yy - 2, x + w, yy + h] }); };

    for (const b of blocks) {
      if (b.gap) { y -= b.gap; continue; }
      if (b.rule) { need(10); ops.push(`${rgb('#d6dde6')} RG 0.8 w ${M} ${y.toFixed(2)} m ${PW - M} ${y.toFixed(2)} l S`); y -= 10; continue; }
      if (b.band) { // coloured title band
        const lines = wrap(b.band, 'F2', 20, CW - 28), sub = b.sub ? wrap(b.sub, 'F1', 10.5, CW - 28) : [];
        const h = 22 + lines.length * 24 + sub.length * 14;
        need(h + 8);
        ops.push(`${rgb('#0b1b2b')} rg ${M} ${(y - h).toFixed(2)} ${CW} ${h} re f`, `${rgb('#2dd4bf')} rg ${M} ${(y - h).toFixed(2)} 5 ${h} re f`);
        let yy = y - 30;
        for (const l of lines) { text(l, M + 18, yy, 'F2', 20, '#ffffff'); yy -= 24; }
        for (const l of sub) { text(l, M + 18, yy + 6, 'F1', 10.5, '#b8c7d6'); yy -= 14; }
        y -= h + 14; continue;
      }
      let font = 'F1', size = 10.5, color = '#1f2933', lead = 14.5, indent = 0, before = 0, after = 4, bullet = null;
      let str = b.p ?? b.small ?? b.li ?? b.h2 ?? b.h1 ?? b.link ?? '';
      if (b.h1) { font = 'F2'; size = 16; color = '#0b1b2b'; lead = 20; before = 6; after = 6; }
      if (b.h2) { font = 'F2'; size = 12.5; color = '#0f766e'; lead = 16; before = 10; after = 4; }
      if (b.small) { size = 8.5; color = '#5b6b7b'; lead = 11.5; }
      if (b.li !== undefined || b.link !== undefined) { indent = 14; bullet = b.num ? String(b.num) + '.' : '•'; }
      if (b.bold) font = 'F2';
      y -= before;
      const lines = wrap(str, font, size, CW - indent);
      const detail = b.d ? wrap(b.d, 'F1', 9, CW - indent) : [];
      const url = b.url && String(b.url);
      const urlLines = url && b.showUrl !== false ? wrap(url.replace(/^tel:/, 'Phone: '), 'F1', 8.5, CW - indent) : [];
      need(lines.length * lead + detail.length * 12 + urlLines.length * 11 + after + (b.h1 || b.h2 ? 56 : 0));   // keep a heading with what follows
      if (bullet) text(enc(bullet), M + 2, y - size - 2, 'F2', size, '#0f766e');
      for (const l of lines) {
        y -= lead;
        const lc = url ? '#0b5cad' : color;
        text(l, M + indent, y + (lead - size) - 2, font, size, lc);
        if (url) link(url, M + indent, y + (lead - size) - 2, width(l, font, size), size);
      }
      for (const l of detail) { y -= 12; text(l, M + indent, y + 1, 'F1', 9, '#4a5a6a'); }
      for (const l of urlLines) { y -= 11; text(l, M + indent, y + 1, 'F1', 8.5, '#0b5cad'); link(url, M + indent, y + 1, width(l, 'F1', 8.5), 8.5); }
      y -= after;
    }

    // footer on every page
    pages.forEach((pg, i) => {
      const f = enc(`${meta.footer}   ·   Page ${i + 1} of ${pages.length}`);
      pg.ops.push(`${rgb('#d6dde6')} RG 0.6 w ${M} ${M + 16} m ${PW - M} ${M + 16} l S`);
      pg.ops.push(`BT /F1 8 Tf ${rgb('#6b7b8b')} rg ${M} ${M + 4} Td ${lit(f)} Tj ET`);
    });

    // assemble objects
    const objs = [];
    const add = s => { objs.push(s); return objs.length; };
    const catalog = add(null), pagesId = add(null);
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids = [];
    for (const pg of pages) {
      const body = pg.ops.join('\n');
      const content = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
      const ann = pg.annots.map(a => add(`<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${a.r.map(v => v.toFixed(2)).join(' ')}] /A << /S /URI /URI ${lit(enc(a.url))} >> >>`));
      kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R${ann.length ? ` /Annots [${ann.map(n => n + ' 0 R').join(' ')}]` : ''} >>`));
    }
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
    const info = add(`<< /Title ${lit(enc(meta.title))} /Author ${lit(enc(meta.author || 'Cyber Watch'))} /Creator (mahda.com.au/cyber) /CreationDate (D:${meta.stamp}) >>`);

    // everything above is single-byte, so string length equals byte length
    let out = '%PDF-1.4\n%âãÏÓ\n';
    const offs = [];
    objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
    return new Blob([bytes], { type: 'application/pdf' });
  }

  window.CyberPDF = { make };
})();
