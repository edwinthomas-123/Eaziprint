import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType, signInWithGoogle } from '../firebase';
import {
  Shop,
  isValidGoogleMapsLink,
  parseCoordsFromMapLink,
  PrinterColorMode,
  getPrinterColorMode,
  mappedServicesForColorMode,
  getShopVerificationCode,
} from '../types';
import {
  INDIAN_STATES,
  getDistrictsByState,
  findStateByDistrict,
} from '../constants/indiaLocations';
import { collectDeviceSignals, syncShopAccountSignals } from '../utils/deviceSignals';
import { clearPartnerCache } from '../utils/partner';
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
  MapPin,
  ExternalLink,
  FileText,
  Check,
  Tag,
} from 'lucide-react';
import { PrintBridgeModal } from '../components/PrintBridgeModal';
import {
  isFakeMockPrinter,
  loadDeletedPrinterNames,
  saveDeletedPrinterNames,
} from '../components/WindowsPrinterManager';
import {
  prepareShopLogoDataUrl,
  prepareShopBannerDataUrl,
  prepareShopNameboardDataUrl,
  SAFE_SHOP_IMAGE_ACCEPT,
} from '../utils/shopMediaUpload';
import { LOCAL_AGENT_URL, getRelayDocId, RELAY_ONLINE_TIMEOUT_MS } from '../utils/printerConnectorScripts';
import { parseRelayPrinters } from '../utils/printDispatch';
import { normalizeWaPhoneClient } from '../utils/whatsappUtils';

const DEFAULT_PRICING = {
  bwBase: 2,
  bwDoubleSide: 3,
  bwPage1: 5,
  bwPage2To15: 3,
  bwPage16Plus: 2,
  colorBase: 7,
  colorDoubleSide: 12,
  colorPage1: 10,
  colorPage2To15: 8,
  colorPage16Plus: 7,
};

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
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
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [district, setDistrict] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [mapLink, setMapLink] = useState('');
  const [services, setServices] = useState<string[]>(['Black & White Printing', 'Color Printing']);
  const [logo, setLogo] = useState<string | null>(null);
  const [cover, setCover] = useState<string | null>(null);
  const [nameboard, setNameboard] = useState<string | null>(null);
  const [referralCode, setReferralCode] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = (params.get('ref') || params.get('referral') || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 32);
      if (fromUrl.length >= 2) {
        localStorage.setItem('eaziprints_referral_code', fromUrl);
        return fromUrl;
      }
      const fromStorage = (localStorage.getItem('eaziprints_referral_code') || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 32);
      return fromStorage.length >= 2 ? fromStorage : '';
    } catch (_) {
      return '';
    }
  });
  const [referralAutoApplied, setReferralAutoApplied] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = (params.get('ref') || params.get('referral') || '').trim();
      const fromStorage = (localStorage.getItem('eaziprints_referral_code') || '').trim();
      return fromUrl.length >= 2 || fromStorage.length >= 2;
    } catch (_) {
      return false;
    }
  });
  const [uploadingMedia, setUploadingMedia] = useState<'logo' | 'cover' | 'nameboard' | null>(null);

  const [printers, setPrinters] = useState<
    { id: string; name: string; mappedServices: string[]; colorMode?: PrinterColorMode; testPrinted: boolean }[]
  >([]);
  const [manualPrinterName, setManualPrinterName] = useState('');
  const [manualPrinterMode, setManualPrinterMode] = useState<PrinterColorMode>('both');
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
  const [upiName, setUpiName] = useState<string>('');
  const [termsAccepted, setTermsAccepted] = useState<boolean>(false);
  const [showTermsModal, setShowTermsModal] = useState<boolean>(false);
  const [showBridgeModal, setShowBridgeModal] = useState<boolean>(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const nameboardInputRef = useRef<HTMLInputElement>(null);
  const setupHydratedRef = useRef<boolean>(false);

  const getDraftKey = (uid: string) => `eaziprints_shop_setup_draft_${uid}`;

  const persistPrintersState = (
    nextList: {
      id: string;
      name: string;
      mappedServices: string[];
      colorMode?: PrinterColorMode;
      testPrinted: boolean;
      isDefault?: boolean;
      connectionType?: string;
      status?: string;
      isReady?: boolean;
    }[]
  ) => {
    setPrinters(nextList);
    const cleanList = stripUndefined(nextList);
    try {
      localStorage.setItem('eaziprints_saved_printers', JSON.stringify(cleanList));
    } catch (_) {}
    if (isExistingShop && user?.uid) {
      setDoc(
        doc(db, 'shops', user.uid),
        { printers: cleanList, paperSizes: ['A4'], updatedAt: Date.now() },
        { merge: true }
      ).catch(() => {});
    }
  };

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
      setupHydratedRef.current = false;
      try {
        const docRef = doc(db, 'shops', user!.uid);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          setIsExistingShop(true);
          const data = docSnap.data() as Shop;
          setName(data.name || '');
          setPhone(data.phone || '');
          setAddress(data.address || '');
          setCity(data.city || '');
          setDistrict(data.district || '');
          setStateName(data.state || findStateByDistrict(data.district) || '');
          setPinCode(data.pinCode || '');
          setServices(data.services || ['Black & White Printing', 'Color Printing']);
          if (data.coverImage) setCover(data.coverImage);
          if (data.logo) setLogo(data.logo);
          if (data.nameboardImage) setNameboard(data.nameboardImage);
          // Existing shops can never add or change a referral code after registration
          setReferralCode(data.referralCode ? String(data.referralCode).toUpperCase() : '');
          setReferralAutoApplied(false);
          try {
            localStorage.removeItem('eaziprints_referral_code');
            const params = new URLSearchParams(window.location.search);
            if (params.has('ref') || params.has('referral')) {
              params.delete('ref');
              params.delete('referral');
              const qs = params.toString();
              window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
            }
          } catch (_) {}
          if (data.printers && data.printers.length > 0) {
            const loadedPrinters = data.printers
              .filter((p) => !isFakeMockPrinter(p.name))
              .map((p) => {
                const mode = getPrinterColorMode(p);
                return {
                  ...p,
                  colorMode: mode,
                  mappedServices: mappedServicesForColorMode(mode),
                };
              });
            setPrinters(loadedPrinters);
            try {
              localStorage.setItem('eaziprints_saved_printers', JSON.stringify(loadedPrinters));
            } catch (_) {}
          }
          if (data.openingHours) setOpeningHours(data.openingHours);
          if (data.workingDays) setWorkingDays(data.workingDays);
          const isLegacyDemoLink =
            (data.mapLink || '').trim() === 'https://www.google.com/maps?q=9.9312,76.2673';
          setMapLink(isLegacyDemoLink ? '' : data.mapLink || '');
          if (data.upiId) setUpiId(data.upiId.toLowerCase());
          if (data.upiName) setUpiName(data.upiName);
          if (data.termsAccepted) setTermsAccepted(true);
          if (data.pricing) {
            setPricing({
              ...DEFAULT_PRICING,
              ...data.pricing,
              bwPage1: data.pricing.bwPage1 ?? data.pricing.bwBase ?? 5,
              bwPage2To15: data.pricing.bwPage2To15 ?? data.pricing.bwBase ?? 3,
              bwPage16Plus: data.pricing.bwPage16Plus ?? data.pricing.bwBase ?? 2,
              colorPage1: data.pricing.colorPage1 ?? data.pricing.colorBase ?? 10,
              colorPage2To15: data.pricing.colorPage2To15 ?? data.pricing.colorBase ?? 8,
              colorPage16Plus: data.pricing.colorPage16Plus ?? data.pricing.colorBase ?? 7,
            });
          }
        } else {
          setIsExistingShop(false);
          let restoredPrinters: any[] = [];
          try {
            const rawDraft = localStorage.getItem(getDraftKey(user!.uid));
            if (rawDraft) {
              const draft = JSON.parse(rawDraft);
              if (draft.name) setName(String(draft.name));
              if (draft.phone) setPhone(String(draft.phone));
              if (draft.address) setAddress(String(draft.address));
              if (draft.city) setCity(String(draft.city));
              if (draft.district) setDistrict(String(draft.district));
              if (draft.state) {
                setStateName(String(draft.state));
              } else if (draft.district) {
                setStateName(findStateByDistrict(String(draft.district)));
              }
              if (draft.pinCode) setPinCode(String(draft.pinCode));
              if (draft.mapLink) setMapLink(String(draft.mapLink));
              if (Array.isArray(draft.services) && draft.services.length > 0) setServices(draft.services);
              if (draft.openingHours?.open && draft.openingHours?.close) setOpeningHours(draft.openingHours);
              if (Array.isArray(draft.workingDays) && draft.workingDays.length > 0) setWorkingDays(draft.workingDays);
              if (draft.pricing) setPricing({ ...DEFAULT_PRICING, ...draft.pricing });
              if (draft.upiId) setUpiId(String(draft.upiId).toLowerCase().replace(/[^a-z0-9@._-]/g, ''));
              if (draft.upiName) setUpiName(String(draft.upiName));
              if (draft.referralCode) {
                setReferralCode((prev) =>
                  prev || String(draft.referralCode).toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32)
                );
              }
              if (typeof draft.termsAccepted === 'boolean') setTermsAccepted(draft.termsAccepted);
              if (Array.isArray(draft.printers) && draft.printers.length > 0) {
                restoredPrinters = draft.printers.filter((p: any) => p?.name && !isFakeMockPrinter(p.name));
              }
            }
          } catch (_) {}

          // Ensure a fresh ?ref= link or stored referral code always fills the Referral Code box on new shop signup
          try {
            const params = new URLSearchParams(window.location.search);
            const urlRef = (params.get('ref') || params.get('referral') || '')
              .trim()
              .toUpperCase()
              .replace(/[^A-Z0-9_-]/g, '')
              .slice(0, 32);
            const storedRef = (localStorage.getItem('eaziprints_referral_code') || '')
              .trim()
              .toUpperCase()
              .replace(/[^A-Z0-9_-]/g, '')
              .slice(0, 32);
            const effectiveRef = urlRef.length >= 2 ? urlRef : storedRef.length >= 2 ? storedRef : '';
            if (effectiveRef) {
              setReferralCode(effectiveRef);
              setReferralAutoApplied(true);
              localStorage.setItem('eaziprints_referral_code', effectiveRef);
            }
          } catch (_) {}

          if (restoredPrinters.length === 0) {
            try {
              const savedLocal = localStorage.getItem('eaziprints_saved_printers');
              if (savedLocal) {
                const parsedLocal = JSON.parse(savedLocal);
                if (Array.isArray(parsedLocal)) {
                  restoredPrinters = parsedLocal.filter((p: any) => p?.name && !isFakeMockPrinter(p.name));
                }
              }
            } catch (_) {}
          }

          if (restoredPrinters.length === 0) {
            try {
              const relaySnap = await getDoc(doc(db, 'device_sessions', getRelayDocId(user!.uid)));
              if (relaySnap.exists()) {
                const rData = relaySnap.data() as any;
                const lastPing = Number(rData?.lastPing || 0);
                if (lastPing > 0 && Date.now() - lastPing < RELAY_ONLINE_TIMEOUT_MS) {
                  const parsedRelay = parseRelayPrinters(rData);
                  restoredPrinters = parsedRelay.map((p: any) => ({
                    id: p.id || `prn_${p.name.replace(/[^a-zA-Z0-9]/g, '_')}`,
                    name: p.name,
                    colorMode: 'both' as PrinterColorMode,
                    mappedServices: mappedServicesForColorMode('both'),
                    testPrinted: true,
                    isDefault: Boolean(p.isDefault),
                    ...(p.status !== undefined ? { status: p.status } : {}),
                    ...(p.isReady !== undefined ? { isReady: p.isReady } : {}),
                  }));
                }
              }
            } catch (_) {}
          }

          if (restoredPrinters.length > 0) {
            const normalized = restoredPrinters.map((p: any) => {
              const mode = getPrinterColorMode(p);
              return {
                ...p,
                colorMode: mode,
                mappedServices: mappedServicesForColorMode(mode),
                testPrinted: Boolean(p.testPrinted ?? true),
              };
            });
            setPrinters(normalized);
            try {
              localStorage.setItem('eaziprints_saved_printers', JSON.stringify(normalized));
            } catch (_) {}
          }
        }
      } catch (e: any) {
        console.warn('Could not load existing shop config:', e?.message);
      } finally {
        setupHydratedRef.current = true;
        setLoading(false);
      }
    }

    checkExistingShop();
  }, [user, authLoading]);

  // Auto-save first-setup draft so nothing entered during registration is lost before completion
  useEffect(() => {
    if (!user?.uid || isExistingShop || loading || !setupHydratedRef.current) return;
    try {
      localStorage.setItem(
        getDraftKey(user.uid),
        JSON.stringify({
          name,
          phone,
          address,
          city,
          state: stateName,
          district,
          pinCode,
          mapLink,
          services,
          printers,
          openingHours,
          workingDays,
          pricing,
          upiId,
          upiName,
          referralCode,
          termsAccepted,
        })
      );
    } catch (_) {}
  }, [
    user?.uid,
    isExistingShop,
    loading,
    name,
    phone,
    address,
    city,
    stateName,
    district,
    pinCode,
    mapLink,
    services,
    printers,
    openingHours,
    workingDays,
    pricing,
    upiId,
    upiName,
    referralCode,
    termsAccepted,
  ]);

  const toggleService = (svc: string) => {
    setServices((prev) =>
      prev.includes(svc) ? prev.filter((s) => s !== svc) : [...prev, svc]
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

  const handleNameboardUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    try {
      setUploadingMedia('nameboard');
      const dataUrl = await prepareShopNameboardDataUrl(file);
      setNameboard(dataUrl);
      toast.success('Shop nameboard photo added');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to add nameboard photo.');
    } finally {
      setUploadingMedia(null);
    }
  };

  const handlePrintersImported = (imported: Array<{ name: string; isDefault?: boolean }>) => {
    const defaultMode: PrinterColorMode =
      services.includes('Color Printing') && !services.includes('Black & White Printing')
        ? 'color'
        : services.includes('Black & White Printing') && !services.includes('Color Printing')
        ? 'bw'
        : 'both';
    const newPrinters = imported
      .filter((p) => !isFakeMockPrinter(p.name))
      .map((p) => ({
        id: `prn_${p.name.replace(/[^a-zA-Z0-9]/g, '_')}`,
        name: p.name,
        colorMode: defaultMode,
        mappedServices: mappedServicesForColorMode(defaultMode),
        testPrinted: true,
        isDefault: Boolean(p.isDefault),
      }));
    if (newPrinters.length === 0) return;
    const existingNames = new Set(printers.map((p) => p.name.toLowerCase()));
    const filtered = newPrinters.filter((np) => !existingNames.has(np.name.toLowerCase()));
    const nextList = [...printers, ...filtered];
    persistPrintersState(nextList);
    if (filtered.length > 0) {
      toast.success(`Connected ${filtered.length} printer(s) to your shop!`);
    }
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

    // Check active EaziPrints Local Connector Agent (127.0.0.1:17777)
    try {
      const res = await fetch(`${LOCAL_AGENT_URL}/status`, { signal: AbortSignal.timeout(1500) });
      if (res.ok) {
        const data = await res.json();
        if (data?.ok && Array.isArray(data.printers) && data.printers.length > 0) {
          handlePrintersImported(data.printers);
          toast.success(`Found and connected ${data.printers.length} printer(s)!`, { id: toastId });
          setIsScanning(false);
          return;
        }
      }
    } catch (_) {}

    // Check live Firestore printer relay
    if (user?.uid) {
      try {
        const relaySnap = await getDoc(doc(db, 'device_sessions', getRelayDocId(user.uid)));
        if (relaySnap.exists()) {
          const rData = relaySnap.data() as any;
          const lastPing = Number(rData?.lastPing || 0);
          if (lastPing > 0 && Date.now() - lastPing < RELAY_ONLINE_TIMEOUT_MS) {
            const parsed = parseRelayPrinters(rData);
            if (parsed.length > 0) {
              handlePrintersImported(parsed);
              toast.success(`Found and connected ${parsed.length} printer(s)!`, { id: toastId });
              setIsScanning(false);
              return;
            }
          }
        }
      } catch (_) {}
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

    toast('No local printer detected right now. Click Connect Printer or add your printer anytime.', {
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
    const nextList = [
      ...printers,
      {
        id: Math.random().toString(36).substring(7),
        name: trimmed,
        colorMode: manualPrinterMode,
        mappedServices: mappedServicesForColorMode(manualPrinterMode),
        testPrinted: false,
      },
    ];
    persistPrintersState(nextList);
    setManualPrinterName('');
    setManualPrinterMode('both');
    setShowAddPrinterInput(false);
    toast.success(`Added printer "${trimmed}"`);
  };

  const removePrinter = (id: string) => {
    const nextList = printers.filter((p) => p.id !== id);
    persistPrintersState(nextList);
    toast.success('Printer removed');
  };

  const updatePrinter = (id: string, updates: any) => {
    const nextList = printers.map((p) => (p.id === id ? { ...p, ...updates } : p));
    persistPrintersState(nextList);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanAddress = address.trim();
    const cleanCity = city.trim();
    const cleanState = stateName.trim();
    const cleanDistrict = district.trim();
    const cleanPinCode = pinCode.trim();
    const cleanMapLink = mapLink.trim();
    const cleanUpi = upiId.trim().toLowerCase().replace(/[^a-z0-9@._-]/g, '');
    const cleanUpiName = upiName.trim();

    if (!cleanName) {
      toast.error('Please enter your print shop name.');
      return;
    }
    const normalizedPhone = normalizeWaPhoneClient(cleanPhone);
    if (!normalizedPhone) {
      toast.error('Please enter a valid WhatsApp / mobile number (e.g. 9876543210).');
      return;
    }
    if (!cleanAddress) {
      toast.error('Please enter your full shop address.');
      return;
    }
    if (!cleanCity) {
      toast.error('Please enter your City / Town name.');
      return;
    }
    if (!cleanState) {
      toast.error('Please select your State / UT from the list.');
      return;
    }
    if (!cleanDistrict) {
      toast.error('Please select your District from the list.');
      return;
    }
    if (!cleanPinCode) {
      toast.error('Please enter your 6-digit PIN Code.');
      return;
    }
    if (!cleanMapLink || !isValidGoogleMapsLink(cleanMapLink)) {
      toast.error('Please paste a valid Google Maps link for your shop (required for verification).');
      return;
    }
    if (!cleanUpi || !cleanUpi.includes('@')) {
      toast.error('Please enter your valid UPI ID (e.g. yourshop@okaxis) for weekly Sunday settlements.');
      return;
    }
    if (!cleanUpiName || cleanUpiName.length < 2) {
      toast.error('Please enter the UPI registered account holder name.');
      return;
    }
    if (!termsAccepted) {
      toast.error('Please review and tick the Terms & Conditions consent box to complete registration.');
      return;
    }

    setSaving(true);

    let finalPrinters = printers.filter((p) => p?.name && !isFakeMockPrinter(p.name));
    if (finalPrinters.length === 0) {
      try {
        const savedLocal = localStorage.getItem('eaziprints_saved_printers');
        if (savedLocal) {
          const parsedLocal = JSON.parse(savedLocal);
          if (Array.isArray(parsedLocal)) {
            finalPrinters = parsedLocal.filter((p: any) => p?.name && !isFakeMockPrinter(p.name));
          }
        }
      } catch (_) {}
    }

    const parsedLocation = cleanMapLink ? parseCoordsFromMapLink(cleanMapLink) : null;
    const isSuperAdmin = user.email?.toLowerCase() === 'edwinmoothedan2006@gmail.com';

    const shopData: Record<string, any> = {
      name: cleanName,
      phone: normalizedPhone,
      email: user.email || '',
      address: cleanAddress,
      city: cleanCity,
      state: cleanState,
      district: cleanDistrict,
      pinCode: cleanPinCode,
      mapLink: cleanMapLink,
      location: parsedLocation,
      services: services.length > 0 ? services : ['Black & White Printing', 'Color Printing'],
      coverImage: cover,
      logo,
      nameboardImage: nameboard,
      paperSizes: ['A4'],
      printers: finalPrinters,
      openingHours,
      workingDays,
      razorpayEnabled: true,
      upiId: cleanUpi,
      upiName: cleanUpiName,
      upiEnabled: true,
      termsAccepted: true,
      termsAcceptedAt: Date.now(),
      pricing: {
        ...pricing,
        bwBase: pricing.bwPage16Plus ?? pricing.bwBase ?? 2,
        colorBase: pricing.colorPage16Plus ?? pricing.colorBase ?? 7,
      },
      updatedAt: Date.now(),
    };

    // Only set initial creation fields on brand-new shop registration
    // (firestore.rules locks status, ownerId, and referralCode strictly to creation)
    if (!isExistingShop) {
      shopData.ownerId = user.uid;
      shopData.referralCode = referralCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
      shopData.status = isSuperAdmin ? 'approved' : 'pending';
      shopData.shopCode = getShopVerificationCode(user.uid);
      // Allow new shops to immediately use the app (QR, printers, dashboard) while awaiting admin verification
      shopData.isOpen = true;
      shopData.autoPrintEnabled = true;
      shopData.rating = 5.0;
      shopData.createdAt = Date.now();
    }

    try {
      const cleanShopData = stripUndefined(shopData);
      await setDoc(doc(db, 'shops', user.uid), cleanShopData, { merge: true });
      try {
        localStorage.setItem('eaziprints_saved_printers', JSON.stringify(cleanShopData.printers || []));
        if (finalPrinters.length > 0) {
          const savedNames = new Set(finalPrinters.map((p: any) => String(p?.name || '').toLowerCase()));
          for (const scopeId of [user.uid, '']) {
            const curDel = loadDeletedPrinterNames(scopeId);
            const nextDel = curDel.filter((n) => !savedNames.has(n));
            if (nextDel.length !== curDel.length) {
              saveDeletedPrinterNames(scopeId, nextDel);
            }
          }
          // If an active relay session has an empty printersJson array, repair it with the shop's connected printers
          getDoc(doc(db, 'device_sessions', getRelayDocId(user.uid)))
            .then((relaySnap) => {
              if (!relaySnap.exists()) return;
              const existing = parseRelayPrinters(relaySnap.data());
              if (existing.length === 0) {
                setDoc(
                  doc(db, 'device_sessions', getRelayDocId(user.uid)),
                  { printersJson: JSON.stringify(finalPrinters) },
                  { merge: true }
                ).catch(() => {});
              }
            })
            .catch(() => {});
        }
        if (!isExistingShop) {
          localStorage.setItem('autoPrintEnabled', 'true');
          localStorage.removeItem('eaziprints_referral_code');
        }
        clearPartnerCache(user.uid);
        localStorage.removeItem(getDraftKey(user.uid));
      } catch (_) {}

      if (!isExistingShop) {
        user.getIdToken()
          .then(async (token) => {
            const { deviceToken, browserFp } = await collectDeviceSignals();
            await fetch('/api/shops/notify-registered', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ deviceToken, browserFp }),
            }).catch(() => {});
          })
          .catch(() => {});
      } else {
        user.getIdToken()
          .then((token) =>
            syncShopAccountSignals(token, {
              phone: cleanShopData.phone,
              district: cleanShopData.district || cleanShopData.city,
              printers: cleanShopData.printers,
            })
          )
          .catch(() => {});
      }

      if (!isExistingShop && !isSuperAdmin) {
        toast.success('Shop account created! You can start using your dashboard while we verify your store.', { duration: 5000 });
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
          {referralCode && (
            <div className="mt-4 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              <Tag className="w-3.5 h-3.5 shrink-0" />
              <span>
                Partner referral code <strong className="font-mono tracking-wider">{referralCode}</strong> will be applied automatically after sign-in.
              </span>
            </div>
          )}
        </div>
        <p className="text-xs text-slate-600 max-w-md mx-auto border-y border-slate-100 py-3 tabular-nums">
          <span className="font-semibold text-slate-900">1000+ shops already registered all over India</span>{' '}
          with EaziPrints, saving{' '}
          <span className="font-semibold text-emerald-700">50,000+ hours</span>.{' '}
          <span className="font-semibold text-slate-900">You&apos;re next.</span>
        </p>
        <div className="pt-1">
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

            <div className="space-y-6">
              <div className="w-full space-y-4">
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
                    WhatsApp / Mobile Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    inputMode="tel"
                    maxLength={18}
                    placeholder="e.g. 9876543210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-4 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none text-sm font-semibold text-slate-800 transition shadow-2xs"
                  />
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Used for payout updates, plan reminders, and shop contact — no verification message needed.
                  </p>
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      State / Union Territory <span className="text-rose-500">*</span>
                    </label>
                    <select
                      required
                      value={stateName}
                      onChange={(e) => {
                        const nextState = e.target.value;
                        setStateName(nextState);
                        const allowed = getDistrictsByState(nextState);
                        if (!allowed.includes(district)) {
                          setDistrict('');
                        }
                      }}
                      className="w-full px-3.5 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none text-sm font-semibold text-slate-800 transition shadow-2xs cursor-pointer"
                    >
                      <option value="">Select State / UT</option>
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      District <span className="text-rose-500">*</span>
                    </label>
                    <select
                      required
                      disabled={!stateName}
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none text-sm font-semibold text-slate-800 transition shadow-2xs cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <option value="">
                        {stateName ? 'Select District' : 'Select State first'}
                      </option>
                      {getDistrictsByState(stateName).map((dist) => (
                        <option key={dist} value={dist}>
                          {dist}
                        </option>
                      ))}
                      {district && !getDistrictsByState(stateName).includes(district) && (
                        <option value={district}>{district}</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      City / Town <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Kochi, Bengaluru, Pune"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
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
                      placeholder="6-digit PIN"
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
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Google Maps Shop Link <span className="text-rose-500">*</span>
                    </label>
                    {mapLink.trim() && isValidGoogleMapsLink(mapLink) && (
                      <a
                        href={mapLink.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
                      >
                        <MapPin className="w-3 h-3" />
                        <span>Verify Link</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <input
                    type="url"
                    required
                    placeholder="https://maps.app.goo.gl/... or https://www.google.com/maps/..."
                    value={mapLink}
                    onChange={(e) => setMapLink(e.target.value)}
                    className="w-full px-4 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none text-xs font-semibold text-slate-800 transition shadow-2xs"
                  />
                  <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                    <strong>Required for shop verification.</strong> Open Google Maps, select your print shop location, tap <strong>Share → Copy link</strong>, and paste it above.
                  </p>
                </div>
              </div>

              {/* Clean 3-Card Media Upload Grid: Logo, Banner & Shop Nameboard */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-black text-slate-900">Shop Photos &amp; Verification</h3>
                    <p className="text-[11px] text-slate-500">
                      Only verified JPG, PNG, or WebP photos (max 10 MB) are accepted for security.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* Shop Logo */}
                  <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800">Shop Logo</label>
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
                      className="w-full h-28 rounded-xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center cursor-pointer hover:border-indigo-500 hover:bg-indigo-50/50 transition overflow-hidden bg-white group relative"
                    >
                      {uploadingMedia === 'logo' ? (
                        <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
                      ) : logo ? (
                        <img src={logo} alt="Logo preview" className="w-full h-full object-contain p-2" />
                      ) : (
                        <>
                          <ImageIcon className="w-6 h-6 text-slate-400 group-hover:text-indigo-500 transition-colors mb-1" />
                          <span className="text-[11px] font-bold text-slate-600 group-hover:text-indigo-600">
                            Upload Logo
                          </span>
                          <span className="text-[10px] text-slate-400">JPG, PNG, WebP</span>
                        </>
                      )}
                    </div>
                    <input
                      type="file"
                      ref={logoInputRef}
                      onChange={handleLogoUpload}
                      accept={SAFE_SHOP_IMAGE_ACCEPT}
                      className="hidden"
                    />
                  </div>

                  {/* Shop Banner */}
                  <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800">Shop Banner</label>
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
                      className="w-full h-28 rounded-xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center cursor-pointer hover:border-indigo-500 hover:bg-indigo-50/50 transition overflow-hidden bg-white group relative"
                    >
                      {uploadingMedia === 'cover' ? (
                        <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
                      ) : cover ? (
                        <img src={cover} className="w-full h-full object-cover absolute inset-0" alt="Banner preview" />
                      ) : (
                        <>
                          <ImageIcon className="w-6 h-6 text-slate-400 group-hover:text-indigo-500 transition-colors mb-1" />
                          <span className="text-[11px] font-bold text-slate-600 group-hover:text-indigo-600">
                            Upload Banner
                          </span>
                          <span className="text-[10px] text-slate-400">Store header image</span>
                        </>
                      )}
                      <input
                        ref={coverInputRef}
                        type="file"
                        accept={SAFE_SHOP_IMAGE_ACCEPT}
                        className="hidden"
                        onChange={handleCoverUpload}
                      />
                    </div>
                  </div>

                  {/* Shop Nameboard / Storefront */}
                  <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800">Shop Nameboard</label>
                      {nameboard && (
                        <button
                          type="button"
                          onClick={() => setNameboard(null)}
                          className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div
                      onClick={() => nameboardInputRef.current?.click()}
                      className="w-full h-28 rounded-xl border-2 border-dashed border-indigo-200 flex flex-col items-center justify-center cursor-pointer hover:border-indigo-500 hover:bg-indigo-50/50 transition overflow-hidden bg-white group relative"
                    >
                      {uploadingMedia === 'nameboard' ? (
                        <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
                      ) : nameboard ? (
                        <img src={nameboard} className="w-full h-full object-cover absolute inset-0" alt="Shop nameboard preview" />
                      ) : (
                        <>
                          <Store className="w-6 h-6 text-indigo-400 group-hover:text-indigo-600 transition-colors mb-1" />
                          <span className="text-[11px] font-bold text-slate-700 group-hover:text-indigo-700">
                            Upload Nameboard
                          </span>
                          <span className="text-[10px] text-slate-400">Front board photo</span>
                        </>
                      )}
                      <input
                        ref={nameboardInputRef}
                        type="file"
                        accept={SAFE_SHOP_IMAGE_ACCEPT}
                        className="hidden"
                        onChange={handleNameboardUpload}
                      />
                    </div>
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
                          value={getSetupPriceInput('colorPage1', 10)}
                          onChange={(e) => handleSetupPriceChange('colorPage1', e.target.value)}
                          onBlur={() => handleSetupPriceBlur('colorPage1', 10)}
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
                          value={getSetupPriceInput('colorPage2To15', 8)}
                          onChange={(e) => handleSetupPriceChange('colorPage2To15', e.target.value)}
                          onBlur={() => handleSetupPriceBlur('colorPage2To15', 8)}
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
                          value={getSetupPriceInput('colorPage16Plus', 7)}
                          onChange={(e) => handleSetupPriceChange('colorPage16Plus', e.target.value)}
                          onBlur={() => handleSetupPriceBlur('colorPage16Plus', 7)}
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
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 bg-indigo-50/60 border border-indigo-200 rounded-2xl">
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
                <select
                  value={manualPrinterMode}
                  onChange={(e) => setManualPrinterMode(e.target.value as PrinterColorMode)}
                  className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500"
                  aria-label="Printer color type"
                >
                  <option value="both">Color &amp; B&amp;W</option>
                  <option value="bw">B&amp;W Only</option>
                  <option value="color">Color Only</option>
                </select>
                <div className="flex items-center gap-1.5">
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
                      setManualPrinterMode('both');
                    }}
                    className="p-2 rounded-xl text-slate-500 hover:bg-white cursor-pointer"
                    aria-label="Cancel"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {printers.length === 0 ? (
              <div className="text-center p-6 bg-slate-50/70 rounded-2xl border-2 border-dashed border-slate-200 text-slate-500 text-xs font-semibold">
                No printers added yet. You can skip this for now and connect your shop printer later.
              </div>
            ) : (
              <div className="space-y-3">
                {printers.map((printer) => {
                  const currentMode = getPrinterColorMode(printer);
                  return (
                    <div
                      key={printer.id}
                      className="p-4 bg-slate-50/70 border border-slate-200/80 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                        <div className="flex items-center gap-1">
                          {(
                            [
                              { id: 'bw', label: 'B&W Only' },
                              { id: 'color', label: 'Color Only' },
                              { id: 'both', label: 'Color & B&W' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                updatePrinter(printer.id, {
                                  colorMode: opt.id,
                                  mappedServices: mappedServicesForColorMode(opt.id),
                                })
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                currentMode === opt.id
                                  ? opt.id === 'bw'
                                    ? 'bg-slate-900 border-slate-900 text-white'
                                    : 'bg-indigo-600 border-indigo-600 text-white'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => removePrinter(printer.id)}
                          className="text-slate-400 hover:text-rose-500 p-1.5 hover:bg-rose-50 rounded-lg transition cursor-pointer shrink-0"
                          aria-label="Remove printer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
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
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-indigo-950">
                      Your Shop Payout UPI ID <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={upiId}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      onChange={(e) => setUpiId(e.target.value.toLowerCase().replace(/[^a-z0-9@._-]/g, ''))}
                      placeholder="e.g. yourshop@okaxis or 9876543210@ybl"
                      className="w-full bg-white border border-indigo-200/80 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-800 lowercase outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-2xs transition"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-indigo-950">
                      UPI Registered Name (Account Holder Name) <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={upiName}
                      onChange={(e) => setUpiName(e.target.value)}
                      placeholder="Name displayed on GPay / PhonePe / Bank UPI"
                      className="w-full bg-white border border-indigo-200/80 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-2xs transition"
                    />
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Track settlements or update your UPI details anytime in Dashboard &rarr; Settlements.
                  </p>
                </div>
              </div>

              <div className="bg-slate-900 text-white border border-slate-800 p-5 rounded-2xl flex flex-col justify-between space-y-3 shadow-md">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-black text-white text-sm tracking-tight flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" /> Instant Counter Access
                    </h3>
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold px-2 py-0.5 rounded-md uppercase">
                      Ready to Use
                    </span>
                  </div>
                  <p className="text-slate-300 text-xs leading-relaxed">
                    Right after registration, you can connect your printer, print your counter QR standee, and start using your dashboard immediately while our team verifies your shop profile.
                  </p>
                </div>
                <p className="text-[11px] font-semibold text-slate-400">
                  Full partner account details unlock in your dashboard once verification is complete.
                </p>
              </div>
            </div>
          </div>

          {/* OPTIONAL REFERRAL CODE — shown strictly during initial shop creation (lifetime once-only) */}
          {!isExistingShop && (
            <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-0.5 max-w-md">
                <label className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-slate-500" />
                  Referral Code <span className="text-[11px] font-normal text-slate-400">(Optional · One-time only)</span>
                </label>
                <p className="text-xs text-slate-500">
                  {referralAutoApplied && referralCode
                    ? `Referral code ${referralCode} was applied automatically from your invite link.`
                    : 'Enter your partner referral code if you were invited to EaziPrints. This cannot be changed after registration.'}
                </p>
              </div>
              <div className="flex flex-col items-start sm:items-end gap-1">
                <input
                  type="text"
                  maxLength={32}
                  value={referralCode}
                  onChange={(e) => {
                    const next = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
                    setReferralCode(next);
                    setReferralAutoApplied(false);
                  }}
                  placeholder="e.g. KL482"
                  className={`w-full sm:w-52 px-3.5 py-2.5 bg-white border rounded-xl font-mono text-xs font-semibold text-slate-900 uppercase tracking-wider focus:ring-2 focus:ring-slate-900/10 outline-none ${
                    referralAutoApplied && referralCode
                      ? 'border-emerald-300 focus:border-emerald-500'
                      : 'border-slate-200 focus:border-slate-400'
                  }`}
                />
                {referralAutoApplied && referralCode && (
                  <span className="text-[11px] font-semibold text-emerald-700">
                    Auto-applied from referral link
                  </span>
                )}
              </div>
            </div>
          )}

          {/* SECTION 5: TERMS & CONDITIONS CONSENT */}
          <div className="space-y-3 pt-1">
            <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                  <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                    Partner Agreement &amp; Consent
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTermsModal(true)}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-800 underline underline-offset-2 cursor-pointer"
                >
                  Read Terms &amp; Conditions
                </button>
              </div>

              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                />
                <span className="text-xs text-slate-600 leading-relaxed">
                  I confirm that all business, location, and UPI payout details submitted above are accurate, and I have read and agree to the{' '}
                  <button
                    type="button"
                    onClick={() => setShowTermsModal(true)}
                    className="font-bold text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                  >
                    EaziPrints Partner Terms &amp; Conditions
                  </button>{' '}
                  and{' '}
                  <Link
                    to="/privacy"
                    target="_blank"
                    className="font-bold text-indigo-600 hover:text-indigo-800 underline"
                  >
                    Privacy Policy
                  </Link>
                  .
                </span>
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || uploadingMedia !== null || !termsAccepted}
            className="w-full flex items-center justify-center gap-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white py-3.5 rounded-2xl font-black text-sm tracking-tight transition shadow-lg shadow-indigo-600/25 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
            {saving
              ? isExistingShop
                ? 'Saving Changes...'
                : 'Creating Shop Account...'
              : isExistingShop
              ? 'Save Shop Changes'
              : 'Agree & Complete Shop Registration'}
          </button>
        </form>
      </div>

      {/* PARTNER TERMS & CONDITIONS MODAL */}
      {showTermsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => setShowTermsModal(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center">
                  <FileText className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-bold tracking-tight">EaziPrints Partner Terms &amp; Conditions</h3>
                  <p className="text-[11px] text-slate-300">Please review these terms before activating your partner account</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                aria-label="Close terms"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs text-slate-600 leading-relaxed">
              <p>
                Welcome to EaziPrints. By registering a print shop partner account on EaziPrints, you agree to be bound by the terms and operational standards outlined below. These terms govern your participation as a verified print counter on the EaziPrints platform.
              </p>

              <div className="space-y-1">
                <h4 className="font-bold text-slate-900 text-xs">1. Partner Eligibility &amp; Store Verification</h4>
                <p>
                  Partners must operate a legitimate printing storefront and be at least 18 years of age. During registration, you must provide accurate business information including your shop name, complete street address, city, state, district, PIN code, and a working Google Maps location link. WhatsApp number verification is required before purchasing a paid plan or requesting settlements. EaziPrints reviews submitted storefront details prior to activation and may request updated verification information through your Shop Dashboard whenever location or contact records require clarification.
                </p>
              </div>

              <div className="space-y-1">
                <h4 className="font-bold text-slate-900 text-xs">2. Counter QR Code, Listings &amp; Pricing</h4>
                <p>
                  Upon registration, EaziPrints provides a dedicated counter QR standee and online storefront link for your shop. You retain full control over your per-page Black &amp; White and Color printing rates, supported paper sizes, working days, and store open/paused status. You are responsible for keeping your listed hours and pricing accurate so walk-in customers receive consistent service.
                </p>
              </div>

              <div className="space-y-1">
                <h4 className="font-bold text-slate-900 text-xs">3. Printing Standards &amp; Order Fulfillment</h4>
                <p>
                  Partners agree to maintain functional printing hardware, adequate ink/toner and paper stock, and a stable connection for the EaziPrints Printer Connector when using automatic printing. Orders must be printed accurately according to customer preferences including color mode, page range, orientation, duplex settings, and copy count. No refunds are provided for taking prints; if any problem occurs with a print, customers are instructed to connect directly with the shop owner, and partners agree to provide prompt reprints or resolve customer issues fairly.
                </p>
              </div>

              <div className="space-y-1">
                <h4 className="font-bold text-slate-900 text-xs">4. Customer Payments, Processing &amp; Weekly Settlements</h4>
                <p>
                  Customer online print payments are securely processed through EaziPrints's integrated payment gateway so partners do not need to register or maintain separate merchant accounts. Verified partner earnings from completed paid orders are reconciled and transferred every Sunday to the partner's registered UPI ID and account holder name on file. Partners are responsible for ensuring their UPI ID and registered UPI account name remain valid and up to date in Dashboard &rarr; Settlements.
                </p>
              </div>

              <div className="space-y-1">
                <h4 className="font-bold text-slate-900 text-xs">5. Customer Document Privacy &amp; Data Security</h4>
                <p>
                  Customer files uploaded for printing are strictly confidential and may only be accessed for fulfilling the specific print order. Partners must never copy, retain, redistribute, photograph, or misuse customer documents. EaziPrints automatically clears completed order files after fulfillment in accordance with our Privacy Policy, and partners must similarly ensure local temporary copies are not retained improperly.
                </p>
              </div>

              <div className="space-y-1">
                <h4 className="font-bold text-slate-900 text-xs">6. Acceptable Use &amp; Legal Compliance</h4>
                <p>
                  Partners agree not to misuse the platform for fraudulent transactions, misleading store listings, or unauthorized commercial distribution. Partners remain solely responsible for complying with local trade licenses, tax regulations, and applicable Indian laws governing printing businesses.
                </p>
              </div>

              <div className="space-y-1">
                <h4 className="font-bold text-slate-900 text-xs">7. Subscription Plans, Modifications &amp; Account Standing</h4>
                <p>
                  New partner accounts begin with our free starter allowance and may upgrade to paid monthly or annual unlimited plans at any time. EaziPrints reserves the right to pause, restrict, or terminate accounts that violate these terms, provide unverifiable storefront details, or repeatedly fail to fulfill paid customer orders.
                </p>
              </div>

              <div className="space-y-1">
                <h4 className="font-bold text-slate-900 text-xs">8. Limitation of Liability &amp; Governing Law</h4>
                <p>
                  EaziPrints provides its software and print routing infrastructure on an "as available" basis and is not liable for indirect losses arising from third-party internet outages, hardware malfunctions, or banking delays outside its reasonable control. These terms are governed by the laws of India, with jurisdiction in the competent courts of Kerala, India.
                </p>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setTermsAccepted(true);
                  setShowTermsModal(false);
                }}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                <Check className="w-3.5 h-3.5" />
                <span>I Agree &amp; Accept</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <PrintBridgeModal
        isOpen={showBridgeModal}
        onClose={() => setShowBridgeModal(false)}
        shopId={user?.uid}
        shopName={name}
        mappedPrinters={printers}
        onPrintersUpdated={(updated) => {
          const normalized = updated
            .filter((p) => p?.name && !isFakeMockPrinter(p.name))
            .map((p: any) => {
              const mode = getPrinterColorMode(p);
              return {
                id: p.id,
                name: p.name,
                colorMode: mode,
                mappedServices: mappedServicesForColorMode(mode),
                testPrinted: Boolean(p.testPrinted),
                isDefault: Boolean(p.isDefault),
                connectionType: p.connectionType,
                status: p.status,
                isReady: p.isReady,
              };
            });
          persistPrintersState(normalized);
        }}
      />
    </div>
  );
}
