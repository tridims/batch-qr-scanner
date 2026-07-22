"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { decodeToLuma, packForQrLib } from "@/lib/decode";
import { batchScan, type QrHit } from "@/lib/qrscanner";

interface Item {
  file: File;
  url: string;
  width?: number;
  height?: number;
}

function formatElapsed(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export default function QrScanner() {
  const [items, setItems] = useState<Item[]>([]);
  const [maxDimension, setMaxDimension] = useState(900);
  const [tryHarder, setTryHarder] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hits, setHits] = useState<QrHit[] | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = useCallback((fileList: FileList | null) => {
    if (!fileList) return;

    const images = Array.from(fileList).filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;

    setHits(null);
    setError(null);
    setItems((prev) => [
      ...prev,
      ...images.map((file) => ({ file, url: URL.createObjectURL(file) })),
    ]);
  }, []);

  const clearAll = useCallback(() => {
    setItems((prev) => {
      prev.forEach((it) => URL.revokeObjectURL(it.url));
      return [];
    });
    setHits(null);
    setError(null);
    setElapsedMs(null);
  }, []);

  const hitByIndex = useMemo(() => {
    const m = new Map<number, QrHit>();
    hits?.forEach((h) => m.set(h.imageIndex, h));
    return m;
  }, [hits]);

  const scan = useCallback(async () => {
    if (items.length === 0) return;

    setScanning(true);
    setError(null);
    setHits(null);
    setElapsedMs(null);

    const start = performance.now();

    try {
      const decoded = await Promise.all(items.map((it) => decodeToLuma(it.file)));

      setItems((prev) =>
        prev.map((it, i) => ({
          ...it,
          width: decoded[i].width,
          height: decoded[i].height,
        })),
      );

      const { luma, widths, heights } = packForQrLib(decoded);
      const result = await batchScan(luma, widths, heights, maxDimension, tryHarder);

      setHits(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setElapsedMs(performance.now() - start);
      setScanning(false);
    }
  }, [items, maxDimension, tryHarder]);

  const foundCount = hits?.length ?? 0;

  return (
    <>
      <section className="panel">
        <div
          className={`dropzone${dragging ? " drag" : ""}`}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            addFiles(e.dataTransfer.files);
          }}
        >
          <div>
            <strong>Click to choose images</strong> or drop them here
          </div>
          <div className="hint">
            PNG, JPG, WebP. Pick as many as you like. The process happens locally.
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        <div className="controls">
          <label className="field">
            Max dimension (px)
            <input
              type="number"
              min={0}
              step={100}
              value={maxDimension}
              onChange={(e) => setMaxDimension(Math.max(0, Number(e.target.value) || 0))}
            />
          </label>
          <label className="field check">
            <input
              type="checkbox"
              checked={tryHarder}
              onChange={(e) => setTryHarder(e.target.checked)}
            />
            Try harder
          </label>
          <div className="spacer" />
          {items.length > 0 && (
            <button className="ghost" onClick={clearAll} disabled={scanning}>
              Clear
            </button>
          )}
          <button className="primary" onClick={scan} disabled={scanning || items.length === 0}>
            {scanning ? "Scanning\u2026" : `Scan ${items.length || ""} image${items.length === 1 ? "" : "s"}`.trim()}
          </button>
        </div>

        <p className="hint" style={{ marginTop: 12, marginBottom: 0 }}>
          Max dimension downscales large images before scanning for speed. Set to
          <code style={{ margin: "0 4px" }}>0</code> to scan at full resolution.
        </p>
      </section>

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      {items.length > 0 && (
        <section className="panel">
          {hits && (
            <div className="summary">
              <span>
                <b>{foundCount}</b> QR code{foundCount === 1 ? "" : "s"} found
              </span>
              <span>
                <b>{items.length - foundCount}</b> image
                {items.length - foundCount === 1 ? "" : "s"} without a hit
              </span>
              {elapsedMs !== null && (
                <span>
                  processed in <b>{formatElapsed(elapsedMs)}</b>
                </span>
              )}
            </div>
          )}

          <div className="grid">
            {items.map((it, i) => {
              const hit = hitByIndex.get(i);
              return (
                <div className="card" key={it.url}>
                  <div className="thumb">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={it.url} alt={it.file.name} />
                  </div>
                  <div className="meta">
                    <div className="name" title={it.file.name}>
                      {it.file.name}
                    </div>
                    {it.width && it.height && (
                      <div className="dims">
                        {it.width} &times; {it.height}
                      </div>
                    )}
                    {hits && (
                      <>
                        <span className={`badge ${hit ? "ok" : "miss"}`}>
                          {hit ? "QR found" : "No QR"}
                        </span>
                        {hit && <div className="content">{hit.content}</div>}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
