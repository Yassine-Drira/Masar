import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  FolderOpen,
  Layers,
  Pin,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { parseTextToGraph } from '../parser/universalParser';
import { SavedMindmap } from '../store/workspaceStore';
import { StudioTheme } from '../themes/palettes';

interface MapsManagerModalProps {
  theme: StudioTheme;
  isOpen: boolean;
  maps: SavedMindmap[];
  activeMapId: string;
  onClose: () => void;
  onSelectMap: (id: string) => void;
  onCreateMap: (template: 'blank' | 'markdown' | 'ascii', title: string) => void;
  onRenameMap: (id: string, title: string) => void;
  onDuplicateMap: (id: string) => void;
  onTogglePinMap: (id: string) => void;
  onDeleteMap: (id: string) => void;
  onImportMaps: (imported: SavedMindmap[]) => void;
}

export const MapsManagerModal: React.FC<MapsManagerModalProps> = ({
  theme,
  isOpen,
  maps,
  activeMapId,
  onClose,
  onSelectMap,
  onCreateMap,
  onRenameMap,
  onDuplicateMap,
  onTogglePinMap,
  onDeleteMap,
  onImportMaps,
}) => {
  const [query, setQuery] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newTemplate, setNewTemplate] = useState<'blank' | 'markdown' | 'ascii'>('markdown');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const enriched = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...maps]
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt)
      .filter((m) => !q || m.title.toLowerCase().includes(q) || m.text.toLowerCase().includes(q))
      .map((m) => {
        const g = parseTextToGraph(m.text, m.format);
        return {
          map: m,
          nodeCount: g.stats.totalNodes,
          linkCount: g.stats.crossLinkCount,
          detectedFormat: g.detectedFormat,
        };
      });
  }, [maps, query]);

  if (!isOpen) return null;

  const handleExportLibrary = () => {
    const blob = new Blob([JSON.stringify({ version: 2, maps }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mapgraph-library-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (file: File) => {
    try {
      const content = await file.text();
      if (file.name.endsWith('.json')) {
        const parsed = JSON.parse(content) as { maps?: SavedMindmap[] } | SavedMindmap[];
        const list = Array.isArray(parsed) ? parsed : parsed.maps;
        if (Array.isArray(list) && list.length > 0) {
          onImportMaps(list);
          return;
        }
      }
      // Fallback: import .txt/.md as a new mindmap
      onImportMaps([
        {
          id: `map_import_${Date.now()}`,
          title: file.name.replace(/\.[^.]+$/, ''),
          text: content,
          format: 'auto',
          layoutMode: 'mindmap',
          themeId: theme.id,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ]);
    } catch {
      // ignore invalid import
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        backgroundColor: 'rgba(0, 0, 0, 0.6)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(860px, 94vw)',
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
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Layers size={18} style={{ color: '#22d3ee' }} />
            <div>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: theme.textPrimary }}>
                Mindmap Library &amp; Workspace Manager
              </h2>
              <div style={{ fontSize: 11, color: theme.textMuted }}>
                Create, rename, pin, duplicate, delete, and back up your local mindmaps ({maps.length} saved)
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,.txt,.md"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 10px',
                borderRadius: 8,
                border: `1px solid ${theme.surfaceBorder}`,
                backgroundColor: theme.surfaceElevated,
                color: theme.textSecondary,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Upload size={13} />
              <span>Import</span>
            </button>
            <button
              type="button"
              onClick={handleExportLibrary}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 10px',
                borderRadius: 8,
                border: `1px solid ${theme.surfaceBorder}`,
                backgroundColor: theme.surfaceElevated,
                color: theme.textSecondary,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Download size={13} />
              <span>Backup JSON</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{ background: 'transparent', border: 'none', color: theme.textMuted, cursor: 'pointer' }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Create New Mindmap Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onCreateMap(newTemplate, newTitle.trim() || 'Untitled Mindmap');
            setNewTitle('');
          }}
          style={{
            padding: '12px 18px',
            borderBottom: `1px solid ${theme.surfaceBorder}`,
            backgroundColor: theme.surfaceElevated,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New mindmap title (e.g. System Architecture Q1)..."
            style={{
              flex: 1,
              minWidth: 200,
              padding: '7px 11px',
              borderRadius: 8,
              border: `1px solid ${theme.surfaceBorder}`,
              backgroundColor: theme.surfaceBg,
              color: theme.textPrimary,
              fontSize: 12.5,
              outline: 'none',
            }}
          />
          <select
            value={newTemplate}
            onChange={(e) => setNewTemplate(e.target.value as 'blank' | 'markdown' | 'ascii')}
            style={{
              padding: '7px 10px',
              borderRadius: 8,
              border: `1px solid ${theme.surfaceBorder}`,
              backgroundColor: theme.surfaceBg,
              color: theme.textPrimary,
              fontSize: 12,
            }}
          >
            <option value="markdown">Markdown Starter</option>
            <option value="ascii">ASCII Tree Starter</option>
            <option value="blank">Minimal Blank Map</option>
          </select>
          <button
            type="submit"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '7px 14px',
              borderRadius: 8,
              border: 'none',
              backgroundColor: '#06b6d4',
              color: '#042f2e',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Plus size={14} />
            <span>Create Mindmap</span>
          </button>
        </form>

        {/* Filter Search */}
        <div
          style={{
            padding: '10px 18px',
            borderBottom: `1px solid ${theme.surfaceBorder}`,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Search size={14} style={{ color: theme.textMuted }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter saved mindmaps by title or content..."
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: theme.textPrimary,
              fontSize: 12.5,
            }}
          />
        </div>

        {/* Cards List */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: 16,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
            gap: 12,
            alignContent: 'start',
          }}
        >
          {enriched.map(({ map, nodeCount, linkCount, detectedFormat }) => {
            const isActive = map.id === activeMapId;
            const isEditing = editingId === map.id;
            const isConfirmingDelete = confirmDeleteId === map.id;

            return (
              <div
                key={map.id}
                style={{
                  borderRadius: 11,
                  padding: 13,
                  backgroundColor: isActive ? 'rgba(34, 211, 238, 0.09)' : theme.surfaceElevated,
                  border: `1.5px solid ${isActive ? '#22d3ee' : theme.surfaceBorder}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 9,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 }}>
                  {isEditing ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1 }}>
                      <input
                        autoFocus
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && editDraft.trim()) {
                            onRenameMap(map.id, editDraft.trim());
                            setEditingId(null);
                          } else if (e.key === 'Escape') {
                            setEditingId(null);
                          }
                        }}
                        style={{
                          flex: 1,
                          padding: '3px 6px',
                          borderRadius: 6,
                          border: `1px solid #22d3ee`,
                          backgroundColor: theme.surfaceBg,
                          color: theme.textPrimary,
                          fontSize: 13,
                          fontWeight: 600,
                          outline: 'none',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (editDraft.trim()) onRenameMap(map.id, editDraft.trim());
                          setEditingId(null);
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#34d399',
                          cursor: 'pointer',
                          padding: 2,
                        }}
                      >
                        <Check size={14} />
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => {
                        onSelectMap(map.id);
                        onClose();
                      }}
                      style={{ cursor: 'pointer', flex: 1, minWidth: 0 }}
                    >
                      <div
                        style={{
                          fontSize: 13.5,
                          fontWeight: 700,
                          color: theme.textPrimary,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {map.title}
                      </div>
                      <div style={{ fontSize: 11, color: theme.textMuted, marginTop: 2 }}>
                        {nodeCount} nodes · {linkCount} links · {detectedFormat}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    title={map.pinned ? 'Unpin' : 'Pin to top'}
                    onClick={() => onTogglePinMap(map.id)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: map.pinned ? '#fbbf24' : theme.textMuted,
                      cursor: 'pointer',
                      padding: 2,
                    }}
                  >
                    <Pin size={13} />
                  </button>
                </div>

                {/* Metadata row */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10.5, color: theme.textMuted }}>
                  <span>Layout: {map.layoutMode}</span>
                  <span>{new Date(map.updatedAt).toLocaleDateString()}</span>
                </div>

                {/* Actions */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 5,
                    paddingTop: 6,
                    borderTop: `1px solid ${theme.surfaceBorder}`,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectMap(map.id);
                      onClose();
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '4px 9px',
                      borderRadius: 6,
                      border: 'none',
                      backgroundColor: isActive ? '#22d3ee' : theme.surfaceBg,
                      color: isActive ? '#042f2e' : theme.textPrimary,
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <FolderOpen size={12} />
                    <span>{isActive ? 'Active' : 'Open'}</span>
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <button
                      type="button"
                      title="Rename mindmap"
                      onClick={() => {
                        setEditingId(map.id);
                        setEditDraft(map.title);
                      }}
                      style={{
                        background: 'transparent',
                        border: `1px solid ${theme.surfaceBorder}`,
                        borderRadius: 6,
                        color: theme.textSecondary,
                        cursor: 'pointer',
                        padding: '4px 6px',
                      }}
                    >
                      <Edit3 size={12} />
                    </button>

                    <button
                      type="button"
                      title="Duplicate mindmap"
                      onClick={() => onDuplicateMap(map.id)}
                      style={{
                        background: 'transparent',
                        border: `1px solid ${theme.surfaceBorder}`,
                        borderRadius: 6,
                        color: theme.textSecondary,
                        cursor: 'pointer',
                        padding: '4px 6px',
                      }}
                    >
                      <Copy size={12} />
                    </button>

                    {maps.length > 1 &&
                      (isConfirmingDelete ? (
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteMap(map.id);
                            setConfirmDeleteId(null);
                          }}
                          style={{
                            border: 'none',
                            borderRadius: 6,
                            backgroundColor: '#e11d48',
                            color: '#fff',
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: 'pointer',
                            padding: '4px 7px',
                          }}
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          title="Delete mindmap"
                          onClick={() => setConfirmDeleteId(map.id)}
                          style={{
                            background: 'transparent',
                            border: `1px solid rgba(244, 63, 94, 0.35)`,
                            borderRadius: 6,
                            color: '#fb7185',
                            cursor: 'pointer',
                            padding: '4px 6px',
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
