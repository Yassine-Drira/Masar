import { PaletteColorKey, ThemeId } from '../types/graph';

export interface BranchColorTokens {
  accent: string;
  softBg: string;
  border: string;
  text: string;
  glow: string;
  edge: string;
}

export interface StudioTheme {
  id: ThemeId;
  name: string;
  isDark: boolean;
  canvasBg: string;
  canvasGrid: string;
  surfaceBg: string;
  surfaceElevated: string;
  surfaceBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  rootBg: string;
  rootBorder: string;
  rootText: string;
  branches: Record<PaletteColorKey, BranchColorTokens>;
}

const DARK_BRANCHES: Record<PaletteColorKey, BranchColorTokens> = {
  cyan: {
    accent: '#22d3ee',
    softBg: 'rgba(34, 211, 238, 0.11)',
    border: 'rgba(34, 211, 238, 0.42)',
    text: '#cffafe',
    glow: 'rgba(34, 211, 238, 0.25)',
    edge: '#06b6d4',
  },
  violet: {
    accent: '#a78bfa',
    softBg: 'rgba(167, 139, 250, 0.12)',
    border: 'rgba(167, 139, 250, 0.44)',
    text: '#ede9fe',
    glow: 'rgba(167, 139, 250, 0.26)',
    edge: '#8b5cf6',
  },
  rose: {
    accent: '#fb7185',
    softBg: 'rgba(251, 113, 133, 0.12)',
    border: 'rgba(251, 113, 133, 0.44)',
    text: '#ffe4e6',
    glow: 'rgba(251, 113, 133, 0.24)',
    edge: '#f43f5e',
  },
  emerald: {
    accent: '#34d399',
    softBg: 'rgba(52, 211, 153, 0.11)',
    border: 'rgba(52, 211, 153, 0.42)',
    text: '#d1fae5',
    glow: 'rgba(52, 211, 153, 0.24)',
    edge: '#10b981',
  },
  amber: {
    accent: '#fbbf24',
    softBg: 'rgba(251, 191, 36, 0.12)',
    border: 'rgba(251, 191, 36, 0.44)',
    text: '#fef3c7',
    glow: 'rgba(251, 191, 36, 0.24)',
    edge: '#f59e0b',
  },
  indigo: {
    accent: '#818cf8',
    softBg: 'rgba(129, 140, 248, 0.12)',
    border: 'rgba(129, 140, 248, 0.44)',
    text: '#e0e7ff',
    glow: 'rgba(129, 140, 248, 0.24)',
    edge: '#6366f1',
  },
  teal: {
    accent: '#2dd4bf',
    softBg: 'rgba(45, 212, 191, 0.11)',
    border: 'rgba(45, 212, 191, 0.42)',
    text: '#ccfbf1',
    glow: 'rgba(45, 212, 191, 0.24)',
    edge: '#14b8a6',
  },
  orange: {
    accent: '#fb923c',
    softBg: 'rgba(251, 146, 60, 0.12)',
    border: 'rgba(251, 146, 60, 0.44)',
    text: '#ffedd5',
    glow: 'rgba(251, 146, 60, 0.24)',
    edge: '#f97316',
  },
};

const LIGHT_BRANCHES: Record<PaletteColorKey, BranchColorTokens> = {
  cyan: {
    accent: '#0891b2',
    softBg: '#ecfeff',
    border: '#67e8f9',
    text: '#164e63',
    glow: 'rgba(8, 145, 178, 0.15)',
    edge: '#06b6d4',
  },
  violet: {
    accent: '#7c3aed',
    softBg: '#f5f3ff',
    border: '#c4b5fd',
    text: '#4c1d95',
    glow: 'rgba(124, 58, 237, 0.15)',
    edge: '#8b5cf6',
  },
  rose: {
    accent: '#e11d48',
    softBg: '#fff1f2',
    border: '#fda4af',
    text: '#881337',
    glow: 'rgba(225, 29, 72, 0.14)',
    edge: '#f43f5e',
  },
  emerald: {
    accent: '#059669',
    softBg: '#ecfdf5',
    border: '#6ee7b7',
    text: '#064e3b',
    glow: 'rgba(5, 150, 105, 0.14)',
    edge: '#10b981',
  },
  amber: {
    accent: '#d97706',
    softBg: '#fffbeb',
    border: '#fcd34d',
    text: '#78350f',
    glow: 'rgba(217, 119, 6, 0.14)',
    edge: '#f59e0b',
  },
  indigo: {
    accent: '#4f46e5',
    softBg: '#eef2ff',
    border: '#a5b4fc',
    text: '#312e81',
    glow: 'rgba(79, 70, 229, 0.14)',
    edge: '#6366f1',
  },
  teal: {
    accent: '#0d9488',
    softBg: '#f0fdfa',
    border: '#5eead4',
    text: '#134e4a',
    glow: 'rgba(13, 148, 136, 0.14)',
    edge: '#14b8a6',
  },
  orange: {
    accent: '#ea580c',
    softBg: '#fff7ed',
    border: '#fdba74',
    text: '#7c2d12',
    glow: 'rgba(234, 88, 12, 0.14)',
    edge: '#f97316',
  },
};

export const THEMES: Record<ThemeId, StudioTheme> = {
  'obsidian-night': {
    id: 'obsidian-night',
    name: 'Obsidian Night',
    isDark: true,
    canvasBg: '#0b0f17',
    canvasGrid: 'rgba(148, 163, 184, 0.08)',
    surfaceBg: '#111827',
    surfaceElevated: '#1a2234',
    surfaceBorder: 'rgba(148, 163, 184, 0.16)',
    textPrimary: '#f1f5f9',
    textSecondary: '#cbd5e1',
    textMuted: '#64748b',
    rootBg: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
    rootBorder: '#38bdf8',
    rootText: '#f8fafc',
    branches: DARK_BRANCHES,
  },
  'notion-paper': {
    id: 'notion-paper',
    name: 'Notion Paper',
    isDark: false,
    canvasBg: '#f8f7f4',
    canvasGrid: 'rgba(55, 53, 47, 0.07)',
    surfaceBg: '#ffffff',
    surfaceElevated: '#f3f2ee',
    surfaceBorder: 'rgba(55, 53, 47, 0.12)',
    textPrimary: '#1f2328',
    textSecondary: '#4b5563',
    textMuted: '#8c959f',
    rootBg: 'linear-gradient(135deg, #1f2328 0%, #374151 100%)',
    rootBorder: '#1f2328',
    rootText: '#ffffff',
    branches: LIGHT_BRANCHES,
  },
  'nordic-frost': {
    id: 'nordic-frost',
    name: 'Nordic Slate',
    isDark: true,
    canvasBg: '#0f172a',
    canvasGrid: 'rgba(148, 163, 184, 0.09)',
    surfaceBg: '#162033',
    surfaceElevated: '#1e293b',
    surfaceBorder: 'rgba(148, 163, 184, 0.2)',
    textPrimary: '#f8fafc',
    textSecondary: '#cbd5e1',
    textMuted: '#94a3b8',
    rootBg: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)',
    rootBorder: '#818cf8',
    rootText: '#ffffff',
    branches: DARK_BRANCHES,
  },
  'cyber-prism': {
    id: 'cyber-prism',
    name: 'Cyber Prism',
    isDark: true,
    canvasBg: '#05070c',
    canvasGrid: 'rgba(56, 189, 248, 0.08)',
    surfaceBg: '#0c101b',
    surfaceElevated: '#13192b',
    surfaceBorder: 'rgba(56, 189, 248, 0.2)',
    textPrimary: '#f8fafc',
    textSecondary: '#cbd5e1',
    textMuted: '#64748b',
    rootBg: 'linear-gradient(135deg, #090d16 0%, #172554 100%)',
    rootBorder: '#22d3ee',
    rootText: '#f0f9ff',
    branches: DARK_BRANCHES,
  },
};

