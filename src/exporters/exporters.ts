import { StudioTheme } from '../themes/palettes';
import { GraphLayout, MapGraph, PaletteColorKey } from '../types/graph';

const OBSIDIAN_COLOR_MAP: Record<PaletteColorKey, string> = {
  rose: '1',
  orange: '2',
  amber: '3',
  emerald: '4',
  cyan: '5',
  teal: '5',
  violet: '6',
  indigo: '6',
};

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeMermaid(str: string): string {
  return str.replace(/"/g, "'").replace(/[\[\]{}()]/g, (ch) => {
    const map: Record<string, string> = { '[': '(', ']': ')', '{': '(', '}': ')' };
    return map[ch] ?? ch;
  });
}

export function exportToObsidianCanvas(graph: MapGraph, layout: GraphLayout): string {
  const nodes = Object.entries(layout.nodes).map(([id, pos]) => {
    const n = graph.nodes[id];
    const lines = [`**${n.label}**`];
    if (n.note) lines.push(`> ${n.note}`);
    if (n.tags.length > 0) lines.push(n.tags.map((t) => `#${t}`).join(' '));

    return {
      id: n.id,
      type: 'text',
      text: lines.join('\n'),
      x: Math.round(pos.x),
      y: Math.round(pos.y),
      width: Math.round(pos.width),
      height: Math.round(pos.height + (n.note ? 16 : 6)),
      color: n.depth === 0 ? '5' : OBSIDIAN_COLOR_MAP[n.branchColor],
    };
  });

  const treeEdges = layout.edges.map((e) => ({
    id: e.id,
    fromNode: e.sourceId,
    fromSide: layout.mode === 'hierarchy' ? 'bottom' : 'right',
    toNode: e.targetId,
    toSide: layout.mode === 'hierarchy' ? 'top' : 'left',
    color: OBSIDIAN_COLOR_MAP[e.colorKey],
  }));

  const crossEdges = layout.crossEdges.map((e) => ({
    id: e.id,
    fromNode: e.sourceId,
    toNode: e.targetId,
    label: e.label || 'links to',
    color: OBSIDIAN_COLOR_MAP[e.colorKey],
  }));

  return JSON.stringify({ nodes, edges: [...treeEdges, ...crossEdges] }, null, 2);
}

export function exportToMermaid(graph: MapGraph): string {
  const lines: string[] = ['flowchart LR'];

  // Deterministic Mermaid class definitions matching palette
  lines.push('  classDef root fill:#0f172a,stroke:#38bdf8,stroke-width:2px,color:#f8fafc');
  lines.push('  classDef cyan fill:#083344,stroke:#22d3ee,color:#cffafe');
  lines.push('  classDef violet fill:#2e1065,stroke:#a78bfa,color:#ede9fe');
  lines.push('  classDef rose fill:#4c0519,stroke:#fb7185,color:#ffe4e6');
  lines.push('  classDef emerald fill:#022c22,stroke:#34d399,color:#d1fae5');
  lines.push('  classDef amber fill:#451a03,stroke:#fbbf24,color:#fef3c7');
  lines.push('  classDef indigo fill:#1e1b4b,stroke:#818cf8,color:#e0e7ff');
  lines.push('  classDef teal fill:#042f2e,stroke:#2dd4bf,color:#ccfbf1');
  lines.push('  classDef orange fill:#431407,stroke:#fb923c,color:#ffedd5');

  for (const id of graph.orderedNodeIds) {
    const n = graph.nodes[id];
    const safeLabel = escapeMermaid(n.label + (n.kind === 'folder' ? '/' : ''));
    const cls = n.depth === 0 ? 'root' : n.branchColor;
    lines.push(`  ${n.id}["${safeLabel}"]:::${cls}`);
  }

  for (const id of graph.orderedNodeIds) {
    const n = graph.nodes[id];
    for (const cid of n.childrenIds) {
      lines.push(`  ${n.id} --> ${cid}`);
    }
  }

  for (const link of graph.crossLinks) {
    const lbl = escapeMermaid(link.label || 'link');
    lines.push(`  ${link.sourceId} -. "${lbl}" .-> ${link.targetId}`);
  }

  return lines.join('\n');
}

export function exportToMarkdown(graph: MapGraph): string {
  const lines: string[] = [];

  function walk(nodeId: string): void {
    const n = graph.nodes[nodeId];
    const suffixParts: string[] = [];
    if (n.note) suffixParts.push(`*${n.note}*`);
    if (n.tags.length > 0) suffixParts.push(n.tags.map((t) => `#${t}`).join(' '));
    const suffix = suffixParts.length > 0 ? ` — ${suffixParts.join(' · ')}` : '';
    const display = n.kind === 'folder' ? `**${n.label}/**` : n.label;

    if (n.depth === 0) {
      lines.push(`# ${n.label}${suffix}`, '');
    } else if (n.depth === 1) {
      lines.push(`## ${n.mnemonicIndex}. ${n.label}${suffix}`);
    } else {
      const indent = '  '.repeat(Math.max(0, n.depth - 2));
      const bullet = n.kind === 'task' ? (n.checked ? '- [x]' : '- [ ]') : '-';
      lines.push(`${indent}${bullet} ${display}${suffix}`);
    }

    for (const cid of n.childrenIds) {
      walk(cid);
    }
    if (n.depth === 1) lines.push('');
  }

  for (const rid of graph.rootIds) {
    walk(rid);
  }

  return lines.join('\n').trim() + '\n';
}

export function exportToSVG(
  graph: MapGraph,
  layout: GraphLayout,
  theme: StudioTheme,
  options: { showCrossLinks?: boolean; showMnemonics?: boolean } = {}
): string {
  const { minX, minY, width, height } = layout.bounds;
  const showCrossLinks = options.showCrossLinks ?? true;
  const showMnemonics = options.showMnemonics ?? true;

  const edgeElements = layout.edges
    .map((e) => {
      const color = theme.branches[e.colorKey].edge;
      return `<path d="${e.pathD}" fill="none" stroke="${color}" stroke-opacity="0.58" stroke-width="2" stroke-linecap="round" />`;
    })
    .join('\n    ');

  const crossEdgeElements = showCrossLinks
    ? layout.crossEdges
        .map((e) => {
          const color = theme.branches[e.colorKey].accent;
          return `<path d="${e.pathD}" fill="none" stroke="${color}" stroke-opacity="0.85" stroke-width="1.75" stroke-dasharray="6 4" />`;
        })
        .join('\n    ')
    : '';

  const nodeElements = Object.entries(layout.nodes)
    .map(([id, pos]) => {
      const n = graph.nodes[id];
      const isRoot = n.depth === 0;
      const palette = theme.branches[n.branchColor];
      const bg = isRoot ? '#0f172a' : theme.isDark ? '#141c2c' : '#ffffff';
      const tint = isRoot ? 'none' : palette.softBg;
      const border = isRoot ? theme.rootBorder : palette.border;
      const textColor = isRoot ? '#f8fafc' : theme.textPrimary;
      const noteColor = isRoot ? '#cbd5e1' : theme.textMuted;
      const accentColor = palette.accent;

      const rawLbl =
        (showMnemonics && n.depth > 0 ? `${n.mnemonicIndex} ` : '') +
        n.label +
        (n.kind === 'folder' ? '/' : '');
      const clippedLbl = rawLbl.length > 38 ? `${rawLbl.slice(0, 37)}…` : rawLbl;
      const labelText = escapeXml(clippedLbl);
      const noteText = n.note ? escapeXml(n.note.slice(0, 44)) : '';
      const labelY = n.note ? pos.y + pos.height / 2 - 4 : pos.y + pos.height / 2 + 4;

      return `<g>
      <rect x="${pos.x}" y="${pos.y}" width="${pos.width}" height="${pos.height}" rx="10" fill="${bg}" stroke="${border}" stroke-width="${isRoot ? 2 : 1.4}" />
      ${tint !== 'none' ? `<rect x="${pos.x}" y="${pos.y}" width="${pos.width}" height="${pos.height}" rx="10" fill="${tint}" />` : ''}
      <rect x="${pos.x}" y="${pos.y + 4}" width="4" height="${Math.max(8, pos.height - 8)}" rx="2" fill="${accentColor}" />
      <text x="${pos.x + 14}" y="${labelY}" font-family="Inter, Segoe UI, sans-serif" font-size="${isRoot ? 14 : 12.5}" font-weight="${n.depth <= 1 ? 600 : 500}" fill="${textColor}">${labelText}</text>
      ${noteText ? `<text x="${pos.x + 14}" y="${pos.y + pos.height / 2 + 13}" font-family="Inter, Segoe UI, sans-serif" font-size="10" fill="${noteColor}">${noteText}</text>` : ''}
    </g>`;
    })
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${Math.ceil(width)}" height="${Math.ceil(height)}">
  <rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${theme.canvasBg}" />
  <g id="edges">
    ${edgeElements}
    ${crossEdgeElements}
  </g>
  <g id="nodes">
    ${nodeElements}
  </g>
</svg>`;
}

export function exportToInteractiveHTML(
  graph: MapGraph,
  layout: GraphLayout,
  theme: StudioTheme
): string {
  const svg = exportToSVG(graph, layout, theme, { showCrossLinks: true, showMnemonics: true })
    .replace(/^<\?xml[^>]*\?>\s*/i, '');
  const title = escapeXml(graph.nodes[graph.rootIds[0]]?.label ?? 'MapGraph');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — MapGraph Interactive Export</title>
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: ${theme.canvasBg}; color: ${theme.textPrimary}; font-family: Inter, system-ui, sans-serif; }
    .hud { position: fixed; top: 14px; left: 14px; z-index: 10; display: flex; gap: 8px; align-items: center; background: ${theme.surfaceBg}; border: 1px solid ${theme.surfaceBorder}; padding: 8px 12px; border-radius: 12px; box-shadow: 0 12px 30px rgba(0,0,0,0.3); font-size: 13px; }
    button { background: ${theme.surfaceElevated}; color: ${theme.textPrimary}; border: 1px solid ${theme.surfaceBorder}; border-radius: 8px; padding: 5px 10px; cursor: pointer; font-size: 12px; }
    button:hover { opacity: 0.9; }
    #viewport { width: 100vw; height: 100vh; cursor: grab; display: flex; align-items: center; justify-content: center; }
    #viewport:active { cursor: grabbing; }
    #stage { transform-origin: 0 0; }
  </style>
</head>
<body>
  <div class="hud">
    <strong>${title}</strong>
    <span style="opacity:0.65">(${graph.stats.totalNodes} nodes)</span>
    <button onclick="zoomBy(1.2)">+</button>
    <button onclick="zoomBy(0.8)">-</button>
    <button onclick="fitView()">Fit</button>
  </div>
  <div id="viewport">
    <div id="stage">${svg}</div>
  </div>
  <script>
    const stage = document.getElementById('stage');
    const viewport = document.getElementById('viewport');
    let scale = 1, tx = 40, ty = 40, dragging = false, lx = 0, ly = 0;
    function apply() { stage.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')'; }
    function fitView() {
      const svg = stage.querySelector('svg');
      const w = parseFloat(svg.getAttribute('width')) || 1000;
      const h = parseFloat(svg.getAttribute('height')) || 800;
      scale = Math.min(window.innerWidth / w, window.innerHeight / h) * 0.92;
      tx = (window.innerWidth - w * scale) / 2;
      ty = (window.innerHeight - h * scale) / 2;
      apply();
    }
    function zoomBy(f) { scale = Math.max(0.15, Math.min(4, scale * f)); apply(); }
    viewport.addEventListener('mousedown', e => { dragging = true; lx = e.clientX; ly = e.clientY; });
    window.addEventListener('mouseup', () => dragging = false);
    window.addEventListener('mousemove', e => { if (!dragging) return; tx += e.clientX - lx; ty += e.clientY - ly; lx = e.clientX; ly = e.clientY; apply(); });
    viewport.addEventListener('wheel', e => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const prev = scale;
      scale = Math.max(0.15, Math.min(4, scale * factor));
      tx = e.clientX - ((e.clientX - tx) / prev) * scale;
      ty = e.clientY - ((e.clientY - ty) / prev) * scale;
      apply();
    }, { passive: false });
    fitView();
  </script>
</body>
</html>`;
}

export function exportToJSON(graph: MapGraph, layout: GraphLayout): string {
  return JSON.stringify(
    {
      format: 'mapgraph-v1',
      detectedInputFormat: graph.detectedFormat,
      stats: graph.stats,
      rootIds: graph.rootIds,
      nodes: graph.nodes,
      crossLinks: graph.crossLinks,
      layout: {
        mode: layout.mode,
        bounds: layout.bounds,
        positions: layout.nodes,
      },
    },
    null,
    2
  );
}

