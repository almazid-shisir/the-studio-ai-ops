#!/usr/bin/env node
/**
 * floor-guard.mjs — MDM Quality-Bar, Secret/Control-Char Scanner & AI Studio Security Gate.
 *
 * Works BOTH on git diffs / modified tracked+untracked files AND directly on workspace files
 * when `.git` is absent (default in AI Studio workspace) or when `--all` is passed.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const INVISIBLE_CTRL_RE = new RegExp('[\\u061C\\u200B\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF\\uFFFD]');

const VIOLATION_PATTERNS = [
  { id: 'ts-suppression', re: /@(ts-ignore|ts-expect-error)\b/ },
  { id: 'eslint-disable', re: /\beslint-disable(-next-line|-line)?\b/ },
  { id: 'nolint', re: /\/\/\s*nolint\b/ },
  { id: 'skipped-test', re: /\b(it|describe|test)\.(skip|only)\s*\(|\b(xit|xdescribe)\s*\(/ },
  { id: 'unimplemented-stub', re: /throw\s+new\s+Error\s*\(\s*["']not\s+implemented|\braise\s+NotImplementedError\b/i },
  {
    id: 'lazy-ai-omission',
    re: /\/\/\s*\.\.\.\s*(rest of|existing|more|unchanged)|\/\*\s*\.\.\.\s*(rest|todo)|\/\*\s*(TODO|FIXME)\b|\/\/\s*(TODO|FIXME)\b/i,
  },
  { id: 'lazy-ai-omission', exts: new Set(['.py']), re: /(?:^|\s)#\s*(TODO|FIXME)\b/i },
  { id: 'private-key-material', re: /-----BEGIN\s+[A-Z0-9 ]*PRIVATE KEY-----/ },
  { id: 'hardcoded-local-dev-path', re: /['"`]\/(?:home|Users)\/[A-Za-z0-9._-]+\// },
  { id: 'invisible-control-char', re: INVISIBLE_CTRL_RE },
  {
    id: 'public-secret-leak',
    re: /\b(?:NEXT_PUBLIC|VITE|REACT_APP)_[A-Z0-9_]*(SECRET|PRIVATE_KEY|SERVICE_ROLE|GEMINI_API_KEY|ADMIN_KEY|CLIENT_SECRET|DATABASE_URL|DB_URL|API_SECRET|AUTH_SECRET|JWT_SECRET|SIGNING_KEY|WEBHOOK_SECRET|ENCRYPTION_KEY|PASSWORD)(?:_[A-Z0-9_]+)?\b/,
  },
  {
    id: 'host-header-redirect',
    re: /(?:redirect_uri|redirectUri|callback_url|callbackUrl)[^;\n]*(req\.headers\.host|headers\.get\(['"]host['"]\)|nextUrl\.origin)/i,
  },
  {
    id: 'host-header-redirect',
    re: /NextResponse\.redirect\s*\(\s*new\s+URL\s*\([^;\n]*,\s*(?:req|request)\.(?:url|nextUrl\.origin)\b/i,
  },
];

const GLOBAL_IGNORE_DIRS = new Set([
  '.git',
  '.gsd',
  '.next',
  '.pixi',
  '.turbo',
  '.vercel',
  'node_modules',
  'coverage',
  'playwright-report',
  'test-results',
  '__pycache__',
  '.gemini',
  '.opencode',
]);
const ROOT_IGNORE_DIRS = new Set([
  'dist',
  'out',
  'build',
  'templates',
  'docs',
  'evals',
  'specs',
  'gemini-web-skills',
]);
const IGNORE_FILES = new Set([
  'scripts/floor-guard.mjs',
  'tests/floor-guard.test.mjs',
  'tests/studio-gate-and-init.test.mjs',
  'tests/goldfish-audit.test.mjs',
]);
const SCAN_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.go', '.rs']);

function normRelPath(filePath) {
  return String(filePath || '').replace(/\\/g, '/').replace(/^\.\//, '');
}

export function shouldScanFile(filePath) {
  const norm = normRelPath(filePath);
  if (!norm || IGNORE_FILES.has(norm)) return false;
  if (/\.(min|bundle)\.(js|mjs|cjs)$/i.test(norm)) return false;
  const parts = norm.split('/');
  if (parts.length > 1 && ROOT_IGNORE_DIRS.has(parts[0])) return false;
  if (parts.slice(0, -1).some((seg) => GLOBAL_IGNORE_DIRS.has(seg))) return false;
  return SCAN_EXTS.has(path.extname(norm).toLowerCase());
}

function addFinding(findings, seen, finding) {
  const key = `${finding.file}|${finding.rule}|${finding.line ?? 'diff'}|${finding.snippet}`;
  if (seen.has(key)) return;
  seen.add(key);
  findings.push(finding);
}

function checkLineRules(norm, ext, lineText, lineNum, findings, seen) {
  for (const rule of VIOLATION_PATTERNS) {
    if (rule.exts && !rule.exts.has(ext)) continue;
    if (rule.re.test(lineText)) {
      addFinding(findings, seen, { file: norm, line: lineNum, rule: rule.id, snippet: lineText.trim().slice(0, 120) });
    }
  }
  const hasSameSiteNone = /samesite\s*[=:]\s*['"]?none\b/i.test(lineText);
  const hasPartitioned = /\bpartitioned\b/i.test(lineText) && !/partitioned\s*:\s*false/i.test(lineText);
  if (hasSameSiteNone && hasPartitioned) {
    addFinding(findings, seen, { file: norm, line: lineNum, rule: 'cookie-partitioned-iframe', snippet: lineText.trim().slice(0, 120) });
  }
}

function statementWindow(lines, centerIdx, maxSpan = 6) {
  let start = centerIdx;
  while (start > Math.max(0, centerIdx - maxSpan)) {
    const prev = lines[start - 1];
    if (!prev.trim() || prev.includes(';')) break;
    start -= 1;
  }
  let end = centerIdx;
  while (end < Math.min(lines.length - 1, centerIdx + maxSpan)) {
    const cur = lines[end];
    if (cur.includes(';')) break;
    const next = lines[end + 1];
    if (!next.trim()) break;
    end += 1;
  }
  return lines.slice(start, end + 1).join('\n');
}

function checkMultiLineRules(norm, text, withLineNums, findings, seen) {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/samesite\s*[=:]\s*['"]?none\b/i.test(line)) {
      const win = statementWindow(lines, i);
      if (/\bpartitioned\b/i.test(win) && !/partitioned\s*:\s*false/i.test(win)) {
        addFinding(findings, seen, {
          file: norm,
          line: withLineNums ? i + 1 : null,
          rule: 'cookie-partitioned-iframe',
          snippet: line.trim().slice(0, 120),
        });
      }
    }
    if (/(?:redirect_uri|redirectUri|callback_url|callbackUrl)/i.test(line)) {
      const win = statementWindow(lines, i);
      if (/(req\.headers\.host|headers\.get\(['"]host['"]\)|nextUrl\.origin)/i.test(win)) {
        addFinding(findings, seen, {
          file: norm,
          line: withLineNums ? i + 1 : null,
          rule: 'host-header-redirect',
          snippet: line.trim().slice(0, 120),
        });
      }
    }
    if (/NextResponse\.redirect\b/i.test(line)) {
      const win = statementWindow(lines, i);
      if (/NextResponse\.redirect\s*\([\s\S]*?new\s+URL\s*\([\s\S]*?,\s*(?:req|request)\.(?:url|nextUrl\.origin)\b/i.test(win)) {
        addFinding(findings, seen, {
          file: norm,
          line: withLineNums ? i + 1 : null,
          rule: 'host-header-redirect',
          snippet: line.trim().slice(0, 120),
        });
      }
    }
  }
}

function scanContent(relPath, content, withLineNums, findings, seen) {
  const norm = normRelPath(relPath);
  if (!shouldScanFile(norm)) return;
  const ext = path.extname(norm).toLowerCase();
  const text = String(content || '');
  text.split(/\r?\n/).forEach((lineText, idx) => checkLineRules(norm, ext, lineText, withLineNums ? idx + 1 : null, findings, seen));
  checkMultiLineRules(norm, text, withLineNums, findings, seen);
}

export function scanDiffText(diffText) {
  const findings = [];
  const seen = new Set();
  let currentFile = '';
  let hunkBuffer = [];
  const flushHunk = () => {
    if (currentFile && hunkBuffer.length) {
      scanContent(currentFile, hunkBuffer.join('\n'), false, findings, seen);
    }
    hunkBuffer = [];
  };

  for (const line of String(diffText || '').split(/\r?\n/)) {
    if (line.startsWith('+++ b/')) {
      flushHunk();
      currentFile = line.slice(6).trim();
      continue;
    }
    if (line.startsWith('+++ /dev/null')) {
      flushHunk();
      currentFile = '';
      continue;
    }
    if (line.startsWith('@@ ')) {
      flushHunk();
      continue;
    }
    if (!line.startsWith('+') || line.startsWith('+++ ')) continue;
    hunkBuffer.push(line.slice(1));
  }
  flushHunk();
  return findings;
}

export function scanWorkspaceFiles(rootDir = process.cwd()) {
  const findings = [];
  const seen = new Set();
  const walk = (dir, depth = 0) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (GLOBAL_IGNORE_DIRS.has(entry.name)) continue;
      if (depth === 0 && ROOT_IGNORE_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (entry.isFile()) {
        const rel = path.relative(rootDir, full);
        if (!shouldScanFile(rel)) continue;
        scanContent(rel, fs.readFileSync(full, 'utf8'), true, findings, seen);
      }
    }
  };
  walk(rootDir, 0);
  return findings;
}

function gitHasCommit(cwd) {
  try {
    execFileSync('git', ['rev-parse', '--verify', 'HEAD'], { cwd, stdio: ['ignore', 'ignore', 'ignore'] });
    return true;
  } catch (err) {
    void err;
    return false;
  }
}

function listChangedPaths(cwd, args) {
  const raw = execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return raw.split(/\r?\n/).filter(Boolean);
}

export function runFloorGuard({ cwd = process.cwd(), allFiles = false, range = 'HEAD' } = {}) {
  const hasGit = fs.existsSync(path.join(cwd, '.git'));
  if (!allFiles && hasGit) {
    if (range !== 'HEAD') {
      const diff = execFileSync('git', ['-c', 'core.quotepath=false', 'diff', '--unified=0', range], {
        cwd,
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { mode: 'git-diff', findings: scanDiffText(diff) };
    }

    const findings = [];
    const seen = new Set();
    const candidates = new Set();
    const hasHead = gitHasCommit(cwd);
    if (hasHead) {
      for (const p of listChangedPaths(cwd, ['diff', '--name-only', '--diff-filter=ACMRT', 'HEAD'])) candidates.add(p);
    } else {
      for (const p of listChangedPaths(cwd, ['diff', '--cached', '--name-only', '--diff-filter=ACMRT'])) candidates.add(p);
    }
    for (const p of listChangedPaths(cwd, ['ls-files', '--others', '--exclude-standard'])) candidates.add(p);

    for (const rel of candidates) {
      const full = path.join(cwd, rel);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        scanContent(rel, fs.readFileSync(full, 'utf8'), true, findings, seen);
      }
    }
    return { mode: 'git-diff', findings };
  }
  return { mode: 'workspace-scan', findings: scanWorkspaceFiles(cwd) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const unknownFlags = args.filter((a) => a.startsWith('-') && a !== '--all' && a !== '--help' && a !== '-h');
  if (unknownFlags.length > 0) {
    console.error(`floor-guard: Unknown flag(s): ${unknownFlags.join(', ')}. Usage: node scripts/floor-guard.mjs [--all] [git-range]`);
    process.exit(1);
  }
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Usage: node scripts/floor-guard.mjs [--all] [git-range]');
    process.exit(0);
  }
  const allFiles = args.includes('--all');
  const posArgs = args.filter((a) => !a.startsWith('-'));
  if (posArgs.length > 1) {
    console.error(`floor-guard: Unexpected positional arguments: ${posArgs.slice(1).join(' ')}`);
    process.exit(1);
  }
  const range = posArgs[0] || 'HEAD';
  try {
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
  } catch (err) {
    console.error(`floor-guard: ERROR: ${err.message}`);
    process.exit(1);
  }
}
