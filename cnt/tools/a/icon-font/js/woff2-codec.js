let decompressorPromise = null;

function getDecompressor() {
  if (!decompressorPromise) {
    decompressorPromise = new Promise((resolve, reject) => {
      window.Module = {
        onRuntimeInitialized() {
          resolve(window.Module);
        }
      };
      const script = document.createElement('script');
      script.src = new URL('./wawoff2-2.0.1/package/build/decompress_binding.js', import.meta.url).href;
      script.onerror = () => reject(new Error('Не удалось загрузить decompress_binding.js'));
      document.head.appendChild(script);
    });
  }
  return decompressorPromise;
}

let worker = null;
let workerReadyPromise = null;
let msgId = 0;
const pendingJobs = new Map();

function getCompressorWorker() {
  if (!worker) {
    worker = new Worker(new URL('./woff2-worker.js', import.meta.url).href);
    workerReadyPromise = new Promise((resolve) => {
      worker.onmessage = (e) => {
        if (e.data.type === 'ready') {
          resolve(worker);
          return;
        }
        const job = pendingJobs.get(e.data.id);
        if (job) {
          pendingJobs.delete(e.data.id);
          if (e.data.ok) job.resolve(e.data.buffer);
          else job.reject(new Error(e.data.error));
        }
      };
    });
  }
  return workerReadyPromise;
}

/**
 * Распаковывает ArrayBuffer файла .woff2 в стандартный SFNT ArrayBuffer (.ttf/.otf).
 */
export async function decompressWoff2(woff2ArrayBuffer) {
  const mod = await getDecompressor();
  const decoded = mod.decompress(new Uint8Array(woff2ArrayBuffer));
  return decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength);
}

/**
 * Сжимает стандартный SFNT ArrayBuffer (.otf/.ttf) обратно в бинарный .woff2 через Web Worker.
 */
export async function compressToWoff2(sfntArrayBuffer) {
  const w = await getCompressorWorker();
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pendingJobs.set(id, { resolve, reject });
    const copy = sfntArrayBuffer.slice(0);
    w.postMessage({ id, sfntBuffer: copy }, [copy]);
  });
}
