# Changelog

## v1.0.0 — Initial Public Release

### Highlights
- **Universal Text-to-Graph Engine**: Two-way parsing and serialization across ASCII trees (`├──`, `└──`), Markdown (`#`, `-`, `- [x]`, `[[WikiLinks]]`), and indented outlines with deterministic node IDs (`fnv1aHash`) and mnemonic indices (`1.2.3`).
- **Four Interactive Layouts**: Zero-overlap **Mindmap**, **Radial**, and **Hierarchy** layouts plus tunable **Galaxy Physics** (`d3-force` + quadtree).
- **In-App Live Doc Editor & PDF Export**: Live block editor, Reading view, Source view, `Ctrl+V` inline screenshot pasting, and print-ready PDF export.
- **Active Recall (Memory Mode)**: Depth-gated label blurring (`L1+`, `L2+`, `L3+`) with click/`Space` reveal.
- **Local Repository Analyzer (`Scan Repo`) & Graph Insights**: Static import/symbol scanning (`Architecture Layers` and `Dependency Tree` modes), `[hub]` detection, and shortest-path spotlighting.
- **Dynamic Disk Sync & User-Preferred Open With**: Link local folders, scaffold full planned trees to disk, and open files/folders in any detected or custom user-selected IDE, editor, Obsidian, Terminal, or File Explorer with workspace + file context and persisted user preferences.
- **Multi-Format Exports & Standalone CLI**: Interactive HTML, Obsidian Canvas (`.canvas`), Mermaid (`.mmd`), Markdown (`.md`), SVG, 2x PNG, canonical JSON, plus `dist-cli/cli.mjs` and the standalone Windows desktop launcher (`launcher/launch_mapgraph.pyw`).
