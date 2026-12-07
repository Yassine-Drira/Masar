import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileOutput, X } from 'lucide-react';
import {
  exportToInteractiveHTML,
  exportToJSON,
  exportToMarkdown,
  exportToMermaid,
  exportToObsidianCanvas,
  exportToSVG,
} from '../exporters/exporters';
import { StudioTheme } from '../themes/palettes';
import { GraphLayout, MapGraph } from '../types/graph';

interface ExportModalProps {
  theme: StudioTheme;
  graph: MapGraph;
  layout: GraphLayout;
  showCrossLinks: boolean;
  showMnemonics: boolean;
  isOpen: boolean;
  onClose: () => void;
}

type ExportTab = 'html' | 'canvas' | 'mermaid' | 'markdown' | 'svg' | 'json';

const EXPORT_META: Record<ExportTab, { label: string; ext: string; mime: string; desc: string }> = {
  html: {
    label: 'Interactive HTML',
    ext: 'html',
    mime: 'text/html',
    desc: 'Self-contained single-file interactive pan/zoom graph you can open in any browser.',
  },
  canvas: {
    label: 'Obsidian Canvas',
    ext: 'canvas',
    mime: 'application/json',
    desc: 'Official JSON Canvas 1.0 (.canvas) — drop straight into your Obsidian Vault.',
  },
  mermaid: {
    label: 'Mermaid (Notion)',
    ext: 'mmd',
    mime: 'text/plain',
    desc: 'Color-styled Mermaid flowchart — paste directly into Notion /mermaid blocks or GitHub.',
  },
  markdown: {
    label: 'Notion / Obsidian MD',
    ext: 'md',
    mime: 'text/markdown',
    desc: 'Structured headings, nested lists, tasks, and notes for Notion or Obsidian.',
  },
  svg: {
    label: 'Vector SVG',
    ext: 'svg',
    mime: 'image/svg+xml',
    desc: 'Crisp infinite-resolution vector graphic for slides, docs, or Figma.',
  },
  json: {
    label: 'Canonical JSON',
    ext: 'json',
    mime: 'application/json',
    desc: 'Full deterministic AST + computed node positions for automation pipelines.',
  },
};

export const ExportModal: React.FC<ExportModalProps> = ({
  theme,
  graph,
  layout,
  showCrossLinks,
  showMnemonics,
  isOpen,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<ExportTab>('canvas');
  const [copied, setCopied] = useState(false);

  const output = useMemo(() => {
    if (!isOpen) return '';
    switch (activeTab) {
      case 'html':
        return exportToInteractiveHTML(graph, layout, theme);
      case 'canvas':
        return exportToObsidianCanvas(graph, layout);
      case 'mermaid':
        return exportToMermaid(graph);
      case 'markdown':
        return exportToMarkdown(graph);
      case 'svg':
        return exportToSVG(graph, layout, theme, { showCrossLinks, showMnemonics });
      case 'json':
        return exportToJSON(graph, layout);
    }
  }, [activeTab, graph, isOpen, layout, showCrossLinks, showMnemonics, theme]);

  if (!isOpen) return null;

  const rootName = (graph.nodes[graph.rootIds[0]]?.label || 'mapgraph')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const meta = EXPORT_META[activeTab];

  const triggerDownload = () => {
    const blob = new Blob([output], { type: meta.mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${rootName || 'mapgraph'}.${meta.ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadPng = () => {
    const svgStr = exportToSVG(graph, layout, theme, { showCrossLinks, showMnemonics });
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(layout.bounds.width * scale);
      canvas.height = Math.ceil(layout.bounds.height * scale);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${rootName || 'mapgraph'}.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const copyOutput = () => {
    navigator.clipboard?.writeText(output).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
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
          width: 'min(820px, 94vw)',
          maxHeight: '84vh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 14,
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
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
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileOutput size={17} style={{ color: '#22d3ee' }} />
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: theme.textPrimary }}>
              Deterministic Export Studio
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: theme.textMuted,
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Format Tabs */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            padding: '10px 18px',
            borderBottom: `1px solid ${theme.surfaceBorder}`,
            backgroundColor: theme.surfaceElevated,
          }}
        >
          {(Object.keys(EXPORT_META) as ExportTab[]).map((tabKey) => {
            const active = activeTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                style={{
                  padding: '6px 11px',
                  borderRadius: 8,
                  border: `1px solid ${active ? '#22d3ee' : theme.surfaceBorder}`,
                  backgroundColor: active ? 'rgba(34, 211, 238, 0.14)' : theme.surfaceBg,
                  color: active ? theme.textPrimary : theme.textSecondary,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {EXPORT_META[tabKey].label}
              </button>
            );
          })}
        </div>

        {/* Description & Actions */}
        <div
          style={{
            padding: '12px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            borderBottom: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <span style={{ fontSize: 12.5, color: theme.textSecondary }}>{meta.desc}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <button
              type="button"
              onClick={copyOutput}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 11px',
                borderRadius: 8,
                border: `1px solid ${theme.surfaceBorder}`,
                backgroundColor: theme.surfaceElevated,
                color: theme.textPrimary,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {copied ? <Check size={13} color="#34d399" /> : <Copy size={13} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            {activeTab === 'svg' && (
              <button
                type="button"
                onClick={downloadPng}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '6px 11px',
                  borderRadius: 8,
                  border: `1px solid ${theme.surfaceBorder}`,
                  backgroundColor: theme.surfaceElevated,
                  color: theme.textPrimary,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Download size={13} />
                <span>PNG (2x)</span>
              </button>
            )}
            <button
              type="button"
              onClick={triggerDownload}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 13px',
                borderRadius: 8,
                border: 'none',
                backgroundColor: '#06b6d4',
                color: '#042f2e',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Download size={13} />
              <span>Download .{meta.ext}</span>
            </button>
          </div>
        </div>

        {/* Code Preview */}
        <pre
          style={{
            margin: 0,
            padding: 16,
            flex: 1,
            overflow: 'auto',
            fontSize: 11.5,
            lineHeight: 1.5,
            color: theme.textSecondary,
            backgroundColor: theme.isDark ? '#090d14' : '#f4f4f0',
          }}
        >
          {output.slice(0, 18000)}
          {output.length > 18000 ? '\n\n... (preview truncated; full file included on Copy / Download)' : ''}
        </pre>
      </div>
    </div>
  );
};

