import fs from 'node:fs';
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

function localRepoPlugin(): Plugin {
  return {
    name: 'mapgraph-local-repo-api',
    configureServer(server) {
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
