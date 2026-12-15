import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runGoldfishAudit } from '../scripts/goldfish-audit.mjs';

test('runGoldfishAudit audits v2 specs/ and single files, redacts leaked keys on network & HTTP errors, and rejects missing/invalid state', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'goldfish-test-'));
  try {
    await assert.rejects(runGoldfishAudit({ cwd: tmp, apiKey: '' }), /Missing GEMINI_API_KEY/);
    await assert.rejects(runGoldfishAudit({ cwd: tmp, apiKey: 'AIzaValid1234', fetchImpl: async () => new Response('{}') }), /No spec content found/);

    fs.mkdirSync(path.join(tmp, 'specs', '01-api'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'specs', '00-architecture.md'), '# Architecture\n');
    fs.writeFileSync(path.join(tmp, 'specs', '01-api', 'SPEC.md'), '# API Spec\n## Objective\nTest.\n');
    fs.writeFileSync(path.join(tmp, 'specs', '01-api', 'PROMPT.md'), '# Prompt\n');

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
    assert.equal(fs.readFileSync(path.join(tmp, 'spec_review_report.md'), 'utf8').includes('AIzaTestSecretNeverLog999'), false);

    // Single-file explicit --spec path works cleanly
    fs.writeFileSync(path.join(tmp, 'SINGLE_SPEC.md'), '# Standalone Spec\n');
    const singleRes = await runGoldfishAudit({
      cwd: tmp,
      specPath: 'SINGLE_SPEC.md',
      outPath: 'single_report.md',
      apiKey: 'AIzaSingleKey9999',
      fetchImpl: fakeFetch,
    });
    assert.equal(singleRes.ok, true);

    await assert.rejects(
      runGoldfishAudit({
        cwd: tmp,
        apiKey: 'AIzaSecretToRedact1234',
        fetchImpl: async () => { throw new Error('socket fail AIzaSecretToRedact1234'); },
      }),
      /\[REDACTED:GEMINI_API_KEY\]/,
    );

    await assert.rejects(
      runGoldfishAudit({
        cwd: tmp,
        apiKey: 'AIzaSecretToRedact1234',
        fetchImpl: async () => new Response(JSON.stringify({ error: { message: 'bad key AIzaSecretToRedact1234' } }), { status: 500 }),
      }),
      /\[REDACTED:GEMINI_API_KEY\]/,
    );

    await assert.rejects(
      runGoldfishAudit({
        cwd: tmp,
        apiKey: 'AIzaSecretToRedact1234',
        fetchImpl: async () => new Response('<html>proxy gateway</html>', { status: 200 }),
      }),
      /invalid JSON on HTTP 200/i,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
