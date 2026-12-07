export interface RepoFileEntry {
  /** POSIX-style relative path from repo root, e.g. "src/parser/universalParser.ts" */
  path: string;
  /** UTF-8 file text for source/config files (optional for non-text files) */
  content?: string;
}

export type RepoAnalysisView = 'architecture' | 'codebase';

export interface RepoAnalysisResult {
  repoName: string;
  view: RepoAnalysisView;
  mapText: string;
  detectedStack: string[];
  fileCount: number;
  dependencyLinkCount: number;
  hubFiles: string[];
}

const IGNORED_DIRS = new Set([
  '.git',
  '.gradle',
  '.dart_tool',
  '.flutter-plugins',
  '.expo',
  '.angular',
  '.svelte-kit',
  '.parcel-cache',
  'node_modules',
  'dist',
  'dist-cli',
  'build',
  '.next',
  '.nuxt',
  'out',
  'target',
  '__pycache__',
  '.venv',
  'venv',
  'env',
  '.idea',
  '.vscode',
  'coverage',
  '.turbo',
  'bin',
  'obj',
  '.cache',
  'vendor',
  '.pytest_cache',
  'Pods',
]);

const IGNORED_FILES = new Set([
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lockb',
  '.ds_store',
  'thumbs.db',
  'desktop.ini',
]);

const IGNORED_EXTS = new Set([
  'bin',
  'lock',
  'stamp',
  'class',
  'o',
  'so',
  'dll',
  'exe',
  'lnk',
  'jks',
  'keystore',
  'apk',
  'aab',
  'pyc',
  'pyo',
  'woff',
  'woff2',
  'ttf',
  'eot',
  'ico',
  'zip',
  'tar',
  'gz',
  'log',
  'tsbuildinfo',
]);

const SOURCE_EXTS = new Set(['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'go', 'rs', 'cs']);

export function shouldIgnoreRepoPath(relPath: string): boolean {
  const parts = relPath.replace(/\\/g, '/').split('/').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (i < parts.length - 1 && IGNORED_DIRS.has(seg)) return true;
    if (i === parts.length - 1) {
      const lower = seg.toLowerCase();
      if (IGNORED_FILES.has(lower)) return true;
      const dotIdx = lower.lastIndexOf('.');
      if (dotIdx > 0 && IGNORED_EXTS.has(lower.slice(dotIdx + 1))) return true;
    }
  }
  return false;
}

function getExt(filePath: string): string {
  const base = filePath.split('/').pop() ?? '';
  const idx = base.lastIndexOf('.');
  return idx >= 0 ? base.slice(idx + 1).toLowerCase() : '';
}

function getBaseName(filePath: string): string {
  return filePath.split('/').pop() ?? filePath;
}

function detectTechStack(files: RepoFileEntry[]): string[] {
  const stack = new Set<string>();
  const pathSet = new Set(files.map((f) => f.path.toLowerCase()));

  if (pathSet.has('tsconfig.json')) stack.add('TypeScript');
  if (pathSet.has('dockerfile') || [...pathSet].some((p) => p.includes('docker-compose'))) {
    stack.add('Docker');
  }
  if ([...pathSet].some((p) => p.startsWith('.github/workflows/'))) stack.add('GitHub Actions');
  if ([...pathSet].some((p) => p.endsWith('.py'))) stack.add('Python');
  if (pathSet.has('go.mod')) stack.add('Go');
  if (pathSet.has('cargo.toml')) stack.add('Rust');

  const pkgFile = files.find((f) => f.path.toLowerCase() === 'package.json');
  if (pkgFile?.content) {
    try {
      const pkg = JSON.parse(pkgFile.content) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
      if (deps.react) stack.add('React');
      if (deps.next) stack.add('Next.js');
      if (deps.vite) stack.add('Vite');
      if (deps.vue) stack.add('Vue');
      if (deps.express) stack.add('Express');
      if (deps.fastify) stack.add('Fastify');
      if (deps.tailwindcss) stack.add('Tailwind');
      if (deps.prisma || deps['@prisma/client']) stack.add('Prisma');
      if (deps['@supabase/supabase-js']) stack.add('Supabase');
      if (deps.vitest) stack.add('Vitest');
      if (deps.jest) stack.add('Jest');
    } catch {
      // ignore invalid JSON
    }
  }

  const reqFile = files.find((f) =>
    ['requirements.txt', 'pyproject.toml'].includes(f.path.toLowerCase())
  );
  if (reqFile?.content) {
    const txt = reqFile.content.toLowerCase();
    if (txt.includes('fastapi')) stack.add('FastAPI');
    if (txt.includes('django')) stack.add('Django');
    if (txt.includes('flask')) stack.add('Flask');
    if (txt.includes('pytest')) stack.add('pytest');
  }

  return [...stack].slice(0, 6);
}

function extractExportedSymbols(content: string, ext: string): string[] {
  const symbols: string[] = [];
  if (['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs'].includes(ext)) {
    const re = /^\s*export\s+(?:async\s+)?(?:function|class|const|interface|type)\s+([A-Za-z0-9_]+)/gm;
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null && symbols.length < 3) {
      if (m[1] !== 'default') symbols.push(m[1]);
    }
  } else if (ext === 'py') {
    const re = /^(?:def|class)\s+([A-Za-z_][A-Za-z0-9_]*)/gm;
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null && symbols.length < 3) {
      if (!m[1].startsWith('_')) symbols.push(m[1]);
    }
  }
  return symbols;
}

function resolveImportPath(
  fromFile: string,
  specifier: string,
  allFileSet: Set<string>
): string | null {
  if (!specifier.startsWith('.')) return null;
  const fromDir = fromFile.split('/').slice(0, -1);
  const segs = specifier.split('/');
  const resolved = [...fromDir];

  for (const s of segs) {
    if (s === '.' || s === '') continue;
    if (s === '..') resolved.pop();
    else resolved.push(s);
  }

  const base = resolved.join('/');
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.mjs`,
    `${base}.py`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
    `${base}/index.js`,
    `${base}/__init__.py`,
  ];

  for (const c of candidates) {
    if (allFileSet.has(c)) return c;
  }
  return null;
}

function extractImports(
  filePath: string,
  content: string,
  ext: string,
  allFileSet: Set<string>
): string[] {
  const targets = new Set<string>();

  if (['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs'].includes(ext)) {
    const importRe = /(?:import\s+(?:[\s\S]*?\s+from\s+)?|require\s*\()\s*['"]([^'"]+)['"]/g;
    let m: RegExpExecArray | null;
    while ((m = importRe.exec(content)) !== null) {
      const target = resolveImportPath(filePath, m[1], allFileSet);
      if (target && target !== filePath) targets.add(target);
    }
  } else if (ext === 'py') {
    const pyRelRe = /^\s*from\s+(\.+[A-Za-z0-9_.]*)\s+import/gm;
    let m: RegExpExecArray | null;
    while ((m = pyRelRe.exec(content)) !== null) {
      const dotsMatch = m[1].match(/^(\.+)(.*)$/);
      if (!dotsMatch) continue;
      const up = dotsMatch[1].length - 1;
      const mod = dotsMatch[2].replace(/\./g, '/');
      const dirParts = filePath.split('/').slice(0, -1 - up);
      const rel = [...dirParts, mod].filter(Boolean).join('/');
      if (allFileSet.has(`${rel}.py`)) targets.add(`${rel}.py`);
      else if (allFileSet.has(`${rel}/__init__.py`)) targets.add(`${rel}/__init__.py`);
    }
  }

  return [...targets];
}

type ArchLayer = 'entrypoints' | 'ui' | 'core' | 'data' | 'tests';

function classifyLayer(filePath: string): ArchLayer {
  const lower = filePath.toLowerCase();
  const base = getBaseName(lower);

  if (
    lower.includes('/tests/') ||
    lower.startsWith('tests/') ||
    lower.includes('__tests__') ||
    /\.test\.|\.spec\./.test(base) ||
    lower.startsWith('.github/')
  ) {
    return 'tests';
  }

  if (
    base === 'main.tsx' ||
    base === 'main.ts' ||
    base === 'cli.ts' ||
    base === 'server.ts' ||
    base === 'server.py' ||
    base === 'dockerfile' ||
    base.startsWith('docker-compose') ||
    lower.startsWith('launcher/') ||
    lower.startsWith('scripts/') ||
    base === 'index.html'
  ) {
    return 'entrypoints';
  }

  if (
    lower.includes('components/') ||
    lower.includes('pages/') ||
    lower.includes('views/') ||
    lower.includes('screens/') ||
    lower.includes('layouts/') ||
    base === 'app.tsx' ||
    base === 'app.jsx' ||
    base.endsWith('.css') ||
    base.endsWith('.scss')
  ) {
    return 'ui';
  }

  if (
    lower.includes('data/') ||
    lower.includes('models/') ||
    lower.includes('schemas/') ||
    lower.includes('themes/') ||
    lower.includes('types/') ||
    lower.includes('config/') ||
    lower.includes('migrations/') ||
    base === 'package.json' ||
    base.startsWith('tsconfig') ||
    base.startsWith('vite.config') ||
    base.endsWith('.sql') ||
    base.endsWith('.json') ||
    base.endsWith('.md')
  ) {
    return 'data';
  }

  return 'core';
}

interface AnalyzedFile {
  path: string;
  base: string;
  ext: string;
  symbols: string[];
  imports: string[];
  inDegree: number;
  layer: ArchLayer;
}

interface DirNode {
  dirs: Map<string, DirNode>;
  files: AnalyzedFile[];
}

export function analyzeRepoFiles(
  repoName: string,
  rawFiles: RepoFileEntry[],
  view: RepoAnalysisView = 'architecture'
): RepoAnalysisResult {
  const cleanFiles = rawFiles
    .map((f) => ({ ...f, path: f.path.replace(/\\/g, '/').replace(/^\/+/, '') }))
    .filter((f) => f.path && !shouldIgnoreRepoPath(f.path))
    .sort((a, b) => a.path.localeCompare(b.path));

  const allFileSet = new Set(cleanFiles.map((f) => f.path));
  const detectedStack = detectTechStack(cleanFiles);

  const analyzedMap = new Map<string, AnalyzedFile>();
  for (const f of cleanFiles) {
    const ext = getExt(f.path);
    const content = f.content ?? '';
    const isSource = SOURCE_EXTS.has(ext) && content.length > 0;
    const symbols = isSource ? extractExportedSymbols(content, ext) : [];
    const imports = isSource ? extractImports(f.path, content, ext, allFileSet) : [];
    analyzedMap.set(f.path, {
      path: f.path,
      base: getBaseName(f.path),
      ext,
      symbols,
      imports,
      inDegree: 0,
      layer: classifyLayer(f.path),
    });
  }

  for (const info of analyzedMap.values()) {
    for (const target of info.imports) {
      const targetInfo = analyzedMap.get(target);
      if (targetInfo) targetInfo.inDegree++;
    }
  }

  // Unique label lookup: if two files share a basename, qualify with parent dir
  const baseCounts = new Map<string, number>();
  for (const info of analyzedMap.values()) {
    baseCounts.set(info.base, (baseCounts.get(info.base) ?? 0) + 1);
  }
  const nodeLabelFor = (filePath: string): string => {
    const parts = filePath.split('/');
    const base = parts[parts.length - 1];
    if ((baseCounts.get(base) ?? 0) <= 1 || parts.length === 1) return base;
    return `${parts[parts.length - 2]}/${base}`;
  };

  const hubFiles: string[] = [];
  let dependencyLinkCount = 0;

  const formatFileLine = (info: AnalyzedFile): string => {
    const label = nodeLabelFor(info.path);
    const badges: string[] = [];
    if (info.inDegree >= 3) {
      badges.push('[hub]');
      hubFiles.push(info.path);
    } else if (info.layer === 'entrypoints') {
      badges.push('[entry]');
    }

    const noteParts: string[] = [];
    if (info.symbols.length > 0) {
      noteParts.push(info.symbols.join(', '));
    }
    if (info.inDegree > 0 || info.imports.length > 0) {
      noteParts.push(`in:${info.inDegree} out:${info.imports.length}`);
    }

    const rankedImports = [...info.imports]
      .sort((a, b) => (analyzedMap.get(b)?.inDegree ?? 0) - (analyzedMap.get(a)?.inDegree ?? 0))
      .slice(0, 1);

    let linkSuffix = '';
    if (rankedImports.length > 0) {
      dependencyLinkCount++;
      // Keep clean link label before -> so parser labels the edge "uses" instead of "in:0 out:1"
      linkSuffix = `uses -> ${nodeLabelFor(rankedImports[0])}`;
    }

    const badgeStr = badges.length > 0 ? ` ${badges.join(' ')}` : '';
    const noteText = noteParts.join(' · ');
    const combinedNote =
      noteText && linkSuffix ? `${noteText} · ${linkSuffix}` : noteText || linkSuffix;
    const noteStr = combinedNote ? ` :: ${combinedNote}` : '';

    return `${label}${badgeStr}${noteStr}`;
  };

  // Helper to emit a real nested folder trie (merging empty single-child directory chains cleanly)
  const emitNestedTrie = (items: AnalyzedFile[], baseIndent: number, lines: string[]) => {
    const rootTree: DirNode = { dirs: new Map(), files: [] };
    for (const info of items) {
      const parts = info.path.split('/');
      let curr = rootTree;
      for (let i = 0; i < parts.length - 1; i++) {
        const d = parts[i];
        if (!curr.dirs.has(d)) curr.dirs.set(d, { dirs: new Map(), files: [] });
        curr = curr.dirs.get(d)!;
      }
      curr.files.push(info);
    }

    const walkTree = (node: DirNode, indent: number) => {
      const pad = '  '.repeat(indent);
      for (const [dirName, rawChild] of [...node.dirs.entries()].sort((a, b) =>
        a[0].localeCompare(b[0])
      )) {
        // Compress single-child folder chains (e.g. a/b/c/) to avoid unnecessary vertical bloat
        let mergedName = dirName;
        let child = rawChild;
        while (child.files.length === 0 && child.dirs.size === 1) {
          const nextEntry = [...child.dirs.entries()][0];
          mergedName = `${mergedName}/${nextEntry[0]}`;
          child = nextEntry[1];
        }
        lines.push(`${pad}${mergedName}/`);
        walkTree(child, indent + 1);
      }
      for (const fileInfo of node.files.slice(0, 120)) {
        lines.push(`${pad}${formatFileLine(fileInfo)}`);
      }
    };

    walkTree(rootTree, baseIndent);
  };

  const stackTag = detectedStack.length > 0 ? detectedStack.join(' · ') : 'Local Repository';
  const lines: string[] = [];

  if (view === 'architecture') {
    lines.push(`${repoName}/ (${stackTag} · ${cleanFiles.length} files)`);

    const layerDefs: Array<{ key: ArchLayer; title: string; color: string }> = [
      { key: 'entrypoints', title: '01_Entrypoints_&_Runtime/', color: '!cyan' },
      { key: 'ui', title: '02_UI_&_Presentation/', color: '!violet' },
      { key: 'core', title: '03_Core_Logic_&_Engines/', color: '!emerald' },
      { key: 'data', title: '04_Data_Types_&_Config/', color: '!amber' },
      { key: 'tests', title: '05_Tests_&_Automation/', color: '!rose' },
    ];

    for (const layer of layerDefs) {
      const items = [...analyzedMap.values()].filter((f) => f.layer === layer.key);
      if (items.length === 0) continue;

      lines.push(`  ${layer.title} ${layer.color}`);
      if (items.length > 8) {
        emitNestedTrie(items, 2, lines);
      } else {
        for (const item of items) {
          lines.push(`    ${formatFileLine(item)}`);
        }
      }
    }
  } else {
    lines.push(`${repoName}/ (${stackTag} · ${cleanFiles.length} files)`);
    emitNestedTrie([...analyzedMap.values()], 1, lines);
  }

  return {
    repoName,
    view,
    mapText: lines.join('\n'),
    detectedStack,
    fileCount: cleanFiles.length,
    dependencyLinkCount,
    hubFiles,
  };
}
