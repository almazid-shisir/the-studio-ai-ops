#!/usr/bin/env python3
"""Build clean, deterministic Gemini Web skill archives under dist/ excluding hidden OS/cache junk."""

from __future__ import annotations

import os
from pathlib import Path
import stat
import zipfile

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
SKILLS = ("intake-architect", "system-architect", "repo-scout")
SKIP_NAMES = {".DS_Store", "__pycache__", "__MACOSX"}
SKIP_SUFFIXES = (".pyc", ".pyo")
FIXED_MTIME = (2026, 1, 1, 0, 0, 0)
MAX_FILES = 10
MAX_TOTAL_BYTES = 500_000


def should_skip(path: Path) -> bool:
    if any(part.startswith(".") or part in SKIP_NAMES for part in path.parts):
        return True
    return path.suffix in SKIP_SUFFIXES


def build_all(out_dir: Path = DIST) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    built: list[Path] = []
    for name in SKILLS:
        src_dir = ROOT / name
        skill_md = src_dir / "SKILL.md"
        if not skill_md.is_file():
            raise FileNotFoundError(f"Missing {skill_md}")
        zip_path = out_dir / f"{name}.zip"
        tmp_path = out_dir / f".{name}.zip.tmp"
        file_count = 0
        total_uncompressed = 0
        try:
            with zipfile.ZipFile(tmp_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for item in sorted(src_dir.rglob("*")):
                    if not item.is_file():
                        continue
                    rel = item.relative_to(src_dir)
                    if should_skip(rel):
                        continue
                    data = item.read_bytes()
                    total_uncompressed += len(data)
                    zinfo = zipfile.ZipInfo(rel.as_posix(), date_time=FIXED_MTIME)
                    mode = 0o755 if item.suffix in (".py", ".sh") or os.access(item, os.X_OK) else 0o644
                    zinfo.external_attr = (stat.S_IFREG | mode) << 16
                    zf.writestr(zinfo, data, compress_type=zipfile.ZIP_DEFLATED)
                    file_count += 1
            if file_count > MAX_FILES:
                raise ValueError(f"{name}.zip has {file_count} files (exceeds {MAX_FILES}-file Gemini ZIP limit)")
            if total_uncompressed > MAX_TOTAL_BYTES:
                raise ValueError(f"{name}.zip exceeds {MAX_TOTAL_BYTES} bytes uncompressed limit ({total_uncompressed} B)")
            os.replace(tmp_path, zip_path)
            built.append(zip_path)
        except Exception:
            tmp_path.unlink(missing_ok=True)
            raise
    return built


if __name__ == "__main__":
    for p in build_all():
        print(f"Built {p}")
