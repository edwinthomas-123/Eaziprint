import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  Camera, Upload, ArrowLeft, ArrowRight, RotateCcw, 
  Sparkles, Check, CheckCircle2, X, RefreshCw, 
  FileText, Shield, Layers, HelpCircle, AlertCircle, Minus, Plus
} from 'lucide-react';
import { PerspectiveCrop } from './PerspectiveCrop';
import { jsPDF } from 'jspdf';
import { PrintSettings, Shop, getShopColorCapabilities } from '../types';
import { detectDocumentQuadSync, preloadDocumentScanner, type Quad } from '../utils/documentScanner';
import { PrintSettingsGrid } from './PrintSettingsUI';

interface IDCardPrintWorkflowProps {
  shop?: Shop | null;
  onComplete: (file: File, previewUrl: string, settings: Partial<PrintSettings>) => void;
  onCancel: () => void;
}

export function IDCardPrintWorkflow({ shop = null, onComplete, onCancel }: IDCardPrintWorkflowProps) {
  // Steps: 'select_front' | 'crop_front' | 'select_back' | 'crop_back' | 'layout_preview'
  const [step, setStep] = useState<'select_front' | 'crop_front' | 'select_back' | 'crop_back' | 'layout_preview'>('select_front');
  
  // Images
  const [rawFrontImage, setRawFrontImage] = useState<string | null>(null);
  const [croppedFrontImage, setCroppedFrontImage] = useState<string | null>(null);
  const [frontFromCamera, setFrontFromCamera] = useState<boolean>(false);
  
  const [rawBackImage, setRawBackImage] = useState<string | null>(null);
  const [croppedBackImage, setCroppedBackImage] = useState<string | null>(null);
  const [backFromCamera, setBackFromCamera] = useState<boolean>(false);

  // Camera State
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraSide, setCameraSide] = useState<'front' | 'back'>('front');
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const viewfinderRef = useRef<HTMLDivElement>(null);
  const guideBoxRef = useRef<HTMLDivElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [liveEdgeDetected, setLiveEdgeDetected] = useState<boolean>(false);
  const [videoSize, setVideoSize] = useState<{ w: number; h: number } | null>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number } | null>(null);

  // Layout mode: 'stacked' (Front on top, Back below on top-left) or 'side-by-side' (Front and Back side by side on top-left)
  const [layoutMode, setLayoutMode] = useState<'stacked' | 'side-by-side'>('stacked');
  
  // Generated A4 sheet preview
  const [a4PreviewUrl, setA4PreviewUrl] = useState<string | null>(null);
  const [generatingA4, setGeneratingA4] = useState<boolean>(false);

  const colorCapabilities = useMemo(() => getShopColorCapabilities(shop), [shop]);
  const [colorMode, setColorMode] = useState<'Color' | 'Black & White'>(() =>
    getShopColorCapabilities(shop).supportsColor ? 'Color' : 'Black & White'
  );
  const [copies, setCopies] = useState<number>(1);
  const [sides, setSides] = useState<'Single' | 'Double'>('Single');
  const [orientation, setOrientation] = useState<'Portrait' | 'Landscape'>('Portrait');
  const [scaleOption, setScaleOption] = useState<'fit' | 'actual' | 'custom'>('fit');
  const [customScalePercent, setCustomScalePercent] = useState<number>(100);
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);

  useEffect(() => {
    if (colorMode === 'Color' && !colorCapabilities.supportsColor && colorCapabilities.supportsBw) {
      setColorMode('Black & White');
    } else if (colorMode === 'Black & White' && !colorCapabilities.supportsBw && colorCapabilities.supportsColor) {
      setColorMode('Color');
    }
  }, [colorMode, colorCapabilities.supportsBw, colorCapabilities.supportsColor]);

  // Start Camera
  const startCamera = async (side: 'front' | 'back') => {
    setCameraSide(side);
    setCameraError(null);
    setCameraActive(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        }
      });
      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
    } catch (err: any) {
      console.error("Camera error:", err);
      setCameraError(err.message || "Unable to access camera. Please check camera permissions or upload an image file instead.");
      setCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }
    setCameraActive(false);
    setVideoSize(null);
  };

  useEffect(() => {
    preloadDocumentScanner();
    return () => {
      stopCamera();
    };
  }, []);

  // Measure the available camera stage so the viewfinder matches video aspect ratio 1:1
  useEffect(() => {
    if (!cameraActive) return;
    const stageEl = stageRef.current;
    if (!stageEl) return;

    const measure = () => {
      const w = Math.floor(stageEl.clientWidth);
      const h = Math.floor(stageEl.clientHeight);
      if (w > 0 && h > 0) {
        setStageSize((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };

    measure();
    window.addEventListener('resize', measure);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(stageEl);
    }
    return () => {
      window.removeEventListener('resize', measure);
      ro?.disconnect();
    };
  }, [cameraActive]);

  // Exact fitted viewfinder dimensions matching videoWidth / videoHeight (zero object-cover crop)
  const fittedViewfinderStyle = useMemo<React.CSSProperties>(() => {
    const srcW = videoSize?.w || 3;
    const srcH = videoSize?.h || 4;
    if (!stageSize) {
      return { width: '100%', maxHeight: '100%', aspectRatio: `${srcW} / ${srcH}` };
    }
    const fitScale = Math.min(stageSize.w / srcW, stageSize.h / srcH);
    const vfW = Math.max(120, Math.floor(srcW * fitScale));
    const vfH = Math.max(120, Math.floor(srcH * fitScale));
    return { width: `${vfW}px`, height: `${vfH}px` };
  }, [videoSize, stageSize]);

  /**
   * Returns normalized [0..1] coordinates of the card guide box (plus margin)
   * relative to the exact displayed <video> element rect. Because the viewfinder
   * is locked 1:1 to videoWidth/videoHeight with zero object-cover cropping,
   * normalized coordinates map identically to both overlay CSS px and full canvas px.
   */
  const getNormalizedGuideRect = (
    videoEl: HTMLVideoElement,
    guideEl: HTMLElement,
    marginXRatio: number,
    marginYRatio: number
  ) => {
    const vidRect = videoEl.getBoundingClientRect();
    const gdRect = guideEl.getBoundingClientRect();
    if (vidRect.width <= 0 || vidRect.height <= 0 || gdRect.width <= 0 || gdRect.height <= 0) {
      return null;
    }

    const rawX0 = (gdRect.left - vidRect.left) / vidRect.width;
    const rawY0 = (gdRect.top - vidRect.top) / vidRect.height;
    const rawW = gdRect.width / vidRect.width;
    const rawH = gdRect.height / vidRect.height;

    const padX = rawW * marginXRatio;
    const padY = rawH * marginYRatio;

    const x0 = Math.max(0, Math.min(0.99, rawX0 - padX));
    const y0 = Math.max(0, Math.min(0.99, rawY0 - padY));
    const x1 = Math.max(x0 + 0.01, Math.min(1, rawX0 + rawW + padX));
    const y1 = Math.max(y0 + 0.01, Math.min(1, rawY0 + rawH + padY));

    return {
      x0,
      y0,
      w: x1 - x0,
      h: y1 - y0,
      viewW: vidRect.width,
      viewH: vidRect.height,
    };
  };

  // Throttled (~8 FPS) live ID card edge detection strictly inside the card guide area + small margin
  useEffect(() => {
    if (!cameraActive) {
      setLiveEdgeDetected(false);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let lastDetectTime = 0;
    let smoothedPts: Quad | null = null;
    const fullCanvas = document.createElement('canvas');
    const roiCanvas = document.createElement('canvas');

    const drawQuadOverlay = (
      ctx: CanvasRenderingContext2D,
      viewW: number,
      viewH: number,
      points: Quad,
      found: boolean
    ) => {
      ctx.clearRect(0, 0, viewW, viewH);
      if (!found) return;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(points[i].x, points[i].y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
      ctx.fill();
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.stroke();

      for (const pt of points) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#10b981';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
      ctx.restore();
    };

    const loop = (now: number) => {
      if (cancelled) return;
      const video = videoRef.current;
      const guideBox = guideBoxRef.current;
      const overlay = overlayCanvasRef.current;

      if (
        video &&
        guideBox &&
        overlay &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0 &&
        now - lastDetectTime >= 120
      ) {
        lastDetectTime = now;

        const normRoi = getNormalizedGuideRect(video, guideBox, 0.10, 0.16);
        if (normRoi) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const backingW = Math.max(1, Math.round(normRoi.viewW * dpr));
          const backingH = Math.max(1, Math.round(normRoi.viewH * dpr));
          if (overlay.width !== backingW || overlay.height !== backingH) {
            overlay.width = backingW;
            overlay.height = backingH;
          }

          const ctx = overlay.getContext('2d');
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

            // Step 1: Always draw the FULL <video> frame first (avoids Android YUV sx/sy crop offset bugs)
            const fullMax = 720;
            const fullScale = Math.min(1, fullMax / Math.max(video.videoWidth, video.videoHeight));
            const fw = Math.max(32, Math.round(video.videoWidth * fullScale));
            const fh = Math.max(32, Math.round(video.videoHeight * fullScale));
            if (fullCanvas.width !== fw || fullCanvas.height !== fh) {
              fullCanvas.width = fw;
              fullCanvas.height = fh;
            }
            const fullCtx = fullCanvas.getContext('2d', { willReadFrequently: true });
            if (fullCtx) {
              fullCtx.drawImage(video, 0, 0, fw, fh);

              // Step 2: Slice ONLY the card guide region + small margin from the 2D canvas
              const rx = Math.round(normRoi.x0 * fw);
              const ry = Math.round(normRoi.y0 * fh);
              const rw = Math.max(16, Math.min(fw - rx, Math.round(normRoi.w * fw)));
              const rh = Math.max(16, Math.min(fh - ry, Math.round(normRoi.h * fh)));
              if (roiCanvas.width !== rw || roiCanvas.height !== rh) {
                roiCanvas.width = rw;
                roiCanvas.height = rh;
              }
              const roiCtx = roiCanvas.getContext('2d', { willReadFrequently: true });
              if (roiCtx) {
                roiCtx.drawImage(fullCanvas, rx, ry, rw, rh, 0, 0, rw, rh);
                const res = detectDocumentQuadSync(roiCanvas, {
                  mode: 'idcard',
                  maxDetectDim: 560,
                  roiFocused: true,
                });

                if (res && res.found) {
                  // Map ROI canvas pixels straight to normalized video space -> exact overlay CSS px
                  const mapped = res.points.map((p) => ({
                    x: ((rx + p.x) / fw) * normRoi.viewW,
                    y: ((ry + p.y) / fh) * normRoi.viewH,
                  })) as Quad;

                  if (smoothedPts) {
                    const alpha = 0.5;
                    smoothedPts = mapped.map((pt, i) => ({
                      x: smoothedPts![i].x + (pt.x - smoothedPts![i].x) * alpha,
                      y: smoothedPts![i].y + (pt.y - smoothedPts![i].y) * alpha,
                    })) as Quad;
                  } else {
                    smoothedPts = mapped;
                  }

                  drawQuadOverlay(ctx, normRoi.viewW, normRoi.viewH, smoothedPts, true);
                  setLiveEdgeDetected((prev) => (prev ? prev : true));
                } else {
                  smoothedPts = null;
                  ctx.clearRect(0, 0, normRoi.viewW, normRoi.viewH);
                  setLiveEdgeDetected((prev) => (prev ? false : prev));
                }
              }
            }
          }
        }
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [cameraActive]);

  // Capture FULL frame onto a 2D canvas first, then slice the card guide area + generous margin
  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;

    const guideBox = guideBoxRef.current;
    const normCrop = guideBox ? getNormalizedGuideRect(video, guideBox, 0.14, 0.24) : null;

    // Step 1: Draw the FULL native video frame (guarantees zero Android YUV decoder crop bugs)
    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = video.videoWidth;
    fullCanvas.height = video.videoHeight;
    const fullCtx = fullCanvas.getContext('2d');
    if (!fullCtx) return;
    fullCtx.drawImage(video, 0, 0, fullCanvas.width, fullCanvas.height);

    // Step 2: Slice guide box + comfortable margin from the 2D canvas
    let dataUrl: string;
    if (normCrop) {
      const sx = Math.round(normCrop.x0 * fullCanvas.width);
      const sy = Math.round(normCrop.y0 * fullCanvas.height);
      const sw = Math.max(1, Math.min(fullCanvas.width - sx, Math.round(normCrop.w * fullCanvas.width)));
      const sh = Math.max(1, Math.min(fullCanvas.height - sy, Math.round(normCrop.h * fullCanvas.height)));

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = sw;
      cropCanvas.height = sh;
      const cropCtx = cropCanvas.getContext('2d');
      if (cropCtx) {
        cropCtx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
        dataUrl = cropCanvas.toDataURL('image/jpeg', 0.95);
      } else {
        dataUrl = fullCanvas.toDataURL('image/jpeg', 0.95);
      }
    } else {
      dataUrl = fullCanvas.toDataURL('image/jpeg', 0.95);
    }

    stopCamera();

    if (cameraSide === 'front') {
      setFrontFromCamera(true);
      setRawFrontImage(dataUrl);
      setStep('crop_front');
    } else {
      setBackFromCamera(true);
      setRawBackImage(dataUrl);
      setStep('crop_back');
    }
  };

  // Handle file picker selection (uses FULL image so user can adjust freely)
  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>, side: 'front' | 'back') => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (side === 'front') {
        setFrontFromCamera(false);
        setRawFrontImage(result);
        setStep('crop_front');
      } else {
        setBackFromCamera(false);
        setRawBackImage(result);
        setStep('crop_back');
      }
    };
    reader.readAsDataURL(file);
  };

  // When front crop completes
  const handleFrontCropComplete = (croppedDataUrl: string) => {
    setCroppedFrontImage(croppedDataUrl);
    setStep('select_back');
  };

  // When back crop completes
  const handleBackCropComplete = (croppedDataUrl: string) => {
    setCroppedBackImage(croppedDataUrl);
    buildA4Canvas(croppedFrontImage!, croppedDataUrl, layoutMode);
  };

  // Skip back side (single sided card)
  const handleSkipBack = () => {
    setCroppedBackImage(null);
    buildA4Canvas(croppedFrontImage!, null, layoutMode);
  };

  // Build high-resolution A4 Canvas with curved corners placed at top-left
  const buildA4Canvas = (frontImgSrc: string, backImgSrc: string | null, layout: 'stacked' | 'side-by-side') => {
    setGeneratingA4(true);
    setStep('layout_preview');

    const frontImg = new Image();
    frontImg.crossOrigin = 'anonymous';
    frontImg.src = frontImgSrc;

    frontImg.onerror = () => {
      console.error('Failed to load cropped front ID image for A4 layout');
      setGeneratingA4(false);
    };

    frontImg.onload = () => {
      const onAllImagesLoaded = (backImg: HTMLImageElement | null) => {
        // High resolution A4 sheet:
        // 210mm x 297mm. At 10 pixels per mm => 2100 x 2970 pixels
        const canvas = document.createElement('canvas');
        canvas.width = 2100;
        canvas.height = 2970;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setGeneratingA4(false);
          return;
        }

        // Clean white paper background
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Standard ID Card dimension: 85.6mm x 54.0mm => 856 x 540 pixels
        const cardW = 856;
        const cardH = 540;
        const cornerRadius = 32; // ~3.2mm curved corners for authentic card look!

        // Placement at top-left:
        // Margins: 150px from left (15mm), 160px from top (16mm)
        const marginLeft = 150;
        const marginTop = 160;

        // Helper to draw card with curved corners, subtle realistic border & cut-guide lines
        const drawCurvedCard = (img: HTMLImageElement, x: number, y: number, label: string) => {
          ctx.save();

          // 1. Draw dashed scissor cutting guide around card (2mm outside)
          ctx.save();
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 8]);
          ctx.strokeRect(x - 10, y - 10, cardW + 20, cardH + 20);
          ctx.restore();

          // Scissor cut tag
          ctx.save();
          ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
          ctx.fillStyle = '#64748b';
          ctx.fillText(`✂ Cut line (${label}) - 85.6mm × 54mm`, x, y - 18);
          ctx.restore();

          // 2. Subtle drop shadow for card depth feel
          ctx.shadowColor = 'rgba(0, 0, 0, 0.12)';
          ctx.shadowBlur = 12;
          ctx.shadowOffsetX = 2;
          ctx.shadowOffsetY = 4;

          // 3. Curved card clipping path
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(x, y, cardW, cardH, cornerRadius);
          } else {
            // Fallback for older browsers
            ctx.moveTo(x + cornerRadius, y);
            ctx.arcTo(x + cardW, y, x + cardW, y + cardH, cornerRadius);
            ctx.arcTo(x + cardW, y + cardH, x, y + cardH, cornerRadius);
            ctx.arcTo(x, y + cardH, x, y, cornerRadius);
            ctx.arcTo(x, y, x + cardW, y, cornerRadius);
            ctx.closePath();
          }
          ctx.fillStyle = '#ffffff';
          ctx.fill();

          // Clip to curved card
          ctx.clip();

          // Reset shadow so it doesn't blur image pixels
          ctx.shadowColor = 'transparent';

          // Draw the deskewed card image
          ctx.drawImage(img, x, y, cardW, cardH);

          // 4. Subtle inner border for plastic card edge
          ctx.restore();
          ctx.save();
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(x, y, cardW, cardH, cornerRadius);
          } else {
            ctx.rect(x, y, cardW, cardH);
          }
          ctx.stroke();
          ctx.restore();
        };

        // Render Front Side at top-left
        drawCurvedCard(frontImg, marginLeft, marginTop, 'Front Side');

        // Render Back Side (if present)
        if (backImg) {
          if (layout === 'stacked') {
            // Stacked on top-left: below front with 90px (~9mm) gap
            const backY = marginTop + cardH + 110;
            drawCurvedCard(backImg, marginLeft, backY, 'Back Side');
          } else {
            // Side-by-side on top-left: with 100px gap
            const backX = marginLeft + cardW + 110;
            // Check if fits horizontally (marginLeft + cardW*2 + 110 = 150 + 1712 + 110 = 1972 < 2100) -> Fits perfectly!
            drawCurvedCard(backImg, backX, marginTop, 'Back Side');
          }
        }

        // Print header metadata watermark at top right
        ctx.save();
        ctx.fillStyle = '#94a3b8';
        ctx.font = '18px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText('EaziPrints ID Card • Standard 1:1 Scale Print', canvas.width - 150, 80);
        ctx.fillText('A4 Paper (210 × 297 mm) • Fit to Page Enabled', canvas.width - 150, 108);
        ctx.restore();

        const previewData = canvas.toDataURL('image/jpeg', 0.95);
        setA4PreviewUrl(previewData);
        setGeneratingA4(false);
      };

      if (backImgSrc) {
        const backImg = new Image();
        backImg.crossOrigin = 'anonymous';
        backImg.src = backImgSrc;
        backImg.onload = () => onAllImagesLoaded(backImg);
        backImg.onerror = () => {
          console.error('Failed to load cropped back ID image for A4 layout');
          onAllImagesLoaded(null);
        };
      } else {
        onAllImagesLoaded(null);
      }
    };
  };

  // When user switches layout in preview
  const handleLayoutChange = (newLayout: 'stacked' | 'side-by-side') => {
    setLayoutMode(newLayout);
    if (croppedFrontImage) {
      buildA4Canvas(croppedFrontImage, croppedBackImage, newLayout);
    }
  };

  // Finalize and add to print queue
  const handleConfirmAndAdd = async () => {
    if (!a4PreviewUrl) return;

    try {
      // 1. Convert A4 canvas to PDF
      const doc = new jsPDF({
        orientation: 'p',
        unit: 'mm',
        format: 'a4',
        compress: true
      });

      doc.addImage(a4PreviewUrl, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      const pdfBlob = doc.output('blob');

      const fileName = `ID_Card_${croppedBackImage ? 'Front_Back' : 'Front'}_${Date.now().toString().slice(-4)}.pdf`;
      const file = new File([pdfBlob], fileName, { type: 'application/pdf' });

      const settings: Partial<PrintSettings> = {
        color: colorMode,
        orientation,
        paperSize: 'A4',
        paperType: 'Plain',
        sides,
        copies,
        pages: 'All',
        fitToPage: scaleOption !== 'actual',
        scaleOption,
        ...(scaleOption === 'custom' ? { customScalePercent } : {}),
        isIdCard: true,
        idCardLayout: layoutMode
      };

      onComplete(file, a4PreviewUrl, settings);
    } catch (err) {
      console.error("Error creating ID Card print document:", err);
      // Fallback to image file
      const res = await fetch(a4PreviewUrl);
      const blob = await res.blob();
      const file = new File([blob], `ID_Card_Print.jpg`, { type: 'image/jpeg' });
      onComplete(file, a4PreviewUrl, {
        color: colorMode,
        orientation,
        paperSize: 'A4',
        paperType: 'Plain',
        sides,
        copies,
        pages: 'All',
        fitToPage: scaleOption !== 'actual',
        scaleOption,
        ...(scaleOption === 'custom' ? { customScalePercent } : {}),
        isIdCard: true
      });
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden animate-fade-in">
      {/* Top Header */}
      <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-slate-900">ID Card Printing</h2>
          </div>
        </div>

        <button 
          onClick={onCancel}
          className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition"
          title="Cancel ID Card Print"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Wizard Progress Steps */}
      <div className="px-6 py-3 bg-white border-b border-slate-100 flex items-center justify-between overflow-x-auto text-xs">
        <div className="flex items-center gap-2">
          <span className={`w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] ${
            step === 'select_front' || step === 'crop_front'
              ? 'bg-indigo-600 text-white'
              : 'bg-emerald-100 text-emerald-700'
          }`}>
            {croppedFrontImage ? '✓' : '1'}
          </span>
          <span className={`font-semibold ${step === 'select_front' || step === 'crop_front' ? 'text-indigo-600' : 'text-slate-600'}`}>
            Front Side
          </span>
        </div>

        <div className="h-0.5 w-8 bg-slate-200"></div>

        <div className="flex items-center gap-2">
          <span className={`w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] ${
            step === 'select_back' || step === 'crop_back'
              ? 'bg-indigo-600 text-white'
              : croppedBackImage
              ? 'bg-emerald-100 text-emerald-700'
              : 'bg-slate-100 text-slate-400'
          }`}>
            {croppedBackImage ? '✓' : '2'}
          </span>
          <span className={`font-semibold ${step === 'select_back' || step === 'crop_back' ? 'text-indigo-600' : 'text-slate-600'}`}>
            Back Side
          </span>
        </div>

        <div className="h-0.5 w-8 bg-slate-200"></div>

        <div className="flex items-center gap-2">
          <span className={`w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] ${
            step === 'layout_preview'
              ? 'bg-indigo-600 text-white'
              : 'bg-slate-100 text-slate-400'
          }`}>
            3
          </span>
          <span className={`font-semibold ${step === 'layout_preview' ? 'text-indigo-600' : 'text-slate-400'}`}>
            A4 Placement & Print
          </span>
        </div>
      </div>

      <div className="p-6 md:p-8">
        {/* Camera Live Modal Overlay */}
        {cameraActive && (
          <div className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-between p-4 sm:p-6 backdrop-blur-sm">
            <div className="w-full max-w-xl flex items-center justify-between text-white">
              <div className="flex items-center gap-2">
                <Camera className="w-5 h-5 text-indigo-400" />
                <span className="font-bold text-sm">
                  Capturing {cameraSide === 'front' ? 'Front Side' : 'Back Side'} of Card
                </span>
              </div>
              <button 
                onClick={stopCamera}
                className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Camera Stage (fits native video 1:1 with zero object-cover cropping) */}
            <div
              ref={stageRef}
              className="flex-1 w-full min-h-0 my-2 flex items-center justify-center overflow-hidden"
            >
              <div
                ref={viewfinderRef}
                className="relative bg-black rounded-3xl overflow-hidden border border-white/20 shadow-2xl shrink-0"
                style={fittedViewfinderStyle}
              >
                <video 
                  ref={videoRef} 
                  autoPlay 
                  playsInline 
                  muted 
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    if (v.videoWidth > 0 && v.videoHeight > 0) {
                      setVideoSize({ w: v.videoWidth, h: v.videoHeight });
                    }
                  }}
                  onResize={(e) => {
                    const v = e.currentTarget;
                    if (v.videoWidth > 0 && v.videoHeight > 0) {
                      setVideoSize({ w: v.videoWidth, h: v.videoHeight });
                    }
                  }}
                  className="block w-full h-full object-fill"
                />
                <canvas
                  ref={overlayCanvasRef}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                />

                {/* Centered ISO ID-1 Card Bounding Frame Guide (85.6mm x 54mm ratio) */}
                <div className="absolute inset-0 flex items-center justify-center p-4 sm:p-6 pointer-events-none">
                  <div
                    ref={guideBoxRef}
                    className={`relative w-[86%] max-h-[78%] aspect-[85.6/54] border-2 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] flex flex-col justify-between p-3 transition-colors ${
                      liveEdgeDetected ? 'border-emerald-400/95' : 'border-indigo-400/80'
                    }`}
                  >
                    <div className="flex justify-between items-center text-[10px] font-bold text-indigo-200 tracking-wider uppercase">
                      <span className={liveEdgeDetected ? 'text-emerald-300' : ''}>
                        {liveEdgeDetected ? 'Card edges locked' : 'Align card edges'}
                      </span>
                      <span className={`text-white px-2 py-0.5 rounded-full ${liveEdgeDetected ? 'bg-emerald-600/90' : 'bg-indigo-600/80'}`}>
                        {cameraSide.toUpperCase()}
                      </span>
                    </div>
                    <div className="text-center text-[11px] font-medium text-white/85">
                      {liveEdgeDetected ? 'Hold steady and tap shutter' : 'Keep card inside this box'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Controls */}
            <div className="w-full max-w-xl flex items-center justify-center gap-6 py-4">
              <button 
                onClick={stopCamera}
                className="px-6 py-3 bg-white/20 text-white rounded-2xl font-bold text-sm hover:bg-white/30 transition"
              >
                Cancel
              </button>
              <button 
                onClick={capturePhoto}
                className="w-18 h-18 bg-white rounded-full p-1.5 shadow-xl hover:scale-105 active:scale-95 transition flex items-center justify-center"
              >
                <div className="w-full h-full rounded-full border-4 border-indigo-600 bg-white flex items-center justify-center">
                  <div className="w-8 h-8 rounded-full bg-indigo-600"></div>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* STEP 1: Select Front Side */}
        {step === 'select_front' && (
          <div className="max-w-xl mx-auto space-y-6 text-center py-4">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold mb-3">
                Step 1 of 2
              </span>
              <h3 className="text-xl font-bold text-slate-900 mb-1.5">
                Select Front Side of ID Card
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Take a photo with your camera or choose an image from your gallery.
              </p>
            </div>

            {cameraError && (
              <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-left text-xs text-rose-700 flex items-start gap-3">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Camera access notice</p>
                  <p className="mt-0.5">{cameraError}</p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Option 1: Live Camera */}
              <button
                type="button"
                onClick={() => startCamera('front')}
                className="p-6 rounded-2xl border-2 border-dashed border-indigo-300 hover:border-indigo-600 bg-indigo-50/50 hover:bg-indigo-50 flex flex-col items-center justify-center gap-3 transition group cursor-pointer shadow-xs"
              >
                <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                  <Camera className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">Take Photo</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">Capture with card frame guide</p>
                </div>
                <span className="text-xs font-semibold text-indigo-600 flex items-center gap-1">
                  Open Camera <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>

              {/* Option 2: Upload File / Gallery */}
              <label className="p-6 rounded-2xl border-2 border-dashed border-slate-300 hover:border-indigo-500 bg-slate-50/70 hover:bg-indigo-50/30 flex flex-col items-center justify-center gap-3 transition group cursor-pointer shadow-xs">
                <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center shadow-xs">
                  <Upload className="w-6 h-6 text-indigo-600" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">Choose Photo</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">JPG, PNG from your gallery</p>
                </div>
                <span className="text-xs font-semibold text-slate-700 group-hover:text-indigo-600 transition flex items-center gap-1">
                  Browse Gallery <ArrowRight className="w-3.5 h-3.5" />
                </span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handleFileInput(e, 'front')}
                />
              </label>
            </div>

            <div className="pt-2 flex items-center justify-center gap-6 text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-500" /> 4-Corner Manual Crop
              </span>
              <span className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-500" /> Exact Size 85.6 × 54 mm
              </span>
            </div>
          </div>
        )}

        {/* STEP 2: Perspective Crop Front */}
        {step === 'crop_front' && rawFrontImage && (
          <PerspectiveCrop
            imageSrc={rawFrontImage}
            cardSideTitle="Front Side"
            roiFocused={frontFromCamera}
            onImageChange={(rotatedUrl) => setRawFrontImage(rotatedUrl)}
            onComplete={handleFrontCropComplete}
            onCancel={() => setStep('select_front')}
          />
        )}

        {/* STEP 3: Select Back Side */}
        {step === 'select_back' && (
          <div className="max-w-2xl mx-auto space-y-8 text-center py-4">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold mb-3">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Front Side Saved
              </span>
              <h3 className="text-2xl font-black text-slate-900 mb-2">
                Now Select Back Side of ID Card
              </h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Does your card have a back side? Capture or upload it, or skip to print the front side only.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Option 1: Live Camera */}
              <button
                type="button"
                onClick={() => startCamera('back')}
                className="p-6 rounded-2xl border-2 border-dashed border-indigo-300 hover:border-indigo-600 bg-indigo-50/50 hover:bg-indigo-50 flex flex-col items-center justify-center gap-3 transition group cursor-pointer shadow-xs"
              >
                <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                  <Camera className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">Take Back Photo</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">Capture with card frame guide</p>
                </div>
                <span className="text-xs font-semibold text-indigo-600 flex items-center gap-1">
                  Open Camera <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>

              {/* Option 2: Upload File / Gallery */}
              <label className="p-6 rounded-2xl border-2 border-dashed border-slate-300 hover:border-indigo-500 bg-slate-50/70 hover:bg-indigo-50/30 flex flex-col items-center justify-center gap-3 transition group cursor-pointer shadow-xs">
                <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center shadow-xs">
                  <Upload className="w-6 h-6 text-indigo-600" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">Choose Back Photo</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">JPG, PNG from your gallery</p>
                </div>
                <span className="text-xs font-semibold text-slate-700 group-hover:text-indigo-600 transition flex items-center gap-1">
                  Browse Gallery <ArrowRight className="w-3.5 h-3.5" />
                </span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handleFileInput(e, 'back')}
                />
              </label>
            </div>

            {/* Skip Back Side Button */}
            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleSkipBack}
                className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm transition cursor-pointer"
              >
                Skip Back Side (Single-Sided Print)
              </button>

              <button
                type="button"
                onClick={() => setStep('crop_front')}
                className="w-full sm:w-auto px-6 py-3.5 text-slate-500 hover:text-slate-800 font-semibold text-xs transition"
              >
                Back to Front Side Adjustment
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: Perspective Crop Back */}
        {step === 'crop_back' && rawBackImage && (
          <PerspectiveCrop
            imageSrc={rawBackImage}
            cardSideTitle="Back Side"
            roiFocused={backFromCamera}
            onImageChange={(rotatedUrl) => setRawBackImage(rotatedUrl)}
            onComplete={handleBackCropComplete}
            onCancel={() => setStep('select_back')}
          />
        )}

        {/* STEP 5: Layout Preview & Big Curvy Print Settings */}
        {step === 'layout_preview' && (
          <div className="space-y-6 animate-fade-in">
            {/* Large A4 Sheet Preview */}
            <div className="flex justify-center">
              <div className="relative p-4 sm:p-6 bg-slate-100 border border-slate-200 rounded-3xl max-w-lg w-full flex flex-col items-center">
                <div
                  className={`relative w-full bg-white border border-slate-300 rounded-lg shadow-lg overflow-hidden p-3 ${
                    orientation === 'Landscape' ? 'aspect-[1.414/1]' : 'aspect-[1/1.414]'
                  }`}
                  style={{
                    filter: colorMode === 'Black & White' ? 'grayscale(100%)' : 'none',
                  }}
                >
                  {a4PreviewUrl ? (
                    <img
                      src={a4PreviewUrl}
                      alt="A4 ID Card Print Sheet"
                      className={
                        scaleOption === 'actual'
                          ? 'w-full h-full object-cover transition-transform duration-150'
                          : 'w-full h-full object-contain transition-transform duration-150'
                      }
                      style={
                        scaleOption === 'custom'
                          ? {
                              transform: `scale(${customScalePercent / 100})`,
                              transformOrigin: 'top left',
                            }
                          : undefined
                      }
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-sm text-slate-400">
                      Loading preview...
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Placement Switcher */}
            {croppedBackImage && (
              <div className="max-w-lg mx-auto">
                <div className="grid grid-cols-2 gap-2 p-1.5 bg-slate-100 rounded-3xl border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => handleLayoutChange('stacked')}
                    className={`min-h-[54px] px-4 py-2.5 rounded-2xl text-sm font-bold transition cursor-pointer ${
                      layoutMode === 'stacked'
                        ? 'bg-white text-slate-950 shadow-sm ring-2 ring-indigo-600'
                        : 'text-slate-600 hover:bg-white/60'
                    }`}
                  >
                    Stacked
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLayoutChange('side-by-side')}
                    className={`min-h-[54px] px-4 py-2.5 rounded-2xl text-sm font-bold transition cursor-pointer ${
                      layoutMode === 'side-by-side'
                        ? 'bg-white text-slate-950 shadow-sm ring-2 ring-indigo-600'
                        : 'text-slate-600 hover:bg-white/60'
                    }`}
                  >
                    Side-by-Side
                  </button>
                </div>
              </div>
            )}

            {/* Big Curvy 2x2 Print Settings Grid */}
            <div className="max-w-lg mx-auto">
              <PrintSettingsGrid
                color={colorMode}
                onColorChange={setColorMode}
                supportsBw={colorCapabilities.supportsBw}
                supportsColor={colorCapabilities.supportsColor}
                copies={copies}
                onCopiesStep={(delta) => setCopies((c) => Math.max(1, c + delta))}
                onCopiesInputChange={(val) => {
                  const clean = val.replace(/[^0-9]/g, '');
                  const parsed = parseInt(clean, 10);
                  if (!isNaN(parsed) && parsed >= 1) setCopies(parsed);
                }}
                sides={sides}
                onSidesChange={setSides}
                orientation={orientation}
                onOrientationChange={setOrientation}
                scaleMode={scaleOption}
                onScaleModeChange={(mode) => {
                  if (mode === 'fit') setScaleOption('fit');
                  else if (mode === 'actual' || mode === 'fill') setScaleOption('actual');
                  else setScaleOption('custom');
                }}
                customPercentLabel={`${customScalePercent}%`}
                expanded={showAdvanced}
                onToggleExpanded={() => setShowAdvanced((v) => !v)}
                extraAdvanced={
                  scaleOption === 'custom' ? (
                    <div className="p-3.5 bg-indigo-50/70 border border-indigo-200/80 rounded-3xl space-y-2.5">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <span className="text-xs font-bold text-indigo-950">Scale</span>
                        <span className="text-xs font-extrabold text-indigo-700 bg-white border border-indigo-200 px-2.5 py-0.5 rounded-full tabular-nums">
                          {customScalePercent}%
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCustomScalePercent((p) => Math.max(50, p - 10))
                          }
                          className="w-10 h-10 rounded-2xl bg-white border border-indigo-200 hover:bg-indigo-100 text-indigo-700 flex items-center justify-center transition cursor-pointer shrink-0"
                          aria-label="Decrease size"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="range"
                          min={50}
                          max={200}
                          step={5}
                          value={customScalePercent}
                          onChange={(e) => setCustomScalePercent(Number(e.target.value))}
                          className="flex-1 accent-indigo-600 cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setCustomScalePercent((p) => Math.min(200, p + 10))
                          }
                          className="w-10 h-10 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center transition cursor-pointer shrink-0"
                          aria-label="Increase size"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ) : undefined
                }
              />
            </div>

            {/* Action Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1 max-w-lg mx-auto">
              <button
                type="button"
                onClick={() => setStep('crop_front')}
                className="w-full sm:w-auto px-6 min-h-[54px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm transition cursor-pointer flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" /> Re-crop
              </button>

              <button
                type="button"
                onClick={handleConfirmAndAdd}
                disabled={generatingA4 || !a4PreviewUrl}
                className="w-full sm:flex-1 px-8 min-h-[54px] rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-base transition shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-5 h-5" />
                Add to Order
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
