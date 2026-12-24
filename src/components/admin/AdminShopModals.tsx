import React, { useState, useEffect } from 'react';
import {
  X,
  Save,
  Loader2,
  MapPin,
  ExternalLink,
  MessageSquareWarning,
  Send,
  Copy,
  Check,
  Printer,
  Plus,
  Trash2,
  ShieldCheck,
  CreditCard,
  Clock,
  Store,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  Shop,
  KERALA_DISTRICTS,
  AdminVerificationRequest,
  parseCoordsFromMapLink,
  PrinterColorMode,
  getPrinterColorMode,
  mappedServicesForColorMode,
} from '../../types';
import { adminService } from '../../services/adminService';

const ALL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ALL_SERVICES = [
  'Black & White Printing',
  'Color Printing',
  'Double-Sided Printing',
  'Document Binding',
];

interface AdminShopDetailsModalProps {
  shop: Shop | null;
  onClose: () => void;
  onSaved: (updated: Shop) => void;
  onOpenRequestDetails: (shop: Shop) => void;
}

export function AdminShopDetailsModal({
  shop,
  onClose,
  onSaved,
  onOpenRequestDetails,
}: AdminShopDetailsModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [showFullNameboard, setShowFullNameboard] = useState(false);
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [mapLink, setMapLink] = useState('');
  const [status, setStatus] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [isOpen, setIsOpen] = useState(true);
  const [upiId, setUpiId] = useState('');
  const [upiName, setUpiName] = useState('');
  const [openingHours, setOpeningHours] = useState({ open: '09:00', close: '18:00' });
  const [workingDays, setWorkingDays] = useState<string[]>([]);
  const [services, setServices] = useState<string[]>([]);
  const [printers, setPrinters] = useState<
    { id: string; name: string; mappedServices: string[]; colorMode?: PrinterColorMode; testPrinted: boolean }[]
  >([]);
  const [newPrinterName, setNewPrinterName] = useState('');
  const [newPrinterMode, setNewPrinterMode] = useState<PrinterColorMode>('both');
  const [pricing, setPricing] = useState({
    bwPage1: 5,
    bwPage2To15: 3,
    bwPage16Plus: 2,
    colorPage1: 10,
    colorPage2To15: 8,
    colorPage16Plus: 7,
  });
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!shop) return;
    setName(shop.name || '');
    setEmail(shop.email || '');
    setPhone(shop.phone || '');
    setReferralCode(shop.referralCode ? String(shop.referralCode).toUpperCase() : '');
    setShowFullNameboard(false);
    setAddress(shop.address || '');
    setCity(shop.city || '');
    setDistrict(shop.district || '');
    setPinCode(shop.pinCode || '');
    setMapLink(shop.mapLink || '');
    setStatus(shop.status || 'approved');
    setIsOpen(shop.isOpen !== false);
    setUpiId(shop.upiId || '');
    setUpiName(shop.upiName || '');
    setOpeningHours(shop.openingHours || { open: '09:00', close: '18:00' });
    setWorkingDays(shop.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
    setServices(shop.services || ['Black & White Printing', 'Color Printing']);
    setPrinters(
      (shop.printers || []).map((p) => {
        const mode = getPrinterColorMode(p);
        return {
          ...p,
          colorMode: mode,
          mappedServices: mappedServicesForColorMode(mode),
        };
      })
    );
    setPricing({
      bwPage1: shop.pricing?.bwPage1 ?? shop.pricing?.bwBase ?? 5,
      bwPage2To15: shop.pricing?.bwPage2To15 ?? shop.pricing?.bwBase ?? 3,
      bwPage16Plus: shop.pricing?.bwPage16Plus ?? shop.pricing?.bwBase ?? 2,
      colorPage1: shop.pricing?.colorPage1 ?? shop.pricing?.colorBase ?? 10,
      colorPage2To15: shop.pricing?.colorPage2To15 ?? shop.pricing?.colorBase ?? 8,
      colorPage16Plus: shop.pricing?.colorPage16Plus ?? shop.pricing?.colorBase ?? 7,
    });
  }, [shop]);

  if (!shop) return null;

  const copyValue = async (key: string, val: string) => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      toast.success('Copied to clipboard');
      setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
    } catch {
      toast.error('Could not copy');
    }
  };

  const toggleItem = (
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    item: string
  ) => {
    setter(list.includes(item) ? list.filter((i) => i !== item) : [...list, item]);
  };

  const handleAddPrinter = () => {
    const trimmed = newPrinterName.trim();
    if (!trimmed) return;
    setPrinters((prev) => [
      ...prev,
      {
        id: `prn_${Date.now().toString(36)}`,
        name: trimmed,
        colorMode: newPrinterMode,
        mappedServices: mappedServicesForColorMode(newPrinterMode),
        testPrinted: true,
      },
    ]);
    setNewPrinterName('');
    setNewPrinterMode('both');
  };

  const handleUpdatePrinterMode = (id: string, mode: PrinterColorMode) => {
    setPrinters((prev) =>
      prev.map((p) =>
        p.id === id
          ? { ...p, colorMode: mode, mappedServices: mappedServicesForColorMode(mode) }
          : p
      )
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Shop name cannot be empty.');
      return;
    }

    setSaving(true);
    const toastId = toast.loading(`Saving details for ${name.trim()}...`);
    try {
      const cleanMapLink = mapLink.trim();
      const parsedCoords = cleanMapLink ? parseCoordsFromMapLink(cleanMapLink) : null;
      const updates: Partial<Shop> = {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        referralCode: referralCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32),
        address: address.trim(),
        city: city.trim(),
        district: district.trim(),
        pinCode: pinCode.trim(),
        mapLink: cleanMapLink,
        location: parsedCoords || (cleanMapLink ? shop.location : undefined),
        status,
        isOpen,
        upiId: upiId.trim().toLowerCase().replace(/[^a-z0-9@._-]/g, ''),
        upiName: upiName.trim(),
        upiEnabled: Boolean(upiId.trim()),
        openingHours,
        workingDays,
        services: services.length ? services : ['Black & White Printing', 'Color Printing'],
        paperSizes: ['A4'],
        printers,
        pricing: {
          ...(shop.pricing || {}),
          ...pricing,
          bwBase: pricing.bwPage16Plus,
          colorBase: pricing.colorPage16Plus,
        },
      };

      // Avoid passing `undefined` keys to Firestore updateDoc
      const cleanUpdates: Record<string, any> = {};
      Object.entries(updates).forEach(([k, v]) => {
        if (v !== undefined) cleanUpdates[k] = v;
      });
      if (!cleanMapLink) {
        cleanUpdates.location = null;
      }
      // Automatically clear any pending verification request once the shop is approved
      if (status === 'approved') {
        cleanUpdates.adminVerificationRequest = null;
        cleanUpdates.adminRequestDismissedId = '';
      }

      await adminService.updateShopByAdmin(shop.id, cleanUpdates);
      const updatedShop: Shop = {
        ...shop,
        ...cleanUpdates,
        updatedAt: Date.now(),
      };
      toast.success(`Saved all changes for "${updatedShop.name}"!`, { id: toastId });
      onSaved(updatedShop);
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save shop details', { id: toastId });
    } finally {
      setSaving(false);
    }
  };

  const mapHref =
    mapLink.trim() ||
    (shop.location ? `https://www.google.com/maps?q=${shop.location.lat},${shop.location.lng}` : '');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/65 backdrop-blur-xs"
      onClick={() => !saving && onClose()}
    >
      <div
        className="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center overflow-hidden shrink-0">
              {shop.logo ? (
                <img src={shop.logo} alt={shop.name} className="w-full h-full object-cover" />
              ) : (
                <Store className="w-5 h-5 text-white" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-base tracking-tight truncate">
                {shop.name || 'Unnamed Shop'}
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300 mt-0.5">
                <span className="font-mono">ID: {shop.id}</span>
                <button
                  type="button"
                  onClick={() => copyValue('id', shop.id)}
                  className="text-indigo-300 hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
                >
                  {copiedKey === 'id' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                </button>
                {shop.createdAt && (
                  <span>
                    • Joined {new Date(shop.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenRequestDetails(shop);
              }}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <MessageSquareWarning className="w-3.5 h-3.5" />
              <span>Request Details</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer transition"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Edit Form */}
        <form id="admin-edit-shop-form" onSubmit={handleSave} className="p-6 overflow-y-auto space-y-6 text-xs">
          {/* Verification & Consent Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400">Terms Consent</p>
                <p className="font-bold text-slate-800 mt-0.5">
                  {shop.termsAccepted ? 'Accepted' : 'Not Recorded'}
                </p>
                {shop.termsAcceptedAt && (
                  <p className="text-[10px] text-slate-500">
                    {new Date(shop.termsAcceptedAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                )}
              </div>
              {shop.termsAccepted ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
              )}
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
              <p className="text-[10px] font-bold uppercase text-slate-400">Approval Status</p>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'pending' | 'approved' | 'rejected')}
                className="mt-1 w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <option value="pending">Pending Verification</option>
                <option value="approved">Approved (Live)</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400">Counter Availability</p>
                <p className="font-bold text-slate-800 mt-0.5">
                  {isOpen ? 'Open for Orders' : 'Paused / Closed'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen((v) => !v)}
                className={`px-3 py-1.5 rounded-xl font-bold text-[11px] cursor-pointer transition border ${
                  isOpen
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-rose-100 text-rose-800 border-rose-300'
                }`}
              >
                {isOpen ? 'Open' : 'Paused'}
              </button>
            </div>
          </div>

          {shop.adminVerificationRequest && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-0.5 flex-1 min-w-0">
                <p className="text-[11px] font-bold text-amber-900 flex items-center gap-1.5">
                  <MessageSquareWarning className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Active Admin Request: {shop.adminVerificationRequest.title}</span>
                </p>
                <p className="text-[11px] text-amber-800">{shop.adminVerificationRequest.message}</p>
                <p className="text-[10px] text-amber-700/80">
                  Sent {new Date(shop.adminVerificationRequest.requestedAt).toLocaleString('en-IN')} •{' '}
                  {shop.adminRequestDismissedId === shop.adminVerificationRequest.id
                    ? 'Seen & closed by shop owner'
                    : 'Will pop up next time owner opens dashboard'}
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  const tId = toast.loading('Clearing verification request...');
                  try {
                    await adminService.updateShopByAdmin(shop.id, {
                      adminVerificationRequest: null,
                      adminRequestDismissedId: '',
                    });
                    onSaved({
                      ...shop,
                      adminVerificationRequest: null,
                      adminRequestDismissedId: '',
                    });
                    toast.success('Verification request cleared.', { id: tId });
                  } catch (err: any) {
                    toast.error(err?.message || 'Failed to clear request', { id: tId });
                  } finally {
                    setSaving(false);
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer transition shrink-0"
              >
                Clear Request
              </button>
            </div>
          )}

          {/* Section 1: Basic Identity */}
          <div className="space-y-3">
            <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2">
              1. Shop Identity &amp; Contact
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Shop Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-semibold text-slate-900"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Owner Phone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-semibold text-slate-900"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Owner Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-semibold text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700">Referral Code</label>
                  {referralCode && (
                    <button
                      type="button"
                      onClick={() => copyValue('ref', referralCode)}
                      className="text-[11px] text-indigo-600 hover:text-indigo-800 font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === 'ref' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>Copy</span>
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  maxLength={32}
                  value={referralCode}
                  onChange={(e) =>
                    setReferralCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32))
                  }
                  placeholder="No referral code entered"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white focus:border-indigo-500 outline-none font-mono text-xs font-bold uppercase text-emerald-700"
                />
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700">Shop Nameboard Photo</label>
                  {shop.nameboardImage && (
                    <button
                      type="button"
                      onClick={() => setShowFullNameboard((v) => !v)}
                      className="text-[11px] text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer"
                    >
                      {showFullNameboard ? 'Collapse' : 'View Larger'}
                    </button>
                  )}
                </div>
                {shop.nameboardImage ? (
                  <img
                    src={shop.nameboardImage}
                    alt={`${shop.name} nameboard`}
                    onClick={() => setShowFullNameboard((v) => !v)}
                    className={`w-full rounded-lg border border-slate-200 bg-white cursor-pointer transition-all ${
                      showFullNameboard ? 'max-h-72 object-contain' : 'h-16 object-cover'
                    }`}
                  />
                ) : (
                  <p className="text-[11px] text-slate-400 py-4 text-center bg-white border border-dashed border-slate-200 rounded-lg">
                    Not uploaded yet
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Section 2: Location & Google Maps */}
          <div className="space-y-3">
            <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2">
              2. Location, District &amp; Google Maps Verification
            </h4>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Full Shop Address</label>
              <textarea
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-semibold text-slate-900 resize-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">City / Town (Shown on QR)</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Aluva, Angamaly"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-semibold text-slate-900"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">District (14 Kerala Districts)</label>
                <select
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-semibold text-slate-900 cursor-pointer"
                >
                  <option value="">Select District</option>
                  {KERALA_DISTRICTS.map((dist) => (
                    <option key={dist} value={dist}>
                      {dist}
                    </option>
                  ))}
                  {district && !KERALA_DISTRICTS.includes(district as any) && (
                    <option value={district}>{district}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">PIN Code</label>
                <input
                  type="text"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-semibold text-slate-900"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-slate-700">Google Maps Link</label>
                {mapHref && (
                  <a
                    href={mapHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-indigo-600 hover:text-indigo-800 font-bold inline-flex items-center gap-1"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Open in Google Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <input
                type="url"
                value={mapLink}
                onChange={(e) => setMapLink(e.target.value)}
                placeholder="https://maps.app.goo.gl/..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-mono text-[11px] text-slate-800"
              />
            </div>
          </div>

          {/* Section 3: Payout UPI Details */}
          <div className="space-y-3">
            <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
              3. Settlement UPI Credentials
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">Payout UPI ID</label>
                  {upiId && (
                    <button
                      type="button"
                      onClick={() => copyValue('upi', upiId)}
                      className="text-[11px] text-indigo-600 hover:text-indigo-800 font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === 'upi' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>Copy</span>
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={upiId}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  onChange={(e) => setUpiId(e.target.value.toLowerCase().replace(/[^a-z0-9@._-]/g, ''))}
                  placeholder="shop@okaxis"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-mono font-semibold text-slate-900 lowercase"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">UPI Registered Name</label>
                <input
                  type="text"
                  value={upiName}
                  onChange={(e) => setUpiName(e.target.value)}
                  placeholder="Account holder name on UPI"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-semibold text-slate-900"
                />
              </div>
            </div>
          </div>

          {/* Section 4: Hours, Working Days & Services */}
          <div className="space-y-3">
            <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-indigo-600" />
              4. Hours &amp; Services
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Opening Time</label>
                <input
                  type="time"
                  value={openingHours.open}
                  onChange={(e) => setOpeningHours({ ...openingHours, open: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-semibold text-slate-900"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Closing Time</label>
                <input
                  type="time"
                  value={openingHours.close}
                  onChange={(e) => setOpeningHours({ ...openingHours, close: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-semibold text-slate-900"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Working Days</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_DAYS.map((day) => (
                    <button
                      type="button"
                      key={day}
                      onClick={() => toggleItem(workingDays, setWorkingDays, day)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                        workingDays.includes(day)
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {day.slice(0, 3)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1.5">Services</label>
              <div className="flex flex-wrap gap-1.5">
                {ALL_SERVICES.map((svc) => (
                  <button
                    type="button"
                    key={svc}
                    onClick={() => toggleItem(services, setServices, svc)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                      services.includes(svc)
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {svc}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Section 5: Print Rates */}
          <div className="space-y-3">
            <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2">
              5. Counter Print Rates (₹ per page)
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              {[
                { key: 'bwPage1', label: 'B&W 1 pg' },
                { key: 'bwPage2To15', label: 'B&W 2–15' },
                { key: 'bwPage16Plus', label: 'B&W 16+' },
                { key: 'colorPage1', label: 'Color 1 pg' },
                { key: 'colorPage2To15', label: 'Color 2–15' },
                { key: 'colorPage16Plus', label: 'Color 16+' },
              ].map((item) => (
                <div key={item.key}>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">{item.label}</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={(pricing as any)[item.key]}
                    onChange={(e) =>
                      setPricing((prev) => ({
                        ...prev,
                        [item.key]: Number(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-bold text-slate-900 text-right"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Section 6: Connected Printers */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2 flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5 text-indigo-600" />
              6. Mapped Printers ({printers.length})
            </h4>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newPrinterName}
                onChange={(e) => setNewPrinterName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddPrinter();
                  }
                }}
                placeholder="Add printer name (e.g. Epson L3210)"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-semibold text-slate-800"
              />
              <select
                value={newPrinterMode}
                onChange={(e) => setNewPrinterMode(e.target.value as PrinterColorMode)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-800 outline-none focus:border-indigo-500"
                aria-label="New printer color type"
              >
                <option value="both">Color &amp; B&amp;W</option>
                <option value="bw">B&amp;W Only</option>
                <option value="color">Color Only</option>
              </select>
              <button
                type="button"
                onClick={handleAddPrinter}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
            {printers.length > 0 && (
              <div className="space-y-2 pt-1">
                {printers.map((p) => {
                  const mode = getPrinterColorMode(p);
                  return (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Printer className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span className="font-bold text-slate-800 truncate">{p.name}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {(
                          [
                            { id: 'bw', label: 'B&W' },
                            { id: 'color', label: 'Color' },
                            { id: 'both', label: 'Color & B&W' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleUpdatePrinterMode(p.id, opt.id)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                              mode === opt.id
                                ? opt.id === 'bw'
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setPrinters((prev) => prev.filter((item) => item.id !== p.id))}
                          className="ml-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label="Remove printer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Branding preview if available */}
          {(shop.logo || shop.coverImage) && (
            <div className="space-y-2">
              <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2">
                7. Uploaded Branding Assets
              </h4>
              <div className="flex flex-wrap items-center gap-4">
                {shop.logo && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-slate-500 block">Logo</span>
                    <img
                      src={shop.logo}
                      alt="Shop Logo"
                      className="w-16 h-16 rounded-xl object-cover border border-slate-200"
                    />
                  </div>
                )}
                {shop.coverImage && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-slate-500 block">Banner</span>
                    <img
                      src={shop.coverImage}
                      alt="Shop Banner"
                      className="w-40 h-16 rounded-xl object-cover border border-slate-200"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Changes sync immediately to the partner&apos;s dashboard &amp; public QR page.</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="admin-edit-shop-form"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-xs"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{saving ? 'Saving...' : 'Save All Changes'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface AdminRequestDetailsModalProps {
  shop: Shop | null;
  adminEmail?: string | null;
  onClose: () => void;
  onUpdated: (shopId: string, request: AdminVerificationRequest | null) => void;
}

const REQUEST_TEMPLATES: Array<{
  category: AdminVerificationRequest['category'];
  label: string;
  title: string;
  message: string;
}> = [
  {
    category: 'map_link',
    label: 'Shop Not Visible on Google Maps',
    title: 'Please Update Your Google Maps Link',
    message:
      'We checked the Google Maps link you submitted, but we could not see your print shop at that location. Please open Google Maps, select your exact storefront pin, tap Share → Copy Link, and update your Google Maps Link in Shop Settings so we can verify your shop.',
  },
  {
    category: 'address',
    label: 'Verify Address / City / District',
    title: 'Please Confirm Your Shop Address Details',
    message:
      'Please review and update your full shop address, City / Town, District, and PIN code under Shop Settings so customers can identify your counter accurately.',
  },
  {
    category: 'upi',
    label: 'Verify Payout UPI ID & Name',
    title: 'Please Confirm Your Payout UPI Details',
    message:
      'Please check and update both your Payout UPI ID and UPI Registered Account Holder Name in Dashboard → Settlements so your weekly Sunday payouts can be processed without delay.',
  },
  {
    category: 'general',
    label: 'Custom Details Request',
    title: 'Additional Verification Details Needed',
    message: '',
  },
];

export function AdminRequestDetailsModal({
  shop,
  adminEmail,
  onClose,
  onUpdated,
}: AdminRequestDetailsModalProps) {
  const [selectedPreset, setSelectedPreset] = useState<string>('');
  const [category, setCategory] = useState<AdminVerificationRequest['category']>('general');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  // Always start completely blank when opened so nothing can ever be sent accidentally without explicit admin input
  useEffect(() => {
    setSelectedPreset('');
    setCategory('general');
    setTitle('');
    setMessage('');
  }, [shop?.id]);

  if (!shop) return null;

  const applyTemplate = (tpl: (typeof REQUEST_TEMPLATES)[number]) => {
    setSelectedPreset(tpl.category);
    setCategory(tpl.category);
    setTitle(tpl.title);
    setMessage(tpl.message);
  };

  const canSend = Boolean(title.trim() && message.trim()) && !sending;

  const handleSend = async () => {
    const cleanTitle = title.trim();
    const cleanMsg = message.trim();
    if (!cleanTitle || !cleanMsg) {
      toast.error('Please pick a preset or enter both a title and message before sending.');
      return;
    }

    setSending(true);
    const toastId = toast.loading(`Sending details request to ${shop.name}...`);
    try {
      const payload: AdminVerificationRequest = {
        id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        message: cleanMsg,
        category,
        requestedAt: Date.now(),
        requestedBy: adminEmail || 'EaziPrints Verification Team',
      };

      await adminService.updateShopByAdmin(shop.id, {
        adminVerificationRequest: payload,
        adminRequestDismissedId: '',
      });

      toast.success(
        `Request sent! It will automatically pop up when "${shop.name}" opens their dashboard.`,
        { id: toastId, duration: 5000 }
      );
      onUpdated(shop.id, payload);
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send details request', { id: toastId });
    } finally {
      setSending(false);
    }
  };

  const handleClearActive = async () => {
    setSending(true);
    const toastId = toast.loading('Clearing active request...');
    try {
      await adminService.updateShopByAdmin(shop.id, {
        adminVerificationRequest: null,
        adminRequestDismissedId: '',
      });
      toast.success('Cleared active verification request.', { id: toastId });
      onUpdated(shop.id, null);
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Could not clear request', { id: toastId });
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs"
      onClick={() => !sending && onClose()}
    >
      <div
        className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <MessageSquareWarning className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-sm">Request Correct Details</h3>
              <p className="text-[11px] text-slate-600 truncate max-w-[280px]">{shop.name}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          {shop.adminVerificationRequest && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-[11px] font-bold text-slate-800">
                  Active Request: {shop.adminVerificationRequest.title}
                </p>
                <p className="text-[11px] text-slate-600 line-clamp-2">
                  {shop.adminVerificationRequest.message}
                </p>
              </div>
              <button
                type="button"
                disabled={sending}
                onClick={handleClearActive}
                className="text-[10px] font-bold text-rose-600 hover:text-rose-800 underline shrink-0 cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1.5">
              Quick Presets <span className="text-slate-400 font-normal">(optional — click to fill)</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {REQUEST_TEMPLATES.map((tpl) => (
                <button
                  type="button"
                  key={tpl.category}
                  onClick={() => applyTemplate(tpl)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                    selectedPreset === tpl.category
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Popup Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault();
              }}
              placeholder="Choose a preset above or type a title..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-semibold text-slate-900"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Message to Shop Owner <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe the missing or incorrect details you need the shop owner to update..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-medium text-slate-800 resize-none leading-relaxed"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Nothing is sent until you explicitly click &ldquo;Send to Shop Dashboard&rdquo; below.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={sending}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canSend}
              onClick={handleSend}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-xs"
            >
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{sending ? 'Sending...' : 'Send to Shop Dashboard'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
