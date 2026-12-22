import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Eraser,
  Eye,
  FlipHorizontal2,
  FlipVertical2,
  Grid,
  Hand,
  Image as ImageIcon,
  Layers,
  Loader2,
  Paintbrush,
  Palette,
  Redo2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Shirt,
  Sparkles,
  Undo2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  ATTIRE_CATALOG,
  ATTIRE_CATEGORIES,
  AttireCategory,
  AttireItem,
} from '../data/passportAttireCatalog';
import {
  BgRemovalOptions,
  SegmentationBundle,
  analyzeAndSegmentPortrait,
  applyMagicWandErase,
  buildCutoutCanvas,
  loadAndKeyPhotoGarment,
} from '../utils/passportBgRemover';
import {
  FACE_ENHANCE_PRESETS,
  FaceEnhancePreset,
  enhancePortraitCanvas,
} from '../utils/passportFaceEnhancer';

export type SheetPhotoPreset = 'indian' | 'indian_alt' | 'us' | 'stamp' | 'custom';

interface AIPassportImageMakerProps {
  onBack: () => void;
  onUseInGrid?: (imgUrl: string, sizePreset?: SheetPhotoPreset) => void;
  shopId?: string | null;
}

type StudioTab = 'background' | 'enhance' | 'dress';
type CanvasToolMode = 'move-photo' | 'move-dress' | 'erase' | 'restore' | 'wand';

interface SizePreset {
  id: string;
  sheetId: SheetPhotoPreset;
  label: string;
  shortLabel: string;
  widthMm: number;
  heightMm: number;
}

const SIZE_PRESETS: SizePreset[] = [
  { id: 'in-35x45', sheetId: 'indian', label: 'India / UK / EU (35 × 45 mm)', shortLabel: '35×45 mm', widthMm: 35, heightMm: 45 },
  { id: 'us-2x2', sheetId: 'us', label: 'US Visa / Passport (2 × 2 in)', shortLabel: '2×2 in', widthMm: 50.8, heightMm: 50.8 },
  { id: 'stamp-25x35', sheetId: 'stamp', label: 'PAN / Stamp (25 × 35 mm)', shortLabel: '25×35 mm', widthMm: 25, heightMm: 35 },
  { id: 'cn-33x48', sheetId: 'custom', label: 'Schengen / China (33 × 48 mm)', shortLabel: '33×48 mm', widthMm: 33, heightMm: 48 },
  { id: 'custom', sheetId: 'custom', label: 'Custom Size (mm)', shortLabel: 'Custom', widthMm: 35, heightMm: 45 },
];

const BG_SWATCHES: { name: string; value: string }[] = [
  { name: 'Pure White', value: '#FFFFFF' },
  { name: 'Soft White', value: '#F5F5F4' },
  { name: 'Studio Grey', value: '#E5E7EB' },
  { name: 'Sky Light', value: '#DBEAFE' },
  { name: 'Passport Blue', value: '#60A5FA' },
  { name: 'Studio Blue', value: '#2563EB' },
  { name: 'Deep Navy', value: '#1E3A8A' },
  { name: 'Mint Light', value: '#CCFBF1' },
  { name: 'Soft Cream', value: '#FEF3C7' },
  { name: 'Red ID', value: '#DC2626' },
  { name: 'Charcoal', value: '#334155' },
  { name: 'Transparent', value: 'transparent' },
];

interface PhotoTransform {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  flipH: boolean;
  flipV: boolean;
}

interface PhotoTone {
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  sharpness: number;
}

interface DressTransform {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  tiltX: number;
  flipH: boolean;
  opacity: number;
  shadow: number;
  hue: number;
  brightness: number;
  contrast: number;
  saturation: number;
}

const DEFAULT_PHOTO_TRANSFORM: PhotoTransform = {
  x: 0,
  y: 0,
  scale: 1,
  rotate: 0,
  flipH: false,
  flipV: false,
};

const DEFAULT_PHOTO_TONE: PhotoTone = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  warmth: 0,
  sharpness: 0,
};

const DEFAULT_BG_OPTS: BgRemovalOptions = {
  threshold: 0.48,
  feather: 1.5,
  edgeShift: 0,
  despill: 0.55,
};

function makeDefaultDressTransform(item: AttireItem | null): DressTransform {
  const fit = item?.defaultFit || { offsetX: 0, offsetY: 0.85, scale: 1.12, collarY: 0.22 };
  return {
    x: fit.offsetX,
    y: fit.offsetY,
    scale: fit.scale,
    rotate: 0,
    tiltX: 0,
    flipH: false,
    opacity: 1,
    shadow: 0.42,
    hue: item?.filterPreset?.hue ?? 0,
    brightness: Math.round((item?.filterPreset?.bright ?? 1) * 100),
    contrast: Math.round((item?.filterPreset?.contrast ?? 1) * 100),
    saturation: Math.round((item?.filterPreset?.sat ?? 1) * 100),
  };
}

function drawCheckerboard(ctx: CanvasRenderingContext2D, w: number, h: number, size = 16) {
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#e2e8f0';
  for (let y = 0; y < h; y += size) {
    for (let x = 0; x < w; x += size) {
      if (((x / size + y / size) | 0) % 2 === 0) {
        ctx.fillRect(x, y, size, size);
      }
    }
  }
}

export function AIPassportImageMaker({ onBack, onUseInGrid }: AIPassportImageMakerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const customDressInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const brushRafRef = useRef<number | null>(null);

  // Source image & segmentation
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [bundle, setBundle] = useState<SegmentationBundle | null>(null);
  const [cutoutCanvas, setCutoutCanvas] = useState<HTMLCanvasElement | null>(null);
  const [isRemovingBg, setIsRemovingBg] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [bgRemoved, setBgRemoved] = useState(true);
  const [bgOpts, setBgOpts] = useState<BgRemovalOptions>(DEFAULT_BG_OPTS);

  // Face enhance (100% client-side, cached offscreen)
  const [enhancePreset, setEnhancePreset] = useState<FaceEnhancePreset>('natural');
  const [enhanceStrength, setEnhanceStrength] = useState(75);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [enhancedCutoutCanvas, setEnhancedCutoutCanvas] = useState<HTMLCanvasElement | null>(null);
  const [enhancedRawCanvas, setEnhancedRawCanvas] = useState<HTMLCanvasElement | null>(null);

  // Manual touch-up brush delta mask
  const manualMaskRef = useRef<Float32Array | null>(null);
  const undoStackRef = useRef<Float32Array[]>([]);
  const redoStackRef = useRef<Float32Array[]>([]);
  const [brushVersion, setBrushVersion] = useState(0);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [brushSize, setBrushSize] = useState(28);
  const [brushHardness, setBrushHardness] = useState(0.7);
  const [wandTolerance, setWandTolerance] = useState(34);

  // Background style
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [studioVignette, setStudioVignette] = useState(false);

  // Passport size
  const [sizePresetId, setSizePresetId] = useState<string>('in-35x45');
  const [customWidthMm, setCustomWidthMm] = useState(35);
  const [customHeightMm, setCustomHeightMm] = useState(45);

  // Progressive disclosure toggles
  const [showBgAdvanced, setShowBgAdvanced] = useState(false);
  const [showEnhanceAdvanced, setShowEnhanceAdvanced] = useState(false);
  const [showDressAdvanced, setShowDressAdvanced] = useState(false);

  // Studio UI
  const [activeTab, setActiveTab] = useState<StudioTab>('background');
  const [toolMode, setToolMode] = useState<CanvasToolMode>('move-photo');
  const [showGuides, setShowGuides] = useState(true);
  const [showBefore, setShowBefore] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Portrait transform & tone
  const [photoTransform, setPhotoTransform] = useState<PhotoTransform>(DEFAULT_PHOTO_TRANSFORM);
  const [photoTone, setPhotoTone] = useState<PhotoTone>(DEFAULT_PHOTO_TONE);

  // Wardrobe / real studio photo dresses
  const [dressCategory, setDressCategory] = useState<AttireCategory>('all');
  const [selectedDressId, setSelectedDressId] = useState<string | null>(null);
  const [customDressCanvas, setCustomDressCanvas] = useState<HTMLCanvasElement | null>(null);
  const [customDressName, setCustomDressName] = useState<string | null>(null);
  const [dressTransform, setDressTransform] = useState<DressTransform>(
    makeDefaultDressTransform(null)
  );
  const [activeDressCanvas, setActiveDressCanvas] = useState<HTMLCanvasElement | null>(null);
  const [isLoadingDress, setIsLoadingDress] = useState(false);
  const garmentCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());

  // Pointer drag state on preview canvas
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origPhotoX: number;
    origPhotoY: number;
    origDressX: number;
    origDressY: number;
    lastMaskX: number;
    lastMaskY: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    origPhotoX: 0,
    origPhotoY: 0,
    origDressX: 0,
    origDressY: 0,
    lastMaskX: 0,
    lastMaskY: 0,
  });

  const activePreset = useMemo(
    () => SIZE_PRESETS.find((p) => p.id === sizePresetId) || SIZE_PRESETS[0],
    [sizePresetId]
  );

  const activeSize = useMemo(() => {
    if (activePreset.id === 'custom') {
      return {
        widthMm: Math.max(15, Math.min(200, customWidthMm || 35)),
        heightMm: Math.max(15, Math.min(200, customHeightMm || 45)),
      };
    }
    return { widthMm: activePreset.widthMm, heightMm: activePreset.heightMm };
  }, [activePreset, customWidthMm, customHeightMm]);

  const previewDims = useMemo(() => {
    const ratio = activeSize.widthMm / activeSize.heightMm;
    const maxH = 560;
    const maxW = 500;
    let h = maxH;
    let w = Math.round(h * ratio);
    if (w > maxW) {
      w = maxW;
      h = Math.round(w / ratio);
    }
    return { w: Math.max(200, w), h: Math.max(200, h) };
  }, [activeSize]);

  const selectedDressItem = useMemo(
    () => (selectedDressId ? ATTIRE_CATALOG.find((d) => d.id === selectedDressId) || null : null),
    [selectedDressId]
  );

  const filteredAttire = useMemo(() => {
    if (dressCategory === 'all') return ATTIRE_CATALOG;
    return ATTIRE_CATALOG.filter((item) => item.category.includes(dressCategory));
  }, [dressCategory]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      if (brushRafRef.current) cancelAnimationFrame(brushRafRef.current);
      if (sourceUrl && sourceUrl.startsWith('blob:')) {
        URL.revokeObjectURL(sourceUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Build cutout canvas whenever segmentation, edge options, or brush strokes update
  useEffect(() => {
    if (!bundle) {
      setCutoutCanvas(null);
      return;
    }
    const c = buildCutoutCanvas(bundle, bgOpts, manualMaskRef.current);
    setCutoutCanvas(c);
  }, [bundle, bgOpts, brushVersion]);

  // Run fast offline face enhancement (debounced cleanly so sliders stay smooth)
  useEffect(() => {
    if (!sourceImg && !cutoutCanvas) {
      setEnhancedCutoutCanvas(null);
      setEnhancedRawCanvas(null);
      return;
    }
    if (enhancePreset === 'off' || enhanceStrength <= 0) {
      setEnhancedCutoutCanvas(cutoutCanvas);
      setEnhancedRawCanvas(null);
      setIsEnhancing(false);
      return;
    }

    let cancelled = false;
    setIsEnhancing(true);
    const timer = window.setTimeout(() => {
      try {
        if (cutoutCanvas) {
          const out = enhancePortraitCanvas(cutoutCanvas, enhancePreset, enhanceStrength / 100);
          if (!cancelled) setEnhancedCutoutCanvas(out);
        } else {
          setEnhancedCutoutCanvas(null);
        }
        if (sourceImg && !bgRemoved) {
          const rawOut = enhancePortraitCanvas(sourceImg, enhancePreset, enhanceStrength / 100);
          if (!cancelled) setEnhancedRawCanvas(rawOut);
        } else {
          setEnhancedRawCanvas(null);
        }
      } catch {
        if (!cancelled) {
          setEnhancedCutoutCanvas(cutoutCanvas);
          setEnhancedRawCanvas(null);
        }
      } finally {
        if (!cancelled) setIsEnhancing(false);
      }
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cutoutCanvas, sourceImg, bgRemoved, enhancePreset, enhanceStrength]);

  // Load / key real studio garment photograph
  useEffect(() => {
    let cancelled = false;

    if (selectedDressId === 'custom-upload' && customDressCanvas) {
      setActiveDressCanvas(customDressCanvas);
      return;
    }
    if (!selectedDressItem) {
      setActiveDressCanvas(null);
      return;
    }

    const loadDress = async () => {
      setIsLoadingDress(true);
      try {
        const cacheKey = selectedDressItem.id;
        let keyed = garmentCacheRef.current.get(cacheKey);
        if (!keyed) {
          keyed = await loadAndKeyPhotoGarment(
            selectedDressItem.photoSrc,
            selectedDressItem.keyConfig
          );
          garmentCacheRef.current.set(cacheKey, keyed);
        }
        if (!cancelled) setActiveDressCanvas(keyed);
      } catch {
        if (!cancelled) toast.error('Could not load selected outfit. Please try another.');
      } finally {
        if (!cancelled) setIsLoadingDress(false);
      }
    };

    loadDress();
    return () => {
      cancelled = true;
    };
  }, [selectedDressId, selectedDressItem, customDressCanvas]);

  const runBgRemoval = useCallback(async (img: HTMLImageElement) => {
    setIsRemovingBg(true);
    setStatusMessage('Preparing portrait cutout…');
    try {
      const seg = await analyzeAndSegmentPortrait(img, (msg) => setStatusMessage(msg));
      setBundle(seg);
      manualMaskRef.current = new Float32Array(seg.width * seg.height);
      undoStackRef.current = [];
      redoStackRef.current = [];
      setCanUndo(false);
      setCanRedo(false);
      setBrushVersion((v) => v + 1);
      setBgRemoved(true);

      const { centerX, headTopY, chinY } = seg.metrics;
      const headSpan = Math.max(0.18, chinY - headTopY);
      const idealScale = Math.max(0.75, Math.min(2.2, 0.52 / headSpan));
      const headMidY = (headTopY + chinY) / 2;
      setPhotoTransform({
        x: Math.max(-0.4, Math.min(0.4, (0.5 - centerX) * 0.9)),
        y: Math.max(-0.4, Math.min(0.4, (0.43 - headMidY) * 0.9)),
        scale: Number(idealScale.toFixed(2)),
        rotate: 0,
        flipH: false,
        flipV: false,
      });

      if (seg.engine === 'chroma') {
        toast('Quick edge cutout applied. Use Erase or Restore if any spot needs touch-up.', {
          icon: 'ℹ️',
          duration: 4500,
        });
      }
    } catch {
      toast.error('Background removal could not start. Please try again.');
    } finally {
      setIsRemovingBg(false);
      setStatusMessage(null);
    }
  }, []);

  const loadPhotoFromUrl = useCallback(
    (url: string) => {
      const img = new Image();
      img.onload = () => {
        if (sourceUrl && sourceUrl.startsWith('blob:') && sourceUrl !== url) {
          URL.revokeObjectURL(sourceUrl);
        }
        setSourceUrl(url);
        setSourceImg(img);
        setBundle(null);
        setCutoutCanvas(null);
        setEnhancedCutoutCanvas(null);
        setEnhancedRawCanvas(null);
        setPhotoTransform(DEFAULT_PHOTO_TRANSFORM);
        setPhotoTone(DEFAULT_PHOTO_TONE);
        setSelectedDressId(null);
        setActiveDressCanvas(null);
        setShowBefore(false);
        setToolMode('move-photo');
        setActiveTab('background');
        void runBgRemoval(img);
      };
      img.onerror = () => {
        toast.error('Could not read that image. Please choose a JPG, PNG, or WebP photo.');
      };
      img.src = url;
    },
    [runBgRemoval, sourceUrl]
  );

  const handleFileChange = (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please upload an image file (JPG, PNG, or WebP).');
      return;
    }
    loadPhotoFromUrl(URL.createObjectURL(file));
  };

  const openCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setIsCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      toast.error('Camera permission denied or unavailable. Please upload a photo instead.');
    }
  };

  const captureCameraFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;
    const c = document.createElement('canvas');
    c.width = vw;
    c.height = vh;
    const ctx = c.getContext('2d')!;
    ctx.translate(vw, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, vw, vh);
    stopCamera();
    loadPhotoFromUrl(c.toDataURL('image/jpeg', 0.95));
  };

  const handleCustomDressUpload = (file?: File | null) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      const maxW = 900;
      const sc = Math.min(1, maxW / (img.naturalWidth || img.width));
      c.width = Math.round((img.naturalWidth || img.width) * sc);
      c.height = Math.round((img.naturalHeight || img.height) * sc);
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      setCustomDressCanvas(c);
      setCustomDressName(file.name.replace(/\.[^.]+$/, ''));
      setSelectedDressId('custom-upload');
      setDressTransform({
        x: 0,
        y: 0.85,
        scale: 1.08,
        rotate: 0,
        tiltX: 0,
        flipH: false,
        opacity: 1,
        shadow: 0.38,
        hue: 0,
        brightness: 100,
        contrast: 100,
        saturation: 100,
      });
      setToolMode('move-dress');
      toast.success('Custom dress loaded! Drag it directly on the photo to fit.');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast.error('Could not load that dress image.');
    };
    img.src = url;
  };

  const computeAutoFitDress = useCallback(
    (item: AttireItem | null, currentPhotoTransform: PhotoTransform) => {
      const base = makeDefaultDressTransform(item);
      if (!bundle) return base;

      const { centerX, chinY, shoulderWidth } = bundle.metrics;
      const imgAspect = bundle.width / bundle.height;
      const canvasAspect = previewDims.w / previewDims.h;

      const drawW = imgAspect > canvasAspect ? imgAspect / canvasAspect : 1;
      const drawH = imgAspect > canvasAspect ? 1 : canvasAspect / imgAspect;

      const subjCenterCanvasX =
        0.5 + currentPhotoTransform.x + (centerX - 0.5) * drawW * currentPhotoTransform.scale;
      const subjChinCanvasY =
        0.5 + currentPhotoTransform.y + (chinY - 0.5) * drawH * currentPhotoTransform.scale;
      const subjShoulderW = Math.max(
        0.65,
        Math.min(1.6, shoulderWidth * drawW * currentPhotoTransform.scale * 1.38)
      );

      const collarRatio = item?.defaultFit.collarY ?? 0.22;
      const effectiveScale = Math.max(0.88, Math.min(1.65, subjShoulderW));
      const dressCanvasH = (effectiveScale * previewDims.w) / (4 / 3) / previewDims.h;

      const desiredCollarCanvasY = Math.min(0.76, subjChinCanvasY + 0.045);
      const centerY = desiredCollarCanvasY + (0.5 - collarRatio) * dressCanvasH;

      return {
        ...base,
        x: Math.max(-0.4, Math.min(0.4, subjCenterCanvasX - 0.5)),
        y: Math.max(0.45, Math.min(1.15, centerY)),
        scale: Number(effectiveScale.toFixed(2)),
      };
    },
    [bundle, previewDims]
  );

  const selectDress = (item: AttireItem) => {
    setSelectedDressId(item.id);
    setDressTransform(computeAutoFitDress(item, photoTransform));
    if (toolMode === 'erase' || toolMode === 'restore' || toolMode === 'wand') {
      setToolMode('move-dress');
    }
  };

  const autoCenterPortrait = () => {
    if (!bundle) {
      setPhotoTransform(DEFAULT_PHOTO_TRANSFORM);
      return;
    }
    const { centerX, headTopY, chinY } = bundle.metrics;
    const headSpan = Math.max(0.18, chinY - headTopY);
    const idealScale = Math.max(0.75, Math.min(2.2, 0.52 / headSpan));
    const headMidY = (headTopY + chinY) / 2;
    setPhotoTransform({
      x: Math.max(-0.4, Math.min(0.4, (0.5 - centerX) * 0.9)),
      y: Math.max(-0.4, Math.min(0.4, (0.43 - headMidY) * 0.9)),
      scale: Number(idealScale.toFixed(2)),
      rotate: 0,
      flipH: photoTransform.flipH,
      flipV: photoTransform.flipV,
    });
    toast.success('Face centered cleanly!');
  };

  // Render final single passport photo onto any canvas
  const renderComposition = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      cw: number,
      ch: number,
      options: { includeGuides?: boolean; forExport?: boolean; forceOpaque?: boolean; showRawBefore?: boolean } = {}
    ) => {
      ctx.clearRect(0, 0, cw, ch);
      const useTransparent =
        !options.forceOpaque && !options.showRawBefore && bgColor === 'transparent';

      // 1. Background
      if (useTransparent) {
        if (!options.forExport) {
          drawCheckerboard(ctx, cw, ch, Math.max(12, Math.round(cw / 28)));
        }
      } else if (options.showRawBefore) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, cw, ch);
      } else {
        ctx.fillStyle = bgColor === 'transparent' ? '#FFFFFF' : bgColor;
        ctx.fillRect(0, 0, cw, ch);

        if (studioVignette) {
          const grad = ctx.createRadialGradient(
            cw * 0.5,
            ch * 0.36,
            cw * 0.08,
            cw * 0.5,
            ch * 0.5,
            Math.max(cw, ch) * 0.85
          );
          grad.addColorStop(0, 'rgba(255,255,255,0.28)');
          grad.addColorStop(0.55, 'rgba(255,255,255,0)');
          grad.addColorStop(1, 'rgba(15,23,42,0.2)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, cw, ch);
        }
      }

      const activeCutout = enhancePreset !== 'off' && enhancedCutoutCanvas ? enhancedCutoutCanvas : cutoutCanvas;
      const activeRaw = enhancePreset !== 'off' && enhancedRawCanvas ? enhancedRawCanvas : sourceImg;
      const portraitSource = options.showRawBefore
        ? sourceImg
        : bgRemoved && activeCutout
        ? activeCutout
        : activeRaw;

      const showDress = !options.showRawBefore && Boolean(selectedDressId && activeDressCanvas);

      const drawPortraitOn = (targetCtx: CanvasRenderingContext2D) => {
        if (!portraitSource) return;
        const sw =
          portraitSource instanceof HTMLImageElement
            ? portraitSource.naturalWidth || portraitSource.width
            : portraitSource.width;
        const sh =
          portraitSource instanceof HTMLImageElement
            ? portraitSource.naturalHeight || portraitSource.height
            : portraitSource.height;
        const sAspect = sw / sh;
        const cAspect = cw / ch;

        let baseW = cw;
        let baseH = ch;
        if (sAspect > cAspect) {
          baseH = ch;
          baseW = ch * sAspect;
        } else {
          baseW = cw;
          baseH = cw / sAspect;
        }

        targetCtx.save();
        if (options.showRawBefore) {
          targetCtx.translate(cw * 0.5, ch * 0.5);
          targetCtx.drawImage(portraitSource, -baseW / 2, -baseH / 2, baseW, baseH);
        } else {
          const filters = [
            `brightness(${photoTone.brightness}%)`,
            `contrast(${photoTone.contrast}%)`,
            `saturate(${photoTone.saturation}%)`,
          ];
          if (photoTone.warmth > 0) {
            filters.push(`sepia(${Math.round(photoTone.warmth * 0.8)}%)`);
          } else if (photoTone.warmth < 0) {
            filters.push(`hue-rotate(${Math.round(photoTone.warmth * 0.45)}deg)`);
          }
          if (photoTone.sharpness > 0) {
            filters.push(`contrast(${Math.round(100 + photoTone.sharpness * 0.16)}%)`);
          }
          targetCtx.filter = filters.join(' ');
          targetCtx.translate(cw * (0.5 + photoTransform.x), ch * (0.5 + photoTransform.y));
          targetCtx.rotate((photoTransform.rotate * Math.PI) / 180);
          targetCtx.scale(
            photoTransform.scale * (photoTransform.flipH ? -1 : 1),
            photoTransform.scale * (photoTransform.flipV ? -1 : 1)
          );
          targetCtx.drawImage(portraitSource, -baseW / 2, -baseH / 2, baseW, baseH);
        }
        targetCtx.restore();
      };

      const applyDressTransform = (targetCtx: CanvasRenderingContext2D) => {
        targetCtx.translate(cw * (0.5 + dressTransform.x), ch * dressTransform.y);
        targetCtx.rotate((dressTransform.rotate * Math.PI) / 180);
        const skewRad = (dressTransform.tiltX * Math.PI) / 180;
        targetCtx.transform(1, Math.tan(skewRad) * 0.15, Math.tan(skewRad) * 0.25, 1, 0, 0);
        targetCtx.scale(dressTransform.flipH ? -1 : 1, 1);
      };

      if (showDress && activeDressCanvas) {
        const dw = activeDressCanvas.width;
        const dh = activeDressCanvas.height;
        const targetW = cw * dressTransform.scale;
        const targetH = targetW * (dh / dw);

        // Clip natural collar shadow inside portrait silhouette only
        if (dressTransform.shadow > 0.02 && portraitSource) {
          const off = document.createElement('canvas');
          off.width = cw;
          off.height = ch;
          const octx = off.getContext('2d')!;
          drawPortraitOn(octx);

          octx.save();
          octx.globalCompositeOperation = 'source-atop';
          applyDressTransform(octx);
          octx.shadowColor = `rgba(15, 23, 42, ${Math.min(0.7, dressTransform.shadow * 0.72)})`;
          octx.shadowBlur = Math.max(8, cw * 0.032);
          octx.shadowOffsetY = -Math.max(2, ch * 0.005);
          octx.drawImage(activeDressCanvas, -targetW / 2, -targetH / 2, targetW, targetH);
          octx.restore();

          ctx.drawImage(off, 0, 0);
        } else {
          drawPortraitOn(ctx);
        }

        ctx.save();
        applyDressTransform(ctx);
        ctx.globalAlpha = dressTransform.opacity;
        ctx.filter = [
          `hue-rotate(${dressTransform.hue}deg)`,
          `brightness(${dressTransform.brightness}%)`,
          `contrast(${dressTransform.contrast}%)`,
          `saturate(${dressTransform.saturation}%)`,
        ].join(' ');
        ctx.drawImage(activeDressCanvas, -targetW / 2, -targetH / 2, targetW, targetH);
        ctx.restore();
      } else {
        drawPortraitOn(ctx);
      }

      // Optional biometric oval guide (preview only)
      if (options.includeGuides && !options.forExport && !options.showRawBefore) {
        ctx.save();
        const cx = cw * 0.5;
        const ovalCy = ch * 0.43;
        const ovalRx = cw * 0.27;
        const ovalRy = ch * 0.31;
        ctx.strokeStyle = 'rgba(79, 70, 229, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.ellipse(cx, ovalCy, ovalRx, ovalRy, 0, 0, Math.PI * 2);
        ctx.stroke();

        const eyeY = ovalCy - ovalRy * 0.14;
        ctx.strokeStyle = 'rgba(79, 70, 229, 0.34)';
        ctx.beginPath();
        ctx.moveTo(cw * 0.1, eyeY);
        ctx.lineTo(cw * 0.9, eyeY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    },
    [
      bgColor,
      studioVignette,
      enhancePreset,
      enhancedCutoutCanvas,
      enhancedRawCanvas,
      cutoutCanvas,
      sourceImg,
      bgRemoved,
      selectedDressId,
      activeDressCanvas,
      photoTone,
      photoTransform,
      dressTransform,
    ]
  );

  // Paint single passport preview canvas
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderComposition(ctx, previewDims.w, previewDims.h, {
      includeGuides: showGuides,
      showRawBefore: showBefore,
    });
  }, [renderComposition, previewDims, showGuides, showBefore]);

  // Pointer helpers for brush & drag
  const pointerToBundleCoords = (clientX: number, clientY: number) => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !bundle) return null;
    const rect = canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * previewDims.w;
    const py = ((clientY - rect.top) / rect.height) * previewDims.h;

    const cw = previewDims.w;
    const ch = previewDims.h;
    const sAspect = bundle.width / bundle.height;
    const cAspect = cw / ch;
    const baseW = sAspect > cAspect ? ch * sAspect : cw;
    const baseH = sAspect > cAspect ? ch : cw / sAspect;

    const dx = px - cw * (0.5 + photoTransform.x);
    const dy = py - ch * (0.5 + photoTransform.y);
    const rad = (-photoTransform.rotate * Math.PI) / 180;
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
    const sx = rx / (photoTransform.scale * (photoTransform.flipH ? -1 : 1));
    const sy = ry / (photoTransform.scale * (photoTransform.flipV ? -1 : 1));

    const normX = sx / baseW + 0.5;
    const normY = sy / baseH + 0.5;
    return { normX, normY, mx: normX * bundle.width, my: normY * bundle.height };
  };

  const paintBrushAt = (mx: number, my: number, isErase: boolean) => {
    const mask = manualMaskRef.current;
    if (!mask || !bundle) return;
    const { width: w, height: h } = bundle;
    const radius = Math.max(4, (brushSize / 100) * (Math.min(w, h) * 0.14));
    const rSq = radius * radius;
    const deltaSign = isErase ? -1 : 1;
    const x0 = Math.max(0, Math.floor(mx - radius));
    const x1 = Math.min(w - 1, Math.ceil(mx + radius));
    const y0 = Math.max(0, Math.floor(my - radius));
    const y1 = Math.min(h - 1, Math.ceil(my + radius));

    for (let y = y0; y <= y1; y++) {
      const dy = y - my;
      const row = y * w;
      for (let x = x0; x <= x1; x++) {
        const dx = x - mx;
        const dSq = dx * dx + dy * dy;
        if (dSq > rSq) continue;
        const distNorm = Math.sqrt(dSq) / radius;
        const falloff =
          distNorm <= brushHardness
            ? 1
            : Math.max(0, 1 - (distNorm - brushHardness) / Math.max(0.01, 1 - brushHardness));
        const idx = row + x;
        mask[idx] = mask[idx] * (1 - falloff) + deltaSign * falloff;
      }
    }
  };

  const scheduleBrushRefresh = () => {
    if (brushRafRef.current) return;
    brushRafRef.current = window.requestAnimationFrame(() => {
      brushRafRef.current = null;
      setBrushVersion((v) => v + 1);
    });
  };

  const pushUndoSnapshot = () => {
    const mask = manualMaskRef.current;
    if (!mask) return;
    undoStackRef.current.push(new Float32Array(mask));
    if (undoStackRef.current.length > 20) undoStackRef.current.shift();
    redoStackRef.current = [];
    setCanUndo(true);
    setCanRedo(false);
  };

  const handleUndo = () => {
    if (!undoStackRef.current.length || !manualMaskRef.current) return;
    redoStackRef.current.push(new Float32Array(manualMaskRef.current));
    manualMaskRef.current = undoStackRef.current.pop()!;
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(true);
    setBrushVersion((v) => v + 1);
  };

  const handleRedo = () => {
    if (!redoStackRef.current.length || !manualMaskRef.current) return;
    undoStackRef.current.push(new Float32Array(manualMaskRef.current));
    manualMaskRef.current = redoStackRef.current.pop()!;
    setCanUndo(true);
    setCanRedo(redoStackRef.current.length > 0);
    setBrushVersion((v) => v + 1);
  };

  const handleClearBrush = () => {
    if (!bundle) return;
    pushUndoSnapshot();
    manualMaskRef.current = new Float32Array(bundle.width * bundle.height);
    setBrushVersion((v) => v + 1);
    toast.success('Brush edits cleared.');
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!sourceImg || showBefore) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (toolMode === 'wand') {
      if (!bundle || !manualMaskRef.current) return;
      const pt = pointerToBundleCoords(e.clientX, e.clientY);
      if (!pt || pt.normX < 0 || pt.normX > 1 || pt.normY < 0 || pt.normY > 1) return;
      pushUndoSnapshot();
      const count = applyMagicWandErase(bundle, manualMaskRef.current, pt.normX, pt.normY, wandTolerance);
      setBrushVersion((v) => v + 1);
      if (count > 0) toast.success('Background pocket erased!', { duration: 1400 });
      return;
    }

    if (toolMode === 'erase' || toolMode === 'restore') {
      const pt = pointerToBundleCoords(e.clientX, e.clientY);
      if (!pt) return;
      pushUndoSnapshot();
      paintBrushAt(pt.mx, pt.my, toolMode === 'erase');
      scheduleBrushRefresh();
      dragStateRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origPhotoX: photoTransform.x,
        origPhotoY: photoTransform.y,
        origDressX: dressTransform.x,
        origDressY: dressTransform.y,
        lastMaskX: pt.mx,
        lastMaskY: pt.my,
      };
      return;
    }

    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origPhotoX: photoTransform.x,
      origPhotoY: photoTransform.y,
      origDressX: dressTransform.x,
      origDressY: dressTransform.y,
      lastMaskX: 0,
      lastMaskY: 0,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();

    if (toolMode === 'move-photo') {
      const dx = (e.clientX - st.startX) / rect.width;
      const dy = (e.clientY - st.startY) / rect.height;
      setPhotoTransform((prev) => ({
        ...prev,
        x: Math.max(-0.6, Math.min(0.6, st.origPhotoX + dx)),
        y: Math.max(-0.6, Math.min(0.6, st.origPhotoY + dy)),
      }));
    } else if (toolMode === 'move-dress' && selectedDressId) {
      const dx = (e.clientX - st.startX) / rect.width;
      const dy = (e.clientY - st.startY) / rect.height;
      setDressTransform((prev) => ({
        ...prev,
        x: Math.max(-0.6, Math.min(0.6, st.origDressX + dx)),
        y: Math.max(0.25, Math.min(1.25, st.origDressY + dy)),
      }));
    } else if (toolMode === 'erase' || toolMode === 'restore') {
      const pt = pointerToBundleCoords(e.clientX, e.clientY);
      if (!pt) return;
      const steps = Math.max(1, Math.ceil(Math.hypot(pt.mx - st.lastMaskX, pt.my - st.lastMaskY) / 8));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        paintBrushAt(st.lastMaskX + (pt.mx - st.lastMaskX) * t, st.lastMaskY + (pt.my - st.lastMaskY) * t, toolMode === 'erase');
      }
      st.lastMaskX = pt.mx;
      st.lastMaskY = pt.my;
      scheduleBrushRefresh();
    }
  };

  const handleCanvasPointerUp = () => {
    dragStateRef.current.active = false;
  };

  // Export single photo at crisp 600 DPI
  const exportSingleDataUrl = (format: 'jpeg' | 'png', forceOpaque = false): string | null => {
    if (!sourceImg) return null;
    const dpi = 600;
    const pxW = Math.max(413, Math.round((activeSize.widthMm / 25.4) * dpi));
    const pxH = Math.max(531, Math.round((activeSize.heightMm / 25.4) * dpi));
    const out = document.createElement('canvas');
    out.width = pxW;
    out.height = pxH;
    const ctx = out.getContext('2d')!;
    renderComposition(ctx, pxW, pxH, { forExport: true, forceOpaque: forceOpaque || format === 'jpeg' });
    return format === 'png' ? out.toDataURL('image/png') : out.toDataURL('image/jpeg', 0.96);
  };

  const handleDownloadSingle = (format: 'jpeg' | 'png') => {
    setIsExporting(true);
    try {
      const url = exportSingleDataUrl(format, format === 'jpeg');
      if (!url) return;
      const a = document.createElement('a');
      a.href = url;
      a.download = `ai-passport-${activeSize.widthMm}x${activeSize.heightMm}mm.${format === 'jpeg' ? 'jpg' : 'png'}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast.success(`${format.toUpperCase()} downloaded!`);
    } finally {
      setIsExporting(false);
    }
  };

  // Hand off edited photo directly to the existing Passport Photo Sheet tool!
  const handleSendToExistingGrid = () => {
    if (!onUseInGrid) {
      handleDownloadSingle('jpeg');
      return;
    }
    setIsExporting(true);
    try {
      const url = exportSingleDataUrl('jpeg', true);
      if (!url) return;
      onUseInGrid(url, activePreset.sheetId);
      toast.success('Photo added directly to Passport Photo Sheet!');
    } finally {
      setIsExporting(false);
    }
  };

  const cursorClass =
    toolMode === 'erase' || toolMode === 'restore'
      ? 'cursor-crosshair'
      : toolMode === 'wand'
      ? 'cursor-cell'
      : 'cursor-grab active:cursor-grabbing';

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleFileChange(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={customDressInputRef}
        type="file"
        accept="image/png,image/webp,image/jpeg"
        className="hidden"
        onChange={(e) => {
          handleCustomDressUpload(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Clean Header Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-9 h-9 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-700 transition cursor-pointer shrink-0"
            aria-label="Back to tools"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
              AI Passport Studio
            </h1>
            <p className="text-xs text-slate-500 truncate">
              Free forever · Background remove, Face Enhance &amp; 34 real studio dresses
            </p>
          </div>
        </div>

        {sourceImg && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              New Photo
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleDownloadSingle('png')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-xl transition cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Single PNG
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleDownloadSingle('jpeg')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-xl transition cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Single JPG
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={handleSendToExistingGrid}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition cursor-pointer disabled:opacity-50"
            >
              <Grid className="w-3.5 h-3.5" />
              Add to Grid
            </button>
          </div>
        )}
      </div>

      {/* Live Camera Modal */}
      {isCameraOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Capture Passport Photo</h2>
              <button
                type="button"
                onClick={stopCamera}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative bg-slate-900 aspect-[3/4] overflow-hidden">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="w-full h-full object-cover -scale-x-100"
              />
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="w-[56%] h-[62%] -translate-y-6 rounded-full border-2 border-dashed border-white/85 shadow-[0_0_0_9999px_rgba(15,23,42,0.38)]" />
              </div>
              <p className="absolute bottom-3 left-0 right-0 text-center text-xs font-medium text-white/95 drop-shadow">
                Face forward inside the oval with even light
              </p>
            </div>
            <div className="p-4 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={stopCamera}
                className="px-4 py-2.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={captureCameraFrame}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Capture
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ENTRY STATE */}
      {!sourceImg ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingOver(true);
            }}
            onDragLeave={() => setIsDraggingOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingOver(false);
              handleFileChange(e.dataTransfer.files?.[0]);
            }}
            className={`lg:col-span-7 bg-white border-2 border-dashed rounded-3xl p-8 sm:p-10 flex flex-col items-center justify-center text-center transition ${
              isDraggingOver
                ? 'border-indigo-500 bg-indigo-50/40'
                : 'border-slate-300 hover:border-indigo-400'
            }`}
          >
            <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4">
              <Camera className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Upload your photo to get started
            </h2>
            <p className="text-sm text-slate-500 mt-1.5 max-w-md leading-relaxed">
              Removes the background, enhances your face, fits real studio suits, shirts, sarees &amp; kurtis, and sends straight to your Passport Photo Sheet grid.
            </p>

            <div className="mt-5 flex flex-wrap justify-center gap-1.5">
              {SIZE_PRESETS.filter((p) => p.id !== 'custom').map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSizePresetId(preset.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    sizePresetId === preset.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl transition cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Choose Photo
              </button>
              <button
                type="button"
                onClick={openCamera}
                className="inline-flex items-center gap-2 px-5 py-3 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Use Camera
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mt-4">
              3 easy steps: Background → Enhance Face → Real Dress → Send to Grid
            </p>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-3xl p-6 flex flex-col justify-between gap-5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                34 real studio dresses included free
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-slate-600">
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong className="text-slate-900">1-Click Background Remove</strong> + any solid color or transparent PNG.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong className="text-slate-900">Free Face Enhance</strong> — clears noise, brightens shadows &amp; sharpens eyes.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong className="text-slate-900">Real studio photos only</strong> — suits, shirts, women blazers, silk sarees, kurtis, Nehru jackets, doctor coat &amp; school uniform.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong className="text-slate-900">Direct to existing Grid</strong> — opens your finished photo right inside Passport Photo Sheet.</span>
                </li>
              </ul>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                'navy-suit-wine',
                'saree-maroon-gold',
                'doctor-lab-coat',
                'black-suit-charcoal',
                'kurti-royal-teal',
                'school-uniform-tie',
              ].map((id) => {
                const item = ATTIRE_CATALOG.find((a) => a.id === id);
                if (!item) return null;
                return (
                  <div
                    key={id}
                    className="rounded-xl border border-slate-200 bg-slate-50 aspect-[4/3] overflow-hidden p-1"
                  >
                    <img src={item.photoSrc} alt={item.name} className="w-full h-full object-contain" />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* ACTIVE WORKSPACE */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT: Live Passport Photo Canvas */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'move-photo', label: 'Move', icon: Hand },
                    { id: 'move-dress', label: 'Dress', icon: Shirt, disabled: !selectedDressId },
                    { id: 'erase', label: 'Erase', icon: Eraser },
                    { id: 'restore', label: 'Restore', icon: Paintbrush },
                    { id: 'wand', label: 'Wand', icon: Wand2 },
                  ] as const
                ).map((m) => {
                  const Icon = m.icon;
                  const active = toolMode === m.id;
                  const disabled = 'disabled' in m && m.disabled;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => setToolMode(m.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {m.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={handleUndo}
                  title="Undo"
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={handleRedo}
                  title="Redo"
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowGuides((g) => !g)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    showGuides
                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                      : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Guide
                </button>
                <button
                  type="button"
                  onMouseDown={() => setShowBefore(true)}
                  onMouseUp={() => setShowBefore(false)}
                  onMouseLeave={() => setShowBefore(false)}
                  onTouchStart={() => setShowBefore(true)}
                  onTouchEnd={() => setShowBefore(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer select-none"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Compare
                </button>
              </div>
            </div>

            <div className="relative bg-slate-100 rounded-2xl p-4 sm:p-6 flex items-center justify-center min-h-[420px] sm:min-h-[500px] overflow-hidden">
              <div className="relative shadow-xl rounded-md overflow-hidden border border-slate-300 max-w-full">
                <canvas
                  ref={previewCanvasRef}
                  width={previewDims.w}
                  height={previewDims.h}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={handleCanvasPointerUp}
                  className={`block max-w-full max-h-[540px] w-auto h-auto touch-none ${cursorClass}`}
                />

                {isRemovingBg && (
                  <div className="absolute inset-0 bg-white/85 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 p-6 text-center">
                    <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
                    <p className="text-sm font-semibold text-slate-900">
                      {statusMessage || 'Removing background…'}
                    </p>
                  </div>
                )}

                {(isLoadingDress || isEnhancing) && !isRemovingBg && (
                  <div className="absolute top-3 right-3 bg-white/95 border border-slate-200 rounded-lg px-2.5 py-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 shadow-sm">
                    <Loader2 className="w-3.5 h-3.5 text-indigo-600 animate-spin" />
                    {isEnhancing ? 'Enhancing face…' : 'Fitting dress…'}
                  </div>
                )}

                {showBefore && (
                  <div className="absolute top-3 left-3 bg-slate-900/90 text-white text-[11px] font-semibold px-2.5 py-1 rounded-md">
                    Original Photo
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
              <span>
                {toolMode === 'move-photo' && 'Tip: Drag photo to position your face inside the oval.'}
                {toolMode === 'move-dress' && 'Tip: Drag the dress collar right under your chin.'}
                {toolMode === 'erase' && 'Paint over leftover background spots to erase them.'}
                {toolMode === 'restore' && 'Paint over missing hair, ears, or glasses to bring them back.'}
                {toolMode === 'wand' && 'Tap any background gap to erase matching color instantly.'}
              </span>
              <span className="font-semibold text-slate-700 tabular-nums shrink-0">
                {activeSize.widthMm} × {activeSize.heightMm} mm · 600 DPI
              </span>
            </div>
          </div>

          {/* RIGHT: Simple 3-Step Controls */}
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-3xl overflow-hidden flex flex-col">
            <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50">
              {(
                [
                  { id: 'background', label: '1. Background', icon: Palette },
                  { id: 'enhance', label: '2. Enhance', icon: Sparkles },
                  { id: 'dress', label: '3. Dress (34)', icon: Shirt },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`py-3 px-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer border-b-2 ${
                      active
                        ? 'bg-white text-indigo-700 border-indigo-600'
                        : 'text-slate-600 border-transparent hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 sm:p-5 space-y-5 max-h-[680px] overflow-y-auto">
              {/* STEP 1: BACKGROUND */}
              {activeTab === 'background' && (
                <>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setBgRemoved((v) => !v)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                        bgRemoved ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {bgRemoved ? 'Background Removed' : 'Remove Background'}
                    </button>
                    <button
                      type="button"
                      disabled={isRemovingBg}
                      onClick={() => sourceImg && void runBgRemoval(sourceImg)}
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRemovingBg ? 'animate-spin' : ''}`} />
                      Re-cut
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">Pick Background Color</span>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={studioVignette}
                          onChange={(e) => setStudioVignette(e.target.checked)}
                          className="accent-indigo-600 rounded"
                        />
                        Soft studio glow
                      </label>
                    </div>

                    <div className="grid grid-cols-6 gap-2">
                      {BG_SWATCHES.map((swatch) => {
                        const selected = bgColor.toLowerCase() === swatch.value.toLowerCase();
                        return (
                          <button
                            key={swatch.value}
                            type="button"
                            title={swatch.name}
                            onClick={() => setBgColor(swatch.value)}
                            className={`h-9 rounded-xl border transition cursor-pointer ${
                              selected ? 'border-indigo-600 ring-2 ring-indigo-200 scale-105' : 'border-slate-300 hover:border-slate-400'
                            }`}
                            style={
                              swatch.value === 'transparent'
                                ? {
                                    backgroundImage:
                                      'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
                                    backgroundSize: '10px 10px',
                                    backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0',
                                  }
                                : { backgroundColor: swatch.value }
                            }
                          >
                            {selected && (
                              <Check
                                className={`w-4 h-4 mx-auto ${
                                  ['#FFFFFF', '#F5F5F4', '#E5E7EB', '#DBEAFE', '#CCFBF1', '#FEF3C7', 'transparent'].includes(swatch.value)
                                    ? 'text-slate-900'
                                    : 'text-white'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                      <input
                        type="color"
                        value={bgColor === 'transparent' ? '#2563EB' : bgColor}
                        onChange={(e) => setBgColor(e.target.value.toUpperCase())}
                        className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                        aria-label="Custom background color"
                      />
                      <input
                        type="text"
                        value={bgColor === 'transparent' ? 'TRANSPARENT' : bgColor.toUpperCase()}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          if (/^#[0-9a-fA-F]{6}$/.test(val)) setBgColor(val.toUpperCase());
                        }}
                        className="w-full text-xs font-mono font-semibold text-slate-800 bg-transparent outline-none"
                      />
                      <span className="text-[11px] text-slate-400 shrink-0">Custom</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setToolMode('erase')}
                      className={`inline-flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        toolMode === 'erase' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <Eraser className="w-3.5 h-3.5" />
                      Erase
                    </button>
                    <button
                      type="button"
                      onClick={() => setToolMode('restore')}
                      className={`inline-flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        toolMode === 'restore' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <Paintbrush className="w-3.5 h-3.5" />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => setToolMode('wand')}
                      className={`inline-flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        toolMode === 'wand' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      Wand
                    </button>
                  </div>

                  <div className="border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => setShowBgAdvanced((s) => !s)}
                      className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <span>Fine-tune edges &amp; brush</span>
                      {showBgAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                    {showBgAdvanced && (
                      <div className="mt-3 space-y-3">
                        <SliderControl label="Sensitivity" value={Math.round(bgOpts.threshold * 100)} min={15} max={85} unit="%" onChange={(v) => setBgOpts((p) => ({ ...p, threshold: v / 100 }))} />
                        <SliderControl label="Edge Softness" value={bgOpts.feather} min={0} max={8} step={0.5} unit="px" onChange={(v) => setBgOpts((p) => ({ ...p, feather: v }))} />
                        <SliderControl label="Shrink / Expand" value={bgOpts.edgeShift} min={-5} max={5} unit="px" onChange={(v) => setBgOpts((p) => ({ ...p, edgeShift: v }))} />
                        <SliderControl label="Halo Removal" value={Math.round(bgOpts.despill * 100)} min={0} max={100} unit="%" onChange={(v) => setBgOpts((p) => ({ ...p, despill: v / 100 }))} />
                        <SliderControl label="Brush Size" value={brushSize} min={6} max={100} unit="" onChange={setBrushSize} />
                        <SliderControl label="Brush Softness" value={Math.round(brushHardness * 100)} min={10} max={100} unit="%" onChange={(v) => setBrushHardness(v / 100)} />
                        <SliderControl label="Wand Tolerance" value={wandTolerance} min={10} max={85} unit="" onChange={setWandTolerance} />
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setBgOpts(DEFAULT_BG_OPTS)} className="flex-1 py-1.5 rounded-lg bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer">
                            Reset edges
                          </button>
                          <button type="button" onClick={handleClearBrush} className="flex-1 py-1.5 rounded-lg bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer">
                            Clear brush
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('enhance')}
                    className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Next: Enhance Face &amp; Angle →
                  </button>
                </>
              )}

              {/* STEP 2: FACE ENHANCE, ANGLE & SIZE */}
              {activeTab === 'enhance' && (
                <>
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">Enhance Face (Free)</span>
                      <span className="text-[11px] text-emerald-700 font-semibold">Auto clear &amp; bright</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(['off', 'natural', 'studio', 'hd'] as FaceEnhancePreset[]).map((id) => {
                        const preset = FACE_ENHANCE_PRESETS[id];
                        const active = enhancePreset === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setEnhancePreset(id)}
                            className={`text-left p-2.5 rounded-xl border transition cursor-pointer ${
                              active
                                ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-200'
                                : 'border-slate-200 hover:border-slate-300 bg-white'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-slate-900">{preset.label}</span>
                              {active && <Check className="w-3.5 h-3.5 text-indigo-600" />}
                            </div>
                            <span className="text-[10px] text-slate-500 block mt-0.5">{preset.desc}</span>
                          </button>
                        );
                      })}
                    </div>

                    {enhancePreset !== 'off' && (
                      <div className="pt-1">
                        <SliderControl
                          label="Enhance Strength"
                          value={enhanceStrength}
                          min={15}
                          max={100}
                          unit="%"
                          onChange={setEnhanceStrength}
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-slate-100">
                    <label className="text-xs font-bold text-slate-800 block">Passport Size</label>
                    <select
                      value={sizePresetId}
                      onChange={(e) => setSizePresetId(e.target.value)}
                      className="w-full px-3 py-2.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-indigo-400"
                    >
                      {SIZE_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    {sizePresetId === 'custom' && (
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          min={15}
                          max={200}
                          value={customWidthMm}
                          onChange={(e) => setCustomWidthMm(Number(e.target.value))}
                          placeholder="Width mm"
                          className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl"
                        />
                        <input
                          type="number"
                          min={15}
                          max={200}
                          value={customHeightMm}
                          onChange={(e) => setCustomHeightMm(Number(e.target.value))}
                          placeholder="Height mm"
                          className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-4 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={autoCenterPortrait}
                        className="col-span-2 py-2 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 cursor-pointer"
                      >
                        Auto-Center Face
                      </button>
                      <button
                        type="button"
                        onClick={() => setPhotoTransform((p) => ({ ...p, rotate: p.rotate - 90 }))}
                        title="Rotate left"
                        className="py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPhotoTransform((p) => ({ ...p, rotate: p.rotate + 90 }))}
                        title="Rotate right"
                        className="py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center cursor-pointer"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <SliderControl
                      label="Straighten Angle"
                      value={Math.round(((photoTransform.rotate + 180) % 360) - 180)}
                      min={-45}
                      max={45}
                      unit="°"
                      onChange={(v) => setPhotoTransform((p) => ({ ...p, rotate: v }))}
                    />
                    <SliderControl
                      label="Zoom"
                      value={Math.round(photoTransform.scale * 100)}
                      min={50}
                      max={250}
                      unit="%"
                      onChange={(v) => setPhotoTransform((p) => ({ ...p, scale: v / 100 }))}
                    />
                  </div>

                  <div className="border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => setShowEnhanceAdvanced((s) => !s)}
                      className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <span>More lighting &amp; flip controls</span>
                      {showEnhanceAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                    {showEnhanceAdvanced && (
                      <div className="mt-3 space-y-3">
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPhotoTransform((p) => ({ ...p, flipH: !p.flipH }))}
                            className="py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <FlipHorizontal2 className="w-3.5 h-3.5" /> Flip H
                          </button>
                          <button
                            type="button"
                            onClick={() => setPhotoTransform((p) => ({ ...p, flipV: !p.flipV }))}
                            className="py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <FlipVertical2 className="w-3.5 h-3.5" /> Flip V
                          </button>
                        </div>
                        <SliderControl label="Brightness" value={photoTone.brightness} min={50} max={150} unit="%" onChange={(v) => setPhotoTone((p) => ({ ...p, brightness: v }))} />
                        <SliderControl label="Contrast" value={photoTone.contrast} min={50} max={150} unit="%" onChange={(v) => setPhotoTone((p) => ({ ...p, contrast: v }))} />
                        <SliderControl label="Saturation" value={photoTone.saturation} min={0} max={180} unit="%" onChange={(v) => setPhotoTone((p) => ({ ...p, saturation: v }))} />
                        <SliderControl label="Skin Warmth" value={photoTone.warmth} min={-30} max={30} unit="" onChange={(v) => setPhotoTone((p) => ({ ...p, warmth: v }))} />
                        <SliderControl label="Clarity" value={photoTone.sharpness} min={0} max={100} unit="%" onChange={(v) => setPhotoTone((p) => ({ ...p, sharpness: v }))} />
                        <button
                          type="button"
                          onClick={() => {
                            setPhotoTone(DEFAULT_PHOTO_TONE);
                            setPhotoTransform(DEFAULT_PHOTO_TRANSFORM);
                          }}
                          className="w-full py-1.5 rounded-lg bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                        >
                          Reset lighting &amp; angle
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('dress')}
                    className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Next: Choose Real Dress →
                  </button>
                </>
              )}

              {/* STEP 3: REAL STUDIO DRESSES ONLY */}
              {activeTab === 'dress' && (
                <>
                  <div className="flex flex-wrap gap-1">
                    {ATTIRE_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setDressCategory(cat.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          dressCategory === cat.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDressId(null);
                        setToolMode('move-photo');
                      }}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                        !selectedDressId
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Keep Original
                    </button>
                    <button
                      type="button"
                      onClick={() => customDressInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold border border-dashed border-indigo-300 bg-indigo-50/40 text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      Upload PNG
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 max-h-[300px] overflow-y-auto pr-1">
                    {customDressCanvas && (
                      <button
                        type="button"
                        onClick={() => setSelectedDressId('custom-upload')}
                        className={`rounded-xl border p-1.5 text-left cursor-pointer ${
                          selectedDressId === 'custom-upload'
                            ? 'border-indigo-600 ring-2 ring-indigo-200 bg-indigo-50/30'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="aspect-[4/3] rounded-lg bg-slate-50 flex items-center justify-center overflow-hidden">
                          <img src={customDressCanvas.toDataURL()} alt={customDressName || 'Custom'} className="w-full h-full object-contain" />
                        </div>
                        <p className="text-[10px] font-semibold text-slate-700 mt-1 truncate">{customDressName || 'Custom'}</p>
                      </button>
                    )}

                    {filteredAttire.map((item) => {
                      const active = selectedDressId === item.id;
                      const previewFilter = item.filterPreset
                        ? `hue-rotate(${item.filterPreset.hue ?? 0}deg) saturate(${Math.round(
                            (item.filterPreset.sat ?? 1) * 100
                          )}%) brightness(${Math.round((item.filterPreset.bright ?? 1) * 100)}%) contrast(${Math.round(
                            (item.filterPreset.contrast ?? 1) * 100
                          )}%)`
                        : undefined;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectDress(item)}
                          className={`rounded-xl border p-1.5 text-left transition cursor-pointer ${
                            active
                              ? 'border-indigo-600 ring-2 ring-indigo-200 bg-indigo-50/30'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div className="aspect-[4/3] rounded-lg bg-slate-50 flex items-center justify-center overflow-hidden p-0.5">
                            <img
                              src={item.photoSrc}
                              alt={item.name}
                              loading="lazy"
                              style={previewFilter ? { filter: previewFilter } : undefined}
                              className="w-full h-full object-contain"
                            />
                          </div>
                          <p className="text-[10px] font-semibold text-slate-700 mt-1 truncate">{item.name}</p>
                        </button>
                      );
                    })}
                  </div>

                  {selectedDressId && (
                    <div className="space-y-3 pt-3 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800">Quick Fit</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDressTransform(computeAutoFitDress(selectedDressItem, photoTransform))}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-semibold cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" /> Auto-Fit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDressTransform((p) => ({ ...p, flipH: !p.flipH }))}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                            title="Flip dress"
                          >
                            <FlipHorizontal2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDressTransform(makeDefaultDressTransform(selectedDressItem))}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                            title="Reset dress"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <SliderControl label="Dress Size" value={Math.round(dressTransform.scale * 100)} min={60} max={200} unit="%" onChange={(v) => setDressTransform((p) => ({ ...p, scale: v / 100 }))} />
                      <SliderControl label="Up / Down" value={Math.round(dressTransform.y * 100)} min={40} max={120} unit="%" onChange={(v) => setDressTransform((p) => ({ ...p, y: v / 100 }))} />
                      <SliderControl label="Shoulder Angle" value={dressTransform.rotate} min={-35} max={35} unit="°" onChange={(v) => setDressTransform((p) => ({ ...p, rotate: v }))} />

                      <div>
                        <button
                          type="button"
                          onClick={() => setShowDressAdvanced((s) => !s)}
                          className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          <span>Fine-tune fit &amp; fabric color</span>
                          {showDressAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                        {showDressAdvanced && (
                          <div className="mt-3 space-y-3">
                            <SliderControl label="Left / Right" value={Math.round(dressTransform.x * 100)} min={-50} max={50} unit="%" onChange={(v) => setDressTransform((p) => ({ ...p, x: v / 100 }))} />
                            <SliderControl label="Tilt / Perspective" value={dressTransform.tiltX} min={-25} max={25} unit="°" onChange={(v) => setDressTransform((p) => ({ ...p, tiltX: v }))} />
                            <SliderControl label="Collar Shadow" value={Math.round(dressTransform.shadow * 100)} min={0} max={100} unit="%" onChange={(v) => setDressTransform((p) => ({ ...p, shadow: v / 100 }))} />
                            <SliderControl label="Opacity" value={Math.round(dressTransform.opacity * 100)} min={30} max={100} unit="%" onChange={(v) => setDressTransform((p) => ({ ...p, opacity: v / 100 }))} />
                            <SliderControl label="Hue Color Shift" value={dressTransform.hue} min={-180} max={180} unit="°" onChange={(v) => setDressTransform((p) => ({ ...p, hue: v }))} />
                            <SliderControl label="Brightness" value={dressTransform.brightness} min={50} max={150} unit="%" onChange={(v) => setDressTransform((p) => ({ ...p, brightness: v }))} />
                            <SliderControl label="Contrast" value={dressTransform.contrast} min={50} max={150} unit="%" onChange={(v) => setDressTransform((p) => ({ ...p, contrast: v }))} />
                            <SliderControl label="Saturation" value={dressTransform.saturation} min={0} max={200} unit="%" onChange={(v) => setDressTransform((p) => ({ ...p, saturation: v }))} />
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Single Photo Download & Direct Handoff to Existing Passport Photo Sheet Tool */}
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => handleDownloadSingle('jpeg')}
                        className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download Single JPG
                      </button>
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => handleDownloadSingle('png')}
                        className="py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download Single PNG
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={handleSendToExistingGrid}
                      className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <Grid className="w-4 h-4" />
                      Send Directly to Print Grid Tool →
                    </button>
                    <p className="text-[11px] text-slate-400 text-center">
                      Download just this single photo or open it inside the Passport Photo Sheet tool.
                    </p>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface SliderControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (val: number) => void;
}

function SliderControl({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: SliderControlProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-slate-600">{label}</span>
        <span className="font-semibold text-slate-900 tabular-nums">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.max(min, Math.min(max, value))}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
      />
    </div>
  );
}
