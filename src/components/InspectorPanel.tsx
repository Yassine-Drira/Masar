import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  CopyPlus,
  ExternalLink,
  Eye,
  FileEdit,
  FilePlus2,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderSync,
  Hash,
  Link2,
  Plus,
  Search,
  Tag,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { NodeEditPatch, sanitizeNodeLabel } from '../parser/graphSerializer';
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
  onAddChild: (parentId: string, label: string, kind: NodeKind, createOnDisk?: boolean) => void;
  onAddSibling: (siblingId: string, label: string, kind: NodeKind) => void;
  onUpdateNode: (nodeId: string, patch: NodeEditPatch) => void;
  onDeleteNode: (nodeId: string, keepChildren?: boolean) => void;
  onMoveOrder: (nodeId: string, direction: 'up' | 'down') => void;
  onPromote: (nodeId: string) => void;
  onDemote: (nodeId: string) => void;
  onDuplicate: (nodeId: string) => void;
  installedApps: InstalledApp[];
  preferredApp: InstalledApp | null;
  openTargetScope: 'context' | 'root';
  onSelectPreferredApp: (appId: string, openTargetNodeId?: string, openAsFolder?: boolean) => void;
  onSetOpenTargetScope: (scope: 'context' | 'root') => void;
  onPickCustomApp: (openTargetNodeId?: string, openAsFolder?: boolean) => Promise<void>;
  onRemoveCustomApp: (appId: string) => void;
  baseFolder?: string;
  onSetBaseFolder: (folder: string) => void;
  onPickBaseFolder: () => void;
  onAutoDetectBaseFolder: () => void;
  onOpenWith: (appId: string, nodeId: string, openAsFolder?: boolean) => void;
  onCreateOnDisk: (nodeId: string) => Promise<boolean>;
  onOpenFileEditor: (nodeId: string) => void;
  onScaffoldWorkspace: () => Promise<void>;
  onAttachToParent: (nodeId: string, targetParentId: string | null) => void;
  hasDraft?: boolean;
  diskRefreshTick?: number;
}

function predictUniqueCandidate(existingLower: Set<string>, cleanLabel: string): string {
  if (!cleanLabel) return '';
  if (!existingLower.has(cleanLabel.toLowerCase())) return cleanLabel;
  let n = 2;
  while (existingLower.has(`${cleanLabel} ${n}`.toLowerCase())) n++;
  return `${cleanLabel} ${n}`;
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
  preferredApp,
  openTargetScope,
  onSelectPreferredApp,
  onSetOpenTargetScope,
  onPickCustomApp,
  onRemoveCustomApp,
  baseFolder,
  onSetBaseFolder,
  onPickBaseFolder,
  onAutoDetectBaseFolder,
  onOpenWith,
  onCreateOnDisk,
  onOpenFileEditor,
  onScaffoldWorkspace,
  onAttachToParent,
  hasDraft = false,
  diskRefreshTick = 0,
}) => {
  const node = graph.nodes[nodeId];
  const [scaffoldingAll, setScaffoldingAll] = useState(false);
  const [attachQuery, setAttachQuery] = useState('');
  const [attachOpen, setAttachOpen] = useState(false);
  const [labelDraft, setLabelDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [newTag, setNewTag] = useState('');
  const [newBadge, setNewBadge] = useState('');
  const [newChildLabel, setNewChildLabel] = useState('');
  const [newChildKind, setNewChildKind] = useState<'auto' | 'folder' | 'topic'>('auto');
  const [alsoCreateOnDisk, setAlsoCreateOnDisk] = useState(false);

  // Searchable fast cross-link picker (avoids rendering 2000+ <option> elements)
  const [linkQuery, setLinkQuery] = useState('');
  const [linkDropdownOpen, setLinkDropdownOpen] = useState(false);

  // 2-step delete / unwrap confirmation state
  const [confirmAction, setConfirmAction] = useState<'delete' | 'unwrap' | null>(null);

  // Live disk sync check when baseFolder is linked
  const [diskStatus, setDiskStatus] = useState<{
    checked: boolean;
    exists: boolean;
    rootExists: boolean;
    resolvedPath: string;
    error?: string;
  }>({ checked: false, exists: false, rootExists: true, resolvedPath: '' });
  const [creatingDisk, setCreatingDisk] = useState(false);
  const [folderPathDraft, setFolderPathDraft] = useState('');
  const [copiedPath, setCopiedPath] = useState(false);
  const [appPickerOpen, setAppPickerOpen] = useState(false);

  useEffect(() => {
    if (node) {
      setLabelDraft(node.label);
      setNoteDraft(node.note ?? '');
      setNewTag('');
      setNewBadge('');
      setNewChildLabel('');
      setLinkQuery('');
      setLinkDropdownOpen(false);
      setAttachQuery('');
      setAttachOpen(false);
      setConfirmAction(null);
      setCopiedPath(false);
      setAppPickerOpen(false);
    }
  }, [nodeId, node?.label, node?.note]);

  useEffect(() => {
    if (!appPickerOpen) return;
    const close = () => setAppPickerOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [appPickerOpen]);

  useEffect(() => {
    if (!baseFolder) {
      setFolderPathDraft('');
    }
  }, [baseFolder]);

  useEffect(() => {
    if (!node || !baseFolder) {
      setDiskStatus({ checked: false, exists: false, rootExists: true, resolvedPath: '' });
      return;
    }
    let cancelled = false;
    fetch('/api/check-path', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rootPath: baseFolder,
        nodePath: node.path,
        label: node.label,
      }),
    })
      .then(async (r) => {
        const contentType = r.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          if (!cancelled) {
            setDiskStatus({ checked: false, exists: false, rootExists: true, resolvedPath: '' });
          }
          return;
        }
        const data = (await r.json().catch(() => null)) as {
          exists?: boolean;
          rootExists?: boolean;
          resolvedPath?: string;
          error?: string;
        } | null;
        if (cancelled) return;
        if (!r.ok || !data) {
          setDiskStatus({
            checked: true,
            exists: false,
            rootExists: data?.rootExists ?? false,
            resolvedPath: '',
            error: data?.error || 'Path check failed',
          });
          return;
        }
        setDiskStatus({
          checked: true,
          exists: Boolean(data.exists),
          rootExists: data.rootExists ?? true,
          resolvedPath: data.resolvedPath ?? '',
          error: data.error,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setDiskStatus({ checked: false, exists: false, rootExists: true, resolvedPath: '' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [baseFolder, diskRefreshTick, node?.id, node?.label, node?.path]);

  // Sibling and child label lookup sets for instant live uniqueness checks
  const siblingLabelsLower = useMemo(() => {
    const ids = node?.parentId ? (graph.nodes[node.parentId]?.childrenIds ?? []) : graph.rootIds;
    const set = new Set<string>();
    for (const id of ids) {
      if (id === nodeId) continue;
      const lbl = graph.nodes[id]?.label.replace(/\s+/g, ' ').trim().toLowerCase();
      if (lbl) set.add(lbl);
    }
    return set;
  }, [graph.nodes, graph.rootIds, node?.parentId, nodeId]);

  const childLabelsLower = useMemo(() => {
    const set = new Set<string>();
    for (const cid of node?.childrenIds ?? []) {
      const lbl = graph.nodes[cid]?.label.replace(/\s+/g, ' ').trim().toLowerCase();
      if (lbl) set.add(lbl);
    }
    return set;
  }, [graph.nodes, node?.childrenIds]);

  // Filtered cross-link candidates (capped at 25 for instant O(1) DOM cost)
  const linkCandidates = useMemo(() => {
    if (!linkDropdownOpen || !node) return [];
    const q = linkQuery.trim().toLowerCase();
    const results: Array<{ id: string; label: string; mnemonic: string; path: string }> = [];
    for (const id of graph.orderedNodeIds) {
      if (id === nodeId) continue;
      const candidate = graph.nodes[id];
      if (!candidate) continue;
      if (
        !q ||
        candidate.label.toLowerCase().includes(q) ||
        candidate.mnemonicIndex.includes(q)
      ) {
        results.push({
          id,
          label: candidate.label,
          mnemonic: candidate.mnemonicIndex,
          path: candidate.path.slice(0, -1).join('/'),
        });
        if (results.length >= 25) break;
      }
    }
    return results;
  }, [graph.nodes, graph.orderedNodeIds, linkDropdownOpen, linkQuery, node, nodeId]);

  const attachCandidates = useMemo(() => {
    if (!attachOpen || !node) return [];
    const descendants = new Set<string>([nodeId]);
    const walk = (id: string) => {
      for (const cid of graph.nodes[id]?.childrenIds ?? []) {
        descendants.add(cid);
        walk(cid);
      }
    };
    walk(nodeId);
    const q = attachQuery.trim().toLowerCase();
    const out: Array<{ id: string; label: string; mnemonic: string }> = [];
    for (const id of graph.orderedNodeIds) {
      if (descendants.has(id) || id === node.parentId) continue;
      const cand = graph.nodes[id];
      if (!cand) continue;
      if (!q || cand.label.toLowerCase().includes(q) || cand.mnemonicIndex.includes(q)) {
        out.push({ id, label: cand.label, mnemonic: cand.mnemonicIndex });
        if (out.length >= 25) break;
      }
    }
    return out;
  }, [attachOpen, attachQuery, graph.nodes, graph.orderedNodeIds, node, nodeId]);

  if (!node) return null;

  const palette = theme.branches[node.branchColor];
  const fullPath = node.path.join('/');
  const descendantCount = graph.subtreeCounts[nodeId] ?? node.childrenIds.length;

  // Smart tree boundary checks
  const parent = node.parentId ? graph.nodes[node.parentId] : null;
  const siblings = parent ? parent.childrenIds : [];
  const siblingIdx = siblings.indexOf(nodeId);
  const canMoveUp = Boolean(parent && siblingIdx > 0);
  const canMoveDown = Boolean(parent && siblingIdx >= 0 && siblingIdx < siblings.length - 1);
  const canPromote = Boolean(parent && node.depth > 1);
  const canDemote = Boolean(parent && siblingIdx > 0);

  const outgoingLinks = graph.crossLinks.filter((l) => l.sourceId === nodeId);
  const incomingLinks = graph.crossLinks.filter((l) => l.targetId === nodeId);

  const noteDirty = noteDraft.replace(/\s*\r?\n\s*/g, ' · ').trim() !== (node.note ?? '');
  const sanitizedTitleDraft = sanitizeNodeLabel(labelDraft);
  const titleIsInvalid = labelDraft.trim().length > 0 && sanitizedTitleDraft.length === 0;
  const titleDuplicate =
    sanitizedTitleDraft.length > 0 &&
    sanitizedTitleDraft.toLowerCase() !== node.label.replace(/\s+/g, ' ').trim().toLowerCase() &&
    siblingLabelsLower.has(sanitizedTitleDraft.toLowerCase());
  const predictedTitleUnique = titleDuplicate
    ? predictUniqueCandidate(siblingLabelsLower, sanitizedTitleDraft)
    : sanitizedTitleDraft;
  const labelDirty = !titleIsInvalid && sanitizedTitleDraft !== '' && sanitizedTitleDraft !== node.label;

  const quickRaw = newChildLabel.trim();
  const quickSanitized = sanitizeNodeLabel(quickRaw);
  const quickInvalid = quickRaw.length > 0 && quickSanitized.length === 0;
  const quickHasBadDiskChars = Boolean(
    alsoCreateOnDisk && baseFolder && /[<>:"|?*]/.test(quickSanitized)
  );
  const quickDuplicate = quickSanitized.length > 0 && childLabelsLower.has(quickSanitized.toLowerCase());
  const predictedQuickUnique = quickDuplicate
    ? predictUniqueCandidate(childLabelsLower, quickSanitized)
    : quickSanitized;

  const copyPath = () => {
    navigator.clipboard?.writeText(diskStatus.resolvedPath || fullPath).then(() => {
      setCopiedPath(true);
      window.setTimeout(() => setCopiedPath(false), 1500);
    }).catch(() => {});
  };

  const commitBaseFolderDraft = (raw: string) => {
    const cleaned = raw.trim().replace(/^["']+|["']+$/g, '').trim();
    if (cleaned) {
      onSetBaseFolder(cleaned);
    }
  };

  const commitLabel = () => {
    const clean = sanitizeNodeLabel(labelDraft);
    if (!clean) {
      setLabelDraft(node.label);
      return;
    }
    if (clean !== node.label) {
      onUpdateNode(nodeId, { label: clean });
    } else {
      setLabelDraft(node.label);
    }
  };

  const commitNote = () => {
    const clean = noteDraft.replace(/\s*\r?\n\s*/g, ' · ').trim();
    if (clean !== (node.note ?? '')) {
      onUpdateNode(nodeId, { note: clean });
    }
  };

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickRaw || quickInvalid || quickHasBadDiskChars) return;
    const isExplicitFolder = quickRaw.endsWith('/') || newChildKind === 'folder';
    onAddChild(
      nodeId,
      quickSanitized,
      isExplicitFolder ? 'folder' : 'topic',
      Boolean(alsoCreateOnDisk && baseFolder)
    );
    setNewChildLabel('');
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

  const reorderBtnStyle = (enabled: boolean): React.CSSProperties => ({
    padding: '4px 6px',
    borderRadius: 6,
    border: `1px solid ${theme.surfaceBorder}`,
    backgroundColor: theme.surfaceElevated,
    color: theme.textSecondary,
    cursor: enabled ? 'pointer' : 'not-allowed',
    opacity: enabled ? 1 : 0.3,
    display: 'flex',
  });

  return (
    <aside
      style={{
        width: 332,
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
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
            {labelDirty && (
              <button
                type="button"
                onClick={commitLabel}
                style={{
                  border: 'none',
                  borderRadius: 4,
                  padding: '1px 6px',
                  backgroundColor: '#06b6d4',
                  color: '#042f2e',
                  fontSize: 10,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Save Name
              </button>
            )}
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
              } else if (e.key === 'Escape') {
                setLabelDraft(node.label);
                (e.target as HTMLInputElement).blur();
              }
            }}
            style={{
              width: '100%',
              background: labelDirty || titleIsInvalid ? theme.surfaceElevated : 'transparent',
              border: `1px solid ${
                titleIsInvalid
                  ? '#fb7185'
                  : titleDuplicate
                    ? '#fbbf24'
                    : labelDirty
                      ? palette.border
                      : 'transparent'
              }`,
              borderRadius: 6,
              padding: '2px 5px',
              marginLeft: -5,
              fontSize: 15,
              fontWeight: 700,
              color: theme.textPrimary,
              outline: 'none',
            }}
          />
          {titleIsInvalid && (
            <div style={{ marginTop: 4, fontSize: 10.5, color: '#fb7185', fontWeight: 600 }}>
              Reserved or empty name ('.' / '..' not allowed)
            </div>
          )}
          {!titleIsInvalid && titleDuplicate && (
            <div style={{ marginTop: 4, fontSize: 10.5, color: '#fbbf24', fontWeight: 600 }}>
              Sibling already exists — will save as &ldquo;{predictedTitleUnique}&rdquo;
            </div>
          )}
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

      {/* Quick Action Bar (+ Child, + Sibling, Delete with Confirm) */}
      <div
        style={{
          padding: '9px 14px',
          borderBottom: `1px solid ${theme.surfaceBorder}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
          backgroundColor: theme.surfaceElevated,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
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

          <button
            type="button"
            title={node.parentId ? 'Add sibling node (Enter)' : 'Add independent root node (Enter)'}
            onClick={() =>
              onAddSibling(nodeId, node.parentId ? 'New Sibling' : 'New Node', node.kind === 'file' ? 'topic' : node.kind)
            }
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
            <span>{node.parentId ? 'Sibling' : 'Root'}</span>
          </button>

          {(node.parentId || graph.rootIds.length > 1) && (
            <button
              type="button"
              title="Delete node (requires confirmation)"
              onClick={() =>
                setConfirmAction((prev) => (prev === 'delete' ? null : 'delete'))
              }
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '5px 8px',
                borderRadius: 7,
                border: `1px solid ${confirmAction === 'delete' ? '#fb7185' : 'rgba(244, 63, 94, 0.35)'}`,
                backgroundColor:
                  confirmAction === 'delete' ? 'rgba(244, 63, 94, 0.25)' : 'rgba(244, 63, 94, 0.1)',
                color: '#fb7185',
                cursor: 'pointer',
              }}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>

        {/* Inline 2-step Confirmation Bar for Delete or Unwrap */}
        {confirmAction && (
          <div
            style={{
              padding: '7px 9px',
              borderRadius: 8,
              backgroundColor: 'rgba(159, 18, 57, 0.2)',
              border: '1px solid rgba(251, 113, 133, 0.5)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: '#fecdd3' }}>
              <AlertTriangle size={12} style={{ color: '#fb7185', flexShrink: 0 }} />
              <span>
                {confirmAction === 'delete'
                  ? descendantCount > 0
                    ? `Delete "${node.label}" (+${descendantCount} items)?`
                    : `Delete "${node.label}"?`
                  : `Unwrap "${node.label}" & keep ${node.childrenIds.length} children?`}
              </span>
            </span>
            <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => {
                  const keep = confirmAction === 'unwrap';
                  setConfirmAction(null);
                  onDeleteNode(nodeId, keep);
                }}
                style={{
                  border: 'none',
                  borderRadius: 6,
                  padding: '3px 8px',
                  backgroundColor: '#e11d48',
                  color: '#fff',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                style={{
                  border: `1px solid ${theme.surfaceBorder}`,
                  borderRadius: 6,
                  padding: '3px 7px',
                  backgroundColor: theme.surfaceBg,
                  color: theme.textSecondary,
                  fontSize: 11,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Tree Reorder & Duplicate Bar (Smart disabled states) */}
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
              disabled={!canMoveUp}
              title={canMoveUp ? 'Move up (Alt+Up)' : 'Already first sibling'}
              onClick={() => canMoveUp && onMoveOrder(nodeId, 'up')}
              style={reorderBtnStyle(canMoveUp)}
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              disabled={!canMoveDown}
              title={canMoveDown ? 'Move down (Alt+Down)' : 'Already last sibling'}
              onClick={() => canMoveDown && onMoveOrder(nodeId, 'down')}
              style={reorderBtnStyle(canMoveDown)}
            >
              <ArrowDown size={12} />
            </button>
            <button
              type="button"
              disabled={!canPromote}
              title={canPromote ? 'Outdent / Promote (Alt+Left)' : 'Cannot promote above root'}
              onClick={() => canPromote && onPromote(nodeId)}
              style={reorderBtnStyle(canPromote)}
            >
              <ArrowLeft size={12} />
            </button>
            <button
              type="button"
              disabled={!canDemote}
              title={canDemote ? 'Indent / Nest under previous sibling (Alt+Right)' : 'No previous sibling'}
              onClick={() => canDemote && onDemote(nodeId)}
              style={reorderBtnStyle(canDemote)}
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
                title="Delete this node only & keep children (asks confirmation)"
                onClick={() =>
                  setConfirmAction((prev) => (prev === 'unwrap' ? null : 'unwrap'))
                }
                style={{
                  padding: '4px 7px',
                  borderRadius: 6,
                  border: `1px solid ${confirmAction === 'unwrap' ? '#fb7185' : theme.surfaceBorder}`,
                  backgroundColor: theme.surfaceElevated,
                  color: theme.textSecondary,
                  fontSize: 10.5,
                  fontWeight: 600,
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
      <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Quick Add Named Child (with Folder / Auto + Optional Disk Creation) */}
        <form onSubmit={handleQuickAddSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 5 }}>
            <input
              value={newChildLabel}
              onChange={(e) => setNewChildLabel(e.target.value)}
              placeholder={
                newChildKind === 'folder'
                  ? 'New folder name...'
                  : 'Add child (e.g. Auth/ or API.ts)'
              }
              style={{
                ...inputStyle,
                borderColor: quickInvalid || quickHasBadDiskChars
                  ? '#fb7185'
                  : quickDuplicate
                    ? '#fbbf24'
                    : theme.surfaceBorder,
              }}
            />
            <button
              type="button"
              title={newChildKind === 'folder' ? 'Adding as Folder (/)' : 'Auto-detect (/ = folder)'}
              onClick={() => setNewChildKind((k) => (k === 'folder' ? 'auto' : 'folder'))}
              style={{
                padding: '0 8px',
                borderRadius: 7,
                border: `1px solid ${newChildKind === 'folder' ? palette.accent : theme.surfaceBorder}`,
                backgroundColor: newChildKind === 'folder' ? palette.softBg : theme.surfaceElevated,
                color: newChildKind === 'folder' ? palette.accent : theme.textMuted,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <FolderPlus size={13} />
            </button>
            <button
              type="submit"
              disabled={!quickRaw || quickInvalid || quickHasBadDiskChars}
              style={{
                padding: '0 11px',
                borderRadius: 7,
                border: 'none',
                backgroundColor: palette.accent,
                color: '#090d16',
                fontSize: 12,
                fontWeight: 700,
                cursor: !quickRaw || quickInvalid || quickHasBadDiskChars ? 'not-allowed' : 'pointer',
                opacity: !quickRaw || quickInvalid || quickHasBadDiskChars ? 0.45 : 1,
              }}
            >
              Add
            </button>
          </div>
          {baseFolder && (
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 10.5,
                color: alsoCreateOnDisk ? '#34d399' : theme.textMuted,
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <input
                type="checkbox"
                checked={alsoCreateOnDisk}
                onChange={(e) => setAlsoCreateOnDisk(e.target.checked)}
                style={{ accentColor: '#10b981', cursor: 'pointer' }}
              />
              <span>Also create real folder/file on disk</span>
            </label>
          )}
          {quickInvalid && (
            <div style={{ fontSize: 10.5, color: '#fb7185', fontWeight: 600 }}>
              Invalid name — &ldquo;.&rdquo; and &ldquo;..&rdquo; are not allowed
            </div>
          )}
          {!quickInvalid && quickHasBadDiskChars && (
            <div style={{ fontSize: 10.5, color: '#fb7185', fontWeight: 600 }}>
              Windows disk paths forbid &lt; &gt; : &quot; | ? *
            </div>
          )}
          {!quickInvalid && !quickHasBadDiskChars && quickDuplicate && (
            <div style={{ fontSize: 10.5, color: '#fbbf24', fontWeight: 600 }}>
              Already exists here — will add as &ldquo;{predictedQuickUnique}&rdquo;
            </div>
          )}
        </form>

        {/* Open With Installed Software / IDE + Real Disk Sync */}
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
              <span>Open With</span>
              {baseFolder && diskStatus.checked && (
                <span
                  style={{
                    fontSize: 9.5,
                    padding: '1px 5px',
                    borderRadius: 4,
                    backgroundColor: !diskStatus.rootExists
                      ? 'rgba(244, 63, 94, 0.16)'
                      : diskStatus.exists
                        ? 'rgba(52, 211, 153, 0.14)'
                        : 'rgba(251, 191, 36, 0.14)',
                    color: !diskStatus.rootExists
                      ? '#fb7185'
                      : diskStatus.exists
                        ? '#34d399'
                        : '#fbbf24',
                    textTransform: 'none',
                  }}
                >
                  {!diskStatus.rootExists
                    ? 'Missing Root'
                    : diskStatus.exists
                      ? 'On Disk'
                      : 'Virtual'}
                </span>
              )}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {!baseFolder && (
                <button
                  type="button"
                  onClick={onAutoDetectBaseFolder}
                  title="Auto-detect matching folder on disk"
                  style={{
                    border: `1px solid ${theme.surfaceBorder}`,
                    backgroundColor: theme.surfaceBg,
                    color: '#22d3ee',
                    borderRadius: 6,
                    padding: '2px 7px',
                    fontSize: 10.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Auto
                </button>
              )}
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
                <span>{baseFolder ? 'Change' : 'Link Folder'}</span>
              </button>
              {baseFolder && (
                <button
                  type="button"
                  onClick={() => onSetBaseFolder('')}
                  title="Unlink base folder"
                  style={{
                    border: `1px solid ${theme.surfaceBorder}`,
                    backgroundColor: theme.surfaceBg,
                    color: theme.textMuted,
                    borderRadius: 6,
                    padding: '2px 5px',
                    fontSize: 10.5,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <X size={10} />
                </button>
              )}
            </div>
          </div>

          {!baseFolder ? (
            <div style={{ display: 'flex', gap: 5 }}>
              <input
                value={folderPathDraft}
                onChange={(e) => setFolderPathDraft(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text');
                  if (pasted && (/^[a-zA-Z]:[\\/]/.test(pasted.trim().replace(/^["']+|["']+$/g, '')) || pasted.trim().startsWith('/'))) {
                    e.preventDefault();
                    commitBaseFolderDraft(pasted);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitBaseFolderDraft(folderPathDraft);
                  }
                }}
                placeholder="Paste Base Folder path (e.g. C:\Projects\MyApp)..."
                style={{ ...inputStyle, fontSize: 11, padding: '5px 8px', backgroundColor: theme.surfaceBg }}
              />
              {folderPathDraft.trim() && (
                <button
                  type="button"
                  onClick={() => commitBaseFolderDraft(folderPathDraft)}
                  style={{
                    border: 'none',
                    borderRadius: 6,
                    padding: '0 9px',
                    backgroundColor: '#22d3ee',
                    color: '#042f2e',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  Link
                </button>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontSize: 10.5, color: theme.textMuted, wordBreak: 'break-all' }}>
                Root: <code style={{ color: theme.textSecondary }}>{baseFolder}</code>
              </div>
              {diskStatus.checked && !diskStatus.rootExists && (
                <div
                  style={{
                    padding: '5px 7px',
                    borderRadius: 6,
                    backgroundColor: 'rgba(244, 63, 94, 0.14)',
                    border: '1px solid rgba(251, 113, 133, 0.45)',
                    color: '#fda4af',
                    fontSize: 10.5,
                  }}
                >
                  Linked folder not found on disk — click Change or Auto to relink.
                </div>
              )}
              {(() => {
                const rootLbl = graph.nodes[graph.rootIds[0]]?.label.trim().toLowerCase() ?? '';
                const linkedBase = baseFolder.replace(/[\\/]+$/, '').split(/[\\/]/).pop()?.toLowerCase() ?? '';
                if (
                  rootLbl &&
                  linkedBase &&
                  rootLbl !== linkedBase &&
                  rootLbl !== 'empty map' &&
                  !rootLbl.includes('workspace')
                ) {
                  return (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        padding: '5px 7px',
                        borderRadius: 6,
                        backgroundColor: 'rgba(251, 191, 36, 0.14)',
                        border: '1px solid rgba(251, 191, 36, 0.45)',
                        color: '#fbbf24',
                        fontSize: 10.5,
                      }}
                    >
                      <span>Linked &ldquo;{linkedBase}&rdquo; != &ldquo;{rootLbl}&rdquo;</span>
                      <button
                        type="button"
                        onClick={onAutoDetectBaseFolder}
                        style={{
                          border: 'none',
                          borderRadius: 5,
                          padding: '2px 7px',
                          backgroundColor: '#fbbf24',
                          color: '#1f1603',
                          fontSize: 10,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Fix Root
                      </button>
                    </div>
                  );
                }
                return null;
              })()}
              {(() => {
                let rootAncestorId = nodeId;
                while (graph.nodes[rootAncestorId]?.parentId) {
                  rootAncestorId = graph.nodes[rootAncestorId].parentId!;
                }
                const useRootScope = openTargetScope === 'root' || node.kind === 'root';
                const openTargetNodeId = useRootScope ? (rootAncestorId || graph.rootIds[0]) : nodeId;
                const openAsFolder = useRootScope || node.kind === 'folder';
                const contextAvailable = !diskStatus.checked || diskStatus.exists;
                const targetDisplayLabel = useRootScope
                  ? 'Project Folder'
                  : contextAvailable
                    ? `"${node.label}"`
                    : 'Nearest Folder';
                const disabled = diskStatus.checked && !diskStatus.rootExists;
                const contextPathHint = useRootScope
                  ? baseFolder
                  : diskStatus.resolvedPath || baseFolder;

                return (
                  <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', alignItems: 'stretch', gap: 0 }}>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          if (!preferredApp) {
                            setAppPickerOpen((o) => !o);
                            return;
                          }
                          onOpenWith(preferredApp.id, openTargetNodeId, openAsFolder);
                        }}
                        title={
                          disabled
                            ? 'Linked base folder does not exist on disk'
                            : preferredApp
                              ? `Open ${contextPathHint} in ${preferredApp.name}`
                              : 'Choose an app to open with'
                        }
                        style={{
                          flex: 1,
                          minWidth: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          padding: '6px 9px',
                          borderRadius: '7px 0 0 7px',
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          borderRight: 'none',
                          backgroundColor: 'rgba(56, 189, 248, 0.12)',
                          color: '#38bdf8',
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: disabled ? 'not-allowed' : 'pointer',
                          opacity: disabled ? 0.45 : 1,
                        }}
                      >
                        {preferredApp?.kind === 'terminal' ? (
                          <Terminal size={13} style={{ flexShrink: 0 }} />
                        ) : (
                          <ExternalLink size={13} style={{ flexShrink: 0 }} />
                        )}
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {preferredApp
                            ? `Open ${targetDisplayLabel} in ${preferredApp.name}`
                            : 'Choose Open With App...'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => setAppPickerOpen((o) => !o)}
                        title="Choose which app to open with"
                        aria-label="Choose Open With app"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '0 8px',
                          borderRadius: '0 7px 7px 0',
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          backgroundColor: appPickerOpen
                            ? 'rgba(56, 189, 248, 0.24)'
                            : 'rgba(56, 189, 248, 0.16)',
                          color: '#38bdf8',
                          cursor: disabled ? 'not-allowed' : 'pointer',
                          opacity: disabled ? 0.45 : 1,
                        }}
                      >
                        <ChevronDown size={13} />
                      </button>
                    </div>

                    {appPickerOpen && (
                      <div
                        style={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          top: 'calc(100% + 5px)',
                          zIndex: 45,
                          borderRadius: 9,
                          backgroundColor: theme.surfaceBg,
                          border: `1px solid ${theme.surfaceBorder}`,
                          boxShadow: '0 16px 36px rgba(0, 0, 0, 0.5)',
                          padding: 6,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 4,
                            padding: '2px 4px 5px',
                            borderBottom: `1px solid ${theme.surfaceBorder}`,
                          }}
                        >
                          <span style={{ fontSize: 10, fontWeight: 700, color: theme.textMuted, textTransform: 'uppercase' }}>
                            Context
                          </span>
                          <div style={{ display: 'flex', gap: 3 }}>
                            {(
                              [
                                { id: 'context', label: 'Selected Node' },
                                { id: 'root', label: 'Project Root' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => onSetOpenTargetScope(opt.id)}
                                style={{
                                  padding: '2px 6px',
                                  borderRadius: 5,
                                  border: `1px solid ${
                                    openTargetScope === opt.id
                                      ? 'rgba(56, 189, 248, 0.6)'
                                      : theme.surfaceBorder
                                  }`,
                                  backgroundColor:
                                    openTargetScope === opt.id
                                      ? 'rgba(56, 189, 248, 0.14)'
                                      : theme.surfaceElevated,
                                  color:
                                    openTargetScope === opt.id ? '#38bdf8' : theme.textSecondary,
                                  fontSize: 10,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div
                          style={{
                            maxHeight: 210,
                            overflowY: 'auto',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2,
                          }}
                        >
                          {installedApps.map((app) => {
                            const active = preferredApp?.id === app.id;
                            return (
                              <div
                                key={app.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAppPickerOpen(false);
                                    onSelectPreferredApp(app.id, openTargetNodeId, openAsFolder);
                                  }}
                                  style={{
                                    flex: 1,
                                    minWidth: 0,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 6,
                                    padding: '5px 7px',
                                    borderRadius: 6,
                                    border: 'none',
                                    backgroundColor: active
                                      ? 'rgba(56, 189, 248, 0.14)'
                                      : 'transparent',
                                    color: active ? '#38bdf8' : theme.textPrimary,
                                    fontSize: 11.5,
                                    fontWeight: active ? 700 : 500,
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                  }}
                                >
                                  <span
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 6,
                                      minWidth: 0,
                                    }}
                                  >
                                    {app.kind === 'terminal' ? (
                                      <Terminal size={11} style={{ color: '#34d399', flexShrink: 0 }} />
                                    ) : (
                                      <ExternalLink
                                        size={11}
                                        style={{ color: active ? '#38bdf8' : '#22d3ee', flexShrink: 0 }}
                                      />
                                    )}
                                    <span
                                      style={{
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      {app.name}
                                    </span>
                                  </span>
                                  <span style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                                    <span
                                      style={{
                                        fontSize: 9.5,
                                        textTransform: 'uppercase',
                                        color: theme.textMuted,
                                      }}
                                    >
                                      {app.kind}
                                    </span>
                                    {active && <Check size={11} style={{ color: '#38bdf8' }} />}
                                  </span>
                                </button>
                                {app.isCustom && (
                                  <button
                                    type="button"
                                    title={`Remove custom app "${app.name}"`}
                                    onClick={() => onRemoveCustomApp(app.id)}
                                    style={{
                                      border: 'none',
                                      background: 'transparent',
                                      color: theme.textMuted,
                                      cursor: 'pointer',
                                      padding: 3,
                                      display: 'flex',
                                      flexShrink: 0,
                                    }}
                                  >
                                    <X size={11} />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setAppPickerOpen(false);
                            void onPickCustomApp(openTargetNodeId, openAsFolder);
                          }}
                          style={{
                            marginTop: 2,
                            borderTop: `1px solid ${theme.surfaceBorder}`,
                            padding: '6px 7px 4px',
                            borderLeft: 'none',
                            borderRight: 'none',
                            borderBottom: 'none',
                            backgroundColor: 'transparent',
                            color: '#22d3ee',
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                            textAlign: 'left',
                          }}
                        >
                          <Plus size={12} />
                          <span>Browse Other App on Computer...</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* In-App File Content Editor + Workspace Tree Scaffold */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {node.kind !== 'folder' && (node.kind !== 'root' || node.childrenIds.length === 0) && (
              <button
                type="button"
                onClick={() => onOpenFileEditor(nodeId)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  padding: '6px 9px',
                  borderRadius: 7,
                  border: '1px solid rgba(34, 211, 238, 0.45)',
                  backgroundColor: 'rgba(34, 211, 238, 0.12)',
                  color: '#22d3ee',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <FileEdit size={13} />
                <span>
                  {diskStatus.exists
                    ? 'Edit File Content Inside App'
                    : hasDraft
                      ? 'Edit Saved Virtual File Draft'
                      : 'Write / Edit File Content'}
                </span>
              </button>
            )}

            {baseFolder && (
              <button
                type="button"
                disabled={scaffoldingAll}
                onClick={async () => {
                  setScaffoldingAll(true);
                  await onScaffoldWorkspace();
                  setScaffoldingAll(false);
                }}
                title="Create all planned folders, sub-files & dependencies on disk (existing non-empty files preserved)"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  padding: '5px 9px',
                  borderRadius: 7,
                  border: `1px solid ${theme.surfaceBorder}`,
                  backgroundColor: theme.surfaceBg,
                  color: theme.textSecondary,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: scaffoldingAll ? 'wait' : 'pointer',
                }}
              >
                <FolderSync size={12} style={{ color: '#34d399' }} />
                <span>{scaffoldingAll ? 'Building Workspace...' : 'Build Full Tree to Disk'}</span>
              </button>
            )}
          </div>

          {/* Create Folder/File on Disk if linked to a real Base Folder & not on disk yet */}
          {baseFolder && diskStatus.checked && !diskStatus.exists && diskStatus.rootExists && (
            <button
              type="button"
              disabled={creatingDisk}
              onClick={async () => {
                setCreatingDisk(true);
                const ok = await onCreateOnDisk(nodeId);
                setCreatingDisk(false);
                if (ok) {
                  setDiskStatus((s) => ({ ...s, exists: true }));
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                padding: '6px 9px',
                borderRadius: 7,
                border: '1px solid rgba(52, 211, 153, 0.45)',
                backgroundColor: 'rgba(16, 185, 129, 0.14)',
                color: '#34d399',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: creatingDisk ? 'wait' : 'pointer',
              }}
            >
              {node.kind === 'folder' || node.childrenIds.length > 0 ? (
                <FolderPlus size={13} />
              ) : (
                <FilePlus2 size={13} />
              )}
              <span>
                {creatingDisk
                  ? 'Creating...'
                  : node.kind === 'folder' || node.childrenIds.length > 0
                    ? 'Create Real Folder on Disk'
                    : 'Create File on Disk'}
              </span>
            </button>
          )}
        </div>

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

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <span style={{ fontSize: 10.5, fontWeight: 600, textTransform: 'uppercase', color: theme.textMuted }}>
              Color
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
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
              {node.colorOverride && node.depth > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateNode(nodeId, { colorOverride: undefined })}
                  title="Reset to inherited branch color"
                  style={{
                    border: `1px solid ${theme.surfaceBorder}`,
                    borderRadius: 5,
                    backgroundColor: theme.surfaceElevated,
                    color: theme.textMuted,
                    fontSize: 9.5,
                    padding: '1px 5px',
                    cursor: 'pointer',
                  }}
                >
                  Auto
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Editable Note */}
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 6,
            }}
          >
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: theme.textMuted,
              }}
            >
              Note / Annotation
            </span>
            {noteDirty && (
              <button
                type="button"
                onClick={commitNote}
                style={{
                  border: 'none',
                  borderRadius: 5,
                  padding: '2px 7px',
                  backgroundColor: '#06b6d4',
                  color: '#042f2e',
                  fontSize: 10.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Save Note
              </button>
            )}
          </div>
          <textarea
            dir="auto"
            rows={2}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={commitNote}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                commitNote();
                (e.target as HTMLTextAreaElement).blur();
              }
            }}
            placeholder="Add description or note (Ctrl+Enter to save)..."
            style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
          />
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
            Node Path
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
              {diskStatus.resolvedPath || fullPath}
            </code>
            <button
              type="button"
              onClick={copyPath}
              title={
                copiedPath
                  ? 'Copied!'
                  : diskStatus.resolvedPath
                    ? 'Copy full disk path'
                    : 'Copy node path'
              }
              style={{
                background: 'transparent',
                border: 'none',
                color: copiedPath ? '#34d399' : theme.textMuted,
                cursor: 'pointer',
                padding: 3,
                flexShrink: 0,
              }}
            >
              {copiedPath ? <Check size={12} /> : <Copy size={12} />}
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
          {(node.badges.length > 0 || node.tags.length > 0) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 7 }}>
              {node.badges.map((b) => (
                <span
                  key={b}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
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
                  <X
                    size={10}
                    style={{ cursor: 'pointer', opacity: 0.75 }}
                    onClick={() =>
                      onUpdateNode(nodeId, { badges: node.badges.filter((x) => x !== b) })
                    }
                  />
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
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = newTag.trim().replace(/^[@#]/, '').replace(/\s+/g, '-');
                if (clean && !node.tags.includes(clean)) {
                  onUpdateNode(nodeId, { tags: [...node.tags, clean] });
                }
                setNewTag('');
              }}
              style={{ display: 'flex', gap: 3 }}
            >
              <input
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                placeholder="+ @tag"
                style={{ ...inputStyle, fontSize: 11.2, padding: '4px 7px' }}
              />
              {newTag.trim() && (
                <button
                  type="submit"
                  style={{
                    border: 'none',
                    borderRadius: 6,
                    padding: '0 7px',
                    backgroundColor: palette.accent,
                    color: '#090d16',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  +
                </button>
              )}
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = newBadge.trim().replace(/[\[\]]/g, '');
                if (clean && !node.badges.includes(clean)) {
                  onUpdateNode(nodeId, { badges: [...node.badges, clean] });
                }
                setNewBadge('');
              }}
              style={{ display: 'flex', gap: 3 }}
            >
              <input
                value={newBadge}
                onChange={(e) => setNewBadge(e.target.value)}
                placeholder="+ [badge]"
                style={{ ...inputStyle, fontSize: 11.2, padding: '4px 7px' }}
              />
              {newBadge.trim() && (
                <button
                  type="submit"
                  style={{
                    border: 'none',
                    borderRadius: 6,
                    padding: '0 7px',
                    backgroundColor: palette.accent,
                    color: '#090d16',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  +
                </button>
              )}
            </form>
          </div>
        </div>

        {/* Fast Searchable Cross-Link Picker */}
        <div style={{ position: 'relative' }}>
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

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 8px',
              borderRadius: 7,
              border: `1px solid ${linkDropdownOpen ? palette.accent : theme.surfaceBorder}`,
              backgroundColor: theme.surfaceElevated,
              marginBottom: 7,
            }}
          >
            <Search size={12} style={{ color: theme.textMuted, flexShrink: 0 }} />
            <input
              value={linkQuery}
              onFocus={() => setLinkDropdownOpen(true)}
              onBlur={() => window.setTimeout(() => setLinkDropdownOpen(false), 160)}
              onChange={(e) => {
                setLinkQuery(e.target.value);
                setLinkDropdownOpen(true);
              }}
              placeholder="Search node to link (->)..."
              style={{
                flex: 1,
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: theme.textPrimary,
                fontSize: 11.5,
              }}
            />
          </div>

          {linkDropdownOpen && linkCandidates.length > 0 && (
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                zIndex: 35,
                maxHeight: 185,
                overflowY: 'auto',
                borderRadius: 8,
                backgroundColor: theme.surfaceBg,
                border: `1px solid ${theme.surfaceBorder}`,
                boxShadow: '0 12px 28px rgba(0,0,0,0.45)',
                padding: 4,
              }}
            >
              {linkCandidates.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onUpdateNode(nodeId, { addCrossLinkTargetId: c.id });
                    setLinkQuery('');
                    setLinkDropdownOpen(false);
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '5px 8px',
                    borderRadius: 6,
                    border: 'none',
                    backgroundColor: 'transparent',
                    color: theme.textPrimary,
                    fontSize: 11.5,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {c.label}
                  </span>
                  <span style={{ fontSize: 10, color: theme.textMuted, fontFamily: "'JetBrains Mono', monospace" }}>
                    #{c.mnemonic}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Attach / Detach Parent Hierarchy Freedom */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 10 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <input
                value={attachQuery}
                onFocus={() => setAttachOpen(true)}
                onBlur={() => setTimeout(() => setAttachOpen(false), 140)}
                onChange={(e) => {
                  setAttachQuery(e.target.value);
                  setAttachOpen(true);
                }}
                placeholder={
                  node.parentId
                    ? `Parent: ${parent?.label ?? 'Root'} (re-attach...)`
                    : 'Independent node (attach under...)'
                }
                style={{ ...inputStyle, fontSize: 11, padding: '5px 8px' }}
              />
              {attachOpen && attachCandidates.length > 0 && (
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: '105%',
                    zIndex: 36,
                    maxHeight: 165,
                    overflowY: 'auto',
                    borderRadius: 8,
                    backgroundColor: theme.surfaceBg,
                    border: `1px solid ${theme.surfaceBorder}`,
                    boxShadow: '0 12px 28px rgba(0,0,0,0.45)',
                    padding: 4,
                  }}
                >
                  {attachCandidates.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onAttachToParent(nodeId, c.id);
                        setAttachQuery('');
                        setAttachOpen(false);
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        padding: '5px 8px',
                        borderRadius: 6,
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: theme.textPrimary,
                        fontSize: 11.5,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.label}
                      </span>
                      <span style={{ fontSize: 10, color: theme.textMuted }}>#{c.mnemonic}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {node.parentId && (
              <button
                type="button"
                onClick={() => onAttachToParent(nodeId, null)}
                title="Detach from parent to become an independent top-level node"
                style={{
                  padding: '5px 8px',
                  borderRadius: 7,
                  border: `1px solid ${theme.surfaceBorder}`,
                  backgroundColor: theme.surfaceElevated,
                  color: '#fbbf24',
                  fontSize: 10.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                Detach
              </button>
            )}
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
                title="Reveal hidden labels in this branch (Memory Mode)"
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
