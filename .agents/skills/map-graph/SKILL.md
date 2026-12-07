---
name: map-graph
description: >-
  Transform any raw text, notes, codebase tree, documentation, or conversation
  context into valid, deterministic MapGraph Studio input syntax (ASCII tree,
  Markdown outline, or indented DSL), and optionally validate or export it to
  interactive HTML, Obsidian Canvas, Mermaid, SVG, or JSON via the MapGraph CLI.
  Use whenever the user asks to "map graph", "convert to mapgraph", "visualize
  as a graph/mindmap", or structure context for MapGraph Studio.
---

# Map Graph Skill

Converts any unstructured text, codebase context, or hierarchical idea into clean, deterministic input for **MapGraph Studio**.

## 1. Choose the Target Format

Select the single most natural format for the source material:

| Source Type | Best Format | Why |
| :--- | :--- | :--- |
| Filesystem, repo structure, folder inventories | **ASCII Tree** (`├──`, `└──`, `│`) | Preserves `/` folders, `.ext` files, and `#` repo notes |
| Study notes, docs, Notion/Obsidian context, plans | **Markdown** (`#`, `##`, `-`, `- [x]`) | Supports headings, checklists, `::` notes, and `[[WikiLinks]]` |
| Quick concepts, roadmaps, mindmaps, cheat-sheets | **Indented DSL** (2-space indent) | Minimal noise, fast to scan and edit |

Do **not** mix ASCII box-drawing characters with Markdown `#` headings in the same file.

## 2. Deterministic Authoring Rules

Follow these exact rules so `universalParser.ts` parses every node, note, and link with zero ambiguity:

1. **Single Root Anchor**: Start with one clear Depth-0 root (`Project/` or `# Title`). Multiple `#` H1 lines trigger an auto-generated `Knowledge Map` wrapper root.
2. **Chunk for Memorization**: Group Depth-1 into **3–7 distinct pillars** (each automatically receives a distinct color family: `cyan`, `violet`, `rose`, `emerald`, `amber`, `indigo`, `teal`, `orange`).
3. **Concise Labels**: Keep node titles short (2–5 words). Put explanations in inline notes.
4. **Strict Syntax Tokens**:
   - **Notes**: Append ` :: note text` (universal, safest in Markdown) or ` # note text` (after at least one space; works in ASCII/Indented).
   - **Cross-Links**: Add `-> ExactTargetLabel` inside a note or at the end of a line (e.g., `# Git worktree -> core-engine`), or use `[[ExactTargetLabel]]` / `[[Target|Edge Label]]`.
   - **Folders & Files**: End folders with `/` (`src/`), keep extensions on files (`cli.ts`).
   - **Tasks**: Use `- [ ] todo` and `- [x] done` in Markdown or Indented mode.
   - **Tags & Badges**: Add `@tag` (`@core`, `@exam`) and `[badge]` (`[v2]`, `[WIP]`).
   - **Color Override**: Add `!cyan`, `!violet`, `!rose`, `!emerald`, `!amber`, `!indigo`, `!teal`, or `!orange` on any branch to pin its color deterministically.
5. **No Orphan Indentation Jumps**: Always increase depth by `+1` per child level. Never put `#` at column 0 in ASCII/Indented mode for comments (leading `#` triggers Markdown detection).

For full grammar edge cases and palette details, read [syntax-spec.md](./references/syntax-spec.md).
For before/after conversion templates, read [examples.md](./examples/examples.md).

## 3. Output & Validation Workflow

1. **Transform** the user's text or context into the chosen format, ensuring:
   - Unique, clear labels for any node referenced by `-> Target` or `[[Target]]`.
   - Clean, balanced depth (typically 3–5 levels).
2. **Validate with the MapGraph CLI** (whenever writing a file or verifying cross-links):
   ```bash
   node dist-cli/cli.mjs "<input-file>" --to json --out "<temp.json>"
   ```
   Confirm:
   - `[MapGraph] Converted <N> nodes (<K> cross-links, format=...)` prints with expected counts.
   - All intended cross-links resolved (`crossLinks` count matches expected links; check `diagnostics` if unsure).
3. **Optional Visual Export** (if the user wants a ready-to-open graph or Obsidian/Notion export):
   - `--to html` (interactive pan/zoom HTML)
   - `--to canvas` (Obsidian `.canvas`)
   - `--to mermaid` (Notion/GitHub `.mmd`)
   - `--to svg` / `--to md`
   - `--layout mindmap | radial | hierarchy`
4. **Deliver**: Return the formatted MapGraph text in a fenced code block (ready to paste into MapGraph Studio's **Source Text** tab) and/or link any generated `.txt`, `.html`, or `.canvas` files.
