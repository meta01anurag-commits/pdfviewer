import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';

export interface SearchMatch {
  pageNumber: number;
  itemIndex: number;
  start: number;
  length: number;
}

export type MemoryMode = 'low' | 'balanced' | 'sharp';

interface TextSpanBox {
  str: string;
  hasEOL: boolean;
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
  angle: number;
  scaleX: number;
}

interface PdfPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  rotation: number;
  inverted: boolean;
  matches: SearchMatch[];
  activeMatchKey: string | null;
  registerRef?: (pageNumber: number, el: HTMLDivElement | null) => void;
  isPresentation?: boolean;
  baseSize: { width: number; height: number };
  scrollRootRef: React.RefObject<HTMLElement | null>;
  memoryMode: MemoryMode;
  forceRender?: boolean;
}

// Reusable hidden canvas for accurate glyph advance width measurement
let measureCtx: CanvasRenderingContext2D | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (!measureCtx && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    measureCtx = c.getContext('2d');
  }
  return measureCtx;
}

// Cap canvas area so heavy zoom never hits GPU/Chromium backing-store limits (which render black)
const MAX_CANVAS_PIXELS = 4096 * 4096;

function getTargetDpr(memoryMode: MemoryMode, scale: number, pageW: number, pageH: number): number {
  const nativeDpr = window.devicePixelRatio || 1;
  let dpr = 1;
  if (memoryMode === 'low') {
    dpr = 1;
  } else if (memoryMode === 'balanced') {
    dpr = scale >= 1.8 ? 1 : Math.min(nativeDpr, 1.5);
  } else {
    dpr = Math.min(nativeDpr, 2);
  }
  const area = pageW * pageH * dpr * dpr;
  if (area > MAX_CANVAS_PIXELS && area > 0) {
    dpr = Math.max(0.5, dpr * Math.sqrt(MAX_CANVAS_PIXELS / area));
  }
  return dpr;
}

function getRootMargin(memoryMode: MemoryMode): string {
  if (memoryMode === 'low') return '520px 0px';
  if (memoryMode === 'balanced') return '950px 0px';
  return '1400px 0px';
}

export const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
  pdfDoc,
  pageNumber,
  scale,
  rotation,
  inverted,
  matches,
  activeMatchKey,
  registerRef,
  isPresentation = false,
  baseSize,
  scrollRootRef,
  memoryMode,
  forceRender = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const ownBaseSizeRef = useRef<{ width: number; height: number } | null>(null);
  const isRotated = rotation === 90 || rotation === 270;
  const effectiveBase = ownBaseSizeRef.current ?? baseSize;
  const fallbackW = Math.round((isRotated ? effectiveBase.height : effectiveBase.width) * scale);
  const fallbackH = Math.round((isRotated ? effectiveBase.width : effectiveBase.height) * scale);

  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: fallbackW,
    height: fallbackH,
  });
  const [textBoxes, setTextBoxes] = useState<TextSpanBox[]>([]);
  const [isNearViewport, setIsNearViewport] = useState(forceRender || pageNumber <= 3);
  const [hasBitmap, setHasBitmap] = useState(false);

  useEffect(() => {
    ownBaseSizeRef.current = null;
    setHasBitmap(false);
  }, [pdfDoc, pageNumber]);

  useEffect(() => {
    registerRef?.(pageNumber, wrapperRef.current);
    return () => registerRef?.(pageNumber, null);
  }, [pageNumber, registerRef]);

  // Keep layout box synced immediately when scale/rotation changes (essential for anchor zoom!)
  useEffect(() => {
    setDimensions({ width: fallbackW, height: fallbackH });
  }, [fallbackW, fallbackH]);

  // Virtualize pages: render when near viewport, release canvas & text RAM when far off-screen
  useEffect(() => {
    if (forceRender) {
      setIsNearViewport(true);
      return;
    }
    const el = wrapperRef.current;
    const root = scrollRootRef.current;
    if (!el || !root) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsNearViewport(entry.isIntersecting);
      },
      {
        root,
        rootMargin: getRootMargin(memoryMode),
      }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [forceRender, scrollRootRef, memoryMode]);

  // Render when near viewport; immediately reclaim bitmap + text memory when evicted
  useEffect(() => {
    const canvas = canvasRef.current;

    if (!isNearViewport) {
      setHasBitmap(false);
      if (canvas) {
        // Immediately frees GPU/CPU backing bitmap RAM
        canvas.width = 0;
        canvas.height = 0;
      }
      setTextBoxes((prev) => (prev.length ? [] : prev));
      return;
    }

    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let offscreen: HTMLCanvasElement | null = null;

    const render = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseVp = page.getViewport({ scale: 1, rotation: page.rotate });
        ownBaseSizeRef.current = { width: baseVp.width, height: baseVp.height };

        const totalRotation = (page.rotate + rotation) % 360;
        const viewport = page.getViewport({ scale, rotation: totalRotation });
        const dpr = getTargetDpr(memoryMode, scale, viewport.width, viewport.height);

        setDimensions({ width: viewport.width, height: viewport.height });

        if (!canvas) return;

        const targetW = Math.max(1, Math.floor(viewport.width * dpr));
        const targetH = Math.max(1, Math.floor(viewport.height * dpr));

        // Render offscreen first using a normal transparent canvas so cancelled frames never turn black
        offscreen = document.createElement('canvas');
        offscreen.width = targetW;
        offscreen.height = targetH;
        const offCtx = offscreen.getContext('2d');
        if (!offCtx) return;

        offCtx.fillStyle = '#ffffff';
        offCtx.fillRect(0, 0, targetW, targetH);

        const transform = dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined;

        renderTask = page.render({
          canvas: offscreen,
          canvasContext: offCtx,
          viewport,
          transform,
        });
        await renderTask.promise;
        if (cancelled) {
          offscreen.width = 0;
          offscreen.height = 0;
          offscreen = null;
          return;
        }

        // Only acquire visible canvas context right before atomic swap (prevents opaque black backing flash)
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = targetW;
        canvas.height = targetH;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(offscreen, 0, 0);
        setHasBitmap(true);

        // Immediately discard temporary offscreen buffer
        offscreen.width = 0;
        offscreen.height = 0;
        offscreen = null;

        // Extract selectable text overlay
        const textContent = await page.getTextContent();
        if (cancelled) return;

        const mCtx = getMeasureCtx();
        const boxes: TextSpanBox[] = [];

        for (const raw of textContent.items) {
          const item = raw as TextItem;
          if (!item || typeof item.str !== 'string') {
            boxes.push({
              str: '',
              hasEOL: false,
              left: 0,
              top: 0,
              width: 0,
              height: 0,
              fontSize: 0,
              angle: 0,
              scaleX: 1,
            });
            continue;
          }

          const tx = item.transform;
          const v = viewport.transform;
          const a = v[0] * tx[0] + v[2] * tx[1];
          const b = v[1] * tx[0] + v[3] * tx[1];
          const e = v[0] * tx[4] + v[2] * tx[5] + v[4];
          const f = v[1] * tx[4] + v[3] * tx[5] + v[5];

          const fontSize = Math.max(1, Math.hypot(a, b));
          const angle = Math.atan2(b, a);
          const width = Math.max(0, item.width * scale);
          const height = Math.max(fontSize * 1.05, item.height * scale || fontSize);

          let scaleX = 1;
          if (mCtx && item.str.length > 0 && width > 0) {
            mCtx.font = `${fontSize}px sans-serif`;
            const measured = mCtx.measureText(item.str).width;
            if (measured > 0.5) {
              scaleX = width / measured;
            }
          }

          boxes.push({
            str: item.str,
            hasEOL: Boolean(item.hasEOL),
            left: e,
            top: f - fontSize * 0.88,
            width: Math.max(1, width),
            height,
            fontSize,
            angle,
            scaleX,
          });
        }
        setTextBoxes(boxes);

        // Hint pdf.js worker to drop internal image/font caches for this page
        if (memoryMode !== 'sharp') {
          page.cleanup();
        }
      } catch (err: unknown) {
        const name = err instanceof Error ? err.name : '';
        if (name !== 'RenderingCancelledException' && !cancelled) {
          console.error(`Failed rendering page ${pageNumber}:`, err);
        }
      } finally {
        if (offscreen) {
          offscreen.width = 0;
          offscreen.height = 0;
          offscreen = null;
        }
      }
    };

    render();

    return () => {
      cancelled = true;
      renderTask?.cancel();
      if (offscreen) {
        offscreen.width = 0;
        offscreen.height = 0;
        offscreen = null;
      }
    };
  }, [pdfDoc, pageNumber, scale, rotation, isNearViewport, memoryMode]);

  const highlightRects = useMemo(() => {
    if (!matches.length || !textBoxes.length) return [];
    const rects: {
      key: string;
      left: number;
      top: number;
      width: number;
      height: number;
      active: boolean;
    }[] = [];

    for (const m of matches) {
      const box = textBoxes[m.itemIndex];
      if (!box || !box.str.length) continue;
      const charWidth = box.width / box.str.length;
      const key = `${m.pageNumber}:${m.itemIndex}:${m.start}`;
      rects.push({
        key,
        left: box.left + m.start * charWidth - 1,
        top: box.top - 1,
        width: Math.max(4, m.length * charWidth + 2),
        height: box.height + 2,
        active: key === activeMatchKey,
      });
    }
    return rects;
  }, [matches, textBoxes, activeMatchKey]);

  return (
    <div
      ref={wrapperRef}
      data-page-number={pageNumber}
      style={{ width: dimensions.width, height: dimensions.height }}
      className={`relative shrink-0 bg-white overflow-hidden select-text ${
        isPresentation
          ? 'shadow-2xl'
          : 'rounded-[3px] border border-zinc-300/75 dark:border-zinc-700/80 shadow-[0_1px_8px_rgba(0,0,0,0.07)]'
      } ${inverted ? 'pdf-inverted' : ''}`}
    >
      <canvas
        ref={canvasRef}
        className={`block w-full h-full bg-white ${hasBitmap ? 'opacity-100' : 'opacity-0'}`}
      />

      {highlightRects.length > 0 && (
        <div className="pointer-events-none absolute inset-0">
          {highlightRects.map((hr) => (
            <div
              key={hr.key}
              className={`pdf-search-highlight ${hr.active ? 'pdf-search-highlight-active' : ''}`}
              style={{
                left: hr.left,
                top: hr.top,
                width: hr.width,
                height: hr.height,
              }}
            />
          ))}
        </div>
      )}

      {textBoxes.length > 0 && (
        <div
          className="pdf-text-layer"
          onDoubleClick={(e) => {
            // Ensure double-click selects the word cleanly even on scaled spans
            e.stopPropagation();
          }}
        >
          {textBoxes.map((b, idx) => (
            <React.Fragment key={idx}>
              {b.str ? (
                <span
                  style={{
                    left: b.left,
                    top: b.top,
                    height: b.height,
                    fontSize: b.fontSize,
                    transform: `${b.angle !== 0 ? `rotate(${b.angle}rad) ` : ''}scaleX(${b.scaleX})`,
                  }}
                >
                  {b.str}
                </span>
              ) : null}
              {b.hasEOL ? <br /> : null}
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
};
