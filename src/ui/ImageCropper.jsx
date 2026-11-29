import React, { useState, useEffect, useRef, useCallback } from 'react';

/**
 * 1:1 Square Image Cropper Modal
 * Allows panning, zooming, and centering a photo into a balanced 1:1 frame
 * before uploading.
 */
export function ImageCropperModal({ file, onCrop, onCancel, onSkip, index = 0, total = 1, onSkipAll }) {
  const [imageSrc, setImageSrc] = useState(null);
  const [imgObj, setImgObj] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [boxSize, setBoxSize] = useState(340);
  const [busy, setBusy] = useState(false);

  const containerRef = useRef(null);
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0, offX: 0, offY: 0 });
  const pinchDist = useRef(null);

  // Responsive box size
  useEffect(() => {
    const updateSize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const s = Math.min(w - 60, h - 320, 360);
      setBoxSize(Math.max(240, s));
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Load the image object from file
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImageSrc(url);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      setImgObj(img);
      setZoom(1);
    };
    img.src = url;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // Compute base scaling so image always fills the 1:1 box
  const minScale = imgObj ? boxSize / Math.min(imgObj.naturalWidth, imgObj.naturalHeight) : 1;
  const currentScale = minScale * zoom;
  const dispW = imgObj ? imgObj.naturalWidth * currentScale : 0;
  const dispH = imgObj ? imgObj.naturalHeight * currentScale : 0;

  // Center the image whenever loaded or zoom resets to 1
  useEffect(() => {
    if (!imgObj) return;
    setOffset({
      x: (boxSize - dispW) / 2,
      y: (boxSize - dispH) / 2,
    });
  }, [imgObj, boxSize, zoom === 1]);

  // Clamp offset to ensure 1:1 box is always filled
  const clampOffset = useCallback(
    (ox, oy, scale = currentScale) => {
      if (!imgObj) return { x: 0, y: 0 };
      const w = imgObj.naturalWidth * scale;
      const h = imgObj.naturalHeight * scale;
      const minX = boxSize - w;
      const minY = boxSize - h;
      return {
        x: Math.min(0, Math.max(minX, ox)),
        y: Math.min(0, Math.max(minY, oy)),
      };
    },
    [imgObj, boxSize, currentScale]
  );

  // Mouse / Touch drag handlers
  const handlePointerDown = (e) => {
    isDragging.current = true;
    dragStart.current = {
      x: e.clientX,
      y: e.clientY,
      offX: offset.x,
      offY: offset.y,
    };
    e.target.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!isDragging.current) return;
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    const targetX = dragStart.current.offX + dx;
    const targetY = dragStart.current.offY + dy;
    setOffset(clampOffset(targetX, targetY));
  };

  const handlePointerUp = (e) => {
    isDragging.current = false;
    e.target.releasePointerCapture?.(e.pointerId);
  };

  // Wheel zoom handler
  const handleWheel = (e) => {
    e.preventDefault();
    const delta = -e.deltaY * 0.0015;
    const newZoom = Math.min(3.0, Math.max(1.0, zoom + delta));
    setZoom(newZoom);
    // Re-clamp offset with new zoom
    const nextScale = minScale * newZoom;
    setOffset((prev) => clampOffset(prev.x, prev.y, nextScale));
  };

  // Zoom slider change
  const handleZoomSlider = (newZ) => {
    const clampedZ = Math.min(3.0, Math.max(1.0, newZ));
    setZoom(clampedZ);
    const nextScale = minScale * clampedZ;
    setOffset((prev) => clampOffset(prev.x, prev.y, nextScale));
  };

  // Export 1:1 cropped image
  const handleConfirmCrop = async () => {
    if (!imgObj) return;
    setBusy(true);

    try {
      // Calculate crop source coordinates in natural pixels
      const srcCropX = Math.max(0, -offset.x / currentScale);
      const srcCropY = Math.max(0, -offset.y / currentScale);
      const srcCropSize = boxSize / currentScale;

      // Desired export size: up to 2048x2048 for maximum crisp detail
      const targetSize = Math.min(2048, Math.max(1024, Math.round(srcCropSize)));

      const canvas = document.createElement('canvas');
      canvas.width = targetSize;
      canvas.height = targetSize;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Draw cropped square
      ctx.drawImage(imgObj, srcCropX, srcCropY, srcCropSize, srcCropSize, 0, 0, targetSize, targetSize);

      // Convert to blob and File
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            setBusy(false);
            onSkip?.(file);
            return;
          }
          const baseName = (file.name || 'photo').replace(/\.[^.]+$/, '');
          const croppedFile = new File([blob], `${baseName}-1x1.jpg`, { type: 'image/jpeg' });
          setBusy(false);
          onCrop(croppedFile);
        },
        'image/jpeg',
        0.92
      );
    } catch (e) {
      console.error('Cropping error:', e);
      setBusy(false);
      onSkip?.(file);
    }
  };

  if (!file) return null;

  return (
    <div className="crop-modal-backdrop" onClick={onCancel}>
      <div className="crop-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="crop-modal-head">
          <div>
            <h3>Crop Photo (1:1 Frame)</h3>
            <p className="crop-modal-sub">
              {total > 1 ? `Photo ${index + 1} of ${total} · ` : ''}Drag to frame · Zoom to balance
            </p>
          </div>
          <button className="crop-close-btn" onClick={onCancel} title="Cancel">
            ✕
          </button>
        </div>

        {/* 1:1 Square Viewport */}
        <div
          ref={containerRef}
          className="crop-viewport"
          style={{ width: `${boxSize}px`, height: `${boxSize}px` }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
        >
          {imgObj && (
            <img
              src={imageSrc}
              alt="Crop preview"
              className="crop-image"
              draggable={false}
              style={{
                width: `${dispW}px`,
                height: `${dispH}px`,
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
              }}
            />
          )}

          {/* Rule of Thirds Grid Overlay */}
          <div className="crop-grid-overlay" aria-hidden="true">
            <div className="crop-grid-line v1" />
            <div className="crop-grid-line v2" />
            <div className="crop-grid-line h1" />
            <div className="crop-grid-line h2" />
          </div>

          {/* Corner Guides */}
          <div className="crop-corner tl" />
          <div className="crop-corner tr" />
          <div className="crop-corner bl" />
          <div className="crop-corner br" />
        </div>

        {/* Zoom Slider Controls */}
        <div className="crop-zoom-bar">
          <button
            type="button"
            className="crop-zoom-btn"
            onClick={() => handleZoomSlider(zoom - 0.15)}
            title="Zoom out"
          >
            －
          </button>
          <input
            type="range"
            min="1.0"
            max="3.0"
            step="0.01"
            value={zoom}
            onChange={(e) => handleZoomSlider(parseFloat(e.target.value))}
            className="crop-zoom-slider"
          />
          <button
            type="button"
            className="crop-zoom-btn"
            onClick={() => handleZoomSlider(zoom + 0.15)}
            title="Zoom in"
          >
            ＋
          </button>
          <span className="crop-zoom-label">{Math.round(zoom * 100)}%</span>
        </div>

        {/* Action Buttons */}
        <div className="crop-actions">
          <button type="button" className="crop-btn secondary" onClick={onCancel}>
            Cancel
          </button>
          {onSkip && (
            <button
              type="button"
              className="crop-btn secondary"
              onClick={() => onSkip(file)}
              title="Upload uncropped original"
            >
              Use Original
            </button>
          )}
          {total > 1 && onSkipAll && (
            <button
              type="button"
              className="crop-btn secondary"
              onClick={onSkipAll}
              title="Upload all remaining uncropped"
            >
              Skip All
            </button>
          )}
          <button
            type="button"
            className="crop-btn primary"
            disabled={busy || !imgObj}
            onClick={handleConfirmCrop}
          >
            {busy ? 'Processing…' : total > 1 && index < total - 1 ? 'Crop & Next →' : 'Crop & Upload ✓'}
          </button>
        </div>
      </div>
    </div>
  );
}

export const CropperContext = React.createContext(null);

/**
 * Queue Cropper: Handles single or multiple files one by one with the 1:1 cropper modal.
 */
export function useImageCropper() {
  const [queue, setQueue] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [results, setResults] = useState([]);
  const resolverRef = useRef(null);

  const cropFiles = useCallback((files) => {
    const list = Array.isArray(files) ? files : [files];
    const imageFiles = list.filter((f) => f && (f.type?.startsWith('image/') || /\.(jpe?g|png|webp|avif|gif)$/i.test(f.name)));
    const nonImageFiles = list.filter((f) => !imageFiles.includes(f));

    if (!imageFiles.length) {
      return Promise.resolve(list);
    }

    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setQueue(imageFiles);
      setCurrentIndex(0);
      setResults(nonImageFiles);
    });
  }, []);

  const finish = useCallback(
    (finalResults) => {
      setQueue([]);
      setCurrentIndex(0);
      setResults([]);
      if (resolverRef.current) {
        resolverRef.current(finalResults);
        resolverRef.current = null;
      }
    },
    []
  );

  const handleCrop = useCallback(
    (croppedFile) => {
      const nextResults = [...results, croppedFile];
      setResults(nextResults);
      if (currentIndex + 1 < queue.length) {
        setCurrentIndex((i) => i + 1);
      } else {
        finish(nextResults);
      }
    },
    [results, currentIndex, queue, finish]
  );

  const handleSkip = useCallback(
    (originalFile) => {
      const nextResults = [...results, originalFile];
      setResults(nextResults);
      if (currentIndex + 1 < queue.length) {
        setCurrentIndex((i) => i + 1);
      } else {
        finish(nextResults);
      }
    },
    [results, currentIndex, queue, finish]
  );

  const handleSkipAll = useCallback(() => {
    const remaining = queue.slice(currentIndex);
    const finalResults = [...results, ...remaining];
    finish(finalResults);
  }, [queue, currentIndex, results, finish]);

  const handleCancel = useCallback(() => {
    finish(null);
  }, [finish]);

  const activeFile = queue[currentIndex] || null;

  const CropperElement = activeFile ? (
    <ImageCropperModal
      file={activeFile}
      index={currentIndex}
      total={queue.length}
      onCrop={handleCrop}
      onSkip={handleSkip}
      onSkipAll={queue.length > 1 ? handleSkipAll : undefined}
      onCancel={handleCancel}
    />
  ) : null;

  return { cropFiles, CropperElement };
}
