import React, { useState, useRef } from 'react';
import { 
  Upload, Image as ImageIcon, Check, Sparkles, X, 
  Link as LinkIcon, Eye, Loader2, Star, Trash2, 
  ArrowLeft, ArrowRight, ShieldCheck, Plus, CheckCircle2
} from 'lucide-react';
import { PRINT_PRODUCT_IMAGE_PRESETS, ProductImagePreset } from '../../data/productImagePresets';
import { uploadProductImage, uploadMultipleProductImages } from '../../utils/imageUtils';
import toast from 'react-hot-toast';

interface ProductImageUploaderProps {
  images?: string[];
  onImagesChange?: (urls: string[]) => void;
  currentImageUrl?: string; // backwards compatibility
  onImageChange?: (url: string) => void; // backwards compatibility
  productName?: string;
  categoryId?: string;
}

export function ProductImageUploader({
  images: propImages,
  onImagesChange,
  currentImageUrl,
  onImageChange,
  productName,
  categoryId
}: ProductImageUploaderProps) {
  // Normalize images array
  const rawImages: string[] = propImages 
    ? propImages.filter(Boolean) 
    : currentImageUrl 
    ? [currentImageUrl].filter(Boolean) 
    : [];

  const [activeTab, setActiveTab] = useState<'upload' | 'library' | 'url'>('upload');
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState('');
  const [activePreviewIndex, setActivePreviewIndex] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUpdateImages = (newList: string[]) => {
    const cleanList = newList.filter((url) => typeof url === 'string' && url.trim().length > 0);
    if (onImagesChange) {
      onImagesChange(cleanList);
    }
    if (onImageChange) {
      onImageChange(cleanList[0] || '');
    }
    if (activePreviewIndex >= cleanList.length) {
      setActivePreviewIndex(Math.max(0, cleanList.length - 1));
    }
  };

  const handleFilesUpload = async (files: FileList | File[]) => {
    const fileList = Array.from(files).filter(f => f.type.startsWith('image/'));
    if (fileList.length === 0) {
      toast.error('Please select valid image files (PNG, JPG, WEBP)');
      return;
    }

    setIsUploading(true);
    setUploadProgressText(`Cropping to 1:1 ratio & uploading ${fileList.length} image(s)...`);

    try {
      const uploadedUrls = await uploadMultipleProductImages(fileList);
      const validUrls = uploadedUrls.filter(Boolean);
      if (validUrls.length > 0) {
        handleUpdateImages([...rawImages, ...validUrls]);
        toast.success(`Added ${validUrls.length} square (1:1) image(s)!`);
      }
    } catch (err: any) {
      console.error('Image upload failed:', err);
      toast.error(err.message || 'Failed to process images');
    } finally {
      setIsUploading(false);
      setUploadProgressText('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFilesUpload(e.dataTransfer.files);
    }
  };

  const handleTogglePreset = (preset: ProductImagePreset) => {
    const exists = rawImages.includes(preset.url);
    if (exists) {
      handleUpdateImages(rawImages.filter(u => u !== preset.url));
    } else {
      handleUpdateImages([...rawImages, preset.url]);
      toast.success(`Added "${preset.name}" preset!`);
    }
  };

  const handleApplyUrl = () => {
    const url = customUrlInput.trim();
    if (!url) return;
    if (rawImages.includes(url)) {
      toast.error('Image URL is already added');
      return;
    }
    handleUpdateImages([...rawImages, url]);
    setCustomUrlInput('');
    toast.success('Added image URL');
  };

  const handleRemoveImage = (indexToRemove: number) => {
    const next = rawImages.filter((_, idx) => idx !== indexToRemove);
    handleUpdateImages(next);
  };

  const handleMakeCover = (indexToCover: number) => {
    if (indexToCover === 0) return;
    const target = rawImages[indexToCover];
    const rest = rawImages.filter((_, idx) => idx !== indexToCover);
    handleUpdateImages([target, ...rest]);
    setActivePreviewIndex(0);
    toast.success('Set as primary cover image!');
  };

  const handleMove = (index: number, direction: 'left' | 'right') => {
    const targetIndex = direction === 'left' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= rawImages.length) return;
    const list = [...rawImages];
    const temp = list[index];
    list[index] = list[targetIndex];
    list[targetIndex] = temp;
    handleUpdateImages(list);
    setActivePreviewIndex(targetIndex);
  };

  const currentPreviewUrl = rawImages[activePreviewIndex] || rawImages[0] || '';

  return (
    <div className="space-y-4 bg-slate-50/90 border border-slate-200/90 rounded-2xl p-4 sm:p-5">
      {/* Header with 1:1 Ratio Badge */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/60 pb-3">
        <div>
          <label className="font-bold text-slate-900 text-xs flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-indigo-600" />
            <span>Product Photography & Gallery</span>
            <span className="text-[10px] font-extrabold uppercase tracking-wider bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full border border-indigo-200">
              1:1 Ratio Enforced
            </span>
          </label>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Add multiple product angles. All photos are automatically center-cropped to 1:1 square ratio for clean display.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {rawImages.length > 0 && (
            <span className="text-[11px] font-bold text-slate-600 bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs">
              {rawImages.length} {rawImages.length === 1 ? 'image' : 'images'} added
            </span>
          )}
          {rawImages.length > 0 && (
            <button
              type="button"
              onClick={() => handleUpdateImages([])}
              className="text-[10px] font-bold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear All</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Image Grid / Gallery View */}
      {rawImages.length > 0 && (
        <div className="space-y-2.5 bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-700">
              Attached Product Photos ({rawImages.length}):
            </span>
            <span className="text-[10px] text-slate-400">
              First image is the primary storefront cover photo
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
            {rawImages.map((url, idx) => {
              const isCover = idx === 0;
              const isActivePreview = idx === activePreviewIndex;

              return (
                <div
                  key={`${url}-${idx}`}
                  onClick={() => setActivePreviewIndex(idx)}
                  className={`group relative aspect-square rounded-2xl overflow-hidden border-2 transition-all cursor-pointer bg-slate-100 flex flex-col justify-between ${
                    isActivePreview
                      ? 'border-indigo-600 ring-2 ring-indigo-600/25 shadow-md scale-[1.02]'
                      : 'border-slate-200 hover:border-indigo-300'
                  }`}
                >
                  <img
                    src={url}
                    alt={`Product photo ${idx + 1}`}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />

                  {/* Top Badges */}
                  <div className="absolute top-1.5 left-1.5 right-1.5 flex items-center justify-between pointer-events-none">
                    {isCover ? (
                      <span className="text-[9px] font-black uppercase tracking-wider bg-emerald-600 text-white px-1.5 py-0.5 rounded-md shadow-xs flex items-center gap-0.5">
                        <Star className="w-2.5 h-2.5 fill-current" />
                        <span>Cover (1:1)</span>
                      </span>
                    ) : (
                      <span className="text-[9px] font-bold bg-slate-900/70 text-white px-1.5 py-0.5 rounded-md backdrop-blur-xs">
                        #{idx + 1}
                      </span>
                    )}

                    {/* Delete button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveImage(idx);
                      }}
                      className="pointer-events-auto w-5 h-5 rounded-md bg-white/90 text-rose-600 hover:bg-rose-600 hover:text-white flex items-center justify-center transition shadow-xs cursor-pointer"
                      title="Remove image"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Bottom Hover Overlay with Actions */}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/40 to-transparent p-1.5 pt-4 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-between text-white text-[10px]">
                    {!isCover && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMakeCover(idx);
                        }}
                        className="px-1.5 py-0.5 rounded bg-emerald-500 hover:bg-emerald-600 text-white font-bold flex items-center gap-0.5 cursor-pointer shadow-xs"
                        title="Set as Cover photo"
                      >
                        <Star className="w-2.5 h-2.5 fill-current" />
                        <span>Cover</span>
                      </button>
                    )}

                    <div className="flex items-center gap-1 ml-auto">
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMove(idx, 'left');
                          }}
                          className="w-5 h-5 rounded bg-white/20 hover:bg-white/40 flex items-center justify-center cursor-pointer"
                          title="Move left"
                        >
                          <ArrowLeft className="w-3 h-3 text-white" />
                        </button>
                      )}
                      {idx < rawImages.length - 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMove(idx, 'right');
                          }}
                          className="w-5 h-5 rounded bg-white/20 hover:bg-white/40 flex items-center justify-center cursor-pointer"
                          title="Move right"
                        >
                          <ArrowRight className="w-3 h-3 text-white" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Quick Add Square Slot */}
            <button
              type="button"
              onClick={() => !isUploading && fileInputRef.current?.click()}
              className="aspect-square rounded-2xl border-2 border-dashed border-indigo-200 hover:border-indigo-400 bg-indigo-50/30 hover:bg-indigo-50/60 flex flex-col items-center justify-center text-center p-2 transition cursor-pointer group"
            >
              <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                <Plus className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-indigo-700">+ Add More</span>
              <span className="text-[8px] text-indigo-400 font-medium">1:1 Square</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Preview & Controls Box */}
      <div className="flex flex-col sm:flex-row gap-4 items-start">
        {/* Large 1:1 Aspect Ratio Preview Frame */}
        <div className="w-full sm:w-48 aspect-square rounded-2xl overflow-hidden bg-white border-2 border-slate-200 relative shrink-0 shadow-xs flex items-center justify-center group">
          {currentPreviewUrl ? (
            <>
              <img
                src={currentPreviewUrl}
                alt={productName || 'Product preview'}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
              <div className="absolute top-2 left-2 bg-slate-900/80 text-white text-[9px] font-bold px-2 py-0.5 rounded-md backdrop-blur-xs shadow-xs">
                1:1 Preview
              </div>
              <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg bg-white/95 text-slate-900 text-[10px] font-bold shadow-xs hover:bg-white cursor-pointer"
                >
                  Upload More
                </button>
              </div>
            </>
          ) : (
            <div className="text-center p-3 space-y-1.5">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 mx-auto flex items-center justify-center">
                <ImageIcon className="w-5 h-5" />
              </div>
              <p className="text-[11px] font-bold text-slate-700">No Image Set</p>
              <p className="text-[9px] text-slate-400 leading-tight">
                Upload or select 1:1 images below
              </p>
            </div>
          )}
        </div>

        {/* Tab Controls for Adding Images */}
        <div className="flex-1 w-full space-y-3">
          <div className="flex items-center gap-1.5 bg-slate-200/60 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                activeTab === 'upload'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Photos (Multiple)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('library')}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                activeTab === 'library'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Presets Library</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('url')}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                activeTab === 'url'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LinkIcon className="w-3.5 h-3.5" />
              <span>Add via URL</span>
            </button>
          </div>

          {/* TAB 1: MULTI-FILE UPLOAD (AUTOMATIC 1:1 CROP) */}
          {activeTab === 'upload' && (
            <div className="space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/png, image/jpeg, image/webp"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    handleFilesUpload(e.target.files);
                  }
                }}
              />
              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                onClick={() => !isUploading && fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-5 text-center cursor-pointer transition ${
                  isUploading
                    ? 'border-indigo-400 bg-indigo-50/40 cursor-wait'
                    : dragActive
                    ? 'border-indigo-600 bg-indigo-50/60'
                    : 'border-slate-300 bg-white hover:border-indigo-400 hover:bg-slate-50/50'
                }`}
              >
                {isUploading ? (
                  <div className="space-y-2">
                    <Loader2 className="w-7 h-7 text-indigo-600 animate-spin mx-auto" />
                    <p className="text-xs font-bold text-slate-800">{uploadProgressText || 'Processing images...'}</p>
                    <p className="text-[10px] text-slate-400">Cropping to 1:1 square ratio and compressing for store speed</p>
                  </div>
                ) : (
                  <>
                    <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 mx-auto flex items-center justify-center mb-1.5">
                      <Upload className="w-4 h-4" />
                    </div>
                    <p className="text-xs font-bold text-slate-800">
                      Choose Multiple Images or Drag & Drop Here
                    </p>
                    <p className="text-[10px] text-slate-500 mt-1">
                      Select one or multiple PNG / JPG files • Automatically cropped to 1:1 square ratio
                    </p>
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: CURATED PRINT PRESETS */}
          {activeTab === 'library' && (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-500">
                Click presets to add or remove from this product's gallery:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
                {PRINT_PRODUCT_IMAGE_PRESETS.map((preset) => {
                  const isSelected = rawImages.includes(preset.url);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleTogglePreset(preset)}
                      className={`p-1.5 rounded-xl border text-left transition flex items-center gap-2 cursor-pointer group ${
                        isSelected
                          ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20'
                          : 'border-slate-200 bg-white hover:border-indigo-300'
                      }`}
                    >
                      <img
                        src={preset.thumbnail}
                        alt={preset.name}
                        className="w-10 h-10 aspect-square rounded-lg object-cover shrink-0 border border-slate-100"
                        loading="lazy"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold text-slate-900 truncate group-hover:text-indigo-600">
                          {preset.name}
                        </p>
                        <p className="text-[9px] text-slate-400 line-clamp-1">{preset.description}</p>
                      </div>
                      {isSelected ? (
                        <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0 mr-1" />
                      ) : (
                        <Plus className="w-3.5 h-3.5 text-slate-400 shrink-0 mr-1 group-hover:text-indigo-600" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: CUSTOM URL INPUT */}
          {activeTab === 'url' && (
            <div className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="url"
                  value={customUrlInput}
                  onChange={(e) => setCustomUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyUrl();
                    }
                  }}
                  placeholder="https://example.com/product-photo.jpg"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={handleApplyUrl}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer shadow-xs transition"
                >
                  Add Image
                </button>
              </div>
              <p className="text-[10px] text-slate-400">
                Direct HTTPS image links will be rendered in 1:1 square ratio in the storefront.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
