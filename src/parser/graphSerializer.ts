import { InputFormat, MapGraph, MapNode, NodeKind, PaletteColorKey } from '../types/graph';
import { PALETTE_ORDER } from './universalParser';

function formatNodeInlineTokens(node: MapNode, graph: MapGraph, useHashComment: boolean): string {
  const parts: string[] = [];

  let base = node.label;
  if (node.kind === 'folder' && !base.endsWith('/')) {
    base += '/';
  }
  if (node.kind === 'task') {
    base = `${node.checked ? '[x]' : '[ ]'} ${base}`;
  }
  parts.push(base);

  // Only emit !color if explicitly overridden or differs from default depth-1 cycle
  const defaultColor =
    node.depth === 0
      ? 'cyan'
      : node.depth === 1
        ? PALETTE_ORDER[node.order % PALETTE_ORDER.length]
        : node.parentId
          ? graph.nodes[node.parentId]?.branchColor
          : 'cyan';

  if (node.colorOverride || (node.depth === 1 && node.branchColor !== defaultColor)) {
    parts.push(`!${node.colorOverride ?? node.branchColor}`);
  }

  for (const tag of node.tags) {
    parts.push(`@${tag}`);
  }

  // Filter auto-derived note badges to avoid duplicating them on every round-trip
  const noteLower = (node.note ?? '').toLowerCase();
  for (const badge of node.badges) {
    if (
      (badge === 'worktree' && noteLower.includes('git worktree')) ||
      (badge === 'main repo' && noteLower.includes('main repo')) ||
      (badge === 'Obsidian' && noteLower.includes('obsidian vault'))
    ) {
      continue;
    }
    parts.push(`[${badge}]`);
  }

  // Collect cross-links not already present in note
  const outgoing = graph.crossLinks.filter((l) => l.sourceId === node.id);
  const missingLinks = outgoing.filter((l) => {
    const tgtLabel = graph.nodes[l.targetId]?.label ?? '';
    const noteLowerCheck = (node.note ?? '').toLowerCase();
    return (
      !noteLowerCheck.includes(`-> ${tgtLabel.toLowerCase()}`) &&
      !noteLowerCheck.includes(`[[${tgtLabel.toLowerCase()}]]`)
    );
  });

  const commentPrefix = useHashComment ? '#' : '::';
  const cleanNote = node.note?.replace(/\s*\r?\n\s*/g, ' · ').trim();
  if (cleanNote) {
    parts.push(`${commentPrefix} ${cleanNote}`);
  }

  if (missingLinks.length > 0) {
    const targetLabels = missingLinks
      .map((l) => graph.nodes[l.targetId]?.label)
      .filter((x): x is string => Boolean(x));
    if (targetLabels.length > 0) {
      if (cleanNote && cleanNote.includes('->')) {
        parts.push(targetLabels.map((t) => `[[${t}]]`).join(' '));
      } else {
        const first = targetLabels[0];
        const extras = targetLabels.slice(1).map((t) => `[[${t}]]`).join(' ');
        if (cleanNote) {
          parts.push(`-> ${first}${extras ? ` ${extras}` : ''}`);
        } else {
          parts.push(`${commentPrefix} links -> ${first}${extras ? ` ${extras}` : ''}`);
        }
      }
    }
  }

  return parts.join(' ');
}

export function serializeGraphToText(
  graph: MapGraph,
  targetFormat?: Exclude<InputFormat, 'auto'>
): string {
  const fmt = targetFormat ?? graph.detectedFormat;
  const lines: string[] = [];

  if (fmt === 'ascii-tree') {
    const walkAscii = (nodeId: string, prefix: string, isLast: boolean, isRoot: boolean) => {
      const node = graph.nodes[nodeId];
      if (!node) return;
      const inline = formatNodeInlineTokens(node, graph, true);
      if (isRoot) {
        lines.push(inline);
      } else {
        const connector = isLast ? '└── ' : '├── ';
        lines.push(`${prefix}${connector}${inline}`);
      }

      const childPrefix = isRoot ? '' : prefix + (isLast ? '    ' : '│   ');
      node.childrenIds.forEach((cid, idx) => {
        walkAscii(cid, childPrefix, idx === node.childrenIds.length - 1, false);
      });
    };

    for (const rid of graph.rootIds) {
      walkAscii(rid, '', true, true);
    }
    return lines.join('\n');
  }

  if (fmt === 'markdown') {
    const walkMd = (nodeId: string) => {
      const node = graph.nodes[nodeId];
      if (!node) return;
      const inline = formatNodeInlineTokens(node, graph, false);

      if (node.depth === 0) {
        lines.push(`# ${inline}`);
      } else if (node.depth === 1) {
        lines.push('', `## ${inline}`);
      } else {
        const indent = '  '.repeat(Math.max(0, node.depth - 2));
        if (node.kind === 'task') {
          lines.push(`${indent}- ${inline}`);
        } else {
          lines.push(`${indent}- ${inline}`);
        }
      }

      for (const cid of node.childrenIds) {
        walkMd(cid);
      }
    };

    for (const rid of graph.rootIds) {
      walkMd(rid);
    }
    return lines.join('\n').trim();
  }

  // Indented DSL (2-space indent)
  const walkIndented = (nodeId: string, depth: number) => {
    const node = graph.nodes[nodeId];
    if (!node) return;
    const indent = '  '.repeat(depth);
    const inline = formatNodeInlineTokens(node, graph, false);
    lines.push(`${indent}${inline}`);
    for (const cid of node.childrenIds) {
      walkIndented(cid, depth + 1);
    }
  };

  for (const rid of graph.rootIds) {
    walkIndented(rid, 0);
  }
  return lines.join('\n');
}

function cloneGraph(graph: MapGraph): MapGraph {
  const nodes: Record<string, MapNode> = {};
  for (const [id, n] of Object.entries(graph.nodes)) {
    nodes[id] = {
      ...n,
      tags: [...n.tags],
      badges: [...n.badges],
      childrenIds: [...n.childrenIds],
      path: [...n.path],
    };
  }
  return {
    ...graph,
    rootIds: [...graph.rootIds],
    nodes,
    orderedNodeIds: [...graph.orderedNodeIds],
    crossLinks: graph.crossLinks.map((l) => ({ ...l })),
    unresolvedLinks: graph.unresolvedLinks.map((l) => ({ ...l })),
    diagnostics: [...graph.diagnostics],
  };
}

export interface NodeEditPatch {
  label?: string;
  note?: string;
  kind?: NodeKind;
  checked?: boolean;
  colorOverride?: PaletteColorKey | undefined;
  tags?: string[];
  badges?: string[];
  addCrossLinkTargetId?: string;
  removeCrossLinkId?: string;
}

export function sanitizeNodeLabel(raw: string): string {
  const clean = raw
    .replace(/\s*\r?\n\s*/g, ' ')
    .replace(/\s+(?:->|::|#)\s+/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\/]+$/g, '')
    .trim();
  if (!clean || clean === '.' || clean === '..') return '';
  return clean;
}

function uniquifySiblingLabel(
  copy: MapGraph,
  parentId: string | null,
  desired: string,
  excludeId?: string,
  style: 'number' | 'copy' = 'number',
  fallback = 'New Item'
): { label: string; adjusted: boolean } {
  const siblings = parentId ? (copy.nodes[parentId]?.childrenIds ?? []) : copy.rootIds;
  const existing = new Set(
    siblings
      .filter((id) => id !== excludeId)
      .map((id) => copy.nodes[id]?.label.replace(/\s+/g, ' ').trim().toLowerCase())
      .filter((x): x is string => Boolean(x))
  );
  const base = sanitizeNodeLabel(desired) || sanitizeNodeLabel(fallback) || 'New Item';

  if (style === 'copy') {
    const first = `${base} (Copy)`;
    if (!existing.has(first.toLowerCase())) {
      return { label: first, adjusted: true };
    }
    let n = 2;
    while (existing.has(`${base} (Copy ${n})`.toLowerCase())) n++;
    return { label: `${base} (Copy ${n})`, adjusted: true };
  }

  if (!existing.has(base.toLowerCase())) {
    return { label: base, adjusted: false };
  }

  let n = 2;
  while (existing.has(`${base} ${n}`.toLowerCase())) n++;
  return { label: `${base} ${n}`, adjusted: true };
}

export function addChildNodeToText(
  graph: MapGraph,
  parentId: string,
  label: string,
  kind: NodeKind = 'topic'
): { text: string; newPath: string[]; adjusted: boolean; finalLabel: string } {
  const copy = cloneGraph(graph);
  const parent = copy.nodes[parentId];
  if (!parent) {
    return { text: serializeGraphToText(copy), newPath: [], adjusted: false, finalLabel: '' };
  }

  const newId = `temp_new_${Date.now()}_${parent.childrenIds.length}`;
  const { label: cleanLabel, adjusted } = uniquifySiblingLabel(
    copy,
    parentId,
    label || 'New Item',
    undefined,
    'number',
    'New Item'
  );
  const newPath = [...parent.path, cleanLabel];

  copy.nodes[newId] = {
    id: newId,
    label: cleanLabel,
    rawLabel: cleanLabel,
    kind,
    tags: [],
    badges: [],
    branchColor: parent.branchColor,
    depth: parent.depth + 1,
    order: parent.childrenIds.length,
    mnemonicIndex: `${parent.mnemonicIndex}.${parent.childrenIds.length + 1}`,
    parentId,
    childrenIds: [],
    path: newPath,
    lineNumber: 0,
    checked: kind === 'task' ? false : undefined,
  };
  parent.childrenIds.push(newId);

  return { text: serializeGraphToText(copy), newPath, adjusted, finalLabel: cleanLabel };
}

export function addRootNodeToText(
  graph: MapGraph,
  label: string,
  kind: NodeKind = 'topic'
): { text: string; newPath: string[]; adjusted: boolean; finalLabel: string } {
  const copy = cloneGraph(graph);
  const newId = `temp_root_${Date.now()}_${copy.rootIds.length}`;
  const { label: cleanLabel, adjusted } = uniquifySiblingLabel(
    copy,
    null,
    label || 'New Node',
    undefined,
    'number',
    'New Node'
  );
  const newPath = [cleanLabel];
  const color = PALETTE_ORDER[copy.rootIds.length % PALETTE_ORDER.length];

  copy.nodes[newId] = {
    id: newId,
    label: cleanLabel,
    rawLabel: cleanLabel,
    kind: kind === 'folder' ? 'folder' : kind === 'task' ? 'task' : 'root',
    tags: [],
    badges: [],
    branchColor: color,
    depth: 0,
    order: copy.rootIds.length,
    mnemonicIndex: String(copy.rootIds.length),
    parentId: null,
    childrenIds: [],
    path: newPath,
    lineNumber: 0,
    checked: kind === 'task' ? false : undefined,
  };
  copy.rootIds.push(newId);

  return { text: serializeGraphToText(copy), newPath, adjusted, finalLabel: cleanLabel };
}

export function attachNodeToParentInText(
  graph: MapGraph,
  nodeId: string,
  targetParentId: string | null
): { text: string; newPath: string[]; adjusted: boolean; finalLabel: string; blockedReason?: string } {
  const node = graph.nodes[nodeId];
  if (!node) {
    return { text: serializeGraphToText(graph), newPath: [], adjusted: false, finalLabel: '' };
  }
  if (nodeId === targetParentId) {
    return {
      text: serializeGraphToText(graph),
      newPath: node.path,
      adjusted: false,
      finalLabel: node.label,
      blockedReason: 'Cannot attach a node to itself.',
    };
  }
  if (targetParentId === null && node.parentId === null) {
    return {
      text: serializeGraphToText(graph),
      newPath: node.path,
      adjusted: false,
      finalLabel: node.label,
    };
  }
  if (targetParentId && !graph.nodes[targetParentId]) {
    return { text: serializeGraphToText(graph), newPath: node.path, adjusted: false, finalLabel: node.label };
  }

  // Prevent attaching an ancestor under its own descendant (would create a cycle)
  if (targetParentId) {
    let cursor: string | null = targetParentId;
    while (cursor) {
      if (cursor === nodeId) {
        return {
          text: serializeGraphToText(graph),
          newPath: node.path,
          adjusted: false,
          finalLabel: node.label,
          blockedReason: 'Cannot attach a parent folder inside its own descendant.',
        };
      }
      cursor = graph.nodes[cursor]?.parentId ?? null;
    }
  }

  const copy = cloneGraph(graph);
  const moved = copy.nodes[nodeId];
  if (!moved) {
    return { text: serializeGraphToText(copy), newPath: node.path, adjusted: false, finalLabel: node.label };
  }

  // Detach from old parent or rootIds
  if (moved.parentId && copy.nodes[moved.parentId]) {
    copy.nodes[moved.parentId].childrenIds = copy.nodes[moved.parentId].childrenIds.filter(
      (id) => id !== nodeId
    );
  } else {
    if (copy.rootIds.length <= 1 && targetParentId !== null) {
      return {
        text: serializeGraphToText(copy),
        newPath: node.path,
        adjusted: false,
        finalLabel: node.label,
        blockedReason: 'Cannot attach the only remaining root inside its child tree.',
      };
    }
    copy.rootIds = copy.rootIds.filter((id) => id !== nodeId);
  }

  const { label: safeLabel, adjusted } = uniquifySiblingLabel(
    copy,
    targetParentId,
    moved.label,
    nodeId,
    'number',
    moved.label
  );
  moved.label = safeLabel;
  moved.parentId = targetParentId;

  if (targetParentId === null) {
    moved.depth = 0;
    copy.rootIds.push(nodeId);
    return {
      text: serializeGraphToText(copy),
      newPath: [safeLabel],
      adjusted,
      finalLabel: safeLabel,
    };
  }

  const newParent = copy.nodes[targetParentId];
  newParent.childrenIds.push(nodeId);
  if (moved.kind === 'root') moved.kind = moved.childrenIds.length > 0 ? 'folder' : 'topic';

  return {
    text: serializeGraphToText(copy),
    newPath: [...newParent.path, safeLabel],
    adjusted,
    finalLabel: safeLabel,
  };
}

export function addSiblingNodeToText(
  graph: MapGraph,
  siblingId: string,
  label: string,
  kind: NodeKind = 'topic'
): { text: string; newPath: string[]; adjusted: boolean; finalLabel: string } {
  const node = graph.nodes[siblingId];
  if (!node || !node.parentId) {
    return addRootNodeToText(graph, label || 'New Node', kind);
  }
  const copy = cloneGraph(graph);
  const parent = copy.nodes[node.parentId];
  if (!parent) {
    return { text: serializeGraphToText(copy), newPath: [], adjusted: false, finalLabel: '' };
  }

  const newId = `temp_sib_${Date.now()}_${parent.childrenIds.length}`;
  const { label: cleanLabel, adjusted } = uniquifySiblingLabel(
    copy,
    parent.id,
    label || 'New Item',
    undefined,
    'number',
    'New Item'
  );
  const newPath = [...parent.path, cleanLabel];

  copy.nodes[newId] = {
    id: newId,
    label: cleanLabel,
    rawLabel: cleanLabel,
    kind,
    tags: [],
    badges: [],
    branchColor: parent.branchColor,
    depth: parent.depth + 1,
    order: parent.childrenIds.length,
    mnemonicIndex: `${parent.mnemonicIndex}.${parent.childrenIds.length + 1}`,
    parentId: parent.id,
    childrenIds: [],
    path: newPath,
    lineNumber: 0,
    checked: kind === 'task' ? false : undefined,
  };

  const idx = parent.childrenIds.indexOf(siblingId);
  if (idx >= 0) {
    parent.childrenIds.splice(idx + 1, 0, newId);
  } else {
    parent.childrenIds.push(newId);
  }

  return { text: serializeGraphToText(copy), newPath, adjusted, finalLabel: cleanLabel };
}

export function updateNodeInText(
  graph: MapGraph,
  nodeId: string,
  patch: NodeEditPatch
): { text: string; updatedPath: string[]; adjusted: boolean; finalLabel: string } {
  const copy = cloneGraph(graph);
  const node = copy.nodes[nodeId];
  if (!node) {
    return { text: serializeGraphToText(copy), updatedPath: [], adjusted: false, finalLabel: '' };
  }

  let adjusted = false;
  if (patch.label !== undefined) {
    const res = uniquifySiblingLabel(copy, node.parentId, patch.label, nodeId, 'number', node.label);
    node.label = res.label;
    adjusted = res.adjusted;
  }
  if (patch.note !== undefined) {
    const singleLine = patch.note.replace(/\s*\r?\n\s*/g, ' · ').trim();
    node.note = singleLine || undefined;
  }
  if (patch.kind !== undefined) {
    node.kind = patch.kind;
    if (patch.kind === 'task' && node.checked === undefined) node.checked = false;
  }
  if (patch.checked !== undefined) {
    node.checked = patch.checked;
  }
  if ('colorOverride' in patch) {
    node.colorOverride = patch.colorOverride;
    if (patch.colorOverride) {
      node.branchColor = patch.colorOverride;
    } else if (node.depth === 1) {
      node.branchColor = PALETTE_ORDER[node.order % PALETTE_ORDER.length];
    } else if (node.parentId && copy.nodes[node.parentId]) {
      node.branchColor = copy.nodes[node.parentId].branchColor;
    }
  }
  if (patch.tags !== undefined) {
    node.tags = patch.tags;
  }
  if (patch.badges !== undefined) {
    node.badges = patch.badges;
  }
  if (patch.removeCrossLinkId) {
    const link = copy.crossLinks.find((l) => l.id === patch.removeCrossLinkId);
    copy.crossLinks = copy.crossLinks.filter((l) => l.id !== patch.removeCrossLinkId);
    if (link && node.note) {
      const targetName = copy.nodes[link.targetId]?.label;
      if (targetName) {
        const esc = targetName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        node.note =
          node.note
            .replace(new RegExp(`\\s*(?:links\\s*)?->\\s*${esc}`, 'i'), '')
            .replace(new RegExp(`\\s*\\[\\[${esc}\\]\\]`, 'i'), '')
            .trim() || undefined;
      }
    }
  }
  if (patch.addCrossLinkTargetId && copy.nodes[patch.addCrossLinkTargetId]) {
    const alreadyExists = copy.crossLinks.some(
      (l) => l.sourceId === nodeId && l.targetId === patch.addCrossLinkTargetId
    );
    if (!alreadyExists) {
      copy.crossLinks.push({
        id: `new_${Date.now()}`,
        sourceId: nodeId,
        targetId: patch.addCrossLinkTargetId,
        label: 'links to',
      });
    }
  }

  const parent = node.parentId ? copy.nodes[node.parentId] : null;
  const updatedPath = parent ? [...parent.path, node.label] : [node.label];

  return { text: serializeGraphToText(copy), updatedPath, adjusted, finalLabel: node.label };
}

export function deleteNodeFromText(
  graph: MapGraph,
  nodeId: string,
  keepChildren = false
): { text: string; fallbackSelectId: string | null } {
  const node = graph.nodes[nodeId];
  if (!node) {
    return { text: serializeGraphToText(graph), fallbackSelectId: nodeId };
  }
  const copy = cloneGraph(graph);
  if (!node.parentId) {
    if (copy.rootIds.length <= 1) {
      return { text: serializeGraphToText(graph), fallbackSelectId: nodeId };
    }
    const idx = copy.rootIds.indexOf(nodeId);
    if (keepChildren && node.childrenIds.length > 0) {
      const lifted: string[] = [];
      copy.rootIds = copy.rootIds.filter((id) => id !== nodeId);
      for (const cid of node.childrenIds) {
        const child = copy.nodes[cid];
        if (child) {
          const { label: safeLabel } = uniquifySiblingLabel(copy, null, child.label, cid, 'number', child.label);
          child.label = safeLabel;
          child.parentId = null;
          copy.rootIds.push(cid);
          lifted.push(cid);
        }
      }
      const tailSet = new Set(lifted);
      const rest = copy.rootIds.filter((id) => !tailSet.has(id));
      rest.splice(idx >= 0 ? idx : rest.length, 0, ...lifted);
      copy.rootIds = rest;
    } else {
      copy.rootIds = copy.rootIds.filter((id) => id !== nodeId);
    }
    delete copy.nodes[nodeId];
    return { text: serializeGraphToText(copy), fallbackSelectId: copy.rootIds[0] ?? null };
  }
  const parent = copy.nodes[node.parentId];
  const target = copy.nodes[nodeId];

  if (parent && target) {
    const idx = parent.childrenIds.indexOf(nodeId);
    if (keepChildren && target.childrenIds.length > 0) {
      // Remove parent placeholder first so lifted children uniquify accurately against remaining siblings + each other
      const liftedIds: string[] = [];
      parent.childrenIds = parent.childrenIds.filter((id) => id !== nodeId);
      for (const cid of target.childrenIds) {
        const child = copy.nodes[cid];
        if (child) {
          const { label: safeLabel } = uniquifySiblingLabel(copy, parent.id, child.label, cid, 'number', child.label);
          child.label = safeLabel;
          child.parentId = parent.id;
          parent.childrenIds.push(cid);
          liftedIds.push(cid);
        }
      }
      // Restore natural splice order at idx
      const tailSet = new Set(liftedIds);
      const withoutTail = parent.childrenIds.filter((id) => !tailSet.has(id));
      withoutTail.splice(idx >= 0 ? idx : withoutTail.length, 0, ...liftedIds);
      parent.childrenIds = withoutTail;
    } else {
      parent.childrenIds = parent.childrenIds.filter((id) => id !== nodeId);
    }
  }
  delete copy.nodes[nodeId];
  return { text: serializeGraphToText(copy), fallbackSelectId: node.parentId };
}

export function moveNodeOrderInText(
  graph: MapGraph,
  nodeId: string,
  direction: 'up' | 'down'
): { text: string; newPath: string[] } {
  const node = graph.nodes[nodeId];
  if (!node || !node.parentId) {
    return { text: serializeGraphToText(graph), newPath: node?.path ?? [] };
  }
  const copy = cloneGraph(graph);
  const parent = copy.nodes[node.parentId];
  if (!parent) return { text: serializeGraphToText(copy), newPath: node.path };

  const idx = parent.childrenIds.indexOf(nodeId);
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (idx < 0 || swapIdx < 0 || swapIdx >= parent.childrenIds.length) {
    return { text: serializeGraphToText(copy), newPath: node.path };
  }

  const tmp = parent.childrenIds[idx];
  parent.childrenIds[idx] = parent.childrenIds[swapIdx];
  parent.childrenIds[swapIdx] = tmp;

  return { text: serializeGraphToText(copy), newPath: node.path };
}

export function promoteNodeInText(
  graph: MapGraph,
  nodeId: string
): { text: string; newPath: string[]; adjusted: boolean; finalLabel: string } {
  const node = graph.nodes[nodeId];
  if (!node || !node.parentId) {
    return { text: serializeGraphToText(graph), newPath: node?.path ?? [], adjusted: false, finalLabel: node?.label ?? '' };
  }
  const copy = cloneGraph(graph);
  const parent = copy.nodes[node.parentId];
  if (!parent || !parent.parentId) {
    return { text: serializeGraphToText(copy), newPath: node.path, adjusted: false, finalLabel: node.label };
  }
  const grandParent = copy.nodes[parent.parentId];
  if (!grandParent) {
    return { text: serializeGraphToText(copy), newPath: node.path, adjusted: false, finalLabel: node.label };
  }

  const { label: safeLabel, adjusted } = uniquifySiblingLabel(copy, grandParent.id, node.label, nodeId, 'number', node.label);
  copy.nodes[nodeId].label = safeLabel;
  parent.childrenIds = parent.childrenIds.filter((id) => id !== nodeId);
  const pIdx = grandParent.childrenIds.indexOf(parent.id);
  grandParent.childrenIds.splice(pIdx + 1, 0, nodeId);
  copy.nodes[nodeId].parentId = grandParent.id;

  return { text: serializeGraphToText(copy), newPath: [...grandParent.path, safeLabel], adjusted, finalLabel: safeLabel };
}

export function demoteNodeInText(
  graph: MapGraph,
  nodeId: string
): { text: string; newPath: string[]; adjusted: boolean; finalLabel: string } {
  const node = graph.nodes[nodeId];
  if (!node || !node.parentId) {
    return { text: serializeGraphToText(graph), newPath: node?.path ?? [], adjusted: false, finalLabel: node?.label ?? '' };
  }
  const copy = cloneGraph(graph);
  const parent = copy.nodes[node.parentId];
  if (!parent) {
    return { text: serializeGraphToText(copy), newPath: node.path, adjusted: false, finalLabel: node.label };
  }

  const idx = parent.childrenIds.indexOf(nodeId);
  if (idx <= 0) {
    return { text: serializeGraphToText(copy), newPath: node.path, adjusted: false, finalLabel: node.label };
  }

  const prevSib = copy.nodes[parent.childrenIds[idx - 1]];
  if (!prevSib) {
    return { text: serializeGraphToText(copy), newPath: node.path, adjusted: false, finalLabel: node.label };
  }

  const { label: safeLabel, adjusted } = uniquifySiblingLabel(copy, prevSib.id, node.label, nodeId, 'number', node.label);
  copy.nodes[nodeId].label = safeLabel;
  parent.childrenIds.splice(idx, 1);
  prevSib.childrenIds.push(nodeId);
  copy.nodes[nodeId].parentId = prevSib.id;

  return { text: serializeGraphToText(copy), newPath: [...prevSib.path, safeLabel], adjusted, finalLabel: safeLabel };
}

export function duplicateNodeInText(
  graph: MapGraph,
  nodeId: string
): { text: string; newPath: string[] } {
  const node = graph.nodes[nodeId];
  if (!node || !node.parentId) {
    return { text: serializeGraphToText(graph), newPath: node?.path ?? [] };
  }
  const copy = cloneGraph(graph);
  const parent = copy.nodes[node.parentId];
  if (!parent) return { text: serializeGraphToText(copy), newPath: node.path };

  const { label: uniqueCloneLabel } = uniquifySiblingLabel(copy, parent.id, node.label, undefined, 'copy', node.label);

  let counter = 0;
  const cloneSubtree = (
    srcId: string,
    newParentId: string,
    parentPath: string[],
    isRootClone: boolean
  ): string => {
    const src = copy.nodes[srcId];
    counter++;
    const clonedId = `dup_${Date.now()}_${counter}`;
    const label = isRootClone ? uniqueCloneLabel : src.label;
    const nodePath = [...parentPath, label];
    const clonedChildren = src.childrenIds.map((cid) =>
      cloneSubtree(cid, clonedId, nodePath, false)
    );

    copy.nodes[clonedId] = {
      ...src,
      id: clonedId,
      label,
      parentId: newParentId,
      childrenIds: clonedChildren,
      path: nodePath,
    };
    return clonedId;
  };

  const clonedRootId = cloneSubtree(nodeId, parent.id, parent.path, true);
  const idx = parent.childrenIds.indexOf(nodeId);
  parent.childrenIds.splice(idx + 1, 0, clonedRootId);

  return { text: serializeGraphToText(copy), newPath: copy.nodes[clonedRootId].path };
}

