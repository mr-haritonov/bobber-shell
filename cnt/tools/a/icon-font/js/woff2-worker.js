// Загружаем компрессор в изолированный поток воркера
self.Module = {
  onRuntimeInitialized() {
    self.postMessage({ type: 'ready' });
  }
};

importScripts(new URL('./wawoff2-2.0.1/package/build/compress_binding.js', self.location.href).href);

self.onmessage = (e) => {
  const { id, sfntBuffer } = e.data;
  try {
    const encoded = self.Module.compress(new Uint8Array(sfntBuffer));
    const outBuffer = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength);
    self.postMessage({ id, ok: true, buffer: outBuffer }, [outBuffer]);
  } catch (err) {
    self.postMessage({ id, ok: false, error: err.message });
  }
};
