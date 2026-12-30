export const LANDMARK_INDICES = Object.freeze({
  top: 10,
  chin: 152,
  cheekLeft: 234,
  cheekRight: 454,
  foreheadLeft: 54,
  foreheadRight: 284,
  jawLeft: 172,
  jawRight: 397,
  leftCheekSample: 50,
  rightCheekSample: 280,
});

// Styling heuristics, not a clinically validated face-shape classifier.
// Measure distances in image pixels so non-square photos preserve proportions.
export const FACE_SHAPE_THRESHOLDS = Object.freeze({
  oblongLengthToWidth: 1.45,
  shortLengthToWidth: 1.2,
  squareJawToCheek: 0.82,
  heartForeheadToCheek: 0.92,
  heartJawToCheek: 0.72,
  diamondForeheadToCheek: 0.82,
  diamondJawToCheek: 0.78,
});

// A conservative photo-color heuristic. Lighting and makeup can still change it.
// These are tunable guardrails, NOT measured accuracy or confidence scores.
export const UNDERTONE_THRESHOLDS = Object.freeze({
  warmAtOrAbove: 0.4,
  coolAtOrBelow: 0.25,
  boundaryMargin: 0.02,
  minimumLuminance: 35,
  maximumLuminance: 235,
  maximumCheekScoreDifference: 0.18,
  maximumCheekLuminanceDifference: 45,
  maximumClippedFraction: 0.2,
});

export const FACE_SHAPE_RECOMMENDATIONS = Object.freeze({
  oval: Object.freeze({
    parting: "Middle or side part — both preserve your naturally balanced proportions.",
    bangs: "Wispy curtain bangs or a side-swept fringe add polish without covering your face.",
    layers: "Long face-framing layers or a sleek bob keep the silhouette balanced and light.",
    length: "14–24 in",
    density: "150–180%",
    avoid: "Heavy blunt bangs or excessive crown volume that hides your balanced proportions.",
  }),
  round: Object.freeze({
    parting: "A deep side part adds a vertical line and gentle asymmetry.",
    bangs: "Long diagonal side-swept or curtain bangs lengthen the face; skip full round fringe.",
    layers: "Long layers starting below the chin elongate the silhouette; lift volume at the crown.",
    length: "16–26 in",
    density: "150%",
    avoid: "Chin-length blunt bobs, full straight-across bangs, and volume at cheek level.",
  }),
  square: Object.freeze({
    parting: "A side part with a soft sweep breaks up the strong jawline.",
    bangs: "Wispy side-swept or curtain bangs soften the forehead and temples.",
    layers: "Feathered layers and loose waves around the jaw create movement and soften angles.",
    length: "14–22 in",
    density: "150–180%",
    avoid: "Blunt chin-length bobs, straight-across bangs, and hard jaw-length lines.",
  }),
  heart: Object.freeze({
    parting: "An off-center side part reduces emphasis on a wider forehead.",
    bangs: "Wispy curtain bangs or a side-swept fringe skim the forehead without adding bulk.",
    layers: "Chin-to-shoulder layers with soft curls at the ends add width around the lower face.",
    length: "12–18 in",
    density: "150%",
    avoid: "High crown volume with slicked sides, which exaggerates forehead width.",
  }),
  oblong: Object.freeze({
    parting: "A soft side part breaks up vertical length; avoid a long, sharp center part.",
    bangs: "Full or curtain bangs shorten the visual length of the face.",
    layers: "Shoulder-length waves and horizontal layers create width on both sides.",
    length: "10–16 in",
    density: "180%",
    avoid: "Very long pin-straight hair with a middle part, which makes the face look longer.",
  }),
  diamond: Object.freeze({
    parting: "A side part adds asymmetry and softens prominent cheekbones.",
    bangs: "Curtain or side-swept bangs add softness across the forehead and temples.",
    layers: "A chin-length bob with layers at the forehead and jaw adds fullness where the face is narrower.",
    length: "10–16 in",
    density: "150%",
    avoid: "Slicked-back styles and extra volume directly at cheekbone level.",
  }),
});

export const UNDERTONE_COLORS = Object.freeze({
  warm: Object.freeze([
    "Chestnut brown with caramel highlights",
    "Honey blonde balayage",
    "Warm auburn",
  ]),
  cool: Object.freeze(["Ash brown", "Natural black (1B)", "Cool platinum blonde"]),
  neutral: Object.freeze([
    "Chocolate brown (4)",
    "Beige-brown balayage",
    "Soft mocha with neutral highlights",
  ]),
  // These are starting points to compare, NOT a neutral-undertone diagnosis.
  uncertain: Object.freeze(["Natural black (1B)", "Chocolate brown (4)", "Beige-brown balayage"]),
});

export const UNDERTONE_REASONS = Object.freeze({
  "too-dark": "The cheek samples are too dark for a useful color estimate.",
  "too-bright": "The cheek samples are too bright for a useful color estimate.",
  borderline: "The photo's color score is close to a category boundary.",
  "uneven-lighting": "Your cheeks have different lighting or color casts.",
  clipped: "Too many cheek pixels are in deep shadow or have clipped highlights.",
  "insufficient-samples": "Both cheeks need to be visible for a useful color estimate.",
});

const REQUIRED_LANDMARKS = [
  "top", "chin", "cheekLeft", "cheekRight",
  "foreheadLeft", "foreheadRight", "jawLeft", "jawRight",
].map((name) => LANDMARK_INDICES[name]);

function distance(first, second) {
  return Math.hypot(first.x - second.x, first.y - second.y);
}

function validateImageSize(imageSize) {
  if (!imageSize || !Number.isFinite(imageSize.width) || !Number.isFinite(imageSize.height) ||
      imageSize.width <= 0 || imageSize.height <= 0) {
    throw new Error("Image width and height must be positive finite numbers.");
  }
}

function scaledPoint(landmarks, index, imageSize) {
  const point = landmarks[index];
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    throw new Error(`Missing or invalid face landmark ${index}.`);
  }
  return imageSize ? { x: point.x * imageSize.width, y: point.y * imageSize.height } : point;
}

export function classifyFaceShape(landmarks, imageSize = null) {
  if (!landmarks || typeof landmarks.length !== "number") {
    throw new Error("Face landmarks are required.");
  }
  if (imageSize !== null) validateImageSize(imageSize);
  const points = {};
  for (const index of REQUIRED_LANDMARKS) points[index] = scaledPoint(landmarks, index, imageSize);

  const faceLength = distance(points[LANDMARK_INDICES.top], points[LANDMARK_INDICES.chin]);
  const cheekWidth = distance(points[LANDMARK_INDICES.cheekLeft], points[LANDMARK_INDICES.cheekRight]);
  const jawWidth = distance(points[LANDMARK_INDICES.jawLeft], points[LANDMARK_INDICES.jawRight]);
  const foreheadWidth = distance(points[LANDMARK_INDICES.foreheadLeft], points[LANDMARK_INDICES.foreheadRight]);
  if ([faceLength, cheekWidth, jawWidth, foreheadWidth].some((value) => value <= 0 || !Number.isFinite(value))) {
    throw new Error("Face landmarks must have nonzero, finite dimensions.");
  }

  const lengthToWidth = faceLength / cheekWidth;
  const jawToCheek = jawWidth / cheekWidth;
  const foreheadToCheek = foreheadWidth / cheekWidth;
  let shape;
  if (lengthToWidth >= FACE_SHAPE_THRESHOLDS.oblongLengthToWidth) {
    shape = "oblong";
  } else if (lengthToWidth <= FACE_SHAPE_THRESHOLDS.shortLengthToWidth) {
    shape = jawToCheek >= FACE_SHAPE_THRESHOLDS.squareJawToCheek ? "square" : "round";
  } else if (foreheadToCheek >= FACE_SHAPE_THRESHOLDS.heartForeheadToCheek &&
             jawToCheek <= FACE_SHAPE_THRESHOLDS.heartJawToCheek) {
    shape = "heart";
  } else if (foreheadToCheek <= FACE_SHAPE_THRESHOLDS.diamondForeheadToCheek &&
             jawToCheek <= FACE_SHAPE_THRESHOLDS.diamondJawToCheek) {
    shape = "diamond";
  } else {
    shape = "oval";
  }
  return {
    shape,
    ratio: lengthToWidth,
    jawR: jawToCheek,
    foreR: foreheadToCheek,
    metrics: { lengthToWidth, jawToCheek, foreheadToCheek },
  };
}

export const classifyShape = classifyFaceShape;

export function assessFaceFraming(landmarks, imageSize) {
  validateImageSize(imageSize);
  for (const index of REQUIRED_LANDMARKS) {
    const point = scaledPoint(landmarks, index, null);
    if (point.x < 0.02 || point.x > 0.98 || point.y < 0.02 || point.y > 0.98) {
      return { ok: false, message: "Your face is too close to the edge. Include your whole forehead, chin and both cheeks." };
    }
  }
  const cheekWidth = distance(
    scaledPoint(landmarks, LANDMARK_INDICES.cheekLeft, imageSize),
    scaledPoint(landmarks, LANDMARK_INDICES.cheekRight, imageSize),
  );
  if (cheekWidth < Math.max(80, Math.min(imageSize.width, imageSize.height) * 0.15)) {
    return { ok: false, message: "Your face is too small in this photo. Try a closer, front-facing selfie." };
  }
  return { ok: true };
}

export function calculateUndertoneScore(red, green, blue) {
  for (const channel of [red, green, blue]) {
    if (!Number.isFinite(channel) || channel < 0 || channel > 255) {
      throw new Error("RGB channels must be numbers between 0 and 255.");
    }
  }
  const average = (red + green + blue) / 3;
  return average > 0 ? (red - blue) / average : 0;
}

function luminance({ red, green, blue }) {
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function classifyUndertone(red, green, blue) {
  const score = calculateUndertoneScore(red, green, blue);
  const light = luminance({ red, green, blue });
  if (light < UNDERTONE_THRESHOLDS.minimumLuminance) return { tone: "uncertain", score, reason: "too-dark" };
  if (light > UNDERTONE_THRESHOLDS.maximumLuminance) return { tone: "uncertain", score, reason: "too-bright" };
  if ([UNDERTONE_THRESHOLDS.warmAtOrAbove, UNDERTONE_THRESHOLDS.coolAtOrBelow]
      .some((threshold) => Math.abs(score - threshold) <= UNDERTONE_THRESHOLDS.boundaryMargin)) {
    return { tone: "uncertain", score, reason: "borderline" };
  }
  const tone = score >= UNDERTONE_THRESHOLDS.warmAtOrAbove ? "warm" :
    score <= UNDERTONE_THRESHOLDS.coolAtOrBelow ? "cool" : "neutral";
  return { tone, score, reason: null };
}

export function averageRgbFromRgba(pixels) {
  if (!pixels || !Number.isInteger(pixels.length) || pixels.length < 4 || pixels.length % 4 !== 0) {
    throw new Error("Complete RGBA pixel data is required.");
  }
  let red = 0;
  let green = 0;
  let blue = 0;
  let weight = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    const channels = Array.from(pixels.slice(index, index + 4));
    if (channels.some((value) => !Number.isFinite(value) || value < 0 || value > 255)) {
      throw new Error("RGBA channels must be numbers between 0 and 255.");
    }
    const alpha = pixels[index + 3] / 255;
    red += pixels[index] * alpha;
    green += pixels[index + 1] * alpha;
    blue += pixels[index + 2] * alpha;
    weight += alpha;
  }
  if (weight === 0) throw new Error("No visible pixels to sample.");
  return { red: red / weight, green: green / weight, blue: blue / weight };
}

export function summarizeCheekPixels(pixels) {
  const rgb = averageRgbFromRgba(pixels);
  let clipped = 0;
  let visible = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    if (pixels[index + 3] === 0) continue;
    visible += 1;
    const channels = [pixels[index], pixels[index + 1], pixels[index + 2]];
    if (Math.max(...channels) <= 12 || Math.max(...channels) >= 250) clipped += 1;
  }
  return { ...rgb, clippedFraction: clipped / visible };
}

export function estimateUndertone(cheeks) {
  if (!Array.isArray(cheeks) || cheeks.length !== 2) {
    return { tone: "uncertain", score: null, reason: "insufficient-samples" };
  }
  const individual = cheeks.map(({ red, green, blue }) => classifyUndertone(red, green, blue));
  for (const cheek of cheeks) {
    if (cheek.clippedFraction !== undefined &&
        (!Number.isFinite(cheek.clippedFraction) || cheek.clippedFraction < 0 || cheek.clippedFraction > 1)) {
      throw new Error("Clipped pixel fraction must be between 0 and 1.");
    }
  }
  const average = (channel) => (cheeks[0][channel] + cheeks[1][channel]) / 2;
  const result = classifyUndertone(average("red"), average("green"), average("blue"));
  if (cheeks.some((cheek) => cheek.clippedFraction > UNDERTONE_THRESHOLDS.maximumClippedFraction)) {
    return { ...result, tone: "uncertain", reason: "clipped" };
  }
  const unusable = individual.find((item) => item.reason === "too-dark" || item.reason === "too-bright");
  if (unusable) return { ...result, tone: "uncertain", reason: unusable.reason };
  if (Math.abs(individual[0].score - individual[1].score) > UNDERTONE_THRESHOLDS.maximumCheekScoreDifference ||
      Math.abs(luminance(cheeks[0]) - luminance(cheeks[1])) > UNDERTONE_THRESHOLDS.maximumCheekLuminanceDifference) {
    return { ...result, tone: "uncertain", reason: "uneven-lighting" };
  }
  return result;
}

export function getRecommendation(faceShape, undertone) {
  if (!Object.hasOwn(FACE_SHAPE_RECOMMENDATIONS, faceShape) || !Object.hasOwn(UNDERTONE_COLORS, undertone)) {
    throw new Error("Unknown face shape or undertone.");
  }
  return { faceShape, undertone, ...FACE_SHAPE_RECOMMENDATIONS[faceShape], colors: [...UNDERTONE_COLORS[undertone]] };
}
