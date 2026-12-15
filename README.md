# the-studio-ai-ops

Spec-driven, anti-hallucination engineering overlay and skill pack designed natively for **Google AI Studio Build Mode** (`/app/applet/`, `.gemini/skills/`, `AGENTS.md`, `/tmp/studio-env` Pixi hydration, `playwright-cli` verification, and `16 GiB` GitHub Actions CI), paired with a local Antigravity/Gemini CLI prompt generator (`studio-prompt-master`).

## Architecture Workflow

1. **Local Architect (`studio-prompt-master`):** Give your 1–2 page raw idea to `studio-prompt-master` locally (`~/.gemini/config/skills/studio-prompt-master/SKILL.md`). It resolves `Framework` (`Next.js`, `React`, `XR Blocks`, `Android`), `Persistence` (`Firebase`, `Cloud SQL`), `Auth` (`1P` vs `3P OAuth`), and `pixi.toml` needs, then outputs a **Staged AI Studio Prompt Pack**.
2. **Non-Invasive Overlay Setup:** Apply `the-studio-ai-ops` into your target repo without overwriting AI Studio's framework `package.json`:
   ```bash
   node scripts/init-project.mjs /path/to/target-repo --install-local-skill
   ```
3. **AI Studio Settings (Once per Project):**
   - Paste [CUSTOM_INSTRUCTIONS.txt](CUSTOM_INSTRUCTIONS.txt) into **Advanced settings → System instructions → Custom instructions**.
   - Fill token placeholders from `.env.example` in **Settings → Secrets** (`GEMINI_API_KEY` and `APP_URL` are auto-injected).
4. **Prompt 1 (Spec-Only Stop Gate):** Hydrates `pixi.toml` binaries cleanly into `/tmp/studio-env` via `scripts/run-env.sh`, runs `scripts/oss-fetch.mjs` (14 OSS registries, zero license checks), writes `AGENTS.md`, `segments/`, `_contracts/`, and `.planning/`, and **stops** before editing `app/` or `src/`.
5. **Prompt 1.5 (Zero-History Goldfish Audit):** Audit specs statelessly via `node scripts/goldfish-audit.mjs` (`GEMINI_API_KEY`) or a fresh AI Studio chat tab, then click **GitHub Sync**.
6. **Prompts 2..N (Segment Build + Verify):** Build one segment per prompt, gated by `scripts/floor-guard.mjs`, `scripts/studio-gate.mjs --health-url http://127.0.0.1:3000`, `tsc`, `lint`, and headless `playwright-cli`, then click **GitHub Sync** to run `.github/workflows/ci.yml` (`16 GiB` runner).

## Verification

```bash
npm test
npm run eval
npm run floor
npm run gate
```
