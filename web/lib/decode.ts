// This is the type of data that can be consoumed by the scanner lib
export interface DecodedImage {
  width: number;
  height: number;
  luma: Uint8Array;
}

/**
 * Decode a single image file into 8-bit luma bytes (one byte per pixel,
 * row-major). Uses BT.601 weights: Y = 0.299R + 0.587G + 0.114B.
 */
export async function decodeToLuma(file: File): Promise<DecodedImage> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = bitmap;
    console.assert(width !== 0, "Expected width to not be 0 in the images")
    console.assert(height !== 0, "Expected height to not be 0 in the images")

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("2D canvas context is unavailable");

    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, width, height); // RGBA

    const luma = new Uint8Array(width * height);
    for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
      // Integer approximation of BT.601 luma weights.
      luma[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
    }
    return { width, height, luma };
  } finally {
    bitmap.close?.();
  }
}

/**
 * concatenate several decoded images into the flat buffers the qr-lib wasm
 * `scan_qr_batch` entry point expects.
 */
export function packForQrLib(images: DecodedImage[]): {
  luma: Uint8Array;
  widths: Uint32Array;
  heights: Uint32Array;
} {
  const total = images.reduce((sum, im) => sum + im.luma.length, 0);
  const luma = new Uint8Array(total);
  const widths = new Uint32Array(images.length);
  const heights = new Uint32Array(images.length);

  let offset = 0;
  images.forEach((im, i) => {
    luma.set(im.luma, offset);
    offset += im.luma.length;
    widths[i] = im.width;
    heights[i] = im.height;
  });

  return { luma, widths, heights };
}
