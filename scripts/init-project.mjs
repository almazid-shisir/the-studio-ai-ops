#!/usr/bin/env node
/**
 * init-project.mjs — Non-destructive AI Studio Build + MDM Harness Installer.
 *
 * Installs `.gemini/skills/`, `scripts/`, `templates/`, `.github/workflows/ci.yml`,
 * `AGENTS.md`, `GEMINI.md`, `REVIEW.md`, `PROGRESS.md`, `LEARNINGS.md`, `pixi.toml`,
 * and `CUSTOM_INSTRUCTIONS.txt` WITHOUT overwriting target `Next.js`/`React` source
 * or framework scripts. Injects deterministic `prebuild` and `ops:verify` hooks into `package.json`.
 *
 * Usage:
 *   node scripts/init-project.mjs [target_dir] [--git-init] [--install-local-skill]
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SOURCE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED_GITIGNORE = [
  '.pixi',
  '.gsd/',
  'node_modules/',
  '.next/',
  'dist/',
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
  'ops:eval': 'node scripts/run-evals.mjs --min-rank1 95',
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

export function installLocalSkill(destRoot = path.join(os.homedir(), '.gemini', 'config', 'skills', 'studio-prompt-master')) {
  const src = path.join(SOURCE_ROOT, 'local-skill', 'studio-prompt-master');
  if (!fs.existsSync(src)) throw new Error(`Missing local skill source at ${src}`);
  copyDir(src, destRoot);
  return destRoot;
}

export function initProject(targetDir = process.cwd(), { gitInit = false, installSkill = false, localSkillDest } = {}) {
  const destRoot = path.resolve(targetDir);
  if (destRoot === SOURCE_ROOT) {
    throw new Error('Target directory cannot be the the-studio-ai-ops template repository itself.');
  }
  fs.mkdirSync(destRoot, { recursive: true });

  for (const sub of ['.gemini/skills', 'scripts', 'templates', 'evals/cases', '.github/workflows']) {
    const src = path.join(SOURCE_ROOT, sub);
    if (fs.existsSync(src)) copyDir(src, path.join(destRoot, sub));
  }

  for (const sh of ['run-env.sh', 'setup-system.sh', 'bootstrap.sh']) {
    const p = path.join(destRoot, 'scripts', sh);
    if (fs.existsSync(p)) fs.chmodSync(p, 0o755);
  }

  for (const file of ['.env.example', 'pixi.toml', 'CUSTOM_INSTRUCTIONS.txt']) {
    const src = path.join(SOURCE_ROOT, file);
    const dest = path.join(destRoot, file);
    if (fs.existsSync(src) && !fs.existsSync(dest)) fs.copyFileSync(src, dest);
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
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    pkg.scripts = pkg.scripts || {};
    if (!pkg.scripts.prebuild) {
      pkg.scripts.prebuild = PREBUILD_HOOK;
      pkgMerged = true;
    } else if (!pkg.scripts.prebuild.includes('floor-guard.mjs')) {
      pkg.scripts.prebuild = `${PREBUILD_HOOK} && ${pkg.scripts.prebuild}`;
      pkgMerged = true;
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
    } catch {
      execFileSync('git', ['init'], { cwd: destRoot, stdio: 'ignore' });
      gitInitialized = true;
    }
  }

  const localSkillInstalled = installSkill ? installLocalSkill(localSkillDest) : null;

  return {
    target: destRoot,
    package_json_merged: pkgMerged,
    git_initialized: gitInitialized,
    local_skill_installed: localSkillInstalled,
    installed: ['.gemini/skills/', 'AGENTS.md', 'GEMINI.md', 'REVIEW.md', 'PROGRESS.md', 'LEARNINGS.md', 'scripts/', 'templates/', 'evals/cases/', '.github/workflows/', 'pixi.toml', 'CUSTOM_INSTRUCTIONS.txt', '.env.example', '.gitignore'],
    next_steps: [
      'Ensure CUSTOM_INSTRUCTIONS.txt is set in AI Studio Advanced settings -> System instructions -> Custom instructions',
      'Fill needed tokens in Settings -> Secrets (populated from .env.example)',
      'Run Session 1 studio-bootstrap to create specs/ folders and pixi.lock before GitHub Sync',
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const installOnly = args.includes('--install-local-skill-only');
  const installSkill = args.includes('--install-local-skill');
  const gitInit = args.includes('--git-init');
  const target = args.find((a) => !a.startsWith('-')) || process.cwd();
  try {
    if (installOnly) {
      console.log(JSON.stringify({ installed: installLocalSkill() }, null, 2));
    } else {
      console.log(JSON.stringify(initProject(target, { gitInit, installSkill }), null, 2));
    }
  } catch (err) {
    console.error(`init-project: ${err.message}`);
    process.exit(1);
  }
}
