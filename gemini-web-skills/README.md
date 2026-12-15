# Gemini Web + AI Studio Build Skill Pack

Three zero-fluff skills packaged for `gemini.google.com > Customize > Skills` (`dist/*.zip`), orchestrating voice-to-brief intake, critical architecture debate, recursive Gemini Spark OSS hunting, Google Docs `SPEC.md` output, and GitHub-synced multi-session AI Studio Build execution.

## Packages (`dist/`)
1. **`dist/intake-architect.zip`** -> Upload to `gemini.google.com` (`Normal Chat`). Distills unstructured voice notes into a Bangla mirror summary, then emits a clean English JSON Engineering Brief on `Yes`.
2. **`dist/system-architect.zip`** -> Upload to `gemini.google.com` (`Neon High`). Exposes failure modes, drives recursive `@repo-scout` prompts for Spark, runs internal Goldfish audit on `"ঠিক আছে এখন ফাইনাল"`, writes full English `SPEC.md` into Google Docs, and emits AI Studio `Custom instructions` + `Launch Prompt`.
3. **`dist/repo-scout.zip`** -> Upload to `gemini.google.com` (`Gemini Spark`). Runs `scripts/oss_hunter.py` (`deps.dev`, `ecosyste.ms`, `npm`, `pypi`, `crates`, `osv.dev`, `raw.githubusercontent.com`) with zero software license filtering.

## Build & Verify Locally
```bash
python3 -m unittest discover -s tests -p "test_*.py" -v
python3 package_skills.py
```
