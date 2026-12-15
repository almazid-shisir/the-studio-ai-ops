#!/usr/bin/env node
/**
 * goldfish-audit.mjs — Stateless zero-history 3-lens spec reviewer using GEMINI_API_KEY.
 *
 * Replaces multi-agent subagents inside single-agent AI Studio Build by dispatching
 * 3 isolated fresh-context Gemini API requests (Clarity, Design Critic, Readiness).
 * Uses GEMINI_API_KEY from environment/Secrets (never logs keys).
 *
 * Usage:
 *   node scripts/goldfish-audit.mjs [--spec segments/core/SPEC.md] [--out spec_review_report.md] [--model gemini-3.5-flash-lite]
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

function readSafe(filePath) {
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
}

function redactKey(msg, apiKey) {
  if (!apiKey || apiKey.length < 4) return String(msg);
  return String(msg).split(apiKey).join('[REDACTED:GEMINI_API_KEY]');
}

async function callGeminiStateless({ model, apiKey, systemInstruction, userPrompt, fetchImpl }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(redactKey(`Gemini API HTTP ${res.status}: ${data?.error?.message || 'Request failed'}`, apiKey));
  }
  return data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '(empty response)';
}

export async function runGoldfishAudit({
  cwd = process.cwd(),
  specPath,
  outPath = 'spec_review_report.md',
  model = process.env.GOLDFISH_MODEL || DEFAULT_MODEL,
  apiKey = process.env.GEMINI_API_KEY || '',
  fetchImpl = fetch,
} = {}) {
  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY. Set it in Settings -> Secrets or env before running goldfish-audit.');
  }

  const targetSpec = path.resolve(cwd, specPath || 'segments');
  let specText = '';
  let constraintsText = '';

  if (fs.existsSync(targetSpec) && fs.statSync(targetSpec).isDirectory()) {
    const specs = [];
    const cons = [];
    for (const entry of fs.readdirSync(targetSpec, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('_')) continue;
      const sp = path.join(targetSpec, entry.name, 'SPEC.md');
      const cp = path.join(targetSpec, entry.name, 'CONSTRAINTS.md');
      if (fs.existsSync(sp)) specs.push(`<!-- ${entry.name}/SPEC.md -->\n${fs.readFileSync(sp, 'utf8')}`);
      if (fs.existsSync(cp)) cons.push(`<!-- ${entry.name}/CONSTRAINTS.md -->\n${fs.readFileSync(cp, 'utf8')}`);
    }
    specText = specs.join('\n\n---\n\n');
    constraintsText = cons.join('\n\n---\n\n');
  } else {
    specText = readSafe(targetSpec);
    constraintsText = readSafe(path.join(path.dirname(targetSpec), 'CONSTRAINTS.md'));
  }

  if (!specText.trim()) throw new Error(`No spec content found at ${targetSpec}`);

  const manifestText = readSafe(path.join(cwd, 'segments', 'manifest.json'));
  const contractsDir = path.join(cwd, 'segments', '_contracts');
  const contractsText = fs.existsSync(contractsDir)
    ? fs.readdirSync(contractsDir).filter((f) => f.endsWith('.md')).map((f) => `<!-- _contracts/${f} -->\n${readSafe(path.join(contractsDir, f))}`).join('\n\n')
    : '';

  const lenses = [
    {
      name: 'Clarity Auditor (SPEC Alone)',
      system: 'You are a zero-history Clarity Auditor. Read ONLY this spec, quote 2 key requirements verbatim, and flag undefined terms, hidden assumptions, or ambiguous boundaries. Classify items as [Blocker], [Major], or [Nit]. Never praise.',
      prompt: specText,
    },
    {
      name: 'Design & AI Studio Risk Critic',
      system: 'You are a hostile Design Critic for Google AI Studio Build (4 GiB RAM, 0B swap, Nginx :8080 -> localhost:3000, APP_URL proxy rewrite, SameSite=None iframe cookies, gVisor no nested Docker). Identify security flaws, RAM exhaustion, OAuth bugs, and YAGNI bloat. Cite section headings. Classify as [Blocker], [Major], or [Nit].',
      prompt: `SPEC:\n${specText}\n\nCONSTRAINTS:\n${constraintsText}\n\nMANIFEST:\n${manifestText}\n\nCONTRACTS:\n${contractsText}`,
    },
    {
      name: 'Implementation Readiness Auditor',
      system: 'You are a Pragmatic Tech Lead verifying whether an implementer can build this without guessing. Check runnable build_cmd/test_cmd, disjoint owned_paths, pinned OSS URLs (never check software licenses), and concrete error/acceptance behavior. Classify as [Blocker], [Major], or [Nit].',
      prompt: `SPEC:\n${specText}\n\nCONSTRAINTS:\n${constraintsText}\n\nMANIFEST:\n${manifestText}`,
    },
  ];

  const results = await Promise.all(
    lenses.map(async (lens) => ({
      name: lens.name,
      output: await callGeminiStateless({ model, apiKey, systemInstruction: lens.system, userPrompt: lens.prompt, fetchImpl }),
    })),
  );

  const report = [
    '# Stateless Goldfish Spec Audit Report',
    `- **Model:** \`${model}\``,
    `- **Audited At:** \`${new Date().toISOString()}\``,
    '',
    ...results.flatMap((r) => [`## ${r.name}`, r.output.trim(), '']),
  ].join('\n');

  const resolvedOut = path.resolve(cwd, outPath);
  fs.writeFileSync(resolvedOut, `${report}\n`, 'utf8');
  return { ok: true, outPath: resolvedOut, model, lenses: results.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const flag = (name) => {
    const idx = args.indexOf(name);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  try {
    const res = await runGoldfishAudit({
      specPath: flag('--spec'),
      outPath: flag('--out') || 'spec_review_report.md',
      model: flag('--model'),
    });
    console.log(JSON.stringify(res, null, 2));
  } catch (err) {
    console.error(`goldfish-audit: ${err.message}`);
    process.exit(1);
  }
}
