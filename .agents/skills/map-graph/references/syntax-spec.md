# MapGraph Universal Syntax Specification (UMAP)

Reference specification aligned with `src/parser/universalParser.ts`.

## Format Auto-Detection Order

When `format === 'auto'`, the parser inspects the first 80 non-empty lines:
1. Contains `├──`, `└──`, `+--`, `\--`, `|--`, or box-drawing `│` -> **`ascii-tree`**
2. Contains Markdown headings (`^#{1,6}\s+`) -> **`markdown`**
3. Otherwise -> **`indented`** (supports `- `, `* `, `+ `, `1. `, `- [ ] `, `- [x] `, or plain indented lines)

## Metadata Extraction Pipeline (Applied per Node)

1. **Inline Note**: `(.*?)\s+(?:#|::)\s+(.+)$`
   - Example: `core-engine/ # Main repo` -> label `core-engine`, kind `folder`, note `Main repo`
   - Example: `API Gateway :: Routes traffic` -> label `API Gateway`, note `Routes traffic`
2. **Root Parenthetical Note**: `^([^/]+\/)\s+\((.+)\)$`
   - Example: `Workspace/ (Modular Root: 01..05)` -> label `Workspace`, note `Modular Root: 01..05`
3. **WikiLinks**: `\[\[Target\]\]` or `\[\[Target\|Edge Label\]\]`
   - Extracted from both label and note; creates a semantic cross-link.
4. **Arrow Cross-Links**:
   - Inside note: `Git worktree -> core-engine` -> edge label `Git worktree`, target `core-engine`
   - Inside label: `Service A -> Service B` -> edge label `links to`, target `Service B`
5. **Color Override**: `!(cyan|violet|rose|emerald|amber|indigo|teal|orange)`
   - Overrides the node's `branchColor` (and its descendants unless overridden again).
6. **Tags & Badges**: `@tag_name` -> `tags[]`, `[badge text]` -> `badges[]`.
7. **Node Kind Classification**:
   - `depth === 0` -> `root`
   - `- [ ]` / `- [x]` -> `task`
   - Trailing `/` -> `folder` (trailing `/` stripped from `label`, rendered visually as `/`)
   - Extension `\.[a-zA-Z0-9]{1,8}$` -> `file` (stores `extension`)
   - Everything else -> `topic`

## Deterministic IDs & Branch Colors

- **Node ID**: `n_<fnv1a(path.join('/'))>_<slug(label)>` (with `_1`, `_2` suffix only on duplicate sibling paths).
- **Default Depth-1 Palette Cycle**:
  `0: cyan`, `1: violet`, `2: rose`, `3: emerald`, `4: amber`, `5: indigo`, `6: teal`, `7: orange`.
- **Cross-Link Resolution**: Exact case-insensitive label match first, then path-suffix match.
