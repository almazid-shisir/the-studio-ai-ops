import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkDisjointOwnedPaths, lockSpecs, runStudioGate, topologicalSort } from '../scripts/studio-gate.mjs';
import { runTier1And2 } from '../scripts/run-evals.mjs';
import { initProject } from '../scripts/init-project.mjs';

test('topologicalSort orders dependencies and rejects cycles', () => {
  const sorted = topologicalSort([
    { id: 'ui', depends_on: ['api'] },
    { id: 'api', depends_on: [] },
  ]);
  assert.deepEqual(sorted.map((s) => s.id), ['api', 'ui']);
  assert.throws(() => topologicalSort([
    { id: 'a', depends_on: ['b'] },
    { id: 'b', depends_on: ['a'] },
  ]), /cycle/i);
});

test('checkDisjointOwnedPaths detects overlapping globs', () => {
  const overlaps = checkDisjointOwnedPaths([
    { id: 'a', owned_paths: ['app/api/**'] },
    { id: 'b', owned_paths: ['app/api/**'] },
  ]);
  assert.equal(overlaps.length, 1);
});

test('lockSpecs and runStudioGate validate clean specs, catch drift, and probe healthUrl', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-gate-'));
  try {
    fs.mkdirSync(path.join(tmp, '.planning'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'segments', 'core'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), '# Agents\n');
    fs.writeFileSync(path.join(tmp, 'segments', 'core', 'SPEC.md'), '# Core Spec\n');
    fs.writeFileSync(path.join(tmp, 'segments', 'core', 'CONSTRAINTS.md'), '# Constraints\n');
    fs.writeFileSync(path.join(tmp, 'segments', 'manifest.json'), JSON.stringify({
      project_name: 'demo',
      segments: [{ id: 'core', depends_on: [], owned_paths: ['app/core/**'] }],
    }));
    fs.writeFileSync(path.join(tmp, '.planning', 'stage1-gate.json'), JSON.stringify({ status: 'APPROVED' }));

    lockSpecs(tmp);
    const okRes = await runStudioGate({
      cwd: tmp,
      healthUrl: 'http://127.0.0.1:3000/api/health',
      fetchImpl: async () => new Response('ok', { status: 200 }),
    });
    assert.equal(okRes.ok, true, `Unexpected errors: ${okRes.errors.join('; ')}`);

    // Mutate SPEC.md after lock -> must catch drift
    fs.writeFileSync(path.join(tmp, 'segments', 'core', 'SPEC.md'), '# Drifted\n');
    const driftRes = await runStudioGate({ cwd: tmp });
    assert.equal(driftRes.ok, false);
    assert.match(driftRes.errors.join('\n'), /Spec drift/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('initProject preserves framework Next.js package.json scripts and installs overlay non-destructively', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'init-overlay-'));
  const skillDest = fs.mkdtempSync(path.join(os.tmpdir(), 'local-skill-dest-'));
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'my-nextjs-app',
      scripts: { dev: 'next dev -p 3000', build: 'next build', lint: 'next lint' },
    }, null, 2));

    const out = initProject(tmp, { installSkill: true, localSkillDest: skillDest });
    assert.equal(out.package_json_merged, true);
    assert.ok(fs.existsSync(path.join(tmp, '.gemini', 'skills', 'studio-spec-discuss', 'SKILL.md')));
    assert.ok(fs.existsSync(path.join(tmp, 'AGENTS.md')));
    assert.ok(fs.existsSync(path.join(tmp, 'pixi.toml')));
    assert.ok(fs.existsSync(path.join(tmp, 'scripts', 'run-env.sh')));
    assert.ok(fs.existsSync(path.join(tmp, '.github', 'workflows', 'ci.yml')));
    assert.ok(fs.existsSync(path.join(skillDest, 'SKILL.md')));

    const pkg = JSON.parse(fs.readFileSync(path.join(tmp, 'package.json'), 'utf8'));
    assert.equal(pkg.scripts.dev, 'next dev -p 3000');
    assert.equal(pkg.scripts.build, 'next build');
    assert.ok(pkg.scripts['ops:gate']);

    const gi = fs.readFileSync(path.join(tmp, '.gitignore'), 'utf8');
    assert.ok(gi.includes('.pixi'));
    assert.ok(gi.includes('!.gemini/'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(skillDest, { recursive: true, force: true });
  }
});

test('Tier 1 & Tier 2 evals for .gemini/skills pass >= 95% rank-1 accuracy', () => {
  const res = runTier1And2({ minRank1: 95 });
  assert.equal(res.ok, true, `Eval errors: ${res.errors.join('; ')}`);
  assert.equal(res.skills_count, 7);
  assert.ok(res.rank1_pct >= 95);
});
