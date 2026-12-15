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
import { globsOverlap } from './checks-before-coding.mjs';

export function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function readJsonSafe(filePath, label, errors) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in ${label}: ${err.message}`);
    return null;
  }
}

export function parseSpecFrontmatter(mdText, fallbackId = '') {
  const result = { id: fallbackId, depends_on: [], owned_paths: [] };
  const match = String(mdText || '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return result;
  let activeListKey = '';
  for (const raw of match[1].split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const itemMatch = line.match(/^-\s+(.+)$/);
    if (itemMatch && activeListKey) {
      result[activeListKey].push(itemMatch[1].trim().replace(/^['"`]|['"`]$/g, ''));
      continue;
    }
    const kvMatch = line.match(/^([A-Za-z0-9_]+)\s*:\s*(.*)$/);
    if (!kvMatch) {
      activeListKey = '';
      continue;
    }
    const key = kvMatch[1];
    const val = kvMatch[2].trim();
    if (key === 'id' && val) {
      result.id = val.replace(/^['"`]|['"`]$/g, '');
      activeListKey = '';
    } else if (key === 'depends_on' || key === 'owned_paths') {
      if (val.startsWith('[') && val.endsWith(']')) {
        result[key] = val
          .slice(1, -1)
          .split(',')
          .map((s) => s.trim().replace(/^['"`]|['"`]$/g, ''))
          .filter(Boolean);
        activeListKey = '';
      } else if (!val) {
        activeListKey = key;
      } else {
        result[key] = [val.replace(/^['"`]|['"`]$/g, '')].filter(Boolean);
        activeListKey = '';
      }
    } else {
      activeListKey = '';
    }
  }
  return result;
}

export function parseProgressEntries(mdText) {
  const entries = new Map();
  const validStatuses = new Set(['PENDING', 'IN_PROGRESS', 'DONE']);
  for (const raw of String(mdText || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith('|')) continue;
    const cols = line
      .split('|')
      .map((c) => c.trim())
      .filter((c, i, arr) => !(i === 0 && c === '') && !(i === arr.length - 1 && c === ''));
    if (cols.length < 4 || /^:?-{2,}:?$/.test(cols[0]) || /^Slice ID$/i.test(cols[0])) continue;
    const sliceId = cols[0].replace(/^`|`$/g, '').trim();
    const folder = cols[1].replace(/^`|`$/g, '').trim();
    const status = cols[3].replace(/^`|`$/g, '').trim().toUpperCase();
    entries.set(sliceId, { folder, status, valid: validStatuses.has(status) });
  }
  return entries;
}

export function topologicalSort(segments, { satisfiedIds = new Set() } = {}) {
  const byId = new Map(segments.map((s) => [s.id, s]));
  const state = new Map();
  const order = [];
  const visit = (id) => {
    if (satisfiedIds.has(id) && !byId.has(id)) return;
    const cur = state.get(id);
    if (cur === 'visiting') throw new Error(`Dependency cycle involving slice "${id}"`);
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
  const claimed = [];
  const overlaps = [];
  const seenPairs = new Set();
  for (const seg of segments) {
    for (const raw of seg.owned_paths || []) {
      const norm = String(raw).replace(/\\/g, '/').replace(/^\.\//, '').trim();
      if (!norm) continue;
      for (const prev of claimed) {
        if (prev.id === seg.id) continue;
        if (globsOverlap(norm, prev.pattern)) {
          const pairKey = [prev.id, seg.id, prev.pattern, norm].sort().join('|');
          if (!seenPairs.has(pairKey)) {
            seenPairs.add(pairKey);
            overlaps.push(`"${prev.pattern}" (${prev.id}) overlaps "${norm}" (${seg.id})`);
          }
        }
      }
      claimed.push({ id: seg.id, pattern: norm });
    }
  }
  return overlaps;
}

export function syncRules(cwd = process.cwd()) {
  const agentsPath = path.join(cwd, 'AGENTS.md');
  const geminiPath = path.join(cwd, 'GEMINI.md');
  if (!fs.existsSync(agentsPath)) throw new Error('Missing canonical AGENTS.md');
  const content = fs.readFileSync(agentsPath, 'utf8');
  fs.writeFileSync(geminiPath, content, 'utf8');
  return { ok: true, synced: 'GEMINI.md' };
}

export function lockSpecs(cwd = process.cwd()) {
  const specsManifest = path.join(cwd, 'specs', 'manifest.json');
  const legacyManifest = path.join(cwd, 'segments', 'manifest.json');
  const manifestPath = fs.existsSync(specsManifest) ? specsManifest : legacyManifest;
  if (!fs.existsSync(manifestPath)) throw new Error('Missing specs/manifest.json (or segments/manifest.json)');
  const errors = [];
  const manifest = readJsonSafe(manifestPath, path.relative(cwd, manifestPath), errors);
  if (!manifest) throw new Error(errors[0]);
  const baseDir = path.dirname(manifestPath);
  const items = manifest.slices || manifest.segments || [];
  for (const item of items) {
    const specFile = path.join(cwd, item.spec_path || path.join(path.basename(baseDir), item.id, 'SPEC.md'));
    if (!fs.existsSync(specFile)) throw new Error(`Missing spec file: ${specFile}`);
    item.spec_sha256 = sha256File(specFile);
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
    warnings.push('Missing root AGENTS.md (run studio-bootstrap or init-project.mjs first).');
  } else if (fs.existsSync(geminiPath)) {
    const aText = fs.readFileSync(agentsPath, 'utf8').replace(/\r\n/g, '\n').trim();
    const gText = fs.readFileSync(geminiPath, 'utf8').replace(/\r\n/g, '\n').trim();
    if (aText !== gText) {
      errors.push('AGENTS.md and GEMINI.md are out of sync. Keep AGENTS.md canonical and run `node scripts/studio-gate.mjs --sync-rules`.');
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
    if (sliceDirs.length === 0) {
      errors.push('specs/ directory contains no vertical slice folders (01-*).');
    }
    const slices = [];
    for (const dir of sliceDirs) {
      const sp = path.join(specsDir, dir, 'SPEC.md');
      const pp = path.join(specsDir, dir, 'PROMPT.md');
      if (!fs.existsSync(sp)) {
        errors.push(`Slice "${dir}" missing SPEC.md`);
        slices.push({ id: dir, depends_on: [], owned_paths: [] });
      } else {
        const meta = parseSpecFrontmatter(fs.readFileSync(sp, 'utf8'), dir);
        if (!meta.id || !meta.owned_paths.length) {
          errors.push(`Slice "${dir}/SPEC.md" must declare YAML frontmatter with id and non-empty owned_paths`);
        }
        slices.push(meta);
      }
      if (!fs.existsSync(pp)) errors.push(`Slice "${dir}" missing PROMPT.md`);
    }
    const seenIds = new Set();
    let hasDuplicateId = false;
    for (const s of slices) {
      if (seenIds.has(s.id)) {
        errors.push(`Duplicate slice id "${s.id}"`);
        hasDuplicateId = true;
      }
      seenIds.add(s.id);
    }

    const specsManifestPath = path.join(specsDir, 'manifest.json');
    let manifestItems = slices;
    if (fs.existsSync(specsManifestPath)) {
      const m = readJsonSafe(specsManifestPath, 'specs/manifest.json', errors);
      if (m) {
        const rawList = m.slices !== undefined ? m.slices : m.segments !== undefined ? m.segments : [];
        if (!Array.isArray(rawList)) {
          errors.push('specs/manifest.json "slices" must be an array');
        } else {
          const byId = new Map();
          for (const s of slices) {
            if (!byId.has(s.id)) byId.set(s.id, s);
          }
          const seenManifestIds = new Set();
          manifestItems = rawList.map((item) => {
            if (!item || typeof item !== 'object' || !item.id) {
              errors.push('specs/manifest.json entry missing valid string id');
              return { id: '', depends_on: [], owned_paths: [] };
            }
            if (seenManifestIds.has(item.id)) {
              errors.push(`Duplicate slice id "${item.id}" in specs/manifest.json`);
              hasDuplicateId = true;
            }
            seenManifestIds.add(item.id);
            const base = byId.get(item.id) || { id: item.id, depends_on: [], owned_paths: [] };
            const sp = path.join(cwd, item.spec_path || path.join('specs', item.id, 'SPEC.md'));
            if (item.spec_sha256) {
              if (!fs.existsSync(sp)) {
                errors.push(`specs/manifest.json references missing spec "${item.spec_path || `specs/${item.id}/SPEC.md`}"`);
              } else {
                const actual = sha256File(sp);
                if (actual !== item.spec_sha256) {
                  errors.push(`Spec drift on "${item.id}": expected ${item.spec_sha256.slice(0, 12)}, got ${actual.slice(0, 12)}`);
                }
              }
            }
            return {
              id: item.id,
              depends_on: Array.isArray(item.depends_on) ? item.depends_on : base.depends_on,
              owned_paths: Array.isArray(item.owned_paths) && item.owned_paths.length ? item.owned_paths : base.owned_paths,
            };
          });
          for (const s of slices) {
            if (!seenManifestIds.has(s.id)) manifestItems.push(s);
          }
        }
      }
    }
    const satisfied = fs.existsSync(path.join(specsDir, '00-architecture.md')) ? new Set(['00-arch']) : new Set();
    try {
      orderedIds = hasDuplicateId ? sliceDirs : topologicalSort(manifestItems, { satisfiedIds: satisfied }).map((s) => s.id);
    } catch (err) {
      errors.push(err.message);
      orderedIds = sliceDirs;
    }
    for (const overlap of checkDisjointOwnedPaths(manifestItems)) {
      errors.push(`Overlapping owned_paths: ${overlap}`);
    }
    const progressPath = path.join(cwd, 'PROGRESS.md');
    if (!fs.existsSync(progressPath)) {
      errors.push('Missing PROGRESS.md while specs/ exists.');
    } else {
      const entries = parseProgressEntries(fs.readFileSync(progressPath, 'utf8'));
      const tracked = new Set([...entries.keys(), ...Array.from(entries.values()).map((v) => v.folder)]);
      for (const dir of sliceDirs) {
        if (!tracked.has(dir) && !tracked.has(`specs/${dir}`)) {
          errors.push(`PROGRESS.md missing Slice Queue row for "${dir}"`);
        }
      }
      for (const [id, info] of entries.entries()) {
        if (!info.valid) errors.push(`PROGRESS.md invalid status "${info.status}" on "${id}"`);
      }
    }
  }

  const legacyManifestPath = path.join(cwd, 'segments', 'manifest.json');
  if (fs.existsSync(legacyManifestPath)) {
    const manifest = readJsonSafe(legacyManifestPath, 'segments/manifest.json', errors);
    if (manifest) {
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
      const gateObj = fs.existsSync(gatePath) ? readJsonSafe(gatePath, '.planning/stage1-gate.json', errors) : null;
      const approved = Boolean(gateObj && gateObj.status === 'APPROVED');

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
  }

  let health = null;
  if (healthUrl) {
    try {
      const fetchOpts = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? { signal: AbortSignal.timeout(10000) }
        : {};
      const res = await fetchImpl(healthUrl, fetchOpts);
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
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Usage: node scripts/studio-gate.mjs [--sync-rules] [--lock] [--health-url <url>]');
    process.exit(0);
  }
  if (args.includes('--sync-rules')) {
    try {
      const res = syncRules();
      console.log(JSON.stringify(res, null, 2));
      process.exit(0);
    } catch (err) {
      console.error(`studio-gate: ${err.message}`);
      process.exit(1);
    }
  }
  if (args.includes('--lock')) {
    try {
      const m = lockSpecs();
      const list = m.slices || m.segments || [];
      console.log(JSON.stringify({ ok: true, locked_segments: list.map((s) => ({ id: s.id, sha256: s.spec_sha256 })) }, null, 2));
      process.exit(0);
    } catch (err) {
      console.error(`studio-gate: ${err.message}`);
      process.exit(1);
    }
  }
  const eqHealth = args.find((a) => a.startsWith('--health-url='));
  const hIdx = args.indexOf('--health-url');
  let healthUrl = '';
  if (eqHealth) {
    healthUrl = eqHealth.slice('--health-url='.length);
    if (!healthUrl || healthUrl.startsWith('-')) {
      console.error('studio-gate: --health-url requires a non-flag URL argument');
      process.exit(1);
    }
  } else if (hIdx >= 0) {
    healthUrl = args[hIdx + 1] || '';
    if (!healthUrl || healthUrl.startsWith('-')) {
      console.error('studio-gate: --health-url requires a non-flag URL argument');
      process.exit(1);
    }
  }
  const unknownFlags = args.filter((a, idx) => a.startsWith('-') && !(hIdx >= 0 && idx === hIdx + 1) && !['--sync-rules', '--lock', '--health-url', '--help', '-h'].includes(a) && !a.startsWith('--health-url='));
  if (unknownFlags.length > 0) {
    console.error(`studio-gate: Unknown flag(s): ${unknownFlags.join(', ')}`);
    process.exit(1);
  }
  const res = await runStudioGate({ healthUrl });
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok ? 0 : 1);
}
