<div align="center">
  <img src="public/mapgraph-logo.png" alt="MapGraph Studio Logo" width="110" />
  <h1>MapGraph Studio</h1>
  <p>
    Turn plain structured text or any local repository into a deterministic, color-coded graph for navigation, architecture analysis, and active recall.
  </p>
  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/TypeScript-5.6-3178c6" alt="TypeScript" />
    <img src="https://img.shields.io/badge/React-18-149eca" alt="React 18" />
    <img src="https://img.shields.io/badge/local--first-100%25%20offline-10b981" alt="Local First" />
  </p>
</div>

<br />

<img src="docs/screenshots/studio-mindmap.png" alt="MapGraph Studio Mindmap View" width="100%" />

## Overview

Most diagramming tools break when your notes or folder trees grow, or they rely on non-deterministic layouts that jump around on every edit. **MapGraph Studio** parses ASCII trees, Markdown outlines, and indented lists into stable node IDs, branch color families, and collision-free coordinates.

It runs completely locally—either in the browser, as a standalone desktop window launcher, or from the command line—and exports directly to **Obsidian Canvas**, **Notion / Mermaid**, **SVG**, **PNG**, and self-contained **HTML**.

---

## Key Features

- **Universal Deterministic Parser**: Auto-detects ASCII box-drawing trees (`├──`, `└──`, `│`), Markdown (`#`, `-`, `- [x]`, `[[WikiLinks]]`), and indented outlines. Identical input always produces identical node IDs, mnemonic indices (`1.2.3`), and layouts.
- **Three Zero-Overlap Layouts**: Switch between **Mindmap** (left-to-right), **Radial** (orbital map), and **Hierarchy** (top-down) with bounding-box collision avoidance.
- **Visual Editing & Two-Way Sync**: Add children (`Tab`), add siblings (`Enter`), edit notes, switch node types (`topic`, `folder`, `task`), assign colors (`!cyan`..`!orange`), and wire cross-links (`->`) directly from the canvas or inspector.
- **Active Recall (Memory Mode)**: Blur labels past a chosen depth (`L1+`, `L2+`, `L3+`) and click or press `Space` to reveal nodes as you test your memory.
- **Local Repo Architecture Analyzer (`Repo AI`)**: Point to any local directory to scan tech stacks, filter build noise (`node_modules`, `.git`, `dist`), extract exported symbols, flag high fan-in `[hub]` files, and draw real import `->` dependencies.
- **AI Skill Included**: Copy the built-in `map-graph` skill prompt from the **Syntax** dialog (or use `.agents/skills/map-graph/SKILL.md`) to convert unstructured notes into valid MapGraph text.

<br />

<details>
<summary><strong>Preview: Local Repo Architecture Output (SVG / Mindmap)</strong></summary>
<br />
<img src="docs/screenshots/repo-architecture.png" alt="MapGraph Local Repo Architecture Analysis" width="100%" />
</details>

---

## Quick Start

### Prerequisites
- Node.js `>= 18`
- Python `>= 3.10` *(optional, only needed for the windowless Windows desktop launcher)*

### Run Locally

```bash
git clone https://github.com/Yassine-Drira/MapGrapg.git
cd MapGrapg
npm install
npm run dev
```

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
