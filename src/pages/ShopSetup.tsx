import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType, signInWithGoogle } from '../firebase';
import { Shop } from '../types';
import {
  Store,
  Save,
  Loader2,
  Image as ImageIcon,
  Printer,
  Plus,
  Trash2,
  Scan,
  CreditCard,
  ShieldCheck,
  X,
} from 'lucide-react';
import { PrintBridgeModal } from '../components/PrintBridgeModal';
import { isFakeMockPrinter } from '../components/WindowsPrinterManager';
import { prepareShopLogoDataUrl, prepareShopBannerDataUrl } from '../utils/shopMediaUpload';

const DEFAULT_PRICING = {
  bwBase: 2,
  bwDoubleSide: 3,
  bwPage1: 5,
  bwPage2To15: 3,
  bwPage16Plus: 2,
  colorBase: 10,
  colorDoubleSide: 15,
  colorPage1: 15,
  colorPage2To15: 10,
  colorPage16Plus: 8,
};

function parseCoordsFromMapLink(link: string): { lat: number; lng: number } | null {
  const match =
    link.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) ||
    link.match(/[?&](?:q|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/) ||
    link.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (!match) return null;
  const lat = parseFloat(match[1]);
  const lng = parseFloat(match[2]);
  if (isNaN(lat) || isNaN(lng)) return null;
  return { lat, lng };
}

export function ShopSetup({ user, authLoading }: { user: User | null; authLoading?: boolean }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isExistingShop, setIsExistingShop] = useState(false);

  // All registration fields start completely clean & empty (never prefilled with demo data)
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [district, setDistrict] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [mapLink, setMapLink] = useState('');
  const [services, setServices] = useState<string[]>(['Black & White Printing', 'Color Printing']);
  const [logo, setLogo] = useState<string | null>(null);
  const [cover, setCover] = useState<string | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState<'logo' | 'cover' | null>(null);

  const [paperSizes, setPaperSizes] = useState<string[]>(['A4']);
  const [printers, setPrinters] = useState<
    { id: string; name: string; mappedServices: string[]; testPrinted: boolean }[]
  >([]);
  const [manualPrinterName, setManualPrinterName] = useState('');
  const [showAddPrinterInput, setShowAddPrinterInput] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [openingHours, setOpeningHours] = useState({ open: '09:00', close: '18:00' });
  const [workingDays, setWorkingDays] = useState<string[]>([
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ]);
  const [pricing, setPricing] = useState(DEFAULT_PRICING);
  const [pricingInputs, setPricingInputs] = useState<Record<string, string>>({});
  const [upiId, setUpiId] = useState<string>('');
  const [showBridgeModal, setShowBridgeModal] = useState<boolean>(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const getSetupPriceInput = (key: string, fallback: number) => {
    if (pricingInputs[key] !== undefined) return pricingInputs[key];
    return String((pricing as any)[key] ?? fallback);
  };

  const handleSetupPriceChange = (key: string, val: string) => {
    setPricingInputs((prev) => ({ ...prev, [key]: val }));
    if (val.trim() !== '') {
      const num = parseFloat(val);
      if (!isNaN(num)) {
        setPricing((prev) => ({ ...prev, [key]: num }));
      }
    }
  };

  const handleSetupPriceBlur = (key: string, fallback: number) => {
    const current = pricingInputs[key];
    if (current === undefined) return;
    if (current.trim() === '' || isNaN(parseFloat(current))) {
      setPricingInputs((prev) => ({ ...prev, [key]: String(fallback) }));
      setPricing((prev) => ({ ...prev, [key]: fallback }));
    } else {
      setPricingInputs((prev) => ({ ...prev, [key]: String(parseFloat(current)) }));
    }
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }

    async function checkExistingShop() {
      try {
        const docRef = doc(db, 'shops', user!.uid);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          setIsExistingShop(true);
          const data = docSnap.data() as Shop;
          setName(data.name || '');
          setPhone(data.phone || '');
          setAddress(data.address || '');
          setDistrict(data.district || '');
          setPinCode(data.pinCode || '');
          setServices(data.services || ['Black & White Printing', 'Color Printing']);
          if (data.coverImage) setCover(data.coverImage);
          if (data.logo) setLogo(data.logo);
          if (data.paperSizes) setPaperSizes(data.paperSizes);
          if (data.printers) setPrinters(data.printers);
          if (data.openingHours) setOpeningHours(data.openingHours);
          if (data.workingDays) setWorkingDays(data.workingDays);
          const isLegacyDemoLink =
            (data.mapLink || '').trim() === 'https://www.google.com/maps?q=9.9312,76.2673';
          setMapLink(isLegacyDemoLink ? '' : data.mapLink || '');
          if (data.upiId) setUpiId(data.upiId);
          if (data.pricing) {
            setPricing({
              ...DEFAULT_PRICING,
              ...data.pricing,
              bwPage1: data.pricing.bwPage1 ?? data.pricing.bwBase ?? 5,
              bwPage2To15: data.pricing.bwPage2To15 ?? data.pricing.bwBase ?? 3,
              bwPage16Plus: data.pricing.bwPage16Plus ?? data.pricing.bwBase ?? 2,
              colorPage1: data.pricing.colorPage1 ?? data.pricing.colorBase ?? 15,
              colorPage2To15: data.pricing.colorPage2To15 ?? data.pricing.colorBase ?? 10,
              colorPage16Plus: data.pricing.colorPage16Plus ?? data.pricing.colorBase ?? 8,
            });
          }
        } else {
          setIsExistingShop(false);
        }
      } catch (e: any) {
        console.warn('Could not load existing shop config:', e?.message);
      } finally {
        setLoading(false);
      }
    }

    checkExistingShop();
  }, [user, authLoading]);

  const toggleService = (svc: string) => {
    setServices((prev) =>
      prev.includes(svc) ? prev.filter((s) => s !== svc) : [...prev, svc]
    );
  };

  const togglePaperSize = (size: string) => {
    setPaperSizes((prev) =>
      prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size]
    );
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    try {
      setUploadingMedia('cover');
      const dataUrl = await prepareShopBannerDataUrl(file);
      setCover(dataUrl);
      toast.success('Banner image added');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to add banner image.');
    } finally {
      setUploadingMedia(null);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    try {
      setUploadingMedia('logo');
      const dataUrl = await prepareShopLogoDataUrl(file);
      setLogo(dataUrl);
      toast.success('Shop logo added');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to add shop logo.');
    } finally {
      setUploadingMedia(null);
    }
  };

  const handlePrintersImported = (imported: Array<{ name: string; isDefault?: boolean }>) => {
    const newPrinters = imported
      .filter((p) => !isFakeMockPrinter(p.name))
      .map((p) => ({
        id: Math.random().toString(36).substring(7),
        name: p.name,
        mappedServices: [...services],
        testPrinted: true,
      }));
    if (newPrinters.length === 0) return;
    setPrinters((prev) => {
      const existingNames = new Set(prev.map((p) => p.name.toLowerCase()));
      const filtered = newPrinters.filter((np) => !existingNames.has(np.name.toLowerCase()));
      return [...prev, ...filtered];
    });
    toast.success(`Imported ${newPrinters.length} printer(s) to your shop!`);
  };

  const scanLocalPrinters = async () => {
    setIsScanning(true);
    const toastId = toast.loading('Checking connected Windows printers...');

    if ((window as any).electronAPI?.getWindowsPrinters) {
      try {
        const res = await (window as any).electronAPI.getWindowsPrinters();
        if (res.success && res.printers && res.printers.length > 0) {
          handlePrintersImported(res.printers);
          toast.success(`Found and connected ${res.printers.length} physical printer(s)!`, { id: toastId });
          setIsScanning(false);
          return;
        }
      } catch (err) {
        console.warn('Native printer scan warning:', err);
      }
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1500);
      const response = await fetch('http://127.0.0.1:1337/printers', { signal: controller.signal });
      clearTimeout(timeoutId);

      const contentType = response.headers.get('content-type') || '';
      if (response.ok && contentType.includes('application/json')) {
        const data = await response.json();
        if (data.printers && data.printers.length > 0) {
          handlePrintersImported(data.printers);
          toast.success(`Found ${data.printers.length} printer(s)!`, { id: toastId });
          setIsScanning(false);
          return;
        }
      }
    } catch (_) {}

    toast('No local printer detected right now. You can add or connect printers anytime from your dashboard.', {
      id: toastId,
    });
    setIsScanning(false);
  };

  const handleAddManualPrinter = () => {
    const trimmed = manualPrinterName.trim();
    if (!trimmed) {
      toast.error('Enter your printer model name first.');
      return;
    }
    if (isFakeMockPrinter(trimmed)) {
      toast.error('Please enter a real physical printer model name.');
      return;
    }
    setPrinters((prev) => [
      ...prev,
      {
        id: Math.random().toString(36).substring(7),
        name: trimmed,
        mappedServices: services.length > 0 ? [...services] : ['Black & White Printing', 'Color Printing'],
        testPrinted: false,
      },
    ]);
    setManualPrinterName('');
    setShowAddPrinterInput(false);
    toast.success(`Added printer "${trimmed}"`);
  };

  const removePrinter = (id: string) => {
    setPrinters(printers.filter((p) => p.id !== id));
    toast.success('Printer removed');
  };

  const updatePrinter = (id: string, updates: any) => {
    setPrinters(printers.map((p) => (p.id === id ? { ...p, ...updates } : p)));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanAddress = address.trim();
    const cleanDistrict = district.trim();
    const cleanPinCode = pinCode.trim();
    const cleanMapLink = mapLink.trim();
    const cleanUpi = upiId.trim();

    if (!cleanName) {
      toast.error('Please enter your print shop name.');
      return;
    }
    if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 10) {
      toast.error('Please enter a valid 10-digit shop phone number.');
      return;
    }
    if (!cleanAddress) {
      toast.error('Please enter your full shop address.');
      return;
    }
    if (!cleanDistrict || !cleanPinCode) {
      toast.error('Please enter your District / City and PIN Code.');
      return;
    }
    if (!cleanUpi || !cleanUpi.includes('@')) {
      toast.error('Please enter your valid UPI ID (e.g. yourshop@okaxis) for weekly Sunday settlements.');
      return;
    }

    setSaving(true);

    const parsedLocation = cleanMapLink ? parseCoordsFromMapLink(cleanMapLink) : null;
    const isSuperAdmin = user.email?.toLowerCase() === 'edwinmoothedan2006@gmail.com';

    const shopData: Record<string, any> = {
      name: cleanName,
      phone: cleanPhone,
      email: user.email || '',
      address: cleanAddress,
      district: cleanDistrict,
      pinCode: cleanPinCode,
      mapLink: cleanMapLink,
      location: parsedLocation,
      services: services.length > 0 ? services : ['Black & White Printing', 'Color Printing'],
      coverImage: cover,
      logo,
      paperSizes: paperSizes.length > 0 ? paperSizes : ['A4'],
      printers,
      openingHours,
      workingDays,
      razorpayEnabled: true,
      upiId: cleanUpi,
      upiEnabled: true,
      pricing,
      ownerId: user.uid,
      updatedAt: Date.now(),
    };

    // Only set initial creation fields on brand-new shop registration
    // (firestore.rules restricts non-admin updates from modifying `status`)
    if (!isExistingShop) {
      shopData.status = isSuperAdmin ? 'approved' : 'pending';
      shopData.isOpen = isSuperAdmin;
      shopData.rating = 5.0;
      shopData.createdAt = Date.now();
    }

    try {
      await setDoc(doc(db, 'shops', user.uid), shopData, { merge: true });

      if (!isExistingShop && !isSuperAdmin) {
        toast.success('Shop account created! Submitted for Admin approval.', { duration: 5000 });
      } else {
        toast.success(isExistingShop ? 'Shop settings saved!' : 'Shop account created!');
      }
      navigate('/dashboard');
    } catch (err: any) {
      console.error('Error saving shop configuration:', err);
      toast.error(`Failed to save shop account: ${err.message || err}`);
      try {
        handleFirestoreError(err, OperationType.WRITE, `shops/${user.uid}`);
      } catch (firestoreErr) {
        console.error('Firestore error logged:', firestoreErr);
      }
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] p-8 bg-white rounded-3xl border border-slate-200 shadow-sm">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin mb-4" />
        <p className="text-slate-500 text-xs font-bold uppercase tracking-wider">Loading Shop Registration...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto my-12 bg-white rounded-3xl border border-slate-200 p-8 sm:p-10 shadow-sm text-center space-y-6">
        <div className="w-16 h-16 bg-indigo-50 text-indigo-600 rounded-3xl flex items-center justify-center mx-auto shadow-sm">
          <Store className="w-8 h-8" />
        </div>
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">Create Partner Shop Account</h2>
          <p className="text-sm text-slate-500 mt-2 max-w-md mx-auto">
            Sign in with your Google account to register your print shop, set your rates, and get your counter QR code.
          </p>
        </div>
        <div className="pt-2">
          <button
            onClick={async () => {
              try {
                await signInWithGoogle();
              } catch (err: any) {
                if (
                  err?.code !== 'auth/popup-closed-by-user' &&
                  err?.code !== 'auth/cancelled-popup-request'
                ) {
                  toast.error(err?.message || 'Sign in failed');
                }
              }
            }}
            className="inline-flex items-center justify-center gap-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-6 py-3.5 rounded-2xl shadow-md transition-all text-sm cursor-pointer"
          >
            <img src="https://www.google.com/favicon.ico" alt="Google" className="w-4 h-4 bg-white rounded-full p-0.5" />
            <span>Continue with Google</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto py-6 sm:py-8">
      <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 overflow-hidden">
        <div className="bg-slate-900 px-6 sm:px-10 py-8 text-white">
          <div className="w-11 h-11 bg-white/10 rounded-xl border border-white/15 flex items-center justify-center mb-4">
            <Store className="w-5 h-5 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {isExistingShop ? 'Update Shop Configuration' : 'Create Your Shop Account'}
          </h1>
          <p className="text-slate-300 mt-1.5 text-sm max-w-xl leading-relaxed">
            Enter your actual print shop details, print rates, and settlement UPI ID. Everything you enter here is shown directly to customers who scan your counter QR.
          </p>
        </div>

        <form onSubmit={handleSave} className="p-6 sm:p-8 space-y-10">
          {/* SECTION 1: SHOP DETAILS & BRANDING */}
          <div className="space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-black text-slate-900 tracking-tight">1. Shop Information & Hours</h2>
              <p className="text-xs text-slate-500 mt-0.5">All fields start blank — fill in your real shop details</p>
            </div>

            <div className="flex flex-col sm:flex-row gap-6 items-start">
              <div className="flex-1 w-full space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Shop Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Enter your print shop name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-4 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none text-sm font-semibold text-slate-800 transition shadow-2xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Owner Phone Number <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="10-digit mobile number"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-4 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none text-sm font-semibold text-slate-800 transition shadow-2xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Full Shop Address <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    required
                    rows={2}
                    placeholder="Building name, street, landmark, town"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-4 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none text-sm font-semibold text-slate-800 transition shadow-2xs resize-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      District / City <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Enter district or city"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full px-4 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none text-sm font-semibold text-slate-800 transition shadow-2xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      PIN Code <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="Enter 6-digit PIN"
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value)}
                      className="w-full px-4 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none text-sm font-semibold text-slate-800 transition shadow-2xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">Opening Time</label>
                    <input
                      type="time"
                      required
                      value={openingHours.open}
                      onChange={(e) => setOpeningHours({ ...openingHours, open: e.target.value })}
                      className="w-full px-4 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none text-sm font-semibold text-slate-800 transition shadow-2xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">Closing Time</label>
                    <input
                      type="time"
                      required
                      value={openingHours.close}
                      onChange={(e) => setOpeningHours({ ...openingHours, close: e.target.value })}
                      className="w-full px-4 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none text-sm font-semibold text-slate-800 transition shadow-2xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">Working Days</label>
                  <div className="flex flex-wrap gap-2">
                    {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => (
                      <button
                        type="button"
                        key={day}
                        onClick={() => {
                          setWorkingDays((prev) =>
                            prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
                          );
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border cursor-pointer active:scale-95 ${
                          workingDays.includes(day)
                            ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300'
                        }`}
                      >
                        {day.substring(0, 3)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Google Maps Link <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    type="url"
                    placeholder="Paste your shop's Google Maps share link (optional)"
                    value={mapLink}
                    onChange={(e) => setMapLink(e.target.value)}
                    className="w-full px-4 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none text-xs font-semibold text-slate-800 transition shadow-2xs"
                  />
                </div>
              </div>

              {/* Store Logo & Banner */}
              <div className="shrink-0 w-full sm:w-36 space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-700">Shop Logo</label>
                    {logo && (
                      <button
                        type="button"
                        onClick={() => setLogo(null)}
                        className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <div
                    onClick={() => logoInputRef.current?.click()}
                    className="w-32 h-32 rounded-2xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center cursor-pointer hover:border-indigo-500 hover:bg-indigo-50/50 transition overflow-hidden bg-slate-50 shadow-2xs group relative"
                  >
                    {uploadingMedia === 'logo' ? (
                      <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
                    ) : logo ? (
                      <img src={logo} alt="Logo preview" className="w-full h-full object-cover" />
                    ) : (
                      <>
                        <ImageIcon className="w-7 h-7 text-slate-400 group-hover:text-indigo-500 transition-colors mb-1.5" />
                        <span className="text-xs font-bold text-slate-500 group-hover:text-indigo-600 transition-colors">
                          Upload Logo
                        </span>
                      </>
                    )}
                  </div>
                  <input
                    type="file"
                    ref={logoInputRef}
                    onChange={handleLogoUpload}
                    accept="image/*"
                    className="hidden"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-700">Shop Banner</label>
                    {cover && (
                      <button
                        type="button"
                        onClick={() => setCover(null)}
                        className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <div
                    onClick={() => coverInputRef.current?.click()}
                    className="w-32 h-20 rounded-2xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center cursor-pointer hover:border-indigo-500 hover:bg-indigo-50/50 transition overflow-hidden bg-slate-50 relative shadow-2xs group"
                  >
                    {uploadingMedia === 'cover' ? (
                      <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" />
                    ) : cover ? (
                      <img src={cover} className="w-full h-full object-cover absolute inset-0" alt="Banner preview" />
                    ) : (
                      <>
                        <ImageIcon className="w-5 h-5 text-slate-400 group-hover:text-indigo-500 transition-colors mb-1" />
                        <span className="text-[10px] font-bold text-slate-500 group-hover:text-indigo-600 transition-colors">
                          Upload Banner
                        </span>
                      </>
                    )}
                    <input
                      ref={coverInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleCoverUpload}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 2: SERVICES & PRICING */}
          <div className="space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-black text-slate-900 tracking-tight">2. Services & Print Rates</h2>
              <p className="text-xs text-slate-500 mt-0.5">Set your counter pricing — you can edit these anytime in your dashboard</p>
            </div>
            <div className="pt-1">
              <label className="block text-xs font-bold text-slate-700 mb-2.5">Base Print Rates (₹)</label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-slate-50/70 p-5 border border-slate-200/80 rounded-2xl shadow-2xs">
                  <div className="flex items-center justify-between mb-3 border-b border-slate-200/60 pb-2">
                    <h4 className="font-black text-slate-800 text-xs uppercase tracking-wider">Black & White (B&W)</h4>
                    <span className="text-[10px] text-slate-400 font-bold">Standard A4</span>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="font-semibold text-slate-600">1 Page:</span>
                      <div className="flex items-center">
                        <span className="text-slate-400 font-bold mr-1.5 text-xs">₹</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={getSetupPriceInput('bwPage1', 5)}
                          onChange={(e) => handleSetupPriceChange('bwPage1', e.target.value)}
                          onBlur={() => handleSetupPriceBlur('bwPage1', 5)}
                          className="w-20 px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-black text-slate-900 text-right outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition shadow-2xs"
                        />
                      </div>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-semibold text-slate-600">2 - 15 Pages (/page):</span>
                      <div className="flex items-center">
                        <span className="text-slate-400 font-bold mr-1.5 text-xs">₹</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={getSetupPriceInput('bwPage2To15', 3)}
                          onChange={(e) => handleSetupPriceChange('bwPage2To15', e.target.value)}
                          onBlur={() => handleSetupPriceBlur('bwPage2To15', 3)}
                          className="w-20 px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-black text-slate-900 text-right outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition shadow-2xs"
                        />
                      </div>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-semibold text-slate-600">16+ Pages (/page):</span>
                      <div className="flex items-center">
                        <span className="text-slate-400 font-bold mr-1.5 text-xs">₹</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={getSetupPriceInput('bwPage16Plus', 2)}
                          onChange={(e) => handleSetupPriceChange('bwPage16Plus', e.target.value)}
                          onBlur={() => handleSetupPriceBlur('bwPage16Plus', 2)}
                          className="w-20 px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-black text-slate-900 text-right outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition shadow-2xs"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50/70 p-5 border border-slate-200/80 rounded-2xl shadow-2xs">
                  <div className="flex items-center justify-between mb-3 border-b border-slate-200/60 pb-2">
                    <h4 className="font-black text-slate-800 text-xs uppercase tracking-wider">Color Print</h4>
                    <span className="text-[10px] text-slate-400 font-bold">Standard A4</span>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="font-semibold text-slate-600">1 Page:</span>
                      <div className="flex items-center">
                        <span className="text-slate-400 font-bold mr-1.5 text-xs">₹</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={getSetupPriceInput('colorPage1', 15)}
                          onChange={(e) => handleSetupPriceChange('colorPage1', e.target.value)}
                          onBlur={() => handleSetupPriceBlur('colorPage1', 15)}
                          className="w-20 px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-black text-slate-900 text-right outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition shadow-2xs"
                        />
                      </div>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-semibold text-slate-600">2 - 15 Pages (/page):</span>
                      <div className="flex items-center">
                        <span className="text-slate-400 font-bold mr-1.5 text-xs">₹</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={getSetupPriceInput('colorPage2To15', 10)}
                          onChange={(e) => handleSetupPriceChange('colorPage2To15', e.target.value)}
                          onBlur={() => handleSetupPriceBlur('colorPage2To15', 10)}
                          className="w-20 px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-black text-slate-900 text-right outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition shadow-2xs"
                        />
                      </div>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="font-semibold text-slate-600">16+ Pages (/page):</span>
                      <div className="flex items-center">
                        <span className="text-slate-400 font-bold mr-1.5 text-xs">₹</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={getSetupPriceInput('colorPage16Plus', 8)}
                          onChange={(e) => handleSetupPriceChange('colorPage16Plus', e.target.value)}
                          onBlur={() => handleSetupPriceBlur('colorPage16Plus', 8)}
                          className="w-20 px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-black text-slate-900 text-right outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition shadow-2xs"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">Services Provided</label>
              <div className="flex flex-wrap gap-2">
                {['Black & White Printing', 'Color Printing', 'Double-Sided Printing', 'Document Binding'].map((svc) => (
                  <button
                    type="button"
                    key={svc}
                    onClick={() => toggleService(svc)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition border cursor-pointer active:scale-95 ${
                      services.includes(svc)
                        ? 'bg-indigo-50 border-indigo-200 text-indigo-700 shadow-xs ring-1 ring-indigo-500/20'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    {svc}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-1">
              <label className="block text-xs font-bold text-slate-700 mb-2">Supported Paper Sizes</label>
              <div className="flex flex-wrap gap-2">
                {['A4', 'A3', 'Legal'].map((size) => (
                  <button
                    type="button"
                    key={size}
                    onClick={() => togglePaperSize(size)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition border cursor-pointer active:scale-95 ${
                      paperSizes.includes(size)
                        ? 'bg-indigo-50 border-indigo-200 text-indigo-700 shadow-xs ring-1 ring-indigo-500/20'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* SECTION 3: CONNECTED PRINTERS (OPTIONAL DURING SIGNUP) */}
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-black text-slate-900 tracking-tight">
                  3. Connected Printers <span className="text-xs font-semibold text-slate-400">(Optional)</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">Connect now or anytime later from your Dashboard &rarr; Printers tab</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowBridgeModal(true)}
                  className="flex items-center gap-1.5 text-xs bg-indigo-50 border border-indigo-200/80 text-indigo-700 font-bold hover:bg-indigo-100/70 px-3.5 py-2 rounded-xl transition shadow-xs cursor-pointer active:scale-[0.98]"
                >
                  <Printer className="w-3.5 h-3.5 text-indigo-600" />
                  Connect Printer
                </button>
                <button
                  type="button"
                  onClick={scanLocalPrinters}
                  disabled={isScanning}
                  className="flex items-center gap-1.5 text-xs bg-slate-100 hover:bg-slate-200/80 text-slate-700 font-bold px-3.5 py-2 rounded-xl transition shadow-xs disabled:opacity-50 cursor-pointer active:scale-[0.98]"
                >
                  {isScanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Scan className="w-3.5 h-3.5" />}
                  {isScanning ? 'Scanning...' : 'Auto-Detect'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddPrinterInput((v) => !v)}
                  className="flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-bold px-3 py-2 rounded-xl hover:bg-indigo-50/70 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Manually
                </button>
              </div>
            </div>

            {showAddPrinterInput && (
              <div className="flex items-center gap-2 p-3 bg-indigo-50/60 border border-indigo-200 rounded-2xl">
                <input
                  type="text"
                  value={manualPrinterName}
                  onChange={(e) => setManualPrinterName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddManualPrinter();
                    }
                  }}
                  placeholder="Enter printer model (e.g. Canon G2010, Epson L3210, HP LaserJet)"
                  className="flex-1 bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={handleAddManualPrinter}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddPrinterInput(false);
                    setManualPrinterName('');
                  }}
                  className="p-2 rounded-xl text-slate-500 hover:bg-white cursor-pointer"
                  aria-label="Cancel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {printers.length === 0 ? (
              <div className="text-center p-6 bg-slate-50/70 rounded-2xl border-2 border-dashed border-slate-200 text-slate-500 text-xs font-semibold">
                No printers added yet. You can skip this for now and connect your shop printer later.
              </div>
            ) : (
              <div className="space-y-3">
                {printers.map((printer) => (
                  <div
                    key={printer.id}
                    className="p-4 bg-slate-50/70 border border-slate-200/80 rounded-2xl flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl shrink-0">
                        <Printer className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        value={printer.name}
                        onChange={(e) => updatePrinter(printer.id, { name: e.target.value })}
                        className="bg-white border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:border-indigo-500 flex-1 min-w-0"
                        placeholder="Printer model name"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removePrinter(printer.id)}
                      className="text-slate-400 hover:text-rose-500 p-1.5 hover:bg-rose-50 rounded-lg transition cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SECTION 4: WEEKLY UPI SETTLEMENTS & ACCOUNT APPROVAL */}
          <div className="space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-black text-slate-900 tracking-tight">4. Payout UPI & Account Activation</h2>
              <p className="text-xs text-slate-500 mt-0.5">Receive automatic weekly Sunday payouts directly to your UPI ID</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-indigo-50/40 border border-indigo-200/80 p-5 rounded-2xl flex flex-col justify-between space-y-3.5 shadow-2xs">
                <div>
                  <h3 className="font-bold text-indigo-950 text-sm mb-1 flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-indigo-600" /> Weekly Sunday UPI Settlements
                  </h3>
                  <p className="text-indigo-800 text-xs leading-relaxed">
                    No Razorpay setup or API keys required. Customers pay online and your earnings are settled directly to your UPI ID every Sunday.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-indigo-950">
                    Your Shop Payout UPI ID <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="e.g. yourshop@okaxis or 9876543210@ybl"
                    className="w-full bg-white border border-indigo-200/80 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-2xs transition"
                  />
                  <p className="text-[11px] text-slate-600">
                    Track settlements or update your UPI ID anytime in Dashboard &rarr; Settlements.
                  </p>
                </div>
              </div>

              <div className="bg-slate-900 text-white border border-slate-800 p-5 rounded-2xl flex flex-col justify-between space-y-3 shadow-md">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-black text-white text-sm tracking-tight flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" /> Partner Account Plan
                    </h3>
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold px-2 py-0.5 rounded-md uppercase">
                      Free Start
                    </span>
                  </div>
                  <p className="text-slate-300 text-xs leading-relaxed">
                    Start with <strong>10 free orders</strong> on signup, or unlock <strong>Unlimited Orders</strong> with <strong>Business (₹599/mo Auto-Renew)</strong> or the <strong>1-Year Pass (₹5,999/yr)</strong>.
                  </p>
                </div>
                <Link
                  to="/pricing"
                  className="text-left text-xs font-bold text-indigo-300 hover:text-white flex items-center gap-1 transition"
                >
                  View Partner Plans &rarr;
                </Link>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || uploadingMedia !== null}
            className="w-full flex items-center justify-center gap-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white py-3.5 rounded-2xl font-black text-sm tracking-tight transition shadow-lg shadow-indigo-600/25 cursor-pointer disabled:opacity-70"
          >
            {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
            {saving
              ? isExistingShop
                ? 'Saving Changes...'
                : 'Creating Shop Account...'
              : isExistingShop
              ? 'Save Shop Changes'
              : 'Create Shop Account'}
          </button>
        </form>
      </div>

      <PrintBridgeModal
        isOpen={showBridgeModal}
        onClose={() => setShowBridgeModal(false)}
        shopId={user?.uid}
        shopName={name}
        onPrintersImported={handlePrintersImported}
      />
    </div>
  );
}
