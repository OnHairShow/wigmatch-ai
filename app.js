import {
  LANDMARK_INDICES,
  UNDERTONE_REASONS,
  assessFaceFraming,
  classifyFaceShape,
  estimateUndertone,
  getRecommendation,
  summarizeCheekPixels,
} from "./analysis.js";
import { preparePhoto } from "./photo.js";
import { createInferenceClient } from "./inference-client.js";

// Preserve the original pure-function API for integrations and tests.
export * from "./analysis.js";

const SHAPE_LABELS = Object.freeze({
  oval: "Oval", round: "Round", square: "Square",
  heart: "Heart", oblong: "Oblong / Long", diamond: "Diamond",
});
const TONE_LABELS = Object.freeze({ warm: "Warm", cool: "Cool", neutral: "Neutral", uncertain: "Not sure" });

function sampleCheeks(canvas, landmarks) {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Local pixel sampling is unavailable. Please use manual selection.");
  const cheekWidth = Math.abs(landmarks[234].x - landmarks[454].x) * canvas.width;
  const patchSize = Math.min(canvas.width, canvas.height, Math.max(5, Math.min(41, Math.round(cheekWidth * 0.04))));
  const samples = [];
  for (const index of [LANDMARK_INDICES.leftCheekSample, LANDMARK_INDICES.rightCheekSample]) {
    const point = landmarks[index];
    // Do not clamp a missing/off-image cheek into unrelated border pixels.
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
        point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) continue;
    const x = Math.round(point.x * canvas.width - patchSize / 2);
    const y = Math.round(point.y * canvas.height - patchSize / 2);
    if (x < 0 || y < 0 || x + patchSize > canvas.width || y + patchSize > canvas.height) continue;
    const pixels = context.getImageData(x, y, patchSize, patchSize).data;
    try {
      samples.push(summarizeCheekPixels(pixels));
    } catch {
      // A transparent/empty cheek patch is unavailable, not a cool undertone.
    }
  }
  return samples;
}

export function setupBrowserApp({
  document: doc = globalThis.document,
  window: win = globalThis.window,
  prepare = preparePhoto,
  inference = createInferenceClient(),
  cloneBitmap = (bitmap) => globalThis.createImageBitmap(bitmap),
} = {}) {
  const ids = [
    "photo", "preview", "status", "analyze", "cancel", "clearPhoto", "photoPanel",
    "manualShape", "manualTone", "manualGo", "results", "matches-title", "matchBadges",
    "resultsNote", "matchesGrid", "refineForm", "resultShape", "resultTone",
  ];
  const elements = Object.fromEntries(ids.map((id) => [id, doc?.getElementById(id)]));
  if (Object.values(elements).some((element) => !element)) return null;
  const {
    photo, preview, status, analyze, cancel, clearPhoto, photoPanel,
    manualShape, manualTone, manualGo, results, matchBadges, resultsNote,
    matchesGrid, refineForm, resultShape, resultTone,
  } = elements;
  const disposers = [];
  let imageBitmap = null;
  let revision = 0;
  let phase = "idle";
  let disposed = false;

  function listen(target, event, handler) {
    target?.addEventListener(event, handler);
    disposers.push(() => target?.removeEventListener(event, handler));
  }

  function setStatus(message, state = "idle") {
    status.textContent = message;
    status.dataset.state = state;
  }

  function setPhase(next) {
    phase = next;
    const busy = phase !== "idle";
    analyze.disabled = busy || !imageBitmap;
    cancel.hidden = !busy;
    clearPhoto.hidden = !imageBitmap && !busy;
    photoPanel.setAttribute("aria-busy", String(busy));
    // Keep file selection and manual mode usable while the background worker runs.
    photo.disabled = false;
  }

  function clearResults() {
    results.hidden = true;
    matchesGrid.replaceChildren();
    matchBadges.replaceChildren();
    resultsNote.textContent = "";
  }

  function releasePhoto() {
    imageBitmap?.close();
    imageBitmap = null;
    preview.hidden = true;
    // Clear the backing store as well as hiding it; keep no stale photo pixels.
    preview.width = 1;
    preview.height = 1;
  }

  function invalidateWork() {
    revision += 1;
    if (phase !== "idle") inference.cancel();
    setPhase("idle");
    return revision;
  }

  function renderRecommendation(shape, tone, source, extraNote = "") {
    const recommendation = getRecommendation(shape, tone);
    const sourceLabel = { photo: "Photo estimate", manual: "Manual selection", edited: "Your adjustments" }[source];
    // Every interpolated value is from the validated, local recommendation table.
    matchBadges.innerHTML = `
      <span class="badge">Face shape: ${SHAPE_LABELS[shape]}</span>
      <span class="badge">Undertone: ${TONE_LABELS[tone]}</span>
      <span class="badge">${sourceLabel}</span>`;
    const colorTitle = tone === "uncertain" ? "Colors to compare" : `Colors for ${tone} undertones`;
    matchesGrid.innerHTML = `
      <article class="rec"><h3>Parting</h3><p>${recommendation.parting}</p></article>
      <article class="rec"><h3>Bangs</h3><p>${recommendation.bangs}</p></article>
      <article class="rec"><h3>Layers &amp; silhouette</h3><p>${recommendation.layers}</p></article>
      <article class="rec"><h3>Length &amp; density</h3>
        <p><strong>${recommendation.length}</strong> · <strong>${recommendation.density}</strong> density.</p>
        <p>Use this as a starting point; texture, comfort and personal taste matter too.</p></article>
      <article class="rec"><h3>${colorTitle}</h3>
        <ul>${recommendation.colors.map((color) => `<li>${color}</li>`).join("")}</ul>
        ${tone === "uncertain" ? "<p>These are examples, not a color match. Compare swatches in natural daylight.</p>" : ""}</article>
      <article class="rec"><h3>Go easy on</h3><p>${recommendation.avoid}</p></article>
      <article class="rec"><h3>See these styles</h3>
        <p>Browse glueless HD lace front wigs in these lengths and colors at <a href="https://www.onhairshow.com/" rel="noopener">OnHairShow</a>.</p></article>`;
    const explanation = source === "photo" ?
      "AI finds facial landmarks; transparent proportion rules estimate your face shape. Photo color is only a rough hint, not a reliable undertone diagnosis." :
      "These suggestions follow your selections. They are styling ideas, not rules about what you can wear.";
    resultsNote.textContent = `${explanation}${extraNote ? ` ${extraNote}` : ""}`;
    resultShape.value = manualShape.value = shape;
    resultTone.value = manualTone.value = tone;
    results.hidden = false;
    elements["matches-title"].focus({ preventScroll: true });
    const reducedMotion = win?.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    results.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  }

  async function onPhotoChange(event) {
    const file = event.target.files?.[0];
    if (!file) return; // Closing the picker without choosing is not a new photo.
    const request = invalidateWork();
    clearResults();
    releasePhoto();
    // Permit selecting the same file again after an error or cancellation.
    photo.value = "";
    setPhase("reading");
    setStatus("Preparing your photo locally…", "loading");
    let nextBitmap;
    try {
      nextBitmap = await prepare(file);
      if (request !== revision || disposed) {
        nextBitmap.close();
        return;
      }
      imageBitmap = nextBitmap;
      preview.width = imageBitmap.width;
      preview.height = imageBitmap.height;
      const context = preview.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("Local image preview is unavailable. Please use manual selection.");
      context.drawImage(imageBitmap, 0, 0);
      preview.hidden = false;
      setStatus("Photo ready. Only this browser sees it. Choose Analyze with AI to continue.", "ready");
    } catch (error) {
      if (request !== revision || disposed) return;
      releasePhoto();
      setStatus(error.message || "Could not read that photo. Try another image or use manual selection.", "error");
    } finally {
      if (request === revision && !disposed) setPhase("idle");
    }
  }

  async function onAnalyze() {
    if (phase !== "idle") return;
    if (!imageBitmap) {
      setStatus("Choose a selfie first, or use manual selection below.", "error");
      return;
    }
    const request = ++revision;
    clearResults();
    setPhase("loading");
    setStatus("Loading the on-device AI model… You can cancel or use manual selection at any time.", "loading");
    let transferBitmap;
    try {
      await inference.load();
      if (request !== revision || disposed) return;
      setPhase("detecting");
      setStatus("Analyzing facial landmarks on your device…", "loading");
      transferBitmap = await cloneBitmap(imageBitmap);
      if (request !== revision || disposed) return;
      const detection = await inference.detect(transferBitmap);
      if (request !== revision || disposed) return;
      const faces = detection.faceLandmarks || [];
      if (faces.length === 0) {
        setStatus("No face detected. Try a clear, front-facing selfie with even lighting, or use manual selection.", "error");
        return;
      }
      if (faces.length > 1) {
        setStatus("More than one face detected. Choose a photo of just you so we do not match the wrong person.", "error");
        return;
      }
      const landmarks = faces[0];
      const size = { width: imageBitmap.width, height: imageBitmap.height };
      const framing = assessFaceFraming(landmarks, size);
      if (!framing.ok) {
        setStatus(framing.message, "error");
        return;
      }
      const face = classifyFaceShape(landmarks, size);
      const undertone = estimateUndertone(sampleCheeks(preview, landmarks));
      const reason = UNDERTONE_REASONS[undertone.reason] || "";
      renderRecommendation(face.shape, undertone.tone, "photo", reason);
      setStatus(undertone.tone === "uncertain" ?
        "Face-shape estimate ready. Photo color is inconclusive; choose your undertone below or leave it as Not sure." :
        "Local analysis complete. Review your estimates below and adjust anything that does not look right.", "success");
    } catch (error) {
      if (request !== revision || disposed || error.name === "AbortError") return;
      clearResults();
      setStatus(error.message || "Local face analysis failed. Try another photo or use manual selection.", "error");
    } finally {
      // A transferred ImageBitmap is detached on this side; close() is still safe.
      transferBitmap?.close();
      if (request === revision && !disposed) setPhase("idle");
    }
  }

  function resetPhoto(focus = true) {
    invalidateWork();
    inference.cancel();
    clearResults();
    releasePhoto();
    photo.value = "";
    setPhase("idle");
    setStatus("Photo and results cleared. Choose a new selfie or use manual selection.");
    if (focus) photo.focus();
  }

  listen(photo, "change", onPhotoChange);
  listen(analyze, "click", onAnalyze);
  listen(cancel, "click", () => {
    invalidateWork();
    setStatus(imageBitmap ? "Analysis cancelled. Retry with this photo, choose another, or use manual selection." :
      "Photo preparation cancelled. Choose a photo or use manual selection.");
  });
  listen(clearPhoto, "click", () => resetPhoto());
  listen(manualGo, "click", () => {
    invalidateWork();
    renderRecommendation(manualShape.value, manualTone.value, "manual");
    setStatus("Manual matches ready. No AI analysis was used for these selections.", "success");
  });
  listen(refineForm, "submit", (event) => {
    event.preventDefault();
    invalidateWork();
    renderRecommendation(resultShape.value, resultTone.value, "edited");
    setStatus("Matches updated using your choices.", "success");
  });
  // Also clear private pixels when a page is retained in the back-forward cache.
  listen(win, "pagehide", () => resetPhoto(false));
  setPhase("idle");

  return {
    destroy() {
      disposed = true;
      resetPhoto(false);
      for (const dispose of disposers) dispose();
    },
  };
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => setupBrowserApp(), { once: true });
  } else {
    setupBrowserApp();
  }
}
