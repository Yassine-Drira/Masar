import { MapGraph, MapNode } from '../types/graph';

/**
 * Generates clean initial file content from a node's note and outgoing/incoming dependencies
 * when scaffolding or initializing files from scratch inside a mindmap.
 */
export function buildStarterFileContent(node: MapNode, graph: MapGraph): string {
  const outgoing = graph.crossLinks.filter((l) => l.sourceId === node.id);
  const incoming = graph.crossLinks.filter((l) => l.targetId === node.id);

  const ext = (node.extension ?? node.label.split('.').pop() ?? '').toLowerCase();
  const relTargets = outgoing
    .map((l) => ({ label: graph.nodes[l.targetId]?.label, relation: l.label }))
    .filter((x): x is { label: string; relation: string } => Boolean(x.label));

  const isMarkdown = ext === 'md' || ext === 'mdx' || ext === 'txt' || node.kind === 'topic' || !ext;

  if (isMarkdown) {
    const lines: string[] = [`# ${node.label}`, ''];
    if (node.note) {
      lines.push(node.note, '');
    }
    if (node.tags.length > 0) {
      lines.push(`Tags: ${node.tags.map((t) => `#${t}`).join(' ')}`, '');
    }
    if (relTargets.length > 0) {
      lines.push('## Dependencies & Links');
      for (const rel of relTargets) {
        lines.push(`- ${rel.relation}: [[${rel.label}]]`);
      }
      lines.push('');
    }
    if (incoming.length > 0) {
      lines.push('## Referenced By');
      for (const inc of incoming) {
        const src = graph.nodes[inc.sourceId];
        if (src) lines.push(`- [[${src.label}]]`);
      }
      lines.push('');
    }
    return lines.join('\n');
  }

  const commentPrefix = ext === 'py' || ext === 'sh' || ext === 'yaml' || ext === 'yml' || ext === 'toml' ? '#' : '//';
  const lines: string[] = [`${commentPrefix} ${node.path.join('/')}`];
  if (node.note) {
    lines.push(`${commentPrefix} Note: ${node.note}`);
  }
  for (const rel of relTargets) {
    lines.push(`${commentPrefix} ${rel.relation} -> ${rel.label}`);
  }
  lines.push('');
  return lines.join('\n');
}

export interface ScaffoldEntry {
  nodePath: string[];
  kind: MapNode['kind'];
  content?: string;
  overwriteExisting?: boolean;
}

/**
 * Flattens the graph into ordered scaffold entries (folders before files)
 * combining saved virtual drafts with starter templates.
 */
export function buildScaffoldEntries(
  graph: MapGraph,
  fileDrafts: Record<string, string> = {},
  includeStarterContent = true
): ScaffoldEntry[] {
  const entries: ScaffoldEntry[] = [];
  for (const id of graph.orderedNodeIds) {
    const node = graph.nodes[id];
    if (!node || node.depth === 0) continue;
    const key = node.path.join('/');
    const isDir = node.kind === 'folder' || node.childrenIds.length > 0;
    if (isDir) {
      entries.push({ nodePath: node.path, kind: 'folder' });
    } else {
      const draft = fileDrafts[key];
      const content =
        draft !== undefined
          ? draft
          : includeStarterContent
            ? buildStarterFileContent(node, graph)
            : '';
      entries.push({ nodePath: node.path, kind: node.kind, content });
    }
  }
  return entries;
}

