# WigMatch AI

A free, static **AI Face Shape & Wig Style Finder**. MediaPipe finds facial landmarks locally; transparent proportion rules then estimate one of six face shapes. Optional cheek-pixel color hints help users explore wig colors, with a **Not sure** result when samples are inconclusive. All matches can be edited without running the model again.

No backend, account, API key or build step is required. Photos are never uploaded.

**Try it live:** https://onhairshow.github.io/wigmatch-ai/

Built by [OnHairShow](https://www.onhairshow.com/) — glueless HD lace front human hair wigs.

## Features

- Six face-shape styling guides: oval, round, square, heart, oblong and diamond.
- Parting, bangs, layers, length, density, colors and styles to go easy on.
- Manual mode, including a skip-color-matching option, works without the AI download.
- Editable result controls distinguish photo estimates, manual selections and user corrections.
- Photo-color guardrails for dark/bright samples, clipped highlights/shadows, uneven cheeks and category boundaries. Inconclusive does **not** mean neutral.
- Single-person checks: group photos, no-face images, small faces and cropped outlines get actionable feedback.
- JPG, PNG and WebP support; maximum 20 MiB / 40 megapixels and minimum 160 pixels on each side.
- Best-effort PNG/JPEG/WebP header preflight rejects oversized common images before decoding. Decoded dimensions are checked again, and photos are resized to a maximum 1600-pixel edge without upscaling.
- Background-worker inference, cancellable loading, a 45-second model-load timeout and a 20-second inference timeout. Timeout/cancel terminates the worker rather than leaving WASM running.
- New photos and retries clear old recommendations. Late asynchronous results cannot replace a newer photo or manual choice.
- A clear-photo button releases bitmaps and canvas pixels; leaving the page clears the photo, including back-forward-cache navigation.
- Responsive layouts, labeled fields, keyboard focus management and reduced-motion support.

## What the estimates do — and do not — mean

**AI is used for landmarks, not for a separately trained face-shape classifier.** The face-shape rules and all thresholds are in `analysis.js`. Front-facing photos work best. Perspective, expression, occlusion and borderline proportions can change the result, and many faces fit more than one styling category.

**A cheek RGB score cannot reliably determine biological skin undertone.** The score is `(R - B) / ((R + G + B) / 3)` with conservative quality checks. White balance, colored light, makeup, camera processing and skin-tone variation can still change it even when the checks pass. Users can correct it, choose a tone manually or skip color matching.

These rules and thresholds have **not** been validated against a representative, labeled photo dataset. Tests verify implementation behavior, not real-world accuracy. No accuracy or calibrated confidence percentage is claimed. Recommendations are styling guidance, not medical advice.

## Tech Stack

- HTML, CSS and vanilla JavaScript ES modules; no frontend framework or runtime npm dependencies.
- [MediaPipe Tasks Vision](https://developers.google.com/mediapipe) `0.10.14`, pinned to jsDelivr, plus Google's FaceLandmarker model.
- A same-origin classic Web Worker; this is intentional because this MediaPipe version's WASM loader uses `importScripts`.
- Node.js 20+ built-in `node:test` and `node:assert/strict` for dependency-free regression tests.
- Optional Playwright browser integration checks; not needed to run or deploy the app.

## Run Locally

Serve the directory over HTTP, not `file://`:

```bash
python -m http.server 8000 --bind 127.0.0.1
```

Open <http://127.0.0.1:8000/>. On systems where Python is named `python3`, use that command instead. No `npm install` or build is needed.

The first AI analysis downloads the runtime and model. Manual mode needs none of those assets. Current Chrome/Edge is recommended for AI mode; WebAssembly and worker image-processing support are required. Unsupported browsers keep the manual fallback. Safari/Firefox and physical mobile devices still need dedicated compatibility testing.

## Tests

```bash
npm run check
npm test
```

The original direct entry point also works:

```bash
node test.mjs
```

Tests cover all six shapes, threshold neighbors, all 24 shape/color combinations, malformed inputs, alpha-aware pixel averaging, uncertain color estimates, file/header/size limits, bitmap cleanup, worker timeouts/retries and UI race conditions. DOM/worker doubles keep these tests offline and dependency-free.

### Optional browser integration checks

Install Playwright only if you want to run the browser checks:

```bash
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run test:browser
```

Alternatively, point `PLAYWRIGHT_MODULE_PATH` at an existing Playwright package directory and/or `PLAYWRIGHT_BROWSER_PATH` at an installed Chrome/Chromium executable. For example, in PowerShell:

```powershell
$env:PLAYWRIGHT_BROWSER_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
npm run test:browser
```

The script starts and stops its own loopback-only HTTP server and isolated headless browser. It checks real image decoding, the actual CDN-loaded MediaPipe worker, no-face handling, model reuse, CDN failure/retry, cancellation, offline manual mode and layout overflow at 1440, 768, 390, 320 and 280 pixels. It uses a generated solid-color image, never a person's photo. Internet access is needed for the AI checks.

Screenshots and a JSON report are written to the ignored `test-results/` directory. These checks do not validate face-shape or color accuracy, and viewport emulation is not physical-device testing.

## Privacy

- Photos are decoded locally with `createImageBitmap`, then drawn into a resized local canvas. Inference receives a transferable bitmap in the page's own worker. No photo, landmark, filename or analysis result is uploaded or stored in localStorage/IndexedDB.
- Image bitmaps are explicitly closed when replaced/discarded. Clear-photo and page-leave actions also clear the canvas and terminate the model worker.
- Decoding unusual image headers may still allocate the original image before the decoded-size check. File/pixel limits reduce resource usage; they are not a hard browser-memory allocation guarantee.
- Ordinary page files are requested from your static host. AI assets are requested from jsDelivr and Google Cloud Storage; those providers see normal asset-request metadata such as IP addresses, not photo data. Downloaded public assets may be cached by the browser.
- The application adds no analytics, cookies or tracking. A hosting provider's own logging is outside the app's control.

## Deployment

Deploy these six files together to GitHub Pages or another HTTPS static host, preserving their relative paths:

```text
index.html
app.js
analysis.js
photo.js
inference-client.js
face-worker.js
```

No SPA routing rewrite is necessary. Serve JavaScript with a JavaScript MIME type. If your host supplies a Content Security Policy, it must permit the same-origin worker and the external MediaPipe runtime/model assets. Manual mode remains available when AI assets are blocked.

Before a public launch:

1. Add canonical/`og:url` URLs and an absolute social-preview image URL once the real deployment domain and an approved cover image are known; do not ship placeholder domains or fake endorsements.
2. Test the AI path on target physical devices and browsers. For stricter privacy/offline requirements, self-host the runtime/WASM/model and update `face-worker.js`.
3. Evaluate authorized, representative real photos before changing the heuristic thresholds or making any accuracy claims.
4. Use approved wig/product imagery and verified destination URLs if adding visual product recommendations. No product images or conversion statistics are invented here.

## Project Files

| File | Purpose |
| --- | --- |
| `index.html` | English UI, responsive CSS, editable results, help and privacy notices. |
| `app.js` | UI events, cancellation/stale-result protection, local canvas sampling; re-exports the original analysis API. |
| `analysis.js` | Pure classification/quality functions, tunable thresholds and recommendation data. |
| `photo.js` | File/header/pixel validation, local decoding, resizing and bitmap cleanup. |
| `inference-client.js` | Worker lifecycle, shared loading, transfer requests, timeouts and retries. |
| `face-worker.js` | Pinned MediaPipe loading and local face detection, checking up to two faces. |
| `test.mjs` | Main dependency-free regression-test entry point. |
| `tests/helpers.mjs` | Synthetic landmarks, bitmap, DOM and async test doubles. |
| `tests/photo.test.mjs` | Image input, header, resizing and cleanup tests. |
| `tests/inference.test.mjs` | Worker lifecycle, timeout, failure and cancellation tests. |
| `tests/ui.test.mjs` | UI flow, results editing, fallback and race-condition tests. |
| `tests/browser-checks.mjs` | Optional real-browser integration checks and screenshots. |
| `package.json` | Convenience scripts; no required dependencies. |
| `.gitignore` | Excludes dependencies and generated test output. |
| `LICENSE` | Full MIT license for this application's code. |
| `SPEC.md` | Original project brief, retained for context. |
| `README.md` | Setup, architecture, privacy, limitations, testing and deployment. |

## License

Application code is under the [MIT License](./LICENSE). MediaPipe runtime/model assets retain their own upstream licenses.
