import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { runFloorGuard, scanDiffText, scanWorkspaceFiles, shouldScanFile } from '../scripts/floor-guard.mjs';

test('scanDiffText catches suppressions, ++ lines, un-semicoloned multi-line cookies/redirects, NextResponse.redirect req.url, and Python slop', () => {
  const diff = [
    '+++ b/app/api/auth/route.ts',
    '+// @ts-ignore',
    '+++count; // TODO: fix counter',
    '+const k = process.env.NEXT_PUBLIC_GEMINI_API_KEY;',
    '+const supa = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;',
    '+const stripe = import.meta.env.VITE_STRIPE_SECRET_KEY;',
    '+const mlRedirect = NextResponse.redirect(',
    '+  new URL("/login", req.url)',
    '+)',
    '+const mlUri = redirectUri',
    '+const mlHost = req.headers.host',
    '+cookies().set("sid", "1", {',
    '+  partitioned: true,',
    '+  httpOnly: true,',
    '+  sameSite: "none",',
    '+});',
    '+it.skip("auth", () => {});',
    '+++ b/app/components/Card.tsx',
    '+const hashHref = "href=#todo";',
    '+++ b/scripts/worker.py',
    '+# TODO: finish parser',
    '+def todo():',
    '+    raise NotImplementedError("stub")',
  ].join('\n');
  const findings = scanDiffText(diff);
  const rules = findings.map((f) => f.rule);
  assert.ok(rules.includes('ts-suppression'));
  assert.ok(findings.some((f) => f.rule === 'lazy-ai-omission' && f.snippet.includes('++count')));
  assert.ok(findings.some((f) => f.rule === 'public-secret-leak' && f.snippet.includes('VITE_STRIPE_SECRET_KEY')));
  assert.ok(findings.some((f) => f.rule === 'public-secret-leak' && f.snippet.includes('SUPABASE_SERVICE_ROLE_KEY')));
  assert.ok(findings.some((f) => f.rule === 'host-header-redirect' && f.snippet.includes('NextResponse.redirect')));
  assert.ok(findings.some((f) => f.rule === 'host-header-redirect' && f.snippet.includes('redirectUri')));
  assert.ok(rules.includes('cookie-partitioned-iframe'));
  assert.ok(rules.includes('skipped-test'));
  assert.equal(findings.some((f) => f.file === 'app/components/Card.tsx'), false);
  assert.ok(findings.some((f) => f.rule === 'lazy-ai-omission' && f.file === 'scripts/worker.py'));
  assert.ok(findings.some((f) => f.rule === 'unimplemented-stub' && f.file === 'scripts/worker.py'));
});

test('scanDiffText separates hunks, skips markdown/minified bundles, scans nested docs/templates, and checks exact root paths', () => {
  const diff = [
    '+++ b/README.md',
    '+// TODO: this is markdown docs',
    '+++ b/dist/bundle.min.js',
    '+// TODO: minified output',
    '+++ b/app/docs/page.tsx',
    '+// TODO: nested docs route SHOULD be scanned',
    '+++ b/app/floor-guard.mjs',
    '+// TODO: real violation in user app file sharing basename',
  ].join('\n');
  const findings = scanDiffText(diff);
  assert.equal(shouldScanFile('README.md'), false);
  assert.equal(shouldScanFile('public/app.min.js'), false);
  assert.equal(shouldScanFile('scripts/floor-guard.mjs'), false);
  assert.equal(shouldScanFile('docs/guide.ts'), false);
  assert.equal(shouldScanFile('app/docs/page.tsx'), true);
  assert.equal(shouldScanFile('app/floor-guard.mjs'), true);
  assert.equal(findings.length, 2);
});

test('floor-guard permits Bengali ZWNJ/ZWJ and emoji ZWJ while blocking CVE-2021-42574 bidi & ALM', () => {
  const safeDiff = [
    '+++ b/components/Greeting.tsx',
    '+const label = "ক\u200Dষ\u200C র\u200D্যা বাংলা টেক্সট 👨\u200D💻";',
    '+const fb = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;',
    '+const appUrl = process.env.APP_URL;',
  ].join('\n');
  assert.equal(scanDiffText(safeDiff).length, 0);

  const evilDiff = [
    '+++ b/lib/service.ts',
    '+const stealth = "abc\u200Bdef";',
    '+const bidi = "user\u202Eadmin";',
    '+const alm = "x\u061Cy";',
    '+/* TODO */ const x = 1;',
  ].join('\n');
  const findings = scanDiffText(evilDiff);
  assert.equal(findings.filter((f) => f.rule === 'invisible-control-char').length, 3);
  assert.ok(findings.some((f) => f.rule === 'lazy-ai-omission'));
});

test('runFloorGuard scans changed tracked + staged + untracked files directly (including non-ASCII paths) and rejects invalid git range', () => {
  const tmpNoGit = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-nogit-'));
  const tmpGit = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-git-'));
  try {
    fs.mkdirSync(path.join(tmpNoGit, 'app', 'templates'), { recursive: true });
    fs.writeFileSync(path.join(tmpNoGit, 'app', 'templates', 'bad.ts'), 'export const bad = process.env.NEXT_PUBLIC_CLIENT_SECRET;\n');
    const res = runFloorGuard({ cwd: tmpNoGit });
    assert.equal(res.mode, 'workspace-scan');
    assert.equal(res.findings.length, 1);
    assert.equal(scanWorkspaceFiles(tmpNoGit).length, 1);

    execFileSync('git', ['init'], { cwd: tmpGit, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: tmpGit, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: tmpGit, stdio: 'ignore' });
    fs.writeFileSync(path.join(tmpGit, 'ok.ts'), 'export const ok = 1;\n');
    execFileSync('git', ['add', 'ok.ts'], { cwd: tmpGit, stdio: 'ignore' });
    fs.writeFileSync(path.join(tmpGit, 'ok.ts'), 'export const leak1 = process.env.REACT_APP_ADMIN_KEY;\n');
    fs.writeFileSync(path.join(tmpGit, 'বাংলা.ts'), 'export const leak2 = process.env.VITE_DB_SECRET_KEY;\n');
    const unbornRes = runFloorGuard({ cwd: tmpGit });
    assert.equal(unbornRes.mode, 'git-diff');
    assert.equal(unbornRes.findings.length, 2);

    execFileSync('git', ['add', 'ok.ts'], { cwd: tmpGit, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'c1'], { cwd: tmpGit, stdio: 'ignore' });
    execFileSync('git', ['add', 'বাংলা.ts'], { cwd: tmpGit, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'c2'], { cwd: tmpGit, stdio: 'ignore' });
    const rangeRes = runFloorGuard({ cwd: tmpGit, range: 'HEAD~1..HEAD' });
    assert.equal(rangeRes.mode, 'git-diff');
    assert.equal(rangeRes.findings.length, 1);
    assert.equal(rangeRes.findings[0].file, 'বাংলা.ts');

    assert.throws(() => runFloorGuard({ cwd: tmpGit, range: 'nonexistent-ref-xyz' }));
  } finally {
    fs.rmSync(tmpNoGit, { recursive: true, force: true });
    fs.rmSync(tmpGit, { recursive: true, force: true });
  }
});
