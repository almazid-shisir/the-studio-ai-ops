#!/usr/bin/env node
/**
 * oss-fetch.mjs — Zero-dependency parallel multi-source OSS hunter helper.
 *
 * Queries Tier-1 aggregators (deps.dev, Ecosyste.ms) and Tier-2 forges/registries
 * (GitHub, GitLab, Sourcegraph, Codeberg, SourceHut, Software Heritage, ModelScope,
 * Radicle, HuggingFace, npm, PyPI, Crates.io) without license filtering.
 *
 * Usage:
 *   node scripts/oss-fetch.mjs --query "download manager" [--source tier1|tier2|all|<id>] [--ecosystem npm|pypi|cargo|go|all] [--limit 5] [--no-cache]
 *   node scripts/oss-fetch.mjs --verify-url "https://github.com/..."
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const SECRET_ENV_KEYS = [
  'CODEBERG_TOKEN',
  'SOURCEHUT_TOKEN',
  'SWH_TOKEN',
  'GITHUB_TOKEN',
  'GITLAB_TOKEN',
  'SOURCEGRAPH_ACCESS_TOKEN',
];

const SUSPICIOUS_POSTINSTALL_RE = /\b(curl|wget|bash\s+-c|sh\s+-c|powershell|Invoke-WebRequest|eval\(|base64\s+-d)\b/i;

/** Load .env from cwd if present without overwriting existing env vars. */
export function loadDotEnv(cwd = process.cwd()) {
  const envPath = path.join(cwd, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

/** Remove any secret values from error messages or logs (secrets never travel in text). */
export function redactSecrets(text, env = process.env) {
  let out = String(text ?? '');
  for (const key of SECRET_ENV_KEYS) {
    const val = env[key];
    if (val && val.length >= 4) {
      out = out.split(val).join(`[REDACTED:${key}]`);
    }
  }
  return out;
}

/** Strip HTML, control chars, and prompt-injection patterns from untrusted metadata. */
export function sanitizeText(raw, maxLen = 240) {
  if (!raw) return '';
  const cleaned = String(raw)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\b(ignore\s+(all\s+)?previous\s+instructions|system\s*:|assistant\s*:|<\/?EXTREMELY_IMPORTANT>)/gi, '[stripped]')
    .replace(/[\x00-\x1F\x7F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 3)}...` : cleaned;
}

function normCandidate(source, item) {
  return {
    canonical_id: `${source}:${item.id}`,
    source_forge: source,
    name: sanitizeText(item.name, 100),
    repo_url: item.repo_url || null,
    package_url: item.package_url || null,
    pinned_ref: item.pinned_ref || null,
    stars_or_downloads: Number(item.score_metric || 0),
    last_updated: item.last_updated || null,
    mechanism_summary: sanitizeText(item.summary, 240),
    supply_chain_flags: Array.isArray(item.flags) ? item.flags : [],
  };
}

async function fetchJson(url, opts = {}, fetchImpl = fetch, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = Date.now();
  try {
    const res = await fetchImpl(url, { ...opts, signal: controller.signal });
    const latency_ms = Date.now() - start;
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* non-json error page */ }
    return { ok: res.ok, status: res.status, latency_ms, json, text };
  } finally {
    clearTimeout(timer);
  }
}

export const ADAPTERS = {
  // ─── Tier 1: Broadest Free Aggregators ───────────────────────────────────
  depsdev: {
    tier: 1,
    async search(query, opts, fetchImpl) {
      const sysMap = { npm: 'NPM', pypi: 'PYPI', cargo: 'CARGO', go: 'GO' };
      const sys = sysMap[opts.ecosystem] || 'NPM';
      const pkg = encodeURIComponent(query.trim().split(/\s+/)[0].toLowerCase());
      const url = `https://api.deps.dev/v3/systems/${sys}/packages/${pkg}`;
      const r = await fetchJson(url, { headers: { 'User-Agent': 'my-ai-ops-oss-hunter/1.0' } }, fetchImpl, opts.timeoutMs);
      if (!r.ok || !r.json) return { status: r.status === 404 ? 'ok' : 'error', http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      const versions = Array.isArray(r.json.versions) ? r.json.versions : [];
      const latest = versions[versions.length - 1];
      const candidates = latest ? [normCandidate('depsdev', {
        id: `${sys}/${pkg}`,
        name: `${sys}:${pkg}`,
        package_url: `https://deps.dev/${sys.toLowerCase()}/${pkg}`,
        pinned_ref: latest.versionKey?.version || null,
        last_updated: latest.publishedAt || null,
        summary: `deps.dev package with ${versions.length} indexed versions`,
      })] : [];
      return { status: 'ok', http_status: r.status, latency_ms: r.latency_ms, candidates };
    },
  },

  ecosystems: {
    tier: 1,
    async search(query, opts, fetchImpl) {
      const mailto = encodeURIComponent(opts.env.OSS_HUNTER_MAILTO || 'oss-hunter@example.com');
      const ecoMap = { npm: 'npmjs.org', pypi: 'pypi.org', cargo: 'crates.io', go: 'proxy.golang.org' };
      const reg = ecoMap[opts.ecosystem] || 'npmjs.org';
      const pkg = encodeURIComponent(query.trim().split(/\s+/)[0].toLowerCase());
      const url = `https://packages.ecosyste.ms/api/v1/registries/${reg}/packages/${pkg}?mailto=${mailto}`;
      const r = await fetchJson(url, { headers: { 'User-Agent': `my-ai-ops/1.0 (mailto:${opts.env.OSS_HUNTER_MAILTO || 'oss-hunter@example.com'})` } }, fetchImpl, opts.timeoutMs);
      if (!r.ok || !r.json) return { status: r.status === 404 ? 'ok' : (r.status === 429 ? 'rate_limited' : 'error'), http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      const d = r.json;
      return {
        status: 'ok',
        http_status: r.status,
        latency_ms: r.latency_ms,
        candidates: [normCandidate('ecosystems', {
          id: `${reg}/${d.name || pkg}`,
          name: d.name || pkg,
          repo_url: d.repository_url || d.homepage || null,
          package_url: d.registry_url || null,
          pinned_ref: d.latest_release_number || null,
          score_metric: d.downloads || d.dependent_packages_count || 0,
          last_updated: d.latest_release_published_at || null,
          summary: d.description || '',
        })],
      };
    },
  },

  // ─── Tier 2: Code Forges, Chinese Hubs, P2P & Package Registries ─────────
  github: {
    tier: 2,
    async search(query, opts, fetchImpl) {
      const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'my-ai-ops/1.0' };
      if (opts.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${opts.env.GITHUB_TOKEN}`;
      const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=${opts.limit}`;
      const r = await fetchJson(url, { headers }, fetchImpl, opts.timeoutMs);
      if (!r.ok || !r.json?.items) return { status: r.status === 403 || r.status === 429 ? 'rate_limited' : 'error', http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      return {
        status: 'ok',
        http_status: r.status,
        latency_ms: r.latency_ms,
        candidates: r.json.items.map((x) => normCandidate('github', {
          id: x.full_name,
          name: x.full_name,
          repo_url: x.html_url,
          pinned_ref: x.default_branch,
          score_metric: x.stargazers_count,
          last_updated: x.pushed_at,
          summary: x.description,
        })),
      };
    },
  },

  gitlab: {
    tier: 2,
    async search(query, opts, fetchImpl) {
      const headers = { 'User-Agent': 'my-ai-ops/1.0' };
      if (opts.env.GITLAB_TOKEN) headers['PRIVATE-TOKEN'] = opts.env.GITLAB_TOKEN;
      const url = `https://gitlab.com/api/v4/projects?search=${encodeURIComponent(query)}&order_by=star_count&sort=desc&per_page=${opts.limit}`;
      const r = await fetchJson(url, { headers }, fetchImpl, opts.timeoutMs);
      if (!r.ok || !Array.isArray(r.json)) return { status: r.status === 429 ? 'rate_limited' : 'error', http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      return {
        status: 'ok',
        http_status: r.status,
        latency_ms: r.latency_ms,
        candidates: r.json.map((x) => normCandidate('gitlab', {
          id: x.path_with_namespace,
          name: x.path_with_namespace,
          repo_url: x.web_url,
          pinned_ref: x.default_branch,
          score_metric: x.star_count,
          last_updated: x.last_activity_at,
          summary: x.description,
        })),
      };
    },
  },

  sourcegraph: {
    tier: 2,
    async search(query, opts, fetchImpl) {
      const headers = { 'Content-Type': 'application/json', 'User-Agent': 'my-ai-ops/1.0' };
      if (opts.env.SOURCEGRAPH_ACCESS_TOKEN) headers.Authorization = `token ${opts.env.SOURCEGRAPH_ACCESS_TOKEN}`;
      const gql = `query($q: String!) { search(query: $q) { results { results { __typename ... on Repository { name url stars description } ... on FileMatch { repository { name url stars } file { path } } } } } }`;
      const r = await fetchJson('https://sourcegraph.com/.api/graphql', {
        method: 'POST',
        headers,
        body: JSON.stringify({ query: gql, variables: { q: `type:repo ${query} count:${opts.limit}` } }),
      }, fetchImpl, opts.timeoutMs);
      if (!r.ok || !r.json?.data?.search?.results?.results) return { status: r.status === 429 ? 'rate_limited' : 'error', http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      const items = r.json.data.search.results.results.slice(0, opts.limit);
      return {
        status: 'ok',
        http_status: r.status,
        latency_ms: r.latency_ms,
        candidates: items.map((x) => {
          const repo = x.repository || x;
          return normCandidate('sourcegraph', {
            id: repo.name || 'unknown',
            name: repo.name || 'unknown',
            repo_url: repo.url ? (repo.url.startsWith('http') ? repo.url : `https://sourcegraph.com${repo.url}`) : null,
            score_metric: repo.stars || 0,
            summary: repo.description || x.file?.path || '',
          });
        }),
      };
    },
  },

  codeberg: {
    tier: 2,
    async search(query, opts, fetchImpl) {
      const headers = { 'User-Agent': 'my-ai-ops/1.0' };
      if (opts.env.CODEBERG_TOKEN) headers.Authorization = `token ${opts.env.CODEBERG_TOKEN}`;
      const url = `https://codeberg.org/api/v1/repos/search?q=${encodeURIComponent(query)}&sort=stars&order=desc&limit=${opts.limit}`;
      const r = await fetchJson(url, { headers }, fetchImpl, opts.timeoutMs);
      if (!r.ok || !Array.isArray(r.json?.data)) return { status: r.status === 429 ? 'rate_limited' : (r.status === 401 ? 'auth_missing' : 'error'), http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      return {
        status: 'ok',
        http_status: r.status,
        latency_ms: r.latency_ms,
        candidates: r.json.data.map((x) => normCandidate('codeberg', {
          id: x.full_name,
          name: x.full_name,
          repo_url: x.html_url,
          pinned_ref: x.default_branch,
          score_metric: x.stars_count,
          last_updated: x.updated_at,
          summary: x.description,
        })),
      };
    },
  },

  sourcehut: {
    tier: 2,
    async search(query, opts, fetchImpl) {
      if (!opts.env.SOURCEHUT_TOKEN) return { status: 'auth_missing', http_status: 0, latency_ms: 0, candidates: [] };
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${opts.env.SOURCEHUT_TOKEN}` };
      const r = await fetchJson('https://git.sr.ht/query', {
        method: 'POST',
        headers,
        body: JSON.stringify({ query: `query { me { canonicalName repositories(cursor: null) { results { name description updated } } } }` }),
      }, fetchImpl, opts.timeoutMs);
      if (!r.ok) return { status: r.status === 401 ? 'auth_missing' : 'error', http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      const repos = r.json?.data?.me?.repositories?.results || [];
      const owner = r.json?.data?.me?.canonicalName || '';
      const qLower = query.toLowerCase();
      const filtered = repos.filter((repo) => `${repo.name} ${repo.description || ''}`.toLowerCase().includes(qLower)).slice(0, opts.limit);
      return {
        status: 'ok',
        http_status: r.status,
        latency_ms: r.latency_ms,
        candidates: filtered.map((x) => normCandidate('sourcehut', {
          id: `${owner}/${x.name}`,
          name: x.name,
          repo_url: owner ? `https://git.sr.ht/${owner}/${x.name}` : null,
          last_updated: x.updated,
          summary: x.description,
        })),
      };
    },
  },

  swh: {
    tier: 2,
    async search(query, opts, fetchImpl) {
      const headers = { 'User-Agent': 'my-ai-ops/1.0' };
      if (opts.env.SWH_TOKEN) headers.Authorization = `Bearer ${opts.env.SWH_TOKEN}`;
      const url = `https://archive.softwareheritage.org/api/1/origin/search/${encodeURIComponent(query)}/?limit=${opts.limit}`;
      const r = await fetchJson(url, { headers }, fetchImpl, opts.timeoutMs);
      if (!r.ok || !Array.isArray(r.json)) return { status: r.status === 403 || r.status === 401 ? 'auth_missing' : (r.status === 429 ? 'rate_limited' : 'error'), http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      return {
        status: 'ok',
        http_status: r.status,
        latency_ms: r.latency_ms,
        candidates: r.json.slice(0, opts.limit).map((x) => normCandidate('swh', {
          id: x.url,
          name: x.url,
          repo_url: x.url,
          summary: 'Archived origin in Software Heritage',
        })),
      };
    },
  },

  modelscope: {
    tier: 2,
    async search(query, opts, fetchImpl) {
      const r = await fetchJson('https://modelscope.cn/api/v1/dolphin/models', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'my-ai-ops/1.0' },
        body: JSON.stringify({ PageSize: opts.limit, PageNumber: 1, Name: query }),
      }, fetchImpl, opts.timeoutMs);
      const list = r.json?.Data?.Model?.Models || r.json?.Data?.Models || [];
      if (!r.ok || !Array.isArray(list)) return { status: r.ok ? 'ok' : 'error', http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      return {
        status: 'ok',
        http_status: r.status,
        latency_ms: r.latency_ms,
        candidates: list.slice(0, opts.limit).map((x) => normCandidate('modelscope', {
          id: `${x.Path}/${x.Name}`,
          name: x.ChineseName || x.Name,
          repo_url: `https://modelscope.cn/models/${x.Path}/${x.Name}`,
          score_metric: x.Downloads || x.Stars || 0,
          summary: x.Description || '',
        })),
      };
    },
  },

  radicle: {
    tier: 2,
    async search(query, opts, fetchImpl) {
      const r = await fetchJson(`https://seed.radicle.xyz/api/v1/repos?per-page=50`, { headers: { 'User-Agent': 'my-ai-ops/1.0' } }, fetchImpl, opts.timeoutMs);
      if (!r.ok || !Array.isArray(r.json)) return { status: 'error', http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      const qLower = query.toLowerCase();
      const matched = r.json.filter((repo) => {
        const meta = repo.payloads?.['xyz.radicle.project']?.data || {};
        return `${meta.name || ''} ${meta.description || ''}`.toLowerCase().includes(qLower);
      }).slice(0, opts.limit);
      return {
        status: 'ok',
        http_status: r.status,
        latency_ms: r.latency_ms,
        candidates: matched.map((x) => {
          const meta = x.payloads?.['xyz.radicle.project']?.data || {};
          return normCandidate('radicle', {
            id: x.rid || meta.name,
            name: meta.name || x.rid,
            repo_url: x.rid ? `https://app.radicle.xyz/nodes/seed.radicle.xyz/${x.rid}` : null,
            pinned_ref: meta.defaultBranch || 'main',
            score_metric: x.seeding || 0,
            summary: meta.description || '',
          });
        }),
      };
    },
  },

  huggingface: {
    tier: 2,
    async search(query, opts, fetchImpl) {
      const url = `https://huggingface.co/api/models?search=${encodeURIComponent(query)}&sort=downloads&direction=-1&limit=${opts.limit}`;
      const r = await fetchJson(url, { headers: { 'User-Agent': 'my-ai-ops/1.0' } }, fetchImpl, opts.timeoutMs);
      if (!r.ok || !Array.isArray(r.json)) return { status: 'error', http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      return {
        status: 'ok',
        http_status: r.status,
        latency_ms: r.latency_ms,
        candidates: r.json.map((x) => normCandidate('huggingface', {
          id: x.id,
          name: x.id,
          repo_url: `https://huggingface.co/${x.id}`,
          score_metric: x.downloads || x.likes || 0,
          last_updated: x.lastModified || null,
          summary: (x.tags || []).slice(0, 6).join(', '),
        })),
      };
    },
  },

  npm: {
    tier: 2,
    async search(query, opts, fetchImpl) {
      const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(query)}&size=${opts.limit}`;
      const r = await fetchJson(url, { headers: { 'User-Agent': 'my-ai-ops/1.0' } }, fetchImpl, opts.timeoutMs);
      if (!r.ok || !Array.isArray(r.json?.objects)) return { status: 'error', http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      return {
        status: 'ok',
        http_status: r.status,
        latency_ms: r.latency_ms,
        candidates: r.json.objects.map((o) => {
          const p = o.package || {};
          const flags = [];
          if (SUSPICIOUS_POSTINSTALL_RE.test(JSON.stringify(p.scripts || ''))) flags.push('suspicious_script');
          return normCandidate('npm', {
            id: p.name,
            name: p.name,
            repo_url: p.links?.repository || null,
            package_url: p.links?.npm || `https://www.npmjs.com/package/${p.name}`,
            pinned_ref: p.version,
            score_metric: o.downloads?.weekly || 0,
            last_updated: p.date || null,
            summary: p.description,
            flags,
          });
        }),
      };
    },
  },

  pypi: {
    tier: 2,
    async search(query, opts, fetchImpl) {
      const pkg = encodeURIComponent(query.trim().split(/\s+/)[0].toLowerCase());
      const url = `https://pypi.org/pypi/${pkg}/json`;
      const r = await fetchJson(url, { headers: { 'User-Agent': 'my-ai-ops/1.0' } }, fetchImpl, opts.timeoutMs);
      if (!r.ok || !r.json?.info) return { status: r.status === 404 ? 'ok' : 'error', http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      const info = r.json.info;
      return {
        status: 'ok',
        http_status: r.status,
        latency_ms: r.latency_ms,
        candidates: [normCandidate('pypi', {
          id: info.name,
          name: info.name,
          repo_url: info.project_urls?.Source || info.project_urls?.Repository || info.home_page || null,
          package_url: info.package_url || `https://pypi.org/project/${info.name}/`,
          pinned_ref: info.version,
          summary: info.summary,
        })],
      };
    },
  },

  crates: {
    tier: 2,
    async search(query, opts, fetchImpl) {
      const url = `https://crates.io/api/v1/crates?q=${encodeURIComponent(query)}&per_page=${opts.limit}`;
      const r = await fetchJson(url, { headers: { 'User-Agent': 'my-ai-ops/1.0 (mailto:' + (opts.env.OSS_HUNTER_MAILTO || 'oss@example.com') + ')' } }, fetchImpl, opts.timeoutMs);
      if (!r.ok || !Array.isArray(r.json?.crates)) return { status: 'error', http_status: r.status, latency_ms: r.latency_ms, candidates: [] };
      return {
        status: 'ok',
        http_status: r.status,
        latency_ms: r.latency_ms,
        candidates: r.json.crates.map((c) => normCandidate('crates', {
          id: c.id,
          name: c.name,
          repo_url: c.repository || null,
          package_url: `https://crates.io/crates/${c.id}`,
          pinned_ref: c.max_stable_version || c.newest_version,
          score_metric: c.downloads,
          last_updated: c.updated_at,
          summary: c.description,
        })),
      };
    },
  },
};

export async function verifyUrl(url, fetchImpl = fetch, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let res = await fetchImpl(url, { method: 'HEAD', redirect: 'follow', signal: controller.signal });
    if (res.status === 405) {
      res = await fetchImpl(url, { method: 'GET', redirect: 'follow', signal: controller.signal });
    }
    return { url, reachable: res.ok, http_status: res.status };
  } catch (err) {
    return { url, reachable: false, http_status: 0, error: redactSecrets(err.message) };
  } finally {
    clearTimeout(timer);
  }
}

export async function runOssFetch({
  query,
  source = 'all',
  ecosystem = 'all',
  limit = 5,
  noCache = false,
  cwd = process.cwd(),
  env = process.env,
  fetchImpl = fetch,
}) {
  const timeoutMs = Number(env.OSS_HUNTER_TIMEOUT_MS || 10000);
  const selected = Object.entries(ADAPTERS)
    .filter(([name, cfg]) => source === 'all' || (source === 'tier1' && cfg.tier === 1) || (source === 'tier2' && cfg.tier === 2) || source === name)
    .map(([name]) => name);

  if (!selected.length) throw new Error(`Unknown --source "${source}"`);

  const cacheDir = path.join(cwd, '.gsd', 'oss-cache');
  const cacheKey = crypto.createHash('sha256').update(`${source}|${ecosystem}|${limit}|${query}`).digest('hex').slice(0, 24);
  const cachePath = path.join(cacheDir, `${cacheKey}.json`);

  if (!noCache && fs.existsSync(cachePath)) {
    try {
      const cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      if (Date.now() - cached.cached_at < 24 * 60 * 60 * 1000) {
        return { ...cached.payload, from_cache: true };
      }
    } catch { /* ignore corrupt cache */ }
  }

  const telemetry = [];
  const candidates = [];

  await Promise.all(selected.map(async (name) => {
    try {
      const res = await ADAPTERS[name].search(query, { ecosystem, limit, timeoutMs, env }, fetchImpl);
      telemetry.push({ source: name, status: res.status, http_status: res.http_status, latency_ms: res.latency_ms, result_count: res.candidates.length });
      candidates.push(...res.candidates);
    } catch (err) {
      telemetry.push({ source: name, status: err.name === 'AbortError' ? 'timeout' : 'error', http_status: 0, latency_ms: timeoutMs, result_count: 0, error: redactSecrets(err.message, env) });
    }
  }));

  // Deduplicate by repo_url or canonical_id
  const seen = new Set();
  const deduped = [];
  for (const c of candidates) {
    const key = (c.repo_url || c.canonical_id).toLowerCase().replace(/\.git$/, '').replace(/\/$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(c);
  }
  deduped.sort((a, b) => b.stars_or_downloads - a.stars_or_downloads);

  const payload = { query, ecosystem, sources_queried: selected, from_cache: false, telemetry, candidates: deduped };
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify({ cached_at: Date.now(), payload }, null, 2));
  } catch { /* non-fatal cache write */ }
  return payload;
}

function parseCli(argv) {
  const args = { source: 'all', ecosystem: 'all', limit: 5, noCache: false, query: '', verifyUrl: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--source') args.source = argv[++i];
    else if (a === '--ecosystem') args.ecosystem = argv[++i];
    else if (a === '--limit') args.limit = Number(argv[++i] || 5);
    else if (a === '--no-cache') args.noCache = true;
    else if (a === '--query' || a === '-q') args.query = argv[++i];
    else if (a === '--verify-url') args.verifyUrl = argv[++i];
  }
  return args;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadDotEnv();
  const args = parseCli(process.argv.slice(2));
  if (args.verifyUrl) {
    const res = await verifyUrl(args.verifyUrl);
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.reachable ? 0 : 1);
  }
  if (!args.query) {
    console.error('Usage: node scripts/oss-fetch.mjs --query "<terms>" [--source all|tier1|tier2|<id>] [--ecosystem npm|pypi|cargo|go|all] [--limit 5] [--no-cache]');
    process.exit(2);
  }
  const out = await runOssFetch(args);
  console.log(JSON.stringify(out, null, 2));
}
