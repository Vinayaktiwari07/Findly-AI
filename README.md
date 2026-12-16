# Findly AI

**CSEAIML2026-P1 · Intelligent campus lost and found**  
Computer vision, natural language processing and deep learning

![Illustrated campus and a lost backpack](static/campus.webp)

A student loses a watch near the library. Another student hands a similar one to the campus desk. Findly uses their photos and descriptions to suggest a match. The owner privately describes a hidden mark, staff check it against the object and a one-time code closes the handover.

[Private browser demo](https://findly-campus.sunlitcricket1.chatgpt.site) · [Five-page evaluation](docs/Findly-Evaluation.pdf) · [Demo and viva](docs/Demo-and-viva.md) · [Engineering prompt](docs/Findly-Master-Prompt.md)

## Choose a version

| Version | Start here | Storage and model |
| --- | --- | --- |
| Classroom demo | Download and open `Findly-Offline.html` in Chrome or Edge, or use the private demo link | Fictional campus in one browser, TensorFlow.js MobileNet and a small CLIP-derived vocabulary |
| Local server | Run `Start.cmd` | Accounts and SQLite, CPU image descriptors, token overlap and aliases |
| Full AI server | Run `Start-AI.cmd` | Accounts and separate SQLite, PyTorch CLIP ViT-B/32, FAISS |
| Shared installation | Run the Compose steps below | PostgreSQL 16, FastAPI and full AI, with separate enrollment keys |

The private site may require the owner's sign-in. Both browser demos use the same student and desk simulation. Browser data stays on that origin and profile, with memory-only fallback when storage cannot open. Demo role switching is for the walkthrough. Use invented details. The real server checks permissions on each request and starts with an empty board. Files and accounts do not sync between versions.

## Windows 11

1. Use **Extract All** on the ZIP. Open the extracted FindlyAI folder. Double-click **Install-on-D.cmd**. It copies to `D:\FindlyAI` and starts the lightweight server. An existing installation is preserved. If you already extracted to that exact directory, launch the desired version directly.
2. Use Python 3.12 x64. The launcher offers an install with Windows Package Manager when available. It creates a local virtual environment and installs dependencies. The first run needs internet. Allow several GB free for the AI packages, model and cache.
3. For the full model, stop the first console with **Ctrl+C**, then run **Start-AI.cmd**. It downloads the pretrained CLIP model on first use. Keep that window open. The browser opens on localhost, normally port 8866. Use the printed URL if that port was busy.
4. Create your desk administrator first. Use a unique username of 3–40 characters and a password of at least 10 characters. A second browser profile or private window can create a student account. A student can claim another person's found report. The desk account reviews claims.
5. The sign-in screen offers **Try the sample campus**. That opens the browser demo, separate from the server. To test CLIP on server data use the two-account instructions in [Demo and viva](docs/Demo-and-viva.md).

PowerShell after installation

```powershell
Set-Location D:\FindlyAI
.\Start-AI.cmd
```

Local data lives under `data/`. Back up the folder while the server is stopped. The two launchers use different databases because the descriptors are incompatible. If you explicitly set DATABASE_URL or FINDLY_MODEL, use one consistent encoder per database. Never point tests at personal records.

## Publish to your GitHub

Run **Push-to-GitHub.cmd** after setup and before modifying tracked files or regenerating benchmarks. It checks the SHA-256 digest of each release file against `release.json`, excludes private directories and creates a new **private** repository. It expects the GitHub account **Vinayaktiwari07**. Use GitHub's browser sign-in if prompted. Press Enter for **Findly-AI** or choose an unused name. Review the destination and enter **YES**. The script compares the remote main commit to your local commit.

```powershell
Set-Location D:\FindlyAI
.\Push-to-GitHub.cmd
```

No login token belongs in a file or chat. The publisher stops if the folder already has Git history. For an interrupted upload, first review `git status`, `git log -1`, `git remote -v` and `gh auth status`. If the expected private repository and local commit already exist and origin is correct, retry `git push -u origin main`. If GitHub specifically rejects the bundled Actions workflow for insufficient scope, run `gh auth refresh -h github.com -s workflow` before retrying. If a local commit exists but no remote or GitHub repository was created, use `gh repo create Vinayaktiwari07/Findly-AI --private --source . --remote origin --push` after checking the account and files.

For later edits, stage the specific changed source files, review `git diff --cached`, commit and push normally. The original manifest describes only the first distribution. Keep databases, photos from real users, secrets and model caches out of version control.

## Shared installation

Use a host with Python 3.12 and Docker Compose. From the repository root run the following commands.

```sh
python scripts/configure.py
docker compose up --build -d
docker compose ps
docker compose logs -f web
```

The configuration helper creates a local `.env` with a database password, an administrator setup key and a separate campus invite. Keep it private. The first registration uses FINDLY_SETUP_KEY. Later registrations use FINDLY_INVITE. The web service listens on the host at [127.0.0.1 port 8866](http://127.0.0.1:8866). The database and model cache use named volumes. Stop with `docker compose down`, preserving volumes. The first model request may take several minutes to download weights.

For off-device access, put the app behind a campus-managed HTTPS reverse proxy, configure the trusted proxy and request limits, set FINDLY_HTTPS=1 in .env and recreate the web service. Keep the database private. Restrict access to authorized users. Before onboarding real students, arrange institutional sign-in, retention and deletion, backup restoration, secure database storage, abuse review and a privacy assessment. The built-in rate counters are process-local. Review them if users share an IP.

The hosted link is a browser demo. Publishing the Git repository does not start a shared API. A server, persistent database, TLS endpoint and administrator are required for a shared installation. Docker and Windows launchers were prepared for those targets. The application and tests were exercised on Linux with Python 3.12, SQLite, PostgreSQL 16 and Node 24.

## What is implemented

- Submit a lost or found report with time, campus zone, description and an optional photo. Public details and private clues for staff review are separate. The server resizes and re-encodes image data.
- Filter and paginate the campus board, bookmark items, search by photo, inspect category suggestions and compare individual scoring signals. Automatic in-app alerts appear for likely matches and workflow updates. The active server UI refreshes about every 30 seconds.
- Register a belonging and download its QR label. Scan via camera, upload a QR image or enter its code. Revoke a tag or alert its owner to a location without sharing contact details. Camera access needs localhost or HTTPS.
- Link a lost report to an ownership claim. Staff review private evidence, reserve one item, issue or renew a six-digit code and confirm pickup. Codes expire after 24 hours and lock after five failed attempts. A completed return closes competing open claims and the linked open loss report.
- Review flagged reports, hide or restore them, track categories and returns, inspect recent activity and download the recent activity CSV. The server returns up to 100 recent events, 250 claims and 80 notices in the dashboard snapshot.

## How matching works

The full server uses a pretrained CLIP encoder through PyTorch. Images and captions become normalized 512-dimensional vectors. Category prediction compares an image with category prompts. It assigns an overall label and does not localize objects with bounding boxes. Users can correct the category.

The server builds an in-memory search snapshot from eligible open reports. Querying a lost report searches found records and vice versa. FAISS uses exact inner-product search below 5,000 vectors per field and HNSW from 5,000 onward. Small pools of up to 150 are scored in full. For larger pools the engine unions up to 150 candidates per available channel before reranking. Direct photo search ranks by image similarity alone.

The combined score weights photo 45%, description 25%, category 13%, location 10% and time 7%. Missing signals drop out of the denominator. Time uses a five-day decay and a penalty for implausible chronology. Campus coordinates are illustrative. The server considers the first four opposite reports for alerts and requires a score of at least 53 and different authors. These are heuristic settings. A score of 80/100 is a similarity score. Ownership still requires a person to verify private evidence.

A database revision invalidates stale gallery snapshots. Mutations serialize via a database control row. The current design targets a single campus pilot. Large write volumes would need incremental index updates, background encoding, measured recall, a durable queue, pagination of staff work and load tests. The included isolated 10,000-vector experiment measures index performance only.

## Reproduce the results

Use a separate working copy after publishing. Experiment commands update result files and the CLIP run also regenerates the browser vocabulary. Run Python commands from the repository root.

```powershell
py -3.12 -m venv .venv
$python = ".\.venv\Scripts\python.exe"
& $python -m pip install -r requirements-test.txt -r requirements-ai.txt
$env:HF_HOME = "$PWD\data\huggingface"
$env:FINDLY_ENGINE = "light"
& $python -m pytest -q tests
& $python -m ml.evaluate
$env:FINDLY_ENGINE = "clip"
& $python -m pytest -q tests
& $python -m ml.evaluate
& $python -m ml.verification
& $python -m ml.scale
```

The default suite creates a disposable SQLite database. The checked-in GitHub Actions workflow also provides an isolated PostgreSQL database named findly_test. The API schema is available at `/api/docs` and connectivity at `/api/health`. The web client sends an X-Findly header of 1 and uses a same-origin session cookie for mutations.

Rebuild the browser assets with Node 24 from the repository root.

```sh
cd client
npm ci
npm test
npm run build
node offline.mjs
```

For a separate static demonstration build use `node build.mjs ../demo-dist` in client. Publish the generated demo-dist directory only. All users of that static version get independent fictional workspaces.

### Evaluation on generated scenes

Twelve held-out query views searched a gallery of 12 intended matches and 12 similar distractors. Distractors share the target's category, time and location. Tied scores are resolved by a deterministic hash of the gallery ID. All queries have an intended match. This small constructed benchmark cannot predict a real campus recovery rate.

| Ranking | First result correct | Within first three | Mean reciprocal rank |
| --- | ---: | ---: | ---: |
| CLIP photo | 9/12 | 12/12 | 0.875 |
| CLIP description and words | 2/12 | 12/12 | 0.542 |
| CLIP combined | 8/12 | 12/12 | 0.833 |
| Lightweight server combined | 4/12 | 11/12 | 0.625 |

The combined method corrected the olive backpack but moved the correct glasses and keys down a position. Both modes remain available. All 60 scripted pickup checks matched their expected decision, including 48 invalid attempts. This tests code and role enforcement. Human judgment of ownership evidence remains unevaluated.

See [CLIP results](docs/benchmark-clip.json), [lightweight results](docs/benchmark-light.json), [pickup checks](docs/verification.json) and [FAISS experiment](docs/scale.json). The 13 API tests passed for both engines on both databases. The six client tests include actual MobileNet inference and a QR round trip.

## Source guide

| Path | Responsibility |
| --- | --- |
| `client/src/` | React UI, styles, browser scoring and demo actions |
| `client/vision.mjs` | TensorFlow.js image encoder |
| `server/main.py` | Sessions, validation, authorization, reports, matching, claims, tags and events |
| `server/db.py` | SQLAlchemy schema and database setup |
| `server/rank.py` | CLIP, lightweight image features, indexing and score fusion |
| `static/` | Compiled web app, fonts, fictional images, demo weights and catalog |
| `ml/` | Reproducible retrieval, decision and index experiments |
| `tests/` | API behavior, privacy, invalid states and concurrency |
| `scripts/` | Local configuration and first GitHub publication |

See [asset and dependency credits](client/NOTICE.md). Pretrained weights were used for inference. The project's contributions are the integration, retrieval logic, interactive workflows, evaluation and packaging.
