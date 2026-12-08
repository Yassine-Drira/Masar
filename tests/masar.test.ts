import { describe, expect, it } from 'vitest';
import { computeGraphInsights, findShortestGraphPath } from '../src/analyzer/graphInsights';
import { analyzeRepoFiles, shouldIgnoreRepoPath } from '../src/analyzer/repoAnalyzer';
import { WORKSPACE_TREE_TEMPLATE } from '../src/data/presets';
import {
  exportToInteractiveHTML,
  exportToMarkdown,
  exportToMermaid,
  exportToObsidianCanvas,
  exportToSVG,
} from '../src/exporters/exporters';
import { computeGraphLayout } from '../src/layout/deterministicLayout';
import { GalaxyPhysicsEngine } from '../src/layout/galaxySimulation';
import {
  DEFAULT_OPEN_WITH_PREFERENCES,
  loadOpenWithPreferences,
  saveOpenWithPreferences,
} from '../src/store/workspaceStore';
import { buildScaffoldEntries, buildStarterFileContent } from '../src/utils/fileScaffold';
import {
  buildPrintableDocumentHtml,
  parseDocumentBlocks,
  renderMarkdownBodyHtml,
  serializeDocumentBlocks,
} from '../src/utils/markdownDoc';
import {
  addChildNodeToText,
  addRootNodeToText,
  addSiblingNodeToText,
  attachNodeToParentInText,
  deleteNodeFromText,
  demoteNodeInText,
  duplicateNodeInText,
  moveNodeOrderInText,
  promoteNodeInText,
  sanitizeNodeLabel,
  updateNodeInText,
} from '../src/parser/graphSerializer';
import { parseTextToGraph } from '../src/parser/universalParser';
import { THEMES } from '../src/themes/palettes';

describe('Universal Deterministic Parser & Layout', () => {
  it('parses workspace ASCII tree identically across runs (100% deterministic)', () => {
    const g1 = parseTextToGraph(WORKSPACE_TREE_TEMPLATE, 'auto');
    const g2 = parseTextToGraph(WORKSPACE_TREE_TEMPLATE, 'auto');

    expect(g1.detectedFormat).toBe('ascii-tree');
    expect(g1).toEqual(g2);
    expect(g1.stats.totalNodes).toBeGreaterThan(35);
    expect(g1.crossLinks.length).toBe(2);

    const root = g1.nodes[g1.rootIds[0]];
    expect(root.label).toBe('Workspace');
    expect(root.note).toContain('Modular Root');

    const arabicNode = Object.values(g1.nodes).find((n) => n.label.includes('ملخص'));
    expect(arabicNode).toBeDefined();
    expect(arabicNode?.kind).toBe('file');
    expect(arabicNode?.extension).toBe('pdf');
  });

  it('parses Markdown with WikiLinks, tasks, !colors, and @tags deterministically', () => {
    const md = `# System Map
## Backend !violet @core
- API Gateway [v2] :: Routes traffic -> Auth
  - [x] Rate Limiting
- Auth :: JWT + OAuth2 [[API Gateway]]`;

    const graph = parseTextToGraph(md, 'auto');
    expect(graph.detectedFormat).toBe('markdown');
    expect(graph.crossLinks.length).toBe(2);

    const backend = Object.values(graph.nodes).find((n) => n.label === 'Backend');
    expect(backend?.branchColor).toBe('violet');
    expect(backend?.tags).toContain('core');

    const rateLimit = Object.values(graph.nodes).find((n) => n.label === 'Rate Limiting');
    expect(rateLimit?.kind).toBe('task');
    expect(rateLimit?.checked).toBe(true);
  });

  it('produces zero-overlap deterministic layouts in mindmap, radial, and hierarchy modes', () => {
    const graph = parseTextToGraph(WORKSPACE_TREE_TEMPLATE);
    const l1 = computeGraphLayout(graph, { mode: 'mindmap', compact: true });
    const l2 = computeGraphLayout(graph, { mode: 'mindmap', compact: true });
    expect(l1).toEqual(l2);

    const radial = computeGraphLayout(graph, { mode: 'radial', compact: true });
    expect(Object.keys(radial.nodes).length).toBe(graph.stats.totalNodes);

    const hierarchy = computeGraphLayout(graph, { mode: 'hierarchy', compact: true });
    expect(Object.keys(hierarchy.nodes).length).toBe(graph.stats.totalNodes);

    for (const layout of [l1, radial, hierarchy]) {
      const boxes = Object.values(layout.nodes);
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
          expect(overlaps, `Overlap in ${layout.mode} between ${a.id} and ${b.id}`).toBe(false);
        }
      }
    }
  });

  it('exports valid Obsidian Canvas, Mermaid, Markdown, SVG, and Interactive HTML', () => {
    const graph = parseTextToGraph(WORKSPACE_TREE_TEMPLATE);
    const layout = computeGraphLayout(graph, { mode: 'mindmap', compact: true });
    const theme = THEMES['obsidian-night'];

    const canvas = JSON.parse(exportToObsidianCanvas(graph, layout));
    expect(canvas.nodes.length).toBe(graph.stats.totalNodes);
    expect(canvas.edges.length).toBe(layout.edges.length + layout.crossEdges.length);

    const mermaid = exportToMermaid(graph);
    expect(mermaid).toContain('flowchart LR');
    expect(mermaid).toContain('classDef cyan');

    const md = exportToMarkdown(graph);
    expect(md).toContain('# Workspace');

    const svg = exportToSVG(graph, layout, theme);
    expect(svg).toContain('<svg');
    expect(svg).toContain('core-engine');

    const html = exportToInteractiveHTML(graph, layout, theme);
    expect(html).toContain('<!doctype html>');
  });

  it('supports visual CRUD mutations (add child/sibling, update, delete) deterministically', () => {
    const base = parseTextToGraph(WORKSPACE_TREE_TEMPLATE, 'auto');
    const rootId = base.rootIds[0];

    const added = addChildNodeToText(base, rootId, '06_Experiments', 'folder');
    const gAdded = parseTextToGraph(added.text, 'auto');
    const expNode = Object.values(gAdded.nodes).find((n) => n.label === '06_Experiments');
    expect(expNode).toBeDefined();
    expect(expNode?.kind).toBe('folder');

    const sib = addSiblingNodeToText(gAdded, expNode!.id, '07_Archive', 'topic');
    const gSib = parseTextToGraph(sib.text, 'auto');
    const archNode = Object.values(gSib.nodes).find((n) => n.label === '07_Archive');
    expect(archNode).toBeDefined();

    const updated = updateNodeInText(gSib, archNode!.id, {
      note: 'Cold storage',
      colorOverride: 'rose',
      tags: ['cold'],
      addCrossLinkTargetId: expNode!.id,
    });
    const gUpdated = parseTextToGraph(updated.text, 'auto');
    const archUpdated = Object.values(gUpdated.nodes).find((n) => n.label === '07_Archive');
    expect(archUpdated?.branchColor).toBe('rose');
    expect(archUpdated?.tags).toContain('cold');
    expect(archUpdated?.note).toContain('Cold storage');

    const deleted = deleteNodeFromText(gUpdated, archUpdated!.id);
    const gDeleted = parseTextToGraph(deleted.text, 'auto');
    expect(Object.values(gDeleted.nodes).find((n) => n.label === '07_Archive')).toBeUndefined();
  });

  it('analyzes a repository into Architecture Layers and Dependency Tree with real imports', () => {
    const sampleRepo = [
      {
        path: 'package.json',
        content: JSON.stringify({ dependencies: { react: '^18.3.1' }, devDependencies: { vite: '^6.0.0' } }),
      },
      {
        path: 'src/main.tsx',
        content: `import App from './App';`,
      },
      {
        path: 'src/App.tsx',
        content: `import { parse } from './core/parser';\nexport function App() {}`,
      },
      {
        path: 'src/core/parser.ts',
        content: `export function parse() {}\nexport class Node {}`,
      },
      {
        path: 'node_modules/ignored/index.js',
        content: `export const x = 1;`,
      },
    ];

    const arch = analyzeRepoFiles('DemoRepo', sampleRepo, 'architecture');
    expect(arch.detectedStack).toContain('React');
    expect(arch.detectedStack).toContain('Vite');
    expect(arch.fileCount).toBe(4);
    expect(arch.dependencyLinkCount).toBeGreaterThanOrEqual(2);

    const parsedArch = parseTextToGraph(arch.mapText, 'indented');
    expect(parsedArch.crossLinks.length).toBeGreaterThanOrEqual(2);

    const tree = analyzeRepoFiles('DemoRepo', sampleRepo, 'codebase');
    const parsedTree = parseTextToGraph(tree.mapText, 'indented');
    expect(parsedTree.crossLinks.length).toBeGreaterThanOrEqual(2);
  });

  it('supports pro tree restructuring (reorder, indent, outdent, clone subtree, unwrap delete)', () => {
    const src = `Root\n  Alpha\n    SubA\n  Beta\n  Gamma`;
    let g = parseTextToGraph(src, 'indented');
    const gamma = Object.values(g.nodes).find((n) => n.label === 'Gamma')!;

    // Move Gamma up before Beta
    const moved = moveNodeOrderInText(g, gamma.id, 'up');
    g = parseTextToGraph(moved.text, 'indented');
    const rootChildren = g.nodes[g.rootIds[0]].childrenIds.map((id) => g.nodes[id].label);
    expect(rootChildren).toEqual(['Alpha', 'Gamma', 'Beta']);

    // Indent Gamma under Alpha
    const gammaAfterMove = Object.values(g.nodes).find((n) => n.label === 'Gamma')!;
    const demoted = demoteNodeInText(g, gammaAfterMove.id);
    g = parseTextToGraph(demoted.text, 'indented');
    const alpha = Object.values(g.nodes).find((n) => n.label === 'Alpha')!;
    expect(alpha.childrenIds.map((id) => g.nodes[id].label)).toEqual(['SubA', 'Gamma']);

    // Outdent Gamma back to Root
    const gammaNested = Object.values(g.nodes).find((n) => n.label === 'Gamma')!;
    const promoted = promoteNodeInText(g, gammaNested.id);
    g = parseTextToGraph(promoted.text, 'indented');
    expect(g.nodes[g.rootIds[0]].childrenIds.map((id) => g.nodes[id].label)).toEqual([
      'Alpha',
      'Gamma',
      'Beta',
    ]);

    // Clone Alpha subtree
    const alphaId = Object.values(g.nodes).find((n) => n.label === 'Alpha')!.id;
    const cloned = duplicateNodeInText(g, alphaId);
    g = parseTextToGraph(cloned.text, 'indented');
    const alphaCopy = Object.values(g.nodes).find((n) => n.label === 'Alpha (Copy)');
    expect(alphaCopy).toBeDefined();
    expect(alphaCopy?.childrenIds.length).toBe(1);

    // Delete Alpha while keeping SubA
    const unwrapped = deleteNodeFromText(g, Object.values(g.nodes).find((n) => n.label === 'Alpha')!.id, true);
    g = parseTextToGraph(unwrapped.text, 'indented');
    expect(g.nodes[g.rootIds[0]].childrenIds.map((id) => g.nodes[id].label)).toContain('SubA');
  });

  it('scales cleanly to 2,000+ nodes in parser, mindmap, and spatial-grid radial layouts', () => {
    const lines = ['MegaRepo/'];
    for (let b = 0; b < 10; b++) {
      lines.push(`  Domain_${b}/`);
      for (let m = 0; m < 20; m++) {
        lines.push(`    Module_${b}_${m}/`);
        for (let f = 0; f < 9; f++) {
          lines.push(`      file_${b}_${m}_${f}.ts :: exports fn_${f}`);
        }
      }
    }
    const bigText = lines.join('\n');

    const t0 = performance.now();
    const graph = parseTextToGraph(bigText, 'indented');
    const mindmap = computeGraphLayout(graph, { mode: 'mindmap', compact: true });
    const radial = computeGraphLayout(graph, { mode: 'radial', compact: true });
    const elapsedMs = performance.now() - t0;

    expect(graph.stats.totalNodes).toBe(2011);
    expect(Object.keys(mindmap.nodes).length).toBe(2011);
    expect(Object.keys(radial.nodes).length).toBe(2011);
    expect(elapsedMs).toBeLessThan(1500);
  });

  it('computes graph topology insights, hub centrality, cycle detection, and BFS shortest semantic path', () => {
    const md = `# System
## Pillar A !cyan
- Service A -> Service B
- Leaf A1
## Pillar B !violet
- Service B -> Service A
- Leaf B1`;

    const g = parseTextToGraph(md, 'markdown');
    const insights = computeGraphInsights(g);
    expect(insights.totalNodes).toBe(7);
    expect(insights.leafCount).toBe(4);
    expect(insights.hasCrossLinkCycle).toBe(true);
    expect(insights.topHubs.length).toBeGreaterThan(0);
    expect(insights.branchDistribution.length).toBe(2);

    const svcA = Object.values(g.nodes).find((n) => n.label === 'Service A')!;
    const svcB = Object.values(g.nodes).find((n) => n.label === 'Service B')!;
    const shortest = findShortestGraphPath(g, svcA.id, svcB.id);
    // Direct 1-hop bridge via cross-link -> instead of walking all the way up to Root!
    expect(shortest).toEqual([svcA.id, svcB.id]);
  });

  it('uses Metro Bus Spine for high-fanout parents, outer-lane cross-links, and filters cache noise', () => {
    expect(shouldIgnoreRepoPath('app/.gradle/8.0/executionHistory.bin')).toBe(true);
    expect(shouldIgnoreRepoPath('build/hashes.stamp')).toBe(true);
    expect(shouldIgnoreRepoPath('src/core/engine.ts')).toBe(false);

    const highFanout = [
      'Root/',
      '  BigLayer/',
      ...Array.from({ length: 12 }, (_, i) => `    Item_${i} :: uses -> Item_${(i + 1) % 12}`),
    ].join('\n');

    const g = parseTextToGraph(highFanout, 'indented');
    const mindmap = computeGraphLayout(g, { mode: 'mindmap', compact: true });
    expect(mindmap.edges.some((e) => e.isBusSpine)).toBe(true);

    // Same-column cross-links should route cleanly to the outer right of sibling cards
    const firstCross = mindmap.crossEdges[0];
    const src = mindmap.nodes[firstCross.sourceId];
    expect(firstCross.labelX).toBeGreaterThan(src.x + src.width);

    const hierarchy = computeGraphLayout(g, { mode: 'hierarchy', compact: true });
    expect(hierarchy.edges.some((e) => e.isBusSpine)).toBe(true);
  });

  it('sanitizes multiline notes, auto-uniquifies duplicate child names, and preserves multiple cross-links', () => {
    let g = parseTextToGraph('Root/\n  TargetA/\n  TargetB/', 'indented');
    const rootId = g.rootIds[0];

    const c1 = addChildNodeToText(g, rootId, 'New Folder', 'folder');
    g = parseTextToGraph(c1.text, 'indented');
    const c2 = addChildNodeToText(g, rootId, 'New Folder', 'folder');
    g = parseTextToGraph(c2.text, 'indented');

    const childLabels = g.nodes[g.rootIds[0]].childrenIds.map((id) => g.nodes[id].label);
    expect(childLabels).toContain('New Folder');
    expect(childLabels).toContain('New Folder 2');

    const nfId = Object.values(g.nodes).find((n) => n.label === 'New Folder')!.id;
    const tA = Object.values(g.nodes).find((n) => n.label === 'TargetA')!.id;
    const tB = Object.values(g.nodes).find((n) => n.label === 'TargetB')!.id;

    // Multi-line note must stay on one node without spawning fake siblings
    const u1 = updateNodeInText(g, nfId, {
      note: 'Line one\nLine two',
      addCrossLinkTargetId: tA,
    });
    g = parseTextToGraph(u1.text, 'indented');
    expect(g.stats.totalNodes).toBe(5);

    const nf2 = Object.values(g.nodes).find((n) => n.label === 'New Folder')!;
    expect(nf2.note).toContain('Line one · Line two');

    const u2 = updateNodeInText(g, nf2.id, { addCrossLinkTargetId: tB });
    g = parseTextToGraph(u2.text, 'indented');
    expect(g.crossLinks.length).toBe(2);
  });

  it('prevents duplicate sibling names across rename, add, clone, promote, demote, and unwrap', () => {
    // Sanitizer rejects reserved/empty names & normalizes trailing slashes / whitespace
    expect(sanitizeNodeLabel('..')).toBe('');
    expect(sanitizeNodeLabel('.')).toBe('');
    expect(sanitizeNodeLabel('///')).toBe('');
    expect(sanitizeNodeLabel('  test   parent/  ')).toBe('test parent');

    let g = parseTextToGraph('Root/\n  test parent/\n    child/', 'indented');
    const firstId = Object.values(g.nodes).find((n) => n.label === 'test parent')!.id;

    // 1. Add child with trailing slash & case-insensitive match must uniquify
    const addSlash = addChildNodeToText(g, g.rootIds[0], 'Test  Parent/', 'folder');
    expect(addSlash.adjusted).toBe(true);
    expect(addSlash.finalLabel).toBe('Test Parent 2');
    g = parseTextToGraph(addSlash.text, 'indented');

    // 2. Rename sibling to match existing brother must NOT create duplicate siblings
    const sib2Id = Object.values(g.nodes).find((n) => n.label === 'Test Parent 2')!.id;
    const ren = updateNodeInText(g, sib2Id, { label: 'test parent' });
    expect(ren.adjusted).toBe(true);
    expect(ren.finalLabel).toBe('test parent 2');
    g = parseTextToGraph(ren.text, 'indented');
    const rootChildLabels = g.nodes[g.rootIds[0]].childrenIds.map((id) => g.nodes[id].label.toLowerCase());
    expect(new Set(rootChildLabels).size).toBe(rootChildLabels.length);

    // 3. Cloning twice produces (Copy) and (Copy 2), never two (Copy)
    const dup1 = duplicateNodeInText(g, firstId);
    g = parseTextToGraph(dup1.text, 'indented');
    const firstAfter = Object.values(g.nodes).find((n) => n.label === 'test parent')!.id;
    const dup2 = duplicateNodeInText(g, firstAfter);
    g = parseTextToGraph(dup2.text, 'indented');
    const labelsAfterClone = g.nodes[g.rootIds[0]].childrenIds.map((id) => g.nodes[id].label);
    expect(labelsAfterClone).toContain('test parent (Copy)');
    expect(labelsAfterClone).toContain('test parent (Copy 2)');

    // 4. Promote child with same name as aunt/uncle must uniquify
    let gPromo = parseTextToGraph('Root/\n  Alpha/\n    Shared/\n  Shared/', 'indented');
    const nestedSharedId = Object.values(gPromo.nodes).find(
      (n) => n.label === 'Shared' && n.depth === 2
    )!.id;
    const promo = promoteNodeInText(gPromo, nestedSharedId);
    expect(promo.adjusted).toBe(true);
    expect(promo.finalLabel).toBe('Shared 2');

    // 5. Demote sibling into previous sibling that already has a matching child must uniquify
    let gDemo = parseTextToGraph('Root/\n  Alpha/\n    Dup/\n  Dup/', 'indented');
    const topDupId = Object.values(gDemo.nodes).find(
      (n) => n.label === 'Dup' && n.depth === 1
    )!.id;
    const demo = demoteNodeInText(gDemo, topDupId);
    expect(demo.adjusted).toBe(true);
    expect(demo.finalLabel).toBe('Dup 2');

    // 6. Unwrap parent whose children collide with grandparent's existing children must uniquify
    const gUnwrap = parseTextToGraph('Root/\n  Box/\n    KeepMe/\n  KeepMe/', 'indented');
    const boxId = Object.values(gUnwrap.nodes).find((n) => n.label === 'Box')!.id;
    const unwrapped = deleteNodeFromText(gUnwrap, boxId, true);
    const parsedUnwrap = parseTextToGraph(unwrapped.text, 'indented');
    const rootChildren = parsedUnwrap.nodes[parsedUnwrap.rootIds[0]].childrenIds.map(
      (id) => parsedUnwrap.nodes[id].label
    );
    expect(rootChildren).toContain('KeepMe');
    expect(rootChildren).toContain('KeepMe 2');

    // 7. Parser emits warning diagnostic if raw source text contains duplicate brothers
    const rawDup = parseTextToGraph('Root/\n  test parent\n  test parent', 'indented');
    expect(rawDup.diagnostics.some((d) => d.severity === 'warning' && d.message.includes('Duplicate sibling'))).toBe(true);
  });

  it('anchors cross-column cross-links to card borders rather than card centers', () => {
    const mapText = [
      'Root/',
      '  Entry/',
      '    cli.ts :: calls -> palettes.ts',
      '  UI/',
      '    Theme/',
      '      palettes.ts',
    ].join('\n');
    const g = parseTextToGraph(mapText, 'indented');
    const layout = computeGraphLayout(g, { mode: 'mindmap', compact: true });
    const ce = layout.crossEdges[0];
    expect(ce).toBeDefined();
    const src = layout.nodes[ce.sourceId];
    const tgt = layout.nodes[ce.targetId];
    const match = ce.pathD.match(/^M ([\d.-]+) ([\d.-]+) Q [\d.-]+ [\d.-]+, ([\d.-]+) ([\d.-]+)$/);
    expect(match).not.toBeNull();
    const [, sx, sy, ex, ey] = match!.map(Number);

    // Start & end points must lie on src & tgt perimeter edges, not interior center
    const onSrcBorder =
      Math.abs(sx - src.x) < 0.01 ||
      Math.abs(sx - (src.x + src.width)) < 0.01 ||
      Math.abs(sy - src.y) < 0.01 ||
      Math.abs(sy - (src.y + src.height)) < 0.01;
    const onTgtBorder =
      Math.abs(ex - tgt.x) < 0.01 ||
      Math.abs(ex - (tgt.x + tgt.width)) < 0.01 ||
      Math.abs(ey - tgt.y) < 0.01 ||
      Math.abs(ey - (tgt.y + tgt.height)) < 0.01;
    expect(onSrcBorder).toBe(true);
    expect(onTgtBorder).toBe(true);
  });

  it('runs Barnes-Hut Galaxy physics smoothly with drag, neighbor glow, and layout snapshot', () => {
    const lines = ['Universe/'];
    for (let i = 0; i < 6; i++) {
      lines.push(`  Cluster_${i}/`);
      for (let j = 0; j < 45; j++) {
        const ref = j % 7 === 0 ? ` :: relates -> Cluster_${(i + 1) % 6}` : '';
        lines.push(`    Node_${i}_${j}.ts${ref}`);
      }
    }
    const g = parseTextToGraph(lines.join('\n'), 'indented');
    expect(g.stats.totalNodes).toBeGreaterThan(250);

    const engine = new GalaxyPhysicsEngine(g, new Set());
    expect(engine.nodes.length).toBe(g.stats.totalNodes);
    const rootNode = engine.nodeById.get(g.rootIds[0])!;
    expect(Number.isFinite(rootNode.x) && Number.isFinite(rootNode.y)).toBe(true);

    // Hit-test via quadtree finds the dragged node & supports elastic drag + release
    const found = engine.findNodeAt(rootNode.x, rootNode.y, 14);
    expect(found?.id).toBe(rootNode.id);
    engine.startDrag(rootNode.id, 320, -180);
    engine.dragTo(350, -190);
    expect(rootNode.fx).toBe(350);
    expect(rootNode.fy).toBe(-190);
    engine.step();
    engine.endDrag();
    expect(rootNode.fx).toBeNull();

    const snap = computeGraphLayout(g, { mode: 'galaxy' });
    expect(snap.mode).toBe('galaxy');
    expect(Object.keys(snap.nodes).length).toBe(g.stats.totalNodes);
    engine.destroy();
  });

  it('builds starter content with dependencies and preserves custom drafts in scaffold entries', () => {
    const mapText = [
      'MyApp/',
      '  src/',
      '    auth.ts :: Handles JWT -> config.json',
      '    config.json :: App settings',
      '  README.md :: Project overview -> auth.ts',
    ].join('\n');
    const g = parseTextToGraph(mapText, 'indented');
    const authNode = Object.values(g.nodes).find((n) => n.label === 'auth.ts')!;
    const readmeNode = Object.values(g.nodes).find((n) => n.label === 'README.md')!;

    const tsStarter = buildStarterFileContent(authNode, g);
    expect(tsStarter).toContain('// MyApp/src/auth.ts');
    expect(tsStarter).toContain('// Note: Handles JWT');
    expect(tsStarter).toContain('config.json');

    const mdStarter = buildStarterFileContent(readmeNode, g);
    expect(mdStarter).toContain('# README.md');
    expect(mdStarter).toContain('[[auth.ts]]');

    const entries = buildScaffoldEntries(g, { 'MyApp/src/auth.ts': 'export const custom = true;' });
    const authEntry = entries.find((e) => e.nodePath.join('/') === 'MyApp/src/auth.ts');
    expect(authEntry?.content).toBe('export const custom = true;');
  });

  it('supports independent disconnected roots, attach/detach, cycle guard, and multi-root layouts across all 4 modes', () => {
    let g = parseTextToGraph('Goals\n  Mission globale', 'indented');

    // Add independent root node + duplicate guard
    const r2 = addRootNodeToText(g, 'Goals', 'topic');
    expect(r2.adjusted).toBe(true);
    expect(r2.finalLabel).toBe('Goals 2');
    g = parseTextToGraph(r2.text, 'indented');

    const r3 = addRootNodeToText(g, 'Health/', 'folder');
    g = parseTextToGraph(r3.text, 'indented');
    expect(g.rootIds.length).toBe(3);

    // Every root & node must be rendered across all 4 layout modes without overlapping or missing roots
    for (const mode of ['mindmap', 'hierarchy', 'radial', 'galaxy'] as const) {
      const laidOut = computeGraphLayout(g, { mode });
      expect(Object.keys(laidOut.nodes).length).toBe(g.stats.totalNodes);
      for (const rid of g.rootIds) {
        expect(laidOut.nodes[rid]).toBeDefined();
      }
    }

    // Attach independent node Health under Mission globale
    const healthId = g.rootIds.find((id) => g.nodes[id].label === 'Health')!;
    const missionId = Object.values(g.nodes).find((n) => n.label === 'Mission globale')!.id;
    const attached = attachNodeToParentInText(g, healthId, missionId);
    g = parseTextToGraph(attached.text, 'indented');
    expect(g.rootIds.length).toBe(2);
    const attachedHealth = Object.values(g.nodes).find((n) => n.label === 'Health')!;
    expect(attachedHealth.depth).toBe(2);

    // Cycle prevention: cannot attach Mission globale inside its own child Health
    const mId2 = Object.values(g.nodes).find((n) => n.label === 'Mission globale')!.id;
    const cyc = attachNodeToParentInText(g, mId2, attachedHealth.id);
    expect(cyc.blockedReason).toBeDefined();

    // Detach Health back out to independent root
    const detached = attachNodeToParentInText(g, attachedHealth.id, null);
    g = parseTextToGraph(detached.text, 'indented');
    expect(g.rootIds.length).toBe(3);

    // Secondary root deletion works; last single root remains protected
    const goals2Id = g.rootIds.find((id) => g.nodes[id].label === 'Goals 2')!;
    g = parseTextToGraph(deleteNodeFromText(g, goals2Id).text, 'indented');
    expect(g.rootIds.length).toBe(2);
  });

  it('parses interleaved text/image blocks, sanitizes markdown HTML, and renders PDF-ready HTML', () => {
    const md = [
      '# Prompt Guide',
      'Some description with **bold** and [[TargetDoc]]',
      '![Leaderboard Banner|75](mg-asset://img_123.png)',
      '- [x] Completed step',
      '- [ ] Pending step <script>alert(1)</script>',
    ].join('\n');

    const blocks = parseDocumentBlocks(md);
    expect(blocks.some((b) => b.type === 'image' && b.alt === 'Leaderboard Banner' && b.widthPct === 75)).toBe(true);
    expect(serializeDocumentBlocks(blocks)).toContain('![Leaderboard Banner|75](mg-asset://img_123.png)');

    const resolver = (s: string) => (s === 'mg-asset://img_123.png' ? 'data:image/png;base64,AAAA' : '');
    const body = renderMarkdownBodyHtml(md, resolver);
    expect(body).toContain('<img src="data:image/png;base64,AAAA"');
    expect(body).toContain('max-width:75%');
    expect(body).toContain('mg-wikilink');
    expect(body).not.toContain('<script>');

    const printable = buildPrintableDocumentHtml({
      title: 'Prompt Guide',
      pathLabel: 'Workspace/Prompt Guide',
      tags: ['docs'],
      markdown: md,
      resolveSrc: resolver,
      options: { pageSize: 'A4', marginMm: 18, theme: 'light', includeHeader: true },
    });
    expect(printable).toContain('size: A4;');
    expect(printable).toContain('margin: 18mm;');
    expect(printable).toContain('Prompt Guide');
    expect(printable).toContain('data:image/png;base64,AAAA');
  });

  it('guarantees editable text blocks before, between, and after consecutive pasted images', () => {
    const md = ['![shot1](mg-asset://one.png)', '![shot2](mg-asset://two.png)'].join('\n');
    const blocks = parseDocumentBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual(['text', 'image', 'text', 'image', 'text']);

    // Typing into the trailing text block after image 2 preserves clean markdown
    const updated = blocks.map((b, i) =>
      i === blocks.length - 1 && b.type === 'text' ? { ...b, value: 'Follow-up notes below' } : b
    );
    const serialized = serializeDocumentBlocks(updated);
    expect(serialized).toBe(
      ['![shot1](mg-asset://one.png)', '![shot2](mg-asset://two.png)', 'Follow-up notes below'].join('\n')
    );
  });

  it('scaffolds topic nodes with children as folders and resets depth-1 color overrides cleanly', () => {
    const mapText = ['Workspace', '  BranchOne !rose', '    ChildNote.md', '  BranchTwo !emerald', '    SubTopic', '      Leaf.ts'].join('\n');
    const g = parseTextToGraph(mapText, 'indented');

    const entries = buildScaffoldEntries(g, {});
    const subTopicEntry = entries.find((e) => e.nodePath.join('/') === 'Workspace/BranchTwo/SubTopic');
    const branchTwoEntry = entries.find((e) => e.nodePath.join('/') === 'Workspace/BranchTwo');
    const leafEntry = entries.find((e) => e.nodePath.join('/') === 'Workspace/BranchTwo/SubTopic/Leaf.ts');
    expect(branchTwoEntry?.kind).toBe('folder');
    expect(subTopicEntry?.kind).toBe('folder');
    expect(leafEntry?.kind).toBe('file');

    // Resetting colorOverride on depth-1 node (order=1 => violet) restores default cycle color, omitting !cyan
    const branchTwoNode = Object.values(g.nodes).find((n) => n.label === 'BranchTwo')!;
    const reset = updateNodeInText(g, branchTwoNode.id, { colorOverride: undefined });
    const reparsed = parseTextToGraph(reset.text, 'indented');
    const reparsedBranchTwo = Object.values(reparsed.nodes).find((n) => n.label === 'BranchTwo')!;
    expect(reparsedBranchTwo.colorOverride).toBeUndefined();
    expect(reparsedBranchTwo.branchColor).toBe('violet');
  });

  it('persists dynamic user Open With preferences without hardcoded app defaults', () => {
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() {
        return store.size;
      },
    };

    const initial = loadOpenWithPreferences();
    expect(initial).toEqual(DEFAULT_OPEN_WITH_PREFERENCES);
    expect(initial.preferredAppId).toBe('');

    saveOpenWithPreferences({
      preferredAppId: 'custom_zed',
      openTargetScope: 'context',
      customApps: [
        {
          id: 'custom_zed',
          name: 'Zed',
          kind: 'custom',
          bin: 'C:\\Tools\\Zed.exe',
          isCustom: true,
        },
      ],
    });
    const reloaded = loadOpenWithPreferences();
    expect(reloaded.preferredAppId).toBe('custom_zed');
    expect(reloaded.openTargetScope).toBe('context');
    expect(reloaded.customApps).toHaveLength(1);
    expect(reloaded.customApps[0].bin).toBe('C:\\Tools\\Zed.exe');
  });

  it('preserves node label and ID when toggling kind=task in ascii-tree and indented formats', () => {
    const ascii = ['Workspace/', '├── docs/', '│   └── consensus-notes.md'].join('\n');
    const g = parseTextToGraph(ascii, 'auto');
    const target = Object.values(g.nodes).find((n) => n.label === 'consensus-notes.md')!;
    const patched = updateNodeInText(g, target.id, { kind: 'task' });
    const reparsed = parseTextToGraph(patched.text, 'auto');
    const taskNode = reparsed.nodes[target.id];
    expect(taskNode).toBeDefined();
    expect(taskNode.label).toBe('consensus-notes.md');
    expect(taskNode.kind).toBe('task');
    expect(taskNode.checked).toBe(false);

    const toggled = updateNodeInText(reparsed, taskNode.id, { checked: true });
    const reparsedChecked = parseTextToGraph(toggled.text, 'auto');
    expect(reparsedChecked.nodes[target.id].checked).toBe(true);
  });
});
