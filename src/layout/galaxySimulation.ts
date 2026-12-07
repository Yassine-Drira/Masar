import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  Simulation,
  SimulationLinkDatum,
  SimulationNodeDatum,
} from 'd3-force';
import { quadtree, Quadtree } from 'd3-quadtree';
import { GraphLayout, LayoutEdge, MapGraph, PaletteColorKey, PositionedNode } from '../types/graph';

export interface GalaxyForceParams {
  chargeStrength: number;
  linkDistance: number;
  centerStrength: number;
  pinDragged: boolean;
}

export const DEFAULT_GALAXY_FORCES: GalaxyForceParams = {
  chargeStrength: -220,
  linkDistance: 72,
  centerStrength: 0.055,
  pinDragged: false,
};

export interface GalaxySimNode extends SimulationNodeDatum {
  id: string;
  label: string;
  degree: number;
  radius: number;
  depth: number;
  colorKey: PaletteColorKey;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx?: number | null;
  fy?: number | null;
}

export interface GalaxySimLink extends SimulationLinkDatum<GalaxySimNode> {
  id: string;
  sourceId: string;
  targetId: string;
  isCrossLink: boolean;
  colorKey: PaletteColorKey;
}

/**
 * High-performance Barnes-Hut quadtree force simulation (O(N log N))
 * powering the free-space Obsidian-style Galaxy view.
 */
export class GalaxyPhysicsEngine {
  public nodes: GalaxySimNode[] = [];
  public links: GalaxySimLink[] = [];
  public nodeById = new Map<string, GalaxySimNode>();
  public neighborMap = new Map<string, Set<string>>();
  private simulation: Simulation<GalaxySimNode, GalaxySimLink> | null = null;
  private hitQuadtree: Quadtree<GalaxySimNode> | null = null;
  private quadtreeDirty = true;
  private draggingId: string | null = null;
  private params: GalaxyForceParams = { ...DEFAULT_GALAXY_FORCES };
  private spawnHints: Map<string, { x: number; y: number }>;

  constructor(
    graph: MapGraph,
    collapsedIds: Set<string>,
    params?: Partial<GalaxyForceParams>,
    spawnHints?: Map<string, { x: number; y: number }>
  ) {
    this.spawnHints = spawnHints ?? new Map();
    if (params) this.params = { ...this.params, ...params };
    this.rebuild(graph, collapsedIds, true);
  }

  public setSpawnHint(pathKey: string, x: number, y: number): void {
    this.spawnHints.set(pathKey, { x, y });
  }

  public rebuild(graph: MapGraph, collapsedIds: Set<string>, preservePositions = true): void {
    const prevCoords = new Map<string, { x: number; y: number; fx?: number | null; fy?: number | null }>();
    if (preservePositions) {
      for (const n of this.nodes) {
        prevCoords.set(n.id, { x: n.x, y: n.y, fx: n.fx, fy: n.fy });
      }
    }

    // Determine visible nodes respecting collapsed folders
    const visibleIds = new Set<string>();
    const walk = (id: string) => {
      if (!graph.nodes[id]) return;
      visibleIds.add(id);
      if (!collapsedIds.has(id)) {
        for (const cid of graph.nodes[id].childrenIds) {
          walk(cid);
        }
      }
    };
    for (const rid of graph.rootIds) walk(rid);

    // Build degree & adjacency lookup across visible edges
    const degrees = new Map<string, number>();
    const adj = new Map<string, Set<string>>();
    const addAdj = (a: string, b: string) => {
      degrees.set(a, (degrees.get(a) ?? 0) + 1);
      degrees.set(b, (degrees.get(b) ?? 0) + 1);
      if (!adj.has(a)) adj.set(a, new Set());
      if (!adj.has(b)) adj.set(b, new Set());
      adj.get(a)!.add(b);
      adj.get(b)!.add(a);
    };

    const rawLinks: GalaxySimLink[] = [];
    for (const id of visibleIds) {
      const n = graph.nodes[id];
      if (!n.parentId || !visibleIds.has(n.parentId)) continue;
      addAdj(n.parentId, id);
      rawLinks.push({
        id: `gt_${n.parentId}_${id}`,
        source: n.parentId,
        target: id,
        sourceId: n.parentId,
        targetId: id,
        isCrossLink: false,
        colorKey: n.branchColor,
      });
    }
    for (const cl of graph.crossLinks) {
      if (!visibleIds.has(cl.sourceId) || !visibleIds.has(cl.targetId)) continue;
      addAdj(cl.sourceId, cl.targetId);
      rawLinks.push({
        id: `gx_${cl.id}`,
        source: cl.sourceId,
        target: cl.targetId,
        sourceId: cl.sourceId,
        targetId: cl.targetId,
        isCrossLink: true,
        colorKey: graph.nodes[cl.sourceId].branchColor,
      });
    }

    // Seed nodes on golden-angle spiral so initial topology unfolds symmetrically
    const simNodes: GalaxySimNode[] = [];
    const byId = new Map<string, GalaxySimNode>();
    let idx = 0;
    const goldenAngle = 2.399963229728653;

    for (const id of graph.orderedNodeIds) {
      if (!visibleIds.has(id)) continue;
      const node = graph.nodes[id];
      const deg = degrees.get(id) ?? 0;
      const radius = node.depth === 0 ? 11 : Math.min(10.5, 4.2 + Math.log2(1 + deg) * 2.1);
      const prev = prevCoords.get(id);
      const pathKey = node.path.join('/');
      const hint = this.spawnHints.get(pathKey) ?? this.spawnHints.get(id);
      if (hint) {
        this.spawnHints.delete(pathKey);
        this.spawnHints.delete(id);
      }
      const rootIdx = node.depth === 0 ? graph.rootIds.indexOf(id) : 0;
      const angle = idx * goldenAngle;
      const r =
        node.depth === 0
          ? rootIdx <= 0
            ? 0
            : 145 + rootIdx * 48
          : 48 + node.depth * 62 + Math.sqrt(idx) * 26;

      const simNode: GalaxySimNode = {
        id,
        label: node.label,
        degree: deg,
        radius,
        depth: node.depth,
        colorKey: node.branchColor,
        x: prev ? prev.x : hint ? hint.x : Math.cos(angle) * r,
        y: prev ? prev.y : hint ? hint.y : Math.sin(angle) * r,
        vx: 0,
        vy: 0,
        fx: prev?.fx ?? (hint && this.params.pinDragged ? hint.x : null),
        fy: prev?.fy ?? (hint && this.params.pinDragged ? hint.y : null),
      };
      simNodes.push(simNode);
      byId.set(id, simNode);
      idx++;
    }

    this.nodes = simNodes;
    this.links = rawLinks;
    this.nodeById = byId;
    this.neighborMap = adj;
    this.quadtreeDirty = true;

    this.simulation?.stop();
    const nCount = simNodes.length;
    const charge = this.params.chargeStrength * (nCount > 500 ? 0.65 : 1);

    const sim = forceSimulation<GalaxySimNode, GalaxySimLink>(this.nodes)
      .force(
        'link',
        forceLink<GalaxySimNode, GalaxySimLink>(this.links)
          .id((d) => d.id)
          .distance((l) => (l.isCrossLink ? this.params.linkDistance * 1.45 : this.params.linkDistance))
          .strength((l) => (l.isCrossLink ? 0.28 : 0.65))
      )
      .force(
        'charge',
        forceManyBody<GalaxySimNode>().strength(charge).theta(0.9).distanceMax(650)
      )
      .force('collide', forceCollide<GalaxySimNode>((d) => d.radius + 6).iterations(1))
      .force('x', forceX<GalaxySimNode>(0).strength(this.params.centerStrength))
      .force('y', forceY<GalaxySimNode>(0).strength(this.params.centerStrength))
      .force('center', forceCenter(0, 0).strength(0.05))
      .velocityDecay(0.38)
      .alphaDecay(0.028)
      .stop();

    // Synchronously pre-warm layout so first rendered frame is already structured
    const warmTicks = nCount > 1000 ? 32 : nCount > 400 ? 55 : 95;
    if (prevCoords.size === 0 || nCount !== prevCoords.size) {
      for (let t = 0; t < warmTicks; t++) sim.tick();
    } else {
      sim.alpha(0.25);
    }

    this.simulation = sim;
    this.quadtreeDirty = true;
  }

  public updateForces(next: Partial<GalaxyForceParams>): void {
    this.params = { ...this.params, ...next };
    if (!this.simulation) return;
    const nCount = this.nodes.length;
    const linkForce = this.simulation.force('link') as ReturnType<typeof forceLink<GalaxySimNode, GalaxySimLink>> | undefined;
    if (linkForce) {
      linkForce.distance((l) => (l.isCrossLink ? this.params.linkDistance * 1.45 : this.params.linkDistance));
    }
    const chargeForce = this.simulation.force('charge') as ReturnType<typeof forceManyBody<GalaxySimNode>> | undefined;
    if (chargeForce) {
      chargeForce.strength(this.params.chargeStrength * (nCount > 500 ? 0.65 : 1));
    }
    const fx = this.simulation.force('x') as ReturnType<typeof forceX<GalaxySimNode>> | undefined;
    const fy = this.simulation.force('y') as ReturnType<typeof forceY<GalaxySimNode>> | undefined;
    fx?.strength(this.params.centerStrength);
    fy?.strength(this.params.centerStrength);
    this.simulation.alpha(0.55);
    this.quadtreeDirty = true;
  }

  public reheat(alpha = 0.65): void {
    for (const n of this.nodes) {
      n.fx = null;
      n.fy = null;
    }
    this.simulation?.alpha(alpha);
    this.quadtreeDirty = true;
  }

  /**
   * Advances simulation by 1 frame tick when active. Returns true if nodes moved.
   */
  public step(): boolean {
    if (!this.simulation) return false;
    if (this.draggingId === null && this.simulation.alpha() < 0.008) {
      return false;
    }
    this.simulation.tick();
    this.quadtreeDirty = true;
    return true;
  }

  public isActive(): boolean {
    return this.draggingId !== null || (this.simulation ? this.simulation.alpha() >= 0.008 : false);
  }

  public findNodeAt(worldX: number, worldY: number, maxRadius: number): GalaxySimNode | null {
    if (this.nodes.length === 0) return null;
    if (this.quadtreeDirty || !this.hitQuadtree) {
      this.hitQuadtree = quadtree<GalaxySimNode>()
        .x((d) => d.x)
        .y((d) => d.y)
        .addAll(this.nodes);
      this.quadtreeDirty = false;
    }
    const nearest = this.hitQuadtree.find(worldX, worldY, maxRadius + 12);
    if (!nearest) return null;
    const d = Math.hypot(nearest.x - worldX, nearest.y - worldY);
    return d <= Math.max(maxRadius, nearest.radius + 6) ? nearest : null;
  }

  public startDrag(nodeId: string, worldX: number, worldY: number): void {
    const n = this.nodeById.get(nodeId);
    if (!n || !this.simulation) return;
    this.draggingId = nodeId;
    n.fx = worldX;
    n.fy = worldY;
    this.simulation.alphaTarget(0.26);
    if (this.simulation.alpha() < 0.26) this.simulation.alpha(0.32);
    this.quadtreeDirty = true;
  }

  public dragTo(worldX: number, worldY: number): void {
    if (!this.draggingId) return;
    const n = this.nodeById.get(this.draggingId);
    if (!n) return;
    n.fx = worldX;
    n.fy = worldY;
    if (this.simulation && this.simulation.alpha() < 0.22) {
      this.simulation.alpha(0.26);
    }
    this.quadtreeDirty = true;
  }

  public endDrag(): void {
    if (!this.draggingId || !this.simulation) return;
    const n = this.nodeById.get(this.draggingId);
    if (n && !this.params.pinDragged) {
      n.fx = null;
      n.fy = null;
    }
    this.draggingId = null;
    this.simulation.alphaTarget(0);
    this.quadtreeDirty = true;
  }

  public destroy(): void {
    this.simulation?.stop();
    this.simulation = null;
  }

  public toGraphLayout(): GraphLayout {
    const nodes: Record<string, PositionedNode> = {};
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const n of this.nodes) {
      const size = Math.max(16, n.radius * 2);
      const x = n.x - size / 2;
      const y = n.y - size / 2;
      nodes[n.id] = { id: n.id, x, y, width: size, height: size, side: 'center' };
      minX = Math.min(minX, x - 36);
      minY = Math.min(minY, y - 24);
      maxX = Math.max(maxX, x + size + 36);
      maxY = Math.max(maxY, y + size + 24);
    }

    if (!Number.isFinite(minX)) {
      minX = -200;
      minY = -150;
      maxX = 200;
      maxY = 150;
    }

    const edges: LayoutEdge[] = [];
    const crossEdges: LayoutEdge[] = [];
    for (const l of this.links) {
      const src = typeof l.source === 'object' ? l.source : this.nodeById.get(l.sourceId);
      const tgt = typeof l.target === 'object' ? l.target : this.nodeById.get(l.targetId);
      if (!src || !tgt) continue;
      const item: LayoutEdge = {
        id: l.id,
        sourceId: src.id,
        targetId: tgt.id,
        colorKey: l.colorKey,
        pathD: `M ${src.x} ${src.y} L ${tgt.x} ${tgt.y}`,
        isCrossLink: l.isCrossLink,
      };
      if (l.isCrossLink) crossEdges.push(item);
      else edges.push(item);
    }

    const pad = 80;
    minX -= pad;
    minY -= pad;
    maxX += pad;
    maxY += pad;

    return {
      mode: 'galaxy',
      nodes,
      edges,
      crossEdges,
      bounds: { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
    };
  }
}

