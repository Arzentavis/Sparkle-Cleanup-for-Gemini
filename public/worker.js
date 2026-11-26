// Decodes, cleans and re-encodes one image per message, off the main thread,
// so a batch of a hundred images doesn't freeze the page.
importScripts('gwr.js');

onmessage = async ({ data: { file, preset } }) => {
  try {
    const bmp = await createImageBitmap(file);
    const { width, height } = bmp;
    const target = GWR.MASK_PRESETS[preset];
    if (width !== target.width || height !== target.height) {
      bmp.close();
      postMessage({ skipped: `${width} × ${height}` });
      return;
    }
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    bmp.close();

    const result = GWR.removeWithPreset(ctx.getImageData(0, 0, width, height), target);
    ctx.putImageData(new ImageData(result.image.data, width, height), 0, 0);
    postMessage({ blob: await canvas.convertToBlob({ type: 'image/png' }) });
  } catch (err) {
    postMessage({ error: err instanceof Error ? err.message : String(err) });
  }
};
