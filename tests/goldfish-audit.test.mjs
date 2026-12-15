import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runGoldfishAudit } from '../scripts/goldfish-audit.mjs';

test('runGoldfishAudit executes 3 stateless API calls safely without exposing keys or deprecated sampling fields', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'goldfish-test-'));
  try {
    fs.mkdirSync(path.join(tmp, 'segments', 'api'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'segments', 'api', 'SPEC.md'), '# API Spec\n## Objective\nTest.\n');
    fs.writeFileSync(path.join(tmp, 'segments', 'api', 'CONSTRAINTS.md'), '# Constraints\n');
    fs.writeFileSync(path.join(tmp, 'segments', 'manifest.json'), JSON.stringify({ segments: [{ id: 'api' }] }));

    const calls = [];
    const fakeFetch = async (url, init) => {
      calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: '- [Nit] Clear spec structure.' }] } }],
      }), { status: 200 });
    };

    const res = await runGoldfishAudit({
      cwd: tmp,
      apiKey: 'AIzaTestSecretNeverLog999',
      fetchImpl: fakeFetch,
    });

    assert.equal(res.ok, true);
    assert.equal(res.lenses, 3);
    assert.equal(calls.length, 3);
    for (const c of calls) {
      assert.equal(c.url.includes('AIzaTestSecretNeverLog999'), false);
      assert.equal(c.headers['x-goog-api-key'], 'AIzaTestSecretNeverLog999');
      assert.equal('generationConfig' in c.body, false);
    }
    const report = fs.readFileSync(path.join(tmp, 'spec_review_report.md'), 'utf8');
    assert.equal(report.includes('AIzaTestSecretNeverLog999'), false);
    assert.match(report, /Clarity Auditor/);
    assert.match(report, /Design & AI Studio Risk Critic/);
    assert.match(report, /Implementation Readiness Auditor/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
