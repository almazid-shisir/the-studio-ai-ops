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

function normalizePattern(raw) {
  return String(raw || '').trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
}

function isDirLike(norm) {
  if (!norm || norm.includes('*') || norm.includes('?')) return false;
  const base = norm.split('/').pop() || '';
  return !base.includes('.') && !/^(Dockerfile|Makefile|Procfile)$/i.test(base);
}

function globToRegex(glob) {
  const norm = normalizePattern(glob);
  if (norm === '**' || norm === '*' || norm.toUpperCase() === 'ALWAYS') return /^.*$/;
  const esc = norm.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const pat = esc.replace(/\*\*\/|\*\*|\*|\?/g, (tok) => {
    if (tok === '**/') return '(?:.*/)?';
    if (tok === '**') return '.*';
    if (tok === '?') return '[^/]';
    return '[^/]*';
  });
  return new RegExp(`^${pat}$`, 'i');
}

function singleSegOverlap(segA, segB) {
  if (segA === '*' || segB === '*') return true;
  const hasWildA = segA.includes('*') || segA.includes('?');
  const hasWildB = segB.includes('*') || segB.includes('?');
  if (!hasWildA && !hasWildB) return segA.toLowerCase() === segB.toLowerCase();
  const toSegRe = (pat) => new RegExp(`^${pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]')}$`, 'i');
  if (!hasWildA) return toSegRe(segB).test(segA);
  if (!hasWildB) return toSegRe(segA).test(segB);
  const aLow = segA.toLowerCase();
  const bLow = segB.toLowerCase();
  const aFirst = Math.min(aLow.includes('*') ? aLow.indexOf('*') : Infinity, aLow.includes('?') ? aLow.indexOf('?') : Infinity);
  const bFirst = Math.min(bLow.includes('*') ? bLow.indexOf('*') : Infinity, bLow.includes('?') ? bLow.indexOf('?') : Infinity);
  const aPre = aLow.slice(0, aFirst);
  const bPre = bLow.slice(0, bFirst);
  if (aPre && bPre && !aPre.startsWith(bPre) && !bPre.startsWith(aPre)) return false;
  const aLast = Math.max(aLow.lastIndexOf('*'), aLow.lastIndexOf('?'));
  const bLast = Math.max(bLow.lastIndexOf('*'), bLow.lastIndexOf('?'));
  const aSuf = aLow.slice(aLast + 1);
  const bSuf = bLow.slice(bLast + 1);
  if (aSuf && bSuf && !aSuf.endsWith(bSuf) && !bSuf.endsWith(aSuf)) return false;
  return true;
}

function segmentsOverlap(segsA, segsB) {
  const memo = new Map();
  const dp = (i, j) => {
    const key = `${i}:${j}`;
    if (memo.has(key)) return memo.get(key);
    let res = false;
    if (i === segsA.length && j === segsB.length) {
      res = true;
    } else if (segsA[i] === '**') {
      res = dp(i + 1, j) || (j < segsB.length && dp(i, j + 1));
    } else if (segsB[j] === '**') {
      res = dp(i, j + 1) || (i < segsA.length && dp(i + 1, j));
    } else if (i < segsA.length && j < segsB.length && singleSegOverlap(segsA[i], segsB[j])) {
      res = dp(i + 1, j + 1);
    }
    memo.set(key, res);
    return res;
  };
  return dp(0, 0);
}

/**
 * Determine whether two workspace path patterns/files/directories can intersect.
 */
export function globsOverlap(patternA, patternB) {
  const aRaw = normalizePattern(patternA);
  const bRaw = normalizePattern(patternB);
  if (!aRaw || !bRaw) return false;
  const isUniversal = (s) => s === '**' || s === '*' || s.toUpperCase() === 'ALWAYS';
  if (isUniversal(aRaw) || isUniversal(bRaw)) return true;

  // Next.js API routes (`app/api/**`) do not match UI page/layout triggers unless explicitly targeting page/layout.
  const isApiScoped = (s) => /(?:^|\/)api(?:\/|$)/i.test(s) && !/(?:^|\/)(?:page|layout)\./i.test(s);
  const isUiRouteOnly = (s) => /(?:^|\/)(?:page|layout)\.[^/]+$/i.test(s) && !/(?:^|\/)api(?:\/|$)/i.test(s);
  if ((isApiScoped(aRaw) && isUiRouteOnly(bRaw)) || (isApiScoped(bRaw) && isUiRouteOnly(aRaw))) {
    return false;
  }

  const expand = (norm) => (isDirLike(norm) ? [norm, `${norm}/**`] : [norm]);
  for (const a of expand(aRaw)) {
    for (const b of expand(bRaw)) {
      if (globToRegex(b).test(a) || globToRegex(a).test(b)) return true;
      if (segmentsOverlap(a.split('/'), b.split('/'))) return true;
    }
  }
  return false;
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
    return { ok: true, missing_review: true, untagged_sections: [], matched_sections: [], errors: [] };
  }
  const sections = parseReviewSections(fs.readFileSync(reviewPath, 'utf8'));
  const splitTargets = (Array.isArray(targetPaths) ? targetPaths : [targetPaths])
    .flatMap((p) => String(p || '').split(/[\s,]+/))
    .map(normalizePattern)
    .filter(Boolean);
  const targets = splitTargets.length ? splitTargets : ['**'];

  const untagged = sections.filter((s) => !s.triggers.length).map((s) => s.title);
  const matched = [];
  for (const sec of sections) {
    if (!sec.triggers.length) continue;
    const hit = targets.some((t) => sec.triggers.some((g) => globsOverlap(t, g)));
    if (hit) {
      matched.push({ title: sec.title, triggered_by: sec.triggers, items: sec.items });
    }
  }
  const errors = untagged.map((title) => `REVIEW.md section "${title}" has checklist items without a "- **Triggered by:**" line.`);
  return { ok: errors.length === 0, missing_review: false, untagged_sections: untagged, matched_sections: matched, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  const res = matchTriggeredChecks(args);
  if (!res.ok) {
    for (const err of res.errors) console.error(`checks-before-coding ERROR: ${err}`);
    process.exit(1);
  }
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
