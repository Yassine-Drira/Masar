import {
  GraphLayout,
  LayoutEdge,
  LayoutMode,
  MapGraph,
  MapNode,
  PositionedNode,
} from '../types/graph';
import { GalaxyPhysicsEngine } from './galaxySimulation';

export interface LayoutOptions {
  mode: LayoutMode;
  collapsedIds?: Set<string>;
  compact?: boolean;
  showMnemonics?: boolean;
}

/**
 * Computes deterministic node card dimensions based on label length, metadata, and depth.
 */
function measureNode(node: MapNode, compact: boolean, showMnemonics: boolean): { width: number; height: number } {
  const charWidth = node.depth === 0 ? 8.8 : node.depth === 1 ? 8.1 : 7.5;
  const mnemonicExtra = showMnemonics ? node.mnemonicIndex.length * 7 + 16 : 0;
  const badgeExtra = node.badges.length > 0 ? Math.min(86, node.badges.join('').length * 6.5 + 22) : 0;
  const collapseExtra = node.childrenIds.length > 0 ? 22 : 0;

  const labelWidth = Math.ceil(node.label.length * charWidth);
  const minW = node.depth === 0 ? 190 : node.depth === 1 ? 165 : 132;
  const maxW = node.depth === 0 ? 340 : 290;
  const padding = node.depth === 0 ? 52 : 44;

  const width = Math.max(minW, Math.min(maxW, labelWidth + padding + mnemonicExtra + badgeExtra + collapseExtra));

  let height = node.depth === 0 ? 56 : node.depth === 1 ? 44 : compact ? 32 : 36;
  if (node.note) {
    height += compact ? 14 : 16;
  }

  return { width, height };
}

function getVisibleChildren(node: MapNode, collapsedIds: Set<string>): string[] {
  if (collapsedIds.has(node.id)) return [];
  return node.childrenIds;
}

function computeMindmapLayout(
  graph: MapGraph,
  collapsedIds: Set<string>,
  compact: boolean,
  showMnemonics: boolean
): GraphLayout {
  const nodes: Record<string, PositionedNode> = {};
  const edges: LayoutEdge[] = [];

  const vGap = compact ? 10 : 16;
  const hGap = compact ? 54 : 74;
  const rootGap = compact ? 38 : 56;

  const sizes: Record<string, { width: number; height: number }> = {};
  const subtreeHeights: Record<string, number> = {};

  function measureSubtree(nodeId: string): number {
    const node = graph.nodes[nodeId];
    const dim = measureNode(node, compact, showMnemonics);
    sizes[nodeId] = dim;

    const children = getVisibleChildren(node, collapsedIds);
    if (children.length === 0) {
      const h = dim.height + vGap;
      subtreeHeights[nodeId] = h;
      return h;
    }

    let sum = 0;
    for (const cid of children) {
      sum += measureSubtree(cid);
    }
    const total = Math.max(dim.height + vGap, sum);
    subtreeHeights[nodeId] = total;
    return total;
  }

  for (const rid of graph.rootIds) {
    if (graph.nodes[rid]) measureSubtree(rid);
  }

  function placeNode(nodeId: string, x: number, topY: number): void {
    const node = graph.nodes[nodeId];
    const dim = sizes[nodeId];
    const totalH = subtreeHeights[nodeId];
    const children = getVisibleChildren(node, collapsedIds);

    let y = topY + (totalH - dim.height) / 2;

    if (children.length > 0) {
      let childY = topY;
      const sumChildH = children.reduce((acc, cid) => acc + subtreeHeights[cid], 0);
      if (sumChildH < totalH) {
        childY += (totalH - sumChildH) / 2;
      }

      const childX = x + dim.width + hGap;
      for (const cid of children) {
        placeNode(cid, childX, childY);
        childY += subtreeHeights[cid];
      }

      const firstChild = nodes[children[0]];
      const lastChild = nodes[children[children.length - 1]];
      const childrenCenterY =
        (firstChild.y + firstChild.height / 2 + (lastChild.y + lastChild.height / 2)) / 2;
      y = childrenCenterY - dim.height / 2;
    }

    nodes[nodeId] = {
      id: nodeId,
      x,
      y,
      width: dim.width,
      height: dim.height,
      side: 'right',
    };

    if (children.length >= 6) {
      // High-fanout Metro Bus Spine: prevents thick overlapping curve bundles when 1 parent has 10-100+ children
      const busX = x + dim.width + Math.round(hGap * 0.42);
      const sy = y + dim.height / 2;
      const firstTy = nodes[children[0]].y + nodes[children[0]].height / 2;
      const lastTy =
        nodes[children[children.length - 1]].y + nodes[children[children.length - 1]].height / 2;
      const busColor = graph.nodes[children[0]].branchColor;

      // Single crisp trunk + vertical spine
      edges.push({
        id: `bus_${nodeId}`,
        sourceId: nodeId,
        targetId: nodeId,
        colorKey: busColor,
        isBusSpine: true,
        pathD: `M ${x + dim.width} ${sy} L ${busX} ${sy} M ${busX} ${firstTy} L ${busX} ${lastTy}`,
      });

      // Individual horizontal taps with subtle rounded corners
      const r = 8;
      for (const cid of children) {
        const childPos = nodes[cid];
        const childNode = graph.nodes[cid];
        const tx = childPos.x;
        const ty = childPos.y + childPos.height / 2;
        const tapPath =
          tx - busX > r + 4
            ? `M ${busX} ${ty} Q ${busX + r * 0.4} ${ty}, ${busX + r} ${ty} L ${tx} ${ty}`
            : `M ${busX} ${ty} L ${tx} ${ty}`;

        edges.push({
          id: `edge_${nodeId}_${cid}`,
          sourceId: nodeId,
          targetId: cid,
          colorKey: childNode.branchColor,
          pathD: tapPath,
        });
      }
    } else {
      for (const cid of children) {
        const childPos = nodes[cid];
        const childNode = graph.nodes[cid];
        const sx = x + dim.width;
        const sy = y + dim.height / 2;
        const tx = childPos.x;
        const ty = childPos.y + childPos.height / 2;
        const cx = sx + (tx - sx) * 0.52;

        edges.push({
          id: `edge_${nodeId}_${cid}`,
          sourceId: nodeId,
          targetId: cid,
          colorKey: childNode.branchColor,
          pathD: `M ${sx} ${sy} C ${cx} ${sy}, ${cx} ${ty}, ${tx} ${ty}`,
        });
      }
    }
  }

  let cursorY = 0;
  for (const rid of graph.rootIds) {
    if (!graph.nodes[rid]) continue;
    placeNode(rid, 0, cursorY);
    cursorY += subtreeHeights[rid] + rootGap;
  }

  return finalizeLayout('mindmap', graph, nodes, edges);
}

function computeHierarchyLayout(
  graph: MapGraph,
  collapsedIds: Set<string>,
  compact: boolean,
  showMnemonics: boolean
): GraphLayout {
  const nodes: Record<string, PositionedNode> = {};
  const edges: LayoutEdge[] = [];

  const hGap = compact ? 16 : 24;
  const vGap = compact ? 64 : 84;
  const rootGap = compact ? 52 : 76;

  const sizes: Record<string, { width: number; height: number }> = {};
  const subtreeWidths: Record<string, number> = {};
  const depthMaxHeight: Record<number, number> = {};

  function measureSubtree(nodeId: string): number {
    const node = graph.nodes[nodeId];
    const dim = measureNode(node, compact, showMnemonics);
    sizes[nodeId] = dim;
    depthMaxHeight[node.depth] = Math.max(depthMaxHeight[node.depth] ?? 0, dim.height);

    const children = getVisibleChildren(node, collapsedIds);
    if (children.length === 0) {
      const w = dim.width + hGap;
      subtreeWidths[nodeId] = w;
      return w;
    }

    let sum = 0;
    for (const cid of children) {
      sum += measureSubtree(cid);
    }
    const total = Math.max(dim.width + hGap, sum);
    subtreeWidths[nodeId] = total;
    return total;
  }

  for (const rid of graph.rootIds) {
    if (graph.nodes[rid]) measureSubtree(rid);
  }

  const depthY: Record<number, number> = { 0: 0 };
  let maxDepth = 0;
  for (const key of Object.keys(depthMaxHeight)) {
    const d = Number(key);
    if (d > maxDepth) maxDepth = d;
  }
  for (let d = 1; d <= maxDepth; d++) {
    depthY[d] = depthY[d - 1] + (depthMaxHeight[d - 1] ?? 44) + vGap;
  }

  function placeNode(nodeId: string, leftX: number): void {
    const node = graph.nodes[nodeId];
    const dim = sizes[nodeId];
    const totalW = subtreeWidths[nodeId];
    const children = getVisibleChildren(node, collapsedIds);
    const y = depthY[node.depth] ?? 0;

    let x = leftX + (totalW - dim.width) / 2;

    if (children.length > 0) {
      let childX = leftX;
      const sumChildW = children.reduce((acc, cid) => acc + subtreeWidths[cid], 0);
      if (sumChildW < totalW) {
        childX += (totalW - sumChildW) / 2;
      }

      for (const cid of children) {
        placeNode(cid, childX);
        childX += subtreeWidths[cid];
      }

      const firstChild = nodes[children[0]];
      const lastChild = nodes[children[children.length - 1]];
      const childrenCenterX =
        (firstChild.x + firstChild.width / 2 + (lastChild.x + lastChild.width / 2)) / 2;
      x = childrenCenterX - dim.width / 2;
    }

    nodes[nodeId] = {
      id: nodeId,
      x,
      y,
      width: dim.width,
      height: dim.height,
      side: 'center',
    };

    if (children.length >= 6) {
      // High-fanout Horizontal Bus Spine for Hierarchy mode
      const sx = x + dim.width / 2;
      const sy = y + dim.height;
      const busY = sy + Math.round(vGap * 0.44);
      const firstTx = nodes[children[0]].x + nodes[children[0]].width / 2;
      const lastTx =
        nodes[children[children.length - 1]].x + nodes[children[children.length - 1]].width / 2;
      const busColor = graph.nodes[children[0]].branchColor;

      edges.push({
        id: `bus_${nodeId}`,
        sourceId: nodeId,
        targetId: nodeId,
        colorKey: busColor,
        isBusSpine: true,
        pathD: `M ${sx} ${sy} L ${sx} ${busY} M ${firstTx} ${busY} L ${lastTx} ${busY}`,
      });

      for (const cid of children) {
        const childPos = nodes[cid];
        const childNode = graph.nodes[cid];
        const tx = childPos.x + childPos.width / 2;
        const ty = childPos.y;
        edges.push({
          id: `edge_${nodeId}_${cid}`,
          sourceId: nodeId,
          targetId: cid,
          colorKey: childNode.branchColor,
          pathD: `M ${tx} ${busY} L ${tx} ${ty}`,
        });
      }
    } else {
      for (const cid of children) {
        const childPos = nodes[cid];
        const childNode = graph.nodes[cid];
        const sx = x + dim.width / 2;
        const sy = y + dim.height;
        const tx = childPos.x + childPos.width / 2;
        const ty = childPos.y;
        const cy = sy + (ty - sy) * 0.5;

        edges.push({
          id: `edge_${nodeId}_${cid}`,
          sourceId: nodeId,
          targetId: cid,
          colorKey: childNode.branchColor,
          pathD: `M ${sx} ${sy} C ${sx} ${cy}, ${tx} ${cy}, ${tx} ${ty}`,
        });
      }
    }
  }

  let cursorX = 0;
  for (const rid of graph.rootIds) {
    if (!graph.nodes[rid]) continue;
    placeNode(rid, cursorX);
    cursorX += subtreeWidths[rid] + rootGap;
  }

  return finalizeLayout('hierarchy', graph, nodes, edges);
}

function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
  padX: number,
  padY: number
): boolean {
  return !(
    a.x + a.width + padX <= b.x ||
    b.x + b.width + padX <= a.x ||
    a.y + a.height + padY <= b.y ||
    b.y + b.height + padY <= a.y
  );
}

function computeRadialLayout(
  graph: MapGraph,
  collapsedIds: Set<string>,
  compact: boolean,
  showMnemonics: boolean
): GraphLayout {
  const nodes: Record<string, PositionedNode> = {};
  const edges: LayoutEdge[] = [];
  const ringStep = compact ? 220 : 265;
  const padX = compact ? 12 : 16;
  const padY = compact ? 8 : 12;
  const cellSize = 180;

  let clusterOffsetX = 0;

  for (let rIdx = 0; rIdx < graph.rootIds.length; rIdx++) {
    const rootId = graph.rootIds[rIdx];
    if (!graph.nodes[rootId]) continue;

    const sizes: Record<string, { width: number; height: number }> = {};
    const leafCounts: Record<string, number> = {};
    const depthCounts: Record<number, number> = {};
    const localNodes: Record<string, PositionedNode> = {};

    function measureSubtree(nodeId: string): number {
      const node = graph.nodes[nodeId];
      sizes[nodeId] = measureNode(node, compact, showMnemonics);
      depthCounts[node.depth] = (depthCounts[node.depth] ?? 0) + 1;

      const children = getVisibleChildren(node, collapsedIds);
      if (children.length === 0) {
        leafCounts[nodeId] = 1;
        return 1;
      }
      let count = 0;
      for (const cid of children) {
        count += measureSubtree(cid);
      }
      leafCounts[nodeId] = Math.max(1, count);
      return leafCounts[nodeId];
    }

    measureSubtree(rootId);

    const radii: Record<number, number> = { 0: 0 };
    let maxDepth = 0;
    for (const key of Object.keys(depthCounts)) {
      const d = Number(key);
      if (d > maxDepth) maxDepth = d;
    }
    for (let d = 1; d <= maxDepth; d++) {
      const minCircumferenceRadius = ((depthCounts[d] ?? 1) * (compact ? 58 : 68)) / (2 * Math.PI);
      radii[d] = Math.max(radii[d - 1] + ringStep, minCircumferenceRadius);
    }

    const rootDim = sizes[rootId];
    localNodes[rootId] = {
      id: rootId,
      x: -rootDim.width / 2,
      y: -rootDim.height / 2,
      width: rootDim.width,
      height: rootDim.height,
      angle: 0,
      side: 'center',
    };

    interface RadialAssignment {
      id: string;
      parentId: string;
      depth: number;
      angle: number;
    }

    const assignments: RadialAssignment[] = [];
    function assignAngles(nodeId: string, startAngle: number, endAngle: number): void {
      const node = graph.nodes[nodeId];
      const children = getVisibleChildren(node, collapsedIds);
      if (children.length === 0) return;

      const weights = children.map((cid) =>
        node.depth === 0 ? Math.pow(leafCounts[cid], 0.65) + 2 : leafCounts[cid] + 0.5
      );
      const totalWeight = weights.reduce((acc, w) => acc + w, 0);
      let currentAngle = startAngle;

      children.forEach((cid, idx) => {
        const span = ((endAngle - startAngle) * weights[idx]) / totalWeight;
        const midAngle = currentAngle + span / 2;
        assignments.push({
          id: cid,
          parentId: nodeId,
          depth: graph.nodes[cid].depth,
          angle: midAngle,
        });
        assignAngles(cid, currentAngle, currentAngle + span);
        currentAngle += span;
      });
    }

    assignAngles(rootId, -Math.PI / 2, (3 * Math.PI) / 2);
    assignments.sort((a, b) => a.depth - b.depth);

    const grid = new Map<string, PositionedNode[]>();
    const insertIntoGrid = (box: PositionedNode) => {
      const minGx = Math.floor((box.x - padX) / cellSize);
      const maxGx = Math.floor((box.x + box.width + padX) / cellSize);
      const minGy = Math.floor((box.y - padY) / cellSize);
      const maxGy = Math.floor((box.y + box.height + padY) / cellSize);
      for (let gx = minGx; gx <= maxGx; gx++) {
        for (let gy = minGy; gy <= maxGy; gy++) {
          const key = `${gx},${gy}`;
          let bucket = grid.get(key);
          if (!bucket) {
            bucket = [];
            grid.set(key, bucket);
          }
          bucket.push(box);
        }
      }
    };

    const collidesInGrid = (candidate: PositionedNode): boolean => {
      const minGx = Math.floor((candidate.x - padX) / cellSize);
      const maxGx = Math.floor((candidate.x + candidate.width + padX) / cellSize);
      const minGy = Math.floor((candidate.y - padY) / cellSize);
      const maxGy = Math.floor((candidate.y + candidate.height + padY) / cellSize);
      for (let gx = minGx; gx <= maxGx; gx++) {
        for (let gy = minGy; gy <= maxGy; gy++) {
          const bucket = grid.get(`${gx},${gy}`);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            if (boxesOverlap(candidate, bucket[i], padX, padY)) return true;
          }
        }
      }
      return false;
    };

    insertIntoGrid(localNodes[rootId]);
    const placedRadii: Record<string, number> = { [rootId]: 0 };

    for (const item of assignments) {
      const dim = sizes[item.id];
      const parentR = placedRadii[item.parentId] ?? 0;
      let r = Math.max(radii[item.depth] ?? item.depth * ringStep, parentR + (compact ? 175 : 215));
      const cosA = Math.cos(item.angle);
      const sinA = Math.sin(item.angle);

      let candidate: PositionedNode = {
        id: item.id,
        x: cosA * r - dim.width / 2,
        y: sinA * r - dim.height / 2,
        width: dim.width,
        height: dim.height,
        angle: item.angle,
        side: cosA >= 0 ? 'right' : 'left',
      };

      let guard = 0;
      while (guard < 2000 && collidesInGrid(candidate)) {
        r += 24;
        candidate = {
          ...candidate,
          x: cosA * r - dim.width / 2,
          y: sinA * r - dim.height / 2,
        };
        guard++;
      }

      localNodes[item.id] = candidate;
      insertIntoGrid(candidate);
      placedRadii[item.id] = r;
    }

    // Measure local cluster bounds to pack multiple disconnected radial trees cleanly side-by-side
    let cMinX = Infinity;
    let cMaxX = -Infinity;
    for (const ln of Object.values(localNodes)) {
      cMinX = Math.min(cMinX, ln.x);
      cMaxX = Math.max(cMaxX, ln.x + ln.width);
    }
    const shiftX = rIdx === 0 ? 0 : clusterOffsetX - cMinX;

    for (const [id, ln] of Object.entries(localNodes)) {
      nodes[id] = { ...ln, x: ln.x + shiftX };
    }
    clusterOffsetX = (rIdx === 0 ? cMaxX : clusterOffsetX + (cMaxX - cMinX)) + (compact ? 90 : 130);

    for (const item of assignments) {
      const parentPos = nodes[item.parentId];
      const childPos = nodes[item.id];
      const childNode = graph.nodes[item.id];

      const sx = parentPos.x + parentPos.width / 2;
      const sy = parentPos.y + parentPos.height / 2;
      const tx = childPos.x + childPos.width / 2;
      const ty = childPos.y + childPos.height / 2;
      const mx = (sx + tx) / 2;
      const my = (sy + ty) / 2;

      const ctrlX = mx * 0.88 + sx * 0.12;
      const ctrlY = my * 0.88 + sy * 0.12;

      edges.push({
        id: `edge_${item.parentId}_${item.id}`,
        sourceId: item.parentId,
        targetId: item.id,
        colorKey: childNode.branchColor,
        pathD: `M ${sx} ${sy} Q ${ctrlX} ${ctrlY}, ${tx} ${ty}`,
      });
    }
  }

  return finalizeLayout('radial', graph, nodes, edges);
}

function getRectBorderAnchor(
  rect: PositionedNode,
  targetX: number,
  targetY: number
): { x: number; y: number } {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const dx = targetX - cx;
  const dy = targetY - cy;
  if (dx === 0 && dy === 0) return { x: rect.x + rect.width, y: cy };
  const hw = rect.width / 2;
  const hh = rect.height / 2;
  const t = Math.min(
    dx !== 0 ? hw / Math.abs(dx) : Infinity,
    dy !== 0 ? hh / Math.abs(dy) : Infinity
  );
  return { x: cx + dx * t, y: cy + dy * t };
}

function finalizeLayout(
  mode: LayoutMode,
  graph: MapGraph,
  nodes: Record<string, PositionedNode>,
  edges: LayoutEdge[]
): GraphLayout {
  const crossEdges: LayoutEdge[] = [];

  graph.crossLinks.forEach((link, idx) => {
    const src = nodes[link.sourceId];
    const tgt = nodes[link.targetId];
    if (!src || !tgt) return;

    let pathD: string;
    let labelX: number;
    let labelY: number;

    const lane = idx % 8;
    const sameColumnMindmap = mode === 'mindmap' && Math.abs(src.x - tgt.x) < 160;
    const sameRowHierarchy = mode === 'hierarchy' && Math.abs(src.y - tgt.y) < 120;

    if (sameColumnMindmap) {
      // Route cleanly to the outer right of sibling cards on staggered metro lanes
      const sx = src.x + src.width;
      const sy = src.y + src.height / 2;
      const tx = tgt.x + tgt.width;
      const ty = tgt.y + tgt.height / 2;
      const outerX = Math.max(sx, tx) + 34 + lane * 18;
      pathD = `M ${sx} ${sy} C ${outerX} ${sy}, ${outerX} ${ty}, ${tx} ${ty}`;
      // Cubic Bezier midpoint at t=0.5
      labelX = 0.125 * sx + 0.75 * outerX + 0.125 * tx;
      labelY = (sy + ty) / 2;
    } else if (sameRowHierarchy) {
      // Route cleanly below sibling cards on staggered horizontal lanes
      const sx = src.x + src.width / 2;
      const sy = src.y + src.height;
      const tx = tgt.x + tgt.width / 2;
      const ty = tgt.y + tgt.height;
      const outerY = Math.max(sy, ty) + 32 + lane * 16;
      pathD = `M ${sx} ${sy} C ${sx} ${outerY}, ${tx} ${outerY}, ${tx} ${ty}`;
      labelX = (sx + tx) / 2;
      labelY = 0.125 * sy + 0.75 * outerY + 0.125 * ty;
    } else {
      // Attach to card outer perimeter instead of center so dashed links never slice across card text
      const srcCx = src.x + src.width / 2;
      const srcCy = src.y + src.height / 2;
      const tgtCx = tgt.x + tgt.width / 2;
      const tgtCy = tgt.y + tgt.height / 2;
      const dx = tgtCx - srcCx;
      const dy = tgtCy - srcCy;
      const dist = Math.hypot(dx, dy) || 1;
      const normX = -dy / dist;
      const normY = dx / dist;
      const stagger = ((idx % 5) - 2) * 16;
      const bow = Math.min(120, dist * 0.22) + stagger;

      const midCtrlX = (srcCx + tgtCx) / 2 + normX * bow;
      const midCtrlY = (srcCy + tgtCy) / 2 + normY * bow;
      const start = getRectBorderAnchor(src, midCtrlX, midCtrlY);
      const end = getRectBorderAnchor(tgt, midCtrlX, midCtrlY);

      pathD = `M ${start.x} ${start.y} Q ${midCtrlX} ${midCtrlY}, ${end.x} ${end.y}`;
      labelX = 0.25 * start.x + 0.5 * midCtrlX + 0.25 * end.x;
      labelY = 0.25 * start.y + 0.5 * midCtrlY + 0.25 * end.y;
    }

    crossEdges.push({
      id: link.id,
      sourceId: link.sourceId,
      targetId: link.targetId,
      colorKey: graph.nodes[link.sourceId].branchColor,
      pathD,
      isCrossLink: true,
      label: link.label,
      labelX,
      labelY,
    });
  });

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const pos of Object.values(nodes)) {
    minX = Math.min(minX, pos.x);
    minY = Math.min(minY, pos.y);
    maxX = Math.max(maxX, pos.x + pos.width);
    maxY = Math.max(maxY, pos.y + pos.height);
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 400;
    maxY = 300;
  }

  const padding = 80;
  minX -= padding;
  minY -= padding;
  maxX += padding;
  maxY += padding;

  return {
    mode,
    nodes,
    edges,
    crossEdges,
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX,
      height: maxY - minY,
    },
  };
}

export function computeGraphLayout(
  graph: MapGraph,
  options: LayoutOptions
): GraphLayout {
  const collapsedIds = options.collapsedIds ?? new Set<string>();
  const compact = options.compact ?? false;
  const showMnemonics = options.showMnemonics ?? true;

  if (options.mode === 'galaxy') {
    const engine = new GalaxyPhysicsEngine(graph, collapsedIds);
    const snap = engine.toGraphLayout();
    engine.destroy();
    return snap;
  }
  if (options.mode === 'radial') {
    return computeRadialLayout(graph, collapsedIds, compact, showMnemonics);
  }
  if (options.mode === 'hierarchy') {
    return computeHierarchyLayout(graph, collapsedIds, compact, showMnemonics);
  }
  return computeMindmapLayout(graph, collapsedIds, compact, showMnemonics);
}

