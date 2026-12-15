#!/usr/bin/env node
/**
 * studio-gate.mjs — Spec folder / manifest DAG, AGENTS<->GEMINI parity,
 * floor-guard, and live localhost:3000 verification gate.
 *
 * Supports both Session 1 `specs/` folders (`specs/00-architecture.md` + `specs/0X-slice/`)
 * and legacy `segments/manifest.json`.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { runFloorGuard } from './floor-guard.mjs';

export function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

export function topologicalSort(segments) {
  const byId = new Map(segments.map((s) => [s.id, s]));
  const state = new Map();
  const order = [];
  const visit = (id) => {
    const cur = state.get(id);
    if (cur === 'visiting') throw new Error(`Dependency cycle involving segment "${id}"`);
    if (cur === 'done') return;
    const seg = byId.get(id);
    if (!seg) throw new Error(`Unknown dependency "${id}"`);
    state.set(id, 'visiting');
    for (const dep of seg.depends_on || []) visit(dep);
    state.set(id, 'done');
    order.push(seg);
  };
  for (const s of segments) visit(s.id);
  return order;
}

export function checkDisjointOwnedPaths(segments) {
  const owners = new Map();
  const overlaps = [];
  for (const seg of segments) {
    for (const raw of seg.owned_paths || []) {
      const norm = String(raw).replace(/\\/g, '/').replace(/^\.\//, '');
      if (owners.has(norm) && owners.get(norm) !== seg.id) {
        overlaps.push(`"${norm}" claimed by both "${owners.get(norm)}" and "${seg.id}"`);
      }
      owners.set(norm, seg.id);
    }
  }
  return overlaps;
}

export function lockSpecs(cwd = process.cwd()) {
  const manifestPath = path.join(cwd, 'segments', 'manifest.json');
  if (!fs.existsSync(manifestPath)) throw new Error('Missing segments/manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  for (const seg of manifest.segments || []) {
    const specFile = path.join(cwd, seg.spec_path || path.join('segments', seg.id, 'SPEC.md'));
    if (!fs.existsSync(specFile)) throw new Error(`Missing spec file: ${specFile}`);
    seg.spec_sha256 = sha256File(specFile);
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

export async function runStudioGate({ cwd = process.cwd(), healthUrl = '', fetchImpl = fetch } = {}) {
  const errors = [];
  const warnings = [];

  const agentsPath = path.join(cwd, 'AGENTS.md');
  const geminiPath = path.join(cwd, 'GEMINI.md');
  if (!fs.existsSync(agentsPath)) {
    warnings.push('Missing root AGENTS.md (AI Studio Custom instructions expects AGENTS.md when initialized).');
  } else if (fs.existsSync(geminiPath)) {
    const aText = fs.readFileSync(agentsPath, 'utf8').replace(/\r\n/g, '\n').trim();
    const gText = fs.readFileSync(geminiPath, 'utf8').replace(/\r\n/g, '\n').trim();
    if (aText !== gText) {
      errors.push('AGENTS.md and GEMINI.md are out of sync. Keep AGENTS.md as source and sync GEMINI.md.');
    }
  }

  const floor = runFloorGuard({ cwd, allFiles: true });
  for (const f of floor.findings) {
    errors.push(`floor-guard [${f.rule}] ${f.file}:${f.line || '?'} -> ${f.snippet}`);
  }

  let orderedIds = [];
  const specsDir = path.join(cwd, 'specs');
  if (fs.existsSync(specsDir)) {
    if (!fs.existsSync(path.join(specsDir, '00-architecture.md'))) {
      errors.push('specs/ directory missing 00-architecture.md');
    }
    const sliceDirs = fs.readdirSync(specsDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('_') && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    orderedIds = sliceDirs;
    for (const dir of sliceDirs) {
      if (!fs.existsSync(path.join(specsDir, dir, 'SPEC.md'))) errors.push(`Slice "${dir}" missing SPEC.md`);
      if (!fs.existsSync(path.join(specsDir, dir, 'PROMPT.md'))) errors.push(`Slice "${dir}" missing PROMPT.md`);
    }
  }

  const manifestPath = path.join(cwd, 'segments', 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const segs = manifest.segments || [];
    try {
      orderedIds = topologicalSort(segs).map((s) => s.id);
    } catch (err) {
      errors.push(err.message);
    }
    for (const overlap of checkDisjointOwnedPaths(segs)) {
      errors.push(`Overlapping owned_paths: ${overlap}`);
    }
    const gatePath = path.join(cwd, '.planning', 'stage1-gate.json');
    const approved = fs.existsSync(gatePath) && JSON.parse(fs.readFileSync(gatePath, 'utf8')).status === 'APPROVED';

    for (const seg of segs) {
      const specFile = path.join(cwd, seg.spec_path || path.join('segments', seg.id, 'SPEC.md'));
      const consFile = path.join(cwd, seg.constraints_path || path.join('segments', seg.id, 'CONSTRAINTS.md'));
      if (!fs.existsSync(specFile)) errors.push(`Segment "${seg.id}" missing SPEC.md`);
      if (!fs.existsSync(consFile)) errors.push(`Segment "${seg.id}" missing CONSTRAINTS.md`);
      if (approved && seg.spec_sha256 && fs.existsSync(specFile)) {
        const actual = sha256File(specFile);
        if (actual !== seg.spec_sha256) {
          errors.push(`Spec drift on "${seg.id}": expected ${seg.spec_sha256.slice(0, 12)}, got ${actual.slice(0, 12)}`);
        }
      }
    }
  }

  let health = null;
  if (healthUrl) {
    try {
      const res = await fetchImpl(healthUrl);
      health = { url: healthUrl, status: res.status, ok: res.ok };
      if (!res.ok) errors.push(`Health check failed: ${healthUrl} returned HTTP ${res.status}`);
    } catch (err) {
      health = { url: healthUrl, status: 0, ok: false, error: err.message };
      errors.push(`Health check unreachable (${healthUrl}): ${err.message}`);
    }
  }

  return {
    ok: errors.length === 0,
    ordered_segments: orderedIds,
    floor_findings: floor.findings.length,
    health,
    warnings,
    errors,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.includes('--lock')) {
    const m = lockSpecs();
    console.log(JSON.stringify({ ok: true, locked_segments: (m.segments || []).map((s) => ({ id: s.id, sha256: s.spec_sha256 })) }, null, 2));
    process.exit(0);
  }
  const hIdx = args.indexOf('--health-url');
  const healthUrl = hIdx >= 0 ? args[hIdx + 1] : '';
  const res = await runStudioGate({ healthUrl });
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok ? 0 : 1);
}
