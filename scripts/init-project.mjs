#!/usr/bin/env node
/**
 * init-project.mjs — Non-destructive AI Studio Build + MDM Harness Installer.
 *
 * Installs `.gemini/skills/`, runtime scripts (`scripts/*.mjs`, `*.sh`), `templates/`,
 * `.github/workflows/ci.yml`, `AGENTS.md`, `GEMINI.md`, `REVIEW.md`, `PROGRESS.md`,
 * `LEARNINGS.md`, `pixi.toml`, clean `.env.example`, and `CUSTOM_INSTRUCTIONS.txt`
 * WITHOUT overwriting user app code, customized `setup-system.sh`/`ci.yml`, or secrets.
 *
 * Usage:
 *   node scripts/init-project.mjs [target_dir] [--git-init] [--force]
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SOURCE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUNTIME_SCRIPTS = [
  'setup-system.sh',
  'run-env.sh',
  'floor-guard.mjs',
  'checks-before-coding.mjs',
  'studio-gate.mjs',
];
const TARGET_TEMPLATES = ['ARCH.template.md', 'SPEC.template.md', 'PROMPT.template.md'];
const PRESERVE_IF_EXISTS = new Set(['scripts/setup-system.sh', '.github/workflows/ci.yml']);

const REQUIRED_GITIGNORE = [
  '.pixi',
  '.gsd/',
  'node_modules/',
  '.next/',
  'dist/',
  'out/',
  'build/',
  'coverage/',
  '.playwright-cli/',
  'playwright-report/',
  'test-results/',
  '__pycache__/',
  '*.pyc',
  '*.log',
  '.DS_Store',
  '.env',
  '.env.*',
  '!.env.example',
  '!.gemini/',
  '!.gemini/**',
];

const PREBUILD_HOOK = 'node scripts/floor-guard.mjs --all && node scripts/studio-gate.mjs';
const OPS_SCRIPTS = {
  'ops:floor': 'node scripts/floor-guard.mjs --all',
  'ops:gate': 'node scripts/studio-gate.mjs',
  'ops:checks': 'node scripts/checks-before-coding.mjs',
  'ops:verify': 'node scripts/floor-guard.mjs --all && node scripts/studio-gate.mjs && npm run lint --if-present && npm test --if-present',
};

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else if (entry.isFile()) fs.copyFileSync(s, d);
  }
}

function copyFileRespectingPreserve(src, dest, relKey, force) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (!force && PRESERVE_IF_EXISTS.has(relKey) && fs.existsSync(dest)) {
    return;
  }
  fs.copyFileSync(src, dest);
}

export function initProject(targetDir = process.cwd(), { gitInit = false, force = false } = {}) {
  const destRoot = path.resolve(targetDir);
  if (destRoot === SOURCE_ROOT) {
    throw new Error('Target directory cannot be the the-studio-ai-ops template repository itself.');
  }
  fs.mkdirSync(destRoot, { recursive: true });

  const skillsSrc = path.join(SOURCE_ROOT, '.gemini', 'skills');
  if (fs.existsSync(skillsSrc)) copyDir(skillsSrc, path.join(destRoot, '.gemini', 'skills'));

  for (const tplFile of TARGET_TEMPLATES) {
    const src = path.join(SOURCE_ROOT, 'templates', tplFile);
    const dest = path.join(destRoot, 'templates', tplFile);
    if (fs.existsSync(src)) copyFileRespectingPreserve(src, dest, `templates/${tplFile}`, true);
  }

  for (const name of RUNTIME_SCRIPTS) {
    const src = path.join(SOURCE_ROOT, 'scripts', name);
    const dest = path.join(destRoot, 'scripts', name);
    if (fs.existsSync(src)) copyFileRespectingPreserve(src, dest, `scripts/${name}`, force);
  }

  const ciSrc = path.join(SOURCE_ROOT, '.github', 'workflows', 'ci.yml');
  const ciDest = path.join(destRoot, '.github', 'workflows', 'ci.yml');
  if (fs.existsSync(ciSrc)) copyFileRespectingPreserve(ciSrc, ciDest, '.github/workflows/ci.yml', force);

  for (const sh of ['run-env.sh', 'setup-system.sh']) {
    const p = path.join(destRoot, 'scripts', sh);
    if (fs.existsSync(p)) fs.chmodSync(p, 0o755);
  }

  for (const file of ['pixi.toml', 'CUSTOM_INSTRUCTIONS.txt']) {
    const src = path.join(SOURCE_ROOT, file);
    const dest = path.join(destRoot, file);
    if (fs.existsSync(src) && (force || !fs.existsSync(dest))) fs.copyFileSync(src, dest);
  }

  const envTpl = path.join(SOURCE_ROOT, 'templates', '.env.example.template');
  const envDest = path.join(destRoot, '.env.example');
  if (fs.existsSync(envTpl) && !fs.existsSync(envDest)) {
    fs.copyFileSync(envTpl, envDest);
  }

  const templateDocs = [
    ['AGENTS.template.md', 'AGENTS.md'],
    ['AGENTS.template.md', 'GEMINI.md'],
    ['REVIEW.template.md', 'REVIEW.md'],
    ['PROGRESS.template.md', 'PROGRESS.md'],
    ['LEARNINGS.template.md', 'LEARNINGS.md'],
  ];
  for (const [tplName, destName] of templateDocs) {
    const tpl = path.join(SOURCE_ROOT, 'templates', tplName);
    const dest = path.join(destRoot, destName);
    if (!fs.existsSync(dest) && fs.existsSync(tpl)) {
      fs.copyFileSync(tpl, dest);
    }
  }

  const pkgPath = path.join(destRoot, 'package.json');
  let pkgMerged = false;
  if (fs.existsSync(pkgPath)) {
    let pkg;
    try {
      pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    } catch (parseErr) {
      throw new Error(`Invalid JSON in ${pkgPath}: ${parseErr.message}`);
    }
    pkg.scripts = pkg.scripts || {};
    if (!pkg.scripts.prebuild) {
      pkg.scripts.prebuild = PREBUILD_HOOK;
      pkgMerged = true;
    } else {
      const missingHooks = [];
      if (!pkg.scripts.prebuild.includes('floor-guard.mjs')) missingHooks.push('node scripts/floor-guard.mjs --all');
      if (!pkg.scripts.prebuild.includes('studio-gate.mjs')) missingHooks.push('node scripts/studio-gate.mjs');
      if (missingHooks.length) {
        pkg.scripts.prebuild = `${missingHooks.join(' && ')} && ${pkg.scripts.prebuild}`;
        pkgMerged = true;
      }
    }
    for (const [k, v] of Object.entries(OPS_SCRIPTS)) {
      if (!(k in pkg.scripts)) {
        pkg.scripts[k] = v;
        pkgMerged = true;
      }
    }
    if (pkgMerged) fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
  }

  const giPath = path.join(destRoot, '.gitignore');
  const existingGi = fs.existsSync(giPath) ? fs.readFileSync(giPath, 'utf8') : '';
  const existingLines = new Set(existingGi.split(/\r?\n/).map((l) => l.trim()));
  const missing = REQUIRED_GITIGNORE.filter((line) => !existingLines.has(line));
  if (missing.length) {
    const sep = existingGi && !existingGi.endsWith('\n') ? '\n' : '';
    fs.writeFileSync(giPath, `${existingGi}${sep}# the-studio-ai-ops\n${missing.join('\n')}\n`, 'utf8');
  }

  let gitInitialized = false;
  if (gitInit) {
    try {
      execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: destRoot, stdio: 'ignore' });
    } catch (gitErr) {
      void gitErr;
      execFileSync('git', ['init'], { cwd: destRoot, stdio: 'ignore' });
      gitInitialized = true;
    }
  }

  return {
    target: destRoot,
    package_json_merged: pkgMerged,
    git_initialized: gitInitialized,
    installed: ['.gemini/skills/', 'AGENTS.md', 'GEMINI.md', 'REVIEW.md', 'PROGRESS.md', 'LEARNINGS.md', 'scripts/', 'templates/', '.github/workflows/', 'pixi.toml', 'CUSTOM_INSTRUCTIONS.txt', '.env.example', '.gitignore'],
    next_steps: [
      'Ensure CUSTOM_INSTRUCTIONS.txt is set in AI Studio Advanced settings -> System instructions -> Custom instructions',
      'Run Session 1 studio-bootstrap to build specs/ folders, .env.example placeholders, test/lint setup, and pixi.lock',
      'After Session 1 generates .env.example, fill non-empty values in AI Studio -> Settings -> Secrets before GitHub Sync',
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Usage: node scripts/init-project.mjs [target_dir] [--git-init] [--force]');
    process.exit(0);
  }
  const gitInit = args.includes('--git-init');
  const force = args.includes('--force');
  const target = args.find((a) => !a.startsWith('-')) || process.cwd();
  try {
    console.log(JSON.stringify(initProject(target, { gitInit, force }), null, 2));
  } catch (err) {
    console.error(`init-project: ${err.message}`);
    process.exit(1);
  }
}
