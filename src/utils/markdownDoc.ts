export interface DocTextBlock {
  type: 'text';
  id: string;
  value: string;
}

export interface DocImageBlock {
  type: 'image';
  id: string;
  alt: string;
  src: string;
  widthPct?: number;
}

export type DocBlock = DocTextBlock | DocImageBlock;

export interface PdfExportOptions {
  pageSize: 'A4' | 'Letter';
  marginMm: 12 | 18 | 24;
  theme: 'light' | 'dark';
  includeHeader: boolean;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafeImageSrc(src: string): boolean {
  const s = src.trim();
  return (
    s.startsWith('data:image/') ||
    s.startsWith('mg-asset://') ||
    s.startsWith('.masar-assets/') ||
    s.startsWith('.mapgraph-assets/') ||
    s.startsWith('/api/read-asset') ||
    /^https?:\/\//i.test(s)
  );
}

export function resolveImageDisplaySrc(
  rawSrc: string,
  baseFolder: string | undefined,
  fileAssets: Record<string, string>
): string {
  const s = rawSrc.trim();
  if (s.startsWith('mg-asset://')) {
    const key = s.slice('mg-asset://'.length);
    return fileAssets[key] ?? '';
  }
  if ((s.startsWith('.masar-assets/') || s.startsWith('.mapgraph-assets/')) && baseFolder) {
    return `/api/read-asset?rootPath=${encodeURIComponent(baseFolder)}&rel=${encodeURIComponent(s)}`;
  }
  if (isSafeImageSrc(s)) return s;
  return '';
}

const IMAGE_LINE_RE = /^!\[([^\]]*)\]\(([^)]+)\)\s*$/;

/**
 * Splits Markdown into interleaved editable prose blocks and standalone inline image blocks
 * so the Live Document view feels just like Obsidian's Live Preview editor.
 */
export function parseDocumentBlocks(markdown: string): DocBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: DocBlock[] = [];
  let textBuffer: string[] = [];
  let counter = 0;

  const flushText = (trimOuterBlank = false) => {
    if (textBuffer.length > 0) {
      let val = textBuffer.join('\n');
      if (trimOuterBlank) {
        val = val.replace(/^\n+|\n+$/g, '');
      }
      if (val.length > 0 || !trimOuterBlank) {
        blocks.push({ type: 'text', id: `tb_${counter++}`, value: val });
      }
      textBuffer = [];
    }
  };

  for (const line of lines) {
    const m = line.trim().match(IMAGE_LINE_RE);
    if (m) {
      flushText(blocks.length > 0);
      // Ensure an editable text block always precedes adjacent images so user can type between them
      if (blocks.length === 0 || blocks[blocks.length - 1].type === 'image') {
        blocks.push({ type: 'text', id: `tb_${counter++}`, value: '' });
      }
      const rawAlt = m[1];
      const src = m[2].trim();
      const [altPart, widthStr] = rawAlt.split('|');
      const widthNum = widthStr ? Number(widthStr.trim()) : undefined;
      blocks.push({
        type: 'image',
        id: `ib_${counter++}`,
        alt: altPart.trim() || 'Screenshot',
        src,
        widthPct: widthNum && Number.isFinite(widthNum) ? Math.min(100, Math.max(20, widthNum)) : undefined,
      });
    } else {
      textBuffer.push(line);
    }
  }
  flushText(blocks.length > 0);

  // Guarantee an editable text block ALWAYS exists after the last image so typing can continue freely
  if (blocks.length === 0 || blocks[blocks.length - 1].type === 'image') {
    blocks.push({ type: 'text', id: `tb_${counter++}`, value: '' });
  }
  return blocks;
}

export function serializeDocumentBlocks(blocks: DocBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.type === 'text') {
      if (b.value.length > 0) parts.push(b.value);
    } else {
      const altToken = b.widthPct && b.widthPct < 100 ? `${b.alt}|${Math.round(b.widthPct)}` : b.alt;
      parts.push(`![${altToken}](${b.src})`);
    }
  }
  return parts.join('\n');
}

function renderInlineMarkdown(escapedLine: string, resolveSrc: (raw: string) => string): string {
  // Handle inline images inside a paragraph
  let out = escapedLine.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt: string, rawSrc: string) => {
    const [cleanAlt, widthStr] = alt.split('|');
    const url = resolveSrc(rawSrc.replace(/&amp;/g, '&'));
    if (!url) return `<em>[Missing image: ${cleanAlt || 'Screenshot'}]</em>`;
    const w = widthStr ? Math.min(100, Math.max(20, Number(widthStr))) : 100;
    return `<figure class="mg-fig"><img src="${escapeHtml(url)}" alt="${cleanAlt || 'Screenshot'}" style="max-width:${w}%" />${
      cleanAlt && cleanAlt !== 'Screenshot' ? `<figcaption>${cleanAlt}</figcaption>` : ''
    }</figure>`;
  });

  // Safe external / doc links [label](https://...)
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/gi, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  // Obsidian-style wiki dependency pills [[Target]]
  out = out.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, tgt: string, alias?: string) => {
    return `<span class="mg-wikilink">${alias ? alias.trim() : tgt.trim()}</span>`;
  });
  // Inline code, bold, italic
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

export function renderMarkdownBodyHtml(markdown: string, resolveSrc: (raw: string) => string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inCode = false;
  let codeLines: string[] = [];
  let inList: 'ul' | 'ol' | null = null;

  const closeList = () => {
    if (inList) {
      html.push(inList === 'ul' ? '</ul>' : '</ol>');
      inList = null;
    }
  };

  for (const rawLine of lines) {
    if (rawLine.trim().startsWith('```')) {
      closeList();
      if (!inCode) {
        inCode = true;
        codeLines = [];
      } else {
        html.push(`<pre class="mg-code"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        inCode = false;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(rawLine);
      continue;
    }

    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeList();
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      closeList();
      html.push('<hr />');
      continue;
    }

    const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      closeList();
      const lvl = heading[1].length;
      html.push(`<h${lvl}>${renderInlineMarkdown(escapeHtml(heading[2]), resolveSrc)}</h${lvl}>`);
      continue;
    }

    const imgLine = trimmed.match(IMAGE_LINE_RE);
    if (imgLine) {
      closeList();
      const [rawAlt, widthStr] = imgLine[1].split('|');
      const alt = rawAlt.trim();
      const url = resolveSrc(imgLine[2].trim());
      if (url) {
        const w = widthStr ? Math.min(100, Math.max(20, Number(widthStr))) : 100;
        html.push(
          `<figure class="mg-fig"><img src="${escapeHtml(url)}" alt="${escapeHtml(alt || 'Screenshot')}" style="max-width:${w}%" />${
            alt && alt !== 'Screenshot' && !alt.startsWith('Pasted image')
              ? `<figcaption>${escapeHtml(alt)}</figcaption>`
              : ''
          }</figure>`
        );
      } else {
        html.push(`<div class="mg-missing">[Image unavailable: ${escapeHtml(alt || imgLine[2])}]</div>`);
      }
      continue;
    }

    if (trimmed.startsWith('> ')) {
      closeList();
      html.push(`<blockquote>${renderInlineMarkdown(escapeHtml(trimmed.slice(2)), resolveSrc)}</blockquote>`);
      continue;
    }

    const taskMatch = trimmed.match(/^[-*]\s+\[([ xX])\]\s+(.+)$/);
    if (taskMatch) {
      if (inList !== 'ul') {
        closeList();
        inList = 'ul';
        html.push('<ul class="mg-tasks">');
      }
      const checked = taskMatch[1].toLowerCase() === 'x';
      html.push(
        `<li class="mg-task ${checked ? 'done' : ''}"><span class="mg-chk">${checked ? '☑' : '☐'}</span><span>${renderInlineMarkdown(escapeHtml(taskMatch[2]), resolveSrc)}</span></li>`
      );
      continue;
    }

    const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (ulMatch) {
      if (inList !== 'ul') {
        closeList();
        inList = 'ul';
        html.push('<ul>');
      }
      html.push(`<li>${renderInlineMarkdown(escapeHtml(ulMatch[1]), resolveSrc)}</li>`);
      continue;
    }

    const olMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (olMatch) {
      if (inList !== 'ol') {
        closeList();
        inList = 'ol';
        html.push('<ol>');
      }
      html.push(`<li>${renderInlineMarkdown(escapeHtml(olMatch[1]), resolveSrc)}</li>`);
      continue;
    }

    closeList();
    html.push(`<p>${renderInlineMarkdown(escapeHtml(rawLine), resolveSrc)}</p>`);
  }

  closeList();
  if (inCode) {
    html.push(`<pre class="mg-code"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  }
  return html.join('\n');
}

export function buildPrintableDocumentHtml(params: {
  title: string;
  pathLabel: string;
  tags: string[];
  markdown: string;
  resolveSrc: (raw: string) => string;
  options: PdfExportOptions;
}): string {
  const { title, pathLabel, tags, markdown, resolveSrc, options } = params;
  const isLight = options.theme === 'light';
  const bg = isLight ? '#ffffff' : '#0f172a';
  const fg = isLight ? '#0f172a' : '#f1f5f9';
  const muted = isLight ? '#64748b' : '#94a3b8';
  const border = isLight ? '#e2e8f0' : '#1e293b';
  const codeBg = isLight ? '#f8fafc' : '#1e293b';
  const accent = isLight ? '#0284c7' : '#38bdf8';

  const bodyHtml = renderMarkdownBodyHtml(markdown, resolveSrc);
  const tagBadges = tags.map((t) => `<span class="tag">#${escapeHtml(t)}</span>`).join(' ');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page {
    size: ${options.pageSize};
    margin: ${options.marginMm}mm;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: ${bg};
    color: ${fg};
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 13.5px;
    line-height: 1.65;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .doc-wrap {
    max-width: 820px;
    margin: 0 auto;
    padding: 8px 4px;
  }
  .doc-header {
    padding-bottom: 12px;
    margin-bottom: 18px;
    border-bottom: 1.5px solid ${border};
  }
  .doc-path {
    font-family: 'JetBrains Mono', Consolas, monospace;
    font-size: 11px;
    color: ${muted};
    margin-bottom: 4px;
  }
  .doc-title {
    margin: 0 0 6px 0;
    font-size: 24px;
    font-weight: 800;
    letter-spacing: -0.02em;
  }
  .tag {
    display: inline-block;
    font-size: 11px;
    font-weight: 600;
    padding: 1px 7px;
    border-radius: 999px;
    background: ${isLight ? '#e0f2fe' : 'rgba(56,189,248,0.16)'};
    color: ${accent};
    margin-right: 4px;
  }
  h1, h2, h3, h4 {
    margin: 18px 0 8px 0;
    font-weight: 700;
    line-height: 1.3;
    break-after: avoid;
  }
  h1 { font-size: 21px; border-bottom: 1px solid ${border}; padding-bottom: 5px; }
  h2 { font-size: 17px; }
  h3 { font-size: 14.5px; }
  p { margin: 8px 0; white-space: pre-wrap; }
  ul, ol { margin: 8px 0 10px 22px; padding: 0; }
  li { margin: 3px 0; }
  ul.mg-tasks { list-style: none; margin-left: 4px; }
  li.mg-task { display: flex; align-items: flex-start; gap: 7px; }
  li.mg-task.done { color: ${muted}; text-decoration: line-through; }
  blockquote {
    margin: 10px 0;
    padding: 6px 12px;
    border-left: 3px solid ${accent};
    background: ${codeBg};
    color: ${muted};
    border-radius: 0 6px 6px 0;
  }
  code {
    font-family: 'JetBrains Mono', Consolas, monospace;
    font-size: 12px;
    padding: 1px 5px;
    border-radius: 4px;
    background: ${codeBg};
    border: 1px solid ${border};
  }
  pre.mg-code {
    background: ${codeBg};
    border: 1px solid ${border};
    border-radius: 8px;
    padding: 10px 12px;
    overflow-x: auto;
    break-inside: avoid;
  }
  pre.mg-code code { border: none; padding: 0; background: transparent; }
  .mg-wikilink {
    display: inline-block;
    padding: 0 6px;
    border-radius: 5px;
    background: ${isLight ? '#ede9fe' : 'rgba(167,139,250,0.16)'};
    color: ${isLight ? '#6d28d9' : '#c4b5fd'};
    font-weight: 600;
    font-size: 12.5px;
  }
  figure.mg-fig {
    margin: 14px 0;
    text-align: center;
    break-inside: avoid;
  }
  figure.mg-fig img {
    display: inline-block;
    max-width: 100%;
    height: auto;
    border-radius: 8px;
    border: 1px solid ${border};
    box-shadow: 0 4px 18px rgba(0, 0, 0, ${isLight ? '0.08' : '0.35'});
  }
  figure.mg-fig figcaption {
    margin-top: 5px;
    font-size: 11px;
    color: ${muted};
  }
  hr { border: none; border-top: 1px solid ${border}; margin: 16px 0; }
  a { color: ${accent}; }
</style>
</head>
<body>
  <div class="doc-wrap">
    ${
      options.includeHeader
        ? `<header class="doc-header">
             <div class="doc-path">${escapeHtml(pathLabel)}</div>
             <h1 class="doc-title" style="border:none;padding:0;">${escapeHtml(title)}</h1>
             ${tagBadges ? `<div>${tagBadges}</div>` : ''}
           </header>`
        : ''
    }
    ${bodyHtml}
  </div>
</body>
</html>`;
}

