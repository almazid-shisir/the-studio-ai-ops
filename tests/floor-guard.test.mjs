import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runFloorGuard, scanDiffText, scanWorkspaceFiles } from '../scripts/floor-guard.mjs';

test('scanDiffText catches suppressions, skipped tests, secret leaks, and iframe cookie bugs', () => {
  const diff = [
    '+++ b/app/api/auth/route.ts',
    '+// @ts-ignore',
    '+const k = process.env.NEXT_PUBLIC_GEMINI_API_KEY;',
    '+const redirect_uri = `https://${req.headers.host}/auth/callback`;',
    '+res.setHeader("Set-Cookie", "sid=1; HttpOnly; Secure; SameSite=None; Partitioned");',
    '+it.skip("auth", () => {});',
  ].join('\n');
  const findings = scanDiffText(diff);
  const rules = findings.map((f) => f.rule);
  assert.ok(rules.includes('ts-suppression'));
  assert.ok(rules.includes('public-secret-leak'));
  assert.ok(rules.includes('host-header-redirect'));
  assert.ok(rules.includes('cookie-partitioned-iframe'));
  assert.ok(rules.includes('skipped-test'));
});

test('scanDiffText catches MDM lazy omissions, private keys, personal paths, and invisible control chars', () => {
  const diff = [
    '+++ b/lib/service.ts',
    '+// ... rest of code goes here',
    '+// TODO: wire real db',
    '+const key = "-----BEGIN RSA PRIVATE KEY-----";',
    '+const devPath = "/home/developer/secret-notes/file.txt";',
    '+const stealth = "abc\u200Bdef";',
  ].join('\n');
  const findings = scanDiffText(diff);
  const rules = findings.map((f) => f.rule);
  assert.ok(rules.includes('lazy-ai-omission'));
  assert.ok(rules.includes('private-key-material'));
  assert.ok(rules.includes('hardcoded-local-dev-path'));
  assert.ok(rules.includes('invisible-control-char'));
});

test('floor-guard allows legitimate NEXT_PUBLIC_FIREBASE_* client config keys', () => {
  const diff = '+++ b/lib/firebase.ts\n+const key = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;\n+const appUrl = process.env.APP_URL;';
  const findings = scanDiffText(diff);
  assert.equal(findings.length, 0);
});

test('runFloorGuard falls back cleanly to workspace-scan when .git is absent (AI Studio /app/applet mode)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-nogit-'));
  try {
    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src', 'bad.ts'), 'export const bad = process.env.NEXT_PUBLIC_CLIENT_SECRET;\n');
    const res = runFloorGuard({ cwd: tmp });
    assert.equal(res.mode, 'workspace-scan');
    assert.equal(res.findings.length, 1);
    assert.equal(res.findings[0].rule, 'public-secret-leak');
    assert.equal(scanWorkspaceFiles(tmp).length, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
