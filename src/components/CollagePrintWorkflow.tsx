import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  Upload, LayoutGrid, ArrowLeft, Trash2, Plus, 
  RotateCw, Check, AlertCircle, FileText, Printer, 
  ChevronLeft, ChevronRight, Sparkles, Layers, Sliders,
  HelpCircle, Eye, RefreshCw
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { PrintSettings, Shop } from '../types';
import toast from 'react-hot-toast';

interface CollageImage {
  id: string;
  file: File;
  dataUrl: string;
  name: string;
  rotation: number;
}

interface CollagePrintWorkflowProps {
  shop: Shop | null;
  onComplete: (file: File, previewUrl: string, settings: Partial<PrintSettings>) => void;
  onCancel: () => void;
}

export function CollagePrintWorkflow({ shop, onComplete, onCancel }: CollagePrintWorkflowProps) {
  // Images collection
  const [images, setImages] = useState<CollageImage[]>([]);
  
  // Grid / Layout settings
  // User request: "ask user for how much picture in one page .if say 2 place 2 image equally if says any number place those equally"
  const [imagesPerPage, setImagesPerPage] = useState<number>(2);
  const [isCustomMode, setIsCustomMode] = useState<boolean>(false);
  const [customNumberInput, setCustomNumberInput] = useState<string>('5');
  
  // Arrangement details
  const [split2Style, setSplit2Style] = useState<'vertical' | 'horizontal'>('vertical'); // 2 images: top/bottom or left/right
  const [fitMode, setFitMode] = useState<'fit' | 'fill' | 'custom'>('fit'); // Fit without crop, fill cell, or custom zoom size
  const [customPhotoScale, setCustomPhotoScale] = useState<number>(125); // 50% to 200% custom photo scale inside each collage slot
  const [borderStyle, setBorderStyle] = useState<'neat' | 'polaroid' | 'none'>('neat');
  const [orientation, setOrientation] = useState<'Portrait' | 'Landscape'>('Portrait');
  
  // Standard Print Settings
  const [colorMode, setColorMode] = useState<'Color' | 'Black & White'>('Color');
  const [paperSize, setPaperSize] = useState<'A4' | 'A3' | '6x4 Photo'>('A4');
  const [paperType, setPaperType] = useState<'Plain' | 'Glossy'>('Glossy');
  const [copies, setCopies] = useState<number>(1);
  
  // Sheet Preview navigation
  const [currentSheetIndex, setCurrentSheetIndex] = useState<number>(0);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  
  // File input & live preview canvas refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  // Compute effective images per page
  const effectivePerPage = useMemo(() => {
    if (isCustomMode) {
      const parsed = parseInt(customNumberInput, 10);
      return isNaN(parsed) || parsed < 1 ? 1 : Math.min(parsed, 36);
    }
    return imagesPerPage;
  }, [isCustomMode, customNumberInput, imagesPerPage]);

  // Compute total sheets required
  const totalSheets = useMemo(() => {
    if (images.length === 0) return 0;
    return Math.ceil(images.length / effectivePerPage);
  }, [images.length, effectivePerPage]);

  // Keep sheet index within bounds
  useEffect(() => {
    if (currentSheetIndex >= totalSheets && totalSheets > 0) {
      setCurrentSheetIndex(totalSheets - 1);
    }
  }, [totalSheets, currentSheetIndex]);

  // Helper to load selected files
  const handleAddFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    
    const newItems: CollageImage[] = [];
    const validFiles = Array.from(files).filter(f => f.type.startsWith('image/'));
    
    if (validFiles.length === 0) {
      toast.error('Please select image files (JPG, PNG, WEBP)');
      return;
    }

    let loaded = 0;
    validFiles.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        if (e.target?.result) {
          newItems.push({
            id: Math.random().toString(36).substring(7),
            file,
            dataUrl: e.target.result as string,
            name: file.name,
            rotation: 0
          });
        }
        loaded++;
        if (loaded === validFiles.length) {
          setImages(prev => [...prev, ...newItems]);
          toast.success(`Added ${newItems.length} photo${newItems.length > 1 ? 's' : ''}`);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleRemoveImage = (id: string) => {
    setImages(prev => prev.filter(img => img.id !== id));
  };

  const handleRotateImage = (id: string) => {
    setImages(prev => prev.map(img => {
      if (img.id === id) {
        return { ...img, rotation: (img.rotation + 90) % 360 };
      }
      return img;
    }));
  };

  const handleMoveImage = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= images.length) return;
    setImages(prev => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
  };

  // Determine grid columns and rows for placing pictures equally
  const gridLayout = useMemo(() => {
    const N = effectivePerPage;
    const isLand = orientation === 'Landscape';

    if (N === 1) return { cols: 1, rows: 1 };
    
    if (N === 2) {
      if (split2Style === 'horizontal') {
        return { cols: 2, rows: 1 };
      } else {
        return { cols: 1, rows: 2 };
      }
    }

    if (N === 3) {
      return isLand ? { cols: 3, rows: 1 } : { cols: 1, rows: 3 };
    }

    if (N === 4) {
      return { cols: 2, rows: 2 };
    }

    if (N === 6) {
      return isLand ? { cols: 3, rows: 2 } : { cols: 2, rows: 3 };
    }

    if (N === 8) {
      return isLand ? { cols: 4, rows: 2 } : { cols: 2, rows: 4 };
    }

    if (N === 9) {
      return { cols: 3, rows: 3 };
    }

    if (N === 12) {
      return isLand ? { cols: 4, rows: 3 } : { cols: 3, rows: 4 };
    }

    // Dynamic layout for ANY custom number N
    // Calculate balanced rows and cols
    const aspectFactor = isLand ? 1.4 : 0.7;
    let cols = Math.max(1, Math.round(Math.sqrt(N * aspectFactor)));
    let rows = Math.ceil(N / cols);
    // ensure cols * rows >= N
    while (cols * rows < N) {
      cols++;
    }
    return { cols, rows };
  }, [effectivePerPage, orientation, split2Style]);

  // Images for the active preview sheet
  const currentSheetImages = useMemo(() => {
    const start = currentSheetIndex * effectivePerPage;
    return images.slice(start, start + effectivePerPage);
  }, [images, currentSheetIndex, effectivePerPage]);

  // Calculate pricing for collage order
  const calculatedPrice = useMemo(() => {
    if (!shop || totalSheets === 0) return 0;
    const pricing = shop.pricing || {
      bwBase: 2,
      colorBase: 10,
      photo6x4: 15,
      photo8x6: 25,
      glossyAddon: 5
    };

    let baseRate = colorMode === 'Color' ? (pricing.colorBase || 10) : (pricing.bwBase || 2);
    if (paperSize === '6x4 Photo') {
      baseRate = pricing.photo6x4 || 15;
    } else if (paperSize === 'A3') {
      baseRate = baseRate * 2;
    }

    if (paperType === 'Glossy' && paperSize !== '6x4 Photo') {
      baseRate += (pricing.glossyAddon || 5);
    }

    return baseRate * totalSheets * copies;
  }, [shop, totalSheets, copies, colorMode, paperSize, paperType]);

  const getPageDimensionsMm = (
    size: 'A4' | 'A3' | '6x4 Photo',
    ori: 'Portrait' | 'Landscape'
  ) => {
    let pageW = ori === 'Portrait' ? 210 : 297;
    let pageH = ori === 'Portrait' ? 297 : 210;
    if (size === 'A3') {
      pageW = ori === 'Portrait' ? 297 : 420;
      pageH = ori === 'Portrait' ? 420 : 297;
    } else if (size === '6x4 Photo') {
      pageW = ori === 'Portrait' ? 101.6 : 152.4;
      pageH = ori === 'Portrait' ? 152.4 : 101.6;
    }
    return { pageW, pageH };
  };

  const loadCachedImage = (imgItem: CollageImage): Promise<HTMLImageElement> => {
    const existing = imageCacheRef.current.get(imgItem.dataUrl);
    if (existing && existing.complete && existing.naturalWidth > 0) {
      return Promise.resolve(existing);
    }
    return new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        imageCacheRef.current.set(imgItem.dataUrl, img);
        resolve(img);
      };
      img.onerror = reject;
      img.src = imgItem.dataUrl;
    });
  };

  // Shared WYSIWYG sheet renderer used by BOTH Live Print Sheet Preview and final PDF export
  const renderSheetToCanvas = async (
    canvas: HTMLCanvasElement,
    sheetImgs: CollageImage[],
    options: {
      scaleFactor: number;
      showSlotGuides: boolean;
    }
  ) => {
    const { pageW, pageH } = getPageDimensionsMm(paperSize, orientation);
    const { scaleFactor, showSlotGuides } = options;
    const canvasW = Math.round(pageW * scaleFactor);
    const canvasH = Math.round(pageH * scaleFactor);

    if (canvas.width !== canvasW || canvas.height !== canvasH) {
      canvas.width = canvasW;
      canvas.height = canvasH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize canvas context');

    // Clear canvas with crisp white paper background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);

    const { cols, rows } = gridLayout;

    // Margins and gaps in pixels
    const marginPx = borderStyle === 'none' ? 0 : Math.round(6 * scaleFactor);
    const gapPx = borderStyle === 'none' ? 0 : Math.round(4 * scaleFactor);

    const availableW = canvasW - marginPx * 2 - (cols - 1) * gapPx;
    const availableH = canvasH - marginPx * 2 - (rows - 1) * gapPx;

    const cellW = availableW / cols;
    const cellH = availableH / rows;
    const totalSlots = Math.max(effectivePerPage, sheetImgs.length);

    // Preload all images on this sheet in parallel
    const loadedImgs = await Promise.all(
      sheetImgs.map((item) => loadCachedImage(item).catch(() => null))
    );

    for (let idx = 0; idx < totalSlots; idx++) {
      const colIdx = idx % cols;
      const rowIdx = Math.floor(idx / cols);
      if (rowIdx >= rows) break;

      const cellX = marginPx + colIdx * (cellW + gapPx);
      const cellY = marginPx + rowIdx * (cellH + gapPx);
      const imgItem = sheetImgs[idx];
      const imgEl = loadedImgs[idx];

      if (!imgItem || !imgEl) {
        if (showSlotGuides) {
          ctx.save();
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(cellX, cellY, cellW, cellH);
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = Math.max(1, scaleFactor * 0.4);
          ctx.setLineDash([scaleFactor * 2, scaleFactor * 1.5]);
          ctx.strokeRect(cellX + 1, cellY + 1, cellW - 2, cellH - 2);
          ctx.setLineDash([]);
          ctx.fillStyle = '#94a3b8';
          ctx.font = `600 ${Math.max(10, Math.round(Math.min(cellW, cellH) * 0.12))}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Empty', cellX + cellW / 2, cellY + cellH / 2);
          ctx.restore();
        }
        continue;
      }

      ctx.save();

      if (borderStyle === 'polaroid') {
        const cardPad = Math.round(3 * scaleFactor);
        const cardBottomPad = Math.round(8 * scaleFactor);

        ctx.fillStyle = '#f8fafc';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.08)';
        ctx.shadowBlur = 6;
        ctx.fillRect(cellX, cellY, cellW, cellH);
        ctx.shadowColor = 'transparent';

        if (showSlotGuides) {
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = Math.max(1, scaleFactor * 0.35);
          ctx.strokeRect(cellX, cellY, cellW, cellH);
        }

        const photoAreaX = cellX + cardPad;
        const photoAreaY = cellY + cardPad;
        const photoAreaW = Math.max(1, cellW - cardPad * 2);
        const photoAreaH = Math.max(1, cellH - cardPad - cardBottomPad);

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(photoAreaX, photoAreaY, photoAreaW, photoAreaH);

        ctx.beginPath();
        ctx.rect(photoAreaX, photoAreaY, photoAreaW, photoAreaH);
        ctx.clip();

        drawImageInBox(
          ctx,
          imgEl,
          photoAreaX,
          photoAreaY,
          photoAreaW,
          photoAreaH,
          fitMode,
          imgItem.rotation,
          colorMode,
          customPhotoScale
        );
      } else {
        // Subtle light slot boundary on live preview only (printed PDF stays pure white)
        if (showSlotGuides) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(cellX, cellY, cellW, cellH);
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = Math.max(1, scaleFactor * 0.35);
          ctx.strokeRect(cellX, cellY, cellW, cellH);
        }

        // Small breathing room inside cell in 'fit' mode (except edge-to-edge) so full images stay crisp inside their own equal area
        const innerPad =
          (fitMode === 'fit' || fitMode === 'custom') && borderStyle === 'neat'
            ? Math.round(1.2 * scaleFactor)
            : 0;
        const boxX = cellX + innerPad;
        const boxY = cellY + innerPad;
        const boxW = Math.max(1, cellW - innerPad * 2);
        const boxH = Math.max(1, cellH - innerPad * 2);

        ctx.beginPath();
        ctx.rect(boxX, boxY, boxW, boxH);
        ctx.clip();

        drawImageInBox(
          ctx,
          imgEl,
          boxX,
          boxY,
          boxW,
          boxH,
          fitMode,
          imgItem.rotation,
          colorMode,
          customPhotoScale
        );
      }

      ctx.restore();
    }
  };

  // Keep Live Print Sheet Preview synced pixel-for-pixel with the PDF renderer
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || images.length === 0) return;

    let cancelled = false;
    renderSheetToCanvas(canvas, currentSheetImages, {
      scaleFactor: 3,
      showSlotGuides: true,
    }).catch((err) => {
      if (!cancelled) console.warn('Live collage preview render note:', err);
    });

    return () => {
      cancelled = true;
    };
  }, [
    images,
    currentSheetImages,
    effectivePerPage,
    gridLayout,
    paperSize,
    orientation,
    borderStyle,
    fitMode,
    customPhotoScale,
    colorMode,
  ]);

  // Generate high-resolution PDF for all collage sheets
  const handleGenerateCollage = async () => {
    if (images.length === 0) {
      toast.error('Please upload at least 1 photo');
      return;
    }

    setIsGenerating(true);
    const toastId = toast.loading('Rendering high-resolution collage print sheets...');

    try {
      const { pageW, pageH } = getPageDimensionsMm(paperSize, orientation);

      const pdf = new jsPDF({
        orientation: orientation === 'Portrait' ? 'p' : 'l',
        unit: 'mm',
        format: [pageW, pageH]
      });

      // Offscreen high-resolution canvas (~150 DPI)
      const canvas = document.createElement('canvas');
      let firstPagePreviewUrl = '';

      for (let s = 0; s < totalSheets; s++) {
        if (s > 0) {
          pdf.addPage([pageW, pageH], orientation === 'Portrait' ? 'p' : 'l');
        }

        const sheetImgs = images.slice(s * effectivePerPage, (s + 1) * effectivePerPage);
        await renderSheetToCanvas(canvas, sheetImgs, {
          scaleFactor: 6,
          showSlotGuides: false,
        });

        // Export page image to PDF
        const pageDataUrl = canvas.toDataURL('image/jpeg', 0.92);
        if (s === 0) {
          firstPagePreviewUrl = pageDataUrl;
        }

        pdf.addImage(pageDataUrl, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
      }

      // Finalize PDF file
      const pdfBlob = pdf.output('blob');
      const fileName = `Photo_Collage_${effectivePerPage}perPage_${Date.now()}.pdf`;
      const generatedFile = new File([pdfBlob], fileName, { type: 'application/pdf' });

      toast.dismiss(toastId);
      toast.success(`Generated ${totalSheets} collage print sheet${totalSheets > 1 ? 's' : ''}!`);

      // Complete workflow and pass to Upload
      onComplete(generatedFile, firstPagePreviewUrl, {
        color: colorMode,
        paperSize: paperSize,
        paperType: paperType,
        orientation: orientation,
        sides: 'Single',
        copies: copies,
        pages: 'All',
        fitToPage: true,
        scaleOption: 'fit',
        isCollage: true,
        collageImagesPerPage: effectivePerPage
      });

    } catch (err: any) {
      console.error('Collage generation error:', err);
      toast.dismiss(toastId);
      toast.error('Failed to generate collage sheets: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsGenerating(false);
    }
  };

  // Helper to draw an image centered, scaled, rotated and filtered inside a bounding box
  const drawImageInBox = (
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    bx: number,
    by: number,
    bw: number,
    bh: number,
    mode: 'fit' | 'fill' | 'custom',
    rotation: number,
    color: 'Color' | 'Black & White',
    customScalePct = 100
  ) => {
    // If Black & White, use grayscale filter
    if (color === 'Black & White') {
      ctx.filter = 'grayscale(100%) contrast(105%)';
    } else {
      ctx.filter = 'none';
    }

    const natW = img.naturalWidth || img.width || 1;
    const natH = img.naturalHeight || img.height || 1;
    const isRotated90 = rotation === 90 || rotation === 270;
    const origW = isRotated90 ? natH : natW;
    const origH = isRotated90 ? natW : natH;

    let scale = 1;
    if (mode === 'fill') {
      scale = Math.max(bw / origW, bh / origH);
    } else if (mode === 'custom') {
      const safePct = Math.max(50, Math.min(200, Number(customScalePct || 100)));
      scale = Math.min(bw / origW, bh / origH) * (safePct / 100);
    } else {
      scale = Math.min(bw / origW, bh / origH);
    }

    const drawW = origW * scale;
    const drawH = origH * scale;

    const centerX = bx + bw / 2;
    const centerY = by + bh / 2;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(centerX, centerY);
    if (rotation !== 0) {
      ctx.rotate((rotation * Math.PI) / 180);
    }

    const imgDrawW = isRotated90 ? drawH : drawW;
    const imgDrawH = isRotated90 ? drawW : drawH;

    ctx.drawImage(img, -imgDrawW / 2, -imgDrawH / 2, imgDrawW, imgDrawH);
    ctx.restore();
    ctx.filter = 'none';
  };

  return (
    <div className="space-y-6 animate-fade-in pb-12 w-full max-w-5xl mx-auto">
      {/* Header bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-6 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
            title="Back to Document Upload"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
                Collage &amp; Multi-Photo Printing
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-2xs">
                New
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload multiple pictures and arrange them equally per page ({effectivePerPage} per sheet).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs transition flex items-center gap-1.5 cursor-pointer border border-indigo-200/70"
          >
            <Plus className="w-4 h-4" />
            <span>Add Photos</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*"
            className="hidden"
            onChange={(e) => handleAddFiles(e.target.files)}
          />
        </div>
      </div>

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Column: Image Management & Layout Configuration (lg:col-span-7) */}
        <div className="lg:col-span-7 space-y-6">
          
          {/* Step 1: Upload / Selected Photos Box */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs">
                  1
                </span>
                <h3 className="font-extrabold text-sm text-slate-900">
                  Uploaded Photos ({images.length})
                </h3>
              </div>
              {images.length > 0 && (
                <button
                  type="button"
                  onClick={() => setImages([])}
                  className="text-xs text-rose-600 hover:text-rose-700 font-semibold cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>

            {images.length === 0 ? (
              <label 
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50/60 hover:bg-indigo-50/20 rounded-2xl p-8 flex flex-col items-center justify-center cursor-pointer transition text-center group"
              >
                <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-indigo-600 mb-3 shadow-2xs group-hover:scale-105 transition-transform">
                  <Upload className="w-6 h-6" />
                </div>
                <span className="font-bold text-slate-800 text-sm">
                  Click or drag multiple photos here
                </span>
                <span className="text-xs text-slate-500 mt-1">
                  JPG, PNG, WEBP • Select as many photos as you want
                </span>
              </label>
            ) : (
              <div className="space-y-3">
                {/* Thumbnails list */}
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-60 overflow-y-auto pr-1">
                  {images.map((img, idx) => (
                    <div 
                      key={img.id}
                      className="relative group rounded-xl border border-slate-200 bg-slate-50 overflow-hidden aspect-square flex items-center justify-center"
                    >
                      <img 
                        src={img.dataUrl} 
                        alt={img.name} 
                        style={{ transform: `rotate(${img.rotation}deg)` }}
                        className="w-full h-full object-contain bg-white p-0.5 transition-transform duration-200"
                      />
                      <div className="absolute top-1 left-1 bg-black/60 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-md">
                        #{idx + 1}
                      </div>
                      {/* Action overlay */}
                      <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleRotateImage(img.id)}
                          className="p-1 rounded-lg bg-white/90 text-slate-800 hover:bg-white transition cursor-pointer"
                          title="Rotate 90 degrees"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(img.id)}
                          className="p-1 rounded-lg bg-rose-600 text-white hover:bg-rose-700 transition cursor-pointer"
                          title="Remove photo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-xl border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50 hover:bg-indigo-50/30 flex flex-col items-center justify-center text-slate-500 hover:text-indigo-600 aspect-square transition cursor-pointer"
                  >
                    <Plus className="w-5 h-5 mb-1" />
                    <span className="text-[11px] font-bold">Add More</span>
                  </button>
                </div>

                <div className="text-[11px] text-slate-500 flex items-center justify-between">
                  <span>Hover any thumbnail to rotate or remove</span>
                  <span className="font-semibold text-indigo-600">
                    Total: {images.length} photos
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Pictures Per Page (Core User Request) */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs">
                2
              </span>
              <h3 className="font-extrabold text-sm text-slate-900">
                How Many Pictures in One Page?
              </h3>
            </div>
            
            <p className="text-xs text-slate-500 leading-relaxed">
              Choose how many photos are placed equally on each sheet. If you select 2, they will be placed in equal halves. You can also specify any custom number.
            </p>

            {/* Quick Grid Selector */}
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {[1, 2, 3, 4, 6, 8, 9, 12].map((num) => {
                const isSelected = !isCustomMode && imagesPerPage === num;
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => {
                      setIsCustomMode(false);
                      setImagesPerPage(num);
                    }}
                    className={`py-2 px-1 rounded-xl text-xs font-bold transition flex flex-col items-center justify-center gap-0.5 border cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    <span className="text-base font-black leading-none">{num}</span>
                    <span className="text-[9px] uppercase tracking-wider opacity-90">
                      {num === 1 ? 'Full' : `1/${num} Area`}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Custom Number Option */}
            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCustomMode(true)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border cursor-pointer ${
                    isCustomMode
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  Custom Number:
                </button>
                <input
                  type="number"
                  min="1"
                  max="36"
                  value={customNumberInput}
                  onChange={(e) => {
                    setCustomNumberInput(e.target.value);
                    setIsCustomMode(true);
                  }}
                  onFocus={() => setIsCustomMode(true)}
                  className="w-16 px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-300 text-slate-800 text-center outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
                />
                <span className="text-xs text-slate-500 font-medium">per page</span>
              </div>

              {/* Special options for 2 pictures */}
              {effectivePerPage === 2 && (
                <div className="flex items-center gap-1.5 bg-slate-50 p-1 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setSplit2Style('vertical')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      split2Style === 'vertical'
                        ? 'bg-white text-indigo-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Top &amp; Bottom (Equal)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplit2Style('horizontal')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      split2Style === 'horizontal'
                        ? 'bg-white text-indigo-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Side-by-Side (Equal)
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Step 3: Layout & Spacing Controls */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs">
                3
              </span>
              <h3 className="font-extrabold text-sm text-slate-900">
                Photo Fit &amp; Border Style
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Photo Fit Mode */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                  Image Fit &amp; Size
                </label>
                <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setFitMode('fit')}
                    className={`py-1.5 text-[11px] font-bold rounded-lg transition cursor-pointer ${
                      fitMode === 'fit' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
                    }`}
                    title="Show complete uncropped image inside its own equal area"
                  >
                    Full
                  </button>
                  <button
                    type="button"
                    onClick={() => setFitMode('fill')}
                    className={`py-1.5 text-[11px] font-bold rounded-lg transition cursor-pointer ${
                      fitMode === 'fill' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
                    }`}
                    title="Crop edges to fill the entire cell"
                  >
                    Fill
                  </button>
                  <button
                    type="button"
                    onClick={() => setFitMode('custom')}
                    className={`py-1.5 text-[11px] font-bold rounded-lg transition cursor-pointer ${
                      fitMode === 'custom' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-600'
                    }`}
                    title="Increase or adjust custom photo size with live preview"
                  >
                    Custom
                  </button>
                </div>
              </div>

              {/* Sheet Orientation */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                  Orientation
                </label>
                <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setOrientation('Portrait')}
                    className={`py-1.5 text-xs font-bold rounded-lg transition cursor-pointer ${
                      orientation === 'Portrait' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    Portrait
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrientation('Landscape')}
                    className={`py-1.5 text-xs font-bold rounded-lg transition cursor-pointer ${
                      orientation === 'Landscape' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    Landscape
                  </button>
                </div>
              </div>

              {/* Border Spacing */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                  Border / Margin
                </label>
                <select
                  value={borderStyle}
                  onChange={(e) => setBorderStyle(e.target.value as any)}
                  className="w-full py-2 px-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white outline-none focus:border-indigo-600"
                >
                  <option value="neat">Neat White Margins</option>
                  <option value="polaroid">Polaroid Photo Card Frame</option>
                  <option value="none">Zero Gap (Edge-to-Edge)</option>
                </select>
              </div>
            </div>

            {fitMode === 'custom' && (
              <div className="p-3.5 bg-indigo-50/60 border border-indigo-200/80 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-indigo-950">
                    Custom Photo Size (Live Preview)
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-indigo-700 bg-white border border-indigo-200 px-2 py-0.5 rounded-md tabular-nums">
                      {customPhotoScale}%
                    </span>
                    {customPhotoScale !== 100 && (
                      <button
                        type="button"
                        onClick={() => setCustomPhotoScale(100)}
                        className="text-[11px] font-semibold text-slate-500 hover:text-indigo-700 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCustomPhotoScale((s) => Math.max(50, s - 10))}
                    className="w-8 h-8 rounded-lg bg-white border border-indigo-200 hover:bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center transition cursor-pointer shrink-0"
                    title="Decrease size"
                  >
                    -
                  </button>
                  <input
                    type="range"
                    min={50}
                    max={200}
                    step={5}
                    value={customPhotoScale}
                    onChange={(e) => setCustomPhotoScale(Number(e.target.value))}
                    className="flex-1 accent-indigo-600 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setCustomPhotoScale((s) => Math.min(200, s + 10))}
                    className="w-8 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center justify-center transition cursor-pointer shrink-0"
                    title="Increase size"
                  >
                    +
                  </button>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[75, 100, 125, 150, 175, 200].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCustomPhotoScale(preset)}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer tabular-nums ${
                        customPhotoScale === preset
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white border border-slate-200 text-slate-700 hover:border-indigo-300'
                      }`}
                    >
                      {preset}%
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Step 4: Standard Print Settings (Color, Paper, Copies) */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs">
                4
              </span>
              <h3 className="font-extrabold text-sm text-slate-900">
                Print Settings &amp; Copies
              </h3>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {/* Color Mode */}
              <div className="space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                  Color Mode
                </span>
                <div className="flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => setColorMode('Color')}
                    className={`py-1.5 px-2 rounded-xl text-xs font-bold transition border cursor-pointer ${
                      colorMode === 'Color'
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    Full Color
                  </button>
                  <button
                    type="button"
                    onClick={() => setColorMode('Black & White')}
                    className={`py-1.5 px-2 rounded-xl text-xs font-bold transition border cursor-pointer ${
                      colorMode === 'Black & White'
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    Black &amp; White
                  </button>
                </div>
              </div>

              {/* Paper Size */}
              <div className="space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                  Paper Size
                </span>
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value as any)}
                  className="w-full py-2 px-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white outline-none focus:border-indigo-600"
                >
                  <option value="A4">A4 (Standard)</option>
                  <option value="A3">A3 (Large Poster)</option>
                  <option value="6x4 Photo">4x6" Photo Postcard</option>
                </select>
              </div>

              {/* Paper Type */}
              <div className="space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                  Paper Finish
                </span>
                <select
                  value={paperType}
                  onChange={(e) => setPaperType(e.target.value as any)}
                  className="w-full py-2 px-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white outline-none focus:border-indigo-600"
                >
                  <option value="Glossy">Glossy Photo Paper (Premium)</option>
                  <option value="Plain">Standard Document Paper (75gsm)</option>
                </select>
              </div>

              {/* Copies Stepper */}
              <div className="space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                  Copies
                </span>
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setCopies(Math.max(1, copies - 1))}
                    className="w-8 h-7 rounded-lg bg-white text-slate-700 font-bold hover:bg-slate-200 flex items-center justify-center transition cursor-pointer text-xs"
                  >
                    -
                  </button>
                  <span className="flex-1 text-center font-black text-xs text-slate-900">
                    {copies}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCopies(copies + 1)}
                    className="w-8 h-7 rounded-lg bg-white text-slate-700 font-bold hover:bg-slate-200 flex items-center justify-center transition cursor-pointer text-xs"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Right Column: Live Sheet Preview & Final Order Summary (lg:col-span-5) */}
        <div className="lg:col-span-5 space-y-4 sticky top-20">
          
          {/* Live Sheet Visualizer Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-extrabold text-sm text-slate-900">
                  Live Print Sheet Preview
                </h4>
                <p className="text-[11px] text-slate-500">
                  {images.length > 0 
                    ? `Sheet ${currentSheetIndex + 1} of ${totalSheets || 1} (${effectivePerPage} per sheet)`
                    : 'Upload photos to preview collage'}
                </p>
              </div>

              {totalSheets > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={currentSheetIndex === 0}
                    onClick={() => setCurrentSheetIndex(Math.max(0, currentSheetIndex - 1))}
                    className="p-1 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-30 hover:bg-slate-100 transition cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-[11px] font-bold text-slate-700 px-1">
                    {currentSheetIndex + 1}/{totalSheets}
                  </span>
                  <button
                    type="button"
                    disabled={currentSheetIndex >= totalSheets - 1}
                    onClick={() => setCurrentSheetIndex(Math.min(totalSheets - 1, currentSheetIndex + 1))}
                    className="p-1 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-30 hover:bg-slate-100 transition cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* The Sheet Canvas Container (Exact WYSIWYG preview matching the printed PDF) */}
            <div className="bg-slate-100 rounded-xl p-3 flex items-center justify-center min-h-[300px] border border-slate-200/70">
              {images.length === 0 ? (
                <div className="text-center text-slate-400 p-6">
                  <LayoutGrid className="w-10 h-10 mx-auto mb-2 opacity-50" />
                  <p className="text-xs font-semibold">No photos selected yet</p>
                  <p className="text-[11px] mt-0.5">Upload photos above to preview layout</p>
                </div>
              ) : (
                <div
                  className={`bg-white shadow-md border border-slate-200 rounded-sm overflow-hidden w-full ${
                    orientation === 'Portrait' ? 'max-w-[300px]' : 'max-w-[360px]'
                  }`}
                >
                  <canvas
                    ref={previewCanvasRef}
                    className="block w-full h-auto"
                    aria-label="Live Print Sheet Preview"
                  />
                </div>
              )}
            </div>

            {/* Print Summary & Action */}
            <div className="space-y-3 pt-2">
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 space-y-1.5 text-xs">
                <div className="flex justify-between items-center text-slate-600">
                  <span>Total Photos:</span>
                  <span className="font-bold text-slate-900">{images.length}</span>
                </div>
                <div className="flex justify-between items-center text-slate-600">
                  <span>Layout:</span>
                  <span className="font-bold text-indigo-700">{effectivePerPage} per sheet ({gridLayout.cols}x{gridLayout.rows})</span>
                </div>
                <div className="flex justify-between items-center text-slate-600">
                  <span>Sheets to Print:</span>
                  <span className="font-bold text-slate-900">{totalSheets} sheet{totalSheets > 1 ? 's' : ''} × {copies} copy</span>
                </div>
                <div className="flex justify-between items-center text-slate-600">
                  <span>Paper &amp; Mode:</span>
                  <span className="font-bold text-slate-900">{paperSize} • {colorMode}</span>
                </div>
                {calculatedPrice > 0 && (
                  <div className="pt-1.5 border-t border-slate-200 flex justify-between items-center text-slate-900 font-bold">
                    <span>Estimated Cost:</span>
                    <span className="text-base text-emerald-600 font-black">₹{calculatedPrice.toFixed(2)}</span>
                  </div>
                )}
              </div>

              {/* Complete & Add to Order Button */}
              <button
                type="button"
                onClick={handleGenerateCollage}
                disabled={images.length === 0 || isGenerating}
                className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white font-bold text-xs sm:text-sm transition flex items-center justify-center gap-2 shadow-md shadow-indigo-600/20 disabled:bg-slate-300 disabled:cursor-not-allowed cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Rendering Printable PDF...</span>
                  </>
                ) : (
                  <>
                    <Printer className="w-4 h-4" />
                    <span>Add Collage Sheets to Order ({totalSheets} Sheet{totalSheets > 1 ? 's' : ''})</span>
                  </>
                )}
              </button>

              <p className="text-[10px] text-slate-400 text-center">
                High-resolution PDF will be created and added to your print queue.
              </p>
            </div>

          </div>

        </div>

      </div>
    </div>
  );
}
