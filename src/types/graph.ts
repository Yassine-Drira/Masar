export type NodeKind = 'root' | 'folder' | 'file' | 'topic' | 'task' | 'link';

export type InputFormat = 'auto' | 'ascii-tree' | 'indented' | 'markdown';

export type PaletteColorKey =
  | 'cyan'
  | 'violet'
  | 'rose'
  | 'emerald'
  | 'amber'
  | 'indigo'
  | 'teal'
  | 'orange';

export interface MapNode {
  id: string;
  label: string;
  rawLabel: string;
  kind: NodeKind;
  extension?: string;
  note?: string;
  tags: string[];
  badges: string[];
  colorOverride?: PaletteColorKey;
  branchColor: PaletteColorKey;
  depth: number;
  order: number;
  mnemonicIndex: string;
  parentId: string | null;
  childrenIds: string[];
  path: string[];
  lineNumber: number;
  checked?: boolean;
}

export interface CrossLink {
  id: string;
  sourceId: string;
  targetId: string;
  label: string;
}

export interface UnresolvedLink {
  sourceId: string;
  targetQuery: string;
  label: string;
}

export interface ParseDiagnostic {
  line: number;
  message: string;
  severity: 'info' | 'warning';
}

export interface MapStats {
  totalNodes: number;
  maxDepth: number;
  folderCount: number;
  fileCount: number;
  topicCount: number;
  crossLinkCount: number;
}

export interface MapGraph {
  rootIds: string[];
  nodes: Record<string, MapNode>;
  orderedNodeIds: string[];
  subtreeCounts: Record<string, number>;
  crossLinks: CrossLink[];
  unresolvedLinks: UnresolvedLink[];
  detectedFormat: Exclude<InputFormat, 'auto'>;
  stats: MapStats;
  diagnostics: ParseDiagnostic[];
}

export type LayoutMode = 'mindmap' | 'radial' | 'hierarchy' | 'galaxy';

export type ThemeId = 'obsidian-night' | 'notion-paper' | 'nordic-frost' | 'cyber-prism';

export interface PositionedNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number; // For radial layout
  side?: 'left' | 'right' | 'center';
}

export interface LayoutEdge {
  id: string;
  sourceId: string;
  targetId: string;
  colorKey: PaletteColorKey;
  pathD: string;
  isCrossLink?: boolean;
  isBusSpine?: boolean;
  label?: string;
  labelX?: number;
  labelY?: number;
}

export interface InstalledApp {
  id: string;
  name: string;
  kind: 'ide' | 'notes' | 'terminal' | 'system' | 'custom';
  bin: string;
  isCustom?: boolean;
}

export interface OpenWithPreferences {
  preferredAppId: string;
  openTargetScope: 'context' | 'root';
  customApps: InstalledApp[];
}

export interface GraphLayout {
  mode: LayoutMode;
  nodes: Record<string, PositionedNode>;
  edges: LayoutEdge[];
  crossEdges: LayoutEdge[];
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
}

