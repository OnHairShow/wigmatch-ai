// A terminated worker can interrupt both a hanging CDN load and synchronous WASM.
// Image pixels are transferred only to this same-origin local worker, never sent over HTTP.
export function createInferenceClient({
  createWorker = () => new Worker(new URL("./face-worker.js", import.meta.url)),
  loadTimeoutMs = 45_000,
  detectTimeoutMs = 20_000,
} = {}) {
  let worker = null;
  let loaded = false;
  let loading = null;
  let sequence = 0;
  let generation = 0;
  const pending = new Map();

  function stop(error) {
    generation += 1;
    const oldWorker = worker;
    worker = null;
    loaded = false;
    loading = null;
    oldWorker?.terminate();
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(error);
    }
    pending.clear();
  }

  function getWorker() {
    if (worker) return worker;
    const instance = createWorker();
    worker = instance;
    instance.addEventListener("message", ({ data }) => {
      if (instance !== worker) return;
      const request = pending.get(data?.id);
      if (!request) return;
      clearTimeout(request.timer);
      pending.delete(data.id);
      if (data.error) {
        const error = new Error(data.error);
        error.code = "WORKER_FAILED";
        request.reject(error);
        stop(error);
      } else {
        request.resolve(data.result);
      }
    });
    const onFailure = () => {
      if (instance !== worker) return;
      const error = new Error("The local AI worker could not run. Try again or use manual selection.");
      error.code = "WORKER_FAILED";
      stop(error);
    };
    instance.addEventListener("error", onFailure);
    instance.addEventListener("messageerror", onFailure);
    return instance;
  }

  function request(type, payload, timeoutMs, transfer = []) {
    return new Promise((resolve, reject) => {
      let instance;
      try {
        instance = getWorker();
      } catch (cause) {
        const error = new Error("Background AI is unavailable in this browser. Use manual selection.", { cause });
        error.code = "WORKER_FAILED";
        reject(error);
        return;
      }
      const id = ++sequence;
      const timer = setTimeout(() => {
        const error = new Error(type === "load" ?
          "The AI model took too long to load. Check your connection, retry, or use manual selection." :
          "Photo analysis took too long. Try a smaller photo, retry, or use manual selection.");
        error.code = "TIMEOUT";
        stop(error);
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      try {
        instance.postMessage({ id, type, ...payload }, transfer);
      } catch (error) {
        stop(error);
      }
    });
  }

  return {
    load() {
      if (loaded) return Promise.resolve();
      if (!loading) {
        const version = generation;
        const attempt = request("load", {}, loadTimeoutMs).then(() => {
          if (version !== generation) {
            const error = new Error("Analysis cancelled.");
            error.name = "AbortError";
            throw error;
          }
          loaded = true;
        });
        loading = attempt;
        // Keep retry possible without attaching an unhandled finally-promise.
        attempt.then(() => { if (loading === attempt) loading = null; },
          () => { if (loading === attempt) loading = null; });
      }
      return loading;
    },
    detect(bitmap) {
      if (!loaded) return Promise.reject(new Error("Load the AI model before analysis."));
      return request("detect", { bitmap }, detectTimeoutMs, [bitmap]);
    },
    cancel() {
      const error = new Error("Analysis cancelled.");
      error.name = "AbortError";
      stop(error);
    },
  };
}
