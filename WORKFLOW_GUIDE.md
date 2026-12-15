# `the-studio-ai-ops` — সম্পূর্ণ এন্ড-টু-এন্ড ওয়ার্কফ্লো গাইড (A to Z)

এই গাইডটি পুরো ইকোসিস্টেমের শুরু থেকে শেষ পর্যন্ত প্র্যাকটিক্যাল ম্যানুয়াল: **Gemini Web (ডিসকাস + Spark OSS হান্টিং + Google Docs স্পেক)** → **Google AI Studio Session 1 (অটো-ইনজেকশন + `specs/` ফোল্ডার + Pixi/Root/Test সেটআপ + Secrets + GitHub Sync)** → **AI Studio Session `2..N` (Plan-First MDM বিল্ড + হুক + Playwright + 16 GiB CI)**।

---

## ১. একবারের প্রি-সেটআপ (যেভাবে ৩টি স্কিল Gemini Web-এ বসাবে)

১. [gemini.google.com](https://gemini.google.com/) খোলো → বাম সাইডবারে **Menu → Customize → Skills → Upload**।
২. এই রেপোর `gemini-web-skills/dist/` ফোল্ডার থেকে ৩টি `.zip` আলাদা আলাদা আপলোড করো:
   - `gemini-web-skills/dist/intake-architect.zip` — *(ভয়েস ডাম্প → বাংলা রিভিউ → English JSON Brief)*
   - `gemini-web-skills/dist/system-architect.zip` — *(আর্কিটেক্ট ডিসকাস + Spark লুপ + Google Docs `SPEC.md` + AI Studio প্রম্পট)*
   - `gemini-web-skills/dist/repo-scout.zip` — *(Gemini Spark-এ Python দিয়ে লাইভ ওপেন-সোর্স প্যাকেজ ও ম্যানিফেস্ট স্ক্যানার)*
   > *(যদি কোনো ব্রাউজারে `.zip`-এ `.py` আপলোডে সমস্যা করে, শুধু `repo-scout/SKILL.md` আপলোড করলেও তার ভেতরে থাকা Python `stdlib` ফলব্যাক দিয়ে Spark হুবহু একইভাবে কাজ করবে।)*

---

## ২. পুরো ওয়ার্কফ্লো পাইপলাইন (এক নজরে)

```text
[ধাপ ১: Gemini Normal Chat — @intake-architect]
  অগোছালো বাংলা/বাংলিশ ভয়েস ডাম্প
        ↓ (ফ্লাপ বাদ দিয়ে বাংলায় সামারি + সিক্রেট রিড্যাক্ট + অস্পষ্ট পয়েন্ট)
  তুমি বলবে "Yes" → পাওয়ারফুল English JSON Engineering Brief

[ধাপ ২: Gemini Normal Chat (Neon High) — @system-architect  ⇄  Gemini Spark — @repo-scout]
  JSON পেস্ট → আগে ৩টি Failure Mode + Stack তর্ক
        ↓ দরকার হলে বড় Mission Prompt দেবে ("@repo-scout দিয়ে এটা চালাও")
  Spark ট্যাবে @repo-scout চালিয়ে Verified OSS Dossier আনবে → আবার ডিসকাস চ্যাটে দেবে
  (সন্তুষ্ট না হলে @system-architect Follow-Up Spark প্রম্পট দেবে — যতক্ষণ না পারফেক্ট হয়)
        ↓ (ঐচ্ছিক: আলাদা ফ্রেশ ট্যাবে দ্রুত Goldfish স্যানিটি চেক)
        ↓ তুমি বলবে "ঠিক আছে এখন ফাইনাল"
  Google Docs-এ পূর্ণাঙ্গ ইংরেজি SPEC.md (Drive অফ থাকলে চ্যাটে ফুল Markdown ফলব্যাক)
  + AI Studio Custom instructions + Session 1 Launch Prompt
        ↓ Google Doc থেকে File → Download → Markdown (.md) করে SPEC.md নামে নামাও

[ধাপ ৩: Google AI Studio Build — Session 1 (Zero App Code, Setup + .env.example + GitHub Sync)]
  নতুন App (Next.js বা React) → Custom instructions পেস্ট → SPEC.md অ্যাটাচ → Session 1 Prompt:
  1. `curl -fsSL https://raw.githubusercontent.com/almazid-shisir/the-studio-ai-ops/main/scripts/bootstrap.sh | bash`
     (কোনো পিসি/টোকেন ছাড়াই ৭টি MDM স্কিল, REVIEW.md, prebuild হুক, run-env.sh, ci.yml ইনজেক্ট!)
  2. ডিস্কে `SPEC.md` না থাকলে অ্যাটাচ করা টেক্সট থেকে সেভ করবে
  3. `pixi.toml` মিনিমাল আপডেট → `bash scripts/run-env.sh --sync-only` → `pixi.lock` তৈরি + ক্যাশ ক্লিন
  4. OS প্যাকেজ লাগলে `scripts/setup-system.sh` আপডেট + রান (`uid=0` non-interactive `apt-get` + clean)
  5. `vitest`/`tsx` + ESLint + `@electric-sql/pglite` (Cloud SQL হলে) + `.env.example` + `AGENTS.md`/`GEMINI.md` + `specs/00..NN/` তৈরি
  6. `app/`/`src/`-এ ফিচার কোড না লিখে STOP
  7. তৈরি হওয়া `.env.example` দেখে Settings -> Secrets পূরণ করো → Export → Push to GitHub

[ধাপ ৪: Google AI Studio Build — Session 2..N (প্রতি স্লাইসে ফ্রেশ GitHub-Imported সেশন)]
  New App → Import from GitHub → Custom instructions পেস্ট → (অন্য অ্যাকাউন্ট হলে Secrets/APP_URL চেক) → Plan mode ON →
  "Read AGENTS.md, PROGRESS.md, specs/00-architecture.md, and execute the next PENDING slice under specs/ (`specs/0X-<slice>/PROMPT.md`) strictly."
  ├── [Plan Mode] Read-only পরিদর্শন + `checks-before-coding.mjs` → ইউজারের Plan Approval
  ├── [Execute] `bash scripts/run-env.sh --sync-only` (দরকার হলে `setup-system.sh`) → `:3000` প্রোব
  ├── `studio-feature-builder` (TDD + `@electric-sql/pglite` + Small Chunks, 1 file at a time)
  ├── `studio-ui-craft` (Desktop 1440px + Mobile 390px `playwright-cli` চেক, zero mock data)
  ├── `studio-simplify` + `studio-code-review`
  ├── `studio-claim-verifier` (`npm run ops:verify` + `tsc` + `studio-gate --health-url` + `curl` + `playwright-cli` + MDM Self-Audit; ৪ GiB-এ :3000 চালু রেখে `npm run build` নয়!)
  └── `PROGRESS.md` আপডেট → GitHub Sync → 16 GiB GitHub Actions CI-তে পূর্ণ `npm run build` + `postgres:16`!
```

---

## ৩. বিস্তারিত ধাপ-বাই-ধাপ ব্যবহারবিধি

### ধাপ ১: অগোছালো ভয়েস আইডিয়া থেকে প্রিসিশন JSON Brief (`@intake-architect`)
1. `gemini.google.com`-এ নতুন চ্যাট খুলে `@intake-architect` সিলেক্ট করো।
2. তোমার আইডিয়া নিয়ে লম্বা ভয়েস নোট (বাংলা/বাংলিশ) দাও। কোনটা গুরুত্বপূর্ণ আর কোনটা পুনরাবৃত্তি তা ভাবার দরকার নেই (ভুলে কোনো API key বললেও স্কিল তা `[REDACTED]` করবে)।
3. স্কিলটি তোমাকে **বাংলায় সাজানো সামারি** দেখাবে (`মূল লক্ষ্য`, `User Flows`, `Required Capabilities`, `Reference Repos & URLs`, `Non-Goals`, `Tech Hints`, `অস্পষ্টতা`) এবং থামবে।
4. ভুল বা বাদ পড়া কিছু থাকলে ঠিক করো; সব ঠিক থাকলে শুধু **`Yes`** লেখো → স্কিলটি পরের ধাপের জন্য **English JSON Engineering Brief** তৈরি করে দেবে।

---

### ধাপ ২: রিয়েল আর্কিটেক্ট ডিবেট + রিকার্সিভ Spark OSS হান্টিং (`@system-architect` ⇄ `@repo-scout`)
1. `gemini.google.com`-এ **নতুন চ্যাট (`Neon High`)** খোলো, `@system-architect` সিলেক্ট করো, এবং ধাপ ১-এর JSON ব্লক পেস্ট করো।
2. আর্কিটেক্ট প্রথমে সায় না দিয়ে:
   - আইডিয়ার **৩টি সম্ভাব্য ফাটল (`Failure Modes`)** দেখাবে,
   - `Next.js` vs `React (Vite)`, `Cloud SQL (@electric-sql/pglite + postgres:16)` vs `Firebase`, `1P` vs `3P OAuth` ও রুট `apt`/`pixi` চাহিদা প্রস্তাব করবে,
   - এবং ওপেন-সোর্স প্যাকেজ খুঁজতে তোমাকে **১টি ডিটেইলড `@repo-scout` মিশন প্রম্পট** দেবে।
3. অন্য ট্যাবে **Gemini Spark (`Tasks / Computer`)** খুলে `@repo-scout` সিলেক্ট করে ওই মিশন প্রম্পট পেস্ট করো:
   - Spark তার Linux কন্টেইনারে `Python 3.11` দিয়ে প্যারালালভাবে `deps.dev`, `ecosyste.ms`, `npm`, `pypi`, `crates.io`, `osv.dev` ও `raw.githubusercontent.com` (`package.json`, `Cargo.toml`, `pyproject.toml`, `README.md`) স্ক্যান করে (**কোনো লাইসেন্স ফিল্টার ছাড়াই**) কমপ্যাক্ট Dossier দেবে।
4. Spark-এর উত্তর এনে Normal Chat (`@system-architect`)-এ পেস্ট করো।
   - উত্তর অপর্যাপ্ত বা প্যাকেজ ভারী হলে `@system-architect` নিজেই তোমাকে **Round 2 Follow-Up Spark প্রম্পট** দেবে—যতক্ষণ না ১০০% সঠিক ওপেন-সোর্স স্ট্যাক নির্ধারিত হয়।
5. *(ঐচ্ছিক নিরপেক্ষ রিভিউ)* ফাইনাল করার আগে চাইলে `@system-architect`-এর দেওয়া ফ্রেশ-ট্যাব Goldfish স্যানিটি প্রম্পট দিয়ে অন্য একটি পরিষ্কার চ্যাটে দ্রুত দুর্বলতা যাচাই করে নিতে পারো।
6. সব আর্কিটেকচার, DB, Auth, এবং Slice বিভাজন নিয়ে তর্ক-বিতর্ক শেষে যখন সন্তুষ্ট হবে, লেখো: **`ঠিক আছে এখন ফাইনাল`**।
7. `@system-architect` **Google Docs**-এ পূর্ণাঙ্গ ইংরেজি `SPEC.md` লিখবে (সব স্লাইস সম্পূর্ণ ঢুকেছে কি না চেক করে, অথবা Drive অ্যাক্সেস না থাকলে কপি-যোগ্য পূর্ণ Markdown দিয়ে) এবং চ্যাটে দেবে:
   - AI Studio `Custom instructions`
   - **Session 1 Launch Prompt**।
8. ওই Google Doc খুলে **`File → Download → Markdown (.md)`** করে `SPEC.md` নামে সেভ করো এবং কোড ব্লক বা `\_` / `\*` অযথা এস্কেপ হয়েছে কি না এক নজর দেখে নাও।

---

### ধাপ ৩: Google AI Studio Session 1 (অটো হারনেস ইনজেকশন + `.env.example` + Secrets + `specs/`)
1. [aistudio.google.com](https://aistudio.google.com/) → **Build** → নতুন অ্যাপ তৈরি করো (`Advanced settings → Framework`: `Next.js` বা `React` যা স্পেকে ঠিক হয়েছে)।
2. **Advanced settings → System instructions → Custom instructions**-এ `CUSTOM_INSTRUCTIONS.txt` (বা `@system-architect`-এর দেওয়া ব্লক) পেস্ট করো।
3. চ্যাটের `+` বাটনে ডাউনলোড করা **`SPEC.md`** অ্যাটাচ করে **Session 1 Launch Prompt** চালাও। ভেতরে অটোমেটিক যা হবে:
   - পাবলিক রেপো থেকে `scripts/bootstrap.sh` চালিয়ে নন-ডেসট্রাক্টিভভাবে **৭টি MDM `.gemini/skills/`**, `REVIEW.md`, `floor-guard.mjs`, `checks-before-coding.mjs`, `studio-gate.mjs`, `run-env.sh`, `setup-system.sh`, `ci.yml`, পরিষ্কার `.env.example`, এবং `package.json` হুক (`prebuild` + `ops:verify`) ইনজেক্ট করবে।
   - `SPEC.md` ডিস্কে না থাকলে অ্যাটাচ করা টেক্সট থেকে `SPEC.md` সেভ করবে।
   - মিনিমাল `pixi.toml` সেট করে `bash scripts/run-env.sh --sync-only` চালিয়ে `/tmp/studio-env`-তে বাইনারি নামাবে, ক্যাশ মুছে ৪ GiB র‍্যাম বাঁচাবে ও ছোট **`pixi.lock`** জেনারেট করবে।
   - OS লাইব্রেরি লাগলে `scripts/setup-system.sh`-এ লক করে একবার রান করবে।
   - `package.json`-এ `"test"` (`vitest` / `tsx`), নন-ইন্টারঅ্যাকটিভ ESLint কনফিগ, ও প্রয়োজন হলে `@electric-sql/pglite` + `ci.yml` `postgres:16` প্রস্তুত করবে।
   - `specs/00-architecture.md` ও প্রতিটি ফিচার ফোল্ডারে `specs/01..NN-<slice>/SPEC.md` + `PROMPT.md` বানিয়ে `AGENTS.md`, `GEMINI.md` (`--sync-rules`), ও `PROGRESS.md` (`00-arch` = `DONE`) লিখবে ও **অ্যাপ কোড না লিখেই STOP করবে**। (পরে `pixi.toml` বদলালে চালাবে `bash scripts/run-env.sh --update-lock --sync-only`।)
4. **এখন (.env.example তৈরি হওয়ার পর):** `.env.example`-এ যে কী-গুলোর নাম আছে সেগুলোর আসল ভ্যালু **Settings → Secrets**-এ বসাও (`GEMINI_API_KEY` ও `APP_URL` AI Studio অটো দেয়)।
5. ডান পাশে **Export → Push to GitHub** করে রেপোটা GitHub-এ পুশ করে দাও।

---

### ধাপ ৪: Google AI Studio Session `2..N` (প্রতি ফোল্ডারে ক্লিন, অ্যান্টি-স্লপ বিল্ড)
1. একটি **নতুন অ্যাপ / নতুন চ্যাট** খোলো → `+` → **Import from GitHub** দিয়ে ওই রেপোটি আনো।
2. **Advanced settings → Custom instructions**-এ আবার `CUSTOM_INSTRUCTIONS.txt` পেস্ট করো এবং **Plan mode** অন করো।
3. **মাল্টি-অ্যাকাউন্ট / নতুন ইমপোর্ট চেকলিস্ট (অন্য Google Pro অ্যাকাউন্টে কোটা নিলে অবশ্যই করবে):**
   - নতুন অ্যাকাউন্টে AI Studio-র পুরোনো **Settings → Secrets** আসে না—তাই `.env.example` দেখে Secrets আবার বসাও।
   - নতুন ইমপোর্টে AI Studio নতুন **`APP_URL`** তৈরি করে—অ্যাপে 3P OAuth (`Google/GitHub/Custom`) থাকলে OAuth প্রোভাইডারের ড্যাশবোর্ডে নতুন `${APP_URL}/auth/callback` যোগ করো।
   - প্রতি সেশনের Execute ধাপে এজেন্ট `bash scripts/setup-system.sh && bash scripts/run-env.sh --sync-only` চালিয়ে কন্টেইনারের টুলগুলো নতুন করে তুলে নেবে।
4. `PROGRESS.md` দেখে পরবর্তী `PENDING` স্লাইস ফোল্ডারের জন্য শুধু ১ লাইনের প্রম্পট দাও:
   ```text
   Read AGENTS.md, PROGRESS.md, specs/00-architecture.md, and follow the next PENDING slice PROMPT.md under specs/ strictly (`specs/0X-<slice>/PROMPT.md`). Inspect read-only, run checks-before-coding first, and present your Plan before editing files or running install scripts.
   ```
5. **Plan Approval-এর পর Execute ধাপে AI যা করবে:**
   - `scripts/run-env.sh --sync-only` (এবং দরকার হলে `setup-system.sh`) দিয়ে এনভায়রনমেন্ট তুলে নেবে।
   - `:3000` সার্ভার আগে থেকে চালু আছে কি না প্রোব করবে (থাকলে সেটাই ব্যবহার করবে, না থাকলে নিজে স্টার্ট ও শেষে ক্লিনআপ করবে)।
   - `studio-feature-builder` দিয়ে TDD (`RED -> GREEN`, Cloud SQL হলে `@electric-sql/pglite` দিয়ে ইন-মেমরি টেস্ট) + ছোট চাঙ্কে (`1 file at a time`) কোড করবে, `studio-ui-craft` দিয়ে রেসপন্সিভ UI বানাবে, `studio-simplify` ও `studio-code-review` করবে।
   - **৪ GiB র‍্যাম ও `.next/` বাঁচাতে** চলমান `:3000` ডেভ সার্ভারে ভারী `npm run build` না চালিয়ে চালাবে `npm run ops:verify` (`floor-guard --all`, `studio-gate`, `lint`, `test` — PGlite থাকলে `--maxWorkers=1`) + `npx tsc --noEmit` + `node scripts/studio-gate.mjs --health-url "<slice_verify_url>"`!
   - ডেভ/টেস্ট মোডে (`NODE_ENV !== 'production'`) `Origin` চেক `APP_URL`-এর পাশাপাশি `http://localhost:3000` ও `http://127.0.0.1:3000` অনুমোদন করবে (এবং অনুপস্থিত/`'null'`/বাইরের `Origin` `403`-এ আটকে দেবে); 3P OAuth শুরু হবে `window.open('/api/auth/start')` দিয়ে (টপ-লেভেল পপআপে `oauth_state` কুকি ও `APP_URL`-ভিত্তিক `postMessage` + ইন-মেমরি টোকেন ফলব্যাকসহ)। তাই `curl` (`-H "Origin: http://127.0.0.1:3000"`) ও `/usr/local/bin/playwright-cli` (`1440px` ও `390px`, `0` কনসোল এরর) নির্বিঘ্নে কাজ করবে!
   - শেষে MDM **Self-Audit** শেষে `Verified:` / `Not verified:` রিপোর্ট ও `PROGRESS.md` আপডেট করবে।
6. এরপর **GitHub Sync** ক্লিক করলে `.github/workflows/ci.yml` **`16 GiB RAM`-এ** পূর্ণ প্রোডাকশন `npm run build` (যেখানে `prebuild` হুক ফায়ার হয়) ও পূর্ণ টেস্ট (Cloud SQL হলে `postgres:16`-সহ) চালিয়ে দেবে। পরের `PENDING` স্লাইসের জন্য আবার নতুন সেশন!

---

## ৪. এই রেপোতে থাকা `7`টি MDM AI Studio স্কিল (`.gemini/skills/`)

| স্কিল | কখন চলে | মূল দায়িত্ব |
|---|---|---|
| `studio-bootstrap` | Session 1 | `SPEC.md` সেভ, `pixi.lock` (`/tmp`), `setup-system.sh`, `vitest`/ESLint/`pglite`, `AGENTS.md`/`GEMINI.md`, `REVIEW.md`, `specs/01..NN/{SPEC,PROMPT}.md` |
| `studio-feature-builder` | Session `2..N` | `Restate -> Inspect -> checks-before-coding -> Plan -> Approve -> Execute`, থিন OSS অ্যাডাপ্টার, 3-strikes rule |
| `studio-bug-fixer` | বাগ/রিগ্রেশন ফিক্সে | আগে রিপ্রোডাকশন (`RED`) → `rg` দিয়ে পুরো বাগ-ক্লাস ফিক্স → রিগ্রেশন টেস্ট + `REVIEW.md` আপডেট |
| `studio-ui-craft` | UI/Tailwind কাজে | ডিজাইন টোকেন, `loading`/`empty`/`error`/`disabled`, zero fake mock, `playwright-cli` Desktop+Mobile |
| `studio-simplify` | গ্রিন টেস্টের পর | ডুপ্লিকেট কোড/URL হার্ডকোডিং (`APP_URL`) ক্লিনআপ, Chesterton's Fence রিফ্যাক্টর |
| `studio-code-review` | স্লাইস শেষে | Read-only ৬-অ্যাক্সিস অডিট, টেস্ট ভ্যালিডিটি চেক, Nginx `:8080`/OAuth (`postMessage` + non-prod loopback)/CSRF/Secret যাচাই |
| `studio-claim-verifier` | হ্যান্ডঅফ ও পুশের আগে | `ops:verify`, `tsc`, `:3000` প্রোব, `curl` + হোস্টাইল ইনপুট, `playwright-cli`, MDM Self-Audit, `Verified:` স্ট্যাম্প |

---

## ৫. রেপোর নিজস্ব যাচাই কমান্ড
```bash
npm run ops:verify
python3 -m unittest discover -s gemini-web-skills/tests -p "test_*.py" -v
```
