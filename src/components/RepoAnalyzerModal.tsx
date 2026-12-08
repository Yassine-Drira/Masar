import React, { useRef, useState } from 'react';
import {
  Cpu,
  FolderGit2,
  FolderOpen,
  GitBranch,
  Layers,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  analyzeRepoFiles,
  RepoAnalysisView,
  RepoFileEntry,
  shouldIgnoreRepoPath,
} from '../analyzer/repoAnalyzer';
import { StudioTheme } from '../themes/palettes';

interface RepoAnalyzerModalProps {
  theme: StudioTheme;
  isOpen: boolean;
  onClose: () => void;
  onApplyMap: (mapText: string, repoName: string, rootPath?: string) => void;
}

const TEXT_EXTS = new Set([
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'py',
  'go',
  'rs',
  'cs',
  'java',
  'json',
  'md',
  'txt',
  'yml',
  'yaml',
  'toml',
  'sql',
  'html',
  'css',
  'scss',
]);

export const RepoAnalyzerModal: React.FC<RepoAnalyzerModalProps> = ({
  theme,
  isOpen,
  onClose,
  onApplyMap,
}) => {
  const [repoPath, setRepoPath] = useState('.');
  const [view, setView] = useState<RepoAnalysisView>('architecture');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const analyzeByPath = async () => {
    const clean = repoPath.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/scan-repo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: clean, maxFiles: 2000 }),
      });
      const data = (await resp.json()) as {
        repoName?: string;
        rootPath?: string;
        files?: RepoFileEntry[];
        error?: string;
      };
      if (!resp.ok || !data.files) {
        throw new Error(data.error || 'Could not scan directory');
      }
      const analysis = analyzeRepoFiles(data.repoName || 'Repository', data.files, view);
      onApplyMap(analysis.mapText, analysis.repoName, data.rootPath || clean);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} (Tip: you can also use "Pick Browser Folder" below.)`
          : 'Scan failed'
      );
    } finally {
      setLoading(false);
    }
  };

  const pickNativeFolder = async () => {
    setError(null);
    try {
      const resp = await fetch('/api/pick-folder');
      const contentType = resp.headers.get('content-type') || '';
      if (resp.ok && contentType.includes('application/json')) {
        const data = (await resp.json()) as { path?: string };
        if (data.path) {
          setRepoPath(data.path);
          return;
        }
      }
    } catch {
      // Fallback to browser webkitdirectory picker
    }
    dirInputRef.current?.click();
  };

  const handleBrowserFolderSelect = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const firstRel = (fileList[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
      const repoName = firstRel.split('/')[0] || 'LocalRepo';
      const entries: RepoFileEntry[] = [];

      for (const file of Array.from(fileList)) {
        if (entries.length >= 2000) break;
        const relFull =
          (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
        const rel = relFull.includes('/') ? relFull.slice(relFull.indexOf('/') + 1) : relFull;
        if (!rel || shouldIgnoreRepoPath(rel)) continue;

        const ext = rel.split('.').pop()?.toLowerCase() ?? '';
        let content: string | undefined;
        if ((TEXT_EXTS.has(ext) || rel.toLowerCase().endsWith('dockerfile')) && file.size <= 130_000) {
          content = await file.text();
        }
        entries.push({ path: rel, content });
      }

      const analysis = analyzeRepoFiles(repoName, entries, view);
      onApplyMap(analysis.mapText, analysis.repoName);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Folder analysis failed');
    } finally {
      setLoading(false);
    }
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
          width: 'min(640px, 94vw)',
          borderRadius: 14,
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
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
            <FolderGit2 size={18} style={{ color: '#34d399' }} />
            <div>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: theme.textPrimary }}>
                Repository Analyzer
              </h2>
              <div style={{ fontSize: 11, color: theme.textMuted }}>
                Local static import &amp; folder structure analysis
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

        <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 15 }}>
          {/* View Mode Switch */}
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: theme.textMuted,
                marginBottom: 7,
              }}
            >
              Analysis Diagram Style
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button
                type="button"
                onClick={() => setView('architecture')}
                style={{
                  padding: 11,
                  borderRadius: 10,
                  textAlign: 'left',
                  cursor: 'pointer',
                  border: `1.5px solid ${view === 'architecture' ? '#34d399' : theme.surfaceBorder}`,
                  backgroundColor:
                    view === 'architecture' ? 'rgba(52, 211, 153, 0.12)' : theme.surfaceElevated,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12.5, color: theme.textPrimary }}>
                  <Layers size={14} style={{ color: '#34d399' }} />
                  <span>Architecture Layers</span>
                </div>
                <div style={{ fontSize: 11.2, color: theme.textMuted, marginTop: 4 }}>
                  Groups into Entrypoints, UI, Core Engines, Data/Config &amp; Tests with dependency links.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setView('codebase')}
                style={{
                  padding: 11,
                  borderRadius: 10,
                  textAlign: 'left',
                  cursor: 'pointer',
                  border: `1.5px solid ${view === 'codebase' ? '#38bdf8' : theme.surfaceBorder}`,
                  backgroundColor:
                    view === 'codebase' ? 'rgba(56, 189, 248, 0.12)' : theme.surfaceElevated,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12.5, color: theme.textPrimary }}>
                  <GitBranch size={14} style={{ color: '#38bdf8' }} />
                  <span>Dependency Tree</span>
                </div>
                <div style={{ fontSize: 11.2, color: theme.textMuted, marginTop: 4 }}>
                  Preserves folder hierarchy with exported symbols, [hub] badges &amp; import arrows.
                </div>
              </button>
            </div>
          </div>

          {/* Local Path Input */}
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: theme.textMuted,
                marginBottom: 7,
              }}
            >
              Local Repository Folder Path
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                value={repoPath}
                onChange={(e) => setRepoPath(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') analyzeByPath();
                }}
                placeholder="C:\path\to\your\project"
                style={{
                  flex: 1,
                  padding: '8px 11px',
                  borderRadius: 8,
                  border: `1px solid ${theme.surfaceBorder}`,
                  backgroundColor: theme.surfaceElevated,
                  color: theme.textPrimary,
                  fontSize: 12.5,
                  fontFamily: "'JetBrains Mono', monospace",
                  outline: 'none',
                }}
              />
              <button
                type="button"
                onClick={pickNativeFolder}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '8px 11px',
                  borderRadius: 8,
                  border: `1px solid ${theme.surfaceBorder}`,
                  backgroundColor: theme.surfaceElevated,
                  color: theme.textSecondary,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <FolderOpen size={14} />
                <span>Browse</span>
              </button>
            </div>

            <input
              ref={dirInputRef}
              type="file"
              // @ts-expect-error webkitdirectory is standard in Chromium/WebKit browsers
              webkitdirectory=""
              multiple
              style={{ display: 'none' }}
              onChange={(e) => handleBrowserFolderSelect(e.target.files)}
            />
          </div>

          {/* Capabilities callout */}
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 9,
              backgroundColor: theme.surfaceElevated,
              border: `1px solid ${theme.surfaceBorder}`,
              fontSize: 11.8,
              color: theme.textSecondary,
              display: 'flex',
              alignItems: 'center',
              gap: 9,
            }}
          >
            <Cpu size={15} style={{ color: '#a78bfa', flexShrink: 0 }} />
            <span>
              Detects stack from manifests, skips <code>node_modules</code>/<code>.git</code>,
              extracts exported symbols, flags <code>[hub]</code> modules, and wires real import{' '}
              <code>-&gt;</code> edges offline.
            </span>
          </div>

          {error && (
            <div
              style={{
                padding: '8px 11px',
                borderRadius: 8,
                backgroundColor: 'rgba(244, 63, 94, 0.14)',
                border: '1px solid rgba(244, 63, 94, 0.4)',
                color: '#fda4af',
                fontSize: 12,
              }}
            >
              {error}
            </div>
          )}

          {/* Footer Buttons */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={() => dirInputRef.current?.click()}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '7px 11px',
                borderRadius: 8,
                border: `1px solid ${theme.surfaceBorder}`,
                backgroundColor: 'transparent',
                color: theme.textSecondary,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              <FolderOpen size={13} />
              <span>Pick Browser Folder (No Server)</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={analyzeByPath}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 16px',
                borderRadius: 8,
                border: 'none',
                backgroundColor: '#10b981',
                color: '#022c22',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: loading ? 'wait' : 'pointer',
              }}
            >
              {loading ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
              <span>{loading ? 'Analyzing Repo...' : 'Analyze Architecture'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

