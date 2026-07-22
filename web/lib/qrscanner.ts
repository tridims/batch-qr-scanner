// Thin wrapper around the wasm-pack generated glue.

type QRScannerModule = typeof import("@/wasm/batch_qr_scanner_lib.js");

// the expected return of the scanner lib
export interface QrHit {
  imageIndex: number;
  page: number;
  content: string;
}

let modulePromise: Promise<QRScannerModule> | null = null;
let ready: Promise<QRScannerModule> | null = null;

function loadModule(): Promise<QRScannerModule> {
  if (!modulePromise) {
    modulePromise = import("@/wasm/batch_qr_scanner_lib.js");
  }
  return modulePromise;
}

/**
 * initialize the wasm module and spin up the rayon thread pool once.
 *
 * The thread pool relies on SharedArrayBuffer, which is only available when the
 * page is cross-origin isolated. If it's missing we fall back to a single worker
 */
export function ensureQRLibReady(): Promise<QRScannerModule> {
  if (!ready) {
    ready = loadModule().then(async (mod) => {
      await mod.default();
      const isolated =
        typeof globalThis !== "undefined" &&
        (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated === true;
      const threads = isolated
        ? Math.max(1, navigator.hardwareConcurrency || 1)
        : 1;
      await mod.initThreadPool(threads);
      return mod;
    });
  }
  return ready;
}

// Scan the batched arrays of images
export async function batchScan(
  luma: Uint8Array,
  widths: Uint32Array,
  heights: Uint32Array,
  maxDimension: number,
  tryHarder: boolean,
): Promise<QrHit[]> {
  const mod = await ensureQRLibReady();
  const result = mod.scan_qr_batch(luma, widths, heights, maxDimension, tryHarder);
  return (result ?? []) as QrHit[];
}
