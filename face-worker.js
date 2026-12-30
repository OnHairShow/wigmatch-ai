// Classic worker deliberately: MediaPipe 0.10.14's WASM loader uses importScripts.
// Dynamic import is supported in classic workers in current supported browsers.
const MEDIAPIPE_VERSION = "0.10.14";
const BUNDLE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
let model = null;

self.addEventListener("message", async ({ data }) => {
  const { id, type, bitmap } = data;
  try {
    if (type === "load") {
      if (!model) {
        const { FaceLandmarker, FilesetResolver } = await import(BUNDLE_URL);
        const vision = await FilesetResolver.forVisionTasks(WASM_URL);
        model = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
          runningMode: "IMAGE",
          numFaces: 2,
        });
      }
      self.postMessage({ id, result: true });
    } else if (type === "detect") {
      if (!model) throw new Error("The local AI model is not ready. Please retry.");
      // Two faces are enough to reject a group photo rather than pick an arbitrary person.
      const result = model.detect(bitmap);
      self.postMessage({ id, result: { faceLandmarks: result.faceLandmarks } });
    } else {
      throw new Error("Unknown local analysis request.");
    }
  } catch {
    // Never return photo pixels, user filenames, or arbitrary runtime/HTML errors.
    self.postMessage({ id, error: type === "load" ?
      "The AI model could not load. Check your CDN connection, retry, or use manual selection." :
      "The local AI could not analyze this photo. Try another selfie or use manual selection." });
  } finally {
    bitmap?.close();
  }
});
