#!/usr/bin/env node
/**
 * run-evals.mjs — Tier 1 & Tier 2 skill verification runner for .gemini/skills/.
 *
 * Tier 1: Frontmatter, kebab-case naming, positive trigger, <= 500 lines, 5 required sections
 * Tier 2: Stemmed TF-IDF positive/negative triggers & cosine collision guard (--min-rank1 95)
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS_DIR = path.join(ROOT, '.gemini', 'skills');
const CASES_DIR = path.join(ROOT, 'evals', 'cases');

const REQUIRED_SECTIONS = ['## Overview', '## When to Use', '## Common Rationalizations', '## Red Flags', '## Verification'];
const STOP = new Set(['a', 'an', 'and', 'any', 'are', 'as', 'at', 'be', 'before', 'by', 'for', 'from', 'in', 'into', 'is', 'it', 'its', 'my', 'need', 'needs', 'of', 'on', 'or', 'our', 'so', 'that', 'the', 'them', 'this', 'to', 'use', 'want', 'we', 'when', 'with', 'you', 'your']);
const SHORT_TERMS = new Set(['ui', 'ux', 'ci', 'cd', 'pr', 'db', 'qa', '3p', '1p']);

function stem(t) {
  if (t.length > 10 && /ifications?$/.test(t)) t = t.replace(/ications?$/, 'i');
  for (const suf of ['ally', 'ing', 'ations', 'ation', 'ed', 'es', 'al']) {
    if (t.length > suf.length + 3 && t.endsWith(suf)) { t = t.slice(0, -suf.length); break; }
  }
  if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) t = t.slice(0, -1);
  if (t.length > 4 && t.endsWith('e')) t = t.slice(0, -1);
  if (t.length > 3 && t.endsWith('y')) t = t.slice(0, -1) + 'i';
  return t;
}

function tokenize(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/)
    .filter((t) => (t.length > 2 || SHORT_TERMS.has(t)) && !STOP.has(t)).map(stem);
}

function termFreq(tokens) {
  const tf = new Map();
  for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
  return tf;
}

export function loadSkills(skillsRoot = SKILLS_DIR) {
  const out = [];
  if (!fs.existsSync(skillsRoot)) return out;
  for (const entry of fs.readdirSync(skillsRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const skillPath = path.join(skillsRoot, entry.name, 'SKILL.md');
    if (!fs.existsSync(skillPath)) continue;
    const raw = fs.readFileSync(skillPath, 'utf8');
    const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    const fm = {};
    if (m) {
      for (const line of m[1].split(/\r?\n/)) {
        const idx = line.indexOf(':');
        if (idx > 0 && !/^\s/.test(line)) fm[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
      }
    }
    out.push({ dir: entry.name, name: fm.name || '', description: fm.description || '', body: m ? m[2] : raw, lines: raw.split(/\r?\n/).length });
  }
  return out;
}

export function runTier1And2({ skillsRoot = SKILLS_DIR, casesRoot = CASES_DIR, minRank1 = 95 } = {}) {
  const skills = loadSkills(skillsRoot);
  const errors = [];
  if (!Number.isFinite(minRank1) || minRank1 < 0 || minRank1 > 100) {
    errors.push(`Invalid minRank1 threshold: ${minRank1}`);
    return { ok: false, skills_count: skills.length, total_positive: 0, rank1_pct: 0, errors };
  }

  for (const s of skills) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.dir)) errors.push(`Tier1: invalid dir "${s.dir}"`);
    if (s.name !== s.dir) errors.push(`Tier1: frontmatter name "${s.name}" != dir "${s.dir}"`);
    if (!/\buse\s+(this\s+)?(when|before|after|during)\b/i.test(s.description)) errors.push(`Tier1: "${s.dir}" missing "Use when" trigger`);
    if (s.lines > 500) errors.push(`Tier1: "${s.dir}" exceeds 500 lines (${s.lines})`);
    for (const sec of REQUIRED_SECTIONS) {
      if (!s.body.includes(sec)) errors.push(`Tier1: "${s.dir}" missing section "${sec}"`);
    }
  }

  const docs = new Map();
  for (const s of skills) {
    const nt = tokenize(s.name.replace(/-/g, ' '));
    docs.set(s.name, termFreq([...nt, ...nt, ...tokenize(s.description)]));
  }
  const df = new Map();
  for (const tf of docs.values()) for (const k of tf.keys()) df.set(k, (df.get(k) || 0) + 1);
  const n = docs.size || 1;
  const idf = (t) => Math.log(1 + n / (1 + (df.get(t) || 0)));

  const vec = (tf) => {
    const v = new Map();
    let norm = 0;
    for (const [k, c] of tf) {
      const w = (1 + Math.log(c)) * idf(k);
      v.set(k, w);
      norm += w * w;
    }
    return { v, norm: Math.sqrt(norm) || 1 };
  };
  const cos = (a, b) => {
    let dot = 0;
    for (const [k, w] of a.v) if (b.v.has(k)) dot += w * b.v.get(k);
    return dot / (a.norm * b.norm);
  };

  const docVecs = new Map([...docs.entries()].map(([k, tf]) => [k, vec(tf)]));
  const names = [...docVecs.keys()];
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const sim = cos(docVecs.get(names[i]), docVecs.get(names[j]));
      if (sim > 0.75) errors.push(`Tier2 collision: "${names[i]}" vs "${names[j]}" cosine=${sim.toFixed(2)} > 0.75`);
    }
  }

  let totalPos = 0;
  let rank1Hits = 0;
  for (const s of skills) {
    const casePath = path.join(casesRoot, `${s.name}.json`);
    if (!fs.existsSync(casePath)) { errors.push(`Tier2: missing eval case file ${casePath}`); continue; }
    let data;
    try {
      data = JSON.parse(fs.readFileSync(casePath, 'utf8'));
    } catch (parseErr) {
      errors.push(`Tier2: invalid JSON in ${casePath}: ${parseErr.message}`);
      continue;
    }
    for (const pos of data.trigger?.positive || []) {
      totalPos += 1;
      const qv = vec(termFreq(tokenize(pos.prompt)));
      const ranked = names.map((name) => ({ name, score: cos(qv, docVecs.get(name)) })).sort((a, b) => b.score - a.score);
      const rank = ranked.findIndex((r) => r.name === s.name) + 1;
      if (rank === 1) rank1Hits += 1;
      if (rank === 0 || rank > (pos.top_k || 3)) {
        errors.push(`Tier2 positive miss (${s.name}): "${pos.prompt}" ranked #${rank} (top1=${ranked[0]?.name})`);
      }
    }
    for (const neg of data.trigger?.negative || []) {
      const qv = vec(termFreq(tokenize(neg.prompt)));
      const ranked = names.map((name) => ({ name, score: cos(qv, docVecs.get(name)) })).sort((a, b) => b.score - a.score);
      if (ranked[0]?.name === s.name) {
        errors.push(`Tier2 negative false-positive (${s.name}): "${neg.prompt}" ranked #1`);
      }
      if (neg.owner && names.includes(neg.owner) && ranked[0]?.name !== neg.owner) {
        errors.push(`Tier2 negative owner miss (${s.name}): expected "${neg.owner}" #1 for "${neg.prompt}", got "${ranked[0]?.name}"`);
      }
    }
  }

  const rank1Pct = totalPos ? (rank1Hits / totalPos) * 100 : 100;
  if (rank1Pct < minRank1) errors.push(`Tier2 rank-1 accuracy ${rank1Pct.toFixed(1)}% < ${minRank1}%`);

  return { ok: errors.length === 0, skills_count: skills.length, total_positive: totalPos, rank1_pct: Number(rank1Pct.toFixed(1)), errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  let minRank1 = 95;
  const eqArg = args.find((a) => a.startsWith('--min-rank1='));
  const idxMin = args.indexOf('--min-rank1');
  if (eqArg) {
    const raw = eqArg.slice('--min-rank1='.length);
    minRank1 = raw.trim() === '' ? Number.NaN : Number(raw);
  } else if (idxMin >= 0) {
    const raw = args[idxMin + 1];
    minRank1 = raw === undefined || raw.trim() === '' ? Number.NaN : Number(raw);
  }
  if (!Number.isFinite(minRank1) || minRank1 < 0 || minRank1 > 100) {
    console.error('run-evals: Invalid --min-rank1 value (must be 0..100).');
    process.exit(1);
  }
  const res = runTier1And2({ minRank1 });
  console.log(JSON.stringify(res, null, 2));
  if (!res.ok) process.exit(1);
}
