import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';

export interface SpamFlagRecordClient {
  shopId: string;
  shopName?: string;
  ownerEmail?: string;
  phone?: string;
  referralCode?: string;
  referrerPartnerPhone?: string;
  referrerPartnerName?: string;
  matchedShopId: string;
  matchedShopName?: string;
  matchedOwnerEmail?: string;
  matchedPhone?: string;
  matchedReferralCode?: string;
  matchedSignals?: string[];
  status: 'flagged' | 'locked_on_payment' | 'confirmed_spam' | 'cleared';
  notifiedPartnerLocked?: boolean;
  paymentLockedAt?: number;
  planAtLock?: string;
  adminNote?: string;
  createdAt: number;
  updatedAt: number;
}

const SIGNAL_LABELS: Record<string, string> = {
  usb_printer_serial: 'USB Printer Serial',
  printer_id: 'Printer ID',
  printer_profile: 'Same Printer & District',
  machine_guid: 'Machine GUID',
  bios_uuid: 'BIOS UUID',
  board_serial: 'Motherboard Serial',
  device_token: 'Device ID',
  browser_fp: 'Browser Hardware ID',
  phone_number: 'Phone Number (History)',
};

interface Props {
  flags: SpamFlagRecordClient[];
  getAdminHeaders: () => Promise<Record<string, string>>;
}

export function AdminSpamAlertsPanel({ flags, getAdminHeaders }: Props) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'flagged' | 'locked_on_payment' | 'confirmed_spam' | 'cleared'
  >('active');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [scanningShops, setScanningShops] = useState(false);

  const handleBackfillScan = async () => {
    setScanningShops(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/spam/backfill-shops', {
        method: 'POST',
        headers,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not scan existing shops');
      }
      toast.success(`Scanned ${data.scanned} shops · Flagged ${data.flagged} duplicate matches.`);
    } catch (err: any) {
      toast.error(err?.message || 'Scan failed');
    } finally {
      setScanningShops(false);
    }
  };

  const counts = useMemo(() => {
    let active = 0;
    let locked = 0;
    let waiting = 0;
    let cleared = 0;
    for (const f of flags) {
      if (f.status === 'cleared') cleared++;
      else {
        active++;
        if (f.status === 'locked_on_payment' || f.status === 'confirmed_spam') locked++;
        else waiting++;
      }
    }
    return { total: flags.length, active, locked, waiting, cleared };
  }, [flags]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return flags.filter((f) => {
      if (statusFilter === 'active' && f.status === 'cleared') return false;
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'active' &&
        f.status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        String(f.shopName || '').toLowerCase().includes(q) ||
        String(f.shopId || '').toLowerCase().includes(q) ||
        String(f.ownerEmail || '').toLowerCase().includes(q) ||
        String(f.phone || '').toLowerCase().includes(q) ||
        String(f.referralCode || '').toLowerCase().includes(q) ||
        String(f.matchedShopName || '').toLowerCase().includes(q) ||
        String(f.matchedOwnerEmail || '').toLowerCase().includes(q) ||
        String(f.matchedPhone || '').toLowerCase().includes(q)
      );
    });
  }, [flags, search, statusFilter]);

  const handleUpdateStatus = async (
    flag: SpamFlagRecordClient,
    nextStatus: 'confirmed_spam' | 'cleared' | 'flagged'
  ) => {
    const key = `${flag.shopId}_${nextStatus}`;
    setBusyKey(key);
    try {
      await updateDoc(doc(db, 'spam_account_flags', flag.shopId), {
        status: nextStatus,
        updatedAt: Date.now(),
      });
      toast.success(
        nextStatus === 'cleared'
          ? `Cleared ${flag.shopName || flag.shopId} as legitimate.`
          : nextStatus === 'confirmed_spam'
          ? `Marked ${flag.shopName || flag.shopId} as confirmed spam (locked).`
          : `Re-flagged ${flag.shopName || flag.shopId}.`
      );
    } catch (err: any) {
      toast.error(err?.message || 'Could not update status');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSendLockedNotice = async (flag: SpamFlagRecordClient) => {
    if (!flag.referrerPartnerPhone) {
      toast.error('No referring partner WhatsApp number recorded for this shop.');
      return;
    }
    const key = `${flag.shopId}_notify`;
    setBusyKey(key);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/whatsapp/partners/send-referral-alert', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'spam_locked',
          shopId: flag.shopId,
          partnerPhone: flag.referrerPartnerPhone,
          partnerName: flag.referrerPartnerName || 'Partner',
          partnerCode: flag.referralCode || '',
          shopName: flag.shopName || 'Print Shop',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not deliver WhatsApp notice');
      }
      toast.success(`Sent locked referral notice to ${flag.referrerPartnerName || flag.referrerPartnerPhone}`);
    } catch (err: any) {
      toast.error(err?.message || 'WhatsApp send failed');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-rose-200/80 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5 text-rose-600" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Spam Account Detection (Admin Only)</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Detects duplicate accounts across <strong>Device ID</strong>, <strong>Browser Hardware ID</strong> (even in Incognito), <strong>Printer ID / Serial / Same-District Model</strong>, <strong>Machine GUID</strong>, and <strong>locked signup phone history</strong> (changing phone in Edit Profile cannot evade it). Flagged shops never see how they were detected.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={scanningShops}
          onClick={() => void handleBackfillScan()}
          className="h-9 px-3.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
          title="Scan all existing shops right now for duplicate phones and duplicate printers"
        >
          {scanningShops ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          <span>{scanningShops ? 'Scanning…' : 'Scan Existing Shops'}</span>
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Active Flags</p>
          <p className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">{counts.active}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Waiting for Payment</p>
          <p className="text-2xl font-bold text-amber-600 mt-1 tabular-nums">{counts.waiting}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Locked on Payment</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{counts.locked}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Cleared False Positives</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{counts.cleared}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search shop, Gmail, phone, or referral code..."
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-rose-200"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'active', label: `Active (${counts.active})` },
            { id: 'flagged', label: 'Pending Payment' },
            { id: 'locked_on_payment', label: 'Locked on Paid' },
            { id: 'cleared', label: `Cleared (${counts.cleared})` },
            { id: 'all', label: `All (${counts.total})` },
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setStatusFilter(btn.id as any)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                statusFilter === btn.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <ShieldCheck className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-800">No spam alerts in this view</p>
          <p className="text-xs text-slate-500 mt-1">New matches appear here instantaneously.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((flag) => {
            const isCleared = flag.status === 'cleared';
            const isLocked = flag.status === 'locked_on_payment' || flag.status === 'confirmed_spam';
            const notifyKey = `${flag.shopId}_notify`;
            const clearKey = `${flag.shopId}_cleared`;
            const confirmKey = `${flag.shopId}_confirmed_spam`;
            const reflagKey = `${flag.shopId}_flagged`;
            return (
              <div
                key={flag.shopId}
                className={`bg-white rounded-2xl border p-4 sm:p-5 space-y-4 ${
                  isCleared
                    ? 'border-slate-200'
                    : isLocked
                    ? 'border-rose-300 ring-1 ring-rose-100'
                    : 'border-amber-300 ring-1 ring-amber-100'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    {isCleared ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : isLocked ? (
                      <Lock className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">
                          {flag.shopName || 'Unnamed Shop'}
                        </h3>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                            isCleared
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : isLocked
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {isCleared
                            ? 'Cleared'
                            : flag.status === 'locked_on_payment'
                            ? 'Referral Locked on Payment'
                            : flag.status === 'confirmed_spam'
                            ? 'Confirmed Spam (Locked)'
                            : 'Flagged • Will Lock on Payment'}
                        </span>
                        {flag.notifiedPartnerLocked && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                            Partner Notified
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Detected {new Date(flag.createdAt || flag.updatedAt).toLocaleString('en-IN')}
                        {flag.paymentLockedAt
                          ? ` • Locked ${new Date(flag.paymentLockedAt).toLocaleString('en-IN')}`
                          : ''}
                        {flag.planAtLock ? ` • Plan: ${flag.planAtLock}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Admin-only signals */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(flag.matchedSignals || []).map((sig) => (
                      <span
                        key={sig}
                        className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white"
                      >
                        {SIGNAL_LABELS[sig] || sig}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Comparison Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-rose-50/50 border border-rose-200/80 p-3 space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                      New / Flagged Shop
                    </p>
                    <p className="font-bold text-slate-900">{flag.shopName || 'Unnamed Shop'}</p>
                    <p className="text-slate-600 font-mono text-[11px]">{flag.shopId}</p>
                    <p className="text-slate-700">Email: {flag.ownerEmail || '—'}</p>
                    <p className="text-slate-700">Phone: {flag.phone || '—'}</p>
                    <p className="text-slate-700">
                      Referral Code:{' '}
                      <span className="font-mono font-semibold">{flag.referralCode || 'None'}</span>
                      {flag.referrerPartnerName || flag.referrerPartnerPhone
                        ? ` (${flag.referrerPartnerName || flag.referrerPartnerPhone})`
                        : ''}
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Matched Original Shop
                    </p>
                    <p className="font-bold text-slate-900">{flag.matchedShopName || 'Earlier Shop'}</p>
                    <p className="text-slate-600 font-mono text-[11px]">{flag.matchedShopId}</p>
                    <p className="text-slate-700">Email: {flag.matchedOwnerEmail || '—'}</p>
                    <p className="text-slate-700">Phone: {flag.matchedPhone || '—'}</p>
                    <p className="text-slate-700">
                      Referral Code:{' '}
                      <span className="font-mono font-semibold">{flag.matchedReferralCode || 'None'}</span>
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  {!isCleared && flag.referrerPartnerPhone && (
                    <button
                      type="button"
                      disabled={busyKey === notifyKey}
                      onClick={() => void handleSendLockedNotice(flag)}
                      className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {busyKey === notifyKey ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>{flag.notifiedPartnerLocked ? 'Resend Locked Notice' : 'Send Locked Notice'}</span>
                    </button>
                  )}

                  {!isCleared && flag.status !== 'confirmed_spam' && (
                    <button
                      type="button"
                      disabled={busyKey === confirmKey}
                      onClick={() => void handleUpdateStatus(flag, 'confirmed_spam')}
                      className="h-8 px-3 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Confirm Locked</span>
                    </button>
                  )}

                  {!isCleared ? (
                    <button
                      type="button"
                      disabled={busyKey === clearKey}
                      onClick={() => void handleUpdateStatus(flag, 'cleared')}
                      className="h-8 px-3 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Clear False Positive</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyKey === reflagKey}
                      onClick={() => void handleUpdateStatus(flag, 'flagged')}
                      className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Re-Flag
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
