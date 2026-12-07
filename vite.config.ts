import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const IGNORED_DIRS = new Set([
  '.git',
  '.gradle',
  '.dart_tool',
  '.flutter-plugins',
  '.expo',
  '.angular',
  '.svelte-kit',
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
  'Pods',
]);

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
  'bat',
  'sh',
]);

function scanLocalRepo(repoPath: string, maxFiles = 2000) {
  const resolved = path.resolve(repoPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`Directory not found: ${resolved}`);
  }

  const files: Array<{ path: string; content?: string }> = [];

  function walk(dir: string) {
    if (files.length >= maxFiles) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        walk(path.join(dir, entry.name));
      } else if (entry.isFile()) {
        const full = path.join(dir, entry.name);
        const rel = path.relative(resolved, full).replace(/\\/g, '/');
        const ext = path.extname(entry.name).slice(1).toLowerCase();
        let content: string | undefined;
        if (TEXT_EXTS.has(ext) || entry.name.toLowerCase() === 'dockerfile') {
          try {
            const stat = fs.statSync(full);
            if (stat.size <= 130_000) {
              content = fs.readFileSync(full, 'utf8');
            }
          } catch {
            // ignore unreadable files
          }
        }
        files.push({ path: rel, content });
      }
    }
  }

  walk(resolved);
  return {
    repoName: path.basename(resolved) || 'Repository',
    rootPath: resolved,
    files,
  };
}

const SYNTHETIC_LAYERS = new Set([
  '01_Entrypoints_&_Runtime',
  '02_UI_&_Presentation',
  '03_Core_Logic_&_Engines',
  '04_Data_Types_&_Config',
  '05_Tests_&_Automation',
]);

interface DetectedApp {
  id: string;
  name: string;
  kind: 'ide' | 'notes' | 'terminal' | 'system';
  bin: string;
}

function findFirstBinary(candidates: string[]): string | null {
  const localAppData = process.env.LOCALAPPDATA ?? '';
  const programFiles = process.env.ProgramFiles ?? '';
  for (const raw of candidates) {
    const expanded = raw
      .replace(/%LOCALAPPDATA%/gi, localAppData)
      .replace(/%ProgramFiles%/gi, programFiles);
    if (expanded.includes('*')) {
      const parent = path.dirname(path.dirname(expanded));
      if (fs.existsSync(parent)) {
        const sub = fs
          .readdirSync(parent)
          .filter((d) => d.toLowerCase().startsWith('pycharm'))
          .sort()
          .pop();
        if (sub) {
          const bin = path.join(parent, sub, 'bin', 'pycharm64.exe');
          if (fs.existsSync(bin)) return bin;
        }
      }
      continue;
    }
    if (path.isAbsolute(expanded) && fs.existsSync(expanded)) return expanded;
    const pathDirs = (process.env.PATH ?? '').split(path.delimiter);
    for (const dir of pathDirs) {
      for (const ext of process.platform === 'win32' ? ['.exe', '.cmd', ''] : ['']) {
        const full = path.join(dir, `${expanded}${ext}`);
        if (fs.existsSync(full)) return full;
      }
    }
  }
  return null;
}

function detectInstalledApps(): DetectedApp[] {
  const apps: DetectedApp[] = [];
  const agy = findFirstBinary(['%LOCALAPPDATA%\\Programs\\Antigravity\\Antigravity.exe', 'agy']);
  if (agy) apps.push({ id: 'antigravity', name: 'Antigravity', kind: 'ide', bin: agy });

  const vscode = findFirstBinary([
    '%LOCALAPPDATA%\\Programs\\Microsoft VS Code\\Code.exe',
    '%ProgramFiles%\\Microsoft VS Code\\Code.exe',
    'code',
  ]);
  if (vscode) apps.push({ id: 'vscode', name: 'VS Code', kind: 'ide', bin: vscode });

  const cursor = findFirstBinary(['%LOCALAPPDATA%\\Programs\\cursor\\Cursor.exe', 'cursor']);
  if (cursor) apps.push({ id: 'cursor', name: 'Cursor', kind: 'ide', bin: cursor });

  const pycharm = findFirstBinary(['%ProgramFiles%\\JetBrains\\PyCharm*\\bin\\pycharm64.exe', 'pycharm64']);
  if (pycharm) apps.push({ id: 'pycharm', name: 'PyCharm', kind: 'ide', bin: pycharm });

  const obsidian = findFirstBinary([
    '%LOCALAPPDATA%\\Programs\\Obsidian\\Obsidian.exe',
    '%LOCALAPPDATA%\\Obsidian\\Obsidian.exe',
    'obsidian',
  ]);
  if (obsidian) apps.push({ id: 'obsidian', name: 'Obsidian', kind: 'notes', bin: obsidian });

  apps.push({ id: 'explorer', name: 'File Explorer', kind: 'system', bin: 'explorer' });
  apps.push({ id: 'terminal', name: 'Terminal', kind: 'terminal', bin: 'terminal' });
  apps.push({ id: 'default', name: 'Default App', kind: 'system', bin: 'default' });
  return apps;
}

function computeIntendedDiskPath(rootPath: string, nodePath: string[]): { base: string; target: string } {
  const base = path.resolve(rootPath);
  if (!fs.existsSync(base)) throw new Error(`Base folder not found: ${base}`);
  if (!nodePath || nodePath.length <= 1) return { base, target: base };

  let rawParts = nodePath.slice(1);
  if (rawParts.length > 0 && SYNTHETIC_LAYERS.has(rawParts[0])) {
    rawParts = rawParts.slice(1);
  }
  const cleanSegments: string[] = [];
  for (const part of rawParts) {
    for (const rawSeg of String(part).replace(/\\/g, '/').split('/')) {
      const seg = rawSeg.trim();
      if (!seg || seg === '.') continue;
      if (seg === '..') throw new Error('Path escapes base folder');
      if (process.platform === 'win32' && /[<>:"|?*]/.test(seg)) {
        throw new Error(`Invalid Windows path character in '${seg}'`);
      }
      cleanSegments.push(seg);
    }
  }
  if (cleanSegments.length === 0) return { base, target: base };

  const target = path.resolve(base, ...cleanSegments);
  const relCheck = path.relative(base, target);
  if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
    throw new Error('Path escapes base folder');
  }
  return { base, target };
}

function resolveNodeDiskPath(rootPath: string, nodePath: string[], label: string): string {
  const { base, target } = computeIntendedDiskPath(rootPath, nodePath);
  if (fs.existsSync(target)) return target;

  const leafCandidate = path.resolve(base, label);
  const relCheck = path.relative(base, leafCandidate);
  if (!relCheck.startsWith('..') && !path.isAbsolute(relCheck) && fs.existsSync(leafCandidate)) {
    return leafCandidate;
  }

  throw new Error(`Path not found under ${base}: ${path.relative(base, target)}`);
}

function extractVerifyRelSegments(samplePaths: string[][]): string[][] {
  const rels: string[][] = [];
  for (const nodePath of samplePaths) {
    if (!nodePath || nodePath.length <= 1) continue;
    let rawParts = nodePath.slice(1);
    if (rawParts.length > 0 && SYNTHETIC_LAYERS.has(rawParts[0])) {
      rawParts = rawParts.slice(1);
    }
    const segs: string[] = [];
    let valid = true;
    for (const part of rawParts) {
      for (const rawSeg of String(part).replace(/\\/g, '/').split('/')) {
        const seg = rawSeg.trim();
        if (!seg || seg === '.') continue;
        if (seg === '..' || (process.platform === 'win32' && /[<>:"|?*]/.test(seg))) {
          valid = false;
          break;
        }
        segs.push(seg);
      }
      if (!valid) break;
    }
    if (valid && segs.length > 0) rels.push(segs);
  }
  return rels;
}

function candidateMatchesRoot(
  candidate: string,
  rootLower: string,
  verifyRels: string[][],
  isPriority: boolean
): boolean {
  try {
    if (!fs.statSync(candidate).isDirectory()) return false;
  } catch {
    return false;
  }
  if (path.basename(candidate).toLowerCase() === rootLower) {
    if (verifyRels.length === 0) return true;
    return verifyRels.some((segs) => fs.existsSync(path.join(candidate, ...segs)));
  }
  if (isPriority) {
    return verifyRels.some((segs) => segs.length >= 2 && fs.existsSync(path.join(candidate, ...segs)));
  }
  return false;
}

function autoDetectRoot(rootLabel: string, samplePaths: string[][]): string | null {
  const clean = rootLabel.trim().replace(/[\\/]+$/, '');
  if (!clean || clean === 'Empty Map') return null;
  const rootLower = clean.toLowerCase();
  const verifyRels = extractVerifyRelSegments(samplePaths);

  const cwd = process.cwd();
  const home = os.homedir();
  const priorityCandidates = [
    cwd,
    path.dirname(cwd),
    path.dirname(path.dirname(cwd)),
    path.join(home, 'Desktop'),
    path.join(home, 'Documents'),
    path.join(home, 'Projects'),
    path.join(home, 'Downloads'),
    home,
  ];
  const seen = new Set<string>();
  const uniquePriority: string[] = [];
  for (const p of priorityCandidates) {
    const rp = path.resolve(p);
    const key = rp.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      uniquePriority.push(rp);
    }
  }
  for (const cand of uniquePriority) {
    if (candidateMatchesRoot(cand, rootLower, verifyRels, true)) return cand;
  }

  const queue: Array<{ dir: string; depth: number }> = [];
  for (const sb of [
    path.dirname(cwd),
    path.dirname(path.dirname(cwd)),
    path.join(home, 'Desktop'),
    path.join(home, 'Documents'),
    home,
  ]) {
    try {
      const r = path.resolve(sb);
      if (fs.statSync(r).isDirectory()) queue.push({ dir: r, depth: 0 });
    } catch {
      // ignore
    }
  }
  let checked = 0;
  let idx = 0;
  while (idx < queue.length && checked < 1500) {
    const { dir, depth } = queue[idx++];
    if (depth >= 3) continue;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) {
          continue;
        }
        checked++;
        const full = path.join(dir, entry.name);
        const key = full.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          if (candidateMatchesRoot(full, rootLower, verifyRels, false)) return full;
        }
        if (depth + 1 < 3) queue.push({ dir: full, depth: depth + 1 });
        if (checked >= 1500) break;
      }
    } catch {
      // ignore permission errors
    }
  }
  return null;
}

function openWithApp(
  appId: string,
  target: string,
  baseDir?: string,
  forceFolder = false
): string {
  const apps = new Map(detectInstalledApps().map((a) => [a.id, a]));
  const stat = fs.statSync(target);
  const folder = stat.isDirectory()
    ? target
    : forceFolder && baseDir
      ? baseDir
      : path.dirname(target);

  if (appId === 'vscode' || appId === 'cursor' || appId === 'antigravity' || appId === 'pycharm') {
    const info = apps.get(appId);
    if (!info) throw new Error(`App '${appId}' not installed.`);
    let args: string[];
    if (forceFolder || stat.isDirectory()) {
      args = appId === 'pycharm' ? [folder] : ['--new-window', folder];
    } else {
      const workspaceDir = baseDir && fs.existsSync(baseDir) ? baseDir : path.dirname(target);
      args = appId === 'pycharm' ? [target] : ['--new-window', workspaceDir, target];
    }
    spawn(info.bin, args, {
      cwd: folder,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();
    return info.name;
  }
  if (appId === 'obsidian') {
    const uri = `obsidian://open?path=${encodeURIComponent(target)}`;
    if (process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', '', uri], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else {
      spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [uri], { detached: true, stdio: 'ignore' }).unref();
    }
    return 'Obsidian';
  }
  if (appId === 'explorer') {
    if (process.platform === 'win32') {
      const args = stat.isFile() && !forceFolder ? [`/select,${target}`] : [folder];
      spawn('explorer.exe', args, { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [stat.isFile() && process.platform === 'darwin' ? '-R' : folder, target], { detached: true, stdio: 'ignore' }).unref();
    }
    return 'File Explorer';
  }
  if (appId === 'terminal') {
    if (process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', 'MapGraph Terminal', 'powershell.exe', '-NoExit'], {
        cwd: folder,
        detached: true,
        stdio: 'ignore',
      }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', ['-a', 'Terminal', folder], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('x-terminal-emulator', ['--working-directory', folder], { detached: true, stdio: 'ignore' }).unref();
    }
    return 'Terminal';
  }
  if (appId === 'default') {
    const openItem = forceFolder ? folder : target;
    if (process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', '', openItem], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else {
      spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [openItem], { detached: true, stdio: 'ignore' }).unref();
    }
    return 'Default App';
  }
  throw new Error(`Unsupported app: ${appId}`);
}

function localRepoPlugin(): Plugin {
  return {
    name: 'mapgraph-local-repo-api',
    configureServer(server) {
      server.middlewares.use('/api/check-path', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const p = JSON.parse(body || '{}') as { rootPath?: string; nodePath?: string[] };
            if (!p.rootPath) {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ exists: false, resolvedPath: '' }));
              return;
            }
            const { target } = computeIntendedDiskPath(p.rootPath, p.nodePath ?? []);
            const exists = fs.existsSync(target);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                exists,
                resolvedPath: target,
                isDir: exists ? fs.statSync(target).isDirectory() : false,
              })
            );
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Check failed' }));
          }
        });
      });

      server.middlewares.use('/api/create-on-disk', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const p = JSON.parse(body || '{}') as {
              rootPath?: string;
              nodePath?: string[];
              kind?: string;
              content?: string;
            };
            if (!p.rootPath) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'No Base Folder linked.' }));
              return;
            }
            const { target } = computeIntendedDiskPath(p.rootPath, p.nodePath ?? []);
            if (p.kind === 'folder' || p.kind === 'root') {
              fs.mkdirSync(target, { recursive: true });
            } else {
              fs.mkdirSync(path.dirname(target), { recursive: true });
              if (!fs.existsSync(target)) {
                fs.writeFileSync(target, typeof p.content === 'string' ? p.content : '', 'utf8');
              }
            }
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, created: target, isDir: fs.statSync(target).isDirectory() }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Create failed' }));
          }
        });
      });

      server.middlewares.use('/api/read-file', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const p = JSON.parse(body || '{}') as { rootPath?: string; nodePath?: string[] };
            if (!p.rootPath) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'No Base Folder linked.' }));
              return;
            }
            const { target } = computeIntendedDiskPath(p.rootPath, p.nodePath ?? []);
            res.setHeader('Content-Type', 'application/json');
            if (!fs.existsSync(target)) {
              res.statusCode = 200;
              res.end(JSON.stringify({ exists: false, path: target, isBinary: false, content: '', sizeBytes: 0 }));
              return;
            }
            const stat = fs.statSync(target);
            if (stat.isDirectory()) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: 'Selected node is a folder, not a file.' }));
              return;
            }
            if (stat.size > 2 * 1024 * 1024) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: `File too large to edit inline (${stat.size} bytes > 2 MB).` }));
              return;
            }
            const buf = fs.readFileSync(target);
            const isBinary = buf.subarray(0, 8192).includes(0);
            if (isBinary) {
              res.statusCode = 200;
              res.end(JSON.stringify({ exists: true, path: target, isBinary: true, content: '', sizeBytes: stat.size }));
              return;
            }
            res.statusCode = 200;
            res.end(
              JSON.stringify({
                exists: true,
                path: target,
                isBinary: false,
                content: buf.toString('utf8'),
                sizeBytes: stat.size,
                modifiedMs: Math.round(stat.mtimeMs),
              })
            );
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Read failed' }));
          }
        });
      });

      server.middlewares.use('/api/write-file', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const p = JSON.parse(body || '{}') as {
              rootPath?: string;
              nodePath?: string[];
              content?: string;
            };
            if (!p.rootPath) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'No Base Folder linked.' }));
              return;
            }
            const { target } = computeIntendedDiskPath(p.rootPath, p.nodePath ?? []);
            if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Cannot overwrite a folder with file content.' }));
              return;
            }
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.writeFileSync(target, String(p.content ?? ''), 'utf8');
            const sizeBytes = fs.statSync(target).size;
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, path: target, sizeBytes }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Write failed' }));
          }
        });
      });

      server.middlewares.use('/api/scaffold-tree', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const p = JSON.parse(body || '{}') as {
              rootPath?: string;
              entries?: Array<{
                nodePath?: string[];
                kind?: string;
                content?: string;
                overwriteExisting?: boolean;
              }>;
            };
            if (!p.rootPath) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'No Base Folder linked.' }));
              return;
            }
            let createdDirs = 0;
            let createdFiles = 0;
            let updatedFiles = 0;
            let skippedExisting = 0;
            for (const entry of p.entries ?? []) {
              const { target } = computeIntendedDiskPath(p.rootPath, entry.nodePath ?? []);
              const kind = entry.kind ?? 'topic';
              const content = String(entry.content ?? '');
              if (kind === 'folder' || kind === 'root') {
                if (!fs.existsSync(target)) {
                  fs.mkdirSync(target, { recursive: true });
                  createdDirs++;
                }
              } else {
                if (fs.existsSync(target) && fs.statSync(target).isDirectory()) continue;
                fs.mkdirSync(path.dirname(target), { recursive: true });
                if (!fs.existsSync(target)) {
                  fs.writeFileSync(target, content, 'utf8');
                  createdFiles++;
                } else if (entry.overwriteExisting || (fs.statSync(target).size === 0 && content.length > 0)) {
                  fs.writeFileSync(target, content, 'utf8');
                  updatedFiles++;
                } else {
                  skippedExisting++;
                }
              }
            }
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, createdDirs, createdFiles, updatedFiles, skippedExisting }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Scaffold failed' }));
          }
        });
      });

      server.middlewares.use('/api/save-asset', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const p = JSON.parse(body || '{}') as {
              rootPath?: string;
              fileName?: string;
              dataBase64?: string;
            };
            if (!p.rootPath || !p.dataBase64) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Missing rootPath or image data.' }));
              return;
            }
            const rawB64 = p.dataBase64.includes(',') ? p.dataBase64.split(',', 2)[1] : p.dataBase64;
            const buf = Buffer.from(rawB64, 'base64');
            if (buf.length > 12 * 1024 * 1024) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Image exceeds 12 MB limit.' }));
              return;
            }
            const base = path.resolve(p.rootPath);
            if (!fs.existsSync(base)) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Base folder not found.' }));
              return;
            }
            const assetsDir = path.resolve(base, '.mapgraph-assets');
            fs.mkdirSync(assetsDir, { recursive: true });
            let safeName = path.basename(p.fileName || 'pasted.png').replace(/[^a-zA-Z0-9._-]/g, '-');
            if (!/\.(png|jpe?g|webp|gif)$/i.test(safeName)) safeName += '.png';
            const target = path.resolve(assetsDir, safeName);
            const relCheck = path.relative(assetsDir, target);
            if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) throw new Error('Invalid path');
            fs.writeFileSync(target, buf);
            const relPath = `.mapgraph-assets/${safeName}`;
            const url = `/api/read-asset?rootPath=${encodeURIComponent(base)}&rel=${encodeURIComponent(relPath)}`;
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, relPath, url }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Save asset failed' }));
          }
        });
      });

      server.middlewares.use('/api/read-asset', (req, res) => {
        try {
          const parsedUrl = new URL(req.url ?? '', 'http://localhost');
          const rootPath = parsedUrl.searchParams.get('rootPath') ?? '';
          const rel = parsedUrl.searchParams.get('rel') ?? '';
          if (!rootPath || !rel) {
            res.statusCode = 400;
            res.end('Missing parameters');
            return;
          }
          const base = path.resolve(rootPath);
          const target = path.resolve(base, rel);
          const relCheck = path.relative(base, target);
          if (relCheck.startsWith('..') || path.isAbsolute(relCheck) || !fs.existsSync(target)) {
            res.statusCode = 404;
            res.end('Not found');
            return;
          }
          const ext = path.extname(target).toLowerCase();
          const mimeMap: Record<string, string> = {
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.webp': 'image/webp',
            '.gif': 'image/gif',
          };
          const ctype = mimeMap[ext];
          if (!ctype) {
            res.statusCode = 400;
            res.end('Unsupported asset');
            return;
          }
          const buf = fs.readFileSync(target);
          res.statusCode = 200;
          res.setHeader('Content-Type', ctype);
          res.setHeader('Content-Length', String(buf.length));
          res.end(buf);
        } catch {
          res.statusCode = 400;
          res.end('Invalid asset path');
        }
      });

      server.middlewares.use('/api/export-pdf', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const p = JSON.parse(body || '{}') as { html?: string };
            if (!p.html) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Empty HTML' }));
              return;
            }
            const browser = findFirstBinary([
              'msedge',
              'chrome',
              'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
              'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
              'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
            ]);
            if (!browser) {
              res.statusCode = 501;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Headless browser unavailable' }));
              return;
            }
            const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-pdf-'));
            try {
              const hp = path.join(tmpDir, 'export.html');
              const pp = path.join(tmpDir, 'export.pdf');
              fs.writeFileSync(hp, p.html, 'utf8');
              const fileUrl = `file:///${hp.replace(/\\/g, '/')}`;
              execFileSync(
                browser,
                ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${pp}`, fileUrl],
                { timeout: 25000, stdio: 'ignore', windowsHide: true }
              );
              const pdfBuf = fs.readFileSync(pp);
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/pdf');
              res.setHeader('Content-Length', String(pdfBuf.length));
              res.end(pdfBuf);
            } finally {
              fs.rmSync(tmpDir, { recursive: true, force: true });
            }
          } catch (err) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'PDF export failed' }));
          }
        });
      });

      server.middlewares.use('/api/installed-apps', (_req, res) => {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ apps: detectInstalledApps(), platform: os.platform() }));
      });

      server.middlewares.use('/api/auto-detect-root', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const p = JSON.parse(body || '{}') as { rootLabel?: string; samplePaths?: string[][] };
            const detected = autoDetectRoot(
              String(p.rootLabel ?? ''),
              Array.isArray(p.samplePaths) ? p.samplePaths : []
            );
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ found: Boolean(detected), rootPath: detected ?? '' }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Auto-detect failed' }));
          }
        });
      });

      server.middlewares.use('/api/open-with', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const payload = JSON.parse(body || '{}') as {
              appId?: string;
              rootPath?: string;
              nodePath?: string[];
              label?: string;
              openAsFolder?: boolean;
            };
            if (!payload.rootPath) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'No Base Folder linked to this map yet.' }));
              return;
            }
            const baseDir = path.resolve(payload.rootPath);
            const openAsFolder = Boolean(payload.openAsFolder);
            const resolvedTarget =
              openAsFolder && (payload.nodePath ?? []).length <= 1
                ? baseDir
                : resolveNodeDiskPath(payload.rootPath, payload.nodePath ?? [], payload.label ?? '');
            const appName = openWithApp(
              payload.appId ?? 'default',
              resolvedTarget,
              baseDir,
              openAsFolder
            );
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, opened: resolvedTarget, app: appName }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Open failed' }));
          }
        });
      });

      server.middlewares.use('/api/scan-repo', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const payload = JSON.parse(body || '{}') as { path?: string; maxFiles?: number };
            if (!payload.path) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Missing path' }));
              return;
            }
            const result = scanLocalRepo(payload.path, payload.maxFiles ?? 400);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(result));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({ error: err instanceof Error ? err.message : 'Scan failed' })
            );
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localRepoPlugin()],
  server: {
    port: 5173,
    strictPort: false,
  },
});
