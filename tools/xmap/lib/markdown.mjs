// Minimal Markdown -> HTML for map.md, enough for the map contract: ## / ### headings, paragraphs, nested "-" and
// "1." lists with indented continuation paragraphs, "> " quotations, pipe tables, **bold**, *italic*, `code`,
// [text](url) and the map's post citations [p:<id>]. Everything is HTML-escaped first: post text, bios and link
// titles quoted in a map are data, never markup.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// cite(id) -> HTML for one [p:<id>] citation.
export function inline(text, cite) {
  const code = [];
  let s = esc(text).replace(/`([^`]+)`/g, (_, c) => `\u0000${code.push(c) - 1}\u0000`);
  s = s.replace(/\[p:(\d+)\]/g, (_, id) => cite(id));
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${code[Number(i)]}</code>`);
}

const LIST = /^(\s*)([-*]|\d+\.)\s+(.*)$/;

export function renderMarkdown(md, cite = id => `<span class="cite">${id}</span>`) {
  const lines = md.replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, '').split('\n');
  const out = [];
  const stack = []; // open lists: { indent, tag }
  let para = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '), cite)}</p>`); para = []; } };
  const closeLists = (toIndent = -1) => {
    while (stack.length && stack[stack.length - 1].indent > toIndent) out.push(`</li></${stack.pop().tag}>`);
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { flushPara(); continue; }
    const indent = line.match(/^\s*/)[0].length;
    const lm = line.match(LIST);
    if (lm) {
      flushPara();
      const tag = /\d/.test(lm[2]) ? 'ol' : 'ul';
      const ind = lm[1].length;
      closeLists(ind);
      const top = stack[stack.length - 1];
      if (top && top.indent === ind && top.tag === tag) out.push('</li><li>');
      else {
        if (top && top.indent === ind) out.push(`</li></${stack.pop().tag}>`);
        const start = tag === 'ol' && parseInt(lm[2], 10) !== 1 ? ` start="${parseInt(lm[2], 10)}"` : '';
        out.push(`<${tag}${start}><li>`);
        stack.push({ indent: ind, tag });
      }
      out.push(inline(lm[3], cite));
      continue;
    }
    if (indent > 0 && stack.length) { para.push(line.trim()); continue; } // continuation paragraph inside a list item
    flushPara();
    if (/^#{1,6}\s/.test(line)) {
      closeLists();
      const n = line.match(/^#+/)[0].length;
      out.push(`<h${n}>${inline(line.replace(/^#+\s*/, ''), cite)}</h${n}>`);
    } else if (/^\s*>/.test(line)) {
      const q = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
      i--;
      out.push(`<blockquote>${q.map(l => `<p>${inline(l, cite)}</p>`).join('')}</blockquote>`);
    } else if (/^\s*\|/.test(line)) {
      closeLists();
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      i--;
      const cells = r => r.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim());
      const body = rows.filter((r, k) => !(k === 1 && /^[\s|:-]+$/.test(r)));
      const [head, ...rest] = body;
      out.push('<div class="table-wrap"><table><thead><tr>' + cells(head).map(c => `<th>${inline(c, cite)}</th>`).join('') + '</tr></thead><tbody>'
        + rest.map(r => '<tr>' + cells(r).map(c => `<td>${inline(c, cite)}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>');
    } else {
      closeLists();
      para.push(line.trim());
    }
  }
  flushPara();
  closeLists();
  return out.join('\n');
}

// map.md -> [{ title, html }] for each "## " section; the "# " title line and the stamp are dropped.
export function mapSections(md, cite) {
  const parts = md.replace(/\r/g, '').split(/^## /m).slice(1);
  return parts.map(p => {
    const nl = p.indexOf('\n');
    return { title: p.slice(0, nl).trim(), html: renderMarkdown(p.slice(nl + 1), cite) };
  });
}
