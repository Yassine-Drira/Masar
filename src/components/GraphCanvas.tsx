import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Compass,
  Eye,
  FileCode2,
  FileText,
  Folder,
  GitBranch,
  Link2,
  Maximize2,
  Minus,
  Plus,
  Sparkles,
  Square,
} from 'lucide-react';
import { StudioTheme } from '../themes/palettes';
import { GraphLayout, MapGraph, MapNode } from '../types/graph';

interface GraphCanvasProps {
  graph: MapGraph;
  layout: GraphLayout;
  theme: StudioTheme;
  selectedId: string | null;
  collapsedIds: Set<string>;
  showCrossLinks: boolean;
  showMnemonics: boolean;
  spotlightActive: boolean;
  memoryMode: boolean;
  memoryDepthThreshold: number;
  revealedIds: Set<string>;
  focusRequest: { nodeId: string; nonce: number } | null;
  fitRequestNonce: number;
  onSelectNode: (nodeId: string | null) => void;
  onToggleCollapse: (nodeId: string) => void;
  onRevealNode: (nodeId: string) => void;
  onQuickAddChild: (parentId: string) => void;
}

function renderNodeIcon(node: MapNode, accent: string, muted: string) {
  const size = node.depth === 0 ? 16 : 14;
  if (node.depth === 0) {
    return <Compass size={size} style={{ color: accent, flexShrink: 0 }} />;
  }
  if (node.kind === 'folder') {
    return <Folder size={size} style={{ color: accent, flexShrink: 0 }} />;
  }
  if (node.kind === 'task') {
    return node.checked ? (
      <CheckSquare size={size} style={{ color: accent, flexShrink: 0 }} />
    ) : (
      <Square size={size} style={{ color: muted, flexShrink: 0 }} />
    );
  }
  if (node.kind === 'file') {
    const codeExts = new Set(['cpp', 'ts', 'tsx', 'js', 'py', 'sql', 'html', 'bat', 'json']);
    if (node.extension && codeExts.has(node.extension)) {
      return <FileCode2 size={size} style={{ color: accent, flexShrink: 0 }} />;
    }
    return <FileText size={size} style={{ color: accent, flexShrink: 0 }} />;
  }
  if (node.badges.includes('worktree')) {
    return <GitBranch size={size} style={{ color: accent, flexShrink: 0 }} />;
  }
  return <Sparkles size={size - 1} style={{ color: accent, flexShrink: 0 }} />;
}

export const GraphCanvas: React.FC<GraphCanvasProps> = ({
  graph,
  layout,
  theme,
  selectedId,
  collapsedIds,
  showCrossLinks,
  showMnemonics,
  spotlightActive,
  memoryMode,
  memoryDepthThreshold,
  revealedIds,
  focusRequest,
  fitRequestNonce,
  onSelectNode,
  onToggleCollapse,
  onRevealNode,
  onQuickAddChild,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 1000, height: 700 });
  const [transform, setTransform] = useState({ x: 80, y: 120, scale: 0.85 });
  const [isPanning, setIsPanning] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const panStart = useRef({ x: 0, y: 0, tx: 0, ty: 0, moved: false });

  // Measure viewport on resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      setViewport({ width: el.clientWidth, height: el.clientHeight });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitToScreen = useCallback(() => {
    const { bounds } = layout;
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const pad = 40;
    const scaleX = (viewport.width - pad) / bounds.width;
    const scaleY = (viewport.height - pad) / bounds.height;
    const nextScale = Math.max(0.18, Math.min(1.15, Math.min(scaleX, scaleY)));
    const nextX = (viewport.width - bounds.width * nextScale) / 2 - bounds.minX * nextScale;
    const nextY = (viewport.height - bounds.height * nextScale) / 2 - bounds.minY * nextScale;
    setTransform({ x: nextX, y: nextY, scale: nextScale });
  }, [layout, viewport.height, viewport.width]);

  // Fit on initial mount or explicit fit request
  const hasFittedOnce = useRef(false);
  useEffect(() => {
    if (!hasFittedOnce.current && viewport.width > 100) {
      hasFittedOnce.current = true;
      fitToScreen();
    }
  }, [fitToScreen, viewport.width]);

  useEffect(() => {
    if (fitRequestNonce > 0) {
      fitToScreen();
    }
  }, [fitRequestNonce, fitToScreen]);

  // Center smoothly on requested node
  useEffect(() => {
    if (!focusRequest) return;
    const pos = layout.nodes[focusRequest.nodeId];
    if (!pos) return;
    const targetScale = Math.max(transform.scale, 0.92);
    const cx = pos.x + pos.width / 2;
    const cy = pos.y + pos.height / 2;
    setTransform({
      x: viewport.width / 2 - cx * targetScale,
      y: viewport.height / 2 - cy * targetScale,
      scale: targetScale,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);

  // Compute spotlight set (selected or hovered node + ancestors + direct children + cross-link peers)
  const highlightedSet = useMemo(() => {
    const anchor = selectedId ?? (spotlightActive ? hoveredId : null);
    if (!anchor || (!spotlightActive && !selectedId)) return null;
    if (!graph.nodes[anchor]) return null;

    const set = new Set<string>();
    // Ancestors
    let curr: string | null = anchor;
    while (curr && graph.nodes[curr]) {
      set.add(curr);
      curr = graph.nodes[curr].parentId;
    }
    // Descendants (1-2 levels or full subtree of selected)
    const addSubtree = (id: string) => {
      set.add(id);
      if (!collapsedIds.has(id)) {
        for (const cid of graph.nodes[id]?.childrenIds ?? []) {
          addSubtree(cid);
        }
      }
    };
    addSubtree(anchor);

    // Cross-link peers
    for (const link of graph.crossLinks) {
      if (link.sourceId === anchor) set.add(link.targetId);
      if (link.targetId === anchor) set.add(link.sourceId);
    }
    return set;
  }, [collapsedIds, graph.crossLinks, graph.nodes, hoveredId, selectedId, spotlightActive]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setTransform((prev) => {
      const nextScale = Math.max(0.14, Math.min(2.6, prev.scale * factor));
      const worldX = (mouseX - prev.x) / prev.scale;
      const worldY = (mouseY - prev.y) / prev.scale;
      return {
        scale: nextScale,
        x: mouseX - worldX * nextScale,
        y: mouseY - worldY * nextScale,
      };
    });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    setIsPanning(true);
    panStart.current = {
      x: e.clientX,
      y: e.clientY,
      tx: transform.x,
      ty: transform.y,
      moved: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isPanning) return;
    const dx = e.clientX - panStart.current.x;
    const dy = e.clientY - panStart.current.y;
    if (Math.hypot(dx, dy) > 4) {
      panStart.current.moved = true;
    }
    setTransform((prev) => ({
      ...prev,
      x: panStart.current.tx + dx,
      y: panStart.current.ty + dy,
    }));
  };

  const handleMouseUp = () => {
    if (isPanning && !panStart.current.moved) {
      onSelectNode(null);
    }
    setIsPanning(false);
  };

  const zoomBy = (factor: number) => {
    const cx = viewport.width / 2;
    const cy = viewport.height / 2;
    setTransform((prev) => {
      const nextScale = Math.max(0.14, Math.min(2.6, prev.scale * factor));
      const worldX = (cx - prev.x) / prev.scale;
      const worldY = (cy - prev.y) / prev.scale;
      return {
        scale: nextScale,
        x: cx - worldX * nextScale,
        y: cy - worldY * nextScale,
      };
    });
  };

  // Minimap geometry
  const minimapW = 178;
  const minimapH = 116;
  const miniScale = Math.min(
    (minimapW - 14) / Math.max(1, layout.bounds.width),
    (minimapH - 14) / Math.max(1, layout.bounds.height)
  );

  // Viewport culling & Level-of-Detail for 2,000+ node scalability
  const allPositioned = useMemo(() => Object.entries(layout.nodes), [layout.nodes]);
  const enableCulling = allPositioned.length > 120;
  const overscan = 280 / Math.max(0.15, transform.scale);
  const viewMinX = -transform.x / transform.scale - overscan;
  const viewMinY = -transform.y / transform.scale - overscan;
  const viewMaxX = (viewport.width - transform.x) / transform.scale + overscan;
  const viewMaxY = (viewport.height - transform.y) / transform.scale + overscan;

  const visibleNodes = useMemo(() => {
    if (!enableCulling) return allPositioned;
    return allPositioned.filter(([, pos]) => {
      return !(
        pos.x + pos.width < viewMinX ||
        pos.x > viewMaxX ||
        pos.y + pos.height < viewMinY ||
        pos.y > viewMaxY
      );
    });
  }, [allPositioned, enableCulling, viewMaxX, viewMaxY, viewMinX, viewMinY]);

  const visibleEdges = useMemo(() => {
    if (!enableCulling) return layout.edges;
    return layout.edges.filter((edge) => {
      const s = layout.nodes[edge.sourceId];
      const t = layout.nodes[edge.targetId];
      if (!s || !t) return false;
      const minX = Math.min(s.x, t.x) - 120;
      const maxX = Math.max(s.x + s.width, t.x + t.width) + 120;
      const minY = Math.min(s.y, t.y) - 120;
      const maxY = Math.max(s.y + s.height, t.y + t.height) + 120;
      return !(maxX < viewMinX || minX > viewMaxX || maxY < viewMinY || minY > viewMaxY);
    });
  }, [enableCulling, layout.edges, layout.nodes, viewMaxX, viewMaxY, viewMinX, viewMinY]);

  const lowDetail = transform.scale < 0.34 && allPositioned.length > 150;

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => setIsPanning(false)}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: theme.canvasBg,
        backgroundImage: `radial-gradient(${theme.canvasGrid} 1.25px, transparent 1.25px)`,
        backgroundSize: `${24 * Math.max(0.4, Math.min(1.5, transform.scale))}px ${24 * Math.max(0.4, Math.min(1.5, transform.scale))}px`,
        backgroundPosition: `${transform.x}px ${transform.y}px`,
        cursor: isPanning ? 'grabbing' : 'grab',
        userSelect: 'none',
      }}
    >
      {/* Transformed World Stage */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          transformOrigin: '0 0',
          transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scale})`,
          transition: isPanning ? 'none' : 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1)',
          willChange: 'transform',
        }}
      >
        {/* SVG Edges Layer */}
        <svg
          width={layout.bounds.width}
          height={layout.bounds.height}
          viewBox={`${layout.bounds.minX} ${layout.bounds.minY} ${layout.bounds.width} ${layout.bounds.height}`}
          style={{
            position: 'absolute',
            left: layout.bounds.minX,
            top: layout.bounds.minY,
            overflow: 'visible',
            pointerEvents: 'none',
          }}
        >
          <defs>
            <marker
              id="crosslink-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
            </marker>
          </defs>

          {visibleEdges.map((edge) => {
            const palette = theme.branches[edge.colorKey];
            const isHighlighted =
              !highlightedSet ||
              (highlightedSet.has(edge.sourceId) && highlightedSet.has(edge.targetId));

            return (
              <path
                key={edge.id}
                d={edge.pathD}
                fill="none"
                stroke={palette.edge}
                strokeWidth={isHighlighted ? 2.2 : 1.5}
                strokeOpacity={isHighlighted ? 0.65 : 0.14}
                strokeLinecap="round"
                style={{ transition: 'stroke-opacity 180ms ease' }}
              />
            );
          })}

          {showCrossLinks &&
            layout.crossEdges.map((edge) => {
              const palette = theme.branches[edge.colorKey];
              const isHighlighted =
                !highlightedSet ||
                highlightedSet.has(edge.sourceId) ||
                highlightedSet.has(edge.targetId);

              return (
                <g key={edge.id} opacity={isHighlighted ? 0.92 : 0.15}>
                  <path
                    d={edge.pathD}
                    fill="none"
                    stroke={palette.accent}
                    strokeWidth={1.9}
                    strokeDasharray="6 4"
                    markerEnd="url(#crosslink-arrow)"
                  />
                </g>
              );
            })}
        </svg>

        {/* HTML Nodes Layer (Viewport-Virtualised) */}
        {visibleNodes.map(([id, pos]) => {
          const node = graph.nodes[id];
          if (!node) return null;

          const isRoot = node.depth === 0;
          const isSelected = selectedId === id;
          const isHovered = hoveredId === id;
          const isCollapsed = collapsedIds.has(id);
          const hasChildren = node.childrenIds.length > 0;
          const palette = theme.branches[node.branchColor];

          const isDimmed = highlightedSet !== null && !highlightedSet.has(id);
          const isBlurred =
            memoryMode && node.depth >= memoryDepthThreshold && !revealedIds.has(id);

          const cardBg = isRoot
            ? theme.rootBg
            : theme.isDark
              ? `linear-gradient(135deg, rgba(17, 24, 39, 0.94), rgba(17, 24, 39, 0.88)), ${palette.softBg}`
              : `linear-gradient(135deg, #ffffff, #ffffff), ${palette.softBg}`;

          return (
            <div
              key={id}
              className="node-card"
              onMouseDown={(e) => e.stopPropagation()}
              onMouseEnter={() => setHoveredId(id)}
              onMouseLeave={() => setHoveredId((prev) => (prev === id ? null : prev))}
              onClick={(e) => {
                e.stopPropagation();
                if (isBlurred) {
                  onRevealNode(id);
                }
                onSelectNode(id);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (hasChildren) onToggleCollapse(id);
              }}
              style={{
                position: 'absolute',
                left: pos.x,
                top: pos.y,
                width: pos.width,
                height: pos.height,
                borderRadius: isRoot ? 14 : 10,
                background: isRoot ? theme.rootBg : theme.isDark ? '#121926' : '#ffffff',
                border: `${isSelected ? 2 : isRoot ? 1.8 : 1.2}px solid ${
                  isSelected
                    ? palette.accent
                    : isHovered
                      ? palette.accent
                      : isRoot
                        ? theme.rootBorder
                        : palette.border
                }`,
                boxShadow: isSelected
                  ? `0 0 0 3px ${palette.glow}, 0 10px 26px rgba(0,0,0,0.35)`
                  : isRoot
                    ? `0 12px 32px rgba(0,0,0,0.35), 0 0 24px ${palette.glow}`
                    : theme.isDark
                      ? '0 4px 14px rgba(0,0,0,0.28)'
                      : '0 2px 10px rgba(15, 23, 42, 0.06)',
                opacity: isDimmed ? 0.22 : 1,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                padding: '0 10px 0 13px',
                gap: 7,
                overflow: 'hidden',
                transition: 'opacity 180ms ease, border-color 150ms ease, box-shadow 150ms ease',
              }}
            >
              {/* Soft branch tint overlay */}
              {!isRoot && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: palette.softBg,
                    pointerEvents: 'none',
                  }}
                />
              )}
              {isRoot && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: cardBg,
                    pointerEvents: 'none',
                  }}
                />
              )}

              {/* Left color bar */}
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 4,
                  bottom: 4,
                  width: isRoot ? 5 : 3.5,
                  borderRadius: '0 3px 3px 0',
                  backgroundColor: palette.accent,
                }}
              />

              {/* Icon */}
              <div style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center' }}>
                {renderNodeIcon(node, palette.accent, theme.textMuted)}
              </div>

              {/* Text + Note */}
              <div
                style={{
                  position: 'relative',
                  zIndex: 1,
                  flex: 1,
                  minWidth: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    minWidth: 0,
                  }}
                >
                  {showMnemonics && node.depth > 0 && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        fontFamily: "'JetBrains Mono', monospace",
                        color: palette.accent,
                        opacity: 0.9,
                        flexShrink: 0,
                      }}
                    >
                      {node.mnemonicIndex}
                    </span>
                  )}

                  <span
                    className={isBlurred ? 'memory-blurred' : undefined}
                    dir="auto"
                    style={{
                      fontSize: isRoot ? 13.5 : node.depth === 1 ? 12.5 : 11.8,
                      fontWeight: isRoot ? 700 : node.depth === 1 ? 600 : 500,
                      color: isRoot ? theme.rootText : theme.textPrimary,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      textDecoration: node.checked ? 'line-through' : 'none',
                    }}
                  >
                    {node.label}
                    {node.kind === 'folder' ? '/' : ''}
                  </span>
                </div>

                {node.note && !lowDetail && (
                  <div
                    className={isBlurred ? 'memory-blurred' : undefined}
                    dir="auto"
                    style={{
                      fontSize: 10,
                      color: isRoot ? 'rgba(248,250,252,0.72)' : theme.textMuted,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      marginTop: 1,
                    }}
                  >
                    {node.note}
                  </div>
                )}
              </div>

              {/* Badges / Extension pill */}
              {!isBlurred && !lowDetail && (node.badges.length > 0 || node.extension) && (
                <div
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    flexShrink: 0,
                  }}
                >
                  {node.badges.slice(0, 1).map((b) => (
                    <span
                      key={b}
                      style={{
                        fontSize: 9.5,
                        fontWeight: 600,
                        padding: '1px 5px',
                        borderRadius: 5,
                        backgroundColor: theme.isDark
                          ? 'rgba(255,255,255,0.08)'
                          : 'rgba(15,23,42,0.06)',
                        color: palette.accent,
                        border: `1px solid ${palette.border}`,
                      }}
                    >
                      {b}
                    </span>
                  ))}
                  {node.extension && node.badges.length === 0 && (
                    <span
                      style={{
                        fontSize: 9.5,
                        fontWeight: 600,
                        fontFamily: "'JetBrains Mono', monospace",
                        padding: '1px 5px',
                        borderRadius: 5,
                        backgroundColor: theme.isDark
                          ? 'rgba(255,255,255,0.06)'
                          : 'rgba(15,23,42,0.05)',
                        color: theme.textSecondary,
                      }}
                    >
                      .{node.extension}
                    </span>
                  )}
                </div>
              )}

              {/* Blur indicator eye */}
              {isBlurred && (
                <Eye
                  size={12}
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    color: palette.accent,
                    opacity: 0.85,
                    flexShrink: 0,
                  }}
                />
              )}

              {/* Quick + Add Child button on hover/select */}
              {(isSelected || isHovered) && !isBlurred && (
                <button
                  type="button"
                  title="Add child node (Tab)"
                  onClick={(e) => {
                    e.stopPropagation();
                    onQuickAddChild(id);
                  }}
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: `1px solid ${palette.border}`,
                    background: theme.isDark ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.95)',
                    color: palette.accent,
                    borderRadius: 999,
                    width: 18,
                    height: 18,
                    padding: 0,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <Plus size={11} />
                </button>
              )}

              {/* Collapse / Expand button */}
              {hasChildren && (
                <button
                  type="button"
                  title={isCollapsed ? 'Expand branch' : 'Collapse branch'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleCollapse(id);
                  }}
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 2,
                    border: `1px solid ${palette.border}`,
                    background: theme.isDark ? 'rgba(15,23,42,0.75)' : 'rgba(255,255,255,0.9)',
                    color: palette.accent,
                    borderRadius: 999,
                    padding: isCollapsed ? '1px 6px' : '2px',
                    fontSize: 10,
                    fontWeight: 600,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  {isCollapsed ? (
                    <>
                      <ChevronRight size={11} />
                      <span>+{graph.subtreeCounts[id] ?? node.childrenIds.length}</span>
                    </>
                  ) : (
                    <ChevronDown size={11} />
                  )}
                </button>
              )}
            </div>
          );
        })}

        {/* Cross-link floating badges */}
        {showCrossLinks &&
          layout.crossEdges.map((edge) => {
            const src = layout.nodes[edge.sourceId];
            const tgt = layout.nodes[edge.targetId];
            if (!src || !tgt || !edge.label) return null;
            const palette = theme.branches[edge.colorKey];
            const sx = src.x + src.width / 2;
            const sy = src.y + src.height / 2;
            const tx = tgt.x + tgt.width / 2;
            const ty = tgt.y + tgt.height / 2;
            const dist = Math.hypot(tx - sx, ty - sy) || 1;
            const normX = -(ty - sy) / dist;
            const normY = (tx - sx) / dist;
            const bow = Math.min(110, dist * 0.22) * 0.5;
            const mx = (sx + tx) / 2 + normX * bow;
            const my = (sy + ty) / 2 + normY * bow;

            const isDimmed =
              highlightedSet !== null &&
              !highlightedSet.has(edge.sourceId) &&
              !highlightedSet.has(edge.targetId);

            return (
              <div
                key={`lbl_${edge.id}`}
                style={{
                  position: 'absolute',
                  left: mx,
                  top: my,
                  transform: 'translate(-50%, -50%)',
                  pointerEvents: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 10,
                  fontWeight: 600,
                  padding: '2px 7px',
                  borderRadius: 999,
                  background: theme.surfaceElevated,
                  border: `1px solid ${palette.border}`,
                  color: palette.accent,
                  opacity: isDimmed ? 0.15 : 0.92,
                  boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                  whiteSpace: 'nowrap',
                }}
              >
                <Link2 size={10} />
                <span>{edge.label}</span>
              </div>
            );
          })}
      </div>

      {/* Bottom-Left Zoom HUD */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          left: 14,
          bottom: 14,
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: '5px 7px',
          borderRadius: 11,
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
          boxShadow: '0 8px 24px rgba(0,0,0,0.24)',
          zIndex: 20,
        }}
      >
        <button
          type="button"
          onClick={() => zoomBy(0.84)}
          title="Zoom out"
          style={{
            background: 'transparent',
            border: 'none',
            color: theme.textSecondary,
            cursor: 'pointer',
            padding: 5,
            display: 'flex',
            borderRadius: 6,
          }}
        >
          <Minus size={14} />
        </button>
        <span
          style={{
            fontSize: 11.5,
            fontWeight: 600,
            fontFamily: "'JetBrains Mono', monospace",
            color: theme.textSecondary,
            minWidth: 44,
            textAlign: 'center',
          }}
        >
          {Math.round(transform.scale * 100)}%
        </span>
        <button
          type="button"
          onClick={() => zoomBy(1.18)}
          title="Zoom in"
          style={{
            background: 'transparent',
            border: 'none',
            color: theme.textSecondary,
            cursor: 'pointer',
            padding: 5,
            display: 'flex',
            borderRadius: 6,
          }}
        >
          <Plus size={14} />
        </button>
        <div
          style={{
            width: 1,
            height: 16,
            backgroundColor: theme.surfaceBorder,
            margin: '0 2px',
          }}
        />
        <button
          type="button"
          onClick={fitToScreen}
          title="Fit graph to screen"
          style={{
            background: 'transparent',
            border: 'none',
            color: theme.textPrimary,
            cursor: 'pointer',
            padding: '4px 7px',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 11.5,
            fontWeight: 500,
            borderRadius: 6,
          }}
        >
          <Maximize2 size={13} />
          <span>Fit</span>
        </button>
      </div>

      {/* Bottom-Right Minimap */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const mx = e.clientX - rect.left - 7;
          const my = e.clientY - rect.top - 7;
          const worldX = layout.bounds.minX + mx / miniScale;
          const worldY = layout.bounds.minY + my / miniScale;
          setTransform((prev) => ({
            ...prev,
            x: viewport.width / 2 - worldX * prev.scale,
            y: viewport.height / 2 - worldY * prev.scale,
          }));
        }}
        title="Click anywhere on minimap to navigate"
        style={{
          position: 'absolute',
          right: 14,
          bottom: 14,
          width: minimapW,
          height: minimapH,
          borderRadius: 11,
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
          boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
          overflow: 'hidden',
          cursor: 'crosshair',
          zIndex: 20,
        }}
      >
        <svg width={minimapW} height={minimapH}>
          <g transform={`translate(7, 7)`}>
            {Object.entries(layout.nodes).map(([id, pos]) => {
              const n = graph.nodes[id];
              const color = theme.branches[n.branchColor].accent;
              return (
                <rect
                  key={`mm_${id}`}
                  x={(pos.x - layout.bounds.minX) * miniScale}
                  y={(pos.y - layout.bounds.minY) * miniScale}
                  width={Math.max(3, pos.width * miniScale)}
                  height={Math.max(2, pos.height * miniScale)}
                  rx={1}
                  fill={id === selectedId ? '#ffffff' : color}
                  opacity={id === selectedId ? 1 : 0.78}
                />
              );
            })}
            {/* Current viewport rectangle */}
            <rect
              x={((-transform.x / transform.scale) - layout.bounds.minX) * miniScale}
              y={((-transform.y / transform.scale) - layout.bounds.minY) * miniScale}
              width={(viewport.width / transform.scale) * miniScale}
              height={(viewport.height / transform.scale) * miniScale}
              fill="rgba(56, 189, 248, 0.08)"
              stroke="#38bdf8"
              strokeWidth={1.2}
              rx={2}
            />
          </g>
        </svg>
      </div>
    </div>
  );
};

