import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, ImagePlus, X } from 'lucide-react';
import { decodeDropInput, type DropPayload } from '../lib/validation';
import { useWakeLock } from '../lib/useWakeLock';
import { vibrateQrLock } from '../lib/haptics';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDecoded: (payload: DropPayload) => void;
}

export function QrScannerModal({ open, onClose, onDecoded }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onDecodedRef = useRef(onDecoded);
  onDecodedRef.current = onDecoded;
  useWakeLock(open);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [decodingImage, setDecodingImage] = useState(false);

  // Draggable bottom sheet state (height in dvh: default 78, expandable to 100)
  const [sheetVh, setSheetVh] = useState(78);
  const dragRef = useRef<{ active: boolean; startY: number; startVh: number }>({
    active: false,
    startY: 0,
    startVh: 78,
  });

  useEffect(() => {
    if (open) {
      setSheetVh(78);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let stopped = false;

    const startCamera = async () => {
      try {
        setCameraError(null);
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (stopped || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        const tick = () => {
          if (stopped || !videoRef.current || !canvasRef.current) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v.readyState === v.HAVE_ENOUGH_DATA) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext('2d');
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const img = ctx.getImageData(0, 0, c.width, c.height);
              const code = jsQR(img.data, img.width, img.height);
              if (code?.data) {
                const parsed = decodeDropInput(code.data);
                if (parsed) {
                  stopped = true;
                  vibrateQrLock();
                  onDecodedRef.current(parsed);
                  return;
                }
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        setCameraError('Camera unavailable or permission denied. Upload a QR image below.');
      }
    };

    startCamera();

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open]);

  if (!open) return null;

  const isFullScreen = sheetVh >= 96;

  const handleDragStart = (clientY: number) => {
    dragRef.current = { active: true, startY: clientY, startVh: sheetVh };
  };

  const handleDragMove = (clientY: number) => {
    if (!dragRef.current.active) return;
    const dy = dragRef.current.startY - clientY;
    const dVh = (dy / window.innerHeight) * 100;
    const next = Math.min(100, Math.max(40, dragRef.current.startVh + dVh));
    setSheetVh(next);
  };

  const handleDragEnd = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    if (sheetVh < 52) {
      onClose();
    } else if (sheetVh > 88) {
      setSheetVh(100);
    } else {
      setSheetVh(78);
    }
  };

  const handleImageUpload = async (file: File) => {
    setImageError(null);
    setDecodingImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('read_failed'));
        reader.readAsDataURL(file);
      });

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('img_failed'));
        el.src = dataUrl;
      });

      const c = document.createElement('canvas');
      // Downscale giant photos cleanly for fast decoding
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('no_ctx');
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const imageData = ctx.getImageData(0, 0, c.width, c.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height);
      if (!code?.data) {
        setImageError('No QR code found in that image.');
        return;
      }
      const parsed = decodeDropInput(code.data);
      if (!parsed) {
        setImageError('QR code is not a valid Connect card.');
        return;
      }
      vibrateQrLock();
      onDecoded(parsed);
    } catch {
      setImageError('Could not read that image. Try another QR screenshot.');
    } finally {
      setDecodingImage(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-end justify-center animate-ft-backdrop"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          height: `${sheetVh}dvh`,
          backgroundColor: 'var(--ft-sheet-bg)',
          color: 'var(--ft-fg)',
          borderColor: 'var(--ft-line)',
        }}
        className={`liquid-sheet w-full max-w-lg border-t shadow-2xl flex flex-col overflow-hidden transition-[height,border-radius] duration-150 animate-ft-sheet-up ${
          isFullScreen ? 'rounded-none' : 'rounded-t-3xl'
        }`}
      >
        {/* Drag Handle (drag up to full screen, drag down to close) */}
        <div
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            handleDragStart(e.clientY);
          }}
          onPointerMove={(e) => handleDragMove(e.clientY)}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
          onDoubleClick={() => setSheetVh((v) => (v >= 96 ? 78 : 100))}
          className="pt-2.5 pb-1.5 px-4 flex flex-col items-center gap-2 touch-none cursor-grab active:cursor-grabbing shrink-0"
        >
          <div style={{ backgroundColor: 'var(--ft-line)' }} className="w-12 h-1.5 rounded-full" />
          <div className="w-full flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Camera className="w-4 h-4" style={{ color: 'var(--ft-accent)' }} />
              <h2 className="font-display text-2xl leading-none">Scan QR</h2>
            </div>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              aria-label="Close scanner"
              className="p-1.5 rounded-full hover:bg-black/5"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Large Expanded Scanning Viewfinder */}
        <div className="flex-1 min-h-0 px-4 pb-3 flex flex-col gap-3">
          <div className="relative flex-1 w-full rounded-2xl overflow-hidden bg-[#141413] flex items-center justify-center min-h-[280px]">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <canvas ref={canvasRef} className="hidden" />
            {!cameraError && (
              <div className="absolute inset-5 sm:inset-8 pointer-events-none">
                <div className="w-full h-full relative rounded-2xl border border-white/20">
                  {(['-top-0.5 -left-0.5 border-t-4 border-l-4 rounded-tl-xl', '-top-0.5 -right-0.5 border-t-4 border-r-4 rounded-tr-xl', '-bottom-0.5 -left-0.5 border-b-4 border-l-4 rounded-bl-xl', '-bottom-0.5 -right-0.5 border-b-4 border-r-4 rounded-br-xl'] as const).map((cls) => (
                    <span
                      key={cls}
                      style={{ borderColor: 'var(--ft-accent)' }}
                      className={`absolute w-8 h-8 ${cls}`}
                    />
                  ))}
                </div>
              </div>
            )}
            {cameraError && (
              <p className="absolute inset-x-6 text-center text-xs text-white/85 font-mono-tech">
                {cameraError}
              </p>
            )}
          </div>

          {/* Upload QR Image fallback */}
          <div className="space-y-1.5 shrink-0 pb-[env(safe-area-inset-bottom)]">
            <label
              style={{ backgroundColor: 'var(--ft-accent)', color: 'var(--ft-bg)' }}
              className="w-full h-11 rounded-xl text-sm font-medium flex items-center justify-center gap-2 cursor-pointer hover:brightness-95 transition"
            >
              <ImagePlus className="w-4 h-4" />
              <span>{decodingImage ? 'Reading QR image...' : 'Upload QR Image'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImageUpload(file);
                  e.target.value = '';
                }}
              />
            </label>
            {imageError && <p className="text-xs text-[#E14B32] text-center">{imageError}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
