import React, { useState } from 'react';

export interface RegionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ScreenshotRegionSelectorProps {
  onSelect: (rect: RegionRect) => void;
  onCancel: () => void;
}

export const ScreenshotRegionSelector: React.FC<ScreenshotRegionSelectorProps> = ({
  onSelect,
  onCancel,
}) => {
  const [startPos, setStartPos] = useState<{ x: number; y: number } | null>(null);
  const [currentPos, setCurrentPos] = useState<{ x: number; y: number } | null>(null);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setStartPos({ x, y });
    setCurrentPos({ x, y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!startPos) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const y = Math.max(0, Math.min(e.clientY - rect.top, rect.height));
    setCurrentPos({ x, y });
  };

  const handleMouseUp = () => {
    if (!startPos || !currentPos) {
      onCancel();
      return;
    }
    const x = Math.min(startPos.x, currentPos.x);
    const y = Math.min(startPos.y, currentPos.y);
    const width = Math.abs(currentPos.x - startPos.x);
    const height = Math.abs(currentPos.y - startPos.y);

    if (width > 24 && height > 24) {
      onSelect({ x, y, width, height });
    } else {
      onCancel();
    }
  };

  const box =
    startPos && currentPos
      ? {
          left: Math.min(startPos.x, currentPos.x),
          top: Math.min(startPos.y, currentPos.y),
          width: Math.abs(currentPos.x - startPos.x),
          height: Math.abs(currentPos.y - startPos.y),
        }
      : null;

  return (
    <div
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onContextMenu={(e) => {
        e.preventDefault();
        onCancel();
      }}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 45,
        cursor: 'crosshair',
        userSelect: 'none',
        backgroundColor: startPos ? 'transparent' : 'rgba(2, 6, 23, 0.28)',
      }}
    >
      {!startPos && (
        <div
          style={{
            position: 'absolute',
            top: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            backgroundColor: '#0f172a',
            color: '#f8fafc',
            border: '1px solid #38bdf8',
            padding: '8px 16px',
            borderRadius: 10,
            fontSize: 12.5,
            fontWeight: 600,
            boxShadow: '0 12px 30px rgba(0,0,0,0.4)',
            pointerEvents: 'none',
          }}
        >
          Drag to capture a PNG region of your graph (Right-click or Esc to cancel)
        </div>
      )}

      {box && (
        <div
          style={{
            position: 'absolute',
            left: box.left,
            top: box.top,
            width: box.width,
            height: box.height,
            border: '2px solid #38bdf8',
            backgroundColor: 'rgba(56, 189, 248, 0.1)',
            boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.55)',
            pointerEvents: 'none',
          }}
        />
      )}
    </div>
  );
};

