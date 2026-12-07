import { describe, expect, it } from 'vitest';
import { analyzeRepoFiles } from '../src/analyzer/repoAnalyzer';
import {
  exportToInteractiveHTML,
  exportToMermaid,
  exportToObsidianCanvas,
  exportToSVG,
} from '../src/exporters/exporters';
import { computeGraphLayout } from '../src/layout/deterministicLayout';
import {
  addChildNodeToText,
  deleteNodeFromText,
  demoteNodeInText,
  moveNodeOrderInText,
  promoteNodeInText,
  serializeGraphToText,
  updateNodeInText,
} from '../src/parser/graphSerializer';
import { parseTextToGraph } from '../src/parser/universalParser';
import { THEMES } from '../src/themes/palettes';

function assertZeroOverlapsAndFiniteBounds(
  graph: ReturnType<typeof parseTextToGraph>,
  mode: 'mindmap' | 'radial' | 'hierarchy'
) {
  const layout = computeGraphLayout(graph, { mode, compact: true });
  expect(Number.isFinite(layout.bounds.width)).toBe(true);
  expect(Number.isFinite(layout.bounds.height)).toBe(true);
  expect(layout.bounds.width).toBeGreaterThan(0);
  expect(layout.bounds.height).toBeGreaterThan(0);

  const boxes = Object.values(layout.nodes);
  for (const b of boxes) {
    expect(Number.isFinite(b.x)).toBe(true);
    expect(Number.isFinite(b.y)).toBe(true);
    expect(b.width).toBeGreaterThan(0);
    expect(b.height).toBeGreaterThan(0);
  }

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlaps = !(
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y
      );
      expect(overlaps, `Overlap in ${mode} between ${a.id} and ${b.id}`).toBe(false);
    }
  }
  return layout;
}

describe('Unexpected Edge Cases & Stress Tests', () => {
  it('handles empty, whitespace-only, and UTF-8 BOM inputs gracefully', () => {
    for (const empty of ['', '   \n\t\r\n  ', '\uFEFF   ']) {
      const g = parseTextToGraph(empty, 'auto');
      expect(g.stats.totalNodes).toBe(1);
      expect(g.nodes[g.rootIds[0]].label).toBe('Empty Map');
      assertZeroOverlapsAndFiniteBounds(g, 'mindmap');
      assertZeroOverlapsAndFiniteBounds(g, 'radial');
      assertZeroOverlapsAndFiniteBounds(g, 'hierarchy');
    }

    const bomMd = '\uFEFF# Root BOM\n## Child !cyan\n- Leaf :: note';
    const gBom = parseTextToGraph(bomMd, 'auto');
    expect(gBom.detectedFormat).toBe('markdown');
    expect(gBom.nodes[gBom.rootIds[0]].label).toBe('Root BOM');
    expect(gBom.stats.totalNodes).toBe(3);
  });

  it('handles extreme deep nesting (30 levels) and erratic indent jumps', () => {
    const deepLines: string[] = [];
    for (let d = 0; d < 30; d++) {
      // Erratic jumps (sometimes +2, sometimes +5 spaces, or tabs)
      const indent = d === 0 ? '' : '\t'.repeat(Math.min(d, 3)) + '  '.repeat(d);
      deepLines.push(`${indent}Level_${d}`);
    }
    const g = parseTextToGraph(deepLines.join('\n'), 'auto');
    expect(g.stats.totalNodes).toBe(30);
    expect(g.stats.maxDepth).toBe(29);
    assertZeroOverlapsAndFiniteBounds(g, 'mindmap');
    assertZeroOverlapsAndFiniteBounds(g, 'hierarchy');
    assertZeroOverlapsAndFiniteBounds(g, 'radial');
  });

  it('handles extreme single-parent fanout (320 siblings) with zero overlaps in all layouts', () => {
    const lines = ['Hub/'];
    for (let i = 0; i < 320; i++) {
      lines.push(`  Node_${i}_Item :: note ${i}`);
    }
    const g = parseTextToGraph(lines.join('\n'), 'indented');
    expect(g.stats.totalNodes).toBe(321);

    assertZeroOverlapsAndFiniteBounds(g, 'mindmap');
    assertZeroOverlapsAndFiniteBounds(g, 'radial');
    assertZeroOverlapsAndFiniteBounds(g, 'hierarchy');
  });

  it('handles extreme radial skew (200 nodes in 1 branch + 4 tiny branches) with zero overlaps', () => {
    const lines = ['Skewed/'];
    lines.push('  Heavy_Branch/');
    for (let i = 0; i < 200; i++) {
      lines.push(`    Heavy_Leaf_${i}`);
    }
    for (let b = 0; b < 4; b++) {
      lines.push(`  Tiny_${b}/`);
      lines.push(`    Leaf_${b}`);
    }
    const g = parseTextToGraph(lines.join('\n'), 'indented');
    assertZeroOverlapsAndFiniteBounds(g, 'radial');
  });

  it('handles multi-root Markdown, cyclic cross-links, self-links, and unresolved links safely', () => {
    const md = `# Root A
- Node X -> Node Y
- Node Y -> Node X
- Self -> Self
- Missing -> DoesNotExist

# Root B
- DuplicateName :: in B
# Root C
- DuplicateName :: in C`;

    const g = parseTextToGraph(md, 'auto');
    expect(g.rootIds.length).toBe(3);
    expect(g.nodes[g.rootIds[0]].label).toBe('Root A');
    expect(g.crossLinks.length).toBe(3); // X->Y, Y->X, Self->Self
    expect(g.unresolvedLinks.length).toBe(1);
    assertZeroOverlapsAndFiniteBounds(g, 'radial');
    assertZeroOverlapsAndFiniteBounds(g, 'mindmap');
    assertZeroOverlapsAndFiniteBounds(g, 'hierarchy');
  });

  it('escapes XSS / HTML / XML / Mermaid payloads and clamps 400-char labels cleanly', () => {
    const longLabel = 'VeryLongModuleName_'.repeat(20);
    const input = `<script>alert("xss")</script> & "quotes"
  ${longLabel} :: <img src=x onerror=alert(1)>
  Bracket[Test]{1} :: note -> <script>alert("xss")</script> & "quotes"
  مشروع_النظام/ :: ملاحظة عربية 🚀`;

    const g = parseTextToGraph(input, 'indented');
    const layout = assertZeroOverlapsAndFiniteBounds(g, 'mindmap');
    const theme = THEMES['obsidian-night'];

    const svg = exportToSVG(g, layout, theme);
    expect(svg).not.toContain('<script>');
    expect(svg).not.toContain('<img ');
    expect(svg).toContain('&lt;script&gt;');

    const html = exportToInteractiveHTML(g, layout, theme);
    expect(html).not.toContain('<?xml');
    expect(html).not.toContain('<script>alert');

    const mmd = exportToMermaid(g);
    expect(mmd).not.toContain('[Test]');
    expect(mmd).toContain('flowchart LR');

    const canvas = JSON.parse(exportToObsidianCanvas(g, layout));
    expect(canvas.nodes.length).toBe(g.stats.totalNodes);
  });

  it('guards invalid CRUD boundary operations cleanly (no crashes or corrupted trees)', () => {
    const g = parseTextToGraph('Root\n  First\n  Second', 'indented');
    const rootId = g.rootIds[0];
    const firstId = g.nodes[rootId].childrenIds[0];
    const secondId = g.nodes[rootId].childrenIds[1];

    // Deleting, promoting, demoting, or moving root should be safe no-ops
    expect(deleteNodeFromText(g, rootId).fallbackSelectId).toBe(rootId);
    expect(promoteNodeInText(g, rootId).text).toContain('Root');
    expect(demoteNodeInText(g, rootId).text).toContain('Root');
    expect(moveNodeOrderInText(g, rootId, 'up').text).toContain('Root');

    // Demoting first child (no previous sibling) & moving first up / last down are no-ops
    expect(demoteNodeInText(g, firstId).newPath).toEqual(['Root', 'First']);
    expect(moveNodeOrderInText(g, firstId, 'up').newPath).toEqual(['Root', 'First']);
    expect(moveNodeOrderInText(g, secondId, 'down').newPath).toEqual(['Root', 'Second']);

    // Promoting depth-1 node (parent is root) is a safe no-op
    expect(promoteNodeInText(g, firstId).newPath).toEqual(['Root', 'First']);

    // Editing label to whitespace preserves original label
    const edited = updateNodeInText(g, firstId, { label: '   ' });
    expect(parseTextToGraph(edited.text).nodes[firstId]?.label ?? edited.updatedPath.at(-1)).toBe(
      'First'
    );

    // Collapsed root hides descendants without breaking layout
    const collapsed = new Set([rootId]);
    const collapsedLayout = computeGraphLayout(g, { mode: 'mindmap', collapsedIds: collapsed });
    expect(Object.keys(collapsedLayout.nodes).length).toBe(1);

    // Round-trip serialization preserves node count across all 3 formats
    for (const fmt of ['ascii-tree', 'markdown', 'indented'] as const) {
      const ser = serializeGraphToText(g, fmt);
      const reparsed = parseTextToGraph(ser, fmt);
      expect(reparsed.stats.totalNodes).toBe(g.stats.totalNodes);
    }

    // Adding child with trailing slash or spaces
    const added = addChildNodeToText(g, secondId, 'SubFolder', 'folder');
    const gAdded = parseTextToGraph(added.text);
    const sub = Object.values(gAdded.nodes).find((n) => n.label === 'SubFolder');
    expect(sub?.kind).toBe('folder');
  });

  it('handles malformed package.json and cyclic imports in Repo Analyzer safely', () => {
    const files = [
      { path: 'package.json', content: '{ invalid json !!!' },
      { path: 'src/a.ts', content: `import { b } from './b';\nexport const a = 1;` },
      { path: 'src/b.ts', content: `import { a } from './a';\nexport const b = 2;` },
      { path: 'src/empty.ts', content: '' },
    ];
    const res = analyzeRepoFiles('BrokenRepo', files, 'architecture');
    expect(res.fileCount).toBe(4);
    const parsed = parseTextToGraph(res.mapText, 'indented');
    expect(parsed.stats.totalNodes).toBeGreaterThanOrEqual(4);
    assertZeroOverlapsAndFiniteBounds(parsed, 'mindmap');
  });
});
