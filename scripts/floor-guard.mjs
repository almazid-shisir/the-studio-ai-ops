#!/usr/bin/env node
/**
 * floor-guard.mjs — MDM Quality-Bar, Secret/Control-Char Scanner & AI Studio Security Gate.
 *
 * Works BOTH on git diffs AND directly on workspace files when `.git` is absent
 * (default in AI Studio `/app/applet/`) or when `--all` is passed.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const VIOLATION_PATTERNS = [
  { id: 'ts-suppression', re: /@(ts-ignore|ts-expect-error)\b/ },
  { id: 'eslint-disable', re: /\beslint-disable(-next-line|-line)?\b/ },
  { id: 'nolint', re: /\/\/\s*nolint\b/ },
  { id: 'skipped-test', re: /\b(it|describe|test)\.(skip|only)\s*\(|\b(xit|xdescribe)\s*\(/ },
  { id: 'unimplemented-stub', re: /throw\s+new\s+Error\s*\(\s*["']not\s+implemented/i },
  { id: 'lazy-ai-omission', re: /\/\/\s*\.\.\.\s*(rest of|existing|more|unchanged)|\/\*\s*\.\.\.\s*(rest|todo)|\/\/\s*(TODO|FIXME)\s*:/i },
  { id: 'private-key-material', re: /-----BEGIN\s+[A-Z0-9 ]*PRIVATE KEY-----/ },
  { id: 'hardcoded-local-dev-path', re: /['"`]\/(?:home|Users)\/[A-Za-z0-9._-]+\// },
  { id: 'invisible-control-char', re: /[\u200B-\u200D\u202A-\u202E\uFEFF\uFFFD]/ },
  { id: 'public-secret-leak', re: /\bNEXT_PUBLIC_[A-Z0-9_]*(SECRET|PRIVATE_KEY|SERVICE_ROLE|GEMINI_API_KEY|ADMIN_KEY|CLIENT_SECRET|DATABASE_URL|DB_URL)\b/ },
  { id: 'host-header-redirect', re: /redirect_uri[^;\n]*(req\.headers\.host|headers\.get\(['"]host['"]\)|nextUrl\.origin)/i },
];

const IGNORE_DIRS = new Set([
  '.git',
  '.gsd',
  '.next',
  '.pixi',
  'node_modules',
  'dist',
  'coverage',
  'templates',
  'docs',
  '.gemini',
  '.opencode',
  'evals',
  'specs',
  'gemini-web-skills',
]);
const IGNORE_FILES = new Set(['floor-guard.mjs', 'floor-guard.test.mjs', 'studio-gate-and-init.test.mjs']);
const SCAN_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.go', '.rs']);

function checkLineRules(filePath, lineText, lineNum, findings) {
  const norm = String(filePath).replace(/\\/g, '/');
  if (IGNORE_FILES.has(path.basename(norm))) return;

  for (const rule of VIOLATION_PATTERNS) {
    if (rule.re.test(lineText)) {
      findings.push({ file: norm, line: lineNum, rule: rule.id, snippet: lineText.trim().slice(0, 120) });
    }
  }
  const hasSameSiteNone = /samesite\s*[=:]\s*['"]?none\b/i.test(lineText);
  const hasPartitioned = /\bpartitioned\b/i.test(lineText) && !/partitioned\s*:\s*false/i.test(lineText);
  if (hasSameSiteNone && hasPartitioned) {
    findings.push({ file: norm, line: lineNum, rule: 'cookie-partitioned-iframe', snippet: lineText.trim().slice(0, 120) });
  }
}

export function scanDiffText(diffText) {
  const findings = [];
  let currentFile = '(unknown)';
  for (const line of String(diffText || '').split(/\r?\n/)) {
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice(6).trim();
      continue;
    }
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    checkLineRules(currentFile, line.slice(1), null, findings);
  }
  return findings;
}

export function scanWorkspaceFiles(rootDir = process.cwd()) {
  const findings = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (IGNORE_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && SCAN_EXTS.has(path.extname(entry.name))) {
        const rel = path.relative(rootDir, full);
        const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
        lines.forEach((lineText, idx) => checkLineRules(rel, lineText, idx + 1, findings));
      }
    }
  };
  walk(rootDir);
  return findings;
}

function getGitDiff(cwd, range) {
  try {
    return execFileSync('git', ['diff', '--unified=0', range], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch {
    return execFileSync('git', ['diff', '--cached', '--unified=0'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  }
}

export function runFloorGuard({ cwd = process.cwd(), allFiles = false, range = 'HEAD' } = {}) {
  const hasGit = fs.existsSync(path.join(cwd, '.git'));
  if (!allFiles && hasGit) {
    try {
      const diff = getGitDiff(cwd, range);
      return { mode: 'git-diff', findings: scanDiffText(diff) };
    } catch { /* fall back to full file scan if git repo has no commits yet */ }
  }
  return { mode: 'workspace-scan', findings: scanWorkspaceFiles(cwd) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const allFiles = args.includes('--all');
  const range = args.find((a) => !a.startsWith('-')) || 'HEAD';
  const res = runFloorGuard({ allFiles, range });
  if (res.findings.length > 0) {
    console.error(`floor-guard (${res.mode}): FAILED with ${res.findings.length} violation(s):`);
    for (const f of res.findings) {
      const snippet = f.rule === 'private-key-material' ? '[REDACTED_PRIVATE_KEY]' : f.snippet;
      console.error(`  - [${f.rule}] ${f.file}${f.line ? `:${f.line}` : ''}: ${snippet}`);
    }
    process.exit(1);
  }
  console.log(`floor-guard (${res.mode}): PASS (0 violations)`);
}
