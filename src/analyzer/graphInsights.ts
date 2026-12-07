import { MapGraph, PaletteColorKey } from '../types/graph';

export interface HubNodeMetric {
  id: string;
  label: string;
  branchColor: PaletteColorKey;
  totalDegree: number;
  childrenCount: number;
  crossIn: number;
  crossOut: number;
}

export interface BranchShare {
  id: string;
  label: string;
  color: PaletteColorKey;
  count: number;
  percent: number;
}

export interface GraphInsightsReport {
  totalNodes: number;
  leafCount: number;
  maxDepth: number;
  avgBranchingFactor: number;
  crossLinkCount: number;
  hasCrossLinkCycle: boolean;
  cycleNodes: string[];
  topHubs: HubNodeMetric[];
  branchDistribution: BranchShare[];
  deepestNodeIds: string[];
}

function buildUndirectedAdjacency(graph: MapGraph): Map<string, Set<string>> {
  const adj = new Map<string, Set<string>>();
  for (const id of graph.orderedNodeIds) {
    adj.set(id, new Set());
  }
  for (const id of graph.orderedNodeIds) {
    const n = graph.nodes[id];
    for (const cid of n.childrenIds) {
      adj.get(id)?.add(cid);
      adj.get(cid)?.add(id);
    }
  }
  for (const link of graph.crossLinks) {
    adj.get(link.sourceId)?.add(link.targetId);
    adj.get(link.targetId)?.add(link.sourceId);
  }
  return adj;
}

/**
 * Finds the shortest path between any two nodes across both tree hierarchy and -> cross-links using BFS.
 */
export function findShortestGraphPath(
  graph: MapGraph,
  startId: string,
  endId: string
): string[] | null {
  if (!graph.nodes[startId] || !graph.nodes[endId]) return null;
  if (startId === endId) return [startId];

  const adj = buildUndirectedAdjacency(graph);
  const queue: string[] = [startId];
  const visited = new Set<string>([startId]);
  const parent = new Map<string, string>();
  let head = 0;

  while (head < queue.length) {
    const curr = queue[head++];
    if (curr === endId) {
      const path: string[] = [];
      let walk: string | undefined = endId;
      while (walk !== undefined) {
        path.unshift(walk);
        walk = parent.get(walk);
      }
      return path;
    }

    const neighbors = adj.get(curr);
    if (!neighbors) continue;
    for (const nb of neighbors) {
      if (!visited.has(nb)) {
        visited.add(nb);
        parent.set(nb, curr);
        queue.push(nb);
      }
    }
  }

  return null;
}

/**
 * Detects directed cycles formed by cross-links (treating tree parent->child + cross-links as directed edges).
 */
function detectDirectedCycle(graph: MapGraph): string[] {
  const adj = new Map<string, string[]>();
  for (const id of graph.orderedNodeIds) {
    adj.set(id, [...graph.nodes[id].childrenIds]);
  }
  for (const link of graph.crossLinks) {
    adj.get(link.sourceId)?.push(link.targetId);
  }

  // 0 = unvisited, 1 = visiting, 2 = done
  const state = new Map<string, number>();
  const stack: string[] = [];

  const dfs = (u: string): string[] | null => {
    state.set(u, 1);
    stack.push(u);
    for (const v of adj.get(u) ?? []) {
      const st = state.get(v) ?? 0;
      if (st === 1) {
        const idx = stack.indexOf(v);
        return idx >= 0 ? stack.slice(idx) : [v];
      }
      if (st === 0) {
        const found = dfs(v);
        if (found) return found;
      }
    }
    stack.pop();
    state.set(u, 2);
    return null;
  };

  for (const id of graph.orderedNodeIds) {
    if ((state.get(id) ?? 0) === 0) {
      const cyc = dfs(id);
      if (cyc) return cyc;
    }
  }
  return [];
}

export function computeGraphInsights(graph: MapGraph): GraphInsightsReport {
  const crossInCount = new Map<string, number>();
  const crossOutCount = new Map<string, number>();

  for (const link of graph.crossLinks) {
    crossOutCount.set(link.sourceId, (crossOutCount.get(link.sourceId) ?? 0) + 1);
    crossInCount.set(link.targetId, (crossInCount.get(link.targetId) ?? 0) + 1);
  }

  let leafCount = 0;
  let internalCount = 0;
  let totalChildren = 0;
  let maxDepth = 0;
  let deepestId = graph.rootIds[0];

  const hubs: HubNodeMetric[] = [];

  for (const id of graph.orderedNodeIds) {
    const n = graph.nodes[id];
    if (n.depth > maxDepth) {
      maxDepth = n.depth;
      deepestId = id;
    }
    if (n.childrenIds.length === 0) {
      leafCount++;
    } else {
      internalCount++;
      totalChildren += n.childrenIds.length;
    }

    const crossIn = crossInCount.get(id) ?? 0;
    const crossOut = crossOutCount.get(id) ?? 0;
    const totalDegree = n.childrenIds.length + crossIn + crossOut + (n.parentId ? 1 : 0);

    if (n.depth > 0) {
      hubs.push({
        id,
        label: n.label,
        branchColor: n.branchColor,
        totalDegree,
        childrenCount: n.childrenIds.length,
        crossIn,
        crossOut,
      });
    }
  }

  hubs.sort((a, b) => b.totalDegree - a.totalDegree || b.crossIn - a.crossIn);

  const root = graph.nodes[graph.rootIds[0]];
  const branchDistribution: BranchShare[] = (root?.childrenIds ?? []).map((cid) => {
    const child = graph.nodes[cid];
    const count = 1 + (graph.subtreeCounts[cid] ?? 0);
    return {
      id: cid,
      label: child.label,
      color: child.branchColor,
      count,
      percent: graph.stats.totalNodes > 1 ? Math.round((count / (graph.stats.totalNodes - 1)) * 100) : 100,
    };
  });

  // Trace deepest node chain back to root
  const deepestNodeIds: string[] = [];
  let walk: string | null = deepestId;
  while (walk && graph.nodes[walk]) {
    deepestNodeIds.unshift(walk);
    walk = graph.nodes[walk].parentId;
  }

  const cycleNodes = detectDirectedCycle(graph);

  return {
    totalNodes: graph.stats.totalNodes,
    leafCount,
    maxDepth,
    avgBranchingFactor:
      internalCount > 0 ? Number((totalChildren / internalCount).toFixed(2)) : 0,
    crossLinkCount: graph.crossLinks.length,
    hasCrossLinkCycle: cycleNodes.length > 0,
    cycleNodes,
    topHubs: hubs.slice(0, 6),
    branchDistribution,
    deepestNodeIds,
  };
}

