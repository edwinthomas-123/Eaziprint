import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  ArrowLeft, Camera, Download, Loader2, RotateCcw, SlidersHorizontal, 
  Image as ImageIcon, Check, Printer, FileText, Upload, Sparkles, 
  RotateCw, Crop, Shield, HelpCircle, CheckCircle2, Zap, X
} from 'lucide-react';
import toast from 'react-hot-toast';
import jscanify from '../utils/jscanify';
import { jsPDF } from 'jspdf';
import { PerspectiveCrop } from './PerspectiveCrop';

export interface DocumentScannerToolProps {
  onBack?: () => void;
  initialImage?: string | null;
  onSaveDocument?: (file: File, previewUrl: string, docName: string) => void;
  saveButtonLabel?: string;
  defaultDocName?: string;
  title?: string;
}

export function DocumentScannerTool({ 
  onBack, 
  initialImage = null,
  onSaveDocument,
  saveButtonLabel,
  defaultDocName,
  title = 'Scan Document'
}: DocumentScannerToolProps) {
  const [isCvLoaded, setIsCvLoaded] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [rawSourceCanvas, setRawSourceCanvas] = useState<HTMLCanvasElement | null>(null);
  const [capturedCanvas, setCapturedCanvas] = useState<HTMLCanvasElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [filter, setFilter] = useState<'original' | 'enhanced' | 'bw'>('enhanced');

  // Document naming state
  const [docName, setDocName] = useState<string>(() => {
    if (defaultDocName) return defaultDocName;
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return `Scan_Doc_${dateStr}`;
  });

  // Manual Perspective Adjust Mode
  const [showManualCrop, setShowManualCrop] = useState<boolean>(false);
  const [manualCropSource, setManualCropSource] = useState<string | null>(null);

  // Image processing controls for thresholding and contrast adjustments
  const [contrast, setContrast] = useState<number>(1.3);
  const [brightness, setBrightness] = useState<number>(10);
  const [thresholdMode, setThresholdMode] = useState<'adaptive' | 'otsu' | 'simple'>('adaptive');
  const [binaryThreshold, setBinaryThreshold] = useState<number>(128);
  const [adaptiveBlockSize, setAdaptiveBlockSize] = useState<number>(21);
  const [adaptiveC, setAdaptiveC] = useState<number>(15);
  
  // Torch/flashlight state
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [hasTorch, setHasTorch] = useState<boolean>(false);
  const [isProcessingUpload, setIsProcessingUpload] = useState<boolean>(false);
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scannerRef = useRef<any>(null);
  const requestRef = useRef<number | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sanitizeFileName = (name: string) => {
    return name.trim().replace(/[/\\?%*:|"<>]/g, '_').replace(/\s+/g, '_') || 'Scanned_Document';
  };

  useEffect(() => {
    // Load OpenCV
    if ((window as any).cv && (window as any).cv.Mat) {
      setIsCvLoaded(true);
      return;
    }

    // Set Module BEFORE script appends
    (window as any).Module = {
      onRuntimeInitialized: () => {
        setIsCvLoaded(true);
      }
    };

    let script = document.getElementById('opencv-script') as HTMLScriptElement;
    if (!script) {
      script = document.createElement('script');
      script.id = 'opencv-script';
      script.src = 'https://docs.opencv.org/4.7.0/opencv.js';
      script.async = true;
      document.body.appendChild(script);
    }

    const handleLoad = () => {
      if ((window as any).cv && (window as any).cv.Mat) {
        setIsCvLoaded(true);
      }
    };

    script.addEventListener('load', handleLoad);

    return () => {
      script.removeEventListener('load', handleLoad);
    };
  }, []);

  useEffect(() => {
    if (isCvLoaded && !scannerRef.current) {
      try {
        scannerRef.current = new jscanify();
      } catch (err) {
        console.warn("Scanner initialization:", err);
      }
    }
  }, [isCvLoaded]);

  // Load initial image if passed as prop
  useEffect(() => {
    if (initialImage && isCvLoaded) {
      handleProcessImageSrc(initialImage);
    }
  }, [initialImage, isCvLoaded]);

  const handleProcessImageSrc = (src: string) => {
    setIsProcessingUpload(true);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = img.naturalWidth || img.width;
      tempCanvas.height = img.naturalHeight || img.height;
      const ctx = tempCanvas.getContext('2d');
      if (!ctx) {
        setIsProcessingUpload(false);
        return;
      }
      ctx.drawImage(img, 0, 0);
      setRawSourceCanvas(tempCanvas);
      setManualCropSource(src);

      // Attempt automatic document paper extraction
      try {
        if (scannerRef.current) {
          const isLandscape = tempCanvas.width > tempCanvas.height;
          const targetW = isLandscape ? 1123 : 794;
          const targetH = isLandscape ? 794 : 1123;
          const extracted = scannerRef.current.extractPaper(tempCanvas, targetW, targetH);
          if (extracted) {
            setCapturedCanvas(extracted);
            toast.success('Document boundaries automatically detected & straightened!');
          } else {
            setCapturedCanvas(tempCanvas);
          }
        } else {
          setCapturedCanvas(tempCanvas);
        }
      } catch (e) {
        console.warn("Auto paper extraction fallback to original:", e);
        setCapturedCanvas(tempCanvas);
      } finally {
        setIsProcessingUpload(false);
      }
    };
    img.onerror = () => {
      setIsProcessingUpload(false);
      toast.error('Failed to load image.');
    };
    img.src = src;
  };

  const startCamera = async () => {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }
      });
      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }

      // Check torch capability
      const videoTrack = mediaStream.getVideoTracks()[0];
      const capabilities = (videoTrack.getCapabilities ? videoTrack.getCapabilities() : {}) as any;
      if (capabilities.torch) {
        setHasTorch(true);
      }
    } catch (err) {
      console.error(err);
      toast.error('Camera access denied or unavailable. Please check permissions or upload an image.');
    }
  };

  const toggleTorch = async () => {
    if (!stream) return;
    const track = stream.getVideoTracks()[0];
    if (track) {
      try {
        const next = !torchOn;
        await (track as any).applyConstraints({
          advanced: [{ torch: next }]
        });
        setTorchOn(next);
      } catch (e) {
        console.warn("Torch error:", e);
      }
    }
  };

  const stopCamera = useCallback(() => {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      setStream(null);
      setTorchOn(false);
    }
    if (requestRef.current) {
      cancelAnimationFrame(requestRef.current);
    }
  }, [stream]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Video processing loop for live contour highlighting (WhatsApp Scanner style)
  const processVideo = useCallback(() => {
    if (!videoRef.current || !canvasRef.current || !stream) {
      requestRef.current = requestAnimationFrame(processVideo);
      return;
    }

    const video = videoRef.current;
    const canvas = canvasRef.current;
    
    if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        
        if (scannerRef.current) {
          try {
            const highlightedCanvas = scannerRef.current.highlightPaper(canvas);
            if (highlightedCanvas) {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              ctx.drawImage(highlightedCanvas, 0, 0);
            }
          } catch (e) {
            // Ignore frame-by-frame highlight calculation lapses
          }
        }
      }
    }

    requestRef.current = requestAnimationFrame(processVideo);
  }, [stream]);

  useEffect(() => {
    if (stream && isCvLoaded) {
      requestRef.current = requestAnimationFrame(processVideo);
    }
    return () => {
      if (requestRef.current) {
        cancelAnimationFrame(requestRef.current);
      }
    };
  }, [stream, isCvLoaded, processVideo]);

  const capturePhoto = () => {
    if (!videoRef.current) return;
    
    const video = videoRef.current;
    if (video.videoWidth <= 0 || video.videoHeight <= 0) {
      toast.error('Video is not ready yet. Please hold steady.');
      return;
    }
    
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = video.videoWidth;
    tempCanvas.height = video.videoHeight;
    const ctx = tempCanvas.getContext('2d');
    if (!ctx) return;
    
    ctx.drawImage(video, 0, 0);
    setRawSourceCanvas(tempCanvas);
    setManualCropSource(tempCanvas.toDataURL('image/jpeg', 0.95));
    
    try {
      if (scannerRef.current) {
        const isLandscape = tempCanvas.width > tempCanvas.height;
        const paperWidth = isLandscape ? 1123 : 794;
        const paperHeight = isLandscape ? 794 : 1123;
        const extractedCanvas = scannerRef.current.extractPaper(tempCanvas, paperWidth, paperHeight);
        if (extractedCanvas) {
          setCapturedCanvas(extractedCanvas);
          toast.success('Document detected & cropped automatically!');
        } else {
          setCapturedCanvas(tempCanvas);
        }
      } else {
        setCapturedCanvas(tempCanvas);
      }
      stopCamera();
    } catch (e) {
      console.error(e);
      setCapturedCanvas(tempCanvas);
      stopCamera();
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Use filename as default document name
    const rawName = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
    setDocName(sanitizeFileName(rawName));

    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        handleProcessImageSrc(event.target.result as string);
      }
    };
    reader.readAsDataURL(file);
  };

  // 90° Clockwise Rotation
  const handleRotate = () => {
    if (!capturedCanvas) return;
    const newCanvas = document.createElement('canvas');
    newCanvas.width = capturedCanvas.height;
    newCanvas.height = capturedCanvas.width;
    const ctx = newCanvas.getContext('2d');
    if (!ctx) return;

    ctx.translate(newCanvas.width / 2, newCanvas.height / 2);
    ctx.rotate((90 * Math.PI) / 180);
    ctx.drawImage(capturedCanvas, -capturedCanvas.width / 2, -capturedCanvas.height / 2);
    setCapturedCanvas(newCanvas);
  };

  // Filter application
  const applyFilter = useCallback(() => {
    if (!capturedCanvas || capturedCanvas.width <= 0 || capturedCanvas.height <= 0) return;
    
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = capturedCanvas.width;
    finalCanvas.height = capturedCanvas.height;
    
    let processed = false;
    
    // Try OpenCV.js for high-fidelity scanning and thresholding
    if ((window as any).cv && (window as any).cv.Mat) {
      try {
        const cv = (window as any).cv;
        let src = cv.imread(capturedCanvas);
        let dst = new cv.Mat();
        
        if (filter === 'bw') {
          // Grayscale
          cv.cvtColor(src, dst, cv.COLOR_RGBA2GRAY, 0);
          
          if (thresholdMode === 'adaptive') {
            let blockSize = Math.max(3, adaptiveBlockSize);
            if (blockSize % 2 === 0) blockSize += 1;
            
            cv.adaptiveThreshold(
              dst,
              dst,
              255,
              cv.ADAPTIVE_THRESH_GAUSSIAN_C,
              cv.THRESH_BINARY,
              blockSize,
              adaptiveC
            );
          } else if (thresholdMode === 'otsu') {
            cv.threshold(dst, dst, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
          } else {
            cv.threshold(dst, dst, binaryThreshold, 255, cv.THRESH_BINARY);
          }
          
          cv.cvtColor(dst, src, cv.COLOR_GRAY2RGBA, 0);
          
          if (contrast !== 1.0 || brightness !== 0) {
            src.convertTo(src, -1, contrast, brightness);
          }
          
          cv.imshow(finalCanvas, src);
        } else if (filter === 'enhanced') {
          src.convertTo(dst, -1, contrast, brightness);
          cv.imshow(finalCanvas, dst);
        } else {
          src.convertTo(dst, -1, contrast, brightness);
          cv.imshow(finalCanvas, dst);
        }
        
        src.delete();
        dst.delete();
        processed = true;
      } catch (e) {
        console.warn('OpenCV processing fallback: ', e);
      }
    }
    
    // Fallback pixel manipulation
    if (!processed) {
      const ctx = finalCanvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(capturedCanvas, 0, 0);
        try {
          const imgData = ctx.getImageData(0, 0, finalCanvas.width, finalCanvas.height);
          const data = imgData.data;
          
          if (filter === 'bw') {
            for (let i = 0; i < data.length; i += 4) {
              const r = data[i];
              const g = data[i + 1];
              const b = data[i + 2];
              const gray = 0.299 * r + 0.587 * g + 0.114 * b;
              const pixelVal = gray >= binaryThreshold ? 255 : 0;
              let adjusted = (pixelVal - 128) * contrast + 128 + brightness;
              adjusted = Math.min(255, Math.max(0, adjusted));
              data[i] = adjusted;
              data[i + 1] = adjusted;
              data[i + 2] = adjusted;
            }
            ctx.putImageData(imgData, 0, 0);
          } else {
            for (let i = 0; i < data.length; i += 4) {
              for (let j = 0; j < 3; j++) {
                let val = data[i + j];
                let adjusted = (val - 128) * contrast + 128 + brightness;
                adjusted = Math.min(255, Math.max(0, adjusted));
                data[i + j] = adjusted;
              }
            }
            ctx.putImageData(imgData, 0, 0);
          }
        } catch (err) {
          ctx.drawImage(capturedCanvas, 0, 0);
        }
      }
    }
    
    setPreviewUrl(finalCanvas.toDataURL('image/jpeg', 0.95));
  }, [capturedCanvas, filter, contrast, brightness, thresholdMode, binaryThreshold, adaptiveBlockSize, adaptiveC]);

  useEffect(() => {
    if (capturedCanvas) {
      applyFilter();
    }
  }, [capturedCanvas, filter, contrast, brightness, thresholdMode, binaryThreshold, adaptiveBlockSize, adaptiveC, applyFilter]);

  const resetCapture = () => {
    setCapturedCanvas(null);
    setPreviewUrl(null);
    setRawSourceCanvas(null);
    setManualCropSource(null);
    setShowManualCrop(false);
  };

  // Download as PDF with named document
  const downloadPDF = () => {
    if (!previewUrl || !capturedCanvas) return;
    try {
      const isLandscape = capturedCanvas.width > capturedCanvas.height;
      const doc = new jsPDF({
        orientation: isLandscape ? 'l' : 'p',
        unit: 'mm',
        format: 'a4',
        compress: true
      });

      const pdfWidth = doc.internal.pageSize.getWidth();
      const pdfHeight = doc.internal.pageSize.getHeight();
      
      const margin = 10;
      const maxW = pdfWidth - margin * 2;
      const maxH = pdfHeight - margin * 2;
      const imgRatio = capturedCanvas.width / capturedCanvas.height;

      let printW = maxW;
      let printH = maxW / imgRatio;
      if (printH > maxH) {
        printH = maxH;
        printW = maxH * imgRatio;
      }

      const posX = margin + (maxW - printW) / 2;
      const posY = margin + (maxH - printH) / 2;

      doc.addImage(previewUrl, 'JPEG', posX, posY, printW, printH, undefined, 'FAST');
      const finalFileName = `${sanitizeFileName(docName)}.pdf`;
      doc.save(finalFileName);
      toast.success(`Saved PDF as "${finalFileName}"`);
    } catch (e) {
      console.error(e);
      toast.error('Failed to generate PDF');
    }
  };

  // Download as JPG/PNG image
  const downloadImage = (format: 'jpg' | 'png' = 'jpg') => {
    if (!previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    const finalFileName = `${sanitizeFileName(docName)}.${format}`;
    a.download = finalFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.success(`Downloaded "${finalFileName}"`);
  };

  // Direct print
  const printDocument = () => {
    if (!previewUrl) return;
    
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    
    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (!doc) {
      const win = window.open(previewUrl);
      if (win) win.print();
      return;
    }
    
    doc.write(`
      <html>
        <head>
          <title>${sanitizeFileName(docName)}</title>
          <style>
            @page { size: A4; margin: 0; }
            body { margin: 0; padding: 0; display: flex; align-items: center; justify-content: center; height: 100vh; background-color: white; }
            img { max-width: 95%; max-height: 95%; object-fit: contain; }
          </style>
        </head>
        <body>
          <img src="${previewUrl}" onload="window.print(); setTimeout(function() { window.frameElement.remove(); }, 1000);" />
        </body>
      </html>
    `);
    doc.close();
  };

  // Submit to caller (e.g., Upload print queue or ID card flow)
  const handleUseInOrder = async () => {
    if (!previewUrl || !onSaveDocument) return;

    try {
      // Create a clean PDF or Image File
      const isLandscape = (capturedCanvas?.width || 0) > (capturedCanvas?.height || 0);
      const doc = new jsPDF({
        orientation: isLandscape ? 'l' : 'p',
        unit: 'mm',
        format: 'a4',
        compress: true
      });

      const pdfWidth = doc.internal.pageSize.getWidth();
      const pdfHeight = doc.internal.pageSize.getHeight();
      const margin = 8;
      const maxW = pdfWidth - margin * 2;
      const maxH = pdfHeight - margin * 2;
      const imgRatio = (capturedCanvas?.width || 1) / (capturedCanvas?.height || 1);

      let printW = maxW;
      let printH = maxW / imgRatio;
      if (printH > maxH) {
        printH = maxH;
        printW = maxH * imgRatio;
      }

      const posX = margin + (maxW - printW) / 2;
      const posY = margin + (maxH - printH) / 2;

      doc.addImage(previewUrl, 'JPEG', posX, posY, printW, printH, undefined, 'FAST');
      const blob = doc.output('blob');

      const finalFileName = `${sanitizeFileName(docName)}.pdf`;
      const file = new File([blob], finalFileName, { type: 'application/pdf' });
      onSaveDocument(file, previewUrl, docName);
      toast.success(`"${finalFileName}" added to print order!`);
    } catch (e) {
      // Fallback: send as JPEG file
      const res = await fetch(previewUrl);
      const blob = await res.blob();
      const finalFileName = `${sanitizeFileName(docName)}.jpg`;
      const file = new File([blob], finalFileName, { type: 'image/jpeg' });
      onSaveDocument(file, previewUrl, docName);
      toast.success(`"${finalFileName}" added to print order!`);
    }
  };

  // Manual Crop Handler
  const handleManualCropComplete = (croppedDataUrl: string) => {
    setShowManualCrop(false);
    handleProcessImageSrc(croppedDataUrl);
  };

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-8 shadow-sm border border-slate-200">
      {/* Header */}
      <div className="flex items-center space-x-4 mb-6 pb-4 border-b border-slate-100">
        {onBack && (
          <button 
            onClick={() => {
              stopCamera();
              onBack();
            }} 
            className="p-2 hover:bg-slate-100 rounded-full transition text-slate-600"
            title="Go back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2">
              <Camera className="w-6 h-6 text-emerald-600" />
              {title}
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 tracking-wide uppercase">
              Auto Edge Detect
            </span>
          </div>
          <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
            Auto-detect paper boundaries, de-skew perspective, remove shadows, and name your document.
          </p>
        </div>
      </div>

      {!isCvLoaded ? (
        <div className="flex flex-col items-center justify-center p-12 bg-slate-50 border-2 border-dashed border-slate-300 rounded-2xl">
          <Loader2 className="w-8 h-8 text-emerald-600 animate-spin mb-4" />
          <h3 className="font-bold text-slate-700">Loading Smart Vision Engine...</h3>
          <p className="text-xs text-slate-500 mt-1 text-center max-w-sm">
            Initializing edge detection and perspective de-skewing algorithms.
          </p>
        </div>
      ) : showManualCrop && manualCropSource ? (
        /* Manual Crop Fine-Tuning */
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-slate-50 px-4 py-3 rounded-2xl border border-slate-200">
            <span className="text-xs font-bold text-slate-700">
              Drag corners to fine-tune the document borders
            </span>
            <button
              onClick={() => setShowManualCrop(false)}
              className="text-xs font-bold text-slate-500 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>
          <PerspectiveCrop
            imageSrc={manualCropSource}
            cardSideTitle="Scanned Document"
            onComplete={handleManualCropComplete}
            onCancel={() => setShowManualCrop(false)}
          />
        </div>
      ) : (
        <div className="space-y-6">
          {/* INITIAL STATE: Choose Camera or File Upload */}
          {!previewUrl && !stream && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Option 1: Live Camera Scanner */}
              <button
                type="button"
                onClick={startCamera}
                className="p-8 sm:p-10 bg-emerald-50/50 hover:bg-emerald-50 border-2 border-dashed border-emerald-300 hover:border-emerald-600 rounded-3xl flex flex-col items-center justify-center text-center transition group cursor-pointer shadow-xs hover:shadow-md"
              >
                <div className="w-16 h-16 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mb-4 group-hover:scale-110 transition shadow-md shadow-emerald-200">
                  <Camera className="w-8 h-8" />
                </div>
                <h3 className="text-base font-black text-slate-900 mb-1">
                  Start Camera Scanner
                </h3>
                <p className="text-xs text-slate-500 max-w-xs mb-3">
                  Live green border tracking with auto document boundary detection.
                </p>
                <span className="text-xs font-bold text-emerald-700 bg-white px-3 py-1 rounded-full border border-emerald-200 shadow-2xs group-hover:bg-emerald-600 group-hover:text-white transition">
                  Open Camera
                </span>
              </button>

              {/* Option 2: Upload Photo / Image */}
              <label className="p-8 sm:p-10 bg-slate-50/60 hover:bg-indigo-50/40 border-2 border-dashed border-slate-300 hover:border-indigo-400 rounded-3xl flex flex-col items-center justify-center text-center transition group cursor-pointer shadow-xs hover:shadow-md">
                <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 text-indigo-600 flex items-center justify-center mb-4 group-hover:scale-110 transition shadow-xs">
                  {isProcessingUpload ? (
                    <Loader2 className="w-8 h-8 animate-spin" />
                  ) : (
                    <Upload className="w-8 h-8" />
                  )}
                </div>
                <h3 className="text-base font-black text-slate-900 mb-1">
                  Upload Photo to Scan
                </h3>
                <p className="text-xs text-slate-500 max-w-xs mb-3">
                  Select a document picture or ID card from your gallery or files.
                </p>
                <span className="text-xs font-bold text-slate-700 bg-white px-3 py-1 rounded-full border border-slate-200 shadow-2xs group-hover:border-indigo-400 group-hover:text-indigo-700 transition">
                  Browse Files
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          )}

          {/* ACTIVE CAMERA VIEW */}
          {stream && !previewUrl && (
            <div className="space-y-4">
              <div className="relative rounded-3xl overflow-hidden bg-black aspect-[3/4] sm:aspect-video flex items-center justify-center border border-slate-800 shadow-2xl">
                <video ref={videoRef} autoPlay playsInline muted className="hidden" />
                <canvas ref={canvasRef} className="w-full h-full object-contain" />
                
                {/* Live Helper Overlay */}
                <div className="absolute top-4 left-4 right-4 flex items-center justify-between pointer-events-none z-10">
                  <span className="bg-black/60 text-white text-[11px] font-bold px-3 py-1 rounded-full backdrop-blur-md flex items-center gap-1.5 border border-white/20">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                    Align document within frame
                  </span>

                  {hasTorch && (
                    <button
                      type="button"
                      onClick={toggleTorch}
                      className={`pointer-events-auto p-2 rounded-full backdrop-blur-md transition ${
                        torchOn ? 'bg-amber-400 text-slate-950' : 'bg-black/60 text-white hover:bg-black/80'
                      }`}
                      title="Toggle Flash"
                    >
                      <Zap className="w-4 h-4 fill-current" />
                    </button>
                  )}
                </div>

                <div className="absolute inset-8 sm:inset-14 border-2 border-emerald-400/80 rounded-2xl pointer-events-none flex flex-col items-center justify-center shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]">
                  <div className="text-[10px] uppercase font-bold text-emerald-300 bg-emerald-950/80 px-2 py-0.5 rounded-full mb-auto mt-2">
                    Auto Detection Active
                  </div>
                </div>
              </div>

              {/* Shutter & Cancel */}
              <div className="flex items-center justify-center gap-6 pt-2">
                <button
                  type="button"
                  onClick={stopCamera}
                  className="px-6 py-3 bg-slate-100 text-slate-700 font-bold rounded-2xl hover:bg-slate-200 transition text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={capturePhoto}
                  className="w-18 h-18 bg-white rounded-full p-1.5 shadow-xl hover:scale-105 active:scale-95 transition flex items-center justify-center border border-slate-200 cursor-pointer"
                  title="Capture & Auto-Scan"
                >
                  <div className="w-full h-full rounded-full border-4 border-emerald-600 bg-white flex items-center justify-center">
                    <div className="w-7 h-7 rounded-full bg-emerald-600"></div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* SCANNED DOCUMENT PREVIEW & SAVE OPTIONS */}
          {previewUrl && (
            <div className="space-y-6">
              {/* Document Naming at Save Time */}
              <div className="bg-slate-50 border border-slate-200 rounded-3xl p-5 sm:p-6 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <label className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-emerald-600" />
                    Name Scanned Document
                  </label>
                  <span className="text-[11px] font-mono text-slate-500">
                    File: <strong className="text-emerald-700">{sanitizeFileName(docName)}.pdf / .jpg</strong>
                  </span>
                </div>

                <div className="relative">
                  <input
                    type="text"
                    value={docName}
                    onChange={(e) => setDocName(e.target.value)}
                    placeholder="Enter document name (e.g. Aadhaar_Card, Marksheet, Certificate)"
                    className="w-full px-4 py-3 bg-white border border-slate-300 rounded-2xl text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-2xs"
                  />
                  {docName && (
                    <button
                      type="button"
                      onClick={() => setDocName('')}
                      className="absolute right-3 top-3 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Quick preset chips */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mr-1">
                    Quick Preset:
                  </span>
                  {[
                    'Aadhaar_Card',
                    'Passport',
                    'Driving_License',
                    'Marksheet',
                    'Invoice_Bill',
                    'Certificate',
                    'Prescription',
                    'ID_Card'
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDocName(preset)}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-xl border transition cursor-pointer ${
                        docName === preset
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400 hover:text-emerald-700'
                      }`}
                    >
                      {preset.replace(/_/g, ' ')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Preview Window with Toolbar */}
              <div className="relative rounded-3xl overflow-hidden bg-slate-900 border border-slate-800 flex items-center justify-center p-3 sm:p-6 shadow-inner min-h-[340px]">
                <img
                  src={previewUrl}
                  alt="Scanned Document"
                  className="max-h-[500px] w-auto max-w-full object-contain rounded-xl shadow-2xl bg-white"
                />

                {/* Quick Adjust Tools on Top Corner */}
                <div className="absolute top-4 right-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRotate}
                    className="p-2.5 rounded-xl bg-black/70 hover:bg-black/90 text-white backdrop-blur-md transition shadow-md flex items-center gap-1 text-xs font-bold"
                    title="Rotate 90 degrees"
                  >
                    <RotateCw className="w-4 h-4" />
                    <span className="hidden sm:inline">Rotate</span>
                  </button>

                  {manualCropSource && (
                    <button
                      type="button"
                      onClick={() => setShowManualCrop(true)}
                      className="p-2.5 rounded-xl bg-black/70 hover:bg-black/90 text-white backdrop-blur-md transition shadow-md flex items-center gap-1 text-xs font-bold"
                      title="Adjust 4 corners"
                    >
                      <Crop className="w-4 h-4 text-emerald-400" />
                      <span className="hidden sm:inline">Adjust Corners</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Filter Selection Tabs */}
              <div className="bg-slate-50 p-4 rounded-3xl border border-slate-200/80 space-y-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-slate-800 uppercase tracking-wider">
                    Scan Enhancement Mode
                  </label>
                  <span className="text-[11px] text-slate-500 font-medium">
                    Adjusts contrast & removes page shadows
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setFilter('bw')}
                    className={`py-2.5 px-3 rounded-2xl text-xs font-bold border transition flex flex-col items-center gap-1 cursor-pointer ${
                      filter === 'bw'
                        ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>Clean B&amp;W Document</span>
                    <span className="text-[10px] font-normal opacity-80">Best for Xerox &amp; Text</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFilter('enhanced')}
                    className={`py-2.5 px-3 rounded-2xl text-xs font-bold border transition flex flex-col items-center gap-1 cursor-pointer ${
                      filter === 'enhanced'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>Magic Color</span>
                    <span className="text-[10px] font-normal opacity-80">Vibrant &amp; Shadow-Free</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFilter('original')}
                    className={`py-2.5 px-3 rounded-2xl text-xs font-bold border transition flex flex-col items-center gap-1 cursor-pointer ${
                      filter === 'original'
                        ? 'bg-slate-700 text-white border-slate-700 shadow-md'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>Original Photo</span>
                    <span className="text-[10px] font-normal opacity-80">Raw Camera Colors</span>
                  </button>
                </div>

                {/* Fine Controls (Sliders) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div>
                    <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                      <span>Contrast</span>
                      <span className="font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                        {contrast.toFixed(1)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.8"
                      max="2.5"
                      step="0.1"
                      value={contrast}
                      onChange={(e) => setContrast(parseFloat(e.target.value))}
                      className="w-full accent-emerald-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                      <span>Brightness / Whitening</span>
                      <span className="font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                        {brightness > 0 ? `+${brightness}` : brightness}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="-50"
                      max="50"
                      step="5"
                      value={brightness}
                      onChange={(e) => setBrightness(parseInt(e.target.value))}
                      className="w-full accent-emerald-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* PRIMARY ACTION BUTTONS */}
              <div className="space-y-3 pt-2">
                {/* If called from Upload or other workflow, show primary Add to Order button */}
                {onSaveDocument && (
                  <button
                    type="button"
                    onClick={handleUseInOrder}
                    className="w-full py-4 px-6 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-2xl transition shadow-lg shadow-indigo-100 flex items-center justify-center gap-2 text-base cursor-pointer"
                  >
                    <CheckCircle2 className="w-5 h-5" />
                    <span>
                      {saveButtonLabel || `Use "${sanitizeFileName(docName)}" in Print Order`}
                    </span>
                  </button>
                )}

                {/* Standalone Save Actions */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <button
                    type="button"
                    onClick={resetCapture}
                    className="py-3 px-4 bg-white border-2 border-slate-200 hover:bg-slate-50 text-slate-700 font-bold rounded-2xl transition flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Retake</span>
                  </button>

                  <button
                    type="button"
                    onClick={downloadPDF}
                    className="py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl transition shadow-md shadow-emerald-100 flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Save as PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => downloadImage('jpg')}
                    className="py-3 px-4 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-2xl transition shadow-md shadow-slate-200 flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Save as JPG</span>
                  </button>

                  <button
                    type="button"
                    onClick={printDocument}
                    className="py-3 px-4 bg-white border-2 border-indigo-200 hover:bg-indigo-50 text-indigo-700 font-bold rounded-2xl transition flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-indigo-600" />
                    <span>Print Direct</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
