#!/usr/bin/env python3
"""Build clean Gemini Web skill archives under dist/ excluding hidden OS/cache junk."""

from __future__ import annotations

from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
SKILLS = ("intake-architect", "system-architect", "repo-scout")
SKIP_NAMES = {".DS_Store", "__pycache__", "__MACOSX"}
SKIP_SUFFIXES = (".pyc", ".pyo")


def should_skip(path: Path) -> bool:
    if any(part.startswith(".") or part in SKIP_NAMES for part in path.parts):
        return True
    return path.suffix in SKIP_SUFFIXES


def build_all() -> list[Path]:
    DIST.mkdir(parents=True, exist_ok=True)
    built: list[Path] = []
    for name in SKILLS:
        src_dir = ROOT / name
        skill_md = src_dir / "SKILL.md"
        if not skill_md.is_file():
            raise FileNotFoundError(f"Missing {skill_md}")
        zip_path = DIST / f"{name}.zip"
        file_count = 0
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for item in sorted(src_dir.rglob("*")):
                if not item.is_file():
                    continue
                rel = item.relative_to(src_dir)
                if should_skip(rel):
                    continue
                zf.write(item, arcname=rel.as_posix())
                file_count += 1
        if file_count > 10:
            raise ValueError(f"{name}.zip has {file_count} files (exceeds 10-file Gemini ZIP limit)")
        built.append(zip_path)
    return built


if __name__ == "__main__":
    for p in build_all():
        print(f"Built {p}")
