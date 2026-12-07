import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { StudioTheme } from '../themes/palettes';
import { MapGraph } from '../types/graph';

interface CommandPaletteProps {
  theme: StudioTheme;
  graph: MapGraph;
  isOpen: boolean;
  onClose: () => void;
  onSelectNode: (nodeId: string) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  theme,
  graph,
  isOpen,
  onClose,
  onSelectNode,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = graph.orderedNodeIds.map((id) => graph.nodes[id]);
    if (!q) return list.slice(0, 24);
    return list
      .filter((n) => {
        const hay = `${n.label} ${n.note ?? ''} ${n.tags.join(' ')} ${n.path.join('/')}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 30);
  }, [graph.nodes, graph.orderedNodeIds, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(matches.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && matches[activeIndex]) {
      e.preventDefault();
      onSelectNode(matches[activeIndex].id);
      onClose();
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        backgroundColor: 'rgba(0, 0, 0, 0.56)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        justifyContent: 'center',
        paddingTop: '11vh',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        style={{
          width: 'min(580px, 92vw)',
          maxHeight: '66vh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 14,
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 14px',
            borderBottom: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <Search size={16} style={{ color: theme.textMuted }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any folder, file, note, or tag..."
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              fontSize: 14,
              color: theme.textPrimary,
            }}
          />
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: theme.textMuted,
              cursor: 'pointer',
              display: 'flex',
            }}
          >
            <X size={15} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', padding: 6 }}>
          {matches.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', fontSize: 13, color: theme.textMuted }}>
              No matching nodes found.
            </div>
          ) : (
            matches.map((n, idx) => {
              const palette = theme.branches[n.branchColor];
              const active = idx === activeIndex;
              return (
                <button
                  key={n.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onSelectNode(n.id);
                    onClose();
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    backgroundColor: active ? palette.softBg : 'transparent',
                  }}
                >
                  <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 9 }}>
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        backgroundColor: palette.accent,
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div
                        dir="auto"
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: theme.textPrimary,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {n.label}
                        {n.kind === 'folder' ? '/' : ''}
                      </div>
                      <div
                        dir="auto"
                        style={{
                          fontSize: 11,
                          color: theme.textMuted,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {n.path.slice(0, -1).join(' / ') || 'Root'}
                        {n.note ? ` · ${n.note}` : ''}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <span
                      style={{
                        fontSize: 10.5,
                        color: palette.accent,
                        fontFamily: "'JetBrains Mono', monospace",
                      }}
                    >
                      #{n.mnemonicIndex}
                    </span>
                    {active && <CornerDownLeft size={13} style={{ color: theme.textMuted }} />}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

