# Review Checklist (`REVIEW.md`) — `the-studio-ai-ops` Maintainer Gates

## Global Evidence & Quality Gates
- **Triggered by:** **
- [ ] Run `npm run ops:verify` and `python3 -m unittest discover -s gemini-web-skills/tests -p "test_*.py" -v` after final edit.
- [ ] Verify target-app injection cleanly excludes harness-only `evals/` and internal tokens (`init-project.mjs`).

## Harness Runtime Scripts & CI
- **Triggered by:** scripts/**, .github/workflows/**, pixi.toml, package.json
- [ ] Scripts contain zero `eslint-disable`, bare `catch {}`, or unguarded `JSON.parse` / unbounded `fetch`.
- [ ] `.github/workflows/ci.yml` runs reliably on both lockfile-present and lockfile-absent repos (`APP_URL` set, `setup-system.sh` + `run-env.sh` + tests).

## Gemini Web Skills (`gemini-web-skills/`)
- **Triggered by:** gemini-web-skills/**
- [ ] `oss_hunter.py` preserves zero-license-filtering, union-merges flags on dedup, strips prompt injections via `sanitize_text`, and uses Python stdlib only.
- [ ] `package_skills.py` builds deterministic reproducible zips <= 500 KB cleanly without mutating tracked `dist/*.zip` during tests.

## Target Templates (`templates/`, `.gemini/skills/`)
- **Triggered by:** templates/**, .gemini/skills/**, WORKFLOW_GUIDE.md, CUSTOM_INSTRUCTIONS.txt
- [ ] Templates match v2 `specs/` layout (`00-architecture.md` + `0X-slice/{SPEC,PROMPT}.md`), loopback `Origin` dev policy, and 4 GiB RAM limits cleanly.
