import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { trackToolOpen } from '../services/analyticsService';
import { ToolsLayout, ToolCategory } from './ToolsLayout';
import { ATTIRE_CATALOG } from '../data/passportAttireCatalog';
import type { BrowserPdfToolId } from '../components/tools/BrowserPdfExtraTools';
import type { BrowserImageToolId } from '../components/tools/BrowserImageExtraTools';
import type { BrowserCalcToolId } from '../components/tools/BrowserPrintCalculators';
import type { BrowserPrintableToolId } from '../components/tools/BrowserPrintableGenerators';
import type { BrowserDtpToolId } from '../components/tools/BrowserTextAndColorTools';

const MergePDFTool = lazy(() => import('../components/PDFTools').then((m) => ({ default: m.MergePDFTool })));
const SplitPDFTool = lazy(() => import('../components/PDFTools').then((m) => ({ default: m.SplitPDFTool })));
const SmartIDPrintTool = lazy(() => import('../components/SmartIDPrintTool').then((m) => ({ default: m.SmartIDPrintTool })));
const QuickReceiptTool = lazy(() => import('../components/QuickReceiptTool').then((m) => ({ default: m.QuickReceiptTool })));
const QRGeneratorTool = lazy(() => import('../components/OtherTools').then((m) => ({ default: m.QRGeneratorTool })));
const BarcodeGeneratorTool = lazy(() => import('../components/OtherTools').then((m) => ({ default: m.BarcodeGeneratorTool })));
const ImageToPDFTool = lazy(() => import('../components/OtherTools').then((m) => ({ default: m.ImageToPDFTool })));
const RotatePDFTool = lazy(() => import('../components/OtherTools').then((m) => ({ default: m.RotatePDFTool })));
const WatermarkPDFTool = lazy(() => import('../components/OtherTools').then((m) => ({ default: m.WatermarkPDFTool })));
const CompressPDFTool = lazy(() => import('../components/OtherTools').then((m) => ({ default: m.CompressPDFTool })));
const ImageCompressorTool = lazy(() => import('../components/OtherTools').then((m) => ({ default: m.ImageCompressorTool })));
const PassportPhotoTool = lazy(() => import('../components/OtherTools').then((m) => ({ default: m.PassportPhotoTool })));
const DigitalSignatureTool = lazy(() => import('../components/OtherTools').then((m) => ({ default: m.DigitalSignatureTool })));
const CVBuilderTool = lazy(() => import('../components/CVBuilderTool').then((m) => ({ default: m.CVBuilderTool })));
const RemovePDFPasswordTool = lazy(() => import('../components/RemovePDFPasswordTool').then((m) => ({ default: m.RemovePDFPasswordTool })));
const DocumentScannerTool = lazy(() => import('../components/DocumentScannerTool').then((m) => ({ default: m.DocumentScannerTool })));
const AIPassportImageMaker = lazy(() => import('../components/AIPassportImageMaker').then((m) => ({ default: m.AIPassportImageMaker })));
const PdfToImageTool = lazy(() => import('../components/JellyPdfTools').then((m) => ({ default: m.PdfToImageTool })));
const OrganizePdfTool = lazy(() => import('../components/JellyPdfTools').then((m) => ({ default: m.OrganizePdfTool })));
const PdfPageNumbersTool = lazy(() => import('../components/JellyPdfTools').then((m) => ({ default: m.PdfPageNumbersTool })));
const PdfNupTool = lazy(() => import('../components/JellyPdfTools').then((m) => ({ default: m.PdfNupTool })));
const PdfGrayscaleTool = lazy(() => import('../components/JellyPdfTools').then((m) => ({ default: m.PdfGrayscaleTool })));
const PdfToTextTool = lazy(() => import('../components/JellyPdfTools').then((m) => ({ default: m.PdfToTextTool })));
const ImageConverterResizerTool = lazy(() => import('../components/JellyImageAndPrintTools').then((m) => ({ default: m.ImageConverterResizerTool })));
const ImageEditorTool = lazy(() => import('../components/JellyImageAndPrintTools').then((m) => ({ default: m.ImageEditorTool })));
const TextToPdfTool = lazy(() => import('../components/JellyImageAndPrintTools').then((m) => ({ default: m.TextToPdfTool })));
const PrintSizeCalculatorTool = lazy(() => import('../components/JellyImageAndPrintTools').then((m) => ({ default: m.PrintSizeCalculatorTool })));
const BrowserPdfExtraTool = lazy(() => import('../components/tools/BrowserPdfExtraTools').then((m) => ({ default: m.BrowserPdfExtraTool })));
const BrowserImageExtraTool = lazy(() => import('../components/tools/BrowserImageExtraTools').then((m) => ({ default: m.BrowserImageExtraTool })));
const BrowserPrintCalculatorTool = lazy(() => import('../components/tools/BrowserPrintCalculators').then((m) => ({ default: m.BrowserPrintCalculatorTool })));
const BrowserPrintableGeneratorTool = lazy(() => import('../components/tools/BrowserPrintableGenerators').then((m) => ({ default: m.BrowserPrintableGeneratorTool })));
const BrowserTextAndColorTool = lazy(() => import('../components/tools/BrowserTextAndColorTools').then((m) => ({ default: m.BrowserTextAndColorTool })));
import {
  Search,
  Layers,
  Scissors,
  Minimize2,
  RotateCw,
  PenTool,
  Droplets,
  KeyRound,
  FileImage,
  ArrowUpDown,
  Hash,
  Grid2x2,
  Contrast,
  FileText,
  FileType,
  ScanLine,
  Image as ImageIcon,
  SlidersHorizontal,
  RefreshCw,
  UserSquare2,
  Camera,
  CreditCard,
  QrCode,
  Barcode,
  Receipt,
  FileBadge,
  Calculator,
  X,
  ArrowDownUp,
  CopyPlus,
  FilePlus2,
  Info,
  Crop,
  AlignJustify,
  Maximize2,
  BookOpen,
  FileCode,
  Table,
  FileSpreadsheet,
  FlipHorizontal,
  Frame,
  SunMoon,
  Sparkles,
  Focus,
  Stamp,
  Ruler,
  Palette,
  EyeOff,
  Circle,
  LayoutGrid,
  Grid3x3,
  Code2,
  Sun,
  ShieldCheck,
  Scale,
  Percent,
  IndianRupee,
  Package,
  Droplet,
  BookMarked,
  Ratio,
  ArrowLeftRight,
  Wifi,
  Smartphone,
  MessageCircle,
  Contact,
  Truck,
  BadgeCheck,
  Megaphone,
  Award,
  Tag,
  Calendar,
  Clock,
  FileCheck2,
  Ticket,
  Type,
  CaseSensitive,
  Eraser,
  ListOrdered,
  Replace,
  GitCompare,
  Lock,
  ScanQrCode,
  CheckSquare,
  Braces,
  ArrowRight,
  Star,
} from 'lucide-react';

type ToolSectionId = 'pdf' | 'image' | 'calc' | 'printables' | 'dtp';

type ToolEngine =
  | { kind: 'legacy' }
  | { kind: 'pdf-extra'; toolId: BrowserPdfToolId }
  | { kind: 'image-extra'; toolId: BrowserImageToolId }
  | { kind: 'calc'; toolId: BrowserCalcToolId }
  | { kind: 'printable'; toolId: BrowserPrintableToolId }
  | { kind: 'dtp'; toolId: BrowserDtpToolId };

interface ToolItem {
  id: string;
  slug: string;
  title: string;
  desc: string;
  category: ToolSectionId;
  icon: React.ComponentType<{ className?: string }>;
  keywords: string;
  planNote?: string;
  engine: ToolEngine;
}

const ALL_TOOLS: ToolItem[] = [
  // ======================== PDF & DOCS (26 TOOLS) ========================
  { id: 'Merge PDF', slug: 'merge-pdf', title: 'Merge PDF', desc: 'Combine multiple PDFs into one file.', category: 'pdf', icon: Layers, keywords: 'combine join pdf', engine: { kind: 'legacy' } },
  { id: 'Split PDF', slug: 'split-pdf', title: 'Split PDF', desc: 'Extract specific pages into a new PDF.', category: 'pdf', icon: Scissors, keywords: 'cut extract range pdf', engine: { kind: 'legacy' } },
  { id: 'Compress PDF', slug: 'compress-pdf', title: 'Compress PDF', desc: 'Shrink PDF to your exact target MB.', category: 'pdf', icon: Minimize2, keywords: 'reduce size mb shrink', engine: { kind: 'legacy' } },
  { id: 'Organize PDF', slug: 'organize-pdf', title: 'Organize & Delete Pages', desc: 'Reorder, rotate, or delete individual pages.', category: 'pdf', icon: ArrowUpDown, keywords: 'reorder delete sort pages', engine: { kind: 'legacy' } },
  { id: 'PDF N-Up', slug: 'pdf-nup', title: '2-Up / 4-Up Print Sheet', desc: 'Fit 2 or 4 pages per A4 sheet to save paper.', category: 'pdf', icon: Grid2x2, keywords: 'booklet slides multiple pages per sheet', engine: { kind: 'legacy' } },
  { id: 'PDF to Image', slug: 'pdf-to-image', title: 'PDF to Images', desc: 'Export PDF pages as JPG, PNG, or WebP.', category: 'pdf', icon: FileImage, keywords: 'convert jpg png export pages', engine: { kind: 'legacy' } },
  { id: 'PDF Grayscale', slug: 'pdf-grayscale', title: 'PDF to Grayscale (B&W)', desc: 'Convert color PDFs to crisp black & white.', category: 'pdf', icon: Contrast, keywords: 'black white monochrome bw', engine: { kind: 'legacy' } },
  { id: 'Page Numbers', slug: 'pdf-page-numbers', title: 'Add Page Numbers', desc: 'Stamp clean page numbers on every page.', category: 'pdf', icon: Hash, keywords: 'numbering footer header', engine: { kind: 'legacy' } },
  { id: 'Rotate PDF', slug: 'rotate-pdf', title: 'Rotate PDF', desc: 'Rotate pages to portrait or landscape.', category: 'pdf', icon: RotateCw, keywords: 'orientation turn', engine: { kind: 'legacy' } },
  { id: 'Sign PDF', slug: 'sign-pdf', title: 'Sign PDF', desc: 'Draw and place your signature on a PDF.', category: 'pdf', icon: PenTool, keywords: 'esign signature stamp', engine: { kind: 'legacy' } },
  { id: 'Watermark PDF', slug: 'watermark-pdf', title: 'Watermark PDF', desc: 'Add custom text watermark across pages.', category: 'pdf', icon: Droplets, keywords: 'stamp draft confidential', engine: { kind: 'legacy' } },
  { id: 'Remove PDF Password', slug: 'remove-password', title: 'Unlock PDF', desc: 'Remove password protection before printing.', category: 'pdf', icon: KeyRound, keywords: 'decrypt unlock password', engine: { kind: 'legacy' } },
  { id: 'PDF to Text', slug: 'pdf-to-text', title: 'PDF to Text', desc: 'Extract copyable text from any PDF.', category: 'pdf', icon: FileText, keywords: 'copy txt extract words', engine: { kind: 'legacy' } },
  { id: 'Text to PDF', slug: 'text-to-pdf', title: 'Text / Notes to PDF', desc: 'Turn pasted text into a printable A4 PDF.', category: 'pdf', icon: FileType, keywords: 'notes write document', engine: { kind: 'legacy' } },
  { id: 'Reverse PDF Pages', slug: 'pdf-reverse', title: 'Reverse PDF Order', desc: 'Flip page order from last to first for face-up trays.', category: 'pdf', icon: ArrowDownUp, keywords: 'reverse invert back to front tray pdf', engine: { kind: 'pdf-extra', toolId: 'pdf-reverse' } },
  { id: 'PDF Odd / Even Split', slug: 'pdf-odd-even', title: 'Odd / Even Page Split', desc: 'Split odd and even pages for manual duplex printing.', category: 'pdf', icon: Scissors, keywords: 'odd even manual duplex front back pdf', engine: { kind: 'pdf-extra', toolId: 'pdf-odd-even' } },
  { id: 'Duplicate PDF Pages', slug: 'pdf-duplicate', title: 'Duplicate PDF Pages', desc: 'Repeat each page or the whole PDF multiple times.', category: 'pdf', icon: CopyPlus, keywords: 'copies clone repeat pages pdf', engine: { kind: 'pdf-extra', toolId: 'pdf-duplicate' } },
  { id: 'Insert Blank Pages', slug: 'pdf-add-blank', title: 'Insert Blank Pages', desc: 'Add blank separator or duplex filler sheets into a PDF.', category: 'pdf', icon: FilePlus2, keywords: 'blank empty page separator duplex pdf', engine: { kind: 'pdf-extra', toolId: 'pdf-add-blank' } },
  { id: 'PDF Metadata Editor', slug: 'pdf-metadata', title: 'PDF Metadata & Info', desc: 'Inspect or edit title, author, subject, and keywords.', category: 'pdf', icon: Info, keywords: 'properties author title clean metadata pdf', engine: { kind: 'pdf-extra', toolId: 'pdf-metadata' } },
  { id: 'Crop PDF Margins', slug: 'pdf-crop-margins', title: 'Crop PDF Margins', desc: 'Trim extra whitespace from top, bottom, left, and right.', category: 'pdf', icon: Crop, keywords: 'trim border margins whitespace pdf', engine: { kind: 'pdf-extra', toolId: 'pdf-crop-margins' } },
  { id: 'PDF Header & Footer', slug: 'pdf-header-footer', title: 'Header & Footer Stamp', desc: 'Add custom shop name, date, or footer text on every page.', category: 'pdf', icon: AlignJustify, keywords: 'header footer stamp shop branding pdf', engine: { kind: 'pdf-extra', toolId: 'pdf-header-footer' } },
  { id: 'Resize PDF Paper Size', slug: 'pdf-resize-paper', title: 'Resize PDF Paper Size', desc: 'Scale any PDF cleanly onto A4, A3, A5, Letter, or Legal.', category: 'pdf', icon: Maximize2, keywords: 'scale fit a4 a3 legal letter resize pdf', engine: { kind: 'pdf-extra', toolId: 'pdf-resize-paper' } },
  { id: 'PDF Booklet Imposer', slug: 'pdf-booklet', title: 'Booklet Saddle-Stitch', desc: 'Impose pages in 2-up booklet order ready to fold & staple.', category: 'pdf', icon: BookOpen, keywords: 'booklet saddle stitch magazine fold staple pdf', engine: { kind: 'pdf-extra', toolId: 'pdf-booklet' } },
  { id: 'Markdown to PDF', slug: 'markdown-to-pdf', title: 'Markdown to PDF', desc: 'Convert Markdown headings & lists into a neat A4 PDF.', category: 'pdf', icon: FileCode, keywords: 'md markdown convert document pdf', engine: { kind: 'pdf-extra', toolId: 'markdown-to-pdf' } },
  { id: 'CSV Table to PDF', slug: 'csv-to-pdf', title: 'CSV / Sheet to PDF', desc: 'Format comma-separated table data into a printable PDF.', category: 'pdf', icon: Table, keywords: 'csv excel table spreadsheet report pdf', engine: { kind: 'pdf-extra', toolId: 'csv-to-pdf' } },
  { id: 'Ruled / Graph Paper PDF', slug: 'blank-ruled-pdf', title: 'Ruled, Grid & Dot PDF', desc: 'Generate lined, graph, dot-grid, or music sheet A4 PDFs.', category: 'pdf', icon: FileSpreadsheet, keywords: 'notebook lined graph grid dot blank paper pdf', engine: { kind: 'pdf-extra', toolId: 'blank-ruled-pdf' } },

  // ======================== IMAGE & PHOTO (25 TOOLS) ========================
  { id: 'AI Passport Maker', slug: 'ai-passport', title: 'AI Passport Studio', desc: 'Free background removal, Face Enhance, 34 real studio dresses & direct print sheet.', category: 'image', icon: Camera, keywords: 'ai passport studio suit coat dress saree kurti background remove color enhance free', engine: { kind: 'legacy' } },
  { id: 'Image to PDF', slug: 'image-to-pdf', title: 'Image to PDF', desc: 'Combine JPG or PNG photos into one PDF.', category: 'image', icon: ImageIcon, keywords: 'jpg png convert pdf', engine: { kind: 'legacy' } },
  { id: 'Image Editor', slug: 'image-editor', title: 'Photo Editor', desc: 'Crop, rotate, brighten, or convert to B&W.', category: 'image', icon: SlidersHorizontal, keywords: 'crop filter brightness contrast edit photo', engine: { kind: 'legacy' } },
  { id: 'Image Converter', slug: 'image-converter', title: 'Image Converter & Resizer', desc: 'Convert JPG/PNG/WebP & resize to print sizes.', category: 'image', icon: RefreshCw, keywords: 'resize dimensions dpi format', engine: { kind: 'legacy' } },
  { id: 'Image Compressor', slug: 'image-compressor', title: 'Image Compressor', desc: 'Reduce photo file size for forms & uploads.', category: 'image', icon: Minimize2, keywords: 'kb shrink photo', engine: { kind: 'legacy' } },
  { id: 'Scan Document', slug: 'scan-document', title: 'Scan Document', desc: 'Perspective crop & whiten paper photos.', category: 'image', icon: ScanLine, keywords: 'camera scan whiteboard receipt', engine: { kind: 'legacy' } },
  { id: 'Passport Photo', slug: 'passport-photo', title: 'Passport Photo Sheet', desc: 'Arrange passport photos on a 4×6 print sheet.', category: 'image', icon: UserSquare2, keywords: 'visa id photo grid', engine: { kind: 'legacy' } },
  { id: 'Flip & Mirror Image', slug: 'img-flip-mirror', title: 'Flip & Mirror (Sublimation)', desc: 'Mirror images horizontally or vertically for heat-press & mugs.', category: 'image', icon: FlipHorizontal, keywords: 'mirror flip t-shirt mug sublimation transfer', engine: { kind: 'image-extra', toolId: 'img-flip-mirror' } },
  { id: 'Aspect Ratio Crop', slug: 'img-aspect-crop', title: 'Print Aspect Ratio Crop', desc: 'Center-crop photos cleanly to 4×6, 5×7, 8×10, A4, or 1:1.', category: 'image', icon: Crop, keywords: 'crop 4x6 5x7 8x10 ratio photo frame', engine: { kind: 'image-extra', toolId: 'img-aspect-crop' } },
  { id: 'Photo Border & Frame', slug: 'img-polaroid-border', title: 'Photo Border & Polaroid', desc: 'Add clean white margins or Polaroid frames before printing.', category: 'image', icon: Frame, keywords: 'border polaroid white frame margin photo', engine: { kind: 'image-extra', toolId: 'img-polaroid-border' } },
  { id: 'Invert / Negative Photo', slug: 'img-invert', title: 'Color Invert / Negative', desc: 'Invert photo colors for stencils, films, or dark scans.', category: 'image', icon: SunMoon, keywords: 'invert negative film stencil reverse color', engine: { kind: 'image-extra', toolId: 'img-invert' } },
  { id: 'Sepia & Vintage Filter', slug: 'img-sepia', title: 'Sepia & Vintage Tone', desc: 'Apply warm archival sepia tone to portraits & prints.', category: 'image', icon: Sparkles, keywords: 'sepia vintage retro warm photo filter', engine: { kind: 'image-extra', toolId: 'img-sepia' } },
  { id: 'Sharpen Print Photo', slug: 'img-sharpen', title: 'Print Photo Sharpener', desc: 'Boost edge crispness for blurry phone photos before printing.', category: 'image', icon: Focus, keywords: 'sharpen crisp enhance clarity blurry photo', engine: { kind: 'image-extra', toolId: 'img-sharpen' } },
  { id: 'Pure B&W Threshold', slug: 'img-threshold-bw', title: 'Pure B&W Scan Cleaner', desc: 'Remove gray backgrounds from phone photos of documents.', category: 'image', icon: Contrast, keywords: 'threshold pure black white photocopy clean document', engine: { kind: 'image-extra', toolId: 'img-threshold-bw' } },
  { id: 'Image Watermark', slug: 'img-watermark', title: 'Photo Proof Watermark', desc: 'Stamp tiled proof or studio watermark across customer photos.', category: 'image', icon: Stamp, keywords: 'watermark proof copyright studio stamp image', engine: { kind: 'image-extra', toolId: 'img-watermark' } },
  { id: 'Print DPI Checker', slug: 'img-dpi-check', title: 'Photo DPI Quality Checker', desc: 'Check if a photo is sharp enough for 4×6, A4, A3, or posters.', category: 'image', icon: Ruler, keywords: 'dpi ppi resolution check sharp blurry print', engine: { kind: 'image-extra', toolId: 'img-dpi-check' } },
  { id: 'Color Palette Extractor', slug: 'img-color-palette', title: 'Logo Color Palette Picker', desc: 'Extract dominant HEX & RGB brand colors from any logo.', category: 'image', icon: Palette, keywords: 'palette hex rgb dominant brand color logo', engine: { kind: 'image-extra', toolId: 'img-color-palette' } },
  { id: 'Blur & Redact Privacy', slug: 'img-blur-redact', title: 'Blur / Redact Sensitive Area', desc: 'Quickly mask phone numbers or ID digits on document photos.', category: 'image', icon: EyeOff, keywords: 'blur hide redact mask privacy aadhaar phone', engine: { kind: 'image-extra', toolId: 'img-blur-redact' } },
  { id: 'Circle Badge Crop', slug: 'img-circle-crop', title: 'Round Badge & Sticker Crop', desc: 'Cut any photo into a transparent PNG circle for stickers/buttons.', category: 'image', icon: Circle, keywords: 'circle round sticker button badge avatar png', engine: { kind: 'image-extra', toolId: 'img-circle-crop' } },
  { id: 'Photo Grid Collage', slug: 'img-grid-collage', title: '2×2 / 3×3 Photo Collage', desc: 'Pack multiple customer photos neatly onto one print sheet.', category: 'image', icon: LayoutGrid, keywords: 'collage grid contact sheet multiple photos', engine: { kind: 'image-extra', toolId: 'img-grid-collage' } },
  { id: 'Multi-Page Poster Tiler', slug: 'img-poster-tile', title: 'A4 Multi-Page Poster Tiler', desc: 'Split one big image into 2×2 or 3×3 A4 PDF tiles to tape together.', category: 'image', icon: Grid3x3, keywords: 'poster rasterbator tile banner giant a4 split', engine: { kind: 'image-extra', toolId: 'img-poster-tile' } },
  { id: 'SVG to High-Res PNG', slug: 'svg-to-png', title: 'SVG to High-Res PNG', desc: 'Rasterize vector SVG logos up to 4× resolution for printing.', category: 'image', icon: FileImage, keywords: 'svg png vector logo high resolution convert', engine: { kind: 'image-extra', toolId: 'svg-to-png' } },
  { id: 'Image to Base64', slug: 'img-to-base64', title: 'Image to Base64 Data URL', desc: 'Encode any image into a ready-to-embed Base64 string.', category: 'image', icon: Code2, keywords: 'base64 data url html embed encode image', engine: { kind: 'image-extra', toolId: 'img-to-base64' } },
  { id: 'Auto Brighten Dark Scan', slug: 'img-brightness-fix', title: 'Fix Dark Photo / Scan', desc: 'Lift shadows, brightness, and contrast for dim phone photos.', category: 'image', icon: Sun, keywords: 'brighten exposure contrast dark photo fix', engine: { kind: 'image-extra', toolId: 'img-brightness-fix' } },
  { id: 'EXIF Metadata Stripper', slug: 'img-strip-exif', title: 'Strip Photo EXIF & GPS', desc: 'Remove camera model, date, and GPS location before sharing.', category: 'image', icon: ShieldCheck, keywords: 'exif gps strip privacy clean metadata photo', engine: { kind: 'image-extra', toolId: 'img-strip-exif' } },

  // ======================== PRINT CALCULATORS (17 TOOLS) ========================
  { id: 'Print Calculator', slug: 'print-calculator', title: 'Print Sheet & DPI Calculator', desc: 'Estimate sheets, cost, and 300 DPI sizes.', category: 'calc', icon: Calculator, keywords: 'paper size a4 a3 cost', engine: { kind: 'legacy' } },
  { id: 'Paper Size Reference', slug: 'calc-paper-sizes', title: 'A0–A6 & Letter Size Chart', desc: 'Instant mm, inch, and 300 DPI pixel chart for standard papers.', category: 'calc', icon: Ruler, keywords: 'a0 a1 a2 a3 a4 a5 a6 letter legal dimensions', engine: { kind: 'calc', toolId: 'calc-paper-sizes' } },
  { id: 'Book Spine Calculator', slug: 'calc-book-spine', title: 'Book Spine Width Calculator', desc: 'Calculate exact spine mm from page count & paper GSM.', category: 'calc', icon: BookOpen, keywords: 'spine binding thesis book cover width mm', engine: { kind: 'calc', toolId: 'calc-book-spine' } },
  { id: 'GSM Weight & Parcel Calc', slug: 'calc-gsm-weight', title: 'Paper GSM & Parcel Weight', desc: 'Compute total paper weight in kg for courier shipping.', category: 'calc', icon: Scale, keywords: 'gsm weight parcel courier sheets ream kg', engine: { kind: 'calc', toolId: 'calc-gsm-weight' } },
  { id: 'Bleed & Trim Calculator', slug: 'calc-bleed-trim', title: 'Bleed, Trim & Safe Area', desc: 'Get exact artwork size with 3mm bleed & safe margins.', category: 'calc', icon: Crop, keywords: 'bleed trim safe margin prepress offset', engine: { kind: 'calc', toolId: 'calc-bleed-trim' } },
  { id: 'Print Profit Margin', slug: 'calc-profit-margin', title: 'Job Profit & Margin Calc', desc: 'Calculate profit per job, margin %, and markup instantly.', category: 'calc', icon: Percent, keywords: 'profit margin markup pricing quote shop', engine: { kind: 'calc', toolId: 'calc-profit-margin' } },
  { id: 'GST Tax Calculator', slug: 'calc-gst-tax', title: 'GST Add / Reverse Calc', desc: 'Split CGST + SGST (5%, 12%, 18%) for print & stationery bills.', category: 'calc', icon: IndianRupee, keywords: 'gst cgst sgst tax invoice billing india', engine: { kind: 'calc', toolId: 'calc-gst-tax' } },
  { id: 'Flex & Banner Sq.Ft Calc', slug: 'calc-banner-sqft', title: 'Flex / Vinyl Sq.Ft Estimator', desc: 'Price flex banners, star flex, and vinyl boards by feet/inches.', category: 'calc', icon: Maximize2, keywords: 'flex banner vinyl sqft hoarding signage rate', engine: { kind: 'calc', toolId: 'calc-banner-sqft' } },
  { id: 'Sticker / Card Sheet Yield', slug: 'calc-sticker-yield', title: 'Cards & Stickers Per Sheet', desc: 'See how many business cards or labels fit on A4 / A3 / SRA3.', category: 'calc', icon: Grid3x3, keywords: 'imposition yield business card sticker labels sheet', engine: { kind: 'calc', toolId: 'calc-sticker-yield' } },
  { id: 'Ream & Stock Estimator', slug: 'calc-ream-stock', title: 'Paper Ream Stock Planner', desc: 'Calculate reams (500 sheets) and packs needed for bulk orders.', category: 'calc', icon: Package, keywords: 'ream stock sheets bulk order inventory', engine: { kind: 'calc', toolId: 'calc-ream-stock' } },
  { id: 'Ink & Toner Cost / Page', slug: 'calc-ink-cost', title: 'Ink / Toner Cost Per Page', desc: 'Find real cost per page from cartridge price & page yield.', category: 'calc', icon: Droplet, keywords: 'ink toner cartridge yield cost per page', engine: { kind: 'calc', toolId: 'calc-ink-cost' } },
  { id: 'Binding & Lamination Quote', slug: 'calc-binding-cost', title: 'Spiral / Soft / Hard Binding', desc: 'Quote multi-copy printing + binding + lamination totals.', category: 'calc', icon: BookMarked, keywords: 'spiral comb wiro hardbound thesis lamination quote', engine: { kind: 'calc', toolId: 'calc-binding-cost' } },
  { id: 'Photo Aspect & Frame Calc', slug: 'calc-photo-ratio', title: 'Photo Aspect Ratio & Scale', desc: 'Scale widths & heights proportionally without stretching.', category: 'calc', icon: Ratio, keywords: 'aspect ratio resize scale frame proportion', engine: { kind: 'calc', toolId: 'calc-photo-ratio' } },
  { id: 'Pixels ↔ mm / inch (DPI)', slug: 'calc-px-mm-dpi', title: 'Pixels ↔ mm / inch Converter', desc: 'Convert between pixels, millimeters, and inches at any DPI.', category: 'calc', icon: ArrowLeftRight, keywords: 'px mm inch cm dpi ppi converter', engine: { kind: 'calc', toolId: 'calc-px-mm-dpi' } },
  { id: 'Duplex Paper & Cost Saver', slug: 'calc-duplex-saver', title: 'Double-Sided Paper Saver', desc: 'Compare single-sided vs duplex sheet usage and savings.', category: 'calc', icon: Layers, keywords: 'duplex double sided sheets savings eco', engine: { kind: 'calc', toolId: 'calc-duplex-saver' } },
  { id: 'Print Length Converter', slug: 'calc-unit-length', title: 'mm / cm / in / ft / pt Tool', desc: 'Convert millimeters, cm, inches, feet, and typography points.', category: 'calc', icon: Ruler, keywords: 'unit length mm cm inch feet points pt', engine: { kind: 'calc', toolId: 'calc-unit-length' } },
  { id: 'Amount in Words (INR)', slug: 'calc-num-words', title: 'Invoice Amount in Words', desc: 'Convert ₹ numbers into Indian Rupees words for bills & cheques.', category: 'calc', icon: IndianRupee, keywords: 'rupees words cheque invoice amount indian', engine: { kind: 'calc', toolId: 'calc-num-words' } },

  // ======================== QR, SIGNS & PRINTABLES (19 TOOLS) ========================
  { id: 'Smart ID Print', slug: 'smart-id-print', title: 'ID Card Print Layout', desc: 'Align front & back ID cards cleanly on A4.', category: 'printables', icon: CreditCard, keywords: 'aadhaar pan driving license', engine: { kind: 'legacy' } },
  { id: 'QR Code Generator', slug: 'qr-generator', title: 'QR Code Generator', desc: 'Generate print-ready QR codes for links or Wi-Fi.', category: 'printables', icon: QrCode, keywords: 'qr scan code', engine: { kind: 'legacy' } },
  { id: 'Barcode Generator', slug: 'barcode-generator', title: 'Barcode Generator', desc: 'Create clean product & label barcodes.', category: 'printables', icon: Barcode, keywords: 'ean code128 label', engine: { kind: 'legacy' } },
  { id: 'Quick Receipt', slug: 'quick-receipt', title: 'Quick Receipt Maker', desc: 'Create thermal or A4 customer print bills.', category: 'printables', icon: Receipt, keywords: 'bill invoice shop', engine: { kind: 'legacy' } },
  { id: 'CV Builder', slug: 'cv-builder', title: 'Resume / CV Builder', desc: 'Build a clean printable resume PDF.', category: 'printables', icon: FileBadge, keywords: 'resume biodata job', engine: { kind: 'legacy' } },
  { id: 'Wi-Fi QR Poster', slug: 'gen-wifi-qr', title: 'Wi-Fi Guest QR Poster', desc: 'Create a printable Wi-Fi scan card for shop or cafe tables.', category: 'printables', icon: Wifi, keywords: 'wifi qr poster password scan guest', engine: { kind: 'printable', toolId: 'gen-wifi-qr' } },
  { id: 'UPI Payment QR Standee', slug: 'gen-upi-qr', title: 'UPI Payment QR Standee', desc: 'Generate a clean GPay/PhonePe/Paytm counter QR standee.', category: 'printables', icon: Smartphone, keywords: 'upi gpay phonepe paytm qr payment standee', engine: { kind: 'printable', toolId: 'gen-upi-qr' } },
  { id: 'WhatsApp Chat QR Sign', slug: 'gen-whatsapp-qr', title: 'WhatsApp Print-Order QR', desc: 'Let customers scan to send files straight to your WhatsApp.', category: 'printables', icon: MessageCircle, keywords: 'whatsapp qr chat send files counter sign', engine: { kind: 'printable', toolId: 'gen-whatsapp-qr' } },
  { id: 'vCard Contact QR', slug: 'gen-vcard-qr', title: 'vCard Contact QR Card', desc: 'Printable QR that saves your shop contact into any phone.', category: 'printables', icon: Contact, keywords: 'vcard contact save phone qr business', engine: { kind: 'printable', toolId: 'gen-vcard-qr' } },
  { id: 'Shipping Address Label', slug: 'gen-shipping-label', title: 'Courier Shipping Label', desc: 'Print clean To / From courier labels ready to tape on parcels.', category: 'printables', icon: Truck, keywords: 'shipping courier parcel address label to from', engine: { kind: 'printable', toolId: 'gen-shipping-label' } },
  { id: 'Event Name Badge Sheet', slug: 'gen-name-badge', title: 'Event Name Badge Sheet', desc: 'Generate a 6-up printable visitor or conference badge sheet.', category: 'printables', icon: BadgeCheck, keywords: 'name badge visitor event lanyard conference', engine: { kind: 'printable', toolId: 'gen-name-badge' } },
  { id: 'Shop Counter Sign Maker', slug: 'gen-shop-sign', title: 'A4 Shop Notice & Sign', desc: 'Print bold Open/Closed, CCTV, No Parking, or UPI notices.', category: 'printables', icon: Megaphone, keywords: 'sign notice open closed cctv no parking poster', engine: { kind: 'printable', toolId: 'gen-shop-sign' } },
  { id: 'Certificate Maker', slug: 'gen-certificate', title: 'Printable Certificate', desc: 'Design & print neat participation or merit certificates.', category: 'printables', icon: Award, keywords: 'certificate award diploma appreciation print', engine: { kind: 'printable', toolId: 'gen-certificate' } },
  { id: 'Visiting Card 10-Up Sheet', slug: 'gen-visiting-card', title: 'Visiting Card 10-Up A4', desc: 'Layout 10 identical visiting cards on one A4 sheet to cut.', category: 'printables', icon: CreditCard, keywords: 'visiting business card 10up sheet print cut', engine: { kind: 'printable', toolId: 'gen-visiting-card' } },
  { id: 'Retail Price Tag Sheet', slug: 'gen-price-tags', title: 'Price Tag & Offer Labels', desc: 'Print 12-up bold price tags & discount stickers on A4.', category: 'printables', icon: Tag, keywords: 'price tag mrp offer discount shelf label', engine: { kind: 'printable', toolId: 'gen-price-tags' } },
  { id: 'Monthly Wall Calendar', slug: 'gen-calendar', title: 'Monthly Printable Calendar', desc: 'Generate a clean monthly wall or desk calendar for any year.', category: 'printables', icon: Calendar, keywords: 'calendar monthly planner schedule print', engine: { kind: 'printable', toolId: 'gen-calendar' } },
  { id: 'Class / Shop Timetable', slug: 'gen-timetable', title: 'Weekly Timetable Sheet', desc: 'Build a printable school class or staff shift timetable.', category: 'printables', icon: Clock, keywords: 'timetable schedule weekly class shift', engine: { kind: 'printable', toolId: 'gen-timetable' } },
  { id: 'A4 Print Estimate / Bill', slug: 'gen-invoice', title: 'A4 Estimate & Bill Sheet', desc: 'Create a neat A4 quotation or GST bill ready to print.', category: 'printables', icon: FileCheck2, keywords: 'invoice bill estimate quotation a4 print', engine: { kind: 'printable', toolId: 'gen-invoice' } },
  { id: 'Queue Token Number Sheet', slug: 'gen-token-sheet', title: 'Counter Token Numbers', desc: 'Print cut-out numbered queue tokens (01 to 99) on A4.', category: 'printables', icon: Ticket, keywords: 'token queue counter coupon numbers sheet', engine: { kind: 'printable', toolId: 'gen-token-sheet' } },

  // ======================== DTP & TEXT DESK (14 TOOLS) ========================
  { id: 'Word & Character Counter', slug: 'dtp-word-counter', title: 'Word & Typing Counter', desc: 'Count words, characters, lines, and estimated typed pages.', category: 'dtp', icon: Type, keywords: 'word character line page count dtp typing', engine: { kind: 'dtp', toolId: 'dtp-word-counter' } },
  { id: 'Text Case Converter', slug: 'dtp-case-converter', title: 'Text Case Converter', desc: 'Switch text to UPPERCASE, lowercase, Title Case, or Sentence.', category: 'dtp', icon: CaseSensitive, keywords: 'uppercase lowercase title sentence case text', engine: { kind: 'dtp', toolId: 'dtp-case-converter' } },
  { id: 'Clean Spaces & Line Breaks', slug: 'dtp-clean-spaces', title: 'PDF Copy-Paste Cleaner', desc: 'Fix broken line breaks and extra spaces copied from PDFs.', category: 'dtp', icon: Eraser, keywords: 'clean whitespace line breaks pdf paste fix', engine: { kind: 'dtp', toolId: 'dtp-clean-spaces' } },
  { id: 'Sort & Deduplicate List', slug: 'dtp-dedup-sort', title: 'Sort & Remove Duplicates', desc: 'Sort name/roll lists A–Z and strip duplicate entries fast.', category: 'dtp', icon: ListOrdered, keywords: 'sort alphabetical unique deduplicate names list', engine: { kind: 'dtp', toolId: 'dtp-dedup-sort' } },
  { id: 'Bulk Find & Replace', slug: 'dtp-find-replace', title: 'Bulk Find & Replace', desc: 'Replace words or dates across long copy in one click.', category: 'dtp', icon: Replace, keywords: 'find replace bulk text edit dtp', engine: { kind: 'dtp', toolId: 'dtp-find-replace' } },
  { id: 'Text Proofread Diff', slug: 'dtp-text-diff', title: 'Compare Drafts (Diff)', desc: 'Spot line-by-line edits between old and revised customer text.', category: 'dtp', icon: GitCompare, keywords: 'diff compare revisions proofread changes text', engine: { kind: 'dtp', toolId: 'dtp-text-diff' } },
  { id: 'HEX / RGB / CMYK Converter', slug: 'dtp-cmyk-converter', title: 'HEX / RGB to CMYK Print', desc: 'Convert screen HEX/RGB colors into CMYK print values.', category: 'dtp', icon: Palette, keywords: 'cmyk rgb hex color print offset flex', engine: { kind: 'dtp', toolId: 'dtp-cmyk-converter' } },
  { id: 'Print Contrast Checker', slug: 'dtp-contrast-check', title: 'Text Readability Contrast', desc: 'Check if foreground & background colors will read clearly.', category: 'dtp', icon: Contrast, keywords: 'contrast wcag readability poster sign color', engine: { kind: 'dtp', toolId: 'dtp-contrast-check' } },
  { id: 'Password & PIN Generator', slug: 'dtp-password-gen', title: 'PDF Password & PIN Gen', desc: 'Generate strong random passwords or numeric PINs locally.', category: 'dtp', icon: Lock, keywords: 'password pin random generator wifi pdf', engine: { kind: 'dtp', toolId: 'dtp-password-gen' } },
  { id: 'QR Code Image Reader', slug: 'dtp-qr-scanner', title: 'QR Code Image Decoder', desc: 'Upload any QR screenshot to read its URL, UPI, or Wi-Fi text.', category: 'dtp', icon: ScanQrCode, keywords: 'qr decode scan read screenshot upi url', engine: { kind: 'dtp', toolId: 'dtp-qr-scanner' } },
  { id: 'Print Page Range Expander', slug: 'dtp-page-range', title: 'Page Range & Booklet Helper', desc: 'Expand "1-5, 8, 12-15" into exact page count & odd/even lists.', category: 'dtp', icon: Hash, keywords: 'page range odd even print dialog helper', engine: { kind: 'dtp', toolId: 'dtp-page-range' } },
  { id: 'Roman Numerals & Date Formats', slug: 'dtp-roman-date', title: 'Roman Numerals & Dates', desc: 'Convert numbers to Roman numerals for thesis & certificates.', category: 'dtp', icon: Calendar, keywords: 'roman numeral date format thesis certificate', engine: { kind: 'dtp', toolId: 'dtp-roman-date' } },
  { id: 'Pre-Print Shop Checklist', slug: 'dtp-checklist', title: 'Pre-Print Quality Checklist', desc: 'Verify bleed, 300 DPI, fonts, duplex & qty before bulk print.', category: 'dtp', icon: CheckSquare, keywords: 'checklist preflight proof bulk print verify', engine: { kind: 'dtp', toolId: 'dtp-checklist' } },
  { id: 'Strip HTML / Format JSON', slug: 'dtp-json-html-clean', title: 'HTML Stripper & JSON Tidy', desc: 'Clean HTML tags into plain text or format JSON cleanly.', category: 'dtp', icon: Braces, keywords: 'html strip plain text json format clean', engine: { kind: 'dtp', toolId: 'dtp-json-html-clean' } },
];

// Curated everyday print-shop helpers from the expanded 101-tool collection
const HELPFUL_EXTRA_SLUGS = new Set<string>([
  'pdf-booklet',
  'pdf-odd-even',
  'pdf-crop-margins',
  'img-flip-mirror',
  'img-threshold-bw',
  'img-poster-tile',
  'calc-gst-tax',
  'calc-banner-sqft',
  'calc-sticker-yield',
  'gen-upi-qr',
  'gen-whatsapp-qr',
  'gen-visiting-card',
  'gen-invoice',
  'dtp-cmyk-converter',
  'dtp-qr-scanner',
]);

function getToolHighlight(tool: ToolItem): 'core' | 'helpful' | null {
  if (tool.engine.kind === 'legacy') return 'core';
  if (HELPFUL_EXTRA_SLUGS.has(tool.slug)) return 'helpful';
  return null;
}

function resolveInitialTool(param: string | null): string | null {
  if (!param) return null;
  const p = param.toLowerCase();
  const match = ALL_TOOLS.find((t) => t.slug === p || t.id.toLowerCase() === p);
  if (match) return match.id;
  if (p === 'document-scanner' || p === 'scan') return 'Scan Document';
  return null;
}

export function Tools() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTool, setActiveTool] = useState<string | null>(() =>
    resolveInitialTool(searchParams.get('tool'))
  );
  const [activeCategory, setActiveCategory] = useState<ToolCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyHighlighted, setOnlyHighlighted] = useState(false);
  const [sharedImage, setSharedImage] = useState<string | null>(null);
  const [sharedPhotoPreset, setSharedPhotoPreset] = useState<'indian' | 'indian_alt' | 'us' | 'stamp' | 'custom' | null>(null);

  useEffect(() => {
    const t = resolveInitialTool(searchParams.get('tool'));
    if (t) setActiveTool(t);
  }, [searchParams]);

  const openTool = (id: string) => {
    setActiveTool(id);
    const item = ALL_TOOLS.find((t) => t.id === id);
    if (item) setSearchParams({ tool: item.slug });
  };

  const closeTool = () => {
    setActiveTool(null);
    setSharedImage(null);
    setSharedPhotoPreset(null);
    setSearchParams({});
  };

  const handleCategoryChange = (category: ToolCategory) => {
    setActiveCategory(category);
    closeTool();
  };

  const categoryCounts = useMemo<Record<ToolCategory, number>>(() => {
    const counts: Record<ToolCategory, number> = {
      all: ALL_TOOLS.length,
      pdf: 0,
      image: 0,
      calc: 0,
      printables: 0,
      dtp: 0,
    };
    for (const tool of ALL_TOOLS) {
      counts[tool.category] += 1;
    }
    return counts;
  }, []);

  const highlightedCount = useMemo(
    () => ALL_TOOLS.filter((t) => getToolHighlight(t) !== null).length,
    []
  );

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ALL_TOOLS.filter((t) => {
      if (activeCategory !== 'all' && t.category !== activeCategory) return false;
      if (onlyHighlighted && getToolHighlight(t) === null) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.desc.toLowerCase().includes(q) ||
        t.keywords.toLowerCase().includes(q)
      );
    });
  }, [activeCategory, onlyHighlighted, searchQuery]);

  const activeToolItem = useMemo(
    () => (activeTool ? ALL_TOOLS.find((t) => t.id === activeTool) || null : null),
    [activeTool]
  );

  useEffect(() => {
    if (!activeToolItem) return;
    void trackToolOpen(activeToolItem.slug, activeToolItem.title, activeToolItem.category);
  }, [activeToolItem?.slug, activeToolItem?.title, activeToolItem?.category]);

  if (activeTool && activeToolItem) {
    const engine = activeToolItem.engine;
    return (
      <ToolsLayout
        activeCategory={activeCategory}
        onCategoryChange={handleCategoryChange}
        counts={categoryCounts}
      >
        <Suspense
          fallback={
            <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-500">
              <div className="w-8 h-8 rounded-full border-2 border-slate-200 border-t-indigo-600 animate-spin" />
              <span className="text-xs font-medium">Loading tool...</span>
            </div>
          }
        >
        {engine.kind === 'pdf-extra' && (
          <div className="max-w-3xl mx-auto">
            <BrowserPdfExtraTool
              toolId={engine.toolId}
              title={activeToolItem.title}
              desc={activeToolItem.desc}
              onBack={closeTool}
            />
          </div>
        )}
        {engine.kind === 'image-extra' && (
          <div className="max-w-4xl mx-auto">
            <BrowserImageExtraTool
              toolId={engine.toolId}
              title={activeToolItem.title}
              desc={activeToolItem.desc}
              onBack={closeTool}
            />
          </div>
        )}
        {engine.kind === 'calc' && (
          <div className="max-w-3xl mx-auto">
            <BrowserPrintCalculatorTool
              toolId={engine.toolId}
              title={activeToolItem.title}
              desc={activeToolItem.desc}
              onBack={closeTool}
            />
          </div>
        )}
        {engine.kind === 'printable' && (
          <div className="max-w-4xl mx-auto">
            <BrowserPrintableGeneratorTool
              toolId={engine.toolId}
              title={activeToolItem.title}
              desc={activeToolItem.desc}
              onBack={closeTool}
            />
          </div>
        )}
        {engine.kind === 'dtp' && (
          <div className="max-w-3xl mx-auto">
            <BrowserTextAndColorTool
              toolId={engine.toolId}
              title={activeToolItem.title}
              desc={activeToolItem.desc}
              onBack={closeTool}
            />
          </div>
        )}

        {engine.kind === 'legacy' && (
          <>
            {activeTool === 'Merge PDF' && <div className="max-w-4xl mx-auto"><MergePDFTool onBack={closeTool} /></div>}
            {activeTool === 'Split PDF' && <div className="max-w-2xl mx-auto"><SplitPDFTool onBack={closeTool} /></div>}
            {activeTool === 'Compress PDF' && <div className="max-w-5xl mx-auto"><CompressPDFTool onBack={closeTool} /></div>}
            {activeTool === 'Organize PDF' && <div className="max-w-5xl mx-auto"><OrganizePdfTool onBack={closeTool} /></div>}
            {activeTool === 'PDF N-Up' && <div className="max-w-3xl mx-auto"><PdfNupTool onBack={closeTool} /></div>}
            {activeTool === 'PDF to Image' && <div className="max-w-5xl mx-auto"><PdfToImageTool onBack={closeTool} /></div>}
            {activeTool === 'PDF Grayscale' && <div className="max-w-3xl mx-auto"><PdfGrayscaleTool onBack={closeTool} /></div>}
            {activeTool === 'Page Numbers' && <div className="max-w-3xl mx-auto"><PdfPageNumbersTool onBack={closeTool} /></div>}
            {activeTool === 'Rotate PDF' && <div className="max-w-2xl mx-auto"><RotatePDFTool onBack={closeTool} /></div>}
            {activeTool === 'Sign PDF' && <div className="max-w-4xl mx-auto"><DigitalSignatureTool onBack={closeTool} /></div>}
            {activeTool === 'Watermark PDF' && <div className="max-w-2xl mx-auto"><WatermarkPDFTool onBack={closeTool} /></div>}
            {activeTool === 'Remove PDF Password' && <div className="max-w-2xl mx-auto"><RemovePDFPasswordTool onBack={closeTool} /></div>}
            {activeTool === 'PDF to Text' && <div className="max-w-3xl mx-auto"><PdfToTextTool onBack={closeTool} /></div>}
            {activeTool === 'Text to PDF' && <div className="max-w-3xl mx-auto"><TextToPdfTool onBack={closeTool} /></div>}

            {activeTool === 'Image to PDF' && <div className="max-w-2xl mx-auto"><ImageToPDFTool onBack={closeTool} /></div>}
            {activeTool === 'Image Editor' && <div className="max-w-5xl mx-auto"><ImageEditorTool onBack={closeTool} /></div>}
            {activeTool === 'Image Converter' && <div className="max-w-3xl mx-auto"><ImageConverterResizerTool onBack={closeTool} /></div>}
            {activeTool === 'Image Compressor' && <div className="max-w-2xl mx-auto"><ImageCompressorTool onBack={closeTool} /></div>}
            {activeTool === 'Scan Document' && (
              <div className="max-w-4xl mx-auto">
                <DocumentScannerTool
                  onBack={closeTool}
                  onSaveDocument={(file) => {
                    const url = URL.createObjectURL(file);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = file.name;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    closeTool();
                  }}
                />
              </div>
            )}
            {activeTool === 'Passport Photo' && (
              <div className="max-w-3xl mx-auto">
                <PassportPhotoTool
                  onBack={closeTool}
                  initialImage={sharedImage}
                  initialSizePreset={sharedPhotoPreset}
                />
              </div>
            )}
            {activeTool === 'AI Passport Maker' && (
              <div className="max-w-7xl w-full mx-auto">
                <AIPassportImageMaker
                  onBack={closeTool}
                  onUseInGrid={(imgUrl, preset) => {
                    setSharedImage(imgUrl);
                    setSharedPhotoPreset(preset || 'indian');
                    openTool('Passport Photo');
                  }}
                />
              </div>
            )}

            {activeTool === 'Smart ID Print' && <div className="max-w-3xl mx-auto"><SmartIDPrintTool onBack={closeTool} /></div>}
            {activeTool === 'Print Calculator' && <div className="max-w-4xl mx-auto"><PrintSizeCalculatorTool onBack={closeTool} /></div>}
            {activeTool === 'QR Code Generator' && <div className="max-w-2xl mx-auto"><QRGeneratorTool onBack={closeTool} /></div>}
            {activeTool === 'Barcode Generator' && <div className="max-w-2xl mx-auto"><BarcodeGeneratorTool onBack={closeTool} /></div>}
            {activeTool === 'Quick Receipt' && <div className="max-w-2xl mx-auto"><QuickReceiptTool onBack={closeTool} /></div>}
            {activeTool === 'CV Builder' && <div className="max-w-7xl w-full mx-auto"><CVBuilderTool onBack={closeTool} /></div>}
          </>
        )}
        </Suspense>
      </ToolsLayout>
    );
  }

  const sections: { id: ToolSectionId; title: string; accent: string }[] = [
    { id: 'pdf', title: 'PDF & Document Tools', accent: 'text-indigo-600 bg-indigo-50' },
    { id: 'image', title: 'Image & Photo Tools', accent: 'text-emerald-600 bg-emerald-50' },
    { id: 'calc', title: 'Print Shop Calculators', accent: 'text-amber-700 bg-amber-50' },
    { id: 'printables', title: 'QR, Signs & Printable Makers', accent: 'text-sky-700 bg-sky-50' },
    { id: 'dtp', title: 'DTP, Text & Color Desk', accent: 'text-slate-700 bg-slate-100' },
  ];

  return (
    <ToolsLayout
      activeCategory={activeCategory}
      onCategoryChange={handleCategoryChange}
      counts={categoryCounts}
    >
      <div className="space-y-8 pb-12">
        {/* Clean Header + View Filter + Instant Search */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {ALL_TOOLS.length} Free Print &amp; Document Tools
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              100% browser-powered utilities for print shops &amp; customers — highlighted cards are the most-used daily tools.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1 shrink-0">
              <button
                type="button"
                onClick={() => setOnlyHighlighted(false)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  !onlyHighlighted
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({ALL_TOOLS.length})
              </button>
              <button
                type="button"
                onClick={() => setOnlyHighlighted(true)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer ${
                  onlyHighlighted
                    ? 'bg-indigo-600 text-white'
                    : 'text-indigo-700 hover:bg-indigo-50'
                }`}
              >
                <Star className="w-3.5 h-3.5 fill-current" />
                Most Used ({highlightedCount})
              </button>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search all ${ALL_TOOLS.length} free tools...`}
                className="w-full pl-9 pr-8 py-2.5 text-sm bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-400 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Highlighted Featured Spotlight: AI Passport Studio (100% Free) */}
        {(activeCategory === 'all' || activeCategory === 'image') && !searchQuery.trim() && (
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 text-white border border-indigo-800/60 shadow-lg">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center p-6 sm:p-8">
              <div className="lg:col-span-7 space-y-3.5">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <Star className="w-3.5 h-3.5 fill-amber-300" />
                  <span>Featured Tool · Now 100% Free for Everyone</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight">
                  AI Passport Studio
                </h2>
                <p className="text-sm text-indigo-100/90 max-w-xl leading-relaxed">
                  Remove backgrounds cleanly, enhance your face free in 1 click, choose any background color, try 34 real studio outfits (suits, shirts, sarees, kurtis, Nehru jackets, doctor coat &amp; uniforms), and send straight to your Passport Photo Sheet grid.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => openTool('AI Passport Maker')}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white text-slate-900 hover:bg-indigo-50 text-sm font-bold transition cursor-pointer shadow-sm"
                  >
                    <Camera className="w-4 h-4 text-indigo-600" />
                    Open AI Passport Studio
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openTool('Passport Photo')}
                    className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold transition cursor-pointer"
                  >
                    <UserSquare2 className="w-4 h-4" />
                    Passport Photo Sheet
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 grid grid-cols-3 gap-2.5">
                {[
                  'navy-suit-wine',
                  'saree-maroon-gold',
                  'doctor-lab-coat',
                ].map((id) => {
                  const attire = ATTIRE_CATALOG.find((a) => a.id === id);
                  if (!attire?.photoSrc) return null;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => openTool('AI Passport Maker')}
                      className="group rounded-2xl bg-white p-2 aspect-[4/5] flex flex-col items-center justify-between shadow-md hover:-translate-y-0.5 transition cursor-pointer overflow-hidden"
                    >
                      <div className="flex-1 w-full flex items-center justify-center overflow-hidden">
                        <img
                          src={attire.photoSrc}
                          alt={attire.name}
                          className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                        />
                      </div>
                      <span className="text-[10px] font-semibold text-slate-700 truncate w-full text-center pt-1">
                        {attire.name.split('·')[0].trim()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Tool Sections */}
        {filteredTools.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">No tools matching "{searchQuery}"</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setOnlyHighlighted(false);
                setActiveCategory('all');
              }}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              Show all {ALL_TOOLS.length} tools
            </button>
          </div>
        ) : (
          <div className="space-y-10">
            {sections.map((sec) => {
              const rawItems = filteredTools.filter((t) => t.category === sec.id);
              if (rawItems.length === 0) return null;
              // Put AI Passport Studio first, then highlighted core & helpful tools
              const items = [...rawItems].sort((a, b) => {
                const rank = (item: ToolItem) => {
                  if (item.slug === 'ai-passport') return -1;
                  const h = getToolHighlight(item);
                  return h === 'core' ? 0 : h === 'helpful' ? 1 : 2;
                };
                return rank(a) - rank(b);
              });
              return (
                <section key={sec.id} className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900">{sec.title}</h2>
                    <span className="text-xs text-slate-400 tabular-nums">{items.length} tools</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                    {items.map((tool, idx) => {
                      const Icon = tool.icon;
                      const highlight = getToolHighlight(tool);
                      const isHighlighted = highlight !== null;

                      if (isHighlighted) {
                        const isCore = highlight === 'core';
                        return (
                          <button
                            key={tool.id}
                            type="button"
                            onClick={() => openTool(tool.id)}
                            style={{ ['--sheen-delay' as string]: `${(idx % 6) * 0.75}s` }}
                            className={`tool-featured-card text-left rounded-2xl p-4 flex flex-col justify-between gap-3 cursor-pointer group border shadow-xs hover:-translate-y-1 hover:shadow-md ${
                              isCore
                                ? 'bg-gradient-to-b from-white to-indigo-50/45 border-indigo-200/90 hover:border-indigo-400 hover:shadow-indigo-100/80'
                                : 'bg-gradient-to-b from-white to-emerald-50/40 border-emerald-200/90 hover:border-emerald-400 hover:shadow-emerald-100/70'
                            }`}
                          >
                            <div className="space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <div
                                  className={`w-9 h-9 rounded-xl flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${sec.accent}`}
                                >
                                  <Icon className="w-4 h-4" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {tool.slug === 'ai-passport' ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700">
                                      <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                                      Featured · Free
                                    </span>
                                  ) : tool.planNote ? (
                                    <span className="text-[11px] font-semibold text-amber-700">
                                      {tool.planNote}
                                    </span>
                                  ) : (
                                    <span
                                      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                                        isCore ? 'text-indigo-700' : 'text-emerald-700'
                                      }`}
                                    >
                                      <span
                                        className={`tool-featured-dot w-1.5 h-1.5 rounded-full ${
                                          isCore ? 'bg-indigo-500' : 'bg-emerald-500'
                                        }`}
                                      />
                                      {isCore ? 'Popular' : 'Helpful'}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div>
                                <h3 className="text-sm font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                                  {tool.title}
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                                  {tool.desc}
                                </p>
                              </div>
                            </div>

                            <div
                              className={`flex items-center gap-1 text-[11px] font-semibold pt-1 ${
                                isCore ? 'text-indigo-600' : 'text-emerald-700'
                              }`}
                            >
                              <span>Open tool</span>
                              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                            </div>
                          </button>
                        );
                      }

                      return (
                        <button
                          key={tool.id}
                          type="button"
                          onClick={() => openTool(tool.id)}
                          className="text-left bg-white border border-slate-200 hover:border-slate-300 hover:-translate-y-0.5 rounded-2xl p-4 flex flex-col justify-between gap-3 transition duration-200 cursor-pointer group"
                        >
                          <div className="space-y-3">
                            <div className="flex items-center justify-between">
                              <div
                                className={`w-9 h-9 rounded-xl flex items-center justify-center ${sec.accent}`}
                              >
                                <Icon className="w-4 h-4" />
                              </div>
                              {tool.planNote && (
                                <span className="text-[11px] font-medium text-amber-700">
                                  {tool.planNote}
                                </span>
                              )}
                            </div>
                            <div>
                              <h3 className="text-sm font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                                {tool.title}
                              </h3>
                              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                                {tool.desc}
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </ToolsLayout>
  );
}
