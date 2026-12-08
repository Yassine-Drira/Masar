import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Brain,
  ChevronDown,
  ChevronRight,
  CopyPlus,
  Download,
  ExternalLink,
  Eye,
  FileEdit,
  Focus,
  FolderGit2,
  FolderOpen,
  GitFork,
  Hash,
  Layers,
  Link2,
  Network,
  Orbit,
  PanelLeft,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { CommandPalette } from './components/CommandPalette';
import { ExportModal } from './components/ExportModal';
import { FileEditorModal } from './components/FileEditorModal';
import { GraphCanvas } from './components/GraphCanvas';
import { InsightsModal } from './components/InsightsModal';
import { InspectorPanel } from './components/InspectorPanel';
import { LeftSidebar } from './components/LeftSidebar';
import { MapsManagerModal } from './components/MapsManagerModal';
import { RepoAnalyzerModal } from './components/RepoAnalyzerModal';
import { SyntaxModal } from './components/SyntaxModal';
import { computeGraphLayout } from './layout/deterministicLayout';
import {
  addChildNodeToText,
  addRootNodeToText,
  addSiblingNodeToText,
  attachNodeToParentInText,
  deleteNodeFromText,
  demoteNodeInText,
  duplicateNodeInText,
  moveNodeOrderInText,
  NodeEditPatch,
  promoteNodeInText,
  updateNodeInText,
} from './parser/graphSerializer';
import { parseTextToGraph } from './parser/universalParser';
import {
  createMindmapRecord,
  loadOpenWithPreferences,
  loadWorkspaceLibrary,
  SavedMindmap,
  saveOpenWithPreferences,
  saveWorkspaceLibrary,
  WorkspaceLibraryState,
} from './store/workspaceStore';
import { THEMES } from './themes/palettes';
import { InputFormat, InstalledApp, MapNode, NodeKind, OpenWithPreferences, ThemeId } from './types/graph';
import { buildScaffoldEntries } from './utils/fileScaffold';

const MAX_HISTORY = 60;

export function App() {
  const [library, setLibrary] = useState<WorkspaceLibraryState>(() => loadWorkspaceLibrary());

  const activeMap = useMemo(
    () => library.maps.find((m) => m.id === library.activeMapId) ?? library.maps[0],
    [library.activeMapId, library.maps]
  );

  // Undo / Redo stacks scoped per active map edit session
  const undoStack = useRef<string[]>([]);
  const redoStack = useRef<string[]>([]);
  const [, setHistoryTick] = useState(0);
  const autoDetectAttempted = useRef<Set<string>>(new Set());
  const dismissedAutoDetect = useRef<Set<string>>(new Set());

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [crossLinkMode, setCrossLinkMode] = useState<'smart' | 'all' | 'off'>('smart');
  const showCrossLinks = crossLinkMode !== 'off';
  const [showMnemonics, setShowMnemonics] = useState(true);
  const [spotlightActive, setSpotlightActive] = useState(true);

  // Memorization / Active Recall Mode
  const [memoryMode, setMemoryMode] = useState(false);
  const [memoryDepthThreshold, setMemoryDepthThreshold] = useState(2);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());

  // Modals & Navigation triggers
  const [mapsModalOpen, setMapsModalOpen] = useState(false);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [highlightedPathIds, setHighlightedPathIds] = useState<string[] | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [syntaxOpen, setSyntaxOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [repoModalOpen, setRepoModalOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ nodeId: string; nonce: number } | null>(null);
  const [fitNonce, setFitNonce] = useState(0);
  const [installedApps, setInstalledApps] = useState<InstalledApp[]>([
    { id: 'explorer', name: 'File Explorer', kind: 'system', bin: 'explorer' },
    { id: 'terminal', name: 'Terminal', kind: 'terminal', bin: 'terminal' },
    { id: 'default', name: 'Default App', kind: 'system', bin: 'default' },
  ]);
  const [openWithPrefs, setOpenWithPrefs] = useState<OpenWithPreferences>(() =>
    loadOpenWithPreferences()
  );
  const [contextMenu, setContextMenu] = useState<{
    nodeId: string;
    x: number;
    y: number;
    confirmDelete?: boolean;
    attachFilter?: string;
    showAttachPicker?: boolean;
  } | null>(null);
  const [canvasMenu, setCanvasMenu] = useState<{
    x: number;
    y: number;
    worldX: number;
    worldY: number;
    draftName: string;
  } | null>(null);
  const [spawnPositionHint, setSpawnPositionHint] = useState<{
    pathKey: string;
    x: number;
    y: number;
    nonce: number;
  } | null>(null);
  const [pendingWireSourceId, setPendingWireSourceId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [editingFileNodeId, setEditingFileNodeId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);
  const [diskRefreshTick, setDiskRefreshTick] = useState(0);

  const showToast = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
    window.setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 3200);
  }, []);

  // Discover installed IDEs & apps from local server (gracefully falls back in static mode)
  useEffect(() => {
    fetch('/api/installed-apps')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { apps?: InstalledApp[] } | null) => {
        if (data?.apps && data.apps.length > 0) {
          setInstalledApps(data.apps);
        }
      })
      .catch(() => {});
  }, []);

  // Close context menus on outside click
  useEffect(() => {
    if (!contextMenu && !canvasMenu) return;
    const close = () => {
      setContextMenu(null);
      setCanvasMenu(null);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [canvasMenu, contextMenu]);

  // Persist workspace library locally
  useEffect(() => {
    saveWorkspaceLibrary(library);
  }, [library]);

  // Persist user Open With preferences locally
  useEffect(() => {
    saveOpenWithPreferences(openWithPrefs);
  }, [openWithPrefs]);

  const allAvailableApps = useMemo(() => {
    const seen = new Set<string>();
    const out: InstalledApp[] = [];
    for (const app of [...installedApps, ...openWithPrefs.customApps]) {
      if (seen.has(app.id)) continue;
      seen.add(app.id);
      out.push(app);
    }
    return out;
  }, [installedApps, openWithPrefs.customApps]);

  const preferredApp = useMemo(() => {
    if (openWithPrefs.preferredAppId) {
      const match = allAvailableApps.find((a) => a.id === openWithPrefs.preferredAppId);
      if (match) return match;
    }
    return (
      allAvailableApps.find((a) => a.kind === 'ide') ??
      allAvailableApps[0] ??
      null
    );
  }, [allAvailableApps, openWithPrefs.preferredAppId]);

  const text = activeMap.text;
  const format = activeMap.format;
  const layoutMode = activeMap.layoutMode;
  const themeId = THEMES[activeMap.themeId] ? activeMap.themeId : 'obsidian-night';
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

  const updateActiveMap = useCallback(
    (patch: Partial<SavedMindmap>, recordUndo = false) => {
      setLibrary((prev) => {
        const current = prev.maps.find((m) => m.id === prev.activeMapId);
        if (!current) return prev;
        if (recordUndo && patch.text !== undefined && patch.text !== current.text) {
          undoStack.current = [...undoStack.current.slice(-(MAX_HISTORY - 1)), current.text];
          redoStack.current = [];
          setHistoryTick((t) => t + 1);
        }
        return {
          ...prev,
          maps: prev.maps.map((m) =>
            m.id === prev.activeMapId ? { ...m, ...patch, updatedAt: Date.now() } : m
          ),
        };
      });
    },
    []
  );

  const handlePickBaseFolder = useCallback(async () => {
    try {
      const resp = await fetch('/api/pick-folder');
      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok || !contentType.includes('application/json')) {
        throw new Error('Folder picker requires local launcher/dev server');
      }
      const data = (await resp.json()) as { path?: string; error?: string };
      if (data.error) throw new Error(data.error);
      if (data.path) {
        dismissedAutoDetect.current.delete(activeMap.id);
        updateActiveMap({ rootPath: data.path });
        showToast(`Base folder linked: ${data.path}`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not open folder picker', true);
    }
  }, [activeMap.id, showToast, updateActiveMap]);

  const handleAutoDetectBaseFolder = useCallback(
    async (manual = true) => {
      const rootNode = graph.nodes[graph.rootIds[0]];
      const rootLabel = rootNode?.label ?? '';
      if (!rootLabel) return;
      const samplePaths: string[][] = [];
      if (selectedId && graph.nodes[selectedId] && graph.nodes[selectedId].depth >= 1) {
        samplePaths.push(graph.nodes[selectedId].path);
      }
      for (const id of graph.orderedNodeIds) {
        const n = graph.nodes[id];
        if (n && n.depth >= 1 && (n.kind === 'file' || samplePaths.length < 6)) {
          samplePaths.push(n.path);
          if (samplePaths.length >= 6) break;
        }
      }
      try {
        const resp = await fetch('/api/auto-detect-root', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rootLabel, samplePaths }),
        });
        if (!resp.ok) {
          if (manual) showToast('Auto-detect requires local launcher/dev server', true);
          return;
        }
        const data = (await resp.json()) as { found?: boolean; rootPath?: string };
        if (data.found && data.rootPath) {
          dismissedAutoDetect.current.delete(activeMap.id);
          updateActiveMap({ rootPath: data.rootPath });
          showToast(`Auto-linked root: ${data.rootPath}`);
        } else if (manual) {
          showToast(`No local folder matched "${rootLabel}" — use Link Folder`, true);
        }
      } catch {
        if (manual) showToast('Auto-detect unavailable offline', true);
      }
    },
    [activeMap.id, graph.nodes, graph.orderedNodeIds, graph.rootIds, selectedId, showToast, updateActiveMap]
  );

  // Automatically detect base folder when selecting a node on an unlinked map
  useEffect(() => {
    if (!selectedId || activeMap.rootPath || dismissedAutoDetect.current.has(activeMap.id)) return;
    const rootLabel = graph.nodes[graph.rootIds[0]]?.label ?? '';
    const attemptKey = `${activeMap.id}::${rootLabel}`;
    if (autoDetectAttempted.current.has(attemptKey)) return;
    autoDetectAttempted.current.add(attemptKey);
    void handleAutoDetectBaseFolder(false);
  }, [activeMap.id, activeMap.rootPath, graph.nodes, graph.rootIds, handleAutoDetectBaseFolder, selectedId]);

  const handleOpenWith = useCallback(
    async (appId: string, nodeId: string, openAsFolder = false, explicitApp?: InstalledApp) => {
      const node = graph.nodes[nodeId];
      if (!node) return;
      if (!activeMap.rootPath) {
        showToast('Link a Base Folder first (in Inspector -> Open With -> Link Folder)', true);
        return;
      }
      const resolvedApp = explicitApp ?? allAvailableApps.find((a) => a.id === appId);
      try {
        const resp = await fetch('/api/open-with', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            appId,
            customBin: resolvedApp?.isCustom ? resolvedApp.bin : undefined,
            customName: resolvedApp?.isCustom ? resolvedApp.name : undefined,
            rootPath: activeMap.rootPath,
            nodePath: node.path,
            label: node.label,
            openAsFolder,
          }),
        });
        const contentType = resp.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error('Local server API unavailable — run local launcher/dev server to open apps');
        }
        const data = (await resp.json()) as {
          ok?: boolean;
          app?: string;
          opened?: string;
          isFallback?: boolean;
          error?: string;
        };
        if (!resp.ok || !data.ok) {
          throw new Error(data.error || 'Could not launch application');
        }
        const targetDisplay = data.opened || node.label;
        showToast(
          data.isFallback
            ? `Opened nearest folder "${targetDisplay}" in ${data.app}`
            : `Opened "${targetDisplay}" in ${data.app}`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Open failed';
        if (msg.toLowerCase().includes('failed to fetch')) {
          showToast(
            'Local launcher offline — start the local server or launcher to open external apps',
            true
          );
        } else {
          showToast(msg, true);
        }
      }
    },
    [activeMap.rootPath, allAvailableApps, graph.nodes, showToast]
  );

  const handleSelectPreferredApp = useCallback(
    (appId: string, openNodeId?: string, openAsFolder = false) => {
      setOpenWithPrefs((prev) => ({ ...prev, preferredAppId: appId }));
      if (openNodeId) {
        void handleOpenWith(appId, openNodeId, openAsFolder);
      }
    },
    [handleOpenWith]
  );

  const handlePickCustomApp = useCallback(
    async (openNodeId?: string, openAsFolder = false) => {
      try {
        const resp = await fetch('/api/pick-app');
        const contentType = resp.headers.get('content-type') || '';
        if (!resp.ok || !contentType.includes('application/json')) {
          throw new Error('App picker requires local launcher/dev server');
        }
        const data = (await resp.json()) as { path?: string; name?: string; error?: string };
        if (data.error) throw new Error(data.error);
        if (!data.path) return;
        const binPath = data.path.trim();
        const existing = openWithPrefs.customApps.find(
          (a) => a.bin.toLowerCase() === binPath.toLowerCase()
        );
        const appRecord: InstalledApp = existing ?? {
          id: `custom_${Date.now().toString(36)}`,
          name: data.name?.trim() || binPath.split(/[\\/]/).pop() || 'Custom App',
          kind: 'custom',
          bin: binPath,
          isCustom: true,
        };
        setOpenWithPrefs((prev) => ({
          ...prev,
          preferredAppId: appRecord.id,
          customApps: existing ? prev.customApps : [...prev.customApps, appRecord],
        }));
        showToast(`Selected "${appRecord.name}" as Open With app`);
        if (openNodeId) {
          void handleOpenWith(appRecord.id, openNodeId, openAsFolder, appRecord);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not pick application', true);
      }
    },
    [handleOpenWith, openWithPrefs.customApps, showToast]
  );

  const handleRemoveCustomApp = useCallback((appId: string) => {
    setOpenWithPrefs((prev) => ({
      ...prev,
      preferredAppId: prev.preferredAppId === appId ? '' : prev.preferredAppId,
      customApps: prev.customApps.filter((a) => a.id !== appId),
    }));
  }, []);

  const handleCreateOnDisk = useCallback(
    async (nodeId: string): Promise<boolean> => {
      const node = graph.nodes[nodeId];
      if (!node || !activeMap.rootPath) return false;
      const effectiveKind =
        node.kind === 'folder' || node.kind === 'root' || node.childrenIds.length > 0
          ? 'folder'
          : node.kind;
      const draft =
        effectiveKind === 'folder' ? undefined : activeMap.fileDrafts?.[node.path.join('/')];
      try {
        const resp = await fetch('/api/create-on-disk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rootPath: activeMap.rootPath,
            nodePath: node.path,
            kind: effectiveKind,
            content: draft,
          }),
        });
        const contentType = resp.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error('Local server API unavailable — run local launcher/dev server to write to disk');
        }
        const data = (await resp.json()) as { ok?: boolean; created?: string; error?: string };
        if (!resp.ok || !data.ok) {
          throw new Error(data.error || 'Could not create on disk');
        }
        setDiskRefreshTick((t) => t + 1);
        showToast(`Created on disk: ${data.created}`);
        return true;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Create on disk failed', true);
        return false;
      }
    },
    [activeMap.fileDrafts, activeMap.rootPath, graph.nodes, showToast]
  );

  const handleSaveDraft = useCallback(
    (nodePathKey: string, content: string) => {
      updateActiveMap({
        fileDrafts: {
          ...(activeMap.fileDrafts ?? {}),
          [nodePathKey]: content,
        },
      });
    },
    [activeMap.fileDrafts, updateActiveMap]
  );

  const handleSaveAsset = useCallback(
    (assetId: string, dataUrl: string) => {
      updateActiveMap({
        fileAssets: {
          ...(activeMap.fileAssets ?? {}),
          [assetId]: dataUrl,
        },
      });
    },
    [activeMap.fileAssets, updateActiveMap]
  );

  const handleWriteDisk = useCallback(
    async (
      node: MapNode,
      content: string
    ): Promise<{ ok: boolean; path?: string; error?: string }> => {
      if (!activeMap.rootPath) return { ok: false, error: 'No Base Folder linked.' };
      try {
        const resp = await fetch('/api/write-file', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rootPath: activeMap.rootPath,
            nodePath: node.path,
            content,
          }),
        });
        const contentType = resp.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          return { ok: false, error: 'Local server API unavailable — saved as virtual draft only' };
        }
        const data = (await resp.json()) as { ok?: boolean; path?: string; error?: string };
        if (!resp.ok || !data.ok) {
          return { ok: false, error: data.error || 'Could not write file' };
        }
        setDiskRefreshTick((t) => t + 1);
        showToast(`Saved "${node.label}" to disk`);
        return { ok: true, path: data.path };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Write failed' };
      }
    },
    [activeMap.rootPath, showToast]
  );

  const handleScaffoldWorkspace = useCallback(async () => {
    if (!activeMap.rootPath) {
      showToast('Link a Base Folder first before scaffolding to disk', true);
      return;
    }
    try {
      // Materialize any virtual mg-asset:// pasted screenshots onto disk inside .mapgraph-assets/
      const assetRelMap = new Map<string, string>();
      for (const [assetId, dataUrl] of Object.entries(activeMap.fileAssets ?? {})) {
        try {
          const r = await fetch('/api/save-asset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              rootPath: activeMap.rootPath,
              fileName: assetId,
              dataBase64: dataUrl,
            }),
          });
          const d = (await r.json()) as { ok?: boolean; relPath?: string };
          if (r.ok && d.ok && d.relPath) assetRelMap.set(assetId, d.relPath);
        } catch {
          // skip failed asset copy
        }
      }

      const rewrittenDrafts: Record<string, string> = {};
      for (const [k, v] of Object.entries(activeMap.fileDrafts ?? {})) {
        let nextBody = v;
        for (const [aid, rel] of assetRelMap.entries()) {
          nextBody = nextBody.split(`mg-asset://${aid}`).join(rel);
        }
        rewrittenDrafts[k] = nextBody;
      }

      const entries = buildScaffoldEntries(graph, rewrittenDrafts, true);
      const resp = await fetch('/api/scaffold-tree', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rootPath: activeMap.rootPath,
          entries,
        }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('Local server API unavailable — run local launcher/dev server to scaffold');
      }
      const data = (await resp.json()) as {
        ok?: boolean;
        createdDirs?: number;
        createdFiles?: number;
        updatedFiles?: number;
        skippedExisting?: number;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Scaffold failed');
      }
      setDiskRefreshTick((t) => t + 1);
      showToast(
        `Built workspace: +${data.createdDirs ?? 0} folders, +${data.createdFiles ?? 0} files (${data.skippedExisting ?? 0} existing kept)`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Workspace build failed', true);
    }
  }, [activeMap.fileAssets, activeMap.fileDrafts, activeMap.rootPath, graph, showToast]);

  const handleUndo = useCallback(() => {
    const prevText = undoStack.current.pop();
    if (prevText === undefined) return;
    redoStack.current.push(text);
    setHistoryTick((t) => t + 1);
    updateActiveMap({ text: prevText }, false);
  }, [text, updateActiveMap]);

  const handleRedo = useCallback(() => {
    const nextText = redoStack.current.pop();
    if (nextText === undefined) return;
    undoStack.current.push(text);
    setHistoryTick((t) => t + 1);
    updateActiveMap({ text: nextText }, false);
  }, [text, updateActiveMap]);

  const switchActiveMap = useCallback((mapId: string) => {
    undoStack.current = [];
    redoStack.current = [];
    setHistoryTick((t) => t + 1);
    setLibrary((prev) => ({ ...prev, activeMapId: mapId }));
    setSelectedId(null);
    setCollapsedIds(new Set());
    setRevealedIds(new Set());
    setTimeout(() => setFitNonce((n) => n + 1), 30);
  }, []);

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
    async (
      parentId: string,
      label = 'New Item',
      kind: NodeKind = 'topic',
      createOnDisk = false
    ) => {
      const {
        text: nextText,
        newPath,
        adjusted,
        finalLabel,
      } = addChildNodeToText(graph, parentId, label, kind);
      updateActiveMap({ text: nextText }, true);
      setCollapsedIds((prev) => {
        const next = new Set(prev);
        next.delete(parentId);
        return next;
      });
      const newId = findNodeByPath(nextText, newPath);
      if (newId) setSelectedId(newId);

      if (createOnDisk && activeMap.rootPath && newPath.length > 0) {
        try {
          const resp = await fetch('/api/create-on-disk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              rootPath: activeMap.rootPath,
              nodePath: newPath,
              kind,
            }),
          });
          const data = (await resp.json()) as { ok?: boolean; created?: string; error?: string };
          if (!resp.ok || !data.ok) {
            showToast(data.error || 'Added to map, but could not create on disk', true);
          } else {
            setDiskRefreshTick((t) => t + 1);
            showToast(
              adjusted
                ? `Added "${finalLabel}" (renamed to stay unique) & created on disk`
                : `Created on disk: ${finalLabel}`
            );
          }
          return;
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Disk creation failed', true);
          return;
        }
      }

      if (adjusted && finalLabel) {
        showToast(`Sibling already exists — added as "${finalLabel}"`);
      }
    },
    [activeMap.rootPath, findNodeByPath, graph, showToast, updateActiveMap]
  );

  const handleAddRootNode = useCallback(
    (label = 'New Node', kind: NodeKind = 'topic', worldPos?: { x: number; y: number }) => {
      const {
        text: nextText,
        newPath,
        adjusted,
        finalLabel,
      } = addRootNodeToText(graph, label, kind);
      if (worldPos && newPath.length > 0) {
        setSpawnPositionHint({
          pathKey: newPath.join('/'),
          x: worldPos.x,
          y: worldPos.y,
          nonce: Date.now(),
        });
      }
      updateActiveMap({ text: nextText }, true);
      const newId = findNodeByPath(nextText, newPath);
      if (newId) setSelectedId(newId);
      if (adjusted && finalLabel) {
        showToast(`Independent node already exists — added as "${finalLabel}"`);
      }
    },
    [findNodeByPath, graph, showToast, updateActiveMap]
  );

  const handleAttachToParent = useCallback(
    (nodeId: string, targetParentId: string | null) => {
      const {
        text: nextText,
        newPath,
        adjusted,
        finalLabel,
        blockedReason,
      } = attachNodeToParentInText(graph, nodeId, targetParentId);
      if (blockedReason) {
        showToast(blockedReason, true);
        return;
      }
      updateActiveMap({ text: nextText }, true);
      if (targetParentId) {
        setCollapsedIds((prev) => {
          const next = new Set(prev);
          next.delete(targetParentId);
          return next;
        });
      }
      const newId = findNodeByPath(nextText, newPath);
      if (newId) setSelectedId(newId);
      if (targetParentId === null) {
        showToast(`Detached "${finalLabel}" as an independent node`);
      } else {
        const parentLbl = graph.nodes[targetParentId]?.label ?? 'parent';
        showToast(
          adjusted
            ? `Attached & renamed to "${finalLabel}" under "${parentLbl}"`
            : `Attached "${finalLabel}" under "${parentLbl}"`
        );
      }
    },
    [findNodeByPath, graph, showToast, updateActiveMap]
  );

  const handleAddSibling = useCallback(
    (siblingId: string, label = 'New Item', kind: NodeKind = 'topic') => {
      const {
        text: nextText,
        newPath,
        adjusted,
        finalLabel,
      } = addSiblingNodeToText(graph, siblingId, label, kind);
      updateActiveMap({ text: nextText }, true);
      const newId = findNodeByPath(nextText, newPath);
      if (newId) setSelectedId(newId);
      if (adjusted && finalLabel) {
        showToast(`Sibling already exists — added as "${finalLabel}"`);
      }
    },
    [findNodeByPath, graph, showToast, updateActiveMap]
  );

  const handleUpdateNode = useCallback(
    (nodeId: string, patch: NodeEditPatch) => {
      const {
        text: nextText,
        updatedPath,
        adjusted,
        finalLabel,
      } = updateNodeInText(graph, nodeId, patch);
      updateActiveMap({ text: nextText }, true);
      const newId = findNodeByPath(nextText, updatedPath);
      if (newId) setSelectedId(newId);
      if (adjusted && finalLabel) {
        showToast(`Sibling name already used in folder — saved as "${finalLabel}"`);
      }
    },
    [findNodeByPath, graph, showToast, updateActiveMap]
  );

  const handleDeleteNode = useCallback(
    (nodeId: string, keepChildren = false) => {
      const { text: nextText, fallbackSelectId } = deleteNodeFromText(graph, nodeId, keepChildren);
      updateActiveMap({ text: nextText }, true);
      setSelectedId(fallbackSelectId);
    },
    [graph, updateActiveMap]
  );

  const handleMoveOrder = useCallback(
    (nodeId: string, direction: 'up' | 'down') => {
      const { text: nextText, newPath } = moveNodeOrderInText(graph, nodeId, direction);
      updateActiveMap({ text: nextText }, true);
      const newId = findNodeByPath(nextText, newPath);
      if (newId) setSelectedId(newId);
    },
    [findNodeByPath, graph, updateActiveMap]
  );

  const handlePromote = useCallback(
    (nodeId: string) => {
      const { text: nextText, newPath, adjusted, finalLabel } = promoteNodeInText(graph, nodeId);
      updateActiveMap({ text: nextText }, true);
      const newId = findNodeByPath(nextText, newPath);
      if (newId) setSelectedId(newId);
      if (adjusted && finalLabel) {
        showToast(`Moved up & renamed to "${finalLabel}" to keep siblings unique`);
      }
    },
    [findNodeByPath, graph, showToast, updateActiveMap]
  );

  const handleDemote = useCallback(
    (nodeId: string) => {
      const { text: nextText, newPath, adjusted, finalLabel } = demoteNodeInText(graph, nodeId);
      updateActiveMap({ text: nextText }, true);
      const newId = findNodeByPath(nextText, newPath);
      if (newId) setSelectedId(newId);
      if (adjusted && finalLabel) {
        showToast(`Nested & renamed to "${finalLabel}" to keep siblings unique`);
      }
    },
    [findNodeByPath, graph, showToast, updateActiveMap]
  );

  const handleDuplicate = useCallback(
    (nodeId: string) => {
      const { text: nextText, newPath } = duplicateNodeInText(graph, nodeId);
      updateActiveMap({ text: nextText }, true);
      const newId = findNodeByPath(nextText, newPath);
      if (newId) setSelectedId(newId);
    },
    [findNodeByPath, graph, updateActiveMap]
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

  // Mindmap Library CRUD handlers
  const handleCreateMap = useCallback(
    (template: 'blank' | 'markdown' | 'ascii', title: string) => {
      let starter = `# ${title}\n## Core Ideas !cyan\n- Concept A :: Description\n- Concept B -> Concept A`;
      if (template === 'ascii') {
        starter = `${title}/\n├── 01_Module/ !cyan\n│   ├── overview.md\n│   └── core/ # Main logic\n└── 02_Notes/ !violet\n    └── roadmap.md`;
      } else if (template === 'blank') {
        starter = `${title}\n  Branch 1 !cyan\n    Topic A\n  Branch 2 !violet\n    Topic B`;
      }
      const created = createMindmapRecord({
        title,
        text: starter,
        format: 'auto',
        layoutMode,
        themeId,
      });
      undoStack.current = [];
      redoStack.current = [];
      setHistoryTick((t) => t + 1);
      setLibrary((prev) => ({
        activeMapId: created.id,
        maps: [created, ...prev.maps],
      }));
      setSelectedId(null);
      setCollapsedIds(new Set());
      setMapsModalOpen(false);
      setTimeout(() => setFitNonce((n) => n + 1), 30);
    },
    [layoutMode, themeId]
  );

  const handleRenameMap = useCallback((id: string, title: string) => {
    setLibrary((prev) => ({
      ...prev,
      maps: prev.maps.map((m) => (m.id === id ? { ...m, title, updatedAt: Date.now() } : m)),
    }));
  }, []);

  const handleDuplicateMap = useCallback((id: string) => {
    setLibrary((prev) => {
      const src = prev.maps.find((m) => m.id === id);
      if (!src) return prev;
      const copy = createMindmapRecord({
        title: `${src.title} (Copy)`,
        text: src.text,
        format: src.format,
        layoutMode: src.layoutMode,
        themeId: src.themeId,
      });
      return {
        activeMapId: copy.id,
        maps: [copy, ...prev.maps],
      };
    });
  }, []);

  const handleTogglePinMap = useCallback((id: string) => {
    setLibrary((prev) => ({
      ...prev,
      maps: prev.maps.map((m) => (m.id === id ? { ...m, pinned: !m.pinned } : m)),
    }));
  }, []);

  const handleDeleteMap = useCallback((id: string) => {
    setLibrary((prev) => {
      if (prev.maps.length <= 1) return prev;
      const remaining = prev.maps.filter((m) => m.id !== id);
      const nextActive = prev.activeMapId === id ? remaining[0].id : prev.activeMapId;
      return {
        activeMapId: nextActive,
        maps: remaining,
      };
    });
    setSelectedId(null);
  }, []);

  const handleImportMaps = useCallback((imported: SavedMindmap[]) => {
    const normalized = imported.map((m) =>
      createMindmapRecord({
        title: m.title || 'Imported Mindmap',
        text: m.text || 'Root',
        format: m.format ?? 'auto',
        layoutMode: m.layoutMode ?? 'mindmap',
        themeId: m.themeId && THEMES[m.themeId] ? m.themeId : 'obsidian-night',
      })
    );
    setLibrary((prev) => ({
      activeMapId: normalized[0].id,
      maps: [...normalized, ...prev.maps],
    }));
    setSelectedId(null);
    setCollapsedIds(new Set());
    setTimeout(() => setFitNonce((n) => n + 1), 40);
  }, []);

  // Global & Canvas Keyboard Navigation + Undo/Redo + Tree Restructuring
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isEditing = tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isEditing) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !isEditing) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setSyntaxOpen(false);
        setExportOpen(false);
        setRepoModalOpen(false);
        setMapsModalOpen(false);
        setInsightsOpen(false);
        setHighlightedPathIds(null);
        setPendingDeleteId(null);
        setContextMenu(null);
        setCanvasMenu(null);
        setPendingWireSourceId(null);
        return;
      }

      if (isEditing || searchOpen || syntaxOpen || exportOpen || repoModalOpen || mapsModalOpen || insightsOpen) {
        return;
      }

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

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && curr.parentId) {
        e.preventDefault();
        handleDuplicate(selectedId);
      } else if (e.altKey && e.key === 'ArrowUp' && curr.parentId) {
        e.preventDefault();
        handleMoveOrder(selectedId, 'up');
      } else if (e.altKey && e.key === 'ArrowDown' && curr.parentId) {
        e.preventDefault();
        handleMoveOrder(selectedId, 'down');
      } else if (e.altKey && e.key === 'ArrowLeft' && curr.parentId) {
        e.preventDefault();
        handlePromote(selectedId);
      } else if (e.altKey && e.key === 'ArrowRight' && curr.parentId) {
        e.preventDefault();
        handleDemote(selectedId);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        handleAddChild(selectedId, 'New Item', curr.kind === 'folder' ? 'folder' : 'topic');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleAddSibling(selectedId, curr.parentId ? 'New Sibling' : 'New Node', curr.kind === 'file' ? 'topic' : curr.kind);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && (curr.parentId || graph.rootIds.length > 1)) {
        e.preventDefault();
        setPendingDeleteId(selectedId);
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
    handleDemote,
    handleDuplicate,
    handleMoveOrder,
    handlePromote,
    handleRedo,
    handleRevealNode,
    handleUndo,
    insightsOpen,
    mapsModalOpen,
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
          minHeight: 48,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          padding: '5px 10px',
          gap: 6,
          backgroundColor: theme.surfaceBg,
          borderBottom: `1px solid ${theme.surfaceBorder}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setSidebarOpen((s) => !s)}
            title="Toggle Sidebar"
            style={btnStyle(sidebarOpen)}
          >
            <PanelLeft size={14} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 7, paddingRight: 4 }}>
            <BrandLogo size={26} />
            <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.1, letterSpacing: '-0.02em' }}>Masar</div>
          </div>

          {/* Mindmap Library Trigger Pill */}
          <button
            type="button"
            onClick={() => setMapsModalOpen(true)}
            title="Manage Saved Mindmaps (Create, Rename, Duplicate, Delete)"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 9px',
              borderRadius: 8,
              border: `1px solid ${theme.surfaceBorder}`,
              backgroundColor: theme.surfaceElevated,
              color: theme.textPrimary,
              fontSize: 11.8,
              fontWeight: 600,
              cursor: 'pointer',
              maxWidth: 168,
            }}
          >
            <Layers size={13} style={{ color: '#22d3ee', flexShrink: 0 }} />
            <span
              style={{
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {activeMap.title}
            </span>
            <ChevronDown size={12} style={{ color: theme.textMuted, flexShrink: 0 }} />
          </button>

          <button
            type="button"
            onClick={() => setRepoModalOpen(true)}
            title="Analyze a local repository folder"
            style={btnStyle(false, '#34d399')}
          >
            <FolderGit2 size={14} style={{ color: '#34d399' }} />
            <span>Scan Repo</span>
          </button>

          <button
            type="button"
            onClick={() => setInsightsOpen(true)}
            title="Graph topology insights, hubs & shortest path finder"
            style={btnStyle(insightsOpen || Boolean(highlightedPathIds), '#a78bfa')}
          >
            <Activity size={13} style={{ color: '#a78bfa' }} />
            <span>Insights</span>
          </button>

          {/* Undo / Redo */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button
              type="button"
              disabled={undoStack.current.length === 0}
              onClick={handleUndo}
              title="Undo (Ctrl+Z)"
              style={{
                ...btnStyle(false),
                padding: '4px 6px',
                opacity: undoStack.current.length === 0 ? 0.35 : 1,
              }}
            >
              <Undo2 size={13} />
            </button>
            <button
              type="button"
              disabled={redoStack.current.length === 0}
              onClick={handleRedo}
              title="Redo (Ctrl+Y)"
              style={{
                ...btnStyle(false),
                padding: '4px 6px',
                opacity: redoStack.current.length === 0 ? 0.35 : 1,
              }}
            >
              <Redo2 size={13} />
            </button>
          </div>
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
                { id: 'galaxy', label: 'Galaxy', icon: <Sparkles size={13} /> },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  updateActiveMap({ layoutMode: m.id });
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
                  padding: '4px 6px',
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
            onClick={() =>
              setCrossLinkMode((m) => (m === 'smart' ? 'all' : m === 'all' ? 'off' : 'smart'))
            }
            title="Cycle cross-links: Smart (focus on big graphs) -> All -> Off"
            style={btnStyle(crossLinkMode !== 'off')}
          >
            <Link2 size={13} />
            <span>{crossLinkMode === 'smart' ? 'Smart' : crossLinkMode === 'all' ? 'All' : 'Off'}</span>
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

        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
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
            onChange={(e) => updateActiveMap({ themeId: e.target.value as ThemeId })}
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
              padding: '5px 10px',
              borderRadius: 8,
              border: 'none',
              backgroundColor: '#06b6d4',
              color: '#042f2e',
              fontSize: 11.8,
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
            onChangeText={(next) => updateActiveMap({ text: next }, true)}
            onChangeFormat={(nextFmt: InputFormat) => updateActiveMap({ format: nextFmt })}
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

          {highlightedPathIds && (
            <div
              style={{
                position: 'absolute',
                top: breadcrumbs.length > 0 ? 54 : 12,
                left: 14,
                zIndex: 20,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 11px',
                borderRadius: 10,
                backgroundColor: theme.surfaceElevated,
                border: '1px solid #a78bfa',
                color: theme.textPrimary,
                fontSize: 11.8,
                boxShadow: '0 8px 24px rgba(0,0,0,0.28)',
              }}
            >
              <Activity size={13} style={{ color: '#a78bfa' }} />
              <span>
                Path Spotlight ({highlightedPathIds.length} nodes)
              </span>
              <button
                type="button"
                onClick={() => setHighlightedPathIds(null)}
                style={{
                  border: '1px solid rgba(167, 139, 250, 0.45)',
                  background: 'transparent',
                  color: '#c4b5fd',
                  borderRadius: 6,
                  padding: '2px 7px',
                  fontSize: 11,
                  cursor: 'pointer',
                }}
              >
                Clear
              </button>
            </div>
          )}

          <GraphCanvas
            graph={graph}
            layout={layout}
            theme={theme}
            selectedId={selectedId}
            collapsedIds={collapsedIds}
            showCrossLinks={showCrossLinks}
            crossLinkMode={crossLinkMode}
            showMnemonics={showMnemonics}
            spotlightActive={spotlightActive}
            memoryMode={memoryMode}
            memoryDepthThreshold={memoryDepthThreshold}
            revealedIds={revealedIds}
            focusRequest={focusRequest}
            fitRequestNonce={fitNonce}
            customHighlightIds={highlightedPathIds}
            onSelectNode={(id) => {
              setSelectedId(id);
              if (id === null) setHighlightedPathIds(null);
            }}
            onToggleCollapse={toggleCollapse}
            onRevealNode={handleRevealNode}
            onQuickAddChild={(parentId) => {
              const parent = graph.nodes[parentId];
              handleAddChild(parentId, 'New Item', parent?.kind === 'folder' ? 'folder' : 'topic');
            }}
            onNodeContextMenu={(nodeId, x, y) => {
              setCanvasMenu(null);
              setContextMenu({ nodeId, x, y });
            }}
            onCanvasContextMenu={(x, y, worldX, worldY) => {
              setContextMenu(null);
              setCanvasMenu({ x, y, worldX, worldY, draftName: '' });
            }}
            spawnPositionHint={spawnPositionHint}
            pendingWireSourceId={pendingWireSourceId}
            onClearPendingWire={() => setPendingWireSourceId(null)}
            onConnectNodes={(sourceId, targetId) => {
              handleUpdateNode(sourceId, { addCrossLinkTargetId: targetId });
              const srcLbl = graph.nodes[sourceId]?.label ?? 'Source';
              const tgtLbl = graph.nodes[targetId]?.label ?? 'Target';
              showToast(`Linked "${srcLbl}" -> "${tgtLbl}"`);
            }}
            onOpenFileEditor={(nodeId) => {
              setEditingFileNodeId(nodeId);
            }}
          />

          {/* Right-Click Context Menu for Open With & Quick CRUD */}
          {contextMenu && graph.nodes[contextMenu.nodeId] && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                left: Math.min(contextMenu.x, window.innerWidth - 230),
                top: Math.min(contextMenu.y, window.innerHeight - 360),
                width: 220,
                zIndex: 120,
                borderRadius: 11,
                backgroundColor: theme.surfaceBg,
                border: `1px solid ${theme.surfaceBorder}`,
                boxShadow: '0 18px 42px rgba(0, 0, 0, 0.48)',
                padding: 5,
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <div
                style={{
                  padding: '5px 8px',
                  fontSize: 11,
                  fontWeight: 700,
                  color: theme.textMuted,
                  borderBottom: `1px solid ${theme.surfaceBorder}`,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {graph.nodes[contextMenu.nodeId].label}
              </div>

              {activeMap.rootPath ? (
                <>
                  <div style={{ padding: '4px 8px 2px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: theme.textMuted }}>
                    Open With
                  </div>
                  {allAvailableApps.map((app) => {
                    const isPreferred = preferredApp?.id === app.id;
                    return (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => {
                          handleSelectPreferredApp(app.id, contextMenu.nodeId, openWithPrefs.openTargetScope === 'root');
                          setContextMenu(null);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 7,
                          padding: '5px 8px',
                          borderRadius: 7,
                          border: 'none',
                          backgroundColor: isPreferred ? 'rgba(56, 189, 248, 0.12)' : 'transparent',
                          color: isPreferred ? '#38bdf8' : theme.textPrimary,
                          fontSize: 12,
                          fontWeight: isPreferred ? 700 : 500,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                          <ExternalLink size={12} style={{ color: isPreferred ? '#38bdf8' : '#22d3ee', flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {app.name}
                          </span>
                        </span>
                        {isPreferred && (
                          <span style={{ fontSize: 9.5, color: '#38bdf8', flexShrink: 0 }}>Default</span>
                        )}
                      </button>
                    );
                  })}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    handlePickBaseFolder();
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '6px 8px',
                    borderRadius: 7,
                    border: 'none',
                    backgroundColor: 'rgba(34, 211, 238, 0.1)',
                    color: '#22d3ee',
                    fontSize: 11.8,
                    fontWeight: 600,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <FolderOpen size={12} />
                  <span>Link Base Folder (Open With)</span>
                </button>
              )}

              <div style={{ height: 1, backgroundColor: theme.surfaceBorder, margin: '3px 0' }} />

              {graph.nodes[contextMenu.nodeId].kind !== 'folder' &&
                (graph.nodes[contextMenu.nodeId].kind !== 'root' ||
                  graph.nodes[contextMenu.nodeId].childrenIds.length === 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = contextMenu.nodeId;
                      setContextMenu(null);
                      setEditingFileNodeId(id);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '5px 8px',
                      borderRadius: 7,
                      border: 'none',
                      backgroundColor: 'rgba(34, 211, 238, 0.1)',
                      color: '#22d3ee',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <FileEdit size={12} />
                    <span>Open / Edit File Content</span>
                  </button>
                )}

              <button
                type="button"
                onClick={() => {
                  const n = graph.nodes[contextMenu.nodeId];
                  handleAddChild(contextMenu.nodeId, 'New Item', n.kind === 'folder' ? 'folder' : 'topic');
                  setContextMenu(null);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '5px 8px',
                  borderRadius: 7,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: theme.textSecondary,
                  fontSize: 12,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <Plus size={12} />
                <span>Add Child (Tab)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const id = contextMenu.nodeId;
                  setContextMenu(null);
                  setPendingWireSourceId(id);
                  showToast('Click any target node to attach link (Esc / Right-click cancels)');
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '5px 8px',
                  borderRadius: 7,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: '#a78bfa',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <Link2 size={12} />
                <span>Wire / Connect Link To...</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setContextMenu((cm) =>
                    cm ? { ...cm, showAttachPicker: !cm.showAttachPicker, attachFilter: '' } : null
                  )
                }
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '5px 8px',
                  borderRadius: 7,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: theme.textSecondary,
                  fontSize: 12,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <GitFork size={12} />
                <span>Attach Inside Node...</span>
              </button>

              {contextMenu.showAttachPicker && (
                <div style={{ padding: '4px 6px', borderRadius: 7, backgroundColor: theme.surfaceElevated }}>
                  <input
                    autoFocus
                    value={contextMenu.attachFilter ?? ''}
                    onChange={(e) =>
                      setContextMenu((cm) => (cm ? { ...cm, attachFilter: e.target.value } : null))
                    }
                    placeholder="Pick new parent..."
                    style={{
                      width: '100%',
                      padding: '4px 6px',
                      borderRadius: 5,
                      border: `1px solid ${theme.surfaceBorder}`,
                      backgroundColor: theme.surfaceBg,
                      color: theme.textPrimary,
                      fontSize: 11,
                      outline: 'none',
                      marginBottom: 3,
                    }}
                  />
                  <div style={{ maxHeight: 120, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 1 }}>
                    {graph.orderedNodeIds
                      .filter((tid) => {
                        if (tid === contextMenu.nodeId || tid === graph.nodes[contextMenu.nodeId]?.parentId) return false;
                        let c: string | null = tid;
                        while (c) {
                          if (c === contextMenu.nodeId) return false;
                          c = graph.nodes[c]?.parentId ?? null;
                        }
                        const q = (contextMenu.attachFilter ?? '').trim().toLowerCase();
                        return !q || graph.nodes[tid]?.label.toLowerCase().includes(q);
                      })
                      .slice(0, 15)
                      .map((tid) => (
                        <button
                          key={tid}
                          type="button"
                          onClick={() => {
                            const id = contextMenu.nodeId;
                            setContextMenu(null);
                            handleAttachToParent(id, tid);
                          }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: theme.textPrimary,
                            fontSize: 11,
                            padding: '3px 5px',
                            borderRadius: 4,
                            cursor: 'pointer',
                            textAlign: 'left',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {graph.nodes[tid].label}
                        </button>
                      ))}
                  </div>
                </div>
              )}

              {graph.nodes[contextMenu.nodeId].parentId && (
                <button
                  type="button"
                  onClick={() => {
                    const id = contextMenu.nodeId;
                    setContextMenu(null);
                    handleAttachToParent(id, null);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '5px 8px',
                    borderRadius: 7,
                    border: 'none',
                    backgroundColor: 'transparent',
                    color: '#fbbf24',
                    fontSize: 12,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <Sparkles size={12} />
                  <span>Detach (Make Independent)</span>
                </button>
              )}

              {(graph.nodes[contextMenu.nodeId].parentId || graph.rootIds.length > 1) && (
                <>
                  {graph.nodes[contextMenu.nodeId].parentId && (
                    <button
                      type="button"
                      onClick={() => {
                        handleDuplicate(contextMenu.nodeId);
                        setContextMenu(null);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 7,
                        padding: '5px 8px',
                        borderRadius: 7,
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: theme.textSecondary,
                        fontSize: 12,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <CopyPlus size={12} />
                      <span>Clone Subtree (Ctrl+D)</span>
                    </button>
                  )}
                  {contextMenu.confirmDelete ? (
                    <div style={{ display: 'flex', gap: 4, padding: '4px 6px' }}>
                      <button
                        type="button"
                        onClick={() => {
                          handleDeleteNode(contextMenu.nodeId, false);
                          setContextMenu(null);
                        }}
                        style={{
                          flex: 1,
                          border: 'none',
                          borderRadius: 6,
                          padding: '5px 8px',
                          backgroundColor: '#e11d48',
                          color: '#fff',
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setContextMenu((cm) => (cm ? { ...cm, confirmDelete: false } : null))
                        }
                        style={{
                          border: `1px solid ${theme.surfaceBorder}`,
                          borderRadius: 6,
                          padding: '5px 8px',
                          backgroundColor: theme.surfaceElevated,
                          color: theme.textSecondary,
                          fontSize: 11.5,
                          cursor: 'pointer',
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setContextMenu((cm) => (cm ? { ...cm, confirmDelete: true } : null))
                      }
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 7,
                        padding: '5px 8px',
                        borderRadius: 7,
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: '#fb7185',
                        fontSize: 12,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <Trash2 size={12} />
                      <span>Delete (Del)</span>
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* Empty-Canvas Right-Click Menu: Free Independent Node & Graph Creation */}
          {canvasMenu && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                left: Math.min(canvasMenu.x, window.innerWidth - 250),
                top: Math.min(canvasMenu.y, window.innerHeight - 220),
                width: 242,
                zIndex: 120,
                borderRadius: 11,
                backgroundColor: theme.surfaceBg,
                border: `1px solid ${theme.surfaceBorder}`,
                boxShadow: '0 18px 42px rgba(0, 0, 0, 0.48)',
                padding: 6,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ padding: '3px 6px', fontSize: 10.5, fontWeight: 700, color: theme.textMuted, textTransform: 'uppercase' }}>
                Free Canvas Actions
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = canvasMenu.draftName.trim();
                  if (!clean) return;
                  const isFolder = clean.endsWith('/');
                  handleAddRootNode(clean, isFolder ? 'folder' : 'topic', {
                    x: canvasMenu.worldX,
                    y: canvasMenu.worldY,
                  });
                  setCanvasMenu(null);
                }}
                style={{ display: 'flex', gap: 4 }}
              >
                <input
                  autoFocus
                  value={canvasMenu.draftName}
                  onChange={(e) =>
                    setCanvasMenu((cm) => (cm ? { ...cm, draftName: e.target.value } : null))
                  }
                  placeholder="New independent node..."
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '5px 7px',
                    borderRadius: 6,
                    border: `1px solid ${theme.surfaceBorder}`,
                    backgroundColor: theme.surfaceElevated,
                    color: theme.textPrimary,
                    fontSize: 11.5,
                    outline: 'none',
                  }}
                />
                <button
                  type="submit"
                  style={{
                    padding: '4px 9px',
                    borderRadius: 6,
                    border: 'none',
                    backgroundColor: '#22d3ee',
                    color: '#042f2e',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Add
                </button>
              </form>
              <button
                type="button"
                onClick={() => {
                  handleAddRootNode('New Node', 'topic', {
                    x: canvasMenu.worldX,
                    y: canvasMenu.worldY,
                  });
                  setCanvasMenu(null);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '5px 8px',
                  borderRadius: 7,
                  border: 'none',
                  backgroundColor: 'rgba(34, 211, 238, 0.1)',
                  color: '#22d3ee',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <Sparkles size={12} />
                <span>+ New Independent Node Here</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleAddRootNode('New Folder', 'folder', {
                    x: canvasMenu.worldX,
                    y: canvasMenu.worldY,
                  });
                  setCanvasMenu(null);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '5px 8px',
                  borderRadius: 7,
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: theme.textSecondary,
                  fontSize: 12,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <FolderOpen size={12} />
                <span>+ New Independent Folder Here</span>
              </button>
            </div>
          )}

          {pendingDeleteId && graph.nodes[pendingDeleteId] && (
            <div
              style={{
                position: 'absolute',
                top: 16,
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 65,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '9px 14px',
                borderRadius: 11,
                backgroundColor: theme.surfaceBg,
                border: '1.5px solid #fb7185',
                boxShadow: '0 14px 36px rgba(0, 0, 0, 0.48)',
                fontSize: 12.5,
                color: theme.textPrimary,
              }}
            >
              <span>
                Delete <strong>{graph.nodes[pendingDeleteId].label}</strong>
                {(graph.subtreeCounts[pendingDeleteId] ?? 0) > 0
                  ? ` (+${graph.subtreeCounts[pendingDeleteId]} children)`
                  : ''}
                ?
              </span>
              <button
                type="button"
                onClick={() => {
                  const id = pendingDeleteId;
                  setPendingDeleteId(null);
                  handleDeleteNode(id, false);
                }}
                style={{
                  border: 'none',
                  borderRadius: 7,
                  padding: '5px 11px',
                  backgroundColor: '#e11d48',
                  color: '#fff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setPendingDeleteId(null)}
                style={{
                  border: `1px solid ${theme.surfaceBorder}`,
                  borderRadius: 7,
                  padding: '5px 10px',
                  backgroundColor: theme.surfaceElevated,
                  color: theme.textSecondary,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          )}

          {toast && (
            <div
              style={{
                position: 'absolute',
                bottom: 62,
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 60,
                padding: '7px 14px',
                borderRadius: 9,
                backgroundColor: toast.isError ? 'rgba(159, 18, 57, 0.94)' : theme.surfaceElevated,
                border: `1px solid ${toast.isError ? '#fb7185' : '#22d3ee'}`,
                color: '#f8fafc',
                fontSize: 12,
                fontWeight: 600,
                boxShadow: '0 10px 28px rgba(0,0,0,0.35)',
              }}
            >
              {toast.msg}
            </div>
          )}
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
            onMoveOrder={handleMoveOrder}
            onPromote={handlePromote}
            onDemote={handleDemote}
            onDuplicate={handleDuplicate}
            installedApps={allAvailableApps}
            preferredApp={preferredApp}
            openTargetScope={openWithPrefs.openTargetScope}
            onSelectPreferredApp={handleSelectPreferredApp}
            onSetOpenTargetScope={(scope) =>
              setOpenWithPrefs((prev) => ({ ...prev, openTargetScope: scope }))
            }
            onPickCustomApp={handlePickCustomApp}
            onRemoveCustomApp={handleRemoveCustomApp}
            baseFolder={activeMap.rootPath}
            onSetBaseFolder={(folder) => {
              const trimmed = folder.trim().replace(/^["']+|["']+$/g, '').trim() || undefined;
              if (!trimmed) {
                dismissedAutoDetect.current.add(activeMap.id);
              } else {
                dismissedAutoDetect.current.delete(activeMap.id);
              }
              updateActiveMap({ rootPath: trimmed });
            }}
            onPickBaseFolder={handlePickBaseFolder}
            onAutoDetectBaseFolder={() => void handleAutoDetectBaseFolder(true)}
            onOpenWith={handleOpenWith}
            onCreateOnDisk={handleCreateOnDisk}
            onOpenFileEditor={(nodeId) => setEditingFileNodeId(nodeId)}
            onScaffoldWorkspace={handleScaffoldWorkspace}
            onAttachToParent={handleAttachToParent}
            hasDraft={Boolean(
              selectedId &&
                graph.nodes[selectedId] &&
                activeMap.fileDrafts?.[graph.nodes[selectedId].path.join('/')] !== undefined
            )}
            diskRefreshTick={diskRefreshTick}
          />
        )}
      </div>

      <MapsManagerModal
        theme={theme}
        isOpen={mapsModalOpen}
        maps={library.maps}
        activeMapId={library.activeMapId}
        onClose={() => setMapsModalOpen(false)}
        onSelectMap={switchActiveMap}
        onCreateMap={handleCreateMap}
        onRenameMap={handleRenameMap}
        onDuplicateMap={handleDuplicateMap}
        onTogglePinMap={handleTogglePinMap}
        onDeleteMap={handleDeleteMap}
        onImportMaps={handleImportMaps}
      />

      <CommandPalette
        theme={theme}
        graph={graph}
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectNode={selectAndFocus}
      />

      <SyntaxModal theme={theme} isOpen={syntaxOpen} onClose={() => setSyntaxOpen(false)} />

      <InsightsModal
        theme={theme}
        graph={graph}
        isOpen={insightsOpen}
        onClose={() => setInsightsOpen(false)}
        onSelectAndFocus={(id) => {
          setHighlightedPathIds(null);
          selectAndFocus(id);
        }}
        onHighlightPath={(ids) => {
          // Ensure all path nodes are expanded so the entire route is visible
          setCollapsedIds((prev) => {
            const next = new Set(prev);
            for (const id of ids) {
              let curr = graph.nodes[id]?.parentId ?? null;
              while (curr) {
                next.delete(curr);
                curr = graph.nodes[curr]?.parentId ?? null;
              }
            }
            return next;
          });
          setHighlightedPathIds(ids);
          if (ids[0]) {
            setFocusRequest({ nodeId: ids[0], nonce: Date.now() });
          }
        }}
      />

      <RepoAnalyzerModal
        theme={theme}
        isOpen={repoModalOpen}
        onClose={() => setRepoModalOpen(false)}
        onApplyMap={(mapText, repoName, rootPath) => {
          const created = createMindmapRecord({
            title: `${repoName} (Repo)`,
            text: mapText,
            format: 'indented',
            layoutMode: 'mindmap',
            themeId,
            rootPath,
          });
          undoStack.current = [];
          redoStack.current = [];
          setHistoryTick((t) => t + 1);
          setLibrary((prev) => ({
            activeMapId: created.id,
            maps: [created, ...prev.maps],
          }));
          setSelectedId(null);
          setRevealedIds(new Set());

          // Progressive auto-collapse on large repo maps (> 220 nodes) for instant legibility
          const parsed = parseTextToGraph(mapText, 'indented');
          if (!rootPath) {
            const samplePaths = parsed.orderedNodeIds
              .map((id) => parsed.nodes[id])
              .filter((n) => n && n.depth >= 1)
              .slice(0, 6)
              .map((n) => n.path);
            fetch('/api/auto-detect-root', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ rootLabel: repoName, samplePaths }),
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((d: { found?: boolean; rootPath?: string } | null) => {
                if (d?.found && d.rootPath) {
                  setLibrary((prev) => ({
                    ...prev,
                    maps: prev.maps.map((m) =>
                      m.id === created.id ? { ...m, rootPath: d.rootPath } : m
                    ),
                  }));
                }
              })
              .catch(() => {});
          }
          if (parsed.stats.totalNodes > 220) {
            const nextCollapsed = new Set<string>();
            for (const id of parsed.orderedNodeIds) {
              const n = parsed.nodes[id];
              if (n.depth >= 2 && n.childrenIds.length > 0) nextCollapsed.add(id);
            }
            setCollapsedIds(nextCollapsed);
          } else {
            setCollapsedIds(new Set());
          }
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

      <FileEditorModal
        theme={theme}
        isOpen={Boolean(editingFileNodeId && graph.nodes[editingFileNodeId])}
        graph={graph}
        node={editingFileNodeId ? (graph.nodes[editingFileNodeId] ?? null) : null}
        baseFolder={activeMap.rootPath}
        draftContent={
          editingFileNodeId && graph.nodes[editingFileNodeId]
            ? activeMap.fileDrafts?.[graph.nodes[editingFileNodeId].path.join('/')]
            : undefined
        }
        fileAssets={activeMap.fileAssets}
        onClose={() => setEditingFileNodeId(null)}
        onSaveDraft={handleSaveDraft}
        onSaveAsset={handleSaveAsset}
        onWriteDisk={handleWriteDisk}
        onAttachDependency={(srcId, tgtId) => {
          handleUpdateNode(srcId, { addCrossLinkTargetId: tgtId });
          const tgtLabel = graph.nodes[tgtId]?.label ?? '';
          if (tgtLabel) showToast(`Attached link -> "${tgtLabel}"`);
        }}
        onRemoveDependency={(srcId, linkId) => {
          handleUpdateNode(srcId, { removeCrossLinkId: linkId });
        }}
      />
    </div>
  );
}

export default App;
