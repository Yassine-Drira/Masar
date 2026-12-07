<div align="center">
  <img src="public/masar-logo.png" alt="Masar Logo" width="110" />
  <h1>Masar</h1>
  <p>
    Open-source deterministic knowledge graph, codebase architecture visualizer, and active-recall studio.
  </p>
  <p>
    <a href="https://github.com/Yassine-Drira/Masar/actions/workflows/ci.yml"><img src="https://github.com/Yassine-Drira/Masar/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/TypeScript-5.6-3178c6" alt="TypeScript" />
    <img src="https://img.shields.io/badge/React-18-149eca" alt="React 18" />
    <img src="https://img.shields.io/badge/local--first-100%25%20offline-10b981" alt="Local First" />
  </p>
</div>

<br />

<img src="docs/screenshots/studio-mindmap.png" alt="Masar Mindmap View" width="100%" />

## Overview

Most diagramming tools break when your notes or folder trees grow, or they rely on non-deterministic layouts that jump around on every edit. **Masar** parses ASCII trees, Markdown outlines, and indented lists into stable node IDs, branch color families, and zero-overlap coordinates across hundreds of nodes.

It runs completely locally—in the browser, as a standalone desktop window launcher, or from the CLI—and exports directly to **PDF**, **Obsidian Canvas**, **Notion / Mermaid**, **SVG**, **PNG**, and self-contained **HTML**.

---

## Key Features

- **Universal Deterministic Parser**: Auto-detects ASCII box-drawing trees (`├──`, `└──`, `│`), Markdown (`#`, `-`, `- [x]`, `[[WikiLinks]]`), and indented outlines. Identical input always produces identical node IDs, mnemonic indices (`1.2.3`), and layouts.
- **Four Layout Engines**: Switch seamlessly between collision-free deterministic **Mindmap**, **Radial**, and **Hierarchy** layouts, or interact with live **Galaxy Physics** (`d3-force` + quadtree with tunable Repel, Link Distance, and Center Gravity).
- **Visual Multi-Root Canvas & Two-Way Sync**: Create independent roots on the same canvas, attach/detach branches freely, edit notes inline, paste screenshots (`Ctrl+V`) into node documentation, and export print-ready PDFs.
- **Active Recall (Memory Mode)**: Blur labels past a chosen depth (`L1+`, `L2+`, `L3+`) and click or press `Space` to reveal nodes as you test your memory.
- **Local Repo Architecture Analyzer (`Repo AI`)**: Point to any local directory to scan tech stacks, filter build noise (`node_modules`, `.git`, `dist`), extract exported symbols, flag high fan-in `[hub]` files, draw real import `->` dependencies, and open files/folders directly in Antigravity, VS Code, Cursor, PyCharm, Obsidian, or Terminal.
- **AI Skill Included**: Copy the built-in `masar-graph` skill prompt from the **Syntax** dialog (or use `.agents/skills/map-graph/SKILL.md`) to convert unstructured notes into valid Masar text.

<br />

<details>
<summary><strong>Preview: 230+ Node Radial Architecture, Galaxy Physics &amp; Live Docs + PDF Export</strong></summary>
<br />
<p><strong>Large-Scale Radial Architecture</strong></p>
<img src="docs/screenshots/repo-architecture.png" alt="Masar Large-Scale Radial Architecture" width="100%" />
<br /><br />
<p><strong>Free-Space Galaxy Physics</strong></p>
<img src="docs/screenshots/galaxy-physics.png" alt="Masar Galaxy Physics Mode" width="100%" />
<br /><br />
<p><strong>Obsidian-Style Live Docs, Inline Ctrl+V Diagrams &amp; PDF Export</strong></p>
<img src="docs/screenshots/live-doc-pdf.png" alt="Masar Live Document and PDF Export" width="100%" />
</details>

---

## Quick Start

### Prerequisites
- Node.js `>= 18`
- Python `>= 3.10` *(optional, only needed for the windowless Windows desktop launcher)*

### Run Locally

```bash
git clone https://github.com/Yassine-Drira/Masar.git
cd Masar
npm install
npm run dev
```

## Architecture

| Module | Role |
| :--- | :--- |
| `src/parser/` | Universal AST parser & bidirectional text serializer (`universalParser.ts`, `graphSerializer.ts`) |
| `src/layout/` | Collision-free Mindmap/Radial/Hierarchy algorithms & `d3-force` Galaxy simulation |
| `src/analyzer/` | Repository dependency scanner (`repoAnalyzer.ts`) & hub/BFS path insights (`graphInsights.ts`) |
| `src/exporters/` | Self-contained HTML, Obsidian JSON Canvas, Mermaid, Markdown, SVG & canonical JSON |
| `src/utils/` | File tree scaffolding & inline-image Markdown/PDF renderer (`markdownDoc.ts`) |

## Contributing

Contributions, layout ideas, parser adapters, and bug reports are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) or open an issue / pull request on [GitHub](https://github.com/Yassine-Drira/Masar).

### Build Production Bundle & CLI

```bash
npm run build
npm run build:cli
```

---

## CLI Usage

Convert any text file or local repository directly from the terminal:

```bash
# Convert a tree/outline file to an interactive standalone HTML graph
node dist-cli/cli.mjs path/to/notes.txt --to html --layout mindmap

# Export to Obsidian Canvas (.canvas) or Mermaid (.mmd)
node dist-cli/cli.mjs path/to/notes.md --to canvas --out vault-map.canvas
node dist-cli/cli.mjs path/to/notes.md --to mermaid --out diagram.mmd

# Analyze a local codebase (architecture layers or dependency tree)
node dist-cli/cli.mjs --repo ./my-project --view architecture --to html
node dist-cli/cli.mjs --repo ./my-project --view codebase --to svg
```

---

## Universal Input Syntax

All metadata tokens work across ASCII trees, Markdown, and indented text:

| Token | Purpose | Example |
| :--- | :--- | :--- |
| `name/` | Marks a folder node | `src/` |
| `file.ext` | Marks a typed file node | `schema.sql` |
| `:: note` / `# note` | Inline subtitle under the node | `core-engine/ # Main repo` |
| `-> Target` / `[[Target]]` | Dashed semantic cross-link arrow | `worktree/ # Git -> core-engine` |
| `@tag` | Searchable node tag | `API Gateway @core` |
| `[badge]` | Highlight pill badge | `Auth [v2]` |
| `!color` | Overrides branch color (`cyan`, `violet`, `rose`, `emerald`, `amber`, `indigo`, `teal`, `orange`) | `Backend !violet` |
| `- [ ]` / `- [x]` | Task checklist item | `- [x] Connection pooling` |

---

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `Ctrl+K` / `/` | Open quick search & jump to node |
| `Tab` | Add child node to selected node |
| `Enter` | Add sibling node |
| `Delete` / `Backspace` | Delete selected node |
| `Arrow Keys` | Navigate parent, children, and siblings |
| `Space` | Collapse/expand branch (or reveal in Memory Mode) |
| `F` | Fit entire graph to viewport |

---

## Exports

- **Interactive HTML (`.html`)** — Single-file pan/zoom viewer with zero external dependencies
- **Obsidian Canvas (`.canvas`)** — JSON Canvas 1.0 compatible with Obsidian
- **Mermaid (`.mmd`)** — Styled `flowchart LR` for Notion, GitHub, and Markdown docs
- **Markdown (`.md`)** — Structured headings, nested lists, tasks, and notes
- **Vector SVG & 2x PNG** — High-resolution graphics for documentation and slides
- **Canonical JSON (`.json`)** — Full AST with deterministic IDs and computed coordinates

---

## Windows Fast Launcher (Optional)

A windowless Python launcher is included at `launcher/launch_mapgraph.pyw`. After running `npm run build`, running `pythonw launcher/launch_mapgraph.pyw` serves `dist/` on `127.0.0.1:4179` with `/api/scan-repo` enabled and opens a standalone app window.

---

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Yassine Drira.
