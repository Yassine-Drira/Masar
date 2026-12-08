import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  GitCommit,
  Network,
  Route,
  Sparkles,
  X,
} from 'lucide-react';
import { computeGraphInsights, findShortestGraphPath } from '../analyzer/graphInsights';
import { StudioTheme } from '../themes/palettes';
import { MapGraph } from '../types/graph';

interface InsightsModalProps {
  theme: StudioTheme;
  graph: MapGraph;
  isOpen: boolean;
  onClose: () => void;
  onSelectAndFocus: (nodeId: string) => void;
  onHighlightPath: (nodeIds: string[]) => void;
}

export const InsightsModal: React.FC<InsightsModalProps> = ({
  theme,
  graph,
  isOpen,
  onClose,
  onSelectAndFocus,
  onHighlightPath,
}) => {
  const insights = useMemo(() => (isOpen ? computeGraphInsights(graph) : null), [graph, isOpen]);

  const [sourceId, setSourceId] = useState<string>('');
  const [targetId, setTargetId] = useState<string>('');

  const effectiveStart = sourceId || graph.orderedNodeIds[0] || '';
  const effectiveEnd =
    targetId || graph.orderedNodeIds[Math.min(graph.orderedNodeIds.length - 1, 5)] || '';

  const shortestPath = useMemo(() => {
    if (!isOpen || !effectiveStart || !effectiveEnd) return null;
    return findShortestGraphPath(graph, effectiveStart, effectiveEnd);
  }, [effectiveEnd, effectiveStart, graph, isOpen]);

  if (!isOpen || !insights) return null;

  const formatOptionLabel = (label: string, mnemonicIndex: string) => {
    const trimmed = label.length > 44 ? `${label.slice(0, 20)}...${label.slice(-20)}` : label;
    return `${trimmed} (#${mnemonicIndex})`;
  };

  const cardStyle: React.CSSProperties = {
    backgroundColor: theme.surfaceElevated,
    border: `1px solid ${theme.surfaceBorder}`,
    borderRadius: 10,
    padding: 12,
    minWidth: 0,
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        backgroundColor: 'rgba(0, 0, 0, 0.58)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(820px, 94vw)',
          maxHeight: '86vh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 14,
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.5)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 18px',
            borderBottom: `1px solid ${theme.surfaceBorder}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Activity size={18} style={{ color: '#a78bfa' }} />
            <div>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: theme.textPrimary }}>
                Graph Topology Insights &amp; Shortest Path Finder
              </h2>
              <div style={{ fontSize: 11, color: theme.textMuted }}>
                Centrality hubs, branch balance, cycle detection &amp; BFS semantic path trace
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: theme.textMuted, cursor: 'pointer' }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: 18, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* KPI Strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 10 }}>
            {[
              { label: 'Nodes', val: insights.totalNodes, color: '#22d3ee' },
              { label: 'Leaves', val: insights.leafCount, color: '#34d399' },
              { label: 'Max Depth', val: insights.maxDepth + 1, color: '#a78bfa' },
              { label: 'Branching', val: insights.avgBranchingFactor, color: '#fbbf24' },
              { label: 'Cross-Links', val: insights.crossLinkCount, color: '#fb7185' },
            ].map((kpi) => (
              <div key={kpi.label} style={{ ...cardStyle, textAlign: 'center', padding: '10px 8px' }}>
                <div style={{ fontSize: 19, fontWeight: 700, color: kpi.color, fontFamily: "'JetBrains Mono', monospace" }}>
                  {kpi.val}
                </div>
                <div style={{ fontSize: 11, color: theme.textMuted, marginTop: 2 }}>{kpi.label}</div>
              </div>
            ))}
          </div>

          {/* BFS Shortest Semantic Path Finder */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: theme.textPrimary }}>
                <Route size={15} style={{ color: '#22d3ee' }} />
                <span>Shortest Connection Path (BFS across Hierarchy + Cross-Links)</span>
              </div>
              {shortestPath && shortestPath.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    onHighlightPath(shortestPath);
                    onClose();
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '5px 10px',
                    borderRadius: 7,
                    border: 'none',
                    backgroundColor: '#06b6d4',
                    color: '#042f2e',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Sparkles size={12} />
                  <span>Spotlight on Canvas</span>
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', gap: 8, alignItems: 'center' }}>
              <select
                value={effectiveStart}
                onChange={(e) => setSourceId(e.target.value)}
                style={{
                  width: '100%',
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  padding: '6px 9px',
                  borderRadius: 7,
                  border: `1px solid ${theme.surfaceBorder}`,
                  backgroundColor: theme.surfaceBg,
                  color: theme.textPrimary,
                  fontSize: 12,
                }}
              >
                {graph.orderedNodeIds.slice(0, 400).map((id) => (
                  <option key={id} value={id}>
                    {formatOptionLabel(graph.nodes[id].label, graph.nodes[id].mnemonicIndex)}
                  </option>
                ))}
              </select>
              <ArrowRight size={14} style={{ color: theme.textMuted, flexShrink: 0 }} />
              <select
                value={effectiveEnd}
                onChange={(e) => setTargetId(e.target.value)}
                style={{
                  width: '100%',
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  padding: '6px 9px',
                  borderRadius: 7,
                  border: `1px solid ${theme.surfaceBorder}`,
                  backgroundColor: theme.surfaceBg,
                  color: theme.textPrimary,
                  fontSize: 12,
                }}
              >
                {graph.orderedNodeIds.slice(0, 400).map((id) => (
                  <option key={id} value={id}>
                    {formatOptionLabel(graph.nodes[id].label, graph.nodes[id].mnemonicIndex)}
                  </option>
                ))}
              </select>
            </div>

            {shortestPath && (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5, marginTop: 10 }}>
                <span style={{ fontSize: 11, color: theme.textMuted }}>
                  {shortestPath.length - 1} hops:
                </span>
                {shortestPath.map((id, idx) => {
                  const n = graph.nodes[id];
                  const palette = theme.branches[n.branchColor];
                  return (
                    <React.Fragment key={id}>
                      {idx > 0 && <ArrowRight size={11} style={{ color: theme.textMuted }} />}
                      <button
                        type="button"
                        onClick={() => {
                          onSelectAndFocus(id);
                          onClose();
                        }}
                        style={{
                          maxWidth: '100%',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          padding: '3px 8px',
                          borderRadius: 6,
                          border: `1px solid ${palette.border}`,
                          backgroundColor: palette.softBg,
                          color: theme.textPrimary,
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {n.label}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </div>

          {/* Two-column: Top Hubs + Branch Balance */}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 12 }}>
            <div style={cardStyle}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: theme.textPrimary, marginBottom: 9 }}>
                <Network size={14} style={{ color: '#34d399' }} />
                <span>Top Centrality Hubs</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {insights.topHubs.map((h) => {
                  const palette = theme.branches[h.branchColor];
                  return (
                    <button
                      key={h.id}
                      type="button"
                      title={h.label}
                      onClick={() => {
                        onSelectAndFocus(h.id);
                        onClose();
                      }}
                      style={{
                        width: '100%',
                        minWidth: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '6px 9px',
                        borderRadius: 7,
                        border: `1px solid ${theme.surfaceBorder}`,
                        backgroundColor: theme.surfaceBg,
                        color: theme.textPrimary,
                        cursor: 'pointer',
                        fontSize: 12,
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: palette.accent, flexShrink: 0 }} />
                        <strong style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {h.label}
                        </strong>
                      </span>
                      <span style={{ fontSize: 11, color: theme.textMuted, fontFamily: "'JetBrains Mono', monospace", flexShrink: 0, whiteSpace: 'nowrap' }}>
                        deg:{h.totalDegree} (in:{h.crossIn})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={cardStyle}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: theme.textPrimary, marginBottom: 9 }}>
                <GitCommit size={14} style={{ color: '#fbbf24' }} />
                <span>Branch Balance Distribution</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {insights.branchDistribution.slice(0, 8).map((b) => {
                  const palette = theme.branches[b.color];
                  return (
                    <div key={b.id} style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, fontSize: 11.5, marginBottom: 3 }}>
                        <span
                          title={b.label}
                          style={{
                            color: theme.textPrimary,
                            fontWeight: 500,
                            minWidth: 0,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {b.label}
                        </span>
                        <span style={{ color: theme.textMuted, fontFamily: "'JetBrains Mono', monospace", flexShrink: 0, whiteSpace: 'nowrap' }}>
                          {b.count} ({b.percent}%)
                        </span>
                      </div>
                      <div style={{ height: 6, borderRadius: 999, backgroundColor: theme.surfaceBg, overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${Math.max(4, b.percent)}%`,
                            height: '100%',
                            borderRadius: 999,
                            backgroundColor: palette.accent,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Cycle Detection Warning (if cross-links form a loop) */}
          {insights.hasCrossLinkCycle && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 9,
                backgroundColor: 'rgba(251, 191, 36, 0.12)',
                border: '1px solid rgba(251, 191, 36, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                fontSize: 12,
                color: '#fde68a',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <AlertTriangle size={14} />
                <span>
                  Cyclic cross-link detected:{' '}
                  <strong>
                    {insights.cycleNodes.map((id) => graph.nodes[id]?.label).join(' → ')}
                  </strong>
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  onHighlightPath(insights.cycleNodes);
                  onClose();
                }}
                style={{
                  border: '1px solid rgba(251, 191, 36, 0.5)',
                  backgroundColor: 'transparent',
                  color: '#fef3c7',
                  borderRadius: 6,
                  padding: '3px 8px',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Inspect
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

