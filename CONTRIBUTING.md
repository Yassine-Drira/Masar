# Contributing to Masar

Thanks for checking out **Masar**! Pull requests, bug reports, parser adapters, layout improvements, and documentation fixes are warmly welcomed.

By participating in this project, you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md). For security issues, please follow our [Security Policy](SECURITY.md) instead of opening a public issue.

## Contribution Workflow & Branch Rules

`main` is a **protected branch**. Contributors cannot push or merge directly to `main` — all changes must be submitted via Pull Request and approved by the maintainer (`@Yassine-Drira`):

1. **Fork** the repository on GitHub and clone your fork locally.
2. **Create a feature branch** from `main` using a clear prefix:
   - `feat/<short-name>` for new features
   - `fix/<short-name>` for bug fixes
   - `docs/<short-name>` for documentation updates
   - `test/<short-name>` for test improvements
3. **Keep commits focused** and descriptive (e.g., `fix(parser): preserve task check state in indented format`).
4. **Run the verification checklist** locally before pushing.
5. **Open a Pull Request** against `main` using the PR template. Automated CI (`verify (20)` and `verify (22)`) and maintainer review (`CODEOWNERS`) are required before merge.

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
git clone https://github.com/<your-username>/Masar.git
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
3. **Zero Tracking / Local-First**: Never add external telemetry, SaaS callbacks, or hardcoded personal paths to core parsing/layout/export/launcher flows.
4. **Stay Scoped**: Keep PRs focused on one logical change so reviews stay fast and clear.
