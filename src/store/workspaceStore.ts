import { PRESETS } from '../data/presets';
import { fnv1aHash } from '../parser/universalParser';
import { InputFormat, LayoutMode, OpenWithPreferences, ThemeId } from '../types/graph';

export interface SavedMindmap {
  id: string;
  title: string;
  text: string;
  format: InputFormat;
  layoutMode: LayoutMode;
  themeId: ThemeId;
  rootPath?: string;
  pinned?: boolean;
  fileDrafts?: Record<string, string>;
  fileAssets?: Record<string, string>;
  updatedAt: number;
  createdAt: number;
}

export interface WorkspaceLibraryState {
  activeMapId: string;
  maps: SavedMindmap[];
}

const LIBRARY_STORAGE_KEY = 'masar_studio_library_v1';
const PREV_LIBRARY_STORAGE_KEY = 'mapgraph_studio_library_v2';
const LEGACY_STORAGE_KEY = 'mapgraph_studio_workspace_v1';
const OPEN_WITH_PREFS_KEY = 'masar_open_with_prefs_v1';

export const DEFAULT_OPEN_WITH_PREFERENCES: OpenWithPreferences = {
  preferredAppId: '',
  openTargetScope: 'context',
  customApps: [],
};

export function loadOpenWithPreferences(): OpenWithPreferences {
  try {
    const raw = localStorage.getItem(OPEN_WITH_PREFS_KEY);
    if (!raw) return DEFAULT_OPEN_WITH_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<OpenWithPreferences>;
    const customApps = Array.isArray(parsed.customApps)
      ? parsed.customApps.filter(
          (a) =>
            a &&
            typeof a.id === 'string' &&
            typeof a.name === 'string' &&
            typeof a.bin === 'string' &&
            a.bin.trim().length > 0
        )
      : [];
    return {
      preferredAppId: typeof parsed.preferredAppId === 'string' ? parsed.preferredAppId : '',
      openTargetScope: parsed.openTargetScope === 'root' ? 'root' : 'context',
      customApps: customApps.map((a) => ({ ...a, kind: 'custom', isCustom: true })),
    };
  } catch {
    return DEFAULT_OPEN_WITH_PREFERENCES;
  }
}

export function saveOpenWithPreferences(prefs: OpenWithPreferences): void {
  try {
    localStorage.setItem(OPEN_WITH_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function createMindmapRecord(params: {
  title: string;
  text: string;
  format?: InputFormat;
  layoutMode?: LayoutMode;
  themeId?: ThemeId;
  rootPath?: string;
  pinned?: boolean;
}): SavedMindmap {
  const now = Date.now();
  return {
    id: `map_${fnv1aHash(`${params.title}:${now}:${Math.random()}`)}`,
    title: params.title.trim() || 'Untitled Mindmap',
    text: params.text,
    format: params.format ?? 'auto',
    layoutMode: params.layoutMode ?? 'mindmap',
    themeId: params.themeId ?? 'obsidian-night',
    rootPath: params.rootPath,
    pinned: params.pinned ?? false,
    createdAt: now,
    updatedAt: now,
  };
}

export function getDefaultLibrary(): WorkspaceLibraryState {
  const now = Date.now();
  const initialMaps: SavedMindmap[] = PRESETS.map((p, idx) => ({
    id: `preset_${p.id}`,
    title: p.name,
    text: p.content,
    format: p.format,
    layoutMode: 'mindmap',
    themeId: 'obsidian-night',
    pinned: idx === 0,
    createdAt: now - (PRESETS.length - idx) * 1000,
    updatedAt: now - (PRESETS.length - idx) * 1000,
  }));

  return {
    activeMapId: initialMaps[0].id,
    maps: initialMaps,
  };
}

export function loadWorkspaceLibrary(): WorkspaceLibraryState {
  try {
    const raw =
      localStorage.getItem(LIBRARY_STORAGE_KEY) || localStorage.getItem(PREV_LIBRARY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspaceLibraryState>;
      if (Array.isArray(parsed.maps) && parsed.maps.length > 0) {
        const activeValid = parsed.maps.some((m) => m.id === parsed.activeMapId);
        return {
          activeMapId: activeValid && parsed.activeMapId ? parsed.activeMapId : parsed.maps[0].id,
          maps: parsed.maps,
        };
      }
    }

    // Migrate legacy v1 single-map storage seamlessly
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    const base = getDefaultLibrary();
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as {
        text?: string;
        format?: InputFormat;
        layoutMode?: LayoutMode;
        themeId?: ThemeId;
      };
      if (typeof legacy.text === 'string' && legacy.text.trim()) {
        const migrated = createMindmapRecord({
          title: 'My Workspace Map',
          text: legacy.text,
          format: legacy.format ?? 'auto',
          layoutMode: legacy.layoutMode ?? 'mindmap',
          themeId: legacy.themeId ?? 'obsidian-night',
          pinned: true,
        });
        return {
          activeMapId: migrated.id,
          maps: [migrated, ...base.maps],
        };
      }
    }
    return base;
  } catch {
    return getDefaultLibrary();
  }
}

export function saveWorkspaceLibrary(state: WorkspaceLibraryState): void {
  try {
    localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}
