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


def redact_secrets(text: str, env: dict[str, str] | None = None) -> str:
    """Mask any configured token values before writing output or errors."""
    out = str(text or "")
    source = env if env is not None else os.environ
    for key in SECRET_ENV_KEYS:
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
            raw = resp.read().decode("utf-8", errors="replace")
            latency = round((time.monotonic() - t0) * 1000)
            parsed = None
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
            raw = err.read().decode("utf-8", errors="replace")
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
    summary = str(fields.get("summary") or "").strip().replace("\n", " ")[:220]
    return {
        "source": source,
        "id": str(fields.get("id") or ""),
        "name": str(fields.get("name") or ""),
        "repo_url": fields.get("repo_url"),
        "package_url": fields.get("package_url"),
        "pinned_ref": fields.get("pinned_ref"),
        "score_metric": fields.get("score_metric") or 0,
        "last_updated": fields.get("last_updated"),
        "summary": summary,
        "flags": list(fields.get("flags") or []),
    }


def _dig(obj: Any, *keys: str) -> Any:
    """Safely traverse nested dicts without AttributeError on JSON null values."""
    cur = obj
    for k in keys:
        if not isinstance(cur, dict):
            return None
        cur = cur.get(k)
    return cur


def first_token(query: str) -> str:
    parts = query.strip().split()
    return parts[0].lower() if parts else ""


def search_depsdev(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    sys_map = {"npm": "NPM", "pypi": "PYPI", "cargo": "CARGO", "go": "GO"}
    sys_name = sys_map.get(opts["ecosystem"], "NPM")
    pkg = first_token(query)
    if not pkg:
        return {"status": "ok", "http_status": 0, "latency_ms": 0, "candidates": []}
    url = f"https://api.deps.dev/v3/systems/{sys_name}/packages/{urllib.parse.quote(pkg, safe='')}"
    r = http_request(url, timeout=opts["timeout"], env=opts["env"])
    if not r["ok"] or not isinstance(r["json"], dict):
        st = "ok" if r["status"] == 404 else ("rate_limited" if r["status"] == 429 else "error")
        return {"status": st, "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
    versions = r["json"].get("versions") or []
    latest = versions[-1] if versions else None
    cands = []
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
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": cands}


def search_ecosystems(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    eco_map = {"npm": "npmjs.org", "pypi": "pypi.org", "cargo": "crates.io", "go": "proxy.golang.org"}
    reg = eco_map.get(opts["ecosystem"], "npmjs.org")
    pkg = first_token(query)
    if not pkg:
        return {"status": "ok", "http_status": 0, "latency_ms": 0, "candidates": []}
    url = f"https://packages.ecosyste.ms/api/v1/registries/{reg}/packages/{urllib.parse.quote(pkg, safe='')}"
    r = http_request(url, timeout=opts["timeout"], env=opts["env"])
    if not r["ok"] or not isinstance(r["json"], dict):
        st = "ok" if r["status"] == 404 else ("rate_limited" if r["status"] == 429 else "error")
        return {"status": st, "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
    d = r["json"]
    cand = norm_candidate(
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
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": [cand]}


def search_npm(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    url = f"https://registry.npmjs.org/-/v1/search?text={urllib.parse.quote(query)}&size={opts['limit']}"
    r = http_request(url, timeout=opts["timeout"], env=opts["env"])
    objs = (r["json"] or {}).get("objects") if isinstance(r["json"], dict) else None
    if not r["ok"] or not isinstance(objs, list):
        return {"status": "error", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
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
    pkg = first_token(query)
    if not pkg:
        return {"status": "ok", "http_status": 0, "latency_ms": 0, "candidates": []}
    url = f"https://pypi.org/pypi/{urllib.parse.quote(pkg, safe='')}/json"
    r = http_request(url, timeout=opts["timeout"], env=opts["env"])
    info = (r["json"] or {}).get("info") if isinstance(r["json"], dict) else None
    if not r["ok"] or not isinstance(info, dict):
        st = "ok" if r["status"] == 404 else "error"
        return {"status": st, "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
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
        return {"status": "error", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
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
        st = "rate_limited" if r["status"] in (403, 429) else "error"
        return {"status": st, "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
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
        st = "rate_limited" if r["status"] == 429 else "error"
        return {"status": st, "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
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
        st = "rate_limited" if r["status"] == 429 else "error"
        return {"status": st, "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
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
        st = "rate_limited" if r["status"] == 429 else "error"
        return {"status": st, "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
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
        st = "auth_missing" if r["status"] in (401, 403) else ("rate_limited" if r["status"] == 429 else "error")
        return {"status": st, "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
    cands = [
        norm_candidate("swh", id=x.get("url"), name=x.get("url"), repo_url=x.get("url"), summary="Archived origin in Software Heritage")
        for x in r["json"][: opts["limit"]]
    ]
    return {"status": "ok", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": cands}


def search_huggingface(query: str, opts: dict[str, Any]) -> dict[str, Any]:
    url = f"https://huggingface.co/api/models?search={urllib.parse.quote(query)}&sort=downloads&direction=-1&limit={opts['limit']}"
    r = http_request(url, timeout=opts["timeout"], env=opts["env"])
    if not r["ok"] or not isinstance(r["json"], list):
        return {"status": "error", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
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
        return {"status": "ok" if r["ok"] else "error", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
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
        return {"status": "error", "http_status": r["status"], "latency_ms": r["latency_ms"], "candidates": []}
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
    vulns = (r["json"] or {}).get("vulns") if isinstance(r["json"], dict) else []
    if not r["ok"]:
        return {"checked": False, "http_status": r["status"], "vuln_count": 0, "ids": []}
    vulns = vulns or []
    return {
        "checked": True,
        "vuln_count": len(vulns),
        "ids": [v.get("id") for v in vulns[:5] if v.get("id")],
    }


def verify_url(url: str, *, timeout: float = 8.0, env: dict[str, str] | None = None) -> dict[str, Any]:
    r = http_request(url, method="HEAD", timeout=timeout, env=env)
    if r["status"] == 405:
        r = http_request(url, method="GET", timeout=timeout, env=env)
    return {"url": url, "reachable": r["ok"], "http_status": r["status"], "error": r.get("error")}


def inspect_github_raw(repo_slug: str, branch: str = "HEAD", *, timeout: float = DEFAULT_TIMEOUT, env: dict[str, str] | None = None) -> dict[str, Any]:
    """Fetch manifest files and README snippet directly from raw.githubusercontent.com (no 60/hr REST quota)."""
    slug = repo_slug.strip().removeprefix("https://github.com/").strip("/")
    if slug.count("/") != 1:
        raise ValueError(f"Expected owner/repo slug, got: {repo_slug}")
    files = ("package.json", "pyproject.toml", "Cargo.toml", "go.mod", "README.md")
    out: dict[str, Any] = {"repo": slug, "branch": branch, "manifests": {}, "readme_excerpt": ""}

    def fetch_one(fname: str) -> tuple[str, dict[str, Any]]:
        url = f"https://raw.githubusercontent.com/{slug}/{branch}/{fname}"
        return fname, http_request(url, timeout=timeout, env=env)

    with ThreadPoolExecutor(max_workers=5) as pool:
        futs = [pool.submit(fetch_one, fn) for fn in files]
        for fname, r in [f.result() for f in futs]:
            if not r["ok"] or not r["text"]:
                continue
            if fname == "package.json" and isinstance(r["json"], dict):
                pj = r["json"]
                deps = sorted(list((pj.get("dependencies") or {}).keys()))[:25]
                scripts = pj.get("scripts") or {}
                flags = ["suspicious_script"] if SUSPICIOUS_SCRIPT_RE.search(json.dumps(scripts)) else []
                out["manifests"]["package.json"] = {
                    "name": pj.get("name"),
                    "version": pj.get("version"),
                    "type": pj.get("type"),
                    "bin": pj.get("bin"),
                    "engines": pj.get("engines"),
                    "dependencies": deps,
                    "script_keys": sorted(list(scripts.keys()))[:15],
                    "flags": flags,
                }
            elif fname == "README.md":
                lines = [ln for ln in r["text"].splitlines()[:70]]
                out["readme_excerpt"] = "\n".join(lines)[:2500]
            else:
                out["manifests"][fname] = "\n".join(r["text"].splitlines()[:60])[:2000]
    return out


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
    wanted = [s.strip().lower() for s in source.split(",") if s.strip()]
    selected = []
    for name, (tier, fn) in ADAPTERS.items():
        if source == "all" or (source == "tier1" and tier == 1) or (source == "tier2" and tier == 2) or name in wanted:
            selected.append((name, fn))

    opts = {"ecosystem": ecosystem, "limit": limit, "timeout": timeout, "env": env_map}
    telemetry: list[dict[str, Any]] = []
    raw_candidates: list[dict[str, Any]] = []

    with ThreadPoolExecutor(max_workers=min(8, max(1, len(selected)))) as pool:
        future_map = {pool.submit(fn, query, opts): name for name, fn in selected}
        for fut in as_completed(future_map):
            name = future_map[fut]
            res = fut.result()
            cands = res.get("candidates") or []
            telemetry.append(
                {
                    "source": name,
                    "status": res.get("status"),
                    "http_status": res.get("http_status"),
                    "latency_ms": res.get("latency_ms"),
                    "hits": len(cands),
                }
            )
            raw_candidates.extend(cands)

    dedup: dict[str, dict[str, Any]] = {}
    for c in raw_candidates:
        raw_key = str(c.get("repo_url") or c.get("package_url") or f"{c['source']}:{c['id']}").lower().strip()
        key = re.sub(r"\.git$", "", raw_key.removeprefix("git+")).rstrip("/")
        if key not in dedup or (c.get("score_metric", 0) > dedup[key].get("score_metric", 0)):
            dedup[key] = c

    ranked = sorted(dedup.values(), key=lambda x: float(x.get("score_metric") or 0), reverse=True)
    return {"query": query, "ecosystem": ecosystem, "telemetry": sorted(telemetry, key=lambda t: t["source"]), "results": ranked}


def format_markdown(report: dict[str, Any]) -> str:
    """Format search results cleanly as a compact Engineer Dossier for @system-architect."""
    lines = [
        f"## OSS Scout Dossier: `{report['query']}` (`ecosystem={report['ecosystem']}`)",
        "",
        "| Source | Name / Repo | Pinned Ref | Score | URL | Flags |",
        "|---|---|---|---|---|---|",
    ]
    for c in report["results"]:
        url = c.get("repo_url") or c.get("package_url") or "-"
        flags = ",".join(c.get("flags") or []) or "-"
        lines.append(f"| `{c['source']}` | `{c['name']}` | `{c.get('pinned_ref') or '-'}` | {c.get('score_metric', 0)} | {url} | {flags} |")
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

    if args.verify_url:
        print(json.dumps(verify_url(args.verify_url), indent=2))
        return 0
    if args.inspect:
        print(json.dumps(inspect_github_raw(args.inspect, branch=args.branch), indent=2))
        return 0
    if args.osv:
        eco_pkg, _, ver = args.osv.partition("@")
        eco, _, pkg = eco_pkg.partition(":")
        print(json.dumps(check_osv(eco, pkg, ver or None), indent=2))
        return 0
    if not args.query:
        parser.error("Provide --query, --inspect, --verify-url, or --osv")

    report = run_search(query=args.query, source=args.source, ecosystem=args.ecosystem, limit=args.limit)
    print(format_markdown(report) if args.format == "md" else json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
