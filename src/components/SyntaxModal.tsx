import React, { useState } from 'react';
import { BookOpen, Check, Copy, Download, Sparkles, X } from 'lucide-react';
import { StudioTheme } from '../themes/palettes';

interface SyntaxModalProps {
  theme: StudioTheme;
  isOpen: boolean;
  onClose: () => void;
}

const MAP_GRAPH_SKILL_PROMPT = `---
name: map-graph
description: >-
  Transform any raw text, notes, codebase tree, documentation, or conversation
  context into valid, deterministic MapGraph Studio input syntax.
---

# Map Graph Skill — Universal Input Transformer

Convert the user's raw text or context into **valid, deterministic MapGraph Studio syntax**.

## 1. Pick One Format (Never Mix Formats)
- **ASCII Tree** (\`├──\`, \`└──\`, \`│\`): best for folder trees, codebases, inventories.
- **Markdown** (\`#\`, \`##\`, \`-\`, \`- [x]\`): best for study notes, docs, Obsidian/Notion outlines.
- **Indented DSL** (2-space indent): best for roadmaps, concept maps, memorization breakdowns.

## 2. Deterministic Syntax Rules
1. **Single Root Anchor**: Start with one Depth-0 root (\`Project/\` or \`# Title\`).
2. **Chunk for Memorization**: Group Depth-1 into 3–7 clear pillars (auto-colored \`cyan\`, \`violet\`, \`rose\`, \`emerald\`, \`amber\`, \`indigo\`, \`teal\`, \`orange\`).
3. **Concise Labels**: Keep node titles short (2–5 words); move details into inline notes.
4. **Universal Metadata Tokens**:
   - \` :: note\` or \` # note\` — inline subtitle under the node card (use \`::\` in Markdown).
   - \`-> TargetLabel\` or \`[[TargetLabel]]\` — semantic dashed cross-link arrow to a matching node label.
   - \`name/\` — marks a folder; \`file.ext\` — marks a typed file.
   - \`- [ ]\` / \`- [x]\` — task checklist item.
   - \`@tag\` — searchable tag; \`[badge]\` — pill badge.
   - \`!cyan | !violet | !rose | !emerald | !amber | !indigo | !teal | !orange\` — deterministic branch color.
5. **Clean Depth Steps**: Increase indentation by exactly +1 per child level. Never start a comment line with \`#\` in ASCII/Indented mode.

## 3. Output Format
Return ONLY the formatted MapGraph text inside a single fenced code block ready to paste into MapGraph Studio.`;

export const SyntaxModal: React.FC<SyntaxModalProps> = ({ theme, isOpen, onClose }) => {
  const [tab, setTab] = useState<'syntax' | 'skill'>('syntax');
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const boxStyle: React.CSSProperties = {
    backgroundColor: theme.surfaceElevated,
    border: `1px solid ${theme.surfaceBorder}`,
    borderRadius: 10,
    padding: 12,
    fontSize: 12,
    color: theme.textSecondary,
    lineHeight: 1.55,
  };

  const copySkill = () => {
    navigator.clipboard?.writeText(MAP_GRAPH_SKILL_PROMPT).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };

  const downloadSkill = () => {
    const blob = new Blob([MAP_GRAPH_SKILL_PROMPT + '\n'], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'SKILL.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        backgroundColor: 'rgba(0, 0, 0, 0.56)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(780px, 94vw)',
          maxHeight: '85vh',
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
            padding: '13px 18px',
            borderBottom: `1px solid ${theme.surfaceBorder}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BookOpen size={17} style={{ color: '#38bdf8' }} />
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: theme.textPrimary }}>
              Syntax &amp; AI Map Graph Skill
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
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
                onClick={() => setTab('syntax')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 600,
                  backgroundColor: tab === 'syntax' ? theme.surfaceBg : 'transparent',
                  color: tab === 'syntax' ? theme.textPrimary : theme.textMuted,
                }}
              >
                <BookOpen size={12} />
                <span>UMAP Syntax</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('skill')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 600,
                  backgroundColor: tab === 'skill' ? theme.surfaceBg : 'transparent',
                  color: tab === 'skill' ? '#38bdf8' : theme.textMuted,
                }}
              >
                <Sparkles size={12} />
                <span>AI Skill (map-graph)</span>
              </button>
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
        </div>

        {/* Body */}
        {tab === 'syntax' ? (
          <div style={{ padding: 18, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={{ margin: 0, fontSize: 13, color: theme.textSecondary, lineHeight: 1.55 }}>
              MapGraph Studio deterministically compiles any structured text into identical node IDs,
              mnemonic indices, branch colors, and layout coordinates every single time.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div style={boxStyle}>
                <strong style={{ color: theme.textPrimary }}>1. ASCII / Box-Drawing Trees</strong>
                <pre style={{ margin: '8px 0 0', fontSize: 11.5, overflowX: 'auto' }}>
{`Desktop/
├── 01_Development/
│   ├── core-engine/     # Main repo
│   └── worktree/        # Git -> core-engine
└── 02_Academic/`}
                </pre>
              </div>

              <div style={boxStyle}>
                <strong style={{ color: theme.textPrimary }}>2. Markdown (Obsidian &amp; Notion)</strong>
                <pre style={{ margin: '8px 0 0', fontSize: 11.5, overflowX: 'auto' }}>
{`# Knowledge Vault
## Backend !cyan @core
- API Gateway [v2] :: Routes traffic
  - [x] Rate Limiting [[Auth]]
- Auth :: JWT + OAuth2`}
                </pre>
              </div>
            </div>

            <div style={boxStyle}>
              <strong style={{ color: theme.textPrimary }}>3. Universal Metadata Tokens (work in all formats)</strong>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '140px 1fr',
                  gap: '6px 12px',
                  marginTop: 8,
                  fontSize: 12,
                }}
              >
                <code># note / :: note</code>
                <span>Attaches an inline subtitle/description under the node card.</span>
                <code>-&gt; Target</code>
                <span>Draws a dashed semantic cross-link arrow to the matching node (e.g. <code># Git worktree -&gt; core-engine</code>).</span>
                <code>[[WikiLink]]</code>
                <span>Obsidian-style cross-link resolved deterministically by label or path suffix.</span>
                <code>@tag</code>
                <span>Adds searchable tags to the node inspector.</span>
                <code>[badge]</code>
                <span>Renders a high-contrast pill badge on the node card.</span>
                <code>!color</code>
                <span>Overrides branch color: <code>!cyan !violet !rose !emerald !amber !indigo !teal !orange</code>.</span>
                <code>name/</code>
                <span>Trailing slash classifies the node as a folder; <code>.ext</code> classifies as a typed file.</span>
              </div>
            </div>
          </div>
        ) : (
          <div style={{ padding: 18, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: 12.5, color: theme.textSecondary, lineHeight: 1.45 }}>
                Copy this skill prompt into any AI assistant (or use your installed{' '}
                <code>map-graph</code> skill) to convert raw notes, codebases, or docs into MapGraph
                Studio syntax.
              </span>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={copySkill}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '6px 12px',
                    borderRadius: 8,
                    border: 'none',
                    backgroundColor: '#06b6d4',
                    color: '#042f2e',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copied ? 'Copied Prompt' : 'Copy AI Skill Prompt'}</span>
                </button>
                <button
                  type="button"
                  onClick={downloadSkill}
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
                  <span>SKILL.md</span>
                </button>
              </div>
            </div>

            <pre
              style={{
                margin: 0,
                padding: 14,
                borderRadius: 10,
                backgroundColor: theme.isDark ? '#090d14' : '#f4f4f0',
                border: `1px solid ${theme.surfaceBorder}`,
                fontSize: 11.8,
                lineHeight: 1.55,
                color: theme.textSecondary,
                overflow: 'auto',
                whiteSpace: 'pre-wrap',
              }}
            >
              {MAP_GRAPH_SKILL_PROMPT}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
