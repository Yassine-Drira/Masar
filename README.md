<div align="center">
  <img src="public/masar-logo.png" alt="Masar Logo" width="110" />
  <h1>Masar</h1>
  <p>
    Turn plain text, outlines, study notes, or project folders into clean interactive mindmaps, documents, and diagrams — 100% locally.
  </p>
  <p>
    <a href="https://github.com/Yassine-Drira/Masar/releases/tag/v1.0.0"><img src="https://img.shields.io/badge/release-v1.0.0-06b6d4" alt="Release v1.0.0" /></a>
    <a href="https://github.com/Yassine-Drira/Masar/actions/workflows/ci.yml"><img src="https://github.com/Yassine-Drira/Masar/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/TypeScript-5.6-3178c6" alt="TypeScript" />
    <img src="https://img.shields.io/badge/React-18-149eca" alt="React 18" />
    <img src="https://img.shields.io/badge/local--first-100%25%20offline-10b981" alt="Local First" />
  </p>
</div>

<br />

<img src="docs/screenshots/studio-mindmap.png" alt="Masar Mindmap View" width="100%" />

## Why Masar?

Most diagramming apps either clutter your screen with manual boxes or shuffle your layout every time you add a line. **Masar** turns simple text (indented lists, Markdown headings, or folder trees) into clean, zero-overlap mindmaps, radial diagrams, org charts, and physics graphs — **without an account, cloud lock-in, or internet connection**.

Whether you are **studying for an exam, planning a project, writing documentation, or mapping a codebase**, everything stays in plain text on your machine and exports cleanly to **PDF**, **PNG**, **SVG**, **Markdown**, **Mermaid**, **Obsidian Canvas**, and standalone **HTML**.

<details>
<summary><strong>Screenshots: Radial Architecture, Galaxy Physics &amp; Live Docs + PDF Export</strong></summary>
<br />
<p><strong>Large-Scale Radial Architecture</strong></p>
<img src="docs/screenshots/repo-architecture.png" alt="Masar Large-Scale Radial Architecture" width="100%" />
<br /><br />
<p><strong>Free-Space Galaxy Physics</strong></p>
<img src="docs/screenshots/galaxy-physics.png" alt="Masar Galaxy Physics Mode" width="100%" />
<br /><br />
<p><strong>Live Document Editor, Inline Ctrl+V Screenshots &amp; PDF Export</strong></p>
<img src="docs/screenshots/live-doc-pdf.png" alt="Masar Live Document and PDF Export" width="100%" />
</details>

---

## Quick Start (2 Minutes)

### Requirements
- [Node.js](https://nodejs.org/) `18+`
- [Python](https://www.python.org/) `3.10+` *(optional — only needed for the standalone Windows desktop launcher)*

### 1. Download & Start

```bash
git clone https://github.com/Yassine-Drira/Masar.git
cd Masar
npm install
npm run dev
```

Open the URL printed in your terminal (usually `http://localhost:5173`).

> **Standalone Desktop Window (Optional, Windows):**
> Run `npm run build` once, then double-click or run `pythonw launcher/launch_mapgraph.pyw`. It starts a silent local server and opens Masar in its own dedicated app window.

---

## User Guide (No Coding Required)

You never have to write code or memorize commands to use Masar. Here is how to get productive in 60 seconds:

### 1. Build a Map by Typing or Clicking
- **Left Sidebar → Source Text**: Type or paste any indented list:
  ```text
  Exam Prep
    Biology
      Cell Structure :: Mitochondria & nucleus
      Photosynthesis
    History
      World War II -> Cold War
      Cold War
  ```
  The visual map on the right updates live as you type.
- **Visual Editing (Canvas)**:
  - **Right-click empty canvas** to create new independent nodes or folders anywhere.
  - **Click any node** to open the right-hand **Inspector** panel: rename it, add a child or sibling, move it up/down, change its type (`topic`, `folder`, `task`), pick a branch color, add tags/badges, or write a note.
  - **Connect two nodes**: Right-click a node → **Wire / Connect Link To...**, then click any target node to draw a link arrow.

### 2. Switch Views Anytime
Use the bottom toolbar to switch between 4 layouts:
- **Mindmap** — Left/right branching tree (great for brainstorming & study outlines)
- **Radial** — 360° circular layout (great for big topics & overviews)
- **Hierarchy** — Top-down org-chart style
- **Galaxy** — Interactive physics simulation where you can drag nodes and tune repulsion/spacing

### 3. Write Notes, Paste Screenshots & Export PDF
1. Click any node → **Write / Edit File Content** (in the right Inspector panel).
2. Switch between **Live Doc**, **Reading**, and **Source** views.
3. Press **`Ctrl+V`** anywhere in the document to paste screenshots directly from your clipboard, resize them (`50%`, `75%`, `100%`), or click to zoom.
4. Click **Export PDF** to download a clean, print-ready PDF (paper light or dark theme, A4 or Letter).

### 4. Study with Memory Mode (Active Recall)
Click **Memory** in the top bar to blur labels deeper than `L1+`, `L2+`, or `L3+`. Click any blurred node (or press **`Space`**) to reveal it and test your recall.

### 5. Save & Export Your Maps
- Your maps are saved automatically in your browser. Click the **map name dropdown** in the top bar to create, rename, duplicate, pin, or back up maps as JSON.
- Click **Export** in the top bar to download **Interactive HTML**, **PNG (2x)**, **SVG**, **Markdown**, **Mermaid**, **Obsidian Canvas**, or **JSON**.

---

## Power User & Developer Guide

### Scan Any Local Codebase (`Scan Repo`)
1. Click **Scan Repo** in the top bar.
2. Click **Browse** (or paste a local folder path) and choose a style:
   - **Architecture Layers**: Groups files into Entrypoints, UI, Core Logic, Data/Config, and Tests with real import arrows.
   - **Dependency Tree**: Preserves your exact folder structure with exported symbols, `[hub]` badges for high fan-in files, and import edges.
3. Use **Insights** in the top bar to inspect central hub nodes and highlight shortest paths between any two modules.

### Link a Disk Folder, Scaffold Trees & Open With Your Apps
Inside the right **Inspector** panel under **Open With**:
1. Click **Link Folder** (or **Auto** to match an existing project directory on your machine).
2. **Open With Any Installed or Custom App**:
   - Click the **▾** dropdown next to the primary **Open … in \<App\>** button to pick any detected editor, note app, terminal, or file manager on your machine (**VS Code**, **VS Code Insiders**, **VSCodium**, **Cursor**, **Windsurf**, **Trae**, **Zed**, **Antigravity**, **Sublime Text**, **Notepad++**, **PyCharm**, **WebStorm**, **IntelliJ IDEA**, **GoLand**, **Rider**, **CLion**, **PhpStorm**, **Android Studio**, **Obsidian**, **Windows Terminal / PowerShell**, **File Explorer**, **Default App**).
   - Click **Browse Other App on Computer...** to add any custom executable or shortcut.
   - Your chosen app and **Context** preference (**Selected Node** vs **Project Root**) are remembered automatically. When opening a file in a workspace IDE, Masar passes both the project root and the file path so your editor opens the full workspace and focuses the file; virtual nodes fall back cleanly to the nearest existing folder on disk.
3. **Real Disk Sync**:
   - Check **Also create real folder/file on disk** when adding child nodes, or click **Create File / Folder on Disk** on a virtual node.
   - Click **Build Full Tree to Disk** to materialize an entire planned mindmap (folders, files, saved drafts, and pasted screenshots) onto disk without overwriting existing non-empty files.

### CLI Usage
Build the CLI bundle once with `npm run build:cli`, then convert files or analyze repositories from any terminal:

```bash
# Convert an outline or tree file to a standalone interactive HTML graph
node dist-cli/cli.mjs path/to/notes.txt --to html --layout mindmap

# Export to Obsidian Canvas (.canvas), Mermaid (.mmd), Markdown (.md), SVG, or JSON
node dist-cli/cli.mjs path/to/notes.md --to canvas --out vault-map.canvas
node dist-cli/cli.mjs path/to/notes.md --to mermaid --out diagram.mmd

# Analyze a local codebase (architecture layers or dependency tree)
node dist-cli/cli.mjs --repo ./my-project --view architecture --to html
node dist-cli/cli.mjs --repo ./my-project --view codebase --to svg
```

---

## Input Syntax Cheat Sheet

All metadata tokens work across **ASCII trees** (`├──`, `└──`), **Markdown** (`#`, `-`), and **Indented text**:

| Token | Purpose | Example |
| :--- | :--- | :--- |
| `name/` | Marks a folder node | `src/` |
| `file.ext` | Marks a typed file node | `schema.sql` |
| `:: note` / `# note` | Inline subtitle under the node | `core-engine/ # Main repo` |
| `-> Target` / `[[Target]]` | Dashed cross-link arrow | `worktree/ # Git -> core-engine` |
| `@tag` | Searchable node tag | `API Gateway @core` |
| `[badge]` | Highlight pill badge | `Auth [v2]` |
| `!color` | Overrides branch color (`cyan`, `violet`, `rose`, `emerald`, `amber`, `indigo`, `teal`, `orange`) | `Backend !violet` |
| `- [ ]` / `- [x]` | Task checklist item | `- [x] Connection pooling` |

---

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `Ctrl+K` / `/` | Quick search & jump to node |
| `Tab` | Add child node to selected node |
| `Enter` | Add sibling node |
| `Alt+Up` / `Alt+Down` | Reorder node among siblings |
| `Alt+Left` / `Alt+Right` | Promote / demote node in hierarchy |
| `Ctrl+D` | Duplicate selected subtree |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `Delete` / `Backspace` | Delete selected node (with confirmation) |
| `Arrow Keys` | Navigate parent, children, and siblings |
| `Space` | Collapse/expand branch (or reveal in Memory Mode) |
| `F` | Fit entire graph to viewport |

---

## Project Architecture & Development

| Module | Role |
| :--- | :--- |
| `src/parser/` | Universal AST parser & two-way text serializer (`universalParser.ts`, `graphSerializer.ts`) |
| `src/layout/` | Collision-free Mindmap/Radial/Hierarchy algorithms & `d3-force` Galaxy simulation |
| `src/analyzer/` | Local repository dependency scanner (`repoAnalyzer.ts`) & graph centrality/path insights (`graphInsights.ts`) |
| `src/exporters/` | Self-contained HTML, Obsidian JSON Canvas, Mermaid, Markdown, SVG & canonical JSON |
| `src/utils/` | File tree scaffolding (`fileScaffold.ts`) & inline-image Markdown/PDF renderer (`markdownDoc.ts`) |
| `launcher/` | Standalone silent local server & desktop window launcher (`launch_mapgraph.pyw`) |

### Verification Commands

```bash
npm run typecheck   # TypeScript check for app + CLI
npm test            # Vitest unit & 320-node layout stress tests
npm run build       # Production web bundle -> dist/
npm run build:cli   # Standalone Node CLI -> dist-cli/cli.mjs
```

---

## Contributing & License

Contributions, layout ideas, parser adapters, and bug reports are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) or open an issue / pull request on [GitHub](https://github.com/Yassine-Drira/Masar).

Released under the [MIT License](LICENSE). Copyright (c) 2026 Yassine Drira.
