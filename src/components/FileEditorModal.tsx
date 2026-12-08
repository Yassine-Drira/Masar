import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Code2,
  FileCode2,
  FileDown,
  FileText,
  HardDrive,
  ImagePlus,
  Link2,
  Maximize2,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { StudioTheme } from '../themes/palettes';
import { MapGraph, MapNode } from '../types/graph';
import { buildStarterFileContent } from '../utils/fileScaffold';
import {
  buildPrintableDocumentHtml,
  DocBlock,
  parseDocumentBlocks,
  PdfExportOptions,
  renderMarkdownBodyHtml,
  resolveImageDisplaySrc,
  serializeDocumentBlocks,
} from '../utils/markdownDoc';

interface FileEditorModalProps {
  theme: StudioTheme;
  isOpen: boolean;
  graph: MapGraph;
  node: MapNode | null;
  baseFolder?: string;
  draftContent?: string;
  fileAssets?: Record<string, string>;
  onClose: () => void;
  onSaveDraft: (nodePathKey: string, content: string) => void;
  onSaveAsset: (assetId: string, dataUrl: string) => void;
  onWriteDisk: (node: MapNode, content: string) => Promise<{ ok: boolean; path?: string; error?: string }>;
  onAttachDependency: (sourceId: string, targetId: string) => void;
  onRemoveDependency: (sourceId: string, linkId: string) => void;
}

type EditorViewMode = 'live' | 'reading' | 'source';

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read image data'));
    reader.readAsDataURL(blob);
  });
}

interface AutoGrowTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'style'> {
  minHeight?: number;
  registerRef?: (el: HTMLTextAreaElement | null) => void;
  style?: React.CSSProperties;
}

const AutoGrowTextarea: React.FC<AutoGrowTextareaProps> = ({
  value,
  minHeight = 40,
  registerRef,
  onFocus,
  onBlur,
  style,
  ...rest
}) => {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  const [focused, setFocused] = useState(false);

  const syncHeight = useCallback(() => {
    const el = innerRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${Math.max(minHeight, el.scrollHeight)}px`;
  }, [minHeight]);

  useLayoutEffect(() => {
    syncHeight();
  }, [value, syncHeight]);

  useEffect(() => {
    window.addEventListener('resize', syncHeight);
    return () => window.removeEventListener('resize', syncHeight);
  }, [syncHeight]);

  return (
    <textarea
      {...rest}
      value={value}
      ref={(el) => {
        innerRef.current = el;
        registerRef?.(el);
      }}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={{
        display: 'block',
        width: '100%',
        minHeight,
        flexShrink: 0,
        resize: 'none',
        overflow: 'hidden',
        boxSizing: 'border-box',
        borderRadius: 8,
        border: `1px solid ${focused ? 'rgba(34, 211, 238, 0.35)' : 'transparent'}`,
        backgroundColor: focused ? 'rgba(34, 211, 238, 0.04)' : 'transparent',
        transition: 'border-color 120ms ease, background-color 120ms ease',
        ...style,
      }}
    />
  );
};

async function fetchUrlAsDataUrl(url: string): Promise<string> {
  const resp = await fetch(url);
  if (!resp.ok) return '';
  const blob = await resp.blob();
  return readBlobAsDataUrl(blob);
}

export const FileEditorModal: React.FC<FileEditorModalProps> = ({
  theme,
  isOpen,
  graph,
  node,
  baseFolder,
  draftContent,
  fileAssets = {},
  onClose,
  onSaveDraft,
  onSaveAsset,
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
  const [viewMode, setViewMode] = useState<EditorViewMode>('live');
  const [depQuery, setDepQuery] = useState('');
  const [depPickerOpen, setDepPickerOpen] = useState(false);

  // Obsidian-style Export to PDF popover & lightbox
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfOptions, setPdfOptions] = useState<PdfExportOptions>({
    pageSize: 'A4',
    marginMm: 18,
    theme: 'light',
    includeHeader: true,
  });
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const sourceTextareaRef = useRef<HTMLTextAreaElement>(null);
  const activeBlockRef = useRef<{ blockId: string; el: HTMLTextAreaElement } | null>(null);
  const blockTextareasRef = useRef<Map<string, HTMLTextAreaElement>>(new Map());
  const pendingFocusImageSrcRef = useRef<string | null>(null);

  const pathKey = node ? node.path.join('/') : '';

  const isCodeFile = useMemo(() => {
    const ext = (node?.extension ?? node?.label.split('.').pop() ?? '').toLowerCase();
    return new Set([
      'ts',
      'tsx',
      'js',
      'jsx',
      'py',
      'pyw',
      'json',
      'yaml',
      'yml',
      'toml',
      'css',
      'html',
      'sql',
      'cpp',
      'c',
      'h',
      'rs',
      'go',
      'java',
      'kt',
      'sh',
      'bat',
    ]).has(ext);
  }, [node?.extension, node?.label]);

  const graphRef = useRef(graph);
  graphRef.current = graph;
  const draftContentRef = useRef(draftContent);
  draftContentRef.current = draftContent;
  const isCodeFileRef = useRef(isCodeFile);
  isCodeFileRef.current = isCodeFile;

  useEffect(() => {
    if (!isOpen || !node) return;
    let cancelled = false;
    const activeGraph = graphRef.current;
    const activeDraft = draftContentRef.current;
    setIsBinary(false);
    setStatusMsg(null);
    setViewMode(isCodeFileRef.current ? 'source' : 'live');
    setDepQuery('');
    setDepPickerOpen(false);
    setPdfModalOpen(false);
    setLightboxSrc(null);

    if (!baseFolder) {
      const seed =
        activeDraft !== undefined ? activeDraft : buildStarterFileContent(node, activeGraph);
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
            const fallback =
              activeDraft !== undefined
                ? activeDraft
                : buildStarterFileContent(node, activeGraph);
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
              : activeDraft !== undefined
                ? activeDraft
                : data.exists
                  ? data.content ?? ''
                  : buildStarterFileContent(node, activeGraph);
          setContent(loaded);
          setInitialContent(data.exists ? data.content ?? '' : loaded);
        }
      )
      .catch(() => {
        if (!cancelled) {
          setLoading(false);
          const fallback =
            activeDraft !== undefined ? activeDraft : buildStarterFileContent(node, activeGraph);
          setContent(fallback);
          setInitialContent(fallback);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [baseFolder, isOpen, node?.id]);

  const blocks = useMemo(() => parseDocumentBlocks(content), [content]);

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

  const insertImageMarkdownAtCursor = useCallback(
    (mdLine: string, targetTextarea?: HTMLTextAreaElement | null, activeBlockId?: string) => {
      if (viewMode === 'live' && activeBlockId) {
        const blockIdx = blocks.findIndex((b) => b.id === activeBlockId);
        if (blockIdx >= 0 && blocks[blockIdx].type === 'text') {
          const tb = blocks[blockIdx];
          const el = targetTextarea ?? blockTextareasRef.current.get(activeBlockId) ?? null;
          const pos = el ? el.selectionStart ?? tb.value.length : tb.value.length;
          const before = tb.value.slice(0, pos).trimEnd();
          const after = tb.value.slice(pos).trimStart();
          const updated = [before, mdLine, after].filter((x) => x !== undefined && x !== '').join('\n\n');
          const nextBlocks = blocks.map((b, i) => (i === blockIdx ? { ...tb, value: updated } : b));
          setContent(serializeDocumentBlocks(nextBlocks));
          return;
        }
      }

      if (viewMode === 'source' && sourceTextareaRef.current) {
        const el = sourceTextareaRef.current;
        const start = el.selectionStart ?? content.length;
        const end = el.selectionEnd ?? content.length;
        const prefix = start > 0 && content[start - 1] !== '\n' ? '\n\n' : '';
        const suffix = end < content.length && content[end] !== '\n' ? '\n\n' : '\n';
        const next = `${content.slice(0, start)}${prefix}${mdLine}${suffix}${content.slice(end)}`;
        setContent(next);
        return;
      }

      setContent((prev) => {
        const cleanPrev = prev.trimEnd();
        return cleanPrev ? `${cleanPrev}\n\n${mdLine}\n` : `${mdLine}\n`;
      });
    },
    [blocks, content, viewMode]
  );

  // Move focus cleanly to the editable text block right below a newly pasted image
  useEffect(() => {
    if (viewMode !== 'live') return;
    const targetSrc = pendingFocusImageSrcRef.current;
    if (!targetSrc) return;
    let imgIdx = -1;
    for (let i = blocks.length - 1; i >= 0; i -= 1) {
      const b = blocks[i];
      if (b.type === 'image' && b.src === targetSrc) {
        imgIdx = i;
        break;
      }
    }
    if (imgIdx < 0) return;
    const nextTextBlock = blocks[imgIdx + 1];
    if (!nextTextBlock || nextTextBlock.type !== 'text') return;
    pendingFocusImageSrcRef.current = null;
    requestAnimationFrame(() => {
      const el = blockTextareasRef.current.get(nextTextBlock.id);
      if (el) {
        el.focus();
        el.setSelectionRange(0, 0);
        el.scrollIntoView({ block: 'nearest' });
        activeBlockRef.current = { blockId: nextTextBlock.id, el };
      }
    });
  }, [blocks, viewMode]);

  const attachImageBlob = useCallback(
    async (file: File | Blob, labelHint?: string, targetTextarea?: HTMLTextAreaElement | null, activeBlockId?: string) => {
      if (isBinary) return;
      const dataUrl = await readBlobAsDataUrl(file);
      if (!dataUrl.startsWith('data:image/')) return;

      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const extMatch = dataUrl.match(/^data:image\/([a-zA-Z0-9+]+);/);
      const ext = extMatch?.[1] === 'jpeg' ? 'jpg' : extMatch?.[1] || 'png';
      const rawName = labelHint && labelHint !== 'image.png' ? labelHint : `screenshot-${stamp}.${ext}`;
      const cleanAlt = rawName.replace(/\.[^.]+$/, '');

      if (baseFolder) {
        try {
          const resp = await fetch('/api/save-asset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              rootPath: baseFolder,
              fileName: rawName,
              dataBase64: dataUrl,
            }),
          });
          const res = (await resp.json()) as { ok?: boolean; relPath?: string; error?: string };
          if (resp.ok && res.ok && res.relPath) {
            if (viewMode === 'live') pendingFocusImageSrcRef.current = res.relPath;
            insertImageMarkdownAtCursor(`![${cleanAlt}](${res.relPath})`, targetTextarea, activeBlockId);
            setStatusMsg(`Attached image -> ${res.relPath}`);
            return;
          }
        } catch {
          // fallback cleanly to embedded workspace asset store
        }
      }

      const assetId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const assetSrc = `mg-asset://${assetId}`;
      onSaveAsset(assetId, dataUrl);
      if (viewMode === 'live') pendingFocusImageSrcRef.current = assetSrc;
      insertImageMarkdownAtCursor(`![${cleanAlt}](${assetSrc})`, targetTextarea, activeBlockId);
      setStatusMsg('Attached screenshot to document');
    },
    [baseFolder, insertImageMarkdownAtCursor, isBinary, onSaveAsset, viewMode]
  );

  const handlePasteEvent = useCallback(
    (e: React.ClipboardEvent<HTMLElement>, blockId?: string) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            e.stopPropagation();
            const targetTa =
              e.currentTarget instanceof HTMLTextAreaElement
                ? e.currentTarget
                : activeBlockRef.current?.el ?? null;
            const resolvedBlockId = blockId ?? activeBlockRef.current?.blockId;
            void attachImageBlob(file, file.name, targetTa, resolvedBlockId);
            return;
          }
        }
      }
    },
    [attachImageBlob]
  );

  const handleSave = useCallback(
    async (writeToDisk: boolean) => {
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
    },
    [baseFolder, content, isBinary, node, onSaveDraft, onWriteDisk, pathKey]
  );

  const handleExportPdf = useCallback(async () => {
    if (!node) return;
    setExportingPdf(true);
    try {
      // Pre-resolve any disk asset URLs into inline data URLs so exported PDFs are 100% self-contained
      const resolvedMap = new Map<string, string>();
      const imgRe = /!\[[^\]]*\]\(([^)]+)\)/g;
      const refs = Array.from(content.matchAll(imgRe)).map((m) => m[1].trim());
      await Promise.all(
        refs.map(async (raw) => {
          if (resolvedMap.has(raw)) return;
          if (raw.startsWith('mg-asset://')) {
            const key = raw.slice('mg-asset://'.length);
            resolvedMap.set(raw, fileAssets[key] ?? '');
          } else if (
            (raw.startsWith('.masar-assets/') || raw.startsWith('.mapgraph-assets/')) &&
            baseFolder
          ) {
            const url = `/api/read-asset?rootPath=${encodeURIComponent(baseFolder)}&rel=${encodeURIComponent(raw)}`;
            const dataUrl = await fetchUrlAsDataUrl(url).catch(() => '');
            resolvedMap.set(raw, dataUrl || url);
          } else {
            resolvedMap.set(raw, resolveImageDisplaySrc(raw, baseFolder, fileAssets));
          }
        })
      );

      const printableHtml = buildPrintableDocumentHtml({
        title: node.label,
        pathLabel: resolvedPath || pathKey,
        tags: node.tags,
        markdown: content,
        resolveSrc: (raw) => resolvedMap.get(raw.trim()) ?? resolveImageDisplaySrc(raw, baseFolder, fileAssets),
        options: pdfOptions,
      });

      const resp = await fetch('/api/export-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ html: printableHtml }),
      });

      if (resp.ok && resp.headers.get('Content-Type')?.includes('application/pdf')) {
        const blob = await resp.blob();
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = dlUrl;
        const safeFile = node.label.replace(/[\\/:*?"<>|]/g, '-').replace(/\.[^.]+$/, '') || 'document';
        a.download = `${safeFile}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);
        setPdfModalOpen(false);
        setStatusMsg(`Exported ${safeFile}.pdf`);
        return;
      }

      // Clean fallback via hidden print iframe (triggers native Save as PDF without popup blocking)
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
      const idoc = iframe.contentWindow?.document;
      if (idoc) {
        idoc.open();
        idoc.write(printableHtml);
        idoc.close();
        setTimeout(() => {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          setTimeout(() => document.body.removeChild(iframe), 2000);
        }, 250);
      }
      setPdfModalOpen(false);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'PDF export failed');
    } finally {
      setExportingPdf(false);
    }
  }, [baseFolder, content, fileAssets, node, pathKey, pdfOptions, resolvedPath]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave(Boolean(baseFolder));
      } else if (e.key === 'Escape') {
        if (lightboxSrc) {
          setLightboxSrc(null);
        } else if (pdfModalOpen) {
          setPdfModalOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [baseFolder, handleSave, isOpen, lightboxSrc, onClose, pdfModalOpen]);

  const readingHtml = useMemo(
    () =>
      viewMode === 'reading'
        ? renderMarkdownBodyHtml(content, (raw) => resolveImageDisplaySrc(raw, baseFolder, fileAssets))
        : '',
    [baseFolder, content, fileAssets, viewMode]
  );

  if (!isOpen || !node) return null;

  const lineCount = content ? content.split('\n').length : 0;
  const imageCount = blocks.filter((b) => b.type === 'image').length;

  const updateBlock = (blockId: string, patch: Partial<DocBlock>) => {
    const next = blocks.map((b) => (b.id === blockId ? ({ ...b, ...patch } as DocBlock) : b));
    setContent(serializeDocumentBlocks(next));
  };

  const removeBlock = (blockId: string) => {
    const next = blocks.filter((b) => b.id !== blockId);
    setContent(serializeDocumentBlocks(next));
  };

  return (
    <div
      onClick={onClose}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const files = e.dataTransfer?.files;
        if (!files || files.length === 0) return;
        for (const f of Array.from(files)) {
          if (f.type.startsWith('image/')) {
            e.preventDefault();
            e.stopPropagation();
            void attachImageBlob(f, f.name, activeBlockRef.current?.el, activeBlockRef.current?.blockId);
            return;
          }
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        backgroundColor: 'rgba(2, 6, 17, 0.78)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 18,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onPaste={(e) => handlePasteEvent(e)}
        style={{
          width: 'min(980px, 95vw)',
          height: 'min(760px, 90vh)',
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
          borderRadius: 16,
          boxShadow: '0 28px 64px rgba(0,0,0,0.58)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        {/* Hidden File Picker for + Attach Image */}
        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              void attachImageBlob(file, file.name, activeBlockRef.current?.el, activeBlockRef.current?.blockId);
            }
            e.target.value = '';
          }}
        />

        {/* Header */}
        <div
          style={{
            padding: '11px 16px',
            borderBottom: `1px solid ${theme.surfaceBorder}`,
            backgroundColor: theme.surfaceElevated,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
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
            {/* Obsidian-style Live / Reading / Source mode switcher */}
            {!isBinary && (
              <div
                style={{
                  display: 'flex',
                  backgroundColor: theme.surfaceBg,
                  border: `1px solid ${theme.surfaceBorder}`,
                  borderRadius: 8,
                  padding: 2,
                }}
              >
                {(
                  [
                    { id: 'live', label: 'Live Doc', icon: <FileText size={12} /> },
                    { id: 'reading', label: 'Reading', icon: <BookOpen size={12} /> },
                    { id: 'source', label: 'Source', icon: <Code2 size={12} /> },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setViewMode(m.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '4px 8px',
                      borderRadius: 6,
                      border: 'none',
                      backgroundColor: viewMode === m.id ? theme.surfaceElevated : 'transparent',
                      color: viewMode === m.id ? '#22d3ee' : theme.textMuted,
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {m.icon}
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>
            )}

            {!isBinary && (
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                title="Attach photo/screenshot (or simply press Ctrl+V anywhere in document)"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '5px 9px',
                  borderRadius: 8,
                  border: `1px solid ${theme.surfaceBorder}`,
                  backgroundColor: theme.surfaceBg,
                  color: theme.textPrimary,
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <ImagePlus size={13} style={{ color: '#a78bfa' }} />
                <span>Photo</span>
              </button>
            )}

            {!isBinary && (
              <button
                type="button"
                onClick={() => setPdfModalOpen((o) => !o)}
                title="Export document to PDF"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '5px 10px',
                  borderRadius: 8,
                  border: '1px solid rgba(251, 191, 36, 0.45)',
                  backgroundColor: 'rgba(251, 191, 36, 0.12)',
                  color: '#fbbf24',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <FileDown size={13} />
                <span>Export PDF</span>
              </button>
            )}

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
                      ? 'Save (Ctrl+S)'
                      : 'Create & Save'
                    : 'Save Draft'}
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

        {/* Dependency Bar */}
        <div
          style={{
            padding: '7px 16px',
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

          <span style={{ marginLeft: 'auto', fontSize: 10.5, color: theme.textMuted }}>
            Tip: Press <kbd style={{ padding: '1px 4px', borderRadius: 4, border: `1px solid ${theme.surfaceBorder}` }}>Ctrl+V</kbd> to paste screenshots inline
          </span>

          <button
            type="button"
            onClick={() => {
              const starter = buildStarterFileContent(node, graph);
              setContent((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${starter}` : starter));
            }}
            title="Insert starter template & dependency header"
            style={{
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
            <span>Starter</span>
          </button>
        </div>

        {/* Document Body */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            alignItems: viewMode === 'source' ? 'stretch' : 'center',
          }}
        >
          {loading ? (
            <div style={{ margin: 'auto', fontSize: 13, color: theme.textMuted }}>Loading file...</div>
          ) : isBinary ? (
            <div style={{ margin: 'auto', textAlign: 'center', color: theme.textSecondary, fontSize: 13 }}>
              Binary file detected — inline editing is available for text and Markdown files.
            </div>
          ) : viewMode === 'reading' ? (
            <div
              dir="auto"
              style={{
                width: '100%',
                maxWidth: 780,
                padding: '22px 26px',
                borderRadius: 12,
                backgroundColor: theme.surfaceElevated,
                border: `1px solid ${theme.surfaceBorder}`,
                color: theme.textPrimary,
                fontSize: 14,
                lineHeight: 1.7,
              }}
              dangerouslySetInnerHTML={{
                __html:
                  readingHtml || `<p style="color:${theme.textMuted}">(Empty document — switch to Live Doc to write or Ctrl+V paste images)</p>`,
              }}
            />
          ) : viewMode === 'live' ? (
            <div
              style={{
                width: '100%',
                maxWidth: 780,
                flexShrink: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                padding: '18px 22px 28px',
                borderRadius: 12,
                backgroundColor: theme.surfaceElevated,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              {blocks.map((block, blockIdx) =>
                block.type === 'text' ? (
                  <AutoGrowTextarea
                    key={block.id}
                    dir="auto"
                    value={block.value}
                    minHeight={blockIdx === blocks.length - 1 ? 56 : 36}
                    registerRef={(el) => {
                      if (el) {
                        blockTextareasRef.current.set(block.id, el);
                      } else {
                        blockTextareasRef.current.delete(block.id);
                      }
                    }}
                    onFocus={(e) => {
                      activeBlockRef.current = { blockId: block.id, el: e.currentTarget };
                    }}
                    onChange={(e) => updateBlock(block.id, { value: e.target.value })}
                    onPaste={(e) => handlePasteEvent(e, block.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Tab') {
                        e.preventDefault();
                        const target = e.currentTarget;
                        const start = target.selectionStart;
                        const end = target.selectionEnd;
                        const nextVal = `${block.value.slice(0, start)}  ${block.value.slice(end)}`;
                        updateBlock(block.id, { value: nextVal });
                        requestAnimationFrame(() => {
                          target.selectionStart = target.selectionEnd = start + 2;
                        });
                      }
                    }}
                    spellCheck={false}
                    placeholder={
                      blockIdx === 0 && blocks.length === 1
                        ? 'Write documentation notes, headings (#), tasks (- [ ]), [[Links]], or press Ctrl+V to paste snapshots...'
                        : 'Continue typing here, or press Ctrl+V to paste another screenshot...'
                    }
                    style={{
                      color: theme.textPrimary,
                      fontFamily: "'Inter', 'JetBrains Mono', sans-serif",
                      fontSize: 13.5,
                      lineHeight: 1.65,
                      outline: 'none',
                      padding: '6px 8px',
                    }}
                  />
                ) : (
                  <div
                    key={block.id}
                    style={{
                      flexShrink: 0,
                      width: '100%',
                      boxSizing: 'border-box',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 8,
                      padding: 12,
                      borderRadius: 10,
                      backgroundColor: theme.surfaceBg,
                      border: `1px solid ${theme.surfaceBorder}`,
                    }}
                  >
                    {resolveImageDisplaySrc(block.src, baseFolder, fileAssets) ? (
                      <img
                        src={resolveImageDisplaySrc(block.src, baseFolder, fileAssets)}
                        alt={block.alt}
                        onClick={() =>
                          setLightboxSrc(resolveImageDisplaySrc(block.src, baseFolder, fileAssets))
                        }
                        style={{
                          display: 'block',
                          width: 'auto',
                          maxWidth: `${block.widthPct ?? 100}%`,
                          maxHeight: 420,
                          height: 'auto',
                          objectFit: 'contain',
                          borderRadius: 7,
                          cursor: 'zoom-in',
                        }}
                      />
                    ) : (
                      <div style={{ fontSize: 12, color: '#fbbf24', padding: 14 }}>
                        Image asset unavailable ({block.src})
                      </div>
                    )}

                    <div
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 11,
                      }}
                    >
                      <input
                        value={block.alt}
                        onChange={(e) => updateBlock(block.id, { alt: e.target.value })}
                        placeholder="Image caption..."
                        style={{
                          flex: 1,
                          minWidth: 0,
                          border: `1px solid transparent`,
                          background: 'transparent',
                          color: theme.textSecondary,
                          fontSize: 11.5,
                          padding: '2px 6px',
                          borderRadius: 5,
                          outline: 'none',
                        }}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {([50, 75, 100] as const).map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => updateBlock(block.id, { widthPct: pct })}
                            style={{
                              padding: '2px 6px',
                              borderRadius: 5,
                              border: `1px solid ${(block.widthPct ?? 100) === pct ? '#22d3ee' : theme.surfaceBorder}`,
                              backgroundColor:
                                (block.widthPct ?? 100) === pct
                                  ? 'rgba(34,211,238,0.16)'
                                  : theme.surfaceElevated,
                              color:
                                (block.widthPct ?? 100) === pct ? '#22d3ee' : theme.textMuted,
                              fontSize: 10,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {pct}%
                          </button>
                        ))}
                        {resolveImageDisplaySrc(block.src, baseFolder, fileAssets) && (
                          <button
                            type="button"
                            title="Zoom full size"
                            onClick={() =>
                              setLightboxSrc(resolveImageDisplaySrc(block.src, baseFolder, fileAssets))
                            }
                            style={{
                              border: `1px solid ${theme.surfaceBorder}`,
                              borderRadius: 5,
                              padding: '3px 5px',
                              background: theme.surfaceElevated,
                              color: theme.textSecondary,
                              cursor: 'pointer',
                              display: 'flex',
                            }}
                          >
                            <Maximize2 size={11} />
                          </button>
                        )}
                        <button
                          type="button"
                          title="Remove image"
                          onClick={() => removeBlock(block.id)}
                          style={{
                            border: '1px solid rgba(251, 113, 133, 0.35)',
                            borderRadius: 5,
                            padding: '3px 5px',
                            background: 'rgba(244, 63, 94, 0.1)',
                            color: '#fb7185',
                            cursor: 'pointer',
                            display: 'flex',
                          }}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              )}
            </div>
          ) : (
            <textarea
              ref={sourceTextareaRef}
              dir="auto"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onPaste={(e) => handlePasteEvent(e)}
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
              placeholder="Write file contents, Markdown, or paste screenshots with Ctrl+V..."
              style={{
                flex: 1,
                width: '100%',
                minHeight: '100%',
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
            {lineCount} lines · {content.length} chars · {imageCount} {imageCount === 1 ? 'image' : 'images'}
          </span>
          {statusMsg && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#34d399', fontWeight: 600 }}>
              <Check size={12} />
              {statusMsg}
            </span>
          )}
        </div>

        {/* Obsidian-style Export to PDF Settings Popover */}
        {pdfModalOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              top: 56,
              right: 16,
              zIndex: 50,
              width: 310,
              padding: 14,
              borderRadius: 12,
              backgroundColor: theme.surfaceBg,
              border: `1px solid ${theme.surfaceBorder}`,
              boxShadow: '0 20px 44px rgba(0, 0, 0, 0.55)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: theme.textPrimary }}>
                Export Document to PDF
              </span>
              <button
                type="button"
                onClick={() => setPdfModalOpen(false)}
                style={{ border: 'none', background: 'transparent', color: theme.textMuted, cursor: 'pointer' }}
              >
                <X size={14} />
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
              <span style={{ color: theme.textSecondary }}>Page Size</span>
              <div style={{ display: 'flex', gap: 4 }}>
                {(['A4', 'Letter'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setPdfOptions((o) => ({ ...o, pageSize: sz }))}
                    style={{
                      padding: '3px 9px',
                      borderRadius: 6,
                      border: `1px solid ${pdfOptions.pageSize === sz ? '#22d3ee' : theme.surfaceBorder}`,
                      backgroundColor:
                        pdfOptions.pageSize === sz ? 'rgba(34,211,238,0.16)' : theme.surfaceElevated,
                      color: pdfOptions.pageSize === sz ? '#22d3ee' : theme.textSecondary,
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
              <span style={{ color: theme.textSecondary }}>Margins</span>
              <div style={{ display: 'flex', gap: 4 }}>
                {(
                  [
                    { v: 12, l: 'Compact' },
                    { v: 18, l: 'Normal' },
                    { v: 24, l: 'Wide' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.v}
                    type="button"
                    onClick={() => setPdfOptions((o) => ({ ...o, marginMm: m.v }))}
                    style={{
                      padding: '3px 7px',
                      borderRadius: 6,
                      border: `1px solid ${pdfOptions.marginMm === m.v ? '#22d3ee' : theme.surfaceBorder}`,
                      backgroundColor:
                        pdfOptions.marginMm === m.v ? 'rgba(34,211,238,0.16)' : theme.surfaceElevated,
                      color: pdfOptions.marginMm === m.v ? '#22d3ee' : theme.textSecondary,
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {m.l}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
              <span style={{ color: theme.textSecondary }}>PDF Theme</span>
              <div style={{ display: 'flex', gap: 4 }}>
                {(
                  [
                    { id: 'light', label: 'Paper Light' },
                    { id: 'dark', label: 'Studio Dark' },
                  ] as const
                ).map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => setPdfOptions((o) => ({ ...o, theme: th.id }))}
                    style={{
                      padding: '3px 8px',
                      borderRadius: 6,
                      border: `1px solid ${pdfOptions.theme === th.id ? '#22d3ee' : theme.surfaceBorder}`,
                      backgroundColor:
                        pdfOptions.theme === th.id ? 'rgba(34,211,238,0.16)' : theme.surfaceElevated,
                      color: pdfOptions.theme === th.id ? '#22d3ee' : theme.textSecondary,
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {th.label}
                  </button>
                ))}
              </div>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                fontSize: 11.5,
                color: theme.textSecondary,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={pdfOptions.includeHeader}
                onChange={(e) => setPdfOptions((o) => ({ ...o, includeHeader: e.target.checked }))}
                style={{ accentColor: '#22d3ee' }}
              />
              <span>Include document title, path & tags header</span>
            </label>

            <button
              type="button"
              disabled={exportingPdf}
              onClick={() => void handleExportPdf()}
              style={{
                marginTop: 2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '7px 12px',
                borderRadius: 8,
                border: 'none',
                backgroundColor: '#fbbf24',
                color: '#1e1b09',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: exportingPdf ? 'wait' : 'pointer',
              }}
            >
              <FileDown size={14} />
              <span>{exportingPdf ? 'Rendering PDF...' : 'Download .PDF Now'}</span>
            </button>
          </div>
        )}

        {/* Full-Resolution Image Lightbox */}
        {lightboxSrc && (
          <div
            onClick={() => setLightboxSrc(null)}
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 60,
              backgroundColor: 'rgba(2, 6, 17, 0.9)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 24,
              cursor: 'zoom-out',
            }}
          >
            <img
              src={lightboxSrc}
              alt="Zoomed preview"
              style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: 10, boxShadow: '0 20px 60px rgba(0,0,0,0.7)' }}
            />
          </div>
        )}
      </div>
    </div>
  );
};
