import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Eye,
  FileCode2,
  HardDrive,
  Link2,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import { StudioTheme } from '../themes/palettes';
import { MapGraph, MapNode } from '../types/graph';
import { buildStarterFileContent } from '../utils/fileScaffold';

interface FileEditorModalProps {
  theme: StudioTheme;
  isOpen: boolean;
  graph: MapGraph;
  node: MapNode | null;
  baseFolder?: string;
  draftContent?: string;
  onClose: () => void;
  onSaveDraft: (nodePathKey: string, content: string) => void;
  onWriteDisk: (node: MapNode, content: string) => Promise<{ ok: boolean; path?: string; error?: string }>;
  onAttachDependency: (sourceId: string, targetId: string) => void;
  onRemoveDependency: (sourceId: string, linkId: string) => void;
}

export const FileEditorModal: React.FC<FileEditorModalProps> = ({
  theme,
  isOpen,
  graph,
  node,
  baseFolder,
  draftContent,
  onClose,
  onSaveDraft,
  onWriteDisk,
  onAttachDependency,
  onRemoveDependency,
}) => {
  const [content, setContent] = useState('');
  const [initialContent, setInitialContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isBinary, setIsBinary] = useState(false);
  const [diskExists, setDiskExists] = useState(false);
  const [resolvedPath, setResolvedPath] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [depQuery, setDepQuery] = useState('');
  const [depPickerOpen, setDepPickerOpen] = useState(false);

  const pathKey = node ? node.path.join('/') : '';

  useEffect(() => {
    if (!isOpen || !node) return;
    let cancelled = false;
    setIsBinary(false);
    setStatusMsg(null);
    setPreviewMode(false);
    setDepQuery('');
    setDepPickerOpen(false);

    if (!baseFolder) {
      const seed = draftContent !== undefined ? draftContent : buildStarterFileContent(node, graph);
      setContent(seed);
      setInitialContent(seed);
      setDiskExists(false);
      setResolvedPath('');
      return;
    }

    setLoading(true);
    fetch('/api/read-file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rootPath: baseFolder, nodePath: node.path }),
    })
      .then((r) => r.json())
      .then(
        (data: {
          exists?: boolean;
          path?: string;
          isBinary?: boolean;
          content?: string;
          error?: string;
        }) => {
          if (cancelled) return;
          setLoading(false);
          if (data.error) {
            setStatusMsg(data.error);
            const fallback = draftContent !== undefined ? draftContent : buildStarterFileContent(node, graph);
            setContent(fallback);
            setInitialContent(fallback);
            return;
          }
          setResolvedPath(data.path ?? '');
          setDiskExists(Boolean(data.exists));
          if (data.isBinary) {
            setIsBinary(true);
            setContent('');
            setInitialContent('');
            return;
          }
          const loaded =
            data.exists && typeof data.content === 'string' && data.content.length > 0
              ? data.content
              : draftContent !== undefined
                ? draftContent
                : data.exists
                  ? data.content ?? ''
                  : buildStarterFileContent(node, graph);
          setContent(loaded);
          setInitialContent(data.exists ? data.content ?? '' : loaded);
        }
      )
      .catch(() => {
        if (!cancelled) {
          setLoading(false);
          const fallback = draftContent !== undefined ? draftContent : buildStarterFileContent(node, graph);
          setContent(fallback);
          setInitialContent(fallback);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [baseFolder, draftContent, graph, isOpen, node]);

  const outgoingLinks = useMemo(
    () => (node ? graph.crossLinks.filter((l) => l.sourceId === node.id) : []),
    [graph.crossLinks, node]
  );

  const depCandidates = useMemo(() => {
    if (!depPickerOpen || !node) return [];
    const q = depQuery.trim().toLowerCase();
    const out: MapNode[] = [];
    for (const id of graph.orderedNodeIds) {
      if (id === node.id) continue;
      const n = graph.nodes[id];
      if (!n) continue;
      if (!q || n.label.toLowerCase().includes(q) || n.mnemonicIndex.includes(q)) {
        out.push(n);
        if (out.length >= 25) break;
      }
    }
    return out;
  }, [depPickerOpen, depQuery, graph.nodes, graph.orderedNodeIds, node]);

  const isDirty = content !== initialContent;

  const handleSave = async (writeToDisk: boolean) => {
    if (!node || isBinary) return;
    onSaveDraft(pathKey, content);
    if (!writeToDisk || !baseFolder) {
      setInitialContent(content);
      setStatusMsg('Saved draft in workspace map');
      return;
    }
    setSaving(true);
    const res = await onWriteDisk(node, content);
    setSaving(false);
    if (res.ok) {
      setInitialContent(content);
      setDiskExists(true);
      if (res.path) setResolvedPath(res.path);
      setStatusMsg('Saved to disk');
    } else {
      setStatusMsg(res.error || 'Failed to write file');
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave(Boolean(baseFolder));
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!isOpen || !node) return null;

  const lineCount = content ? content.split('\n').length : 0;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        backgroundColor: 'rgba(2, 6, 17, 0.74)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(920px, 95vw)',
          height: 'min(700px, 88vh)',
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
          borderRadius: 16,
          boxShadow: '0 28px 64px rgba(0,0,0,0.55)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '12px 16px',
            borderBottom: `1px solid ${theme.surfaceBorder}`,
            backgroundColor: theme.surfaceElevated,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <FileCode2 size={18} style={{ color: '#22d3ee', flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: theme.textPrimary }}>
                  {node.label}
                </span>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 999,
                    backgroundColor: diskExists
                      ? 'rgba(52, 211, 153, 0.16)'
                      : 'rgba(251, 191, 36, 0.16)',
                    color: diskExists ? '#34d399' : '#fbbf24',
                  }}
                >
                  {diskExists ? 'On Disk' : 'Virtual Draft'}
                </span>
                {isDirty && (
                  <span style={{ fontSize: 10, fontWeight: 700, color: '#fbbf24' }}>
                    Unsaved
                  </span>
                )}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: theme.textMuted,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                {resolvedPath || pathKey}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => setPreviewMode((p) => !p)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 9px',
                borderRadius: 8,
                border: `1px solid ${theme.surfaceBorder}`,
                backgroundColor: theme.surfaceBg,
                color: theme.textSecondary,
                fontSize: 11.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {previewMode ? <Code2 size={13} /> : <Eye size={13} />}
              <span>{previewMode ? 'Edit' : 'Preview'}</span>
            </button>

            <button
              type="button"
              disabled={saving || isBinary}
              onClick={() => void handleSave(Boolean(baseFolder))}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 12px',
                borderRadius: 8,
                border: 'none',
                backgroundColor: '#22d3ee',
                color: '#042f2e',
                fontSize: 12,
                fontWeight: 700,
                cursor: saving || isBinary ? 'not-allowed' : 'pointer',
                opacity: isBinary ? 0.45 : 1,
              }}
            >
              {baseFolder ? <HardDrive size={13} /> : <Save size={13} />}
              <span>
                {saving
                  ? 'Saving...'
                  : baseFolder
                    ? diskExists
                      ? 'Save to Disk (Ctrl+S)'
                      : 'Create & Save to Disk'
                    : 'Save Draft (Ctrl+S)'}
              </span>
            </button>

            <button
              type="button"
              onClick={onClose}
              style={{
                border: 'none',
                background: 'transparent',
                color: theme.textMuted,
                cursor: 'pointer',
                padding: 4,
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Dependency Bar: Attach / View Dependencies directly while editing file */}
        <div
          style={{
            padding: '8px 16px',
            borderBottom: `1px solid ${theme.surfaceBorder}`,
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 6,
            backgroundColor: theme.surfaceBg,
          }}
        >
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              color: theme.textMuted,
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              textTransform: 'uppercase',
            }}
          >
            <Link2 size={11} style={{ color: '#a78bfa' }} />
            Dependencies ({outgoingLinks.length}):
          </span>

          {outgoingLinks.map((l) => {
            const tgt = graph.nodes[l.targetId];
            if (!tgt) return null;
            return (
              <span
                key={l.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 11,
                  padding: '2px 7px',
                  borderRadius: 6,
                  backgroundColor: 'rgba(167, 139, 250, 0.14)',
                  border: '1px solid rgba(167, 139, 250, 0.35)',
                  color: '#c4b5fd',
                }}
              >
                <span>→ {tgt.label}</span>
                <button
                  type="button"
                  onClick={() => onRemoveDependency(node.id, l.id)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#c4b5fd',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'flex',
                  }}
                >
                  <X size={10} />
                </button>
              </span>
            );
          })}

          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setDepPickerOpen((o) => !o)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 8px',
                borderRadius: 6,
                border: `1px solid ${theme.surfaceBorder}`,
                backgroundColor: theme.surfaceElevated,
                color: theme.textSecondary,
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              + Attach File / Node Link
            </button>

            {depPickerOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: '110%',
                  left: 0,
                  zIndex: 40,
                  width: 280,
                  padding: 6,
                  borderRadius: 9,
                  backgroundColor: theme.surfaceElevated,
                  border: `1px solid ${theme.surfaceBorder}`,
                  boxShadow: '0 14px 32px rgba(0,0,0,0.45)',
                }}
              >
                <input
                  autoFocus
                  value={depQuery}
                  onChange={(e) => setDepQuery(e.target.value)}
                  placeholder="Search target file or node..."
                  style={{
                    width: '100%',
                    padding: '5px 8px',
                    borderRadius: 6,
                    border: `1px solid ${theme.surfaceBorder}`,
                    backgroundColor: theme.surfaceBg,
                    color: theme.textPrimary,
                    fontSize: 11.5,
                    outline: 'none',
                    marginBottom: 4,
                  }}
                />
                <div style={{ maxHeight: 180, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {depCandidates.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => {
                        onAttachDependency(node.id, cand.id);
                        setDepPickerOpen(false);
                        setDepQuery('');
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '5px 7px',
                        borderRadius: 6,
                        border: 'none',
                        background: 'transparent',
                        color: theme.textPrimary,
                        fontSize: 11.5,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {cand.label}
                      </span>
                      <span style={{ fontSize: 10, color: theme.textMuted }}>#{cand.mnemonicIndex}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              const starter = buildStarterFileContent(node, graph);
              setContent((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${starter}` : starter));
            }}
            title="Insert starter template & dependency header"
            style={{
              marginLeft: 'auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '3px 8px',
              borderRadius: 6,
              border: `1px solid ${theme.surfaceBorder}`,
              backgroundColor: theme.surfaceElevated,
              color: '#34d399',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Sparkles size={11} />
            <span>Insert Starter / Links</span>
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: 14 }}>
          {loading ? (
            <div style={{ margin: 'auto', fontSize: 13, color: theme.textMuted }}>Loading file...</div>
          ) : isBinary ? (
            <div style={{ margin: 'auto', textAlign: 'center', color: theme.textSecondary, fontSize: 13 }}>
              Binary file detected — open with an external app from the Inspector panel.
            </div>
          ) : previewMode ? (
            <pre
              dir="auto"
              style={{
                flex: 1,
                margin: 0,
                padding: 14,
                borderRadius: 10,
                backgroundColor: theme.surfaceElevated,
                border: `1px solid ${theme.surfaceBorder}`,
                color: theme.textPrimary,
                fontSize: 13,
                lineHeight: 1.65,
                whiteSpace: 'pre-wrap',
                overflowY: 'auto',
                fontFamily: 'inherit',
              }}
            >
              {content || '(Empty file)'}
            </pre>
          ) : (
            <textarea
              dir="auto"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault();
                  const target = e.currentTarget;
                  const start = target.selectionStart;
                  const end = target.selectionEnd;
                  const next = `${content.slice(0, start)}  ${content.slice(end)}`;
                  setContent(next);
                  requestAnimationFrame(() => {
                    target.selectionStart = target.selectionEnd = start + 2;
                  });
                }
              }}
              spellCheck={false}
              placeholder="Write file contents, architecture notes, code, or [[WikiLink]] dependencies..."
              style={{
                flex: 1,
                width: '100%',
                resize: 'none',
                padding: 14,
                borderRadius: 10,
                backgroundColor: theme.surfaceElevated,
                border: `1px solid ${theme.surfaceBorder}`,
                color: theme.textPrimary,
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 12.5,
                lineHeight: 1.6,
                outline: 'none',
              }}
            />
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '8px 16px',
            borderTop: `1px solid ${theme.surfaceBorder}`,
            backgroundColor: theme.surfaceElevated,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 11,
            color: theme.textMuted,
          }}
        >
          <span>
            {lineCount} lines · {content.length} chars
          </span>
          {statusMsg && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#34d399', fontWeight: 600 }}>
              <Check size={12} />
              {statusMsg}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

