# `the-studio-ai-ops` — সম্পূর্ণ এন্ড-টু-এন্ড ওয়ার্কফ্লো গাইড (A to Z)

এই গাইডটি পুরো ইকোসিস্টেমের একদম শুরু থেকে শেষ পর্যন্ত প্র্যাকটিক্যাল ম্যানুয়াল: **Gemini Web (ডিসকাস + Spark OSS হান্টিং + Google Docs স্পেক)** → **Google AI Studio Session 1 (অটো-ইনজেকশন + `specs/` ফোল্ডার + Pixi/Root সেটআপ + GitHub Sync)** → **AI Studio Session `2..N` (MDM অ্যান্টি-স্লপ বিল্ড + হুক + Playwright + 16 GiB CI)**।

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
        ↓ (ফ্লাপ বাদ দিয়ে বাংলায় সামারি + অস্পষ্ট পয়েন্ট দেখাবে)
  তুমি বলবে "Yes" → পাওয়ারফুল English JSON Engineering Brief

[ধাপ ২: Gemini Normal Chat (Neon High) — @system-architect  ⇄  Gemini Spark — @repo-scout]
  JSON পেস্ট → আগে ৩টি Failure Mode + Stack তর্ক
        ↓ দরকার হলে বড় Mission Prompt দেবে ("@repo-scout দিয়ে এটা চালাও")
  Spark ট্যাবে @repo-scout চালিয়ে Verified OSS Dossier আনবে → আবার ডিসকাস চ্যাটে দেবে
  (সন্তুষ্ট না হলে @system-architect Follow-Up Spark প্রম্পট দেবে — যতক্ষণ না পারফেক্ট হয়)
        ↓ তুমি বলবে "ঠিক আছে এখন ফাইনাল"
  Silent Goldfish Audit → Google Docs-এ পূর্ণাঙ্গ ইংরেজি SPEC.md (Canvas নয়)
  + AI Studio Custom instructions + Session 1 Launch Prompt
        ↓ Google Doc থেকে File → Download → Markdown (.md) করে SPEC.md নামে নামাও

[ধাপ ৩: Google AI Studio Build — Session 1 (Zero App Code, Setup + Folder Split + GitHub Sync)]
  নতুন App (Next.js বা React) → Custom instructions পেস্ট → SPEC.md অ্যাটাচ → Session 1 Prompt:
  1. `curl -fsSL https://raw.githubusercontent.com/almazid-shisir/the-studio-ai-ops/main/scripts/bootstrap.sh | bash`
     (কোনো পিসি/টোকেন ছাড়াই ২ সেকেন্ডে ৭টি MDM স্কিল, REVIEW.md, prebuild হুক, run-env.sh, ci.yml ইনজেক্ট!)
  2. `pixi.toml` আপডেট → `bash scripts/run-env.sh --sync-only` → `pixi.lock` তৈরি (/tmp/studio-env)
  3. OS প্যাকেজ লাগলে `scripts/setup-system.sh` আপডেট + রান (root `uid=0` non-interactive `apt-get` + clean)
  4. `AGENTS.md`, `GEMINI.md` (সিঙ্কড), `REVIEW.md`, `PROGRESS.md`, `.env.example` ও `specs/00..NN/` ফোল্ডার তৈরি
  5. `app/`/`src/`-এ হাত না দিয়ে STOP → Export → Push to GitHub

[ধাপ ৪: Google AI Studio Build — Session 2..N (প্রতি স্লাইসে ফ্রেশ GitHub-Imported সেশন)]
  New App → Import from GitHub → Custom instructions পেস্ট → Plan mode ON →
  "Read /AGENTS.md, /GEMINI.md, /PROGRESS.md, /specs/00-architecture.md, and execute /specs/01-<slice>/PROMPT.md strictly."
  ├── `checks-before-coding.mjs` (REVIEW.md-এর প্রাসঙ্গিক চেক আগে থেকে পড়ে নেওয়া)
  ├── `studio-feature-builder` (Restate → Inspect → Plan → Small Chunks, 1 file at a time)
  ├── `studio-ui-craft` (Desktop 1440px + Mobile 390px `playwright-cli` চেক, zero mock data)
  ├── `studio-simplify` + `studio-code-review`
  ├── `studio-claim-verifier` (`floor-guard.mjs` + `studio-gate.mjs` + `npm run build` (`prebuild` হুক!) + `curl` + `playwright-cli` + MDM Self-Audit)
  └── `PROGRESS.md` আপডেট → GitHub Sync → 16 GiB GitHub Actions CI Green!
```

---

## ৩. বিস্তারিত ধাপ-বাই-ধাপ ব্যবহারবিধি

### ধাপ ১: অগোছালো ভয়েস আইডিয়া থেকে প্রিসিশন JSON Brief (`@intake-architect`)
1. `gemini.google.com`-এ নতুন চ্যাট খুলে `@intake-architect` সিলেক্ট করো।
2. তোমার আইডিয়া নিয়ে লম্বা ভয়েস নোট (বাংলা/বাংলিশ) দাও। কোনটা গুরুত্বপূর্ণ আর কোনটা পুনরাবৃত্তি তা ভাবার দরকার নেই।
3. স্কিলটি তোমাকে **বাংলায় ৬টি স্পষ্ট সেকশনে সাজানো সামারি** দেখাবে (`মূল লক্ষ্য`, `User Flows`, `Required Capabilities`, `Non-Goals`, `Tech Hints`, `অস্পষ্টতা`) এবং থামবে।
4. ভুল বা বাদ পড়া কিছু থাকলে ঠিক করো; সব ঠিক থাকলে শুধু **`Yes`** লেখো → স্কিলটি পরের ধাপের জন্য **English JSON Engineering Brief** তৈরি করে দেবে।

---

### ধাপ ২: রিয়েল আর্কিটেক্ট ডিবেট + রিকার্সিভ Spark OSS হান্টিং (`@system-architect` ⇄ `@repo-scout`)
1. `gemini.google.com`-এ **নতুন চ্যাট (`Neon High`)** খোলো, `@system-architect` সিলেক্ট করো, এবং ধাপ ১-এর JSON ব্লক পেস্ট করো।
2. আর্কিটেক্ট প্রথমে সায় না দিয়ে:
   - আইডিয়ার **৩টি সম্ভাব্য ফাটল (`Failure Modes`)** দেখাবে,
   - `Next.js` vs `React`, `Cloud SQL` vs `Firebase`, `1P` vs `3P OAuth` ও রুট `apt`/`pixi` চাহিদা প্রস্তাব করবে,
   - এবং ওপেন-সোর্স প্যাকেজ খুঁজতে তোমাকে **১টি ডিটেইলড `@repo-scout` মিশন প্রম্পট** দেবে।
3. অন্য ট্যাবে **Gemini Spark (`Tasks / Computer`)** খুলে `@repo-scout` সিলেক্ট করে ওই মিশন প্রম্পট পেস্ট করো:
   - Spark তার Linux কন্টেইনারে `Python 3.11` দিয়ে প্যারালালভাবে `deps.dev`, `ecosyste.ms`, `npm`, `pypi`, `crates.io`, `osv.dev` ও `raw.githubusercontent.com` (`package.json`, `Cargo.toml`, `pyproject.toml`, `README.md`) স্ক্যান করে (**কোনো লাইসেন্স ফিল্টার ছাড়াই**) কমপ্যাক্ট Dossier দেবে।
4. Spark-এর উত্তর এনে Normal Chat (`@system-architect`)-এ পেস্ট করো।
   - উত্তর অপর্যাপ্ত বা প্যাকেজ ভারী হলে `@system-architect` নিজেই তোমাকে **Round 2 Follow-Up Spark প্রম্পট** দেবে—যতক্ষণ না ১০০% সঠিক ওপেন-সোর্স স্ট্যাক নির্ধারিত হয়।
5. সব আর্কিটেকচার, DB, Auth, এবং Slice বিভাজন নিয়ে তর্ক-বিতর্ক শেষে যখন সন্তুষ্ট হবে, লেখো: **`ঠিক আছে এখন ফাইনাল`**।
6. `@system-architect` মনে মনে Goldfish Self-Audit করে **Google Docs**-এ পূর্ণাঙ্গ ইংরেজি `SPEC.md` লিখবে এবং চ্যাটে দিয়ে দেবে:
   - AI Studio `Custom instructions`
   - **Session 1 Launch Prompt**।
7. ওই Google Doc খুলে **`File → Download → Markdown (.md)`** করে `SPEC.md` নামে কম্পিউটারে সেভ করো।

---

### ধাপ ৩: Google AI Studio Session 1 (অটো হারনেস ইনজেকশন + `pixi` + `specs/`)
1. [aistudio.google.com](https://aistudio.google.com/) → **Build** → নতুন অ্যাপ তৈরি করো (`Advanced settings → Framework`: `Next.js` বা `React` যা স্পেকে ঠিক হয়েছে)।
2. **Advanced settings → System instructions → Custom instructions**-এ `@system-architect`-এর দেওয়া ব্লক (অথবা এই রেপোর `CUSTOM_INSTRUCTIONS.txt`) পেস্ট করো।
3. **Settings → Secrets**-এ `.env.example`-এ থাকা টোকেন কী-গুলোর আসল ভ্যালু বসাও (`GEMINI_API_KEY` ও `APP_URL` AI Studio অটো দেয়)।
4. চ্যাটের `+` বাটনে ডাউনলোড করা **`SPEC.md`** অ্যাটাচ করে **Session 1 Launch Prompt** চালাও। ভেতরে অটোমেটিক যা হবে:
   - পাবলিক রেপো থেকে `scripts/bootstrap.sh` চালিয়ে নন-ডেসট্রাক্টিভভাবে **৭টি MDM `.gemini/skills/`**, `REVIEW.md`, `floor-guard.mjs`, `checks-before-coding.mjs`, `studio-gate.mjs`, `run-env.sh`, `setup-system.sh`, `ci.yml` ও `package.json` `prebuild` হুক ইনজেক্ট করবে।
   - `pixi.toml` আপডেট করে `bash scripts/run-env.sh --sync-only` চালিয়ে `/tmp/studio-env`-তে বাইনারি নামাবে ও ছোট **`pixi.lock`** জেনারেট করবে (কোনো ভারী `.zip` বা `.pixi/` Git-এ পুশ হবে না!)।
   - প্রজেক্টে OS-লেভেল লাইব্রেরি লাগলে (যেমন `ffmpeg`, `poppler-utils`) AI Studio-র `uid=0` রুট দিয়ে `scripts/setup-system.sh`-এ লক করে একবার রান ও `apt-get clean` করবে।
   - `specs/00-architecture.md` ও প্রতিটি ফিচার ফোল্ডারে `specs/01..NN-<slice>/SPEC.md` + `PROMPT.md` বানিয়ে `PROGRESS.md` লিখবে ও **কোড না লিখেই STOP করবে**।
5. এবার ডান পাশে **Export → Push to GitHub** করে রেপোটা GitHub-এ পুশ করে দাও।

---

### ধাপ ৪: Google AI Studio Session `2..N` (প্রতি ফোল্ডারে ক্লিন, অ্যান্টি-স্লপ বিল্ড)
1. একটি **নতুন অ্যাপ / নতুন চ্যাট** খোলো → `+` → **Import from GitHub** দিয়ে ওই রেপোটি আনো *(চাইলে কোটা বাঁচাতে অন্য Google Pro অ্যাকাউন্ট দিয়েও ইম্পোর্ট করতে পারো—কারণ `.gemini/skills/`, `AGENTS.md`, `REVIEW.md`, `PROGRESS.md`, `specs/` সবই GitHub রেপোতে আছে!)*।
2. **Advanced settings → Custom instructions**-এ আবার ওই ৫-লাইনের `CUSTOM_INSTRUCTIONS.txt` পেস্ট করো এবং **Plan mode** অন করো।
3. শুধু ১ লাইনের প্রম্পট দাও:
   ```text
   Read /AGENTS.md, /GEMINI.md, /PROGRESS.md, /specs/00-architecture.md, and execute /specs/01-<slice>/PROMPT.md strictly. Run checks-before-coding first and present your plan before editing files.
   ```
4. প্রতি সেশনে AI এই হারনেস অনুযায়ী কাজ করবে:
   - `scripts/run-env.sh --sync-only` (দরকার হলে `setup-system.sh`) দিয়ে এনভায়রনমেন্ট সেকেন্ডে তুলে নেবে।
   - `node scripts/checks-before-coding.mjs <paths>` চালিয়ে কোড লেখার *আগেই* `REVIEW.md`-এর রিস্ক গেট জেনে নেবে।
   - `studio-feature-builder` দিয়ে ছোট চাঙ্কে (`1 file at a time`) কোড করবে, `studio-ui-craft` দিয়ে রেসপন্সিভ UI বানাবে, `studio-simplify` ও `studio-code-review` করবে।
   - `npm run build` দিলে `prebuild` হুক (`floor-guard.mjs --all && studio-gate.mjs`) অটো ফায়ার হয়ে যেকোনো `// TODO:`, `// ... rest of`, `@ts-ignore`, `.skip`, প্রাইভেট কী, অদৃশ্য ইউনিকোড ক্যারেক্টার, `NEXT_PUBLIC_*` সিক্রেট লিক, `req.headers.host` রিডাইরেক্ট, বা `SameSite=None; Partitioned` কুকি সাথে সাথে আটকে দেবে।
   - শেষে `studio-claim-verifier` দিয়ে `curl` + হোস্টাইল ইনপুট + `/usr/local/bin/playwright-cli` (`1440px` ও `390px`, `0` কনসোল এরর) + MDM **Self-Audit** শেষে `Verified:` / `Not verified:` রিপোর্ট ও `PROGRESS.md` আপডেট করবে।
5. এরপর **GitHub Sync** ক্লিক করলে `.github/workflows/ci.yml` `16 GiB RAM`-এ ফুল প্রজেক্ট বিল্ড ও টেস্ট করে দেবে। পরের ফোল্ডারের জন্য একইভাবে `specs/02-...` নিয়ে নতুন সেশন!

---

## ৪. এই রেপোতে থাকা `7`টি MDM AI Studio স্কিল (`.gemini/skills/`)

| স্কিল | কখন চলে | মূল দায়িত্ব |
|---|---|---|
| `studio-bootstrap` | Session 1 | `pixi.lock` (`/tmp`), `setup-system.sh`, `AGENTS.md`/`GEMINI.md`, `REVIEW.md`, `specs/01..NN/{SPEC,PROMPT}.md` |
| `studio-feature-builder` | Session `2..N` | `Restate → Inspect → checks-before-coding → Plan → Small Chunks`, থিন OSS অ্যাডাপ্টার, 3-strikes rule |
| `studio-bug-fixer` | বাগ/রিগ্রেশন ফিক্সে | আগে রিপ্রোডাকশন (`RED`) → `rg` দিয়ে পুরো বাগ-ক্লাস ফিক্স → রিগ্রেশন টেস্ট + `REVIEW.md` আপডেট |
| `studio-ui-craft` | UI/Tailwind কাজে | ডিজাইন টোকেন, `loading`/`empty`/`error`/`disabled`, zero fake mock, `playwright-cli` Desktop+Mobile |
| `studio-simplify` | গ্রিন টেস্টের পর | ডুপ্লিকেট কোড/URL হার্ডকোডিং (`APP_URL`) ক্লিনআপ, Chesterton's Fence রিফ্যাক্টর |
| `studio-code-review` | স্লাইস শেষে | Read-only ৬-অ্যাক্সিস অডিট, টেস্ট ভ্যালিডিটি চেক, Nginx `:8080`/OAuth/CSRF/Secret যাচাই |
| `studio-claim-verifier` | হ্যান্ডঅফ ও পুশের আগে | রিয়েল সার্ভার `curl`, হোস্টাইল ইনপুট, `playwright-cli`, `floor-guard`, MDM Self-Audit, `Verified:` স্ট্যাম্প |

---

## ৫. রেপোর নিজস্ব যাচাই কমান্ড
```bash
npm run ops:verify
python3 -m unittest discover -s gemini-web-skills/tests -p "test_*.py" -v
```
