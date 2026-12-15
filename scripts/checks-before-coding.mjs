#!/usr/bin/env node
/**
 * checks-before-coding.mjs — Distilled from anefzaoui/ai-rulebook checks-before-coding.
 *
 * Parses REVIEW.md path triggers BEFORE coding starts so the active builder
 * knows every checklist gate its target `owned_paths` will trigger.
 *
 * Usage:
 *   node scripts/checks-before-coding.mjs app/api/auth/route.ts components/Header.tsx
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function globToRegex(glob) {
  const norm = glob.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (norm === '**' || norm === '*' || norm === 'ALWAYS') return /^.*$/;
  const esc = norm.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const pat = esc.replace(/\*\*\/|\*\*|\*/g, (tok) => {
    if (tok === '**/') return '(?:.*/)?';
    if (tok === '**') return '.*';
    return '[^/]*';
  });
  return new RegExp(`^${pat}$`, 'i');
}

export function parseReviewSections(mdText) {
  const sections = [];
  let current = null;
  for (const rawLine of String(mdText || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    const hMatch = line.match(/^##\s+(.+)$/);
    if (hMatch) {
      current = { title: hMatch[1].trim(), triggers: [], items: [] };
      sections.push(current);
      continue;
    }
    if (!current) continue;
    const trigMatch = line.match(/^-\s*\*\*Triggered by:\*\*\s*(.+)$/i);
    if (trigMatch) {
      current.triggers.push(
        ...trigMatch[1]
          .split(',')
          .map((s) => s.trim().replace(/^`|`$/g, ''))
          .filter(Boolean),
      );
      continue;
    }
    const itemMatch = line.match(/^-\s*\[[ xX]?\]\s*(.+)$/);
    if (itemMatch) current.items.push(itemMatch[1].trim());
  }
  return sections.filter((s) => s.items.length > 0);
}

export function matchTriggeredChecks(targetPaths = [], { cwd = process.cwd() } = {}) {
  const reviewPath = path.join(cwd, 'REVIEW.md');
  if (!fs.existsSync(reviewPath)) {
    return { ok: true, missing_review: true, matched_sections: [] };
  }
  const sections = parseReviewSections(fs.readFileSync(reviewPath, 'utf8'));
  const targets = (targetPaths.length ? targetPaths : ['**']).map((p) => p.replace(/\\/g, '/').replace(/^\.\//, ''));

  const matched = [];
  for (const sec of sections) {
    if (!sec.triggers.length) continue;
    const regexes = sec.triggers.map(globToRegex);
    const hitTargets = targets.filter((t) => regexes.some((re) => re.test(t) || t.includes('**') && sec.triggers.some((g) => t.startsWith(g.split('*')[0]))));
    const exactOrUniversal = hitTargets.length > 0 || sec.triggers.some((g) => g === '**' || g.toUpperCase() === 'ALWAYS');
    if (exactOrUniversal) {
      matched.push({ title: sec.title, triggered_by: sec.triggers, items: sec.items });
    }
  }
  return { ok: true, missing_review: false, matched_sections: matched };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  const res = matchTriggeredChecks(args);
  if (res.missing_review) {
    console.log('checks-before-coding: No REVIEW.md present yet; follow AGENTS.md invariants.');
    process.exit(0);
  }
  if (!res.matched_sections.length) {
    console.log('checks-before-coding: No specific REVIEW.md sections triggered.');
    process.exit(0);
  }
  for (const sec of res.matched_sections) {
    console.log(`## ${sec.title}\nTriggered by: ${sec.triggered_by.join(', ')}`);
    for (const item of sec.items) console.log(`- [ ] ${item}`);
    console.log('');
  }
}
