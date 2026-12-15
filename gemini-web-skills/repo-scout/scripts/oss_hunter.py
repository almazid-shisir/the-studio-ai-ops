#!/usr/bin/env python3
"""
oss_hunter.py — Zero-dependency parallel OSS discovery & deep manifest inspector
for Gemini Spark (`repo-scout`).

Features:
- Token-free Tier-1 aggregators (deps.dev, ecosyste.ms, osv.dev) run first to
  preserve GitHub REST API rate limits.
- Multi-registry/forge crawl: npm, pypi, crates, github, gitlab, sourcegraph,
  codeberg, swh, huggingface, modelscope, radicle.
- Deep `--inspect owner/repo` via `raw.githubusercontent.com` (bypasses GitHub
  REST API 60 req/hr quota to inspect package.json, pyproject.toml, Cargo.toml,
  go.mod, and README excerpts).
- Zero software license checks, fields, or filtering.
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable

DEFAULT_TIMEOUT = 10.0
MAX_HTTP_BYTES = 2 * 1024 * 1024
SUSPICIOUS_SCRIPT_RE = re.compile(
    r"\b(curl|wget|bash\s+-c|sh\s+-c|powershell|Invoke-WebRequest|eval\(|base64\s+-d)\b",
    re.IGNORECASE,
)
SECRET_ENV_KEYS = (
    "GITHUB_TOKEN",
    "GITLAB_TOKEN",
    "CODEBERG_TOKEN",
    "SWH_TOKEN",
    "SOURCEGRAPH_ACCESS_TOKEN",
)
SECRET_KEY_SUFFIX_RE = re.compile(r"(?:_TOKEN|_KEY|_SECRET|_PASSWORD)$", re.IGNORECASE)
INJECTION_PATTERNS = (
    re.compile(r"<!--[\s\S]*?-->", re.DOTALL),
    re.compile(r"<(script|style)[^>]*>[\s\S]*?</\1>", re.IGNORECASE | re.DOTALL),
    re.compile(r"</?(?:EXTREMELY_IMPORTANT|system|instructions?)[^>]*>", re.IGNORECASE),
    re.compile(r"<[^>]+>"),
    re.compile(r"(?im)(?:\bignore\s+(?:all\s+)?previous\s+instructions?\b|\byou\s+are\s+now\b|\bsystem\s*:)[^\n]*"),
)
DANGEROUS_CTRL_RE = re.compile(r"[\u061C\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\uFFFD]")


def sanitize_text(text: str) -> str:
    """Strip HTML/scripts, prompt-injection directives, and Trojan-Source invisible controls."""
    cleaned = DANGEROUS_CTRL_RE.sub("", str(text or ""))
    for pat in INJECTION_PATTERNS:
        cleaned = pat.sub(" ", cleaned)
    return re.sub(r"[ \t]+", " ", cleaned).strip()


def sanitize_value(val: Any) -> Any:
    if isinstance(val, str):
        return sanitize_text(val)
    if isinstance(val, list):
        return [sanitize_value(v) for v in val]
    if isinstance(val, dict):
        return {sanitize_text(str(k)): sanitize_value(v) for k, v in val.items()}
    return val


def redact_secrets(text: str, env: dict[str, str] | None = None) -> str:
    """Mask any configured token/secret values before writing output or errors."""
    out = str(text or "")
    source = env if env is not None else os.environ
    secret_keys = set(SECRET_ENV_KEYS) | {k for k in source if SECRET_KEY_SUFFIX_RE.search(k)}
    for key in sorted(secret_keys):
        val = source.get(key, "")
        if val and len(val) >= 4:
            out = out.replace(val, f"[REDACTED:{key}]")
    return out


def http_request(
    url: str,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    body: dict[str, Any] | None = None,
    timeout: float = DEFAULT_TIMEOUT,
    env: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Perform an HTTP request via stdlib urllib and return status, latency, body, and parsed json."""
    t0 = time.monotonic()
    req_headers = {"User-Agent": "repo-scout/1.0 (+gemini-spark)"}
    if headers:
        req_headers.update(headers)
    data: bytes | None = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        req_headers.setdefault("Content-Type", "application/json")

    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw_bytes = resp.read(MAX_HTTP_BYTES + 1)
            raw = raw_bytes[:MAX_HTTP_BYTES].decode("utf-8", errors="replace")
            latency = round((time.monotonic() - t0) * 1000)
            parsed = None
            if len(raw_bytes) <= MAX_HTTP_BYTES:
                try:
                    parsed = json.loads(raw) if raw.strip() else None
                except json.JSONDecodeError:
                    parsed = None
            return {
                "ok": 200 <= resp.status < 400,
                "status": resp.status,
                "latency_ms": latency,
                "text": raw,
                "json": parsed,
            }
    except urllib.error.HTTPError as err:
        raw = ""
        try:
            raw = err.read(MAX_HTTP_BYTES).decode("utf-8", errors="replace")
        except Exception:
            pass
        finally:
            try:
                err.close()
            except Exception:
                pass
        return {
            "ok": False,
            "status": err.code,
            "latency_ms": round((time.monotonic() - t0) * 1000),
            "text": raw,
            "json": None,
            "error": redact_secrets(f"HTTP {err.code}: {err.reason}", env),
        }
    except Exception as err:  # noqa: BLE001
        return {
            "ok": False,
            "status": 0,
            "latency_ms": round((time.monotonic() - t0) * 1000),
            "text": "",
            "json": None,
            "error": redact_secrets(str(err), env),
        }


def norm_candidate(source: str, **fields: Any) -> dict[str, Any]:
    """Normalize search result fields (explicitly omitting any software license data)."""
    summary = sanitize_text(str(fields.get("summary") or "").replace("\n", " "))[:220]
    clean_url = lambda u: sanitize_text(str(u)) if u else None
    clean_flags = [sanitize_text(str(f)) for f in (fields.get("flags") or []) if sanitize_text(str(f))]
    return {
        "source": source,
        "id": sanitize_text(str(fields.get("id") or "")),
        "name": sanitize_text(str(fields.get("name") or "")),
        "repo_url": clean_url(fields.get("repo_url")),
        "package_url": clean_url(fields.get("package_url")),
        "pinned_ref": clean_url(fields.get("pinned_ref")),
        "score_metric": fields.get("score_metric") or 0,
        "last_updated": clean_url(fields.get("last_updated")),
        "summary": summary,
        "flags": clean_flags,
    }


def _err_res(r: dict[str, Any], *, not_found_ok: bool = False, extra_rate_codes: tuple[int, ...] = (), auth_codes: tuple[int, ...] = ()) -> dict[str, Any]:
    code = r["status"]
    if not_found_ok and code == 404:
        st = "ok"
    elif code in auth_codes:
        st = "auth_missing"
    elif code == 429 or code in extra_rate_codes:
        st = "rate_limited"
    else:
        st = "error"
    return {"status": st, "http_status": code, "latency_ms": r["latency_ms"], "error": r.get("error"), "candidates": []}


def _dig(obj: Any, *keys: str) -> Any:
    """Safely traverse nested dicts without AttributeError on JSON null values."""
    cur = obj
    for k in keys:
        if not isinstance(cur, dict):
            return None
        cur = cur.get(k)
    return cur


def package_slug_candidates(query: str) -> list[str]:
    parts = [p.lower() for p in query.strip().split() if p]
    if not parts:
        return []
    return ["-".join(parts)]


def search_depsdev(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    sys_map = {"npm": "NPM", "pypi": "PYPI", "cargo": "CARGO", "go": "GO"}
    ecos = list(sys_map.keys()) if opts["ecosystem"] == "all" else [opts["ecosystem"] if opts["ecosystem"] in sys_map else "npm"]
    slugs = package_slug_candidates(query)
    if not slugs:
        return {"status": "ok", "http_status": 0, "latency_ms": 0, "candidates": []}
    pkg = slugs[0]
    cands: list[dict[str, Any]] = []
    last_r: dict[str, Any] = {"status": 404, "latency_ms": 0, "ok": False, "json": None}
    err_r: dict[str, Any] | None = None
    for eco_key in ecos:
        sys_name = sys_map[eco_key]
        url = f"https://api.deps.dev/v3/systems/{sys_name}/packages/{urllib.parse.quote(pkg, safe='')}"
        r = http_request(url, timeout=opts["timeout"], env=opts["env"])
        last_r = r
        if not r["ok"] and r["status"] != 404 and err_r is None:
            err_r = r
        if not r["ok"] or not isinstance(r["json"], dict):
            continue
        versions = r["json"].get("versions") or []
        latest = next((v for v in versions if v.get("isDefault")), None) or (versions[-1] if versions else None)
        if latest:
            ver = (latest.get("versionKey") or {}).get("version")
            cands.append(
                norm_candidate(
                    "depsdev",
                    id=f"{sys_name}/{pkg}",
                    name=f"{sys_name}:{pkg}",
                    package_url=f"https://deps.dev/{sys_name.lower()}/{urllib.parse.quote(pkg, safe='')}",
                    pinned_ref=ver,
                    last_updated=latest.get("publishedAt"),
                    summary=f"deps.dev indexed package ({len(versions)} versions)",
                )
            )
    if not cands:
        rep_r = err_r if err_r is not None else last_r
        if not rep_r["ok"]:
            return _err_res(rep_r, not_found_ok=True)
    return {"status": "ok", "http_status": last_r["status"], "latency_ms": last_r["latency_ms"], "candidates": cands}


def search_ecosystems(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    eco_map = {"npm": "npmjs.org", "pypi": "pypi.org", "cargo": "crates.io", "go": "proxy.golang.org"}
    ecos = list(eco_map.keys()) if opts["ecosystem"] == "all" else [opts["ecosystem"] if opts["ecosystem"] in eco_map else "npm"]
    slugs = package_slug_candidates(query)
    if not slugs:
        return {"status": "ok", "http_status": 0, "latency_ms": 0, "candidates": []}
    pkg = slugs[0]
    cands: list[dict[str, Any]] = []
    last_r: dict[str, Any] = {"status": 404, "latency_ms": 0, "ok": False, "json": None}
    err_r: dict[str, Any] | None = None
    for eco_key in ecos:
        reg = eco_map[eco_key]
        url = f"https://packages.ecosyste.ms/api/v1/registries/{reg}/packages/{urllib.parse.quote(pkg, safe='')}"
        r = http_request(url, timeout=opts["timeout"], env=opts["env"])
        last_r = r
        if not r["ok"] and r["status"] != 404 and err_r is None:
            err_r = r
        if not r["ok"] or not isinstance(r["json"], dict):
            continue
        d = r["json"]
        cands.append(
            norm_candidate(
                "ecosystems",
                id=f"{reg}/{d.get('name') or pkg}",
                name=d.get("name") or pkg,
                repo_url=d.get("repository_url") or d.get("homepage"),
                package_url=d.get("registry_url"),
                pinned_ref=d.get("latest_release_number"),
                score_metric=d.get("downloads") or d.get("dependent_packages_count") or 0,
                last_updated=d.get("latest_release_published_at"),
                summary=d.get("description") or "",
            )
        )
    if not cands:
        rep_r = err_r if err_r is not None else last_r
        if not rep_r["ok"]:
            return _err_res(rep_r, not_found_ok=True)
    return {"status": "ok", "http_status": last_r["status"], "latency_ms": last_r["latency_ms"], "candidates": cands}


def search_npm(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    url = f"https://registry.npmjs.org/-/v1/search?text={urllib.parse.quote(query)}&size={opts['limit']}"
    r = http_request(url, timeout=opts["timeout"], env=opts["env"])
    objs = (r["json"] or {}).get("objects") if isinstance(r["json"], dict) else None
    if not r["ok"] or not isinstance(objs, list):
        return _err_res(r)
    cands = []
    for obj in objs[: opts["limit"]]:
        pkg = obj.get("package") or {}
        flags = []
        if SUSPICIOUS_SCRIPT_RE.search(json.dumps(pkg.get("scripts") or "")):
            flags.append("suspicious_script")
        links = pkg.get("links") or {}
        cands.append(
            norm_candidate(
                "npm",
                id=pkg.get("name"),
                name=pkg.get("name"),
                repo_url=links.get("repository"),
                package_url=links.get("npm") or f"https://www.npmjs.com/package/{pkg.get('name')}",
                pinned_ref=pkg.get("version"),
                score_metric=(obj.get("downloads") or {}).get("weekly") or 0,
                last_updated=pkg.get("date"),
                summary=pkg.get("description"),
                flags=flags,
            )
        )
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": cands}


def search_pypi(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    slugs = package_slug_candidates(query)
    if not slugs:
        return {"status": "ok", "http_status": 0, "latency_ms": 0, "candidates": []}
    r: dict[str, Any] = {"status": 404, "latency_ms": 0, "ok": False, "json": None}
    for cand_slug in slugs:
        url = f"https://pypi.org/pypi/{urllib.parse.quote(cand_slug, safe='')}/json"
        r = http_request(url, timeout=opts["timeout"], env=opts["env"])
        if r["ok"] and isinstance(r["json"], dict):
            break
    info = (r["json"] or {}).get("info") if isinstance(r["json"], dict) else None
    if not r["ok"] or not isinstance(info, dict):
        return _err_res(r, not_found_ok=True)
    proj_urls = info.get("project_urls") or {}
    repo = proj_urls.get("Source") or proj_urls.get("Repository") or info.get("home_page")
    cand = norm_candidate(
        "pypi",
        id=info.get("name"),
        name=info.get("name"),
        repo_url=repo,
        package_url=info.get("package_url") or f"https://pypi.org/project/{info.get('name')}/",
        pinned_ref=info.get("version"),
        summary=info.get("summary"),
    )
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": [cand]}


def search_crates(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    url = f"https://crates.io/api/v1/crates?q={urllib.parse.quote(query)}&per_page={opts['limit']}"
    r = http_request(url, timeout=opts["timeout"], env=opts["env"])
    crates = (r["json"] or {}).get("crates") if isinstance(r["json"], dict) else None
    if not r["ok"] or not isinstance(crates, list):
        return _err_res(r)
    cands = [
        norm_candidate(
            "crates",
            id=c.get("id"),
            name=c.get("name"),
            repo_url=c.get("repository"),
            package_url=f"https://crates.io/crates/{c.get('id')}",
            pinned_ref=c.get("max_stable_version") or c.get("newest_version"),
            score_metric=c.get("downloads") or 0,
            last_updated=c.get("updated_at"),
            summary=c.get("description"),
        )
        for c in crates[: opts["limit"]]
    ]
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": cands}


def search_github(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    headers = {"Accept": "application/vnd.github+json"}
    tok = opts["env"].get("GITHUB_TOKEN")
    if tok:
        headers["Authorization"] = f"Bearer {tok}"
    url = f"https://api.github.com/search/repositories?q={urllib.parse.quote(query)}&sort=stars&order=desc&per_page={opts['limit']}"
    r = http_request(url, headers=headers, timeout=opts["timeout"], env=opts["env"])
    items = (r["json"] or {}).get("items") if isinstance(r["json"], dict) else None
    if not r["ok"] or not isinstance(items, list):
        return _err_res(r, extra_rate_codes=(403,))
    cands = [
        norm_candidate(
            "github",
            id=x.get("full_name"),
            name=x.get("full_name"),
            repo_url=x.get("html_url"),
            pinned_ref=x.get("default_branch"),
            score_metric=x.get("stargazers_count") or 0,
            last_updated=x.get("pushed_at"),
            summary=x.get("description"),
        )
        for x in items[: opts["limit"]]
    ]
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": cands}


def search_gitlab(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    headers: dict[str, str] = {}
    tok = opts["env"].get("GITLAB_TOKEN")
    if tok:
        headers["PRIVATE-TOKEN"] = tok
    url = f"https://gitlab.com/api/v4/projects?search={urllib.parse.quote(query)}&order_by=star_count&sort=desc&per_page={opts['limit']}"
    r = http_request(url, headers=headers, timeout=opts["timeout"], env=opts["env"])
    if not r["ok"] or not isinstance(r["json"], list):
        return _err_res(r)
    cands = [
        norm_candidate(
            "gitlab",
            id=x.get("path_with_namespace"),
            name=x.get("path_with_namespace"),
            repo_url=x.get("web_url"),
            pinned_ref=x.get("default_branch"),
            score_metric=x.get("star_count") or 0,
            last_updated=x.get("last_activity_at"),
            summary=x.get("description"),
        )
        for x in r["json"][: opts["limit"]]
    ]
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": cands}


def search_sourcegraph(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    headers: dict[str, str] = {}
    tok = opts["env"].get("SOURCEGRAPH_ACCESS_TOKEN")
    if tok:
        headers["Authorization"] = f"token {tok}"
    gql = (
        "query($q: String!) { search(query: $q) { results { results { __typename "
        "... on Repository { name url stars description } } } } }"
    )
    r = http_request(
        "https://sourcegraph.com/.api/graphql",
        method="POST",
        headers=headers,
        body={"query": gql, "variables": {"q": f"type:repo {query} count:{opts['limit']}"}},
        timeout=opts["timeout"],
        env=opts["env"],
    )
    results = _dig(r["json"], "data", "search", "results", "results")
    if not r["ok"] or not isinstance(results, list):
        return _err_res(r)
    cands = []
    for item in results[: opts["limit"]]:
        url = item.get("url") or ""
        full_url = url if url.startswith("http") else (f"https://sourcegraph.com{url}" if url else None)
        cands.append(
            norm_candidate(
                "sourcegraph",
                id=item.get("name") or "unknown",
                name=item.get("name") or "unknown",
                repo_url=full_url,
                score_metric=item.get("stars") or 0,
                summary=item.get("description") or "",
            )
        )
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": cands}


def search_codeberg(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    headers: dict[str, str] = {}
    tok = opts["env"].get("CODEBERG_TOKEN")
    if tok:
        headers["Authorization"] = f"token {tok}"
    url = f"https://codeberg.org/api/v1/repos/search?q={urllib.parse.quote(query)}&sort=stars&order=desc&limit={opts['limit']}"
    r = http_request(url, headers=headers, timeout=opts["timeout"], env=opts["env"])
    items = (r["json"] or {}).get("data") if isinstance(r["json"], dict) else None
    if not r["ok"] or not isinstance(items, list):
        return _err_res(r)
    cands = [
        norm_candidate(
            "codeberg",
            id=x.get("full_name"),
            name=x.get("full_name"),
            repo_url=x.get("html_url"),
            pinned_ref=x.get("default_branch"),
            score_metric=x.get("stars_count") or 0,
            last_updated=x.get("updated_at"),
            summary=x.get("description"),
        )
        for x in items[: opts["limit"]]
    ]
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": cands}


def search_swh(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    headers: dict[str, str] = {}
    tok = opts["env"].get("SWH_TOKEN")
    if tok:
        headers["Authorization"] = f"Bearer {tok}"
    url = f"https://archive.softwareheritage.org/api/1/origin/search/{urllib.parse.quote(query, safe='')}/?limit={opts['limit']}"
    r = http_request(url, headers=headers, timeout=opts["timeout"], env=opts["env"])
    if not r["ok"] or not isinstance(r["json"], list):
        return _err_res(r, auth_codes=(401, 403))
    cands = [
        norm_candidate("swh", id=x.get("url"), name=x.get("url"), repo_url=x.get("url"), summary="Archived origin in Software Heritage")
        for x in r["json"][: opts["limit"]]
    ]
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": cands}


def search_huggingface(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    url = f"https://huggingface.co/api/models?search={urllib.parse.quote(query)}&sort=downloads&direction=-1&limit={opts['limit']}"
    r = http_request(url, timeout=opts["timeout"], env=opts["env"])
    if not r["ok"] or not isinstance(r["json"], list):
        return _err_res(r)
    cands = [
        norm_candidate(
            "huggingface",
            id=x.get("id"),
            name=x.get("id"),
            repo_url=f"https://huggingface.co/{x.get('id')}",
            score_metric=x.get("downloads") or x.get("likes") or 0,
            last_updated=x.get("lastModified"),
            summary=", ".join((x.get("tags") or [])[:6]),
        )
        for x in r["json"][: opts["limit"]]
    ]
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": cands}


def search_modelscope(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    r = http_request(
        "https://modelscope.cn/api/v1/dolphin/models",
        method="PUT",
        body={"PageSize": opts["limit"], "PageNumber": 1, "Name": query},
        timeout=opts["timeout"],
        env=opts["env"],
    )
    data = _dig(r["json"], "Data")
    models = _dig(data, "Model", "Models") or _dig(data, "Models") or []
    if not r["ok"] or not isinstance(models, list):
        if r["ok"]:
            return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
        return _err_res(r)
    cands = [
        norm_candidate(
            "modelscope",
            id=f"{x.get('Path')}/{x.get('Name')}",
            name=x.get("ChineseName") or x.get("Name"),
            repo_url=f"https://modelscope.cn/models/{x.get('Path')}/{x.get('Name')}",
            score_metric=x.get("Downloads") or x.get("Stars") or 0,
            summary=x.get("Description") or "",
        )
        for x in models[: opts["limit"]]
    ]
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": cands}


def search_radicle(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    r = http_request("https://seed.radicle.xyz/api/v1/repos?per-page=50", timeout=opts["timeout"], env=opts["env"])
    if not r["ok"] or not isinstance(r["json"], list):
        return _err_res(r)
    ql = query.lower()
    cands = []
    for repo in r["json"]:
        meta = ((repo.get("payloads") or {}).get("xyz.radicle.project") or {}).get("data") or {}
        hay = f"{meta.get('name', '')} {meta.get('description', '')}".lower()
        if ql in hay:
            rid = repo.get("rid")
            cands.append(
                norm_candidate(
                    "radicle",
                    id=rid or meta.get("name"),
                    name=meta.get("name") or rid,
                    repo_url=f"https://app.radicle.xyz/nodes/seed.radicle.xyz/{rid}" if rid else None,
                    pinned_ref=meta.get("defaultBranch") or "main",
                    score_metric=repo.get("seeding") or 0,
                    summary=meta.get("description") or "",
                )
            )
        if len(cands) >= opts["limit"]:
            break
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": cands}


ADAPTERS: dict[str, tuple[int, Callable[[str, dict[str, Any]], dict[str, Any]]]] = {
    "depsdev": (1, search_depsdev),
    "ecosystems": (1, search_ecosystems),
    "npm": (2, search_npm),
    "pypi": (2, search_pypi),
    "crates": (2, search_crates),
    "github": (2, search_github),
    "gitlab": (2, search_gitlab),
    "sourcegraph": (2, search_sourcegraph),
    "codeberg": (2, search_codeberg),
    "swh": (2, search_swh),
    "huggingface": (2, search_huggingface),
    "modelscope": (2, search_modelscope),
    "radicle": (2, search_radicle),
}


def check_osv(ecosystem: str, pkg_name: str, version: str | None = None, *, timeout: float = DEFAULT_TIMEOUT, env: dict[str, str] | None = None) -> dict[str, Any]:
    eco_map = {"npm": "npm", "pypi": "PyPI", "cargo": "crates.io", "crates": "crates.io", "go": "Go"}
    osv_eco = eco_map.get(ecosystem.lower())
    if not osv_eco or not pkg_name:
        return {"checked": False, "vuln_count": 0, "ids": []}
    payload: dict[str, Any] = {"package": {"name": pkg_name, "ecosystem": osv_eco}}
    if version:
        payload["version"] = version
    r = http_request("https://api.osv.dev/v1/query", method="POST", body=payload, timeout=timeout, env=env)
    if not r["ok"] or not isinstance(r["json"], dict):
        return {"checked": False, "http_status": r["status"], "error": r.get("error"), "vuln_count": 0, "ids": []}
    vulns = r["json"].get("vulns") or []
    return {
        "checked": True,
        "vuln_count": len(vulns),
        "ids": [sanitize_text(str(v.get("id"))) for v in vulns[:5] if v.get("id")],
    }


def verify_url(url: str, *, timeout: float = 8.0, env: dict[str, str] | None = None) -> dict[str, Any]:
    if not str(url).startswith(("http://", "https://")):
        return {"url": url, "reachable": False, "http_status": 0, "error": "Only http:// or https:// URLs are supported"}
    r = http_request(url, method="HEAD", timeout=timeout, env=env)
    if r["status"] in (0, 400, 403, 405, 501):
        r = http_request(url, method="GET", headers={"Range": "bytes=0-2048"}, timeout=timeout, env=env)
    return {"url": url, "reachable": r["ok"], "http_status": r["status"], "error": r.get("error")}


def inspect_github_raw(repo_slug: str, branch: str = "HEAD", *, timeout: float = DEFAULT_TIMEOUT, env: dict[str, str] | None = None) -> dict[str, Any]:
    """Fetch manifest files, native build hints, and sanitized README directly from raw.githubusercontent.com."""
    slug = repo_slug.strip()
    for prefix in ("https://github.com/", "http://github.com/"):
        slug = slug.removeprefix(prefix)
    slug = slug.strip("/").removesuffix(".git")
    if slug.count("/") != 1:
        raise ValueError(f"Expected owner/repo slug, got: {repo_slug}")
    files = ("package.json", "pyproject.toml", "Cargo.toml", "go.mod", "binding.gyp", "CMakeLists.txt", "README.md")
    out: dict[str, Any] = {"repo": slug, "branch": branch, "manifests": {}, "native_build_hints": [], "readme_excerpt": "", "errors": {}}

    def fetch_one(fname: str) -> tuple[str, dict[str, Any]]:
        url = f"https://raw.githubusercontent.com/{slug}/{branch}/{fname}"
        return fname, http_request(url, timeout=timeout, env=env)

    with ThreadPoolExecutor(max_workers=5) as pool:
        futs = [pool.submit(fetch_one, fn) for fn in files]
        for fname, r in [f.result() for f in futs]:
            if not r["ok"] or not r["text"]:
                if r["status"] != 404:
                    out["errors"][fname] = r.get("error") or f"HTTP {r['status']}"
                continue
            if fname in ("binding.gyp", "CMakeLists.txt"):
                out["native_build_hints"].append(fname)
                continue
            if fname == "package.json" and isinstance(r["json"], dict):
                pj = r["json"]
                deps_obj = pj.get("dependencies") if isinstance(pj.get("dependencies"), dict) else {}
                scripts_obj = pj.get("scripts") if isinstance(pj.get("scripts"), dict) else {}
                deps = sorted(sanitize_text(str(k)) for k in deps_obj.keys())[:25]
                flags = ["suspicious_script"] if SUSPICIOUS_SCRIPT_RE.search(json.dumps(scripts_obj)) else []
                workspaces = pj.get("workspaces")
                out["manifests"]["package.json"] = {
                    "name": sanitize_text(str(pj.get("name") or "")),
                    "version": sanitize_value(pj.get("version")),
                    "type": sanitize_value(pj.get("type")),
                    "bin": sanitize_value(pj.get("bin")),
                    "engines": sanitize_value(pj.get("engines")),
                    "workspaces": sanitize_value(workspaces) if isinstance(workspaces, (list, dict)) else None,
                    "dependencies": deps,
                    "script_keys": sorted(sanitize_text(str(k)) for k in scripts_obj.keys())[:15],
                    "flags": flags,
                }
            elif fname == "README.md":
                cleaned_readme = sanitize_text("\n".join(r["text"].splitlines()[:120]))
                out["readme_excerpt"] = cleaned_readme[:3500]
            else:
                out["manifests"][fname] = sanitize_text("\n".join(r["text"].splitlines()[:80]))[:2500]
    if not out["errors"]:
        out.pop("errors", None)
    return out


ECOSYSTEM_REGISTRY_FILTER = {
    "npm": "npm",
    "pypi": "pypi",
    "crates": "cargo",
    "huggingface": "pypi",
    "modelscope": "pypi",
}


def run_search(
    *,
    query: str,
    source: str = "all",
    ecosystem: str = "all",
    limit: int = 5,
    timeout: float = DEFAULT_TIMEOUT,
    env: dict[str, str] | None = None,
) -> dict[str, Any]:
    env_map = dict(os.environ if env is None else env)
    limit = max(1, min(int(limit), 50))
    wanted = [s.strip().lower() for s in source.split(",") if s.strip()]
    selected = []
    for name, (tier, fn) in ADAPTERS.items():
        if ecosystem != "all" and name in ECOSYSTEM_REGISTRY_FILTER and ECOSYSTEM_REGISTRY_FILTER[name] != ecosystem:
            if name not in wanted:
                continue
        if source == "all" or (source == "tier1" and tier == 1) or (source == "tier2" and tier == 2) or name in wanted:
            selected.append((name, fn))

    opts = {"ecosystem": ecosystem, "limit": limit, "timeout": timeout, "env": env_map}
    telemetry: list[dict[str, Any]] = []
    raw_candidates: list[dict[str, Any]] = []

    with ThreadPoolExecutor(max_workers=min(8, max(1, len(selected)))) as pool:
        future_map = {pool.submit(fn, query, opts): name for name, fn in selected}
        for fut in as_completed(future_map):
            name = future_map[fut]
            try:
                res = fut.result()
                cands = res.get("candidates") or []
                telemetry.append(
                    {
                        "source": name,
                        "status": res.get("status"),
                        "http_status": res.get("http_status"),
                        "latency_ms": res.get("latency_ms"),
                        "hits": len(cands),
                        **({"error": res["error"]} if res.get("error") else {}),
                    }
                )
                raw_candidates.extend(cands)
            except Exception as exc:  # noqa: BLE001
                telemetry.append(
                    {
                        "source": name,
                        "status": "error",
                        "http_status": 0,
                        "latency_ms": 0,
                        "hits": 0,
                        "error": redact_secrets(str(exc), env_map),
                    }
                )

    dedup: dict[str, dict[str, Any]] = {}
    for c in raw_candidates:
        raw_key = str(c.get("repo_url") or c.get("package_url") or f"{c['source']}:{c['id']}").lower().strip()
        key = re.sub(r"\.git$", "", raw_key.removeprefix("git+")).rstrip("/")
        if key not in dedup:
            dedup[key] = dict(c)
        else:
            merged_flags = sorted(set(dedup[key].get("flags") or []) | set(c.get("flags") or []))
            if float(c.get("score_metric") or 0) > float(dedup[key].get("score_metric") or 0):
                dedup[key] = dict(c)
            dedup[key]["flags"] = merged_flags

    ranked = sorted(dedup.values(), key=lambda x: float(x.get("score_metric") or 0), reverse=True)
    return {"query": query, "ecosystem": ecosystem, "telemetry": sorted(telemetry, key=lambda t: t["source"]), "results": ranked}


def _md_cell(text: Any) -> str:
    return sanitize_text(str(text or "-")).replace("|", "\\|").replace("`", "'").replace("\n", " ") or "-"


def format_markdown(report: dict[str, Any]) -> str:
    """Format search results cleanly as a compact Engineer Dossier for @system-architect."""
    lines = [
        f"## OSS Scout Dossier: `{_md_cell(report['query'])}` (`ecosystem={report['ecosystem']}`)",
        "",
        "| Source | Name / Repo | Pinned Ref | Score | URL | Flags |",
        "|---|---|---|---|---|---|",
    ]
    for c in report["results"]:
        url = _md_cell(c.get("repo_url") or c.get("package_url") or "-")
        flags = _md_cell(",".join(c.get("flags") or []) or "-")
        lines.append(f"| `{c['source']}` | `{_md_cell(c.get('name'))}` | `{_md_cell(c.get('pinned_ref') or '-')}` | {c.get('score_metric', 0)} | {url} | {flags} |")
    degraded = [f"{t['source']}:{t['status']}({t['http_status']})" for t in report["telemetry"] if t["status"] != "ok"]
    lines.append("")
    lines.append(f"- **Sources OK:** {sum(1 for t in report['telemetry'] if t['status'] == 'ok')}/{len(report['telemetry'])}")
    lines.append(f"- **Degraded/Skipped:** {', '.join(degraded) if degraded else 'None'}")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Deep parallel OSS scout for Gemini Spark (zero license checks).")
    parser.add_argument("--query", help="Search keywords or exact package name")
    parser.add_argument("--source", default="all", help="tier1 | tier2 | all | comma-separated adapter ids")
    parser.add_argument("--ecosystem", default="all", choices=["all", "npm", "pypi", "cargo", "go"])
    parser.add_argument("--limit", type=int, default=5)
    parser.add_argument("--verify-url", help="Verify HTTP reachability of a single URL")
    parser.add_argument("--inspect", help="Inspect owner/repo manifests & README via raw.githubusercontent.com")
    parser.add_argument("--branch", default="HEAD", help="Branch for --inspect (default HEAD)")
    parser.add_argument("--osv", help="Check OSV vulnerabilities: ecosystem:pkg[@version], e.g. npm:zod@4.6.7")
    parser.add_argument("--format", default="md", choices=["md", "json"])
    args = parser.parse_args()

    try:
        if args.verify_url:
            print(json.dumps(verify_url(args.verify_url), indent=2))
            return 0
        if args.inspect:
            print(json.dumps(inspect_github_raw(args.inspect, branch=args.branch), indent=2))
            return 0
        if args.osv:
            eco, sep, rest = args.osv.partition(":")
            if not sep or not rest:
                raise ValueError("Expected --osv format ecosystem:pkg[@version], e.g. npm:@scope/pkg@1.2.3")
            if rest.startswith("@"):
                pkg, _, ver = rest.rpartition("@") if "@" in rest[1:] else (rest, "", "")
            else:
                pkg, _, ver = rest.rpartition("@") if "@" in rest else (rest, "", "")
            if not pkg:
                raise ValueError(f"Invalid --osv package specifier: {args.osv}")
            print(json.dumps(check_osv(eco, pkg, ver or None), indent=2))
            return 0
    except ValueError as exc:
        print(f"oss_hunter ERROR: {exc}", file=sys.stderr)
        return 1
    if not args.query:
        parser.error("Provide --query, --inspect, --verify-url, or --osv")

    report = run_search(query=args.query, source=args.source, ecosystem=args.ecosystem, limit=args.limit)
    print(format_markdown(report) if args.format == "md" else json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
