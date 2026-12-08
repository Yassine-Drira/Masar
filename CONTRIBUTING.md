# Contributing to Masar

Thanks for checking out **Masar**! Pull requests, bug reports, parser adapters, layout improvements, and documentation fixes are warmly welcomed.

## Architecture Overview

| Directory | Responsibility |
| :--- | :--- |
| `src/parser/` | Deterministic AST parser (`universalParser.ts`) and two-way text serializer (`graphSerializer.ts`) across ASCII trees, Markdown, and Indented DSL. |
| `src/layout/` | Collision-free Mindmap, Radial, and Hierarchy algorithms (`deterministicLayout.ts`) plus real-time `d3-force` + quadtree engine (`galaxySimulation.ts`). |
| `src/analyzer/` | Repository dependency scanner (`repoAnalyzer.ts`) and centrality/hub/BFS path metrics (`graphInsights.ts`). |
| `src/exporters/` | Self-contained HTML, Obsidian JSON Canvas, Mermaid, Markdown, SVG, and canonical JSON exporters. |
| `src/utils/` | File scaffolding (`fileScaffold.ts`) and live Markdown + embedded screenshot + printable PDF utilities (`markdownDoc.ts`). |
| `src/components/` | Interactive SVG/HTML canvas (`GraphCanvas.tsx`), inspector, inline Live Doc editor, and command palette. |
| `tests/` | Vitest parser/layout correctness specs and 320+ node collision/stress benchmarks. |

## Development Setup

```bash
git clone https://github.com/Yassine-Drira/Masar.git
cd Masar
npm install
npm run dev
```

## Pre-PR Verification Checklist

Before opening a pull request, make sure all checks pass locally:

```bash
npm run typecheck
npm test
npm run build
npm run build:cli
```

## Guidelines for Changes

1. **Determinism**: Identical source text must always compile into identical node IDs (`fnv1aHash`) and overlap-free coordinates.
2. **Test Stress Bounds**: Layout changes should pass `tests/edgeCases.test.ts` (including 320-sibling fanout collision checks).
3. **Zero Tracking / Local-First**: Never add external telemetry, SaaS callbacks, or network dependencies to core parsing/layout/export flows.

