import {
  CrossLink,
  InputFormat,
  MapGraph,
  MapNode,
  NodeKind,
  PaletteColorKey,
  ParseDiagnostic,
  UnresolvedLink,
} from '../types/graph';

export const PALETTE_ORDER: PaletteColorKey[] = [
  'cyan',
  'violet',
  'rose',
  'emerald',
  'amber',
  'indigo',
  'teal',
  'orange',
];

const VALID_COLORS = new Set<string>(PALETTE_ORDER);

/**
 * Deterministic 32-bit FNV-1a hash for stable node and edge IDs.
 */
export function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function slugify(text: string): string {
  const ascii = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return ascii || 'node';
}

interface RawParsedLine {
  lineNumber: number;
  depth: number;
  rawText: string;
  isHeading?: boolean;
  headingLevel?: number;
  checked?: boolean;
  isTask?: boolean;
}

interface ExtractedMeta {
  label: string;
  kind: NodeKind;
  extension?: string;
  note?: string;
  tags: string[];
  badges: string[];
  colorOverride?: PaletteColorKey;
  linkTargets: Array<{ target: string; label: string }>;
}

const ASCII_BRANCH_RE = /^([│|\s]*?)(?:├──|└──|\+--|\\--|\|--)\s*(.+)$/;
const ASCII_SPINE_ONLY_RE = /^[│|\s]+$/;
const MD_HEADING_RE = /^(#{1,6})\s+(.+)$/;
const LIST_ITEM_RE = /^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.+)$/;

export function detectInputFormat(text: string): Exclude<InputFormat, 'auto'> {
  const clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return 'indented';

  let asciiCount = 0;
  let headingCount = 0;
  let listCount = 0;

  for (const line of lines.slice(0, 80)) {
    if (ASCII_BRANCH_RE.test(line) || /[├└│]/.test(line)) {
      asciiCount++;
    } else if (MD_HEADING_RE.test(line.trimStart())) {
      headingCount++;
    } else if (LIST_ITEM_RE.test(line)) {
      listCount++;
    }
  }

  if (asciiCount >= 1) return 'ascii-tree';
  if (headingCount >= 1) return 'markdown';
  if (listCount >= 1) return 'indented';
  return 'indented';
}

function computeGcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function parseAsciiTreeLines(lines: string[]): RawParsedLine[] {
  const result: RawParsedLine[] = [];
  const rawItems: Array<{ lineNumber: number; prefixLen: number; text: string; isRootCandidate: boolean }> = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx];
    if (!raw.trim()) continue;
    if (ASCII_SPINE_ONLY_RE.test(raw)) continue;

    const match = raw.match(ASCII_BRANCH_RE);
    if (match) {
      const prefix = match[1];
      const text = match[2].trim();
      rawItems.push({
        lineNumber: idx + 1,
        prefixLen: prefix.length,
        text,
        isRootCandidate: false,
      });
    } else {
      const leadingSpaces = raw.length - raw.trimStart().length;
      rawItems.push({
        lineNumber: idx + 1,
        prefixLen: leadingSpaces,
        text: raw.trim(),
        isRootCandidate: leadingSpaces === 0 && result.length === 0 && rawItems.length === 0,
      });
    }
  }

  // Determine deterministic indent unit from non-zero prefix lengths
  const nonZeroPrefixes = rawItems
    .filter((item) => !item.isRootCandidate && item.prefixLen > 0)
    .map((item) => item.prefixLen);

  let indentUnit = 4;
  if (nonZeroPrefixes.length > 0) {
    indentUnit = nonZeroPrefixes.reduce((acc, val) => computeGcd(acc, val), nonZeroPrefixes[0]);
    if (indentUnit < 2) indentUnit = 4;
  }

  const hasExplicitRoot = rawItems.length > 0 && rawItems[0].isRootCandidate;

  for (const item of rawItems) {
    let depth: number;
    if (item.isRootCandidate) {
      depth = 0;
    } else {
      const level = Math.round(item.prefixLen / indentUnit);
      depth = hasExplicitRoot ? level + 1 : level;
    }
    result.push({
      lineNumber: item.lineNumber,
      depth,
      rawText: item.text,
    });
  }

  return result;
}

function parseIndentedLines(lines: string[]): RawParsedLine[] {
  const rawItems: Array<{
    lineNumber: number;
    indent: number;
    text: string;
    checked?: boolean;
    isTask?: boolean;
  }> = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (!line.trim()) continue;

    // Normalize tabs to 2 spaces for consistent indent calculation
    const normalized = line.replace(/^\t+/, (tabs) => '  '.repeat(tabs.length));
    const listMatch = normalized.match(LIST_ITEM_RE);

    if (listMatch) {
      const indent = listMatch[1].length;
      const checkbox = listMatch[2];
      const text = listMatch[3].trim();
      rawItems.push({
        lineNumber: idx + 1,
        indent,
        text,
        isTask: checkbox !== undefined,
        checked: checkbox !== undefined ? checkbox.toLowerCase() === 'x' : undefined,
      });
    } else {
      const indent = normalized.length - normalized.trimStart().length;
      rawItems.push({
        lineNumber: idx + 1,
        indent,
        text: normalized.trim(),
      });
    }
  }

  // Map raw indent values deterministically using stack of seen indents
  const indentLevels: number[] = [];
  const result: RawParsedLine[] = [];

  for (const item of rawItems) {
    while (indentLevels.length > 0 && indentLevels[indentLevels.length - 1] > item.indent) {
      indentLevels.pop();
    }
    if (indentLevels.length === 0 || indentLevels[indentLevels.length - 1] < item.indent) {
      indentLevels.push(item.indent);
    }
    result.push({
      lineNumber: item.lineNumber,
      depth: indentLevels.length - 1,
      rawText: item.text,
      checked: item.checked,
      isTask: item.isTask,
    });
  }

  return result;
}

function parseMarkdownLines(lines: string[]): RawParsedLine[] {
  const result: RawParsedLine[] = [];
  let currentHeadingDepth = -1;
  const listIndentStack: number[] = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (!line.trim()) continue;

    const headingMatch = line.trimStart().match(MD_HEADING_RE);
    if (headingMatch) {
      const level = headingMatch[1].length - 1; // # => 0, ## => 1
      currentHeadingDepth = level;
      listIndentStack.length = 0;
      result.push({
        lineNumber: idx + 1,
        depth: level,
        rawText: headingMatch[2].trim(),
        isHeading: true,
        headingLevel: level,
      });
      continue;
    }

    const normalized = line.replace(/^\t+/, (tabs) => '  '.repeat(tabs.length));
    const listMatch = normalized.match(LIST_ITEM_RE);
    if (listMatch) {
      const indent = listMatch[1].length;
      while (listIndentStack.length > 0 && listIndentStack[listIndentStack.length - 1] > indent) {
        listIndentStack.pop();
      }
      if (listIndentStack.length === 0 || listIndentStack[listIndentStack.length - 1] < indent) {
        listIndentStack.push(indent);
      }
      const depth = currentHeadingDepth + listIndentStack.length;
      const checkbox = listMatch[2];
      result.push({
        lineNumber: idx + 1,
        depth: Math.max(0, depth),
        rawText: listMatch[3].trim(),
        isTask: checkbox !== undefined,
        checked: checkbox !== undefined ? checkbox.toLowerCase() === 'x' : undefined,
      });
      continue;
    }

    // Plain line inside a markdown section becomes a note/child item
    const depth = currentHeadingDepth >= 0 ? currentHeadingDepth + 1 : 0;
    result.push({
      lineNumber: idx + 1,
      depth,
      rawText: line.trim(),
    });
  }

  return result;
}

/**
 * Extracts clean label, kind, extension, inline comments (# or ::),
 * tags (@tag), badges ([badge]), color overrides (!cyan), and cross-links (-> Target or [[WikiLink]]).
 */
function extractMetadata(
  rawText: string,
  depth: number,
  isTask?: boolean
): ExtractedMeta {
  let text = rawText.trim();
  let note: string | undefined;
  const tags: string[] = [];
  const badges: string[] = [];
  let colorOverride: PaletteColorKey | undefined;
  const linkTargets: Array<{ target: string; label: string }> = [];

  // 1. Extract inline comment: `# note` (preceded by whitespace) or `:: note`
  const commentMatch = text.match(/^(.*?)\s+(?:#|::)\s+(.+)$/);
  if (commentMatch) {
    text = commentMatch[1].trim();
    note = commentMatch[2].trim();
  }

  // 2. Extract parenthetical note immediately after folder slash, e.g. `Desktop/ (Single-Column Root: ...)`
  const folderParenMatch = text.match(/^([^/]+\/)\s+\((.+)\)$/);
  if (folderParenMatch) {
    text = folderParenMatch[1].trim();
    note = note ? `${folderParenMatch[2].trim()} • ${note}` : folderParenMatch[2].trim();
  }

  // 3. Extract `-> Target` from note first so `-> TargetA [[TargetB]]` keeps primary arrow target & wiki extras distinct
  if (note) {
    const arrowInNote = note.match(/^(.*?)\s*->\s*([^\[\]]+?)(?=\s*\[\[|$)/);
    if (arrowInNote) {
      const prefixParts = arrowInNote[1].split('·').map((s) => s.trim()).filter(Boolean);
      const linkLabel = prefixParts.length > 0 ? prefixParts[prefixParts.length - 1] : 'links to';
      const target = arrowInNote[2].trim();
      if (target) {
        linkTargets.push({ target, label: linkLabel });
      }
      // Extract and strip trailing [[Target]] tokens appended after `->` so repeated serializations remain clean
      note = note.replace(/(?:\s+\[\[[^\]|]+(?:\|[^\]]+)?\]\])+\s*$/, (m) => {
        m.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_wm, wt: string, wa?: string) => {
          linkTargets.push({ target: wt.trim(), label: wa?.trim() || 'links to' });
          return '';
        });
        return '';
      });
    }
  }

  // 4. Extract WikiLinks [[Target]] or [[Target|Label]] from text or remaining note
  const wikiRe = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
  text = text.replace(wikiRe, (_m, target: string, alias?: string) => {
    const cleanTarget = target.trim();
    linkTargets.push({ target: cleanTarget, label: alias?.trim() || 'links to' });
    return alias ? alias.trim() : cleanTarget;
  });
  if (note) {
    note = note.replace(wikiRe, (_m, target: string, alias?: string) => {
      const cleanTarget = target.trim();
      linkTargets.push({ target: cleanTarget, label: alias?.trim() || 'links to' });
      return alias ? alias.trim() : cleanTarget;
    });
  }

  // 5. Extract `-> Target` directly from label if present
  const arrowInText = text.match(/^(.*?)\s+->\s+(.+)$/);
  if (arrowInText) {
    text = arrowInText[1].trim();
    const target = arrowInText[2].trim();
    if (target) {
      linkTargets.push({ target, label: 'links to' });
    }
  }

  // 6. Extract `!color` directives
  text = text.replace(/(?:^|\s)!([a-zA-Z]+)/g, (full, color: string) => {
    const lower = color.toLowerCase();
    if (VALID_COLORS.has(lower)) {
      colorOverride = lower as PaletteColorKey;
      return '';
    }
    return full;
  });

  // 7. Extract `@tag` tokens
  text = text.replace(/(?:^|\s)@([a-zA-Z0-9_-]+)/g, (_full, tag: string) => {
    tags.push(tag);
    return '';
  });

  // 8. Extract `[badge]` tokens
  text = text.replace(/(?:^|\s)\[([^\]]+)\]/g, (_full, badge: string) => {
    badges.push(badge.trim());
    return '';
  });

  // Also detect well-known semantic notes as badges for instant visual scannability
  if (note) {
    if (/git worktree/i.test(note) && !badges.includes('worktree')) {
      badges.push('worktree');
    } else if (/main repo/i.test(note) && !badges.includes('main repo')) {
      badges.push('main repo');
    } else if (/obsidian vault/i.test(note) && !badges.includes('Obsidian')) {
      badges.push('Obsidian');
    }
  }

  text = text.trim();

  // 9. Determine NodeKind and clean label
  let kind: NodeKind = 'topic';
  let extension: string | undefined;
  let cleanLabel = text;

  if (depth === 0) {
    kind = 'root';
    if (cleanLabel.endsWith('/')) {
      cleanLabel = cleanLabel.slice(0, -1);
    }
  } else if (isTask) {
    kind = 'task';
  } else if (cleanLabel.endsWith('/')) {
    kind = 'folder';
    cleanLabel = cleanLabel.slice(0, -1);
  } else {
    // Check if it looks like a filename with extension
    const extMatch = cleanLabel.match(/^.+\.([a-zA-Z0-9]{1,8})$/);
    if (extMatch) {
      kind = 'file';
      extension = extMatch[1].toLowerCase();
    } else if (linkTargets.length > 0 && text === '') {
      kind = 'link';
    }
  }

  return {
    label: cleanLabel || rawText,
    kind,
    extension,
    note,
    tags,
    badges,
    colorOverride,
    linkTargets,
  };
}

export function parseTextToGraph(
  inputText: string,
  format: InputFormat = 'auto'
): MapGraph {
  const cleanInput = inputText.replace(/^\uFEFF/, '');
  const diagnostics: ParseDiagnostic[] = [];
  const lines = cleanInput.split(/\r?\n/);
  const resolvedFormat = format === 'auto' ? detectInputFormat(cleanInput) : format;

  let parsedLines: RawParsedLine[];
  if (resolvedFormat === 'ascii-tree') {
    parsedLines = parseAsciiTreeLines(lines);
  } else if (resolvedFormat === 'markdown') {
    parsedLines = parseMarkdownLines(lines);
  } else {
    parsedLines = parseIndentedLines(lines);
  }

  // Handle empty input gracefully
  if (parsedLines.length === 0) {
    const emptyId = `n_${fnv1aHash('root')}_empty`;
    return {
      rootIds: [emptyId],
      nodes: {
        [emptyId]: {
          id: emptyId,
          label: 'Empty Map',
          rawLabel: 'Empty Map',
          kind: 'root',
          tags: [],
          badges: [],
          branchColor: 'cyan',
          depth: 0,
          order: 0,
          mnemonicIndex: '0',
          parentId: null,
          childrenIds: [],
          path: ['Empty Map'],
          lineNumber: 1,
        },
      },
      orderedNodeIds: [emptyId],
      subtreeCounts: { [emptyId]: 0 },
      crossLinks: [],
      unresolvedLinks: [],
      detectedFormat: resolvedFormat,
      stats: {
        totalNodes: 1,
        maxDepth: 0,
        folderCount: 0,
        fileCount: 0,
        topicCount: 0,
        crossLinkCount: 0,
      },
      diagnostics: [{ line: 1, message: 'No nodes parsed from input text.', severity: 'info' }],
    };
  }

  // Normalize depths so minimum depth starts at 0 and depth jumps are clamped to +1
  let minDepth = Infinity;
  for (const l of parsedLines) {
    if (l.depth < minDepth) minDepth = l.depth;
  }
  const nodes: Record<string, MapNode> = {};
  const rootIds: string[] = [];
  const orderedNodeIds: string[] = [];
  const pendingLinks: Array<{ sourceId: string; target: string; label: string }> = [];

  // Stack holds ancestor node IDs indexed by normalized depth
  const stack: Array<{ id: string; depth: number }> = [];
  const idCounts = new Map<string, number>();
  const siblingNamesByParent = new Map<string, Set<string>>();

  for (const item of parsedLines) {
    const rawNormalizedDepth = item.depth - minDepth;

    // Pop stack until top has depth < rawNormalizedDepth
    while (stack.length > 0 && stack[stack.length - 1].depth >= rawNormalizedDepth) {
      stack.pop();
    }

    const parentEntry = stack.length > 0 ? stack[stack.length - 1] : null;
    const parentNode = parentEntry ? nodes[parentEntry.id] : null;
    const depth = parentNode ? parentNode.depth + 1 : 0;

    if (rawNormalizedDepth > depth && parentNode) {
      diagnostics.push({
        line: item.lineNumber,
        message: `Indentation jump normalized at "${item.rawText.slice(0, 32)}"`,
        severity: 'info',
      });
    }

    const meta = extractMetadata(item.rawText, depth, item.isTask);
    const parentBucketKey = parentNode ? parentNode.id : '__root__';
    let siblingSet = siblingNamesByParent.get(parentBucketKey);
    if (!siblingSet) {
      siblingSet = new Set<string>();
      siblingNamesByParent.set(parentBucketKey, siblingSet);
    }
    const normSiblingKey = meta.label.replace(/\s+/g, ' ').trim().toLowerCase();
    if (normSiblingKey && siblingSet.has(normSiblingKey)) {
      diagnostics.push({
        line: item.lineNumber,
        message: `Duplicate sibling "${meta.label}" in "${parentNode ? parentNode.label : 'Root'}"`,
        severity: 'warning',
      });
    }
    siblingSet.add(normSiblingKey);
    const path = parentNode ? [...parentNode.path, meta.label] : [meta.label];
    const pathKey = path.join('/');
    const baseId = `n_${fnv1aHash(pathKey)}_${slugify(meta.label)}`;
    const seenCount = idCounts.get(baseId) ?? 0;
    idCounts.set(baseId, seenCount + 1);
    const id = seenCount === 0 ? baseId : `${baseId}_${seenCount}`;

    const order = parentNode ? parentNode.childrenIds.length : rootIds.length;
    const mnemonicIndex = parentNode
      ? parentNode.depth === 0
        ? String(order + 1)
        : `${parentNode.mnemonicIndex}.${order + 1}`
      : rootIds.length === 0
        ? '0'
        : String(rootIds.length);

    // Deterministic branch color assignment:
    // - explicit !color overrides
    // - depth 0 uses 'cyan'
    // - depth 1 cycles cleanly through PALETTE_ORDER based on sibling order
    // - depth >= 2 inherits parent's branchColor
    let branchColor: PaletteColorKey = 'cyan';
    if (meta.colorOverride) {
      branchColor = meta.colorOverride;
    } else if (depth === 0) {
      branchColor = 'cyan';
    } else if (depth === 1) {
      branchColor = PALETTE_ORDER[order % PALETTE_ORDER.length];
    } else if (parentNode) {
      branchColor = parentNode.branchColor;
    }

    const node: MapNode = {
      id,
      label: meta.label,
      rawLabel: item.rawText,
      kind: meta.kind,
      extension: meta.extension,
      note: meta.note,
      tags: meta.tags,
      badges: meta.badges,
      colorOverride: meta.colorOverride,
      branchColor,
      depth,
      order,
      mnemonicIndex,
      parentId: parentNode ? parentNode.id : null,
      childrenIds: [],
      path,
      lineNumber: item.lineNumber,
      checked: item.checked,
    };

    nodes[id] = node;
    orderedNodeIds.push(id);

    if (parentNode) {
      parentNode.childrenIds.push(id);
    } else {
      rootIds.push(id);
    }

    for (const link of meta.linkTargets) {
      pendingLinks.push({ sourceId: id, target: link.target, label: link.label });
    }

    stack.push({ id, depth: rawNormalizedDepth });
  }

  // If multiple top-level roots exist (e.g. Markdown with several # H1s), wrap in a deterministic virtual root
  // only if there are > 1 roots, so layouts always have a single clear anchor!
  let finalRootIds = rootIds;
  if (rootIds.length > 1) {
    const virtualId = `n_${fnv1aHash('virtual-root:' + rootIds.join(','))}_root`;
    const virtualRoot: MapNode = {
      id: virtualId,
      label: 'Knowledge Map',
      rawLabel: 'Knowledge Map',
      kind: 'root',
      tags: [],
      badges: ['root'],
      branchColor: 'cyan',
      depth: 0,
      order: 0,
      mnemonicIndex: '0',
      parentId: null,
      childrenIds: [...rootIds],
      path: ['Knowledge Map'],
      lineNumber: 1,
    };

    // Shift depths and reassign top-level branch colors deterministically
    const shiftSubtree = (nodeId: string, newDepth: number, branchColor: PaletteColorKey, idxPrefix: string) => {
      const n = nodes[nodeId];
      n.depth = newDepth;
      n.mnemonicIndex = idxPrefix;
      n.branchColor = n.colorOverride ?? branchColor;
      n.path = ['Knowledge Map', ...n.path];
      n.childrenIds.forEach((cid, i) => shiftSubtree(cid, newDepth + 1, n.branchColor, `${idxPrefix}.${i + 1}`));
    };

    rootIds.forEach((rid, idx) => {
      nodes[rid].parentId = virtualId;
      nodes[rid].order = idx;
      const color = nodes[rid].colorOverride ?? PALETTE_ORDER[idx % PALETTE_ORDER.length];
      shiftSubtree(rid, 1, color, String(idx + 1));
    });

    nodes[virtualId] = virtualRoot;
    orderedNodeIds.unshift(virtualId);
    finalRootIds = [virtualId];
  }

  // Resolve cross-links deterministically by exact label, case-insensitive label, or 2-segment path suffix (O(1) indexed)
  const labelIndex = new Map<string, string[]>();
  const suffixIndex = new Map<string, string[]>();
  for (const id of orderedNodeIds) {
    const n = nodes[id];
    const key = n.label.toLowerCase();
    const list = labelIndex.get(key) ?? [];
    list.push(id);
    labelIndex.set(key, list);

    if (n.path.length >= 2) {
      const twoSeg = `${n.path[n.path.length - 2]}/${n.label}`.toLowerCase();
      const sList = suffixIndex.get(twoSeg) ?? [];
      sList.push(id);
      suffixIndex.set(twoSeg, sList);
    }
  }

  const crossLinks: CrossLink[] = [];
  const unresolvedLinks: UnresolvedLink[] = [];

  for (const pending of pendingLinks) {
    const query = pending.target.replace(/\/$/, '').trim().toLowerCase();
    let matchedId: string | undefined;

    const exact = labelIndex.get(query) ?? suffixIndex.get(query);
    if (exact && exact.length > 0) {
      matchedId = exact.find((candidate) => candidate !== pending.sourceId) ?? exact[0];
    } else if (query.includes('/')) {
      for (const id of orderedNodeIds) {
        const pathStr = nodes[id].path.join('/').toLowerCase();
        if (pathStr.endsWith(query) && id !== pending.sourceId) {
          matchedId = id;
          break;
        }
      }
    }

    if (matchedId) {
      crossLinks.push({
        id: `e_${fnv1aHash(`${pending.sourceId}->${matchedId}:${pending.label}`)}`,
        sourceId: pending.sourceId,
        targetId: matchedId,
        label: pending.label,
      });
    } else {
      unresolvedLinks.push({
        sourceId: pending.sourceId,
        targetQuery: pending.target,
        label: pending.label,
      });
    }
  }

  // Precompute descendant counts in single O(N) bottom-up pass (reverse DFS order)
  const subtreeCounts: Record<string, number> = {};
  for (let i = orderedNodeIds.length - 1; i >= 0; i--) {
    const id = orderedNodeIds[i];
    let count = 0;
    for (const cid of nodes[id].childrenIds) {
      count += 1 + (subtreeCounts[cid] ?? 0);
    }
    subtreeCounts[id] = count;
  }

  // Compute deterministic statistics
  let maxDepth = 0;
  let folderCount = 0;
  let fileCount = 0;
  let topicCount = 0;

  for (const id of orderedNodeIds) {
    const n = nodes[id];
    if (n.depth > maxDepth) maxDepth = n.depth;
    if (n.kind === 'folder') folderCount++;
    else if (n.kind === 'file') fileCount++;
    else if (n.kind === 'topic' || n.kind === 'task') topicCount++;
  }

  return {
    rootIds: finalRootIds,
    nodes,
    orderedNodeIds,
    subtreeCounts,
    crossLinks,
    unresolvedLinks,
    detectedFormat: resolvedFormat,
    stats: {
      totalNodes: orderedNodeIds.length,
      maxDepth,
      folderCount,
      fileCount,
      topicCount,
      crossLinkCount: crossLinks.length,
    },
    diagnostics,
  };
}

