import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  Copy,
  CopyPlus,
  ExternalLink,
  Eye,
  Folder,
  FolderOpen,
  Hash,
  Link2,
  Plus,
  Tag,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { NodeEditPatch } from '../parser/graphSerializer';
import { PALETTE_ORDER } from '../parser/universalParser';
import { StudioTheme } from '../themes/palettes';
import { InstalledApp, MapGraph, NodeKind, PaletteColorKey } from '../types/graph';

interface InspectorPanelProps {
  theme: StudioTheme;
  graph: MapGraph;
  nodeId: string;
  onClose: () => void;
  onSelectAndFocus: (nodeId: string) => void;
  onRevealSubtree: (nodeId: string) => void;
  onAddChild: (parentId: string, label: string, kind: NodeKind) => void;
  onAddSibling: (siblingId: string, label: string, kind: NodeKind) => void;
  onUpdateNode: (nodeId: string, patch: NodeEditPatch) => void;
  onDeleteNode: (nodeId: string, keepChildren?: boolean) => void;
  onMoveOrder: (nodeId: string, direction: 'up' | 'down') => void;
  onPromote: (nodeId: string) => void;
  onDemote: (nodeId: string) => void;
  onDuplicate: (nodeId: string) => void;
  installedApps: InstalledApp[];
  baseFolder?: string;
  onSetBaseFolder: (folder: string) => void;
  onPickBaseFolder: () => void;
  onOpenWith: (appId: string, nodeId: string) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  theme,
  graph,
  nodeId,
  onClose,
  onSelectAndFocus,
  onRevealSubtree,
  onAddChild,
  onAddSibling,
  onUpdateNode,
  onDeleteNode,
  onMoveOrder,
  onPromote,
  onDemote,
  onDuplicate,
  installedApps,
  baseFolder,
  onSetBaseFolder,
  onPickBaseFolder,
  onOpenWith,
}) => {
  const node = graph.nodes[nodeId];
  const [labelDraft, setLabelDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [newTag, setNewTag] = useState('');
  const [newChildLabel, setNewChildLabel] = useState('');
  const [linkTargetId, setLinkTargetId] = useState('');

  useEffect(() => {
    if (node) {
      setLabelDraft(node.label);
      setNoteDraft(node.note ?? '');
      setNewTag('');
      setNewChildLabel('');
      setLinkTargetId('');
    }
  }, [nodeId, node?.label, node?.note]);

  if (!node) return null;

  const palette = theme.branches[node.branchColor];
  const fullPath = node.path.join('/');

  const outgoingLinks = graph.crossLinks.filter((l) => l.sourceId === nodeId);
  const incomingLinks = graph.crossLinks.filter((l) => l.targetId === nodeId);

  const copyPath = () => {
    navigator.clipboard?.writeText(fullPath).catch(() => {});
  };

  const commitLabel = () => {
    const clean = labelDraft.trim();
    if (clean && clean !== node.label) {
      onUpdateNode(nodeId, { label: clean });
    }
  };

  const commitNote = () => {
    const clean = noteDraft.trim();
    if (clean !== (node.note ?? '')) {
      onUpdateNode(nodeId, { note: clean });
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '6px 9px',
    borderRadius: 7,
    border: `1px solid ${theme.surfaceBorder}`,
    backgroundColor: theme.surfaceElevated,
    color: theme.textPrimary,
    fontSize: 12.5,
    outline: 'none',
  };

  return (
    <aside
      style={{
        width: 325,
        flexShrink: 0,
        height: '100%',
        backgroundColor: theme.surfaceBg,
        borderLeft: `1px solid ${theme.surfaceBorder}`,
        display: 'flex',
        flexDirection: 'column',
        overflowY: 'auto',
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '12px 14px',
          borderBottom: `1px solid ${theme.surfaceBorder}`,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: '50%',
                backgroundColor: palette.accent,
              }}
            />
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: palette.accent,
              }}
            >
              {node.kind} · #{node.mnemonicIndex}
            </span>
          </div>
          <input
            dir="auto"
            value={labelDraft}
            onChange={(e) => setLabelDraft(e.target.value)}
            onBlur={commitLabel}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitLabel();
                (e.target as HTMLInputElement).blur();
              }
            }}
            style={{
              width: '100%',
              background: 'transparent',
              border: `1px solid transparent`,
              borderRadius: 6,
              padding: '2px 4px',
              marginLeft: -4,
              fontSize: 15,
              fontWeight: 700,
              color: theme.textPrimary,
              outline: 'none',
            }}
          />
        </div>

        <button
          type="button"
          onClick={onClose}
          style={{
            background: 'transparent',
            border: 'none',
            color: theme.textMuted,
            cursor: 'pointer',
            padding: 4,
            borderRadius: 6,
          }}
        >
          <X size={15} />
        </button>
      </div>

      {/* Quick Action Bar (+ Child, + Sibling, Delete) */}
      <div
        style={{
          padding: '9px 14px',
          borderBottom: `1px solid ${theme.surfaceBorder}`,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          backgroundColor: theme.surfaceElevated,
        }}
      >
        <button
          type="button"
          title="Add child node (Tab)"
          onClick={() => onAddChild(nodeId, 'New Item', node.kind === 'folder' ? 'folder' : 'topic')}
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            padding: '5px 8px',
            borderRadius: 7,
            border: `1px solid ${palette.border}`,
            backgroundColor: palette.softBg,
            color: palette.accent,
            fontSize: 11.5,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <Plus size={12} />
          <span>Child (Tab)</span>
        </button>

        {node.parentId && (
          <button
            type="button"
            title="Add sibling node (Enter)"
            onClick={() => onAddSibling(nodeId, 'New Sibling', node.kind)}
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              padding: '5px 8px',
              borderRadius: 7,
              border: `1px solid ${theme.surfaceBorder}`,
              backgroundColor: theme.surfaceBg,
              color: theme.textPrimary,
              fontSize: 11.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Plus size={12} />
            <span>Sibling</span>
          </button>
        )}

        {node.parentId && (
          <button
            type="button"
            title="Delete node & subtree (Del)"
            onClick={() => onDeleteNode(nodeId, false)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '5px 8px',
              borderRadius: 7,
              border: '1px solid rgba(244, 63, 94, 0.35)',
              backgroundColor: 'rgba(244, 63, 94, 0.1)',
              color: '#fb7185',
              cursor: 'pointer',
            }}
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>

      {/* Tree Reorder & Duplicate Bar */}
      {node.parentId && (
        <div
          style={{
            padding: '6px 14px',
            borderBottom: `1px solid ${theme.surfaceBorder}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 4,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              title="Move up (Alt+Up)"
              onClick={() => onMoveOrder(nodeId, 'up')}
              style={{
                padding: '4px 6px',
                borderRadius: 6,
                border: `1px solid ${theme.surfaceBorder}`,
                backgroundColor: theme.surfaceElevated,
                color: theme.textSecondary,
                cursor: 'pointer',
                display: 'flex',
              }}
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              title="Move down (Alt+Down)"
              onClick={() => onMoveOrder(nodeId, 'down')}
              style={{
                padding: '4px 6px',
                borderRadius: 6,
                border: `1px solid ${theme.surfaceBorder}`,
                backgroundColor: theme.surfaceElevated,
                color: theme.textSecondary,
                cursor: 'pointer',
                display: 'flex',
              }}
            >
              <ArrowDown size={12} />
            </button>
            <button
              type="button"
              title="Outdent / Promote (Alt+Left)"
              onClick={() => onPromote(nodeId)}
              style={{
                padding: '4px 6px',
                borderRadius: 6,
                border: `1px solid ${theme.surfaceBorder}`,
                backgroundColor: theme.surfaceElevated,
                color: theme.textSecondary,
                cursor: 'pointer',
                display: 'flex',
              }}
            >
              <ArrowLeft size={12} />
            </button>
            <button
              type="button"
              title="Indent / Nest (Alt+Right)"
              onClick={() => onDemote(nodeId)}
              style={{
                padding: '4px 6px',
                borderRadius: 6,
                border: `1px solid ${theme.surfaceBorder}`,
                backgroundColor: theme.surfaceElevated,
                color: theme.textSecondary,
                cursor: 'pointer',
                display: 'flex',
              }}
            >
              <ArrowRight size={12} />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              title="Duplicate subtree (Ctrl+D)"
              onClick={() => onDuplicate(nodeId)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                padding: '4px 7px',
                borderRadius: 6,
                border: `1px solid ${theme.surfaceBorder}`,
                backgroundColor: theme.surfaceElevated,
                color: theme.textSecondary,
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <CopyPlus size={12} />
              <span>Clone</span>
            </button>

            {node.childrenIds.length > 0 && (
              <button
                type="button"
                title="Delete this node only (keep children)"
                onClick={() => onDeleteNode(nodeId, true)}
                style={{
                  padding: '4px 7px',
                  borderRadius: 6,
                  border: `1px solid ${theme.surfaceBorder}`,
                  backgroundColor: theme.surfaceElevated,
                  color: theme.textMuted,
                  fontSize: 10.5,
                  cursor: 'pointer',
                }}
              >
                Unwrap
              </button>
            )}
          </div>
        </div>
      )}

      {/* Body */}
      <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 15 }}>
        {/* Quick Add Named Child */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newChildLabel.trim()) return;
            onAddChild(
              nodeId,
              newChildLabel.trim().replace(/\/$/, ''),
              newChildLabel.trim().endsWith('/') ? 'folder' : 'topic'
            );
            setNewChildLabel('');
          }}
          style={{ display: 'flex', gap: 6 }}
        >
          <input
            value={newChildLabel}
            onChange={(e) => setNewChildLabel(e.target.value)}
            placeholder="Quick add child (e.g. Auth/ or API.ts)"
            style={inputStyle}
          />
          <button
            type="submit"
            style={{
              padding: '0 10px',
              borderRadius: 7,
              border: 'none',
              backgroundColor: palette.accent,
              color: '#090d16',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Add
          </button>
        </form>

        {/* Kind & Branch Color */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 10.5, fontWeight: 600, textTransform: 'uppercase', color: theme.textMuted }}>
              Type
            </span>
            <div style={{ display: 'flex', gap: 4 }}>
              {(['topic', 'folder', 'task'] as NodeKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  disabled={node.depth === 0}
                  onClick={() => onUpdateNode(nodeId, { kind: k })}
                  style={{
                    padding: '3px 8px',
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: node.depth === 0 ? 'not-allowed' : 'pointer',
                    border: `1px solid ${node.kind === k ? palette.accent : theme.surfaceBorder}`,
                    backgroundColor: node.kind === k ? palette.softBg : theme.surfaceElevated,
                    color: node.kind === k ? palette.accent : theme.textSecondary,
                  }}
                >
                  {k}
                </button>
              ))}
              {node.kind === 'task' && (
                <button
                  type="button"
                  onClick={() => onUpdateNode(nodeId, { checked: !node.checked })}
                  style={{
                    padding: '3px 7px',
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: `1px solid ${node.checked ? '#34d399' : theme.surfaceBorder}`,
                    backgroundColor: node.checked ? 'rgba(52,211,153,0.16)' : theme.surfaceElevated,
                    color: node.checked ? '#34d399' : theme.textSecondary,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  <Check size={11} />
                  <span>{node.checked ? 'Done' : 'Todo'}</span>
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 10.5, fontWeight: 600, textTransform: 'uppercase', color: theme.textMuted }}>
              Color
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              {PALETTE_ORDER.map((c: PaletteColorKey) => (
                <button
                  key={c}
                  type="button"
                  title={`!${c}`}
                  onClick={() => onUpdateNode(nodeId, { colorOverride: c })}
                  style={{
                    width: 15,
                    height: 15,
                    borderRadius: '50%',
                    border:
                      node.branchColor === c ? `2px solid ${theme.textPrimary}` : '1px solid transparent',
                    backgroundColor: theme.branches[c].accent,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Editable Note */}
        <div>
          <div
            style={{
              fontSize: 10.5,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: theme.textMuted,
              marginBottom: 6,
            }}
          >
            Note / Annotation
          </div>
          <textarea
            dir="auto"
            rows={2}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={commitNote}
            placeholder="Add description or note..."
            style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
          />
        </div>

        {/* Open With Installed Software / IDE */}
        <div
          style={{
            padding: '10px 11px',
            borderRadius: 10,
            backgroundColor: theme.surfaceElevated,
            border: `1px solid ${theme.surfaceBorder}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: theme.textMuted,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <ExternalLink size={11} style={{ color: '#22d3ee' }} />
              <span>Open With Installed App</span>
            </span>
            <button
              type="button"
              onClick={onPickBaseFolder}
              title="Link local base folder for this map"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 3,
                border: `1px solid ${theme.surfaceBorder}`,
                backgroundColor: theme.surfaceBg,
                color: theme.textSecondary,
                borderRadius: 6,
                padding: '2px 7px',
                fontSize: 10.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <FolderOpen size={11} />
              <span>{baseFolder ? 'Change Root' : 'Link Folder'}</span>
            </button>
          </div>

          {!baseFolder ? (
            <input
              value=""
              onChange={(e) => onSetBaseFolder(e.target.value)}
              placeholder="Paste Base Folder path (e.g. C:\Projects\MyApp)..."
              style={{ ...inputStyle, fontSize: 11, padding: '5px 8px', backgroundColor: theme.surfaceBg }}
            />
          ) : (
            <div style={{ fontSize: 10.5, color: theme.textMuted, wordBreak: 'break-all' }}>
              Root: <code style={{ color: theme.textSecondary }}>{baseFolder}</code>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {installedApps.map((app) => (
              <button
                key={app.id}
                type="button"
                disabled={!baseFolder}
                onClick={() => onOpenWith(app.id, nodeId)}
                title={baseFolder ? `Open "${node.label}" in ${app.name}` : 'Link a Base Folder first'}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 8px',
                  borderRadius: 7,
                  border: `1px solid ${baseFolder ? theme.surfaceBorder : 'transparent'}`,
                  backgroundColor: theme.surfaceBg,
                  color: baseFolder ? theme.textPrimary : theme.textMuted,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: baseFolder ? 'pointer' : 'not-allowed',
                  opacity: baseFolder ? 1 : 0.45,
                }}
              >
                {app.kind === 'terminal' ? <Terminal size={11} style={{ color: '#34d399' }} /> : <ExternalLink size={10} style={{ color: palette.accent }} />}
                <span>{app.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Full Path */}
        <div>
          <div
            style={{
              fontSize: 10.5,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: theme.textMuted,
              marginBottom: 6,
            }}
          >
            Deterministic Path
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
              padding: '7px 9px',
              borderRadius: 8,
              backgroundColor: theme.surfaceElevated,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            <code
              dir="auto"
              style={{
                fontSize: 11,
                color: theme.textSecondary,
                wordBreak: 'break-all',
              }}
            >
              {fullPath}
            </code>
            <button
              type="button"
              onClick={copyPath}
              title="Copy path"
              style={{
                background: 'transparent',
                border: 'none',
                color: theme.textMuted,
                cursor: 'pointer',
                padding: 3,
                flexShrink: 0,
              }}
            >
              <Copy size={12} />
            </button>
          </div>
        </div>

        {/* Tags & Badges */}
        <div>
          <div
            style={{
              fontSize: 10.5,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: theme.textMuted,
              marginBottom: 6,
              display: 'flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Tag size={11} />
            <span>Tags &amp; Badges</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 6 }}>
            {node.badges.map((b) => (
              <span
                key={b}
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '2px 7px',
                  borderRadius: 6,
                  backgroundColor: palette.softBg,
                  border: `1px solid ${palette.border}`,
                  color: palette.accent,
                }}
              >
                {b}
              </span>
            ))}
            {node.tags.map((t) => (
              <span
                key={t}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 11,
                  padding: '2px 7px',
                  borderRadius: 6,
                  backgroundColor: theme.surfaceElevated,
                  border: `1px solid ${theme.surfaceBorder}`,
                  color: theme.textSecondary,
                }}
              >
                #{t}
                <X
                  size={10}
                  style={{ cursor: 'pointer', opacity: 0.7 }}
                  onClick={() =>
                    onUpdateNode(nodeId, { tags: node.tags.filter((x) => x !== t) })
                  }
                />
              </span>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = newTag.trim().replace(/^[@#]/, '').replace(/\s+/g, '-');
              if (clean && !node.tags.includes(clean)) {
                onUpdateNode(nodeId, { tags: [...node.tags, clean] });
              }
              setNewTag('');
            }}
            style={{ display: 'flex', gap: 5 }}
          >
            <input
              value={newTag}
              onChange={(e) => setNewTag(e.target.value)}
              placeholder="Add @tag..."
              style={{ ...inputStyle, fontSize: 11.5, padding: '4px 8px' }}
            />
          </form>
        </div>

        {/* Cross-Links */}
        <div>
          <div
            style={{
              fontSize: 10.5,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: theme.textMuted,
              marginBottom: 6,
              display: 'flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Link2 size={11} />
            <span>Semantic Cross-Links</span>
          </div>

          <div style={{ display: 'flex', gap: 5, marginBottom: 7 }}>
            <select
              value={linkTargetId}
              onChange={(e) => {
                const target = e.target.value;
                setLinkTargetId('');
                if (target) onUpdateNode(nodeId, { addCrossLinkTargetId: target });
              }}
              style={{ ...inputStyle, fontSize: 11.5, padding: '5px 7px' }}
            >
              <option value="">+ Link to node (-&gt;)...</option>
              {graph.orderedNodeIds
                .filter((id) => id !== nodeId)
                .map((id) => (
                  <option key={id} value={id}>
                    {graph.nodes[id].label} (#{graph.nodes[id].mnemonicIndex})
                  </option>
                ))}
            </select>
          </div>

          {(outgoingLinks.length > 0 || incomingLinks.length > 0) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {outgoingLinks.map((l) => {
                const target = graph.nodes[l.targetId];
                if (!target) return null;
                return (
                  <div
                    key={l.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '5px 8px',
                      borderRadius: 7,
                      backgroundColor: theme.surfaceElevated,
                      border: `1px solid ${theme.surfaceBorder}`,
                      fontSize: 11.8,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectAndFocus(target.id)}
                      style={{
                        flex: 1,
                        background: 'transparent',
                        border: 'none',
                        color: theme.textPrimary,
                        cursor: 'pointer',
                        textAlign: 'left',
                        padding: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <span style={{ color: theme.textMuted }}>→</span>
                      <strong>{target.label}</strong>
                      <ArrowUpRight size={12} style={{ color: palette.accent }} />
                    </button>
                    <button
                      type="button"
                      title="Remove link"
                      onClick={() => onUpdateNode(nodeId, { removeCrossLinkId: l.id })}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: theme.textMuted,
                        cursor: 'pointer',
                        padding: 2,
                      }}
                    >
                      <X size={12} />
                    </button>
                  </div>
                );
              })}
              {incomingLinks.map((l) => {
                const src = graph.nodes[l.sourceId];
                if (!src) return null;
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => onSelectAndFocus(src.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '5px 8px',
                      borderRadius: 7,
                      backgroundColor: theme.surfaceElevated,
                      border: `1px solid ${theme.surfaceBorder}`,
                      color: theme.textPrimary,
                      fontSize: 11.8,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span>
                      <strong>{src.label}</strong>
                      <span style={{ color: theme.textMuted }}> → ({l.label})</span>
                    </span>
                    <ArrowUpRight size={12} style={{ color: palette.accent }} />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Children Quick-Jump */}
        {node.childrenIds.length > 0 && (
          <div>
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: theme.textMuted,
                marginBottom: 6,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <Folder size={11} />
                <span>Direct Children ({node.childrenIds.length})</span>
              </span>
              <button
                type="button"
                onClick={() => onRevealSubtree(nodeId)}
                title="Reveal hidden labels in this branch"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 3,
                  background: 'transparent',
                  border: 'none',
                  color: palette.accent,
                  fontSize: 10.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                <Eye size={11} />
                <span>Reveal</span>
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {node.childrenIds.map((cid) => {
                const child = graph.nodes[cid];
                if (!child) return null;
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => onSelectAndFocus(cid)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '5px 8px',
                      borderRadius: 7,
                      backgroundColor: theme.surfaceElevated,
                      border: `1px solid ${theme.surfaceBorder}`,
                      color: theme.textSecondary,
                      fontSize: 12,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span
                      dir="auto"
                      style={{
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {child.label}
                      {child.kind === 'folder' ? '/' : ''}
                    </span>
                    <span
                      style={{
                        fontSize: 10,
                        color: theme.textMuted,
                        fontFamily: "'JetBrains Mono', monospace",
                        flexShrink: 0,
                      }}
                    >
                      #{child.mnemonicIndex}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Source Location */}
        <div
          style={{
            paddingTop: 10,
            borderTop: `1px solid ${theme.surfaceBorder}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 11,
            color: theme.textMuted,
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Hash size={11} />
            ID: <code>{node.id.slice(0, 14)}</code>
          </span>
          <span>Line {node.lineNumber}</span>
        </div>
      </div>
    </aside>
  );
};
