import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { 
  Building2, ShieldCheck, Truck, ShoppingCart, Check, 
  ArrowLeft, Package, AlertCircle, Sparkles, FileText, ChevronRight,
  Upload, X, Image as ImageIcon, File, MapPin, Zap, CheckCircle2, Clock,
  Briefcase, User as UserIcon, Phone, Mail, Globe, Camera, Info, Layers
} from 'lucide-react';
import toast from 'react-hot-toast';
import { User } from 'firebase/auth';
import { StoreHeader } from '../../components/store/StoreHeader';
import { 
  StoreProduct, 
  ProductPackageOption, 
  CustomizationField, 
  CartCustomizationFile, 
  getProductDisplayPrice,
  KERALA_DISTRICTS 
} from '../../types/store';
import { storeService } from '../../services/storeService';
import { checkPartnerStatus } from '../../utils/partner';
import { getPresetForCategory } from '../../data/productImagePresets';

export function ProductDetails({ user }: { user: User | null }) {
  const { productId } = useParams<{ productId: string }>();
  const navigate = useNavigate();

  const [product, setProduct] = useState<StoreProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPartner, setIsPartner] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string>('');
  
  // Package / quantity options
  const [selectedOption, setSelectedOption] = useState<ProductPackageOption | null>(null);
  const [quantity, setQuantity] = useState<number>(1);

  // Customization field values: fieldId -> text/select value
  const [customizationValues, setCustomizationValues] = useState<Record<string, any>>({});
  // Customization uploaded files: fieldId -> CartCustomizationFile
  const [uploadedFiles, setUploadedFiles] = useState<Record<string, CartCustomizationFile>>({});
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  // Kerala district check
  const [checkDistrict, setCheckDistrict] = useState<string>(() => {
    return localStorage.getItem('eaziprints_kerala_district') || localStorage.getItem('printhub_kerala_district') || 'Ernakulam';
  });

  const [isAdding, setIsAdding] = useState(false);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    checkPartnerStatus(user).then(res => setIsPartner(res.isPartner));
  }, [user]);

  useEffect(() => {
    if (!productId) return;
    loadProduct(productId);
  }, [productId]);

  const loadProduct = async (id: string) => {
    setLoading(true);
    try {
      const p = await storeService.getProductById(id);
      if (p) {
        setProduct(p);
        setSelectedImage(p.images?.[0] || getPresetForCategory(p.categoryId));
        setQuantity(p.moq || 1);

        // Set default option if available
        if (p.options && p.options.length > 0) {
          const def = p.options.find(o => o.isDefault) || p.options[0];
          setSelectedOption(def);
        }
      }
    } catch (err) {
      console.error('Failed to load product details:', err);
    } finally {
      setLoading(false);
    }
  };

  // Handle file uploads (Artwork, Photos, PDFs up to 15MB)
  const handleFileUpload = async (fieldId: string, fieldLabel: string, file: File) => {
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      toast.error('File size exceeds maximum 15MB limit.');
      return;
    }

    setUploadingField(fieldId);
    const toastId = toast.loading(`Uploading ${file.name}...`);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/store/upload-file', {
        method: 'POST',
        body: formData
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Upload failed');
      }

      setUploadedFiles(prev => ({
        ...prev,
        [fieldId]: {
          fieldId,
          fieldLabel,
          fileName: data.fileName,
          fileUrl: data.fileUrl,
          fileType: data.fileType,
          fileSize: data.fileSize
        }
      }));

      // Clear any validation error for this field
      setValidationErrors(prev => {
        const next = { ...prev };
        delete next[fieldId];
        return next;
      });

      toast.success(`${file.name} uploaded successfully!`, { id: toastId });
    } catch (err: any) {
      console.error('File upload error:', err);
      toast.error(err.message || 'Failed to upload file', { id: toastId });
    } finally {
      setUploadingField(null);
    }
  };

  const handleRemoveFile = (fieldId: string) => {
    setUploadedFiles(prev => {
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  };

  const handleCustomizationChange = (fieldId: string, value: any) => {
    setCustomizationValues(prev => ({ ...prev, [fieldId]: value }));
    setValidationErrors(prev => {
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  };

  // Calculate pricing based on chosen option or base product
  const getComputedPrice = () => {
    if (!product) return { 
      unitPrice: 0, 
      publicPrice: 0, 
      actualPrice: 0,
      partnerPrice: 0, 
      isPartnerPriceApplied: false, 
      savings: 0,
      hasActualPriceDiscount: false,
      mrpSavings: 0,
      mrpDiscountPercent: 0,
      totalDiscountPercent: 0
    };

    if (selectedOption) {
      const publicPrice = selectedOption.publicPrice;
      let effectivePrice = publicPrice;
      const partnerOptionPrice = selectedOption.partnerPrice;

      if (isPartner && product.partnerPriceEnabled && partnerOptionPrice && partnerOptionPrice > 0) {
        effectivePrice = partnerOptionPrice;
      }

      const rawActual = Number((selectedOption as any).actualPrice || (selectedOption as any).originalPrice || (selectedOption as any).mrp);
      const basePublic = Number(product.publicPrice || product.price || 1);
      const baseActual = Number(product.actualPrice || product.originalPrice || product.mrp || 0);
      const ratio = baseActual > basePublic ? baseActual / basePublic : 1.35;
      const actualPrice = rawActual && rawActual > publicPrice ? rawActual : Math.round(publicPrice * ratio);

      const hasActualPriceDiscount = actualPrice > effectivePrice;
      const mrpSavings = hasActualPriceDiscount ? actualPrice - effectivePrice : 0;
      const mrpDiscountPercent = hasActualPriceDiscount && actualPrice > 0 ? Math.round(((actualPrice - effectivePrice) / actualPrice) * 100) : 0;
      const savings = Math.max(0, publicPrice - effectivePrice);

      return {
        unitPrice: effectivePrice,
        publicPrice,
        actualPrice,
        partnerPrice: partnerOptionPrice || publicPrice,
        isPartnerPriceApplied: isPartner && savings > 0,
        savings,
        hasActualPriceDiscount,
        mrpSavings,
        mrpDiscountPercent,
        totalDiscountPercent: mrpDiscountPercent
      };
    }

    // Default product price computation
    const base = getProductDisplayPrice(product, isPartner);
    return {
      unitPrice: base.effectivePrice,
      publicPrice: base.publicPrice,
      actualPrice: base.actualPrice,
      partnerPrice: base.partnerPrice,
      isPartnerPriceApplied: base.isPartnerPriceApplied,
      savings: base.savings,
      hasActualPriceDiscount: base.hasActualPriceDiscount,
      mrpSavings: base.mrpSavings,
      mrpDiscountPercent: base.mrpDiscountPercent,
      totalDiscountPercent: base.totalDiscountPercent
    };
  };

  const pricing = getComputedPrice();
  const totalPrice = pricing.unitPrice * quantity;

  const isVisitingCard = Boolean(
    product && (
      product.categoryId === 'cards-stationery' || 
      product.name.toLowerCase().includes('visiting') || 
      product.name.toLowerCase().includes('business card')
    )
  );

  const isPassportPhoto = Boolean(
    product && (
      product.categoryId === 'photos-portraits' || 
      product.name.toLowerCase().includes('passport') || 
      product.name.toLowerCase().includes('photo pack')
    )
  );

  // Validate required customization before adding to cart
  const validateCustomization = (): boolean => {
    if (!product) return true;
    const errors: Record<string, string> = {};

    if (isVisitingCard) {
      const hasUploadedDesign = Boolean(
        uploadedFiles['card_file'] || 
        uploadedFiles['design_file'] || 
        Object.keys(uploadedFiles).length > 0
      );
      const name = customizationValues['card_name']?.trim();
      const desig = customizationValues['card_designation']?.trim();
      const phone = customizationValues['card_phone']?.trim();
      const company = customizationValues['card_company']?.trim();

      // If user did not upload a full card design file, card details are required
      if (!hasUploadedDesign) {
        if (!name) errors['card_name'] = 'Full Name is required for visiting card (or attach card design file)';
        if (!desig) errors['card_designation'] = 'Designation is required (e.g. Managing Director, Founder)';
        if (!company) errors['card_company'] = 'Company or Shop Name is required';
        if (!phone) errors['card_phone'] = 'Contact phone number is required';
      }
    } else if (isPassportPhoto) {
      const hasPhoto = Boolean(
        uploadedFiles['photo_file'] || 
        uploadedFiles['user_photo'] || 
        Object.keys(uploadedFiles).length > 0
      );
      if (!hasPhoto) {
        errors['photo_file'] = 'Please attach your portrait photo to print';
      }
      const spec = customizationValues['photo_spec'] || '';
      if (spec.toLowerCase().includes('psc') && !customizationValues['photo_candidate_name']?.trim()) {
        errors['photo_candidate_name'] = 'Candidate Name is required for Kerala PSC exam photo';
      }
    } else if (product.customizationFields && product.customizationFields.length > 0) {
      for (const field of product.customizationFields) {
        if (field.required) {
          if (field.type === 'file_upload' || field.type === 'image_upload' || field.type === 'pdf_upload') {
            if (!uploadedFiles[field.id]) {
              errors[field.id] = `Please upload ${field.label}`;
            }
          } else {
            const val = customizationValues[field.id];
            if (val === undefined || val === null || String(val).trim() === '') {
              errors[field.id] = `Please enter ${field.label}`;
            }
          }
        }
      }
    }

    setValidationErrors(errors);
    if (Object.keys(errors).length > 0) {
      const firstError = Object.values(errors)[0];
      toast.error(firstError || 'Please complete the required customization details');
      return false;
    }
    return true;
  };

  const handleAddToCart = () => {
    if (!product) return;
    if (!product.inStock || product.stock <= 0) {
      toast.error('This product is currently out of stock');
      return;
    }

    if (!validateCustomization()) {
      return;
    }

    setIsAdding(true);

    const filesList = Object.values(uploadedFiles) as CartCustomizationFile[];
    let formattedData: Record<string, any> = { ...customizationValues };

    if (isVisitingCard) {
      formattedData = {
        'Product Type': 'Visiting & Business Card',
        'Name on Card': customizationValues['card_name'] || (filesList.length > 0 ? 'From Attached Design' : ''),
        'Designation': customizationValues['card_designation'] || '',
        'Company Name': customizationValues['card_company'] || '',
        'Phone Number': customizationValues['card_phone'] || '',
        'Email Address': customizationValues['card_email'] || '',
        'Office Address': customizationValues['card_address'] || '',
        'Website / Social': customizationValues['card_website'] || '',
        'Balance Details / Notes': customizationValues['card_balance_details'] || '',
        'Lamination Finish': customizationValues['card_finish'] || 'Matte Lamination (Elegant)',
        'Print Sides': customizationValues['print_sides'] || 'Front + Back (Double-Sided)'
      };
      Object.keys(formattedData).forEach(k => {
        if (!formattedData[k]) delete formattedData[k];
      });
    } else if (isPassportPhoto) {
      formattedData = {
        'Product Type': 'Passport Size Photo',
        'Specification / Purpose': customizationValues['photo_spec'] || 'Indian Passport / Visa (35x45mm)',
        'Background Color': customizationValues['photo_bg'] || 'Pure White (Standard)',
        'Candidate Name on Photo': customizationValues['photo_candidate_name'] || '',
        'Date on Photo': customizationValues['photo_date'] || '',
        'Retouching / Notes': customizationValues['photo_instructions'] || ''
      };
      Object.keys(formattedData).forEach(k => {
        if (!formattedData[k]) delete formattedData[k];
      });
    }

    storeService.addToCart({
      product,
      quantity,
      selectedOptionId: selectedOption?.id,
      selectedOptionName: selectedOption?.name,
      customUnitPrice: pricing.unitPrice,
      customizationData: formattedData,
      customizationFiles: filesList,
      storeType: 'PUBLIC_STORE',
      isPartner
    });

    toast.success(`Added ${product.name} to cart.`);

    setTimeout(() => {
      setIsAdding(false);
    }, 1000);
  };

  const handleBuyNow = () => {
    if (!product) return;
    if (!validateCustomization()) return;
    handleAddToCart();
    navigate('/store/cart');
  };

  if (loading) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-16">
        <StoreHeader user={user} />
        <div className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-12 animate-pulse space-y-6">
          <div className="h-6 bg-slate-200 rounded-md w-1/4" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="aspect-square bg-slate-200 rounded-2xl" />
            <div className="space-y-4">
              <div className="h-8 bg-slate-200 rounded-lg w-3/4" />
              <div className="h-4 bg-slate-200 rounded w-1/2" />
              <div className="h-10 bg-slate-200 rounded-xl w-1/3" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-16">
        <StoreHeader user={user} />
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center max-w-lg mx-auto space-y-4 my-8">
          <AlertCircle className="w-12 h-12 text-rose-500 mx-auto" />
          <h2 className="text-xl font-bold text-slate-900">Product Not Found</h2>
          <p className="text-xs text-slate-500">The product you are looking for does not exist or has been moved.</p>
          <Link
            to="/store"
            className="inline-flex items-center gap-1.5 bg-indigo-600 text-white font-bold px-4 py-2 rounded-xl text-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Store</span>
          </Link>
        </div>
      </div>
    );
  }

  const isOutOfStock = !product.inStock || product.stock <= 0;
  const isServiceableInDistrict = !product.serviceableDistricts || 
    product.serviceableDistricts.length === 0 || 
    product.serviceableDistricts.includes('All Kerala') || 
    product.serviceableDistricts.includes(checkDistrict);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      <StoreHeader user={user} />

      {/* Breadcrumbs */}
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link to="/store" className="hover:text-indigo-600 transition">Public Store</Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <Link to={`/store?category=${product.categoryId}`} className="hover:text-indigo-600 transition">
          {product.categoryName}
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <span className="text-slate-900 font-semibold truncate max-w-xs">{product.name}</span>
      </div>

      {/* Main Product Details Card */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">
          {/* Left Column: Product Photos & Kerala Service Box */}
          <div className="space-y-5">
            {/* Main Product Image (1:1 Square Ratio) */}
            <div className="aspect-square rounded-2xl bg-slate-100 overflow-hidden border border-slate-200 relative">
              <img
                src={selectedImage || getPresetForCategory(product.categoryId)}
                alt={product.name}
                className="w-full h-full object-cover"
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  target.src = getPresetForCategory(product.categoryId);
                }}
              />

              {/* Badges */}
              <div className="absolute top-3 left-3 flex flex-col gap-1.5 z-10">
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-emerald-600 text-white shadow-xs">
                  Custom Print
                </span>
              </div>

              {pricing.isPartnerPriceApplied ? (
                <div className="absolute top-3 right-3 z-10">
                  <span className="text-xs font-black px-2.5 py-1 rounded-lg bg-emerald-600 text-white shadow-md flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-amber-300" />
                    <span>Save ₹{pricing.savings} Partner Rate</span>
                  </span>
                </div>
              ) : pricing.hasActualPriceDiscount && pricing.mrpDiscountPercent > 0 ? (
                <div className="absolute top-3 right-3 z-10">
                  <span className="text-xs font-black px-2.5 py-1 rounded-lg bg-emerald-600 text-white shadow-md flex items-center gap-1">
                    <span>{pricing.mrpDiscountPercent}% OFF</span>
                  </span>
                </div>
              ) : null}
            </div>

            {/* Thumbnail Gallery */}
            {product.images && product.images.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {product.images.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedImage(img)}
                    className={`w-16 h-16 rounded-xl overflow-hidden border-2 transition shrink-0 cursor-pointer ${
                      selectedImage === img ? 'border-indigo-600 ring-2 ring-indigo-600/20' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <img src={img} alt={`${product.name} preview thumbnail ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            {/* Kerala Delivery & Serviceability Checker */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-indigo-600" />
                  <span>Check Kerala Delivery & Production Time</span>
                </span>
                <select
                  value={checkDistrict}
                  onChange={(e) => setCheckDistrict(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white font-semibold text-slate-700 text-xs cursor-pointer"
                >
                  {KERALA_DISTRICTS.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              {isServiceableInDistrict ? (
                <div className="flex items-center gap-2 text-emerald-700 font-semibold pt-1">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Service available in {checkDistrict}. Estimated dispatch in {product.productionDays || 2} business days.</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-amber-700 font-semibold pt-1">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Custom delivery available on request for {checkDistrict}. Contact support.</span>
                </div>
              )}
              <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
                {product.deliveryInfo || 'Delivered directly to homes, offices, and shop counters throughout Kerala with COD payment option.'}
              </p>
            </div>
          </div>

          {/* Right Column: Title, Options, Customization Form & Order */}
          <div className="space-y-6">
            <div>
              <span className="font-mono text-xs text-slate-400 font-medium">{product.sku}</span>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight leading-snug mt-1">
                {product.name}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mt-2">
                {product.description}
              </p>
            </div>

            {/* Price Box */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase text-slate-400 tracking-wide block">
                  {isPartner && pricing.isPartnerPriceApplied ? 'Partner Wholesale Price' : 'Special Offer Price'}
                </span>
                <div className="flex items-baseline gap-2 mt-0.5 flex-wrap">
                  <span className="text-2xl sm:text-3xl font-black text-slate-950">
                    ₹{pricing.unitPrice}
                  </span>

                  {/* Flipkart-style: crossed out MRP and discount percentage */}
                  {pricing.isPartnerPriceApplied ? (
                    <>
                      <span className="text-sm font-bold text-slate-400 line-through">
                        ₹{pricing.publicPrice}
                      </span>
                      {pricing.actualPrice > 0 && pricing.actualPrice > pricing.publicPrice && (
                        <span className="text-xs font-semibold text-slate-400 line-through">
                          ₹{pricing.actualPrice}
                        </span>
                      )}
                      <span className="text-sm font-extrabold text-emerald-600">
                        {pricing.totalDiscountPercent ? `${pricing.totalDiscountPercent}% off` : 'Partner Deal'}
                      </span>
                    </>
                  ) : pricing.hasActualPriceDiscount ? (
                    <>
                      <span className="text-base font-bold text-slate-400 line-through">
                        ₹{pricing.actualPrice}
                      </span>
                      <span className="text-base font-extrabold text-emerald-600">
                        {pricing.mrpDiscountPercent}% off
                      </span>
                    </>
                  ) : null}

                  <span className="text-xs text-slate-500 font-normal">
                    / {selectedOption ? selectedOption.name : product.unit}
                  </span>
                </div>
              </div>

              {pricing.isPartnerPriceApplied ? (
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-xl border border-emerald-200 flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Partner Savings: ₹{pricing.savings}</span>
                </span>
              ) : pricing.hasActualPriceDiscount && pricing.mrpSavings > 0 ? (
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-xl border border-emerald-200 flex items-center gap-1">
                  <span>Save ₹{pricing.mrpSavings} on MRP</span>
                </span>
              ) : null}
            </div>

            {/* ======================================================== */}
            {/* MULTI-SECTION CUSTOM PRINT BUILDER                       */}
            {/* ======================================================== */}
            <div className="space-y-5 pt-2 border-t border-slate-100">
              
              {/* SECTION 1: PACKAGE & PRINT OPTIONS */}
              <div className="bg-slate-50/70 rounded-2xl border border-slate-200/80 p-4 space-y-3.5 shadow-xs">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center">1</span>
                  <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800">
                    Step 1: Choose Package & Print Options
                  </h3>
                </div>

                {/* Package / Quantity Options Selector */}
                {product.options && product.options.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-600 block">Select Package Quantity:</label>
                    <div className="grid grid-cols-2 gap-2">
                      {product.options.map(opt => {
                        const isSelected = selectedOption?.id === opt.id;
                        const optPrice = isPartner && opt.partnerPrice ? opt.partnerPrice : opt.publicPrice;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSelectedOption(opt)}
                            className={`p-2.5 rounded-xl border-2 text-left transition cursor-pointer flex flex-col justify-between gap-1 ${
                              isSelected 
                                ? 'border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-600/20' 
                                : 'border-slate-200 hover:border-slate-300 bg-white'
                            }`}
                          >
                            <span className="text-xs font-bold text-slate-900 line-clamp-1">{opt.name}</span>
                            <div className="flex items-baseline justify-between mt-1">
                              <span className="text-xs font-black text-indigo-700">₹{optPrice}</span>
                              {isPartner && opt.partnerPrice && opt.partnerPrice < opt.publicPrice && (
                                <span className="text-[10px] text-emerald-600 font-bold">Save ₹{opt.publicPrice - opt.partnerPrice}</span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Visiting Card Options: Lamination & Print Sides */}
                {isVisitingCard && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-slate-200/60">
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 block mb-1">Lamination Finish</label>
                      <select
                        value={customizationValues['card_finish'] || 'Matte Lamination (Elegant)'}
                        onChange={(e) => handleCustomizationChange('card_finish', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium cursor-pointer"
                      >
                        <option value="Matte Lamination (Elegant)">Matte Lamination (Elegant)</option>
                        <option value="Glossy Lamination (Shiny)">Glossy Lamination (Shiny)</option>
                        <option value="Velvet Touch (Ultra Luxury)">Velvet Touch (Ultra Luxury)</option>
                        <option value="Uncoated Texture">Uncoated Texture</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 block mb-1">Printing Sides</label>
                      <select
                        value={customizationValues['print_sides'] || 'Front + Back (Double-Sided)'}
                        onChange={(e) => handleCustomizationChange('print_sides', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium cursor-pointer"
                      >
                        <option value="Front + Back (Double-Sided)">Front + Back (Double-Sided)</option>
                        <option value="Front Side Only (Single-Sided)">Front Side Only (Single-Sided)</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* Passport Photo Options: Purpose & Background */}
                {isPassportPhoto && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-slate-200/60">
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 block mb-1">Photo Specification / Purpose</label>
                      <select
                        value={customizationValues['photo_spec'] || 'Indian Passport / Police Clearance (White BG, 35x45mm)'}
                        onChange={(e) => handleCustomizationChange('photo_spec', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium cursor-pointer"
                      >
                        <option value="Indian Passport / Police Clearance (White BG, 35x45mm)">Indian Passport / Police Clearance (35x45mm)</option>
                        <option value="Kerala PSC / Exam Hall Ticket (Name & Date on photo)">Kerala PSC / Exam Hall Ticket (Name & Date)</option>
                        <option value="US / Schengen Visa (50x50mm)">US / Schengen Visa (50x50mm)</option>
                        <option value="Driving Licence / Aadhaar Update">Driving Licence / Aadhaar Update</option>
                        <option value="School / College / Company ID Card">School / College / ID Card</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 block mb-1">Background Preference</label>
                      <select
                        value={customizationValues['photo_bg'] || 'Pure White (Standard)'}
                        onChange={(e) => handleCustomizationChange('photo_bg', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium cursor-pointer"
                      >
                        <option value="Pure White (Standard)">Pure White (Standard)</option>
                        <option value="Studio Light Blue">Studio Light Blue</option>
                        <option value="Off-White / Light Grey">Off-White / Light Grey</option>
                        <option value="Keep Original Background">Keep Original Background</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* SECTION 2: ATTACH FILES & IMAGES */}
              <div className="bg-slate-50/70 rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center">2</span>
                    <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800">
                      {isPassportPhoto 
                        ? 'Step 2: Attach Portrait Image' 
                        : isVisitingCard 
                          ? 'Step 2: Attach Design or Logo File' 
                          : 'Step 2: Attach Artwork / File'}
                    </h3>
                  </div>
                  <span className="text-[10px] text-slate-400">PDF, JPG, PNG up to 15MB</span>
                </div>

                {/* Upload box */}
                <div className="space-y-2">
                  {Object.values(uploadedFiles).length > 0 ? (
                    <div className="space-y-2">
                      {(Object.values(uploadedFiles) as CartCustomizationFile[]).map((file) => (
                        <div key={file.fieldId} className="p-3 bg-emerald-50/90 border border-emerald-200 rounded-xl flex items-center justify-between gap-3 shadow-2xs">
                          <div className="flex items-center gap-2.5 truncate">
                            {file.fileType.startsWith('image/') ? (
                              <img src={file.fileUrl} alt="Preview" className="w-11 h-11 object-cover rounded-lg border border-emerald-200 shrink-0 shadow-xs" />
                            ) : (
                              <div className="w-11 h-11 bg-emerald-100 rounded-lg flex items-center justify-center shrink-0">
                                <FileText className="w-5 h-5 text-emerald-700" />
                              </div>
                            )}
                            <div className="truncate">
                              <span className="font-bold text-xs text-emerald-950 truncate block max-w-[200px]">{file.fileName}</span>
                              <span className="text-[10px] text-emerald-700 flex items-center gap-1 font-medium">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Attached ({Math.round((file.fileSize || 0) / 1024)} KB)
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveFile(file.fieldId)}
                            className="text-rose-600 hover:text-rose-700 text-xs font-bold cursor-pointer px-2 py-1 hover:bg-rose-50 rounded-lg transition"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <label className={`border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition ${
                      validationErrors['photo_file'] || validationErrors['design_file'] 
                        ? 'border-rose-400 bg-rose-50/30' 
                        : 'border-slate-300 hover:border-indigo-400 bg-white hover:bg-indigo-50/20'
                    }`}>
                      <input
                        type="file"
                        className="hidden"
                        accept={
                          isPassportPhoto
                            ? '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'
                            : '.jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf'
                        }
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFileUpload('primary_attachment', isPassportPhoto ? 'Passport Photo' : 'Card Artwork', file);
                        }}
                      />
                      {uploadingField ? (
                        <div className="flex items-center gap-2 text-indigo-600 py-2">
                          <div className="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                          <span className="font-bold text-xs">Uploading file to server...</span>
                        </div>
                      ) : (
                        <>
                          <div className="w-9 h-9 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center">
                            {isPassportPhoto ? <Camera className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
                          </div>
                          <span className="font-bold text-indigo-700 text-xs">
                            {isPassportPhoto 
                              ? 'Click to Select or Take Portrait Photo' 
                              : isVisitingCard 
                                ? 'Upload Ready Card Design File or Logo (Optional)' 
                                : 'Click to Upload Artwork / File'}
                          </span>
                          <span className="text-[10px] text-slate-400 text-center max-w-xs">
                            {isPassportPhoto 
                              ? 'Front facing photo with head straight and even lighting (Clear BG)' 
                              : isVisitingCard 
                                ? 'If you have a ready PDF/Image design or logo, attach here. Or fill card details below!' 
                                : 'Supports high-res PNG, JPG, and vector PDF'}
                          </span>
                        </>
                      )}
                    </label>
                  )}
                  {(validationErrors['photo_file'] || validationErrors['design_file']) && (
                    <span className="text-[11px] text-rose-600 font-bold block">
                      {validationErrors['photo_file'] || validationErrors['design_file']}
                    </span>
                  )}
                </div>
              </div>

              {/* SECTION 3: YOUR NEEDS & CUSTOM DETAILS */}
              <div className="bg-slate-50/70 rounded-2xl border border-slate-200/80 p-4 space-y-3.5 shadow-xs">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center">3</span>
                  <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800">
                    {isVisitingCard 
                      ? 'Step 3: Card Details to Print' 
                      : isPassportPhoto 
                        ? 'Step 3: Text & Retouching Needs' 
                        : 'Step 3: Enter Your Needs & Specifications'}
                  </h3>
                </div>

                {/* If Visiting Card: Prompt for Name, Designation, Company, Phone, Address, Balance details */}
                {isVisitingCard && (
                  <div className="space-y-3 text-xs">
                    <p className="text-[11px] text-slate-500 leading-snug">
                      Enter the details to be typeset and printed on your visiting card:
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          Full Name <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={customizationValues['card_name'] || ''}
                          onChange={(e) => handleCustomizationChange('card_name', e.target.value)}
                          placeholder="e.g. Rahul Menon"
                          className={`w-full px-3 py-2 rounded-xl border bg-white ${
                            validationErrors['card_name'] ? 'border-rose-400' : 'border-slate-200'
                          }`}
                        />
                        {validationErrors['card_name'] && (
                          <span className="text-[10px] text-rose-600 font-bold">{validationErrors['card_name']}</span>
                        )}
                      </div>

                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          Designation / Title <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={customizationValues['card_designation'] || ''}
                          onChange={(e) => handleCustomizationChange('card_designation', e.target.value)}
                          placeholder="e.g. Managing Director / Advocate"
                          className={`w-full px-3 py-2 rounded-xl border bg-white ${
                            validationErrors['card_designation'] ? 'border-rose-400' : 'border-slate-200'
                          }`}
                        />
                        {validationErrors['card_designation'] && (
                          <span className="text-[10px] text-rose-600 font-bold">{validationErrors['card_designation']}</span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          Company / Business / Shop Name <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={customizationValues['card_company'] || ''}
                          onChange={(e) => handleCustomizationChange('card_company', e.target.value)}
                          placeholder="e.g. Apex Global Logistics"
                          className={`w-full px-3 py-2 rounded-xl border bg-white ${
                            validationErrors['card_company'] ? 'border-rose-400' : 'border-slate-200'
                          }`}
                        />
                        {validationErrors['card_company'] && (
                          <span className="text-[10px] text-rose-600 font-bold">{validationErrors['card_company']}</span>
                        )}
                      </div>

                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          Phone Number to Print <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={customizationValues['card_phone'] || ''}
                          onChange={(e) => handleCustomizationChange('card_phone', e.target.value)}
                          placeholder="e.g. +91 98470 12345"
                          className={`w-full px-3 py-2 rounded-xl border bg-white ${
                            validationErrors['card_phone'] ? 'border-rose-400' : 'border-slate-200'
                          }`}
                        />
                        {validationErrors['card_phone'] && (
                          <span className="text-[10px] text-rose-600 font-bold">{validationErrors['card_phone']}</span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">Official Email (Optional)</label>
                        <input
                          type="email"
                          value={customizationValues['card_email'] || ''}
                          onChange={(e) => handleCustomizationChange('card_email', e.target.value)}
                          placeholder="e.g. contact@apex.in"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                        />
                      </div>

                      <div>
                        <label className="font-bold text-slate-700 block mb-1">Website / Social (Optional)</label>
                        <input
                          type="text"
                          value={customizationValues['card_website'] || ''}
                          onChange={(e) => handleCustomizationChange('card_website', e.target.value)}
                          placeholder="e.g. www.apex.in / @apex_kerala"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Office / Shop Address (Optional)</label>
                      <input
                        type="text"
                        value={customizationValues['card_address'] || ''}
                        onChange={(e) => handleCustomizationChange('card_address', e.target.value)}
                        placeholder="e.g. Door No. 14, MG Road, Ernakulam, Kerala 682031"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Balance Details / Tagline / Notes (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={customizationValues['card_balance_details'] || ''}
                        onChange={(e) => handleCustomizationChange('card_balance_details', e.target.value)}
                        placeholder="e.g. GSTIN: 32AAAAA0000A1Z5, Backside services list, custom cutting style..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white resize-none"
                      />
                    </div>
                  </div>
                )}

                {/* If Passport Photo: Prompt for Candidate Name, Date on Photo, Retouching notes */}
                {isPassportPhoto && (
                  <div className="space-y-3 text-xs">
                    <p className="text-[11px] text-slate-500 leading-snug">
                      Specify text and adjustments required for official document standards:
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          Candidate Name (For Kerala PSC / Exams)
                        </label>
                        <input
                          type="text"
                          value={customizationValues['photo_candidate_name'] || ''}
                          onChange={(e) => handleCustomizationChange('photo_candidate_name', e.target.value)}
                          placeholder="e.g. RAHUL KRISHNAN"
                          className={`w-full px-3 py-2 rounded-xl border bg-white ${
                            validationErrors['photo_candidate_name'] ? 'border-rose-400' : 'border-slate-200'
                          }`}
                        />
                        {validationErrors['photo_candidate_name'] && (
                          <span className="text-[10px] text-rose-600 font-bold">{validationErrors['photo_candidate_name']}</span>
                        )}
                      </div>

                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          Date to Print on Photo (Optional)
                        </label>
                        <input
                          type="text"
                          value={customizationValues['photo_date'] || ''}
                          onChange={(e) => handleCustomizationChange('photo_date', e.target.value)}
                          placeholder="e.g. 04/10/2026"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Special Retouching & Printing Notes (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={customizationValues['photo_instructions'] || ''}
                        onChange={(e) => handleCustomizationChange('photo_instructions', e.target.value)}
                        placeholder="e.g. Please brighten lighting slightly, remove shadows behind ears, formalize hair..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white resize-none"
                      />
                    </div>
                  </div>
                )}

                {/* If Other Custom Product: Render custom text / dynamic fields */}
                {!isVisitingCard && !isPassportPhoto && (
                  <div className="space-y-3 text-xs">
                    {product.customizationFields && product.customizationFields.length > 0 ? (
                      product.customizationFields.map(field => {
                        const err = validationErrors[field.id];
                        if (field.type === 'file_upload' || field.type === 'image_upload' || field.type === 'pdf_upload') return null;

                        return (
                          <div key={field.id} className="space-y-1">
                            <label className="font-bold text-slate-700 flex items-center justify-between">
                              <span>{field.label} {field.required && <span className="text-rose-600">*</span>}</span>
                            </label>
                            {field.type === 'select' ? (
                              <select
                                value={customizationValues[field.id] || ''}
                                onChange={(e) => handleCustomizationChange(field.id, e.target.value)}
                                className={`w-full px-3 py-2 rounded-xl border text-xs bg-white ${err ? 'border-rose-400' : 'border-slate-200'}`}
                              >
                                <option value="">-- Choose option --</option>
                                {field.options?.map((opt, i) => (
                                  <option key={i} value={opt}>{opt}</option>
                                ))}
                              </select>
                            ) : field.type === 'textarea' ? (
                              <textarea
                                rows={2}
                                value={customizationValues[field.id] || ''}
                                onChange={(e) => handleCustomizationChange(field.id, e.target.value)}
                                placeholder={field.placeholder || ''}
                                className={`w-full px-3 py-2 rounded-xl border text-xs bg-white ${err ? 'border-rose-400' : 'border-slate-200'}`}
                              />
                            ) : (
                              <input
                                type={field.type === 'number' ? 'number' : 'text'}
                                value={customizationValues[field.id] || ''}
                                onChange={(e) => handleCustomizationChange(field.id, e.target.value)}
                                placeholder={field.placeholder || ''}
                                className={`w-full px-3 py-2 rounded-xl border text-xs bg-white ${err ? 'border-rose-400' : 'border-slate-200'}`}
                              />
                            )}
                            {err && <span className="text-[10px] text-rose-600 font-bold block">{err}</span>}
                          </div>
                        );
                      })
                    ) : (
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          Special Printing Instructions / Text (Optional)
                        </label>
                        <textarea
                          rows={2}
                          value={customizationValues['special_instructions'] || ''}
                          onChange={(e) => handleCustomizationChange('special_instructions', e.target.value)}
                          placeholder="Any specific instructions, names, quotes, or sizing..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs resize-none"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Quantity Selector */}
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-800 block">Package Quantity:</span>
                <span className="text-[10px] text-slate-400">
                  {selectedOption ? `Multiply of ${selectedOption.name}` : `Units of ${product.unit}`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 font-bold text-sm hover:bg-slate-100 cursor-pointer"
                >
                  -
                </button>
                <span className="w-10 text-center font-bold text-slate-900 text-sm">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity(quantity + 1)}
                  className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 font-bold text-sm hover:bg-slate-100 cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            {/* Total Summary and Action Buttons */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-600">Calculated Subtotal:</span>
                <span className="text-lg font-black text-slate-900">₹{totalPrice}</span>
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={handleAddToCart}
                  disabled={isOutOfStock}
                  className="flex-1 py-3 px-4 rounded-xl border-2 border-indigo-600 text-indigo-700 hover:bg-indigo-50 font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-98"
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>{isAdding ? 'Adding...' : 'Add to Cart'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleBuyNow}
                  disabled={isOutOfStock}
                  className="flex-1 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-indigo-600/20 active:scale-98"
                >
                  <Check className="w-4 h-4" />
                  <span>Buy Now (COD)</span>
                </button>
              </div>

              {/* Kerala Delivery Info */}
              <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl flex items-center gap-2.5 text-xs text-emerald-950">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-600 shrink-0">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <span className="font-bold text-emerald-900 block">Free Kerala Delivery on ₹999+</span>
                  <span className="text-[11px] text-emerald-700">Doorstep delivery across all 14 districts • Flat ₹60 standard fee under ₹999</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
