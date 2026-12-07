import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  FolderTree,
  ListTree,
  Upload,
} from 'lucide-react';
import { StudioTheme } from '../themes/palettes';
import { InputFormat, MapGraph } from '../types/graph';

interface LeftSidebarProps {
  theme: StudioTheme;
  text: string;
  format: InputFormat;
  graph: MapGraph;
  selectedId: string | null;
  collapsedIds: Set<string>;
  onChangeText: (value: string) => void;
  onChangeFormat: (format: InputFormat) => void;
  onSelectAndFocus: (nodeId: string) => void;
  onToggleCollapse: (nodeId: string) => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  theme,
  text,
  format,
  graph,
  selectedId,
  collapsedIds,
  onChangeText,
  onChangeFormat,
  onSelectAndFocus,
  onToggleCollapse,
}) => {
  const [tab, setTab] = useState<'editor' | 'outline'>('outline');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const renderOutlineNode = (nodeId: string, level: number): React.ReactNode => {
    const node = graph.nodes[nodeId];
    if (!node) return null;
    const isSelected = selectedId === nodeId;
    const isCollapsed = collapsedIds.has(nodeId);
    const hasChildren = node.childrenIds.length > 0;
    const palette = theme.branches[node.branchColor];

    return (
      <div key={nodeId}>
        <div
          onClick={() => onSelectAndFocus(nodeId)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 8px',
            paddingLeft: 8 + level * 14,
            borderRadius: 7,
            cursor: 'pointer',
            backgroundColor: isSelected ? palette.softBg : 'transparent',
            border: `1px solid ${isSelected ? palette.border : 'transparent'}`,
            marginBottom: 1,
          }}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCollapse(nodeId);
              }}
              style={{
                background: 'transparent',
                border: 'none',
                color: theme.textMuted,
                cursor: 'pointer',
                padding: 0,
                display: 'flex',
                flexShrink: 0,
              }}
            >
              {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            </button>
          ) : (
            <span style={{ width: 13, flexShrink: 0 }} />
          )}

          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              backgroundColor: palette.accent,
              flexShrink: 0,
            }}
          />

          <span
            dir="auto"
            style={{
              fontSize: 12.2,
              fontWeight: node.depth <= 1 ? 600 : 400,
              color: isSelected ? theme.textPrimary : theme.textSecondary,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              flex: 1,
            }}
          >
            {node.label}
            {node.kind === 'folder' ? '/' : ''}
          </span>

          {hasChildren && (
            <span
              style={{
                fontSize: 10,
                color: theme.textMuted,
                fontFamily: "'JetBrains Mono', monospace",
              }}
            >
              {node.childrenIds.length}
            </span>
          )}
        </div>
        {hasChildren &&
          !isCollapsed &&
          node.childrenIds.map((cid) => renderOutlineNode(cid, level + 1))}
      </div>
    );
  };

  return (
    <aside
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleFile(file);
      }}
      style={{
        width: 340,
        flexShrink: 0,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: theme.surfaceBg,
        borderRight: `1px solid ${theme.surfaceBorder}`,
        position: 'relative',
      }}
    >
      {isDragging && (
        <div
          style={{
            position: 'absolute',
            inset: 8,
            zIndex: 30,
            borderRadius: 12,
            border: '2px dashed #38bdf8',
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            color: '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <Upload size={22} />
          <span>Drop .txt or .md map file</span>
        </div>
      )}

      {/* Tabs Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 10px',
          borderBottom: `1px solid ${theme.surfaceBorder}`,
          gap: 6,
        }}
      >
        <div
          style={{
            display: 'flex',
            backgroundColor: theme.surfaceElevated,
            borderRadius: 8,
            padding: 3,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <button
            type="button"
            onClick={() => setTab('outline')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 10px',
              borderRadius: 6,
              border: 'none',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 600,
              backgroundColor: tab === 'outline' ? theme.surfaceBg : 'transparent',
              color: tab === 'outline' ? theme.textPrimary : theme.textMuted,
            }}
          >
            <ListTree size={13} />
            <span>Navigator</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('editor')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 10px',
              borderRadius: 6,
              border: 'none',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 600,
              backgroundColor: tab === 'editor' ? theme.surfaceBg : 'transparent',
              color: tab === 'editor' ? theme.textPrimary : theme.textMuted,
            }}
          >
            <Code2 size={13} />
            <span>Source Text</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.md,.tree,.umap"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Load .txt or .md file"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            padding: '6px 9px',
            borderRadius: 7,
            border: `1px solid ${theme.surfaceBorder}`,
            backgroundColor: theme.surfaceElevated,
            color: theme.textSecondary,
            fontSize: 11.5,
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <Upload size={12} />
          <span>Open File</span>
        </button>
      </div>

      {/* Tab Content */}
      {tab === 'outline' ? (
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px 8px 16px' }}>
          {graph.rootIds.map((rid) => renderOutlineNode(rid, 0))}
        </div>
      ) : (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '7px 10px',
              borderBottom: `1px solid ${theme.surfaceBorder}`,
              fontSize: 11,
              color: theme.textMuted,
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <FolderTree size={12} />
              Detected: <strong style={{ color: theme.textSecondary }}>{graph.detectedFormat}</strong>
            </span>

            <select
              value={format}
              onChange={(e) => onChangeFormat(e.target.value as InputFormat)}
              style={{
                backgroundColor: theme.surfaceElevated,
                color: theme.textPrimary,
                border: `1px solid ${theme.surfaceBorder}`,
                borderRadius: 6,
                padding: '3px 6px',
                fontSize: 11,
              }}
            >
              <option value="auto">Auto Detect</option>
              <option value="ascii-tree">ASCII Tree (├──)</option>
              <option value="indented">Indented / Notion</option>
              <option value="markdown">Markdown / Obsidian</option>
            </select>
          </div>

          <textarea
            className="mono"
            value={text}
            onChange={(e) => onChangeText(e.target.value)}
            spellCheck={false}
            placeholder="Paste an ASCII tree, Markdown outline, or indented text..."
            style={{
              flex: 1,
              width: '100%',
              resize: 'none',
              border: 'none',
              outline: 'none',
              padding: 12,
              backgroundColor: 'transparent',
              color: theme.textPrimary,
              fontSize: 12,
              lineHeight: 1.55,
              whiteSpace: 'pre',
              overflow: 'auto',
            }}
          />
        </div>
      )}

      {/* Footer Stats Bar */}
      <div
        style={{
          padding: '8px 12px',
          borderTop: `1px solid ${theme.surfaceBorder}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 11,
          color: theme.textMuted,
          backgroundColor: theme.surfaceElevated,
        }}
      >
        <span>
          <strong style={{ color: theme.textPrimary }}>{graph.stats.totalNodes}</strong> nodes ·{' '}
          <strong style={{ color: theme.textPrimary }}>{graph.stats.maxDepth + 1}</strong> levels
        </span>
        <span>
          <strong style={{ color: theme.textPrimary }}>{graph.stats.crossLinkCount}</strong> cross-links
        </span>
      </div>
    </aside>
  );
};

