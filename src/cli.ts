import fs from 'node:fs';
import path from 'node:path';
import {
  analyzeRepoFiles,
  RepoAnalysisView,
  RepoFileEntry,
  shouldIgnoreRepoPath,
} from './analyzer/repoAnalyzer';
import {
  exportToInteractiveHTML,
  exportToJSON,
  exportToMarkdown,
  exportToMermaid,
  exportToObsidianCanvas,
  exportToSVG,
} from './exporters/exporters';
import { computeGraphLayout } from './layout/deterministicLayout';
import { parseTextToGraph } from './parser/universalParser';
import { THEMES } from './themes/palettes';
import { InputFormat, LayoutMode, ThemeId } from './types/graph';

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

function scanRepoDir(repoDir: string, maxFiles = 400): RepoFileEntry[] {
  const resolved = path.resolve(repoDir);
  const entries: RepoFileEntry[] = [];

  function walk(dir: string) {
    if (entries.length >= maxFiles) return;
    const list = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    for (const item of list) {
      if (entries.length >= maxFiles) break;
      const full = path.join(dir, item.name);
      const rel = path.relative(resolved, full).replace(/\\/g, '/');
      if (shouldIgnoreRepoPath(rel)) continue;
      if (item.isDirectory()) {
        walk(full);
      } else if (item.isFile()) {
        const ext = path.extname(item.name).slice(1).toLowerCase();
        let content: string | undefined;
        if (TEXT_EXTS.has(ext) || item.name.toLowerCase() === 'dockerfile') {
          try {
            if (fs.statSync(full).size <= 130_000) {
              content = fs.readFileSync(full, 'utf8');
            }
          } catch {
            // ignore
          }
        }
        entries.push({ path: rel, content });
      }
    }
  }

  walk(resolved);
  return entries;
}

function printUsage(): void {
  console.log(`
MapGraph CLI — Universal Deterministic Text & Repo Architecture Converter

Usage:
  node dist-cli/cli.mjs <input-file> [options]
  node dist-cli/cli.mjs --repo <directory> [options]

Options:
  --repo <dir>       Analyze a local repository folder (GitDiagram + Graphify style)
  --view <type>      architecture | codebase (default: architecture, used with --repo)
  --out <path>       Output file path
  --to <format>      html | canvas | mermaid | md | svg | json | umap (default: html)
  --layout <mode>    mindmap | radial | hierarchy (default: mindmap)
  --theme <id>       obsidian-night | notion-paper | nordic-frost | cyber-prism
  --input <format>   auto | ascii-tree | indented | markdown (default: auto)
  --no-mnemonics     Disable 1.2.3 mnemonic indices
  --help             Show this help message
`);
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printUsage();
    process.exit(0);
  }

  let inputPath: string | undefined;
  let repoPath: string | undefined;
  let repoView: RepoAnalysisView = 'architecture';
  let toFormat = 'html';
  let layoutMode: LayoutMode = 'mindmap';
  let themeId: ThemeId = 'obsidian-night';
  let inputFormat: InputFormat = 'auto';
  let outPath: string | undefined;
  let showMnemonics = true;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--repo' && args[i + 1]) repoPath = args[++i];
    else if (arg === '--view' && args[i + 1]) repoView = args[++i] as RepoAnalysisView;
    else if (arg === '--to' && args[i + 1]) toFormat = args[++i].toLowerCase();
    else if (arg === '--layout' && args[i + 1]) layoutMode = args[++i] as LayoutMode;
    else if (arg === '--theme' && args[i + 1]) themeId = args[++i] as ThemeId;
    else if (arg === '--input' && args[i + 1]) inputFormat = args[++i] as InputFormat;
    else if (arg === '--out' && args[i + 1]) outPath = args[++i];
    else if (arg === '--no-mnemonics') showMnemonics = false;
    else if (!arg.startsWith('--') && !inputPath) inputPath = arg;
  }

  let rawText = '';
  let baseDir = process.cwd();
  let baseName = 'mapgraph';

  if (repoPath) {
    const resolvedRepo = path.resolve(repoPath);
    const files = scanRepoDir(resolvedRepo);
    const analysis = analyzeRepoFiles(path.basename(resolvedRepo), files, repoView);
    rawText = analysis.mapText;
    inputFormat = 'indented';
    baseDir = resolvedRepo;
    baseName = `${analysis.repoName}-${repoView}`;
  } else if (inputPath) {
    const resolvedInput = path.resolve(inputPath);
    rawText = fs.readFileSync(resolvedInput, 'utf8');
    baseDir = path.dirname(resolvedInput);
    baseName = path.basename(resolvedInput, path.extname(resolvedInput));
  } else {
    printUsage();
    process.exit(1);
  }

  const graph = parseTextToGraph(rawText, inputFormat);
  const layout = computeGraphLayout(graph, {
    mode: layoutMode,
    compact: graph.stats.totalNodes > 60,
    showMnemonics,
  });
  const theme = THEMES[themeId] ?? THEMES['obsidian-night'];

  const extMap: Record<string, string> = {
    html: 'html',
    canvas: 'canvas',
    mermaid: 'mmd',
    md: 'md',
    svg: 'svg',
    json: 'json',
    umap: 'txt',
  };

  let output = '';
  switch (toFormat) {
    case 'html':
      output = exportToInteractiveHTML(graph, layout, theme);
      break;
    case 'canvas':
      output = exportToObsidianCanvas(graph, layout);
      break;
    case 'mermaid':
      output = exportToMermaid(graph);
      break;
    case 'md':
      output = exportToMarkdown(graph);
      break;
    case 'svg':
      output = exportToSVG(graph, layout, theme, { showCrossLinks: true, showMnemonics });
      break;
    case 'json':
      output = exportToJSON(graph, layout);
      break;
    case 'umap':
      output = rawText;
      break;
    default:
      console.error(`Unsupported --to format: ${toFormat}`);
      process.exit(1);
  }

  const ext = extMap[toFormat] ?? 'txt';
  const finalOut = outPath ?? path.join(baseDir, `${baseName}.${ext}`);

  fs.writeFileSync(finalOut, output, 'utf8');
  console.log(
    `[MapGraph] Converted ${graph.stats.totalNodes} nodes (${graph.stats.crossLinkCount} cross-links, format=${graph.detectedFormat}) -> ${finalOut}`
  );
}

main();
