import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkDisjointOwnedPaths, lockSpecs, runStudioGate, syncRules, topologicalSort } from '../scripts/studio-gate.mjs';
import { runTier1And2 } from '../scripts/run-evals.mjs';
import { initProject } from '../scripts/init-project.mjs';
import { globsOverlap, matchTriggeredChecks } from '../scripts/checks-before-coding.mjs';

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

test('checkDisjointOwnedPaths detects exact/nested overlaps while allowing disjoint wildcard files', () => {
  const overlaps = checkDisjointOwnedPaths([
    { id: 'a', owned_paths: ['app/api/**'] },
    { id: 'b', owned_paths: ['app/api/auth/**'] },
  ]);
  assert.equal(overlaps.length, 1);

  const clean = checkDisjointOwnedPaths([
    { id: 'a', owned_paths: ['app/api/**'] },
    { id: 'b', owned_paths: ['app/dashboard/page.tsx'] },
    { id: 'c', owned_paths: ['src/auth-*.ts'] },
    { id: 'd', owned_paths: ['src/billing-*.ts'] },
  ]);
  assert.equal(clean.length, 0);
});

test('globsOverlap & checks-before-coding handle quoted comma lists, ?, src/**, dirs, API-vs-page, and untagged REVIEW.md', () => {
  assert.equal(globsOverlap('src/**', 'src/components/**'), true);
  assert.equal(globsOverlap('lib/adapters', 'lib/**'), true);
  assert.equal(globsOverlap('**', 'app/api/**'), true);
  assert.equal(globsOverlap('app/api/**', 'app/**/page.tsx'), false);
  assert.equal(globsOverlap('*.test.ts', '*.spec.ts'), false);
  assert.equal(globsOverlap('src/v?.ts', 'src/v1.ts'), true);
  assert.equal(globsOverlap('src/v?.ts', 'src/v12.ts'), false);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cbc-test-'));
  try {
    fs.writeFileSync(path.join(tmp, 'REVIEW.md'), [
      '# Review',
      '## Global',
      '- **Triggered by:** **',
      '- [ ] Always check',
      '## API',
      '- **Triggered by:** app/api/**',
      '- [ ] API origin rule',
      '## UI',
      '- **Triggered by:** components/**',
      '- [ ] UI accessibility',
    ].join('\n'));
    const quotedMulti = matchTriggeredChecks(['app/api/auth/route.ts, components/Header.tsx'], { cwd: tmp });
    assert.equal(quotedMulti.ok, true);
    assert.equal(quotedMulti.matched_sections.length, 3);

    fs.appendFileSync(path.join(tmp, 'REVIEW.md'), '\n## Untagged Gate\n- [ ] Should fail\n');
    const bad = matchTriggeredChecks(['src/app.ts'], { cwd: tmp });
    assert.equal(bad.ok, false);
    assert.deepEqual(bad.untagged_sections, ['Untagged Gate']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('runStudioGate enforces specs/ frontmatter, 00-arch dep tolerance, unique slice IDs, PROGRESS.md alignment, specs/manifest.json drift & merge, and --sync-rules', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-specs-'));
  try {
    fs.mkdirSync(path.join(tmp, 'specs', '01-auth'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), '# Rules\n');
    fs.writeFileSync(path.join(tmp, 'GEMINI.md'), '# Rules\n');
    fs.writeFileSync(path.join(tmp, 'specs', '00-architecture.md'), '# Arch\n');
    fs.writeFileSync(path.join(tmp, 'specs', '01-auth', 'SPEC.md'), '---\nid: 01-auth\ndepends_on: [00-arch]\nowned_paths:\n  - app/api/auth/**\n---\n# Spec\n');
    fs.writeFileSync(path.join(tmp, 'specs', '01-auth', 'PROMPT.md'), '# Prompt\n');
    fs.writeFileSync(path.join(tmp, 'PROGRESS.md'), '| Slice ID | Folder | `depends_on` | Status |\n|:---|---|---:|:---:|\n| `01-auth` | `specs/01-auth` | `-` | `PENDING` |\n');

    const okRes = await runStudioGate({ cwd: tmp });
    assert.equal(okRes.ok, true, `Unexpected errors: ${okRes.errors.join('; ')}`);
    assert.deepEqual(okRes.ordered_segments, ['01-auth']);

    // specs/manifest.json merge retains SPEC.md owned_paths & checks spec_sha256 drift
    fs.writeFileSync(path.join(tmp, 'specs', 'manifest.json'), JSON.stringify({ slices: [{ id: '01-auth' }] }));
    lockSpecs(tmp);
    const lockOk = await runStudioGate({ cwd: tmp });
    assert.equal(lockOk.ok, true, `Unexpected lock errors: ${lockOk.errors.join('; ')}`);

    fs.writeFileSync(path.join(tmp, 'specs', '01-auth', 'SPEC.md'), '---\nid: 01-auth\ndepends_on: [00-arch]\nowned_paths:\n  - app/api/auth/**\n---\n# Tampered\n');
    const shaDrift = await runStudioGate({ cwd: tmp });
    assert.equal(shaDrift.ok, false);
    assert.match(shaDrift.errors.join('\n'), /Spec drift on "01-auth"/);
    fs.rmSync(path.join(tmp, 'specs', 'manifest.json'));

    fs.writeFileSync(path.join(tmp, 'GEMINI.md'), '# Drifted\n');
    const driftRes = await runStudioGate({ cwd: tmp });
    assert.equal(driftRes.ok, false);
    assert.match(driftRes.errors.join('\n'), /out of sync/i);

    syncRules(tmp);
    const fixedRes = await runStudioGate({ cwd: tmp });
    assert.equal(fixedRes.ok, true);

    fs.mkdirSync(path.join(tmp, 'specs', '02-users'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'specs', '02-users', 'SPEC.md'), '---\nid: 01-auth\ndepends_on: []\nowned_paths:\n  - app/api/**\n---\n# Dup ID\n');
    fs.writeFileSync(path.join(tmp, 'specs', '02-users', 'PROMPT.md'), '# Prompt\n');
    fs.writeFileSync(path.join(tmp, 'specs', 'manifest.json'), JSON.stringify({ slices: [{ id: '01-auth' }] }));
    const dupRes = await runStudioGate({ cwd: tmp });
    assert.equal(dupRes.ok, false);
    assert.match(dupRes.errors.join('\n'), /Duplicate slice id "01-auth"/);

    fs.writeFileSync(path.join(tmp, 'specs', 'manifest.json'), JSON.stringify({ slices: 'not-an-array' }));
    const badManifest = await runStudioGate({ cwd: tmp });
    assert.equal(badManifest.ok, false);
    assert.match(badManifest.errors.join('\n'), /"slices" must be an array/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('lockSpecs and runStudioGate validate manifest specs, drift, and probe healthUrl failures cleanly', async () => {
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

    const badHealth = await runStudioGate({
      cwd: tmp,
      healthUrl: 'http://127.0.0.1:3000/api/health',
      fetchImpl: async () => new Response('fail', { status: 503 }),
    });
    assert.equal(badHealth.ok, false);
    assert.match(badHealth.errors.join('\n'), /HTTP 503/);

    fs.writeFileSync(path.join(tmp, 'segments', 'core', 'SPEC.md'), '# Drifted\n');
    const driftRes = await runStudioGate({ cwd: tmp });
    assert.equal(driftRes.ok, false);
    assert.match(driftRes.errors.join('\n'), /Spec drift/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('initProject installs lean target overlay without bootstrapper/evals/secret leaks and preserves customizations', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'init-overlay-'));
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'my-nextjs-app',
      scripts: { dev: 'next dev -p 3000', build: 'next build', lint: 'next lint', prebuild: 'node scripts/floor-guard.mjs --all' },
    }, null, 2));
    fs.mkdirSync(path.join(tmp, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'scripts', 'setup-system.sh'), '#!/usr/bin/env bash\nAPT_PACKAGES=("ffmpeg")\n');

    const out = initProject(tmp);
    assert.equal(out.package_json_merged, true);
    assert.ok(fs.existsSync(path.join(tmp, '.gemini', 'skills', 'studio-bootstrap', 'SKILL.md')));
    assert.equal(fs.existsSync(path.join(tmp, 'evals')), false);
    assert.equal(fs.existsSync(path.join(tmp, 'scripts', 'run-evals.mjs')), false);
    assert.equal(fs.existsSync(path.join(tmp, 'scripts', 'goldfish-audit.mjs')), false);
    assert.equal(fs.existsSync(path.join(tmp, 'scripts', 'bootstrap.sh')), false);
    assert.equal(fs.existsSync(path.join(tmp, 'scripts', 'init-project.mjs')), false);
    assert.ok(fs.existsSync(path.join(tmp, 'templates', 'ARCH.template.md')));
    assert.ok(fs.existsSync(path.join(tmp, 'templates', 'SPEC.template.md')));
    assert.ok(fs.existsSync(path.join(tmp, 'templates', 'PROMPT.template.md')));
    assert.equal(fs.existsSync(path.join(tmp, 'templates', '.env.example.template')), false);

    assert.match(fs.readFileSync(path.join(tmp, 'scripts', 'setup-system.sh'), 'utf8'), /ffmpeg/);
    const pkg = JSON.parse(fs.readFileSync(path.join(tmp, 'package.json'), 'utf8'));
    assert.ok(pkg.scripts.prebuild.includes('floor-guard.mjs'));
    assert.ok(pkg.scripts.prebuild.includes('studio-gate.mjs'));

    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), '# Custom App Agents\n');
    fs.writeFileSync(path.join(tmp, '.env.example'), 'CUSTOM_KEY=\n');
    initProject(tmp);
    assert.equal(fs.readFileSync(path.join(tmp, 'AGENTS.md'), 'utf8'), '# Custom App Agents\n');
    assert.equal(fs.readFileSync(path.join(tmp, '.env.example'), 'utf8'), 'CUSTOM_KEY=\n');

    const gi = fs.readFileSync(path.join(tmp, '.gitignore'), 'utf8');
    assert.ok(gi.includes('.playwright-cli/'));
    assert.ok(gi.includes('!.gemini/'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Tier 1 & Tier 2 evals pass >= 95% rank-1 accuracy and reject invalid minRank1', () => {
  const res = runTier1And2({ minRank1: 95 });
  assert.equal(res.ok, true, `Eval errors: ${res.errors.join('; ')}`);
  assert.equal(res.skills_count, 7);
  assert.ok(res.rank1_pct >= 95);

  const bad = runTier1And2({ minRank1: Number.NaN });
  assert.equal(bad.ok, false);
});
