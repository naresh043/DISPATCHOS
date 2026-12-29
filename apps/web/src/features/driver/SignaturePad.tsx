import { Eraser, PenLine } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';

interface SignaturePadProps {
  onChange: (dataUrl: string | null) => void;
  className?: string;
}

export function SignaturePad({ onChange, className }: SignaturePadProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasStrokeRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const setupCanvas = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(200, Math.floor(container.clientWidth || 280));
      const height = 148;
      // Avoid clearing an active signature if container width is unchanged
      if (canvas.width === width * ratio && canvas.height === height * ratio) {
        return;
      }
      if (hasStrokeRef.current) return;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    };

    setupCanvas();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(setupCanvas);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getPoint(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    if (!hasStrokeRef.current) {
      hasStrokeRef.current = true;
      setHasStroke(true);
    }
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (hasStrokeRef.current && canvasRef.current) {
      onChange(canvasRef.current.toDataURL('image/png'));
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const width = canvas.clientWidth || 320;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, 148);
    hasStrokeRef.current = false;
    setHasStroke(false);
    onChange(null);
  };

  return (
    <div className={cn('w-full min-w-0 space-y-2', className)}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
          <PenLine className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
          Recipient Signature (Optional)
        </span>
        {hasStroke ? (
          <Button size="sm" variant="ghost" onClick={handleClear}>
            <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </Button>
        ) : null}
      </div>

      <div
        ref={containerRef}
        className="relative w-full min-w-0 overflow-hidden rounded-xl border border-dashed border-[var(--border-strong)] bg-white"
      >
        <canvas
          ref={canvasRef}
          aria-label="Recipient digital signature pad"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="block h-[148px] w-full max-w-full touch-none cursor-crosshair"
        />
        {!hasStroke ? (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-medium text-slate-400">
            Sign here with finger or mouse
          </p>
        ) : null}
      </div>
    </div>
  );
}
