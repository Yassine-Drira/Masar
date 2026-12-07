import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Brain,
  ChevronRight,
  Download,
  Eye,
  Focus,
  FolderGit2,
  GitFork,
  Hash,
  Link2,
  Network,
  Orbit,
  PanelLeft,
  RotateCcw,
  Search,
} from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { CommandPalette } from './components/CommandPalette';
import { ExportModal } from './components/ExportModal';
import { GraphCanvas } from './components/GraphCanvas';
import { InspectorPanel } from './components/InspectorPanel';
import { LeftSidebar } from './components/LeftSidebar';
import { RepoAnalyzerModal } from './components/RepoAnalyzerModal';
import { SyntaxModal } from './components/SyntaxModal';
import { PRESETS } from './data/presets';
import { computeGraphLayout } from './layout/deterministicLayout';
import {
  addChildNodeToText,
  addSiblingNodeToText,
  deleteNodeFromText,
  NodeEditPatch,
  updateNodeInText,
} from './parser/graphSerializer';
import { parseTextToGraph } from './parser/universalParser';
import { THEMES } from './themes/palettes';
import { InputFormat, LayoutMode, NodeKind, ThemeId } from './types/graph';

const STORAGE_KEY = 'mapgraph_studio_workspace_v1';

interface SavedWorkspace {
  presetId: string;
  text: string;
  format: InputFormat;
  layoutMode: LayoutMode;
  themeId: ThemeId;
}

function loadSavedWorkspace(): SavedWorkspace | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedWorkspace>;
    if (typeof parsed.text === 'string' && parsed.text.trim().length > 0) {
      return {
        presetId: parsed.presetId ?? 'custom',
        text: parsed.text,
        format: parsed.format ?? 'auto',
        layoutMode: parsed.layoutMode ?? 'mindmap',
        themeId: parsed.themeId && THEMES[parsed.themeId] ? parsed.themeId : 'obsidian-night',
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function App() {
  const initial = useMemo(() => loadSavedWorkspace(), []);

  const [presetId, setPresetId] = useState<string>(initial?.presetId ?? 'workspace-tree');
  const [text, setText] = useState<string>(initial?.text ?? PRESETS[0].content);
  const [format, setFormat] = useState<InputFormat>(initial?.format ?? 'auto');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(initial?.layoutMode ?? 'mindmap');
  const [themeId, setThemeId] = useState<ThemeId>(initial?.themeId ?? 'obsidian-night');

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [showCrossLinks, setShowCrossLinks] = useState(true);
  const [showMnemonics, setShowMnemonics] = useState(true);
  const [spotlightActive, setSpotlightActive] = useState(true);

  // Memorization / Active Recall Mode
  const [memoryMode, setMemoryMode] = useState(false);
  const [memoryDepthThreshold, setMemoryDepthThreshold] = useState(2);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());

  // Modals & Navigation triggers
  const [searchOpen, setSearchOpen] = useState(false);
  const [syntaxOpen, setSyntaxOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [repoModalOpen, setRepoModalOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ nodeId: string; nonce: number } | null>(null);
  const [fitNonce, setFitNonce] = useState(0);

  // Persist workspace locally
  useEffect(() => {
    try {
      const payload: SavedWorkspace = { presetId, text, format, layoutMode, themeId };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }, [presetId, text, format, layoutMode, themeId]);

  const theme = THEMES[themeId];
  const graph = useMemo(() => parseTextToGraph(text, format), [text, format]);

  const layout = useMemo(
    () =>
      computeGraphLayout(graph, {
        mode: layoutMode,
        collapsedIds,
        compact: graph.stats.totalNodes > 60,
        showMnemonics,
      }),
    [graph, layoutMode, collapsedIds, showMnemonics]
  );

  const selectAndFocus = useCallback(
    (nodeId: string) => {
      setSelectedId(nodeId);
      setCollapsedIds((prev) => {
        const next = new Set(prev);
        let curr = graph.nodes[nodeId]?.parentId ?? null;
        while (curr) {
          next.delete(curr);
          curr = graph.nodes[curr]?.parentId ?? null;
        }
        return next;
      });
      setFocusRequest({ nodeId, nonce: Date.now() });
    },
    [graph.nodes]
  );

  const findNodeByPath = useCallback(
    (targetText: string, path: string[]): string | null => {
      const parsed = parseTextToGraph(targetText, format);
      const joined = path.join('/');
      const exact = parsed.orderedNodeIds.find((id) => parsed.nodes[id].path.join('/') === joined);
      return exact ?? null;
    },
    [format]
  );

  const handleAddChild = useCallback(
    (parentId: string, label = 'New Item', kind: NodeKind = 'topic') => {
      const { text: nextText, newPath } = addChildNodeToText(graph, parentId, label, kind);
      setText(nextText);
      setCollapsedIds((prev) => {
        const next = new Set(prev);
        next.delete(parentId);
        return next;
      });
      const newId = findNodeByPath(nextText, newPath);
      if (newId) {
        setSelectedId(newId);
      }
    },
    [findNodeByPath, graph]
  );

  const handleAddSibling = useCallback(
    (siblingId: string, label = 'New Item', kind: NodeKind = 'topic') => {
      const { text: nextText, newPath } = addSiblingNodeToText(graph, siblingId, label, kind);
      setText(nextText);
      const newId = findNodeByPath(nextText, newPath);
      if (newId) {
        setSelectedId(newId);
      }
    },
    [findNodeByPath, graph]
  );

  const handleUpdateNode = useCallback(
    (nodeId: string, patch: NodeEditPatch) => {
      const { text: nextText, updatedPath } = updateNodeInText(graph, nodeId, patch);
      setText(nextText);
      const newId = findNodeByPath(nextText, updatedPath);
      if (newId) {
        setSelectedId(newId);
      }
    },
    [findNodeByPath, graph]
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      const { text: nextText, fallbackSelectId } = deleteNodeFromText(graph, nodeId);
      setText(nextText);
      setSelectedId(fallbackSelectId);
    },
    [graph]
  );

  const toggleCollapse = useCallback((nodeId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  }, []);

  const expandToDepth = useCallback(
    (maxOpenDepth: number) => {
      const next = new Set<string>();
      if (Number.isFinite(maxOpenDepth)) {
        for (const id of graph.orderedNodeIds) {
          const n = graph.nodes[id];
          if (n.depth >= maxOpenDepth && n.childrenIds.length > 0) {
            next.add(id);
          }
        }
      }
      setCollapsedIds(next);
      setFitNonce((n) => n + 1);
    },
    [graph.nodes, graph.orderedNodeIds]
  );

  const handleRevealNode = useCallback((nodeId: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      next.add(nodeId);
      return next;
    });
  }, []);

  const handleRevealSubtree = useCallback(
    (nodeId: string) => {
      setRevealedIds((prev) => {
        const next = new Set(prev);
        const walk = (id: string) => {
          next.add(id);
          for (const cid of graph.nodes[id]?.childrenIds ?? []) {
            walk(cid);
          }
        };
        walk(nodeId);
        return next;
      });
    },
    [graph.nodes]
  );

  // Global & Canvas Keyboard Navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isEditing = tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setSyntaxOpen(false);
        setExportOpen(false);
        setRepoModalOpen(false);
        return;
      }

      if (isEditing || searchOpen || syntaxOpen || exportOpen || repoModalOpen) return;

      if (e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFitNonce((n) => n + 1);
        return;
      }

      if (!selectedId || !graph.nodes[selectedId]) return;
      const curr = graph.nodes[selectedId];

      if (e.key === 'Tab') {
        e.preventDefault();
        handleAddChild(selectedId, 'New Item', curr.kind === 'folder' ? 'folder' : 'topic');
      } else if (e.key === 'Enter' && curr.parentId) {
        e.preventDefault();
        handleAddSibling(selectedId, 'New Sibling', curr.kind);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && curr.parentId) {
        e.preventDefault();
        handleDeleteNode(selectedId);
      } else if (e.key === ' ') {
        e.preventDefault();
        if (memoryMode && curr.depth >= memoryDepthThreshold && !revealedIds.has(selectedId)) {
          handleRevealNode(selectedId);
        } else if (curr.childrenIds.length > 0) {
          toggleCollapse(selectedId);
        }
      } else if (e.key === 'ArrowLeft' && curr.parentId) {
        e.preventDefault();
        selectAndFocus(curr.parentId);
      } else if (e.key === 'ArrowRight' && curr.childrenIds.length > 0) {
        e.preventDefault();
        selectAndFocus(curr.childrenIds[0]);
      } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && curr.parentId) {
        e.preventDefault();
        const siblings = graph.nodes[curr.parentId]?.childrenIds ?? [];
        const idx = siblings.indexOf(selectedId);
        const nextIdx = e.key === 'ArrowDown' ? idx + 1 : idx - 1;
        if (nextIdx >= 0 && nextIdx < siblings.length) {
          selectAndFocus(siblings[nextIdx]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    exportOpen,
    graph.nodes,
    handleAddChild,
    handleAddSibling,
    handleDeleteNode,
    handleRevealNode,
    memoryDepthThreshold,
    memoryMode,
    repoModalOpen,
    revealedIds,
    searchOpen,
    selectAndFocus,
    selectedId,
    syntaxOpen,
    toggleCollapse,
  ]);

  const memoryTotals = useMemo(() => {
    if (!memoryMode) return { total: 0, revealed: 0 };
    let total = 0;
    let revealed = 0;
    for (const id of graph.orderedNodeIds) {
      if (graph.nodes[id].depth >= memoryDepthThreshold) {
        total++;
        if (revealedIds.has(id)) revealed++;
      }
    }
    return { total, revealed };
  }, [graph.nodes, graph.orderedNodeIds, memoryDepthThreshold, memoryMode, revealedIds]);

  const selectedNode = selectedId ? graph.nodes[selectedId] : null;
  const breadcrumbs = useMemo(() => {
    if (!selectedNode) return [];
    const chain: Array<{ id: string; label: string }> = [];
    let curr: string | null = selectedNode.id;
    while (curr && graph.nodes[curr]) {
      chain.unshift({ id: curr, label: graph.nodes[curr].label });
      curr = graph.nodes[curr].parentId;
    }
    return chain;
  }, [graph.nodes, selectedNode]);

  const btnStyle = (active: boolean, accent = '#22d3ee'): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    padding: '4px 7px',
    borderRadius: 7,
    border: `1px solid ${active ? accent : theme.surfaceBorder}`,
    backgroundColor: active ? 'rgba(34, 211, 238, 0.14)' : theme.surfaceElevated,
    color: active ? theme.textPrimary : theme.textSecondary,
    fontSize: 11.5,
    fontWeight: 500,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  });

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: theme.canvasBg,
        color: theme.textPrimary,
      }}
    >
      {/* Top Studio Header */}
      <header
        style={{
          height: 50,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 10px',
          gap: 6,
          backgroundColor: theme.surfaceBg,
          borderBottom: `1px solid ${theme.surfaceBorder}`,
          overflowX: 'auto',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => setSidebarOpen((s) => !s)}
            title="Toggle Sidebar"
            style={btnStyle(sidebarOpen)}
          >
            <PanelLeft size={14} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingRight: 6 }}>
            <BrandLogo size={30} />
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.1 }}>MapGraph</div>
              <div style={{ fontSize: 10, color: theme.textMuted }}>Deterministic Studio</div>
            </div>
          </div>

          <select
            value={presetId}
            onChange={(e) => {
              const found = PRESETS.find((p) => p.id === e.target.value);
              if (found) {
                setPresetId(found.id);
                setText(found.content);
                setFormat(found.format);
                setCollapsedIds(new Set());
                setSelectedId(null);
                setRevealedIds(new Set());
                setTimeout(() => setFitNonce((n) => n + 1), 30);
              }
            }}
            style={{
              backgroundColor: theme.surfaceElevated,
              color: theme.textPrimary,
              border: `1px solid ${theme.surfaceBorder}`,
              borderRadius: 7,
              padding: '4px 6px',
              fontSize: 11.5,
              fontWeight: 500,
              cursor: 'pointer',
              maxWidth: 144,
            }}
          >
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
            {presetId === 'repo-analysis' && <option value="repo-analysis">Analyzed Repo</option>}
            {presetId === 'custom' && <option value="custom">Custom Map</option>}
          </select>

          <button
            type="button"
            onClick={() => setRepoModalOpen(true)}
            title="Analyze local repository architecture (GitDiagram + Graphify)"
            style={btnStyle(false, '#34d399')}
          >
            <FolderGit2 size={14} style={{ color: '#34d399' }} />
            <span>Repo AI</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          <div
            style={{
              display: 'flex',
              backgroundColor: theme.surfaceElevated,
              borderRadius: 8,
              padding: 2,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            {(
              [
                { id: 'mindmap', label: 'Mindmap', icon: <GitFork size={13} /> },
                { id: 'radial', label: 'Radial', icon: <Orbit size={13} /> },
                { id: 'hierarchy', label: 'Hierarchy', icon: <Network size={13} /> },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setLayoutMode(m.id);
                  setTimeout(() => setFitNonce((n) => n + 1), 20);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 7px',
                  borderRadius: 6,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 11.5,
                  fontWeight: 600,
                  backgroundColor: layoutMode === m.id ? theme.surfaceBg : 'transparent',
                  color: layoutMode === m.id ? theme.textPrimary : theme.textMuted,
                }}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          <div
            title="Expand visible depth"
            style={{
              display: 'flex',
              alignItems: 'center',
              backgroundColor: theme.surfaceElevated,
              borderRadius: 8,
              padding: 2,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            {[
              { label: 'L1', depth: 1 },
              { label: 'L2', depth: 2 },
              { label: 'L3', depth: 3 },
              { label: 'All', depth: Infinity },
            ].map((lvl) => (
              <button
                key={lvl.label}
                type="button"
                onClick={() => expandToDepth(lvl.depth)}
                style={{
                  padding: '4px 7px',
                  borderRadius: 6,
                  border: 'none',
                  background: 'transparent',
                  color: theme.textSecondary,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {lvl.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowMnemonics((v) => !v)}
            title="Toggle mnemonic numbering (1.2.3)"
            style={btnStyle(showMnemonics)}
          >
            <Hash size={13} />
            <span>Index</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCrossLinks((v) => !v)}
            title="Toggle semantic cross-links (->)"
            style={btnStyle(showCrossLinks)}
          >
            <Link2 size={13} />
            <span>Links</span>
          </button>

          <button
            type="button"
            onClick={() => setSpotlightActive((v) => !v)}
            title="Dim unrelated branches on hover/select"
            style={btnStyle(spotlightActive)}
          >
            <Focus size={13} />
            <span>Focus</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => {
              setMemoryMode((v) => !v);
              setRevealedIds(new Set());
            }}
            title="Active Recall Memory Mode: blur deeper labels to test memorization"
            style={btnStyle(memoryMode, '#a78bfa')}
          >
            <Brain size={14} />
            <span>Memory</span>
            {memoryMode && (
              <span
                style={{
                  fontSize: 10.5,
                  fontFamily: "'JetBrains Mono', monospace",
                  color: '#c4b5fd',
                }}
              >
                {memoryTotals.revealed}/{memoryTotals.total}
              </span>
            )}
          </button>

          {memoryMode && (
            <>
              <select
                value={memoryDepthThreshold}
                onChange={(e) => {
                  setMemoryDepthThreshold(Number(e.target.value));
                  setRevealedIds(new Set());
                }}
                style={{
                  backgroundColor: theme.surfaceElevated,
                  color: theme.textPrimary,
                  border: `1px solid ${theme.surfaceBorder}`,
                  borderRadius: 7,
                  padding: '4px 6px',
                  fontSize: 11.5,
                }}
              >
                <option value={1}>Hide L1+</option>
                <option value={2}>Hide L2+</option>
                <option value={3}>Hide L3+</option>
              </select>
              <button
                type="button"
                onClick={() => setRevealedIds(new Set())}
                title="Re-blur all nodes"
                style={btnStyle(false)}
              >
                <RotateCcw size={13} />
              </button>
              <button
                type="button"
                onClick={() => setRevealedIds(new Set(graph.orderedNodeIds))}
                title="Reveal all nodes"
                style={btnStyle(false)}
              >
                <Eye size={13} />
              </button>
            </>
          )}

          <select
            value={themeId}
            onChange={(e) => setThemeId(e.target.value as ThemeId)}
            style={{
              backgroundColor: theme.surfaceElevated,
              color: theme.textPrimary,
              border: `1px solid ${theme.surfaceBorder}`,
              borderRadius: 7,
              padding: '4px 6px',
              fontSize: 11.5,
              cursor: 'pointer',
            }}
          >
            {Object.values(THEMES).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            title="Quick Jump (Ctrl+K)"
            style={btnStyle(false)}
          >
            <Search size={13} />
            <span>⌘K</span>
          </button>

          <button
            type="button"
            onClick={() => setSyntaxOpen(true)}
            title="Universal Syntax & AI Skill Prompt"
            style={btnStyle(false)}
          >
            <BookOpen size={13} />
            <span>Syntax</span>
          </button>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '6px 11px',
              borderRadius: 8,
              border: 'none',
              backgroundColor: '#06b6d4',
              color: '#042f2e',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <Download size={13} />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
        {sidebarOpen && (
          <LeftSidebar
            theme={theme}
            text={text}
            format={format}
            graph={graph}
            selectedId={selectedId}
            collapsedIds={collapsedIds}
            onChangeText={(next) => {
              setText(next);
              setPresetId('custom');
            }}
            onChangeFormat={setFormat}
            onSelectAndFocus={selectAndFocus}
            onToggleCollapse={toggleCollapse}
          />
        )}

        <main style={{ flex: 1, position: 'relative', minWidth: 0, height: '100%' }}>
          {breadcrumbs.length > 0 && (
            <div
              style={{
                position: 'absolute',
                top: 12,
                left: 14,
                zIndex: 20,
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 4,
                padding: '6px 10px',
                borderRadius: 10,
                backgroundColor: theme.surfaceBg,
                border: `1px solid ${theme.surfaceBorder}`,
                boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
                maxWidth: 'calc(100% - 28px)',
              }}
            >
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb.id}>
                  {idx > 0 && <ChevronRight size={12} style={{ color: theme.textMuted }} />}
                  <button
                    type="button"
                    onClick={() => selectAndFocus(crumb.id)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      padding: '2px 5px',
                      borderRadius: 5,
                      fontSize: 11.8,
                      fontWeight: idx === breadcrumbs.length - 1 ? 700 : 500,
                      color:
                        idx === breadcrumbs.length - 1 ? theme.textPrimary : theme.textSecondary,
                      cursor: 'pointer',
                    }}
                  >
                    {crumb.label}
                  </button>
                </React.Fragment>
              ))}
            </div>
          )}

          <GraphCanvas
            graph={graph}
            layout={layout}
            theme={theme}
            selectedId={selectedId}
            collapsedIds={collapsedIds}
            showCrossLinks={showCrossLinks}
            showMnemonics={showMnemonics}
            spotlightActive={spotlightActive}
            memoryMode={memoryMode}
            memoryDepthThreshold={memoryDepthThreshold}
            revealedIds={revealedIds}
            focusRequest={focusRequest}
            fitRequestNonce={fitNonce}
            onSelectNode={setSelectedId}
            onToggleCollapse={toggleCollapse}
            onRevealNode={handleRevealNode}
            onQuickAddChild={(parentId) => {
              const parent = graph.nodes[parentId];
              handleAddChild(parentId, 'New Item', parent?.kind === 'folder' ? 'folder' : 'topic');
            }}
          />
        </main>

        {selectedId && graph.nodes[selectedId] && (
          <InspectorPanel
            theme={theme}
            graph={graph}
            nodeId={selectedId}
            onClose={() => setSelectedId(null)}
            onSelectAndFocus={selectAndFocus}
            onRevealSubtree={handleRevealSubtree}
            onAddChild={handleAddChild}
            onAddSibling={handleAddSibling}
            onUpdateNode={handleUpdateNode}
            onDeleteNode={handleDeleteNode}
          />
        )}
      </div>

      <CommandPalette
        theme={theme}
        graph={graph}
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectNode={selectAndFocus}
      />

      <SyntaxModal theme={theme} isOpen={syntaxOpen} onClose={() => setSyntaxOpen(false)} />

      <RepoAnalyzerModal
        theme={theme}
        isOpen={repoModalOpen}
        onClose={() => setRepoModalOpen(false)}
        onApplyMap={(mapText) => {
          setPresetId('repo-analysis');
          setText(mapText);
          setFormat('indented');
          setCollapsedIds(new Set());
          setSelectedId(null);
          setRevealedIds(new Set());
          setTimeout(() => setFitNonce((n) => n + 1), 40);
        }}
      />

      <ExportModal
        theme={theme}
        graph={graph}
        layout={layout}
        showCrossLinks={showCrossLinks}
        showMnemonics={showMnemonics}
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
      />
    </div>
  );
}

export default App;
