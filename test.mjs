import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  FACE_SHAPE_RECOMMENDATIONS,
  UNDERTONE_COLORS,
  assessFaceFraming,
  averageRgbFromRgba,
  calculateUndertoneScore,
  classifyFaceShape,
  classifyUndertone,
  estimateUndertone,
  getRecommendation,
  summarizeCheekPixels,
} from "./app.js";
import { imageSize, makeLandmarks, rgba } from "./tests/helpers.mjs";
import "./tests/photo.test.mjs";
import "./tests/inference.test.mjs";
import "./tests/ui.test.mjs";

const shapeCases = [
  { expected: "oval", lengthToWidth: 1.35, foreheadToCheek: 0.85, jawToCheek: 0.75 },
  { expected: "round", lengthToWidth: 1.08, foreheadToCheek: 0.84, jawToCheek: 0.68 },
  { expected: "square", lengthToWidth: 1.08, foreheadToCheek: 0.9, jawToCheek: 0.9 },
  { expected: "heart", lengthToWidth: 1.3, foreheadToCheek: 0.95, jawToCheek: 0.6 },
  { expected: "oblong", lengthToWidth: 1.65, foreheadToCheek: 0.85, jawToCheek: 0.72 },
  { expected: "diamond", lengthToWidth: 1.3, foreheadToCheek: 0.75, jawToCheek: 0.65 },
];

for (const item of shapeCases) {
  test(`face-shape rule: ${item.expected}`, () => {
    const result = classifyFaceShape(makeLandmarks(item), imageSize);
    assert.equal(result.shape, item.expected);
    assert.ok(Math.abs(result.ratio - item.lengthToWidth) < 1e-10);
  });
}

test("face-shape distances preserve proportions across image sizes and in-plane rotation", () => {
  const landmarks = makeLandmarks();
  const normal = classifyFaceShape(landmarks, imageSize);
  const doubled = classifyFaceShape(landmarks, { width: 2400, height: 1800 });
  assert.deepEqual(normal, doubled);
  const angle = Math.PI / 9;
  const rotated = landmarks.map(({ x, y }) => {
    const dx = (x - 0.5) * imageSize.width;
    const dy = (y - 0.5) * imageSize.height;
    return {
      x: (dx * Math.cos(angle) - dy * Math.sin(angle)) / imageSize.width + 0.5,
      y: (dx * Math.sin(angle) + dy * Math.cos(angle)) / imageSize.height + 0.5,
    };
  });
  assert.equal(classifyFaceShape(rotated, imageSize).shape, "oval");
  assert.ok(Math.abs(classifyFaceShape(rotated, imageSize).ratio - normal.ratio) < 1e-10);
});

test("face-shape threshold neighbors select the intended branches", () => {
  for (const [ratios, expected] of [
    [{ lengthToWidth: 1.451 }, "oblong"],
    [{ lengthToWidth: 1.449 }, "oval"],
    [{ lengthToWidth: 1.199, jawToCheek: 0.821 }, "square"],
    [{ lengthToWidth: 1.199, jawToCheek: 0.819 }, "round"],
    [{ lengthToWidth: 1.201 }, "oval"],
    [{ foreheadToCheek: 0.921, jawToCheek: 0.719 }, "heart"],
    [{ foreheadToCheek: 0.919, jawToCheek: 0.719 }, "oval"],
    [{ foreheadToCheek: 0.819, jawToCheek: 0.779 }, "diamond"],
    [{ foreheadToCheek: 0.821, jawToCheek: 0.779 }, "oval"],
  ]) assert.equal(classifyFaceShape(makeLandmarks(ratios), imageSize).shape, expected);
});

test("invalid and degenerate landmarks and image dimensions are rejected", () => {
  for (const value of [null, [], {}, Array(478).fill({ x: NaN, y: 0.5 })]) {
    assert.throws(() => classifyFaceShape(value, imageSize));
  }
  for (const size of [{ width: 0, height: 900 }, { width: 1200, height: NaN }, {}, { width: -1, height: 1 }]) {
    assert.throws(() => classifyFaceShape(makeLandmarks(), size), /Image width and height/);
  }
  for (const [first, second] of [[10, 152], [234, 454], [172, 397], [54, 284]]) {
    const points = makeLandmarks();
    points[first] = points[second];
    assert.throws(() => classifyFaceShape(points, imageSize), /nonzero/);
  }
});

test("framing accepts a centered face and rejects cropped or tiny faces", () => {
  assert.equal(assessFaceFraming(makeLandmarks(), imageSize).ok, true);
  const cropped = makeLandmarks();
  cropped[10].y = 0.001;
  assert.equal(assessFaceFraming(cropped, imageSize).ok, false);
  const tiny = makeLandmarks().map(({ x, y }) => ({ x: 0.5 + (x - 0.5) * 0.1, y: 0.5 + (y - 0.5) * 0.1 }));
  assert.equal(assessFaceFraming(tiny, imageSize).ok, false);
});

for (const [tone, channels] of [["warm", [220, 160, 120]], ["cool", [200, 170, 190]], ["neutral", [210, 170, 150]]]) {
  test(`photo-color rule: ${tone}`, () => {
    const result = classifyUndertone(...channels);
    assert.equal(result.tone, tone);
    assert.equal(result.score, calculateUndertoneScore(...channels));
    assert.equal(result.reason, null);
  });
}

test("black, white and boundary colors are uncertain, not forced matches", () => {
  assert.equal(classifyUndertone(0, 0, 0).reason, "too-dark");
  assert.equal(classifyUndertone(255, 255, 255).reason, "too-bright");
  assert.equal(classifyUndertone(180, 150, 120).reason, "borderline"); // score 0.4
  assert.equal(classifyUndertone(180, 150, 141).reason, "borderline"); // score about 0.248
  for (const channels of [[NaN, 0, 0], [0, -1, 0], [256, 0, 0], ["200", 100, 50], [Infinity, 100, 50]]) {
    assert.throws(() => classifyUndertone(...channels), /RGB channels/);
  }
});

test("two-cheek estimate refuses missing, clipped, dark or uneven samples", () => {
  const cheek = (red, green, blue, clippedFraction = 0) => ({ red, green, blue, clippedFraction });
  const good = cheek(220, 160, 120);
  assert.equal(estimateUndertone([good, good]).tone, "warm");
  assert.equal(estimateUndertone([good]).reason, "insufficient-samples");
  assert.equal(estimateUndertone([good, { ...good, clippedFraction: 0.3 }]).reason, "clipped");
  assert.equal(estimateUndertone([good, cheek(0, 0, 0)]).reason, "too-dark");
  assert.equal(estimateUndertone([good, cheek(200, 170, 190)]).reason, "uneven-lighting");
  assert.equal(estimateUndertone([good, cheek(88, 64, 48)]).reason, "uneven-lighting");
  assert.throws(() => estimateUndertone([good, { ...good, clippedFraction: NaN }]), /fraction/);
});

test("RGBA averages account for transparency and reject incomplete data", () => {
  assert.deepEqual(averageRgbFromRgba(new Uint8ClampedArray([200, 100, 50, 255, 100, 200, 250, 255])),
    { red: 150, green: 150, blue: 150 });
  assert.deepEqual(averageRgbFromRgba([100, 150, 200, 255, 255, 0, 0, 0]), { red: 100, green: 150, blue: 200 });
  const translucent = averageRgbFromRgba([0, 0, 0, 255, 255, 255, 255, 128]);
  assert.ok(Math.abs(translucent.red - 255 * 128 / 383) < 1e-10);
  for (const value of [[], [1, 2, 3], [1, 2, 3, 4, 5], [NaN, 2, 3, 255], [1, 2, 3, 0]]) {
    assert.throws(() => averageRgbFromRgba(value));
  }
  assert.equal(summarizeCheekPixels(rgba(255, 255, 255)).clippedFraction, 1);
  assert.equal(summarizeCheekPixels(rgba(0, 0, 0)).clippedFraction, 1);
  assert.equal(summarizeCheekPixels(rgba()).clippedFraction, 0);
});

test("all 24 face-shape/color combinations are complete and immutable", () => {
  assert.deepEqual(Object.keys(FACE_SHAPE_RECOMMENDATIONS).sort(), ["diamond", "heart", "oblong", "oval", "round", "square"]);
  assert.deepEqual(Object.keys(UNDERTONE_COLORS).sort(), ["cool", "neutral", "uncertain", "warm"]);
  for (const shape of Object.keys(FACE_SHAPE_RECOMMENDATIONS)) {
    for (const tone of Object.keys(UNDERTONE_COLORS)) {
      const recommendation = getRecommendation(shape, tone);
      assert.equal(recommendation.faceShape, shape);
      assert.equal(recommendation.undertone, tone);
      assert.equal(recommendation.colors.length, 3);
      for (const field of ["parting", "bangs", "layers", "length", "density", "avoid"]) assert.ok(recommendation[field]);
      recommendation.colors.pop();
      assert.equal(UNDERTONE_COLORS[tone].length, 3);
    }
  }
  for (const value of ["unknown", "__proto__", "constructor", "toString"]) {
    assert.throws(() => getRecommendation(value, "warm"), /Unknown/);
    assert.throws(() => getRecommendation("oval", value), /Unknown/);
  }
});

test("page metadata, privacy, editable results and real links are wired correctly", async () => {
  const html = await readFile(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /<title>.*AI.*Face Shape.*Wig.*<\/title>/i);
  assert.match(html, /<meta name="description" content="[^"]*AI[^\"]*face shape[^\"]*wig/i);
  assert.match(html, /never uploaded to a server/i);
  assert.match(html, /https:\/\/www\.onhairshow\.com\//);
  assert.match(html, /https:\/\/onhairshow\.github\.io\/hair-size-calculator\//);
  assert.match(html, /<script type="module" src="\.\/app\.js"><\/script>/);
  assert.match(html, /<canvas id="preview"[^>]*hidden/);
  assert.match(html, /<section id="results"[^>]*hidden/);
  assert.match(html, /id="refineForm"/);
  assert.match(html, /prefers-reduced-motion/);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, new Set(ids).size, "page IDs must be unique");
  for (const match of html.matchAll(/<label for="([^"]+)"/g)) assert.ok(ids.includes(match[1]));
  const license = await readFile(new URL("./LICENSE", import.meta.url), "utf8");
  assert.match(license, /MIT License/);
  assert.match(license, /Permission is hereby granted/);
});
