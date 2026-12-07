import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Compass,
  Crop,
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
import { exportToSVG } from '../exporters/exporters';
import { StudioTheme } from '../themes/palettes';
import { GraphLayout, MapGraph, MapNode, PaletteColorKey } from '../types/graph';
import { RegionRect, ScreenshotRegionSelector } from './ScreenshotRegionSelector';

interface GraphCanvasProps {
  graph: MapGraph;
  layout: GraphLayout;
  theme: StudioTheme;
  selectedId: string | null;
  collapsedIds: Set<string>;
  showCrossLinks: boolean;
  crossLinkMode?: 'smart' | 'all' | 'off';
  showMnemonics: boolean;
  spotlightActive: boolean;
  memoryMode: boolean;
  memoryDepthThreshold: number;
  revealedIds: Set<string>;
  focusRequest: { nodeId: string; nonce: number } | null;
  fitRequestNonce: number;
  customHighlightIds?: string[] | null;
  onSelectNode: (nodeId: string | null) => void;
  onToggleCollapse: (nodeId: string) => void;
  onRevealNode: (nodeId: string) => void;
  onQuickAddChild: (parentId: string) => void;
  onNodeContextMenu?: (nodeId: string, clientX: number, clientY: number) => void;
}

interface TransformState {
  x: number;
  y: number;
  scale: number;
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

const MINIMAP_W = 178;
const MINIMAP_H = 116;

export const GraphCanvas: React.FC<GraphCanvasProps> = ({
  graph,
  layout,
  theme,
  selectedId,
  collapsedIds,
  showCrossLinks,
  crossLinkMode = 'smart',
  showMnemonics,
  spotlightActive,
  memoryMode,
  memoryDepthThreshold,
  revealedIds,
  focusRequest,
  fitRequestNonce,
  customHighlightIds,
  onSelectNode,
  onToggleCollapse,
  onRevealNode,
  onQuickAddChild,
  onNodeContextMenu,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const edgeCanvasRef = useRef<HTMLCanvasElement>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement>(null);
  const minimapRectRef = useRef<HTMLDivElement>(null);
  const zoomLabelRef = useRef<HTMLSpanElement>(null);

  const [viewport, setViewport] = useState({ width: 1000, height: 700 });
  // Committed transform triggers culling/LOD updates only after pan/zoom settles
  const [committedTransform, setCommittedTransform] = useState<TransformState>({
    x: 80,
    y: 120,
    scale: 0.85,
  });

  // Live transform mutates GPU stage + canvas directly via rAF (0 React re-renders during drag/wheel)
  const liveTransform = useRef<TransformState>({ x: 80, y: 120, scale: 0.85 });
  const rafPending = useRef(false);
  const wheelSettleTimer = useRef<number | null>(null);
  const isPanningRef = useRef(false);
  const [isPanningUI, setIsPanningUI] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [snipping, setSnipping] = useState(false);
  const panStart = useRef({ x: 0, y: 0, tx: 0, ty: 0, moved: false });

  const allPositioned = useMemo(() => Object.entries(layout.nodes), [layout.nodes]);
  const isLargeGraph = allPositioned.length > 180;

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

  // Compute spotlight set (custom shortest path OR selected/hovered node + ancestors + subtree + cross-links)
  const highlightedSet = useMemo(() => {
    if (customHighlightIds && customHighlightIds.length > 0) {
      return new Set<string>(customHighlightIds);
    }
    const anchor = selectedId ?? (spotlightActive && !isPanningUI ? hoveredId : null);
    if (!anchor || (!spotlightActive && !selectedId)) return null;
    if (!graph.nodes[anchor]) return null;

    const set = new Set<string>();
    const subtreeIds = new Set<string>();
    let curr: string | null = anchor;
    while (curr && graph.nodes[curr]) {
      set.add(curr);
      curr = graph.nodes[curr].parentId;
    }
    const addSubtree = (id: string) => {
      set.add(id);
      subtreeIds.add(id);
      if (!collapsedIds.has(id)) {
        for (const cid of graph.nodes[id]?.childrenIds ?? []) {
          addSubtree(cid);
        }
      }
    };
    addSubtree(anchor);

    // Light up all cross-link endpoints connected to the anchor or its visible subtree
    for (const link of graph.crossLinks) {
      if (subtreeIds.has(link.sourceId)) set.add(link.targetId);
      if (subtreeIds.has(link.targetId)) set.add(link.sourceId);
    }
    return set;
  }, [collapsedIds, customHighlightIds, graph.crossLinks, graph.nodes, hoveredId, isPanningUI, selectedId, spotlightActive]);

  const handleRegionCapture = useCallback(
    (rect: RegionRect) => {
      setSnipping(false);
      const { x, y, scale } = liveTransform.current;
      const wx = (rect.x - x) / scale;
      const wy = (rect.y - y) / scale;
      const ww = rect.width / scale;
      const wh = rect.height / scale;

      // Build cropped SVG from deterministic vector exporter
      const fullSvg = exportToSVG(graph, layout, theme, { showCrossLinks, showMnemonics });
      const croppedSvg = fullSvg
        .replace(/viewBox="[^"]*"/, `viewBox="${wx} ${wy} ${ww} ${wh}"`)
        .replace(/width="[^"]*"/, `width="${Math.ceil(rect.width * 2)}"`)
        .replace(/height="[^"]*"/, `height="${Math.ceil(rect.height * 2)}"`);

      const blob = new Blob([croppedSvg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(rect.width * 2);
        canvas.height = Math.ceil(rect.height * 2);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const pngUrl = canvas.toDataURL('image/png');
          const a = document.createElement('a');
          a.href = pngUrl;
          a.download = `mapgraph-region-${Date.now()}.png`;
          a.click();
        }
        URL.revokeObjectURL(url);
      };
      img.src = url;
    },
    [graph, layout, showCrossLinks, showMnemonics, theme]
  );

  // Pre-build Path2D batches grouped by branch color once per layout change (renders 2000 edges in <1ms)
  const edgeBatches = useMemo(() => {
    const byColor = new Map<PaletteColorKey, Path2D>();
    for (const edge of layout.edges) {
      let p = byColor.get(edge.colorKey);
      if (!p) {
        p = new Path2D();
        byColor.set(edge.colorKey, p);
      }
      p.addPath(new Path2D(edge.pathD));
    }
    const crossByColor = new Map<PaletteColorKey, Path2D>();
    for (const edge of layout.crossEdges) {
      let p = crossByColor.get(edge.colorKey);
      if (!p) {
        p = new Path2D();
        crossByColor.set(edge.colorKey, p);
      }
      p.addPath(new Path2D(edge.pathD));
    }
    return { byColor, crossByColor };
  }, [layout.crossEdges, layout.edges]);

  const miniScale = Math.min(
    (MINIMAP_W - 14) / Math.max(1, layout.bounds.width),
    (MINIMAP_H - 14) / Math.max(1, layout.bounds.height)
  );

  // Draw static minimap canvas once per layout/theme/selection change
  useEffect(() => {
    const canvas = minimapCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = MINIMAP_W * dpr;
    canvas.height = MINIMAP_H * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, MINIMAP_W, MINIMAP_H);
    ctx.translate(7, 7);

    for (const [id, pos] of allPositioned) {
      const n = graph.nodes[id];
      if (!n) continue;
      ctx.fillStyle = id === selectedId ? '#ffffff' : theme.branches[n.branchColor].accent;
      ctx.globalAlpha = id === selectedId ? 1 : 0.78;
      ctx.fillRect(
        (pos.x - layout.bounds.minX) * miniScale,
        (pos.y - layout.bounds.minY) * miniScale,
        Math.max(2.5, pos.width * miniScale),
        Math.max(2, pos.height * miniScale)
      );
    }
  }, [allPositioned, graph.nodes, layout.bounds.minX, layout.bounds.minY, miniScale, selectedId, theme]);

  // Draw crisp edges (and nodes when zoomed out on large graphs) onto viewport-sized <canvas>
  const drawEdges = useCallback(() => {
    const canvas = edgeCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.max(1, Math.floor(viewport.width * dpr));
    const targetH = Math.max(1, Math.floor(viewport.height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { x, y, scale } = liveTransform.current;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, targetW, targetH);

    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * x, dpr * y);
    ctx.lineCap = 'round';

    const invScale = 1 / Math.max(0.2, scale);
    const baseWidth = Math.min(2.6, Math.max(1.2, 2.0 * Math.pow(invScale, 0.35)));

    if (!highlightedSet) {
      ctx.lineWidth = baseWidth;
      ctx.globalAlpha = 0.62;
      for (const [colorKey, path2d] of edgeBatches.byColor) {
        ctx.strokeStyle = theme.branches[colorKey].edge;
        ctx.stroke(path2d);
      }
    } else {
      ctx.lineWidth = baseWidth * 0.85;
      ctx.globalAlpha = 0.13;
      for (const [colorKey, path2d] of edgeBatches.byColor) {
        ctx.strokeStyle = theme.branches[colorKey].edge;
        ctx.stroke(path2d);
      }

      ctx.lineWidth = baseWidth * 1.2;
      ctx.globalAlpha = 0.85;
      for (const edge of layout.edges) {
        if (highlightedSet.has(edge.sourceId) && highlightedSet.has(edge.targetId)) {
          ctx.strokeStyle = theme.branches[edge.colorKey].edge;
          ctx.stroke(new Path2D(edge.pathD));
        }
      }
    }

    const activeLinkMode = !showCrossLinks || crossLinkMode === 'off' ? 'off' : crossLinkMode;

    if (activeLinkMode !== 'off' && layout.crossEdges.length > 0) {
      const manyLinks = layout.crossEdges.length > 8;
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = baseWidth * 0.95;

      if (!highlightedSet) {
        ctx.globalAlpha = activeLinkMode === 'smart' && manyLinks ? 0.1 : 0.85;
        for (const [colorKey, path2d] of edgeBatches.crossByColor) {
          ctx.strokeStyle = theme.branches[colorKey].accent;
          ctx.stroke(path2d);
        }
      } else {
        for (const edge of layout.crossEdges) {
          // Only light up cross-links whose BOTH endpoints are part of the active focus/spotlight
          const active = highlightedSet.has(edge.sourceId) && highlightedSet.has(edge.targetId);
          if (activeLinkMode === 'smart' && manyLinks && !active) continue;
          ctx.globalAlpha = active ? 0.95 : 0.12;
          ctx.strokeStyle = theme.branches[edge.colorKey].accent;
          ctx.stroke(new Path2D(edge.pathD));
        }
      }
      ctx.setLineDash([]);
    }

    // Fast <canvas> node-pill rendering when zoomed out on big graphs (eliminates 500-2000 HTML DOM nodes)
    if (isLargeGraph && scale < 0.35) {
      const cardFill = theme.isDark ? '#151f30' : '#ffffff';
      const showText = scale >= 0.2;
      if (showText) {
        ctx.font = '500 11px Inter, sans-serif';
        ctx.textBaseline = 'middle';
      }
      for (const [id, pos] of allPositioned) {
        const node = graph.nodes[id];
        if (!node) continue;
        const palette = theme.branches[node.branchColor];
        const dimmed = highlightedSet !== null && !highlightedSet.has(id);
        ctx.globalAlpha = dimmed ? 0.2 : 0.96;

        ctx.fillStyle = node.depth === 0 ? '#0f172a' : cardFill;
        ctx.fillRect(pos.x, pos.y, pos.width, pos.height);

        ctx.strokeStyle = id === selectedId ? '#ffffff' : palette.border;
        ctx.lineWidth = id === selectedId ? baseWidth * 1.4 : baseWidth * 0.7;
        ctx.strokeRect(pos.x, pos.y, pos.width, pos.height);

        ctx.fillStyle = palette.accent;
        ctx.fillRect(pos.x, pos.y + 3, 5, Math.max(4, pos.height - 6));

        if (showText) {
          ctx.fillStyle = theme.textPrimary;
          const lbl = node.label.length > 26 ? `${node.label.slice(0, 25)}…` : node.label;
          ctx.fillText(lbl, pos.x + 11, pos.y + pos.height / 2);
        }
      }
    }

    ctx.globalAlpha = 1;
  }, [allPositioned, crossLinkMode, edgeBatches, graph.nodes, highlightedSet, isLargeGraph, layout.crossEdges, layout.edges, selectedId, showCrossLinks, theme, viewport.height, viewport.width]);

  // Apply live transform directly to DOM + canvas + minimap box in rAF (no React re-render)
  const applyVisualTransform = useCallback(() => {
    const { x, y, scale } = liveTransform.current;
    if (stageRef.current) {
      stageRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
    }
    if (zoomLabelRef.current) {
      zoomLabelRef.current.textContent = `${Math.round(scale * 100)}%`;
    }
    if (minimapRectRef.current) {
      const rx = 7 + (-x / scale - layout.bounds.minX) * miniScale;
      const ry = 7 + (-y / scale - layout.bounds.minY) * miniScale;
      const rw = (viewport.width / scale) * miniScale;
      const rh = (viewport.height / scale) * miniScale;
      minimapRectRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      minimapRectRef.current.style.width = `${Math.max(8, rw)}px`;
      minimapRectRef.current.style.height = `${Math.max(6, rh)}px`;
    }
    drawEdges();
  }, [drawEdges, layout.bounds.minX, layout.bounds.minY, miniScale, viewport.height, viewport.width]);

  const scheduleFrame = useCallback(() => {
    if (rafPending.current) return;
    rafPending.current = true;
    requestAnimationFrame(() => {
      rafPending.current = false;
      applyVisualTransform();
    });
  }, [applyVisualTransform]);

  // Redraw canvas & sync transform when layout/theme/spotlight/viewport updates
  useEffect(() => {
    applyVisualTransform();
  }, [applyVisualTransform]);

  const setTransformSmooth = useCallback(
    (next: TransformState) => {
      liveTransform.current = next;
      setCommittedTransform(next);
      applyVisualTransform();
    },
    [applyVisualTransform]
  );

  const fitToScreen = useCallback(() => {
    const { bounds } = layout;
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const pad = 40;
    const scaleX = (viewport.width - pad) / bounds.width;
    const scaleY = (viewport.height - pad) / bounds.height;
    const nextScale = Math.max(0.1, Math.min(1.15, Math.min(scaleX, scaleY)));
    const nextX = (viewport.width - bounds.width * nextScale) / 2 - bounds.minX * nextScale;
    const nextY = (viewport.height - bounds.height * nextScale) / 2 - bounds.minY * nextScale;
    setTransformSmooth({ x: nextX, y: nextY, scale: nextScale });
  }, [layout, setTransformSmooth, viewport.height, viewport.width]);

  // Fit on initial mount or explicit fit request (never re-trigger on hover/selection callback changes)
  const hasFittedOnce = useRef(false);
  const lastHandledFitNonce = useRef(0);
  const fitToScreenRef = useRef(fitToScreen);
  fitToScreenRef.current = fitToScreen;

  useEffect(() => {
    if (!hasFittedOnce.current && viewport.width > 100) {
      hasFittedOnce.current = true;
      fitToScreenRef.current();
    }
  }, [viewport.width]);

  useEffect(() => {
    if (fitRequestNonce > 0 && fitRequestNonce !== lastHandledFitNonce.current) {
      lastHandledFitNonce.current = fitRequestNonce;
      fitToScreenRef.current();
    }
  }, [fitRequestNonce]);

  // Center on requested node
  useEffect(() => {
    if (!focusRequest) return;
    const pos = layout.nodes[focusRequest.nodeId];
    if (!pos) return;
    const targetScale = Math.max(liveTransform.current.scale, 0.92);
    const cx = pos.x + pos.width / 2;
    const cy = pos.y + pos.height / 2;
    setTransformSmooth({
      x: viewport.width / 2 - cx * targetScale,
      y: viewport.height / 2 - cy * targetScale,
      scale: targetScale,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;

    const prev = liveTransform.current;
    const nextScale = Math.max(0.08, Math.min(2.6, prev.scale * factor));
    const worldX = (mouseX - prev.x) / prev.scale;
    const worldY = (mouseY - prev.y) / prev.scale;

    liveTransform.current = {
      scale: nextScale,
      x: mouseX - worldX * nextScale,
      y: mouseY - worldY * nextScale,
    };
    scheduleFrame();

    if (wheelSettleTimer.current) window.clearTimeout(wheelSettleTimer.current);
    wheelSettleTimer.current = window.setTimeout(() => {
      setCommittedTransform({ ...liveTransform.current });
    }, 120);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    isPanningRef.current = true;
    setIsPanningUI(true);
    panStart.current = {
      x: e.clientX,
      y: e.clientY,
      tx: liveTransform.current.x,
      ty: liveTransform.current.y,
      moved: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isPanningRef.current) return;
    const dx = e.clientX - panStart.current.x;
    const dy = e.clientY - panStart.current.y;
    if (Math.hypot(dx, dy) > 4) {
      panStart.current.moved = true;
    }
    liveTransform.current = {
      ...liveTransform.current,
      x: panStart.current.tx + dx,
      y: panStart.current.ty + dy,
    };
    scheduleFrame();
  };

  const finishPan = (e?: React.MouseEvent) => {
    if (!isPanningRef.current) return;
    isPanningRef.current = false;
    setIsPanningUI(false);
    if (!panStart.current.moved) {
      // If zoomed out in <canvas> node mode, hit-test clicked node and zoom into it
      if (e && isLargeGraph && liveTransform.current.scale < 0.35) {
        const rect = containerRef.current?.getBoundingClientRect();
        if (rect) {
          const { x, y, scale } = liveTransform.current;
          const wx = (e.clientX - rect.left - x) / scale;
          const wy = (e.clientY - rect.top - y) / scale;
          const hit = allPositioned.find(
            ([, pos]) =>
              wx >= pos.x && wx <= pos.x + pos.width && wy >= pos.y && wy <= pos.y + pos.height
          );
          if (hit) {
            const [hitId, pos] = hit;
            onSelectNode(hitId);
            const targetScale = 0.88;
            setTransformSmooth({
              x: viewport.width / 2 - (pos.x + pos.width / 2) * targetScale,
              y: viewport.height / 2 - (pos.y + pos.height / 2) * targetScale,
              scale: targetScale,
            });
            return;
          }
        }
      }
      onSelectNode(null);
    } else {
      setCommittedTransform({ ...liveTransform.current });
    }
  };

  const zoomBy = (factor: number) => {
    const cx = viewport.width / 2;
    const cy = viewport.height / 2;
    const prev = liveTransform.current;
    const nextScale = Math.max(0.08, Math.min(2.6, prev.scale * factor));
    const worldX = (cx - prev.x) / prev.scale;
    const worldY = (cy - prev.y) / prev.scale;
    setTransformSmooth({
      scale: nextScale,
      x: cx - worldX * nextScale,
      y: cy - worldY * nextScale,
    });
  };

  // Viewport culling & Level-of-Detail based on committedTransform
  const enableCulling = allPositioned.length > 100;
  const overscan = 320 / Math.max(0.1, committedTransform.scale);
  const viewMinX = -committedTransform.x / committedTransform.scale - overscan;
  const viewMinY = -committedTransform.y / committedTransform.scale - overscan;
  const viewMaxX = (viewport.width - committedTransform.x) / committedTransform.scale + overscan;
  const viewMaxY = (viewport.height - committedTransform.y) / committedTransform.scale + overscan;

  // Low-detail fast <canvas> rendering when zoomed out on big graphs (0 HTML card DOM elements)
  const lowDetail = committedTransform.scale < 0.35 && isLargeGraph;

  const visibleNodes = useMemo(() => {
    if (lowDetail) return [];
    if (!enableCulling) return allPositioned;
    return allPositioned.filter(([, pos]) => {
      return !(
        pos.x + pos.width < viewMinX ||
        pos.x > viewMaxX ||
        pos.y + pos.height < viewMinY ||
        pos.y > viewMaxY
      );
    });
  }, [allPositioned, enableCulling, lowDetail, viewMaxX, viewMaxY, viewMinX, viewMinY]);

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={finishPan}
      onMouseLeave={finishPan}
      onContextMenu={(e) => {
        if (!onNodeContextMenu) return;
        if (isLargeGraph && liveTransform.current.scale < 0.35) {
          const rect = containerRef.current?.getBoundingClientRect();
          if (rect) {
            const { x, y, scale } = liveTransform.current;
            const wx = (e.clientX - rect.left - x) / scale;
            const wy = (e.clientY - rect.top - y) / scale;
            const hit = allPositioned.find(
              ([, pos]) =>
                wx >= pos.x && wx <= pos.x + pos.width && wy >= pos.y && wy <= pos.y + pos.height
            );
            if (hit) {
              e.preventDefault();
              onSelectNode(hit[0]);
              onNodeContextMenu(hit[0], e.clientX, e.clientY);
            }
          }
        }
      }}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: theme.canvasBg,
        backgroundImage: `radial-gradient(${theme.canvasGrid} 1.25px, transparent 1.25px)`,
        backgroundSize: '24px 24px',
        cursor: isPanningUI ? 'grabbing' : 'grab',
        userSelect: 'none',
      }}
    >
      {/* Hardware-Accelerated <canvas> Edge Layer (renders 2,000+ Bezier curves in <1ms) */}
      <canvas
        ref={edgeCanvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      />

      {/* GPU-Transformed HTML Nodes Stage */}
      <div
        ref={stageRef}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          transformOrigin: '0 0',
          transform: `translate3d(${liveTransform.current.x}px, ${liveTransform.current.y}px, 0) scale(${liveTransform.current.scale})`,
          willChange: 'transform',
          pointerEvents: isPanningUI ? 'none' : 'auto',
        }}
      >
        {visibleNodes.map(([id, pos]) => {
          const node = graph.nodes[id];
          if (!node) return null;

          const isRoot = node.depth === 0;
          const isSelected = selectedId === id;
          const isHovered = !isPanningUI && hoveredId === id;
          const isCollapsed = collapsedIds.has(id);
          const hasChildren = node.childrenIds.length > 0;
          const palette = theme.branches[node.branchColor];

          const isDimmed = highlightedSet !== null && !highlightedSet.has(id);
          const isBlurred =
            memoryMode && node.depth >= memoryDepthThreshold && !revealedIds.has(id);

          return (
            <div
              key={id}
              className="node-card"
              onMouseDown={(e) => e.stopPropagation()}
              onMouseEnter={() => {
                if (!isPanningRef.current) setHoveredId(id);
              }}
              onMouseLeave={() => {
                if (!isPanningRef.current) setHoveredId((prev) => (prev === id ? null : prev));
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (isBlurred) onRevealNode(id);
                onSelectNode(id);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (hasChildren) onToggleCollapse(id);
              }}
              onContextMenu={(e) => {
                if (!onNodeContextMenu) return;
                e.preventDefault();
                e.stopPropagation();
                onSelectNode(id);
                onNodeContextMenu(id, e.clientX, e.clientY);
              }}
              style={{
                position: 'absolute',
                left: pos.x,
                top: pos.y,
                width: pos.width,
                height: pos.height,
                borderRadius: isRoot ? 14 : lowDetail ? 6 : 10,
                background: isRoot
                  ? theme.rootBg
                  : lowDetail
                    ? theme.isDark
                      ? '#151f30'
                      : '#ffffff'
                    : theme.isDark
                      ? '#121926'
                      : '#ffffff',
                border: `${isSelected ? 2 : isRoot ? 1.8 : 1.2}px solid ${
                  isSelected || isHovered
                    ? palette.accent
                    : isRoot
                      ? theme.rootBorder
                      : palette.border
                }`,
                boxShadow:
                  lowDetail && !isSelected
                    ? 'none'
                    : isSelected
                      ? `0 0 0 3px ${palette.glow}, 0 10px 24px rgba(0,0,0,0.35)`
                      : isRoot
                        ? `0 10px 28px rgba(0,0,0,0.32)`
                        : theme.isDark
                          ? '0 3px 10px rgba(0,0,0,0.22)'
                          : '0 2px 8px rgba(15, 23, 42, 0.05)',
                opacity: isDimmed ? 0.22 : 1,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                padding: lowDetail ? '0 8px 0 10px' : '0 10px 0 13px',
                gap: 7,
                overflow: 'hidden',
                contain: 'layout style paint',
              }}
            >
              {!isRoot && !lowDetail && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: palette.softBg,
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

              {/* Icon (hidden in lowDetail zoom-out for maximum FPS) */}
              {!lowDetail && (
                <div style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center' }}>
                  {renderNodeIcon(node, palette.accent, theme.textMuted)}
                </div>
              )}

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
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                  {showMnemonics && node.depth > 0 && !lowDetail && (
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

              {hasChildren && (!lowDetail || isCollapsed) && (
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

        {/* Cross-link floating badges (auto-decluttered when > 8 dependencies) */}
        {showCrossLinks &&
          crossLinkMode !== 'off' &&
          !lowDetail &&
          layout.crossEdges.map((edge) => {
            const src = layout.nodes[edge.sourceId];
            const tgt = layout.nodes[edge.targetId];
            if (!src || !tgt || !edge.label) return null;

            const isEdgeHighlighted =
              highlightedSet !== null &&
              highlightedSet.has(edge.sourceId) &&
              highlightedSet.has(edge.targetId);

            // In multi-dependency graphs (> 8 links), only show floating pills for active/focused links
            if (layout.crossEdges.length > 8 && !isEdgeHighlighted) return null;

            const palette = theme.branches[edge.colorKey];
            const mx = edge.labelX ?? (src.x + src.width / 2 + tgt.x + tgt.width / 2) / 2;
            const my = edge.labelY ?? (src.y + src.height / 2 + tgt.y + tgt.height / 2) / 2;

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
                  opacity: highlightedSet !== null && !isEdgeHighlighted ? 0.15 : 0.94,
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
          ref={zoomLabelRef}
          style={{
            fontSize: 11.5,
            fontWeight: 600,
            fontFamily: "'JetBrains Mono', monospace",
            color: theme.textSecondary,
            minWidth: 44,
            textAlign: 'center',
          }}
        >
          {Math.round(committedTransform.scale * 100)}%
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
          title="Fit graph to screen (F)"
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
          onClick={() => setSnipping(true)}
          title="Snip a custom region as 2x PNG"
          style={{
            background: snipping ? 'rgba(56, 189, 248, 0.18)' : 'transparent',
            border: 'none',
            color: snipping ? '#38bdf8' : theme.textPrimary,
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
          <Crop size={13} />
          <span>Snip</span>
        </button>
      </div>

      {snipping && (
        <ScreenshotRegionSelector
          onSelect={handleRegionCapture}
          onCancel={() => setSnipping(false)}
        />
      )}

      {/* Bottom-Right Canvas Minimap */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const mx = e.clientX - rect.left - 7;
          const my = e.clientY - rect.top - 7;
          const worldX = layout.bounds.minX + mx / miniScale;
          const worldY = layout.bounds.minY + my / miniScale;
          const s = liveTransform.current.scale;
          setTransformSmooth({
            x: viewport.width / 2 - worldX * s,
            y: viewport.height / 2 - worldY * s,
            scale: s,
          });
        }}
        title="Click anywhere on minimap to navigate"
        style={{
          position: 'absolute',
          right: 14,
          bottom: 14,
          width: MINIMAP_W,
          height: MINIMAP_H,
          borderRadius: 11,
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
          boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
          overflow: 'hidden',
          cursor: 'crosshair',
          zIndex: 20,
        }}
      >
        <canvas
          ref={minimapCanvasRef}
          style={{ width: MINIMAP_W, height: MINIMAP_H, display: 'block', pointerEvents: 'none' }}
        />
        <div
          ref={minimapRectRef}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            border: '1.3px solid #38bdf8',
            backgroundColor: 'rgba(56, 189, 248, 0.1)',
            borderRadius: 2,
            pointerEvents: 'none',
            willChange: 'transform',
          }}
        />
      </div>
    </div>
  );
};
