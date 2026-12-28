import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, Flashlight, ImagePlus, X } from 'lucide-react';
import { decodeDropInput, type DropPayload } from '../lib/validation';
import { useWakeLock } from '../lib/useWakeLock';
import { vibrateQrLock } from '../lib/haptics';
import { SheetGrabber, useExpandableSheet } from './ui/ExpandableSheet';

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

interface ExtendedTrackCapabilities extends MediaTrackCapabilities {
  focusMode?: string[];
  exposureMode?: string[];
  whiteBalanceMode?: string[];
  torch?: boolean;
  width?: { min?: number; max?: number };
  height?: { min?: number; max?: number };
}

async function createNativeQrDetector(): Promise<BarcodeDetectorLike | null> {
  if (typeof window === 'undefined') return null;
  const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor })
    .BarcodeDetector;
  if (typeof Ctor !== 'function') return null;
  try {
    if (typeof Ctor.getSupportedFormats === 'function') {
      const formats = await Ctor.getSupportedFormats();
      if (!formats.includes('qr_code')) return null;
    }
    return new Ctor({ formats: ['qr_code'] });
  } catch {
    return null;
  }
}

async function openCameraStream(): Promise<MediaStream> {
  // Prefer high-resolution 1:1 rear camera first, then fall back gracefully to
  // 1080p FHD, 720p square, 720p landscape, generic rear, and any camera.
  const attempts: MediaStreamConstraints[] = [
    {
      video: {
        facingMode: { ideal: 'environment' },
        aspectRatio: { ideal: 1 },
        width: { ideal: 1920 },
        height: { ideal: 1920 },
      },
      audio: false,
    },
    {
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    },
    {
      video: {
        facingMode: { ideal: 'environment' },
        aspectRatio: { ideal: 1 },
        width: { ideal: 1280 },
        height: { ideal: 1280 },
      },
      audio: false,
    },
    {
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    },
    { video: { facingMode: 'environment' }, audio: false },
    { video: true, audio: false },
  ];
  let lastError: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error('camera_unavailable');
}

function decodeWithJsQrCanvas(
  source: HTMLVideoElement | HTMLImageElement,
  srcW: number,
  srcH: number,
  cropRatio: number | null,
  maxDim: number,
  canvas: HTMLCanvasElement
): string | null {
  const minSide = Math.min(srcW, srcH);
  const sw = cropRatio !== null ? Math.max(1, Math.round(minSide * cropRatio)) : srcW;
  const sh = cropRatio !== null ? Math.max(1, Math.round(minSide * cropRatio)) : srcH;
  const sx = cropRatio !== null ? Math.floor((srcW - sw) / 2) : 0;
  const sy = cropRatio !== null ? Math.floor((srcH - sh) / 2) : 0;

  const scale = Math.min(1, maxDim / Math.max(1, sw, sh));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));

  if (canvas.width !== dw) canvas.width = dw;
  if (canvas.height !== dh) canvas.height = dh;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dw, dh);
  const img = ctx.getImageData(0, 0, dw, dh);
  const code = jsQR(img.data, img.width, img.height, {
    inversionAttempts: 'attemptBoth',
  });
  return code?.data ?? null;
}

interface QrScannerModalProps {
  open: boolean;
  cameraSupported?: boolean;
  onClose: () => void;
  onDecoded: (payload: DropPayload) => void;
}

export function QrScannerModal({
  open,
  cameraSupported = true,
  onClose,
  onDecoded,
}: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const onDecodedRef = useRef(onDecoded);
  onDecodedRef.current = onDecoded;
  useWakeLock(open);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanHint, setScanHint] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [decodingImage, setDecodingImage] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const drag = useExpandableSheet({ open, onClose, collapsedHeight: 'auto' });

  const cameraAvailable =
    cameraSupported && typeof navigator.mediaDevices?.getUserMedia === 'function';

  useEffect(() => {
    if (!open) return;
    setScanHint(null);
    setImageError(null);
    setTorchOn(false);
    setTorchSupported(false);

    if (!cameraAvailable) {
      setCameraError('Camera not available on this device. Upload a QR image instead.');
      return;
    }

    let stream: MediaStream | null = null;
    let rafId = 0;
    let stopped = false;
    let hintTimer: number | null = null;
    let detectInFlight = false;

    const showHint = (msg: string) => {
      setScanHint(msg);
      if (hintTimer !== null) window.clearTimeout(hintTimer);
      hintTimer = window.setTimeout(() => {
        if (!stopped) setScanHint(null);
      }, 2200);
    };

    const handleRawText = (raw: string): boolean => {
      const parsed = decodeDropInput(raw);
      if (parsed) {
        stopped = true;
        vibrateQrLock();
        onDecodedRef.current(parsed);
        return true;
      }
      showHint('QR detected — not a Connect card');
      return false;
    };

    const startCamera = async () => {
      try {
        setCameraError(null);
        const [mediaStream, nativeDetector] = await Promise.all([
          openCameraStream(),
          createNativeQrDetector(),
        ]);
        if (stopped) {
          mediaStream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = mediaStream;

        const videoTrack = mediaStream.getVideoTracks()[0] ?? null;
        trackRef.current = videoTrack;
        if (videoTrack) {
          try {
            const caps = (videoTrack.getCapabilities?.() ?? {}) as ExtendedTrackCapabilities;
            const advanced: Record<string, string>[] = [];
            if (caps.focusMode?.includes('continuous')) advanced.push({ focusMode: 'continuous' });
            if (caps.exposureMode?.includes('continuous')) {
              advanced.push({ exposureMode: 'continuous' });
            }
            if (caps.whiteBalanceMode?.includes('continuous')) {
              advanced.push({ whiteBalanceMode: 'continuous' });
            }
            if (advanced.length > 0) {
              await videoTrack.applyConstraints({
                advanced: advanced as MediaTrackConstraintSet[],
              });
            }
            if (caps.torch) {
              setTorchSupported(true);
            }
          } catch {
            // Ignore optional focus/exposure/torch constraint errors on devices that reject them.
          }
        }

        const videoEl = videoRef.current;
        if (!videoEl) return;
        videoEl.srcObject = mediaStream;
        videoEl.setAttribute('playsinline', 'true');
        await videoEl.play().catch(() => {});

        const updateRes = () => {
          if (stopped || !videoRef.current) return;
          const vw = videoRef.current.videoWidth;
          const vh = videoRef.current.videoHeight;
          if (vw > 0 && vh > 0) {
          }
        };
        videoEl.addEventListener('loadedmetadata', updateRes, { once: true });
        updateRes();

        let lastScanAt = 0;
        let frameCount = 0;
        let useNative = Boolean(nativeDetector);
        const SCAN_INTERVAL_MS = 90;

        const tick = (now: number) => {
          if (stopped || !videoRef.current) return;
          const v = videoRef.current;
          if (
            v.readyState >= v.HAVE_CURRENT_DATA &&
            v.videoWidth > 0 &&
            v.videoHeight > 0 &&
            now - lastScanAt >= SCAN_INTERVAL_MS &&
            !detectInFlight
          ) {
            lastScanAt = now;
            frameCount += 1;

            // Run native BarcodeDetector on most frames, and interleave a jsQR pass
            // every 4th frame to catch dense/inverted QRs if a WebView silently returns [].
            const tryNative = useNative && nativeDetector && frameCount % 4 !== 0;

            if (tryNative && nativeDetector) {
              detectInFlight = true;
              nativeDetector
                .detect(v)
                .then((codes) => {
                  if (stopped) return;
                  for (const code of codes) {
                    if (code.rawValue && handleRawText(code.rawValue)) return;
                  }
                })
                .catch(() => {
                  // Disable native detector cleanly if runtime throws and use jsQR.
                  useNative = false;
                })
                .finally(() => {
                  detectInFlight = false;
                });
            } else if (canvasRef.current) {
              // Cycle: 1:1 square matching viewfinder (1080px) -> tight 70% center crop (900px)
              // -> full frame (1280px) for off-center or tilted QRs.
              const pass = frameCount % 3;
              const cropRatio = pass === 1 ? 1.0 : pass === 2 ? 0.7 : null;
              const maxDim = pass === 1 ? 1080 : pass === 2 ? 900 : 1280;
              const raw = decodeWithJsQrCanvas(
                v,
                v.videoWidth,
                v.videoHeight,
                cropRatio,
                maxDim,
                canvasRef.current
              );
              if (raw && handleRawText(raw)) return;
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        if (!stopped) {
          setCameraError('Camera unavailable or permission denied. Upload a QR image below.');
        }
      }
    };

    void startCamera();

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      if (hintTimer !== null) window.clearTimeout(hintTimer);
      trackRef.current = null;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open, cameraAvailable]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Ignore torch failures on unsupported lenses.
    }
  };

  if (!open) return null;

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

      let rawData: string | null = null;

      // 1. Hardware-accelerated native BarcodeDetector (best on dense/glary screenshots)
      const detector = await createNativeQrDetector();
      if (detector) {
        try {
          const results = await detector.detect(img);
          rawData = results.find((r) => Boolean(r.rawValue))?.rawValue ?? null;
        } catch {
          // Fall through to jsQR.
        }
      }

      // 2. Multi-pass jsQR fallback: full 1600px -> center square 1200px -> full 2400px
      if (!rawData) {
        const c = document.createElement('canvas');
        rawData =
          decodeWithJsQrCanvas(img, img.width, img.height, null, 1600, c) ||
          decodeWithJsQrCanvas(img, img.width, img.height, 1.0, 1200, c) ||
          decodeWithJsQrCanvas(img, img.width, img.height, null, 2400, c);
      }

      if (!rawData) {
        setImageError('No QR code found in that image.');
        return;
      }
      const parsed = decodeDropInput(rawData);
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
        ref={drag.sheetRef}
        onClick={(e) => e.stopPropagation()}
        style={{
          ...drag.panelStyle,
          backgroundColor: 'var(--ft-sheet-bg)',
          color: 'var(--ft-fg)',
          borderColor: 'var(--ft-line)',
        }}
        className={`liquid-sheet w-full max-w-lg border-t shadow-2xl flex flex-col overflow-hidden animate-ft-sheet-up ${
          drag.expanded ? 'rounded-none' : 'rounded-t-3xl'
        }`}
      >
        <SheetGrabber drag={drag} />

        {/* Header */}
        <div
          className="pt-5 pb-2 px-4 flex flex-col items-center touch-none select-none shrink-0"
        >
          <div className="w-full flex items-center justify-between">
            <div className="flex items-center gap-2">
              {cameraAvailable ? (
                <Camera className="w-4 h-4" style={{ color: 'var(--ft-accent)' }} />
              ) : (
                <ImagePlus className="w-4 h-4" style={{ color: 'var(--ft-accent)' }} />
              )}
              <h2 className="font-display text-2xl leading-none">Scan QR</h2>
            </div>
            <div className="flex items-center gap-1">
              {torchSupported && !cameraError && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void toggleTorch();
                  }}
                  aria-label={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
                  style={
                    torchOn
                      ? { backgroundColor: 'var(--ft-accent)', color: 'var(--ft-bg)' }
                      : { color: 'var(--ft-fg)' }
                  }
                  className="p-1.5 rounded-full hover:bg-black/10 transition"
                >
                  <Flashlight className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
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
        </div>

        {/* High-Resolution 1:1 Square Scanning Viewfinder */}
        <div className="px-4 pb-4 flex flex-col items-center gap-3">
          {cameraAvailable ? (
            <div className="w-full flex items-center justify-center">
              <div className="relative w-full max-w-[380px] aspect-square rounded-2xl overflow-hidden bg-[#141413] flex items-center justify-center shadow-inner">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                <canvas ref={canvasRef} className="hidden" />
                {!cameraError && (
                  <div className="absolute inset-5 sm:inset-7 pointer-events-none">
                    <div className="w-full h-full relative rounded-2xl border border-white/20">
                      {(
                        [
                          '-top-0.5 -left-0.5 border-t-4 border-l-4 rounded-tl-xl',
                          '-top-0.5 -right-0.5 border-t-4 border-r-4 rounded-tr-xl',
                          '-bottom-0.5 -left-0.5 border-b-4 border-l-4 rounded-bl-xl',
                          '-bottom-0.5 -right-0.5 border-b-4 border-r-4 rounded-br-xl',
                        ] as const
                      ).map((cls) => (
                        <span
                          key={cls}
                          style={{ borderColor: 'var(--ft-accent)' }}
                          className={`absolute w-8 h-8 ${cls}`}
                        />
                      ))}
                    </div>
                  </div>
                )}
                {scanHint && !cameraError && (
                  <p className="absolute bottom-3 inset-x-4 mx-auto w-fit px-3 py-1.5 rounded-full bg-black/75 text-white text-[11px] font-mono-tech text-center">
                    {scanHint}
                  </p>
                )}
                {cameraError && (
                  <p className="absolute inset-x-6 text-center text-xs text-white/85 font-mono-tech">
                    {cameraError}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div
              style={{
                backgroundColor: 'var(--ft-surface-raised)',
                borderColor: 'var(--ft-line)',
                color: 'var(--ft-fg-muted)',
              }}
              className="w-full aspect-square max-w-[360px] rounded-2xl border flex flex-col items-center justify-center gap-2 px-5 py-5 text-center"
            >
              <ImagePlus className="w-5 h-5" style={{ color: 'var(--ft-accent)' }} />
              <p className="text-xs leading-relaxed max-w-[230px]">
                Camera not available on this device. Upload a QR image instead.
              </p>
            </div>
          )}

          {/* Upload QR Image fallback */}
          <div className="w-full space-y-1.5 shrink-0 pb-[env(safe-area-inset-bottom)]">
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
                  if (file) void handleImageUpload(file);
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
