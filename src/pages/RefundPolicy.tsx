import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  Mail,
  MessageCircle,
  HelpCircle,
  ShoppingBag,
  Printer,
  Store,
} from 'lucide-react';
import { APP_WHATSAPP_SUPPORT_URL } from '../constants/contact';

export function RefundPolicy() {
  return (
    <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 lg:px-8 animate-fade-in">
      <div className="mb-8">
        <Link
          to="/"
          className="inline-flex items-center text-sm font-semibold text-indigo-600 hover:text-indigo-500 transition focus:outline-none focus:ring-2 focus:ring-indigo-400 rounded-lg p-1"
        >
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          Back to Home
        </Link>
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
        {/* Policy Header Banner */}
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 px-8 py-10 text-white text-center">
          <div className="flex justify-center mb-4">
            <div className="bg-emerald-500/20 border border-emerald-400/30 p-3.5 rounded-2xl text-emerald-400">
              <RefreshCw className="w-8 h-8" />
            </div>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black mb-2 tracking-tight">Refund &amp; Cancellation Policy</h1>
          <p className="text-slate-300 text-xs sm:text-sm max-w-xl mx-auto">
            Clear distinction between Taking Prints (Print Orders) and EaziPrints Store Orders. Last Updated:{' '}
            {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
          </p>
        </div>

        {/* Content Body */}
        <div className="p-6 sm:p-10 md:p-12 space-y-8 text-slate-700 text-sm leading-relaxed">
          {/* Quick Policy Overview Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-5 flex items-start gap-3.5">
              <Printer className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="text-amber-950 font-extrabold text-sm sm:text-base">
                  Taking Prints: No Refund Policy
                </h2>
                <p className="text-xs text-amber-900 leading-relaxed">
                  We do <strong>not</strong> provide refunds for taking prints (print orders). If any problem occurs with your print job, please <strong>connect directly with the shop owner</strong>.
                </p>
              </div>
            </div>

            <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-5 flex items-start gap-3.5">
              <ShoppingBag className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="text-emerald-950 font-extrabold text-sm sm:text-base">
                  Store Orders: Refunds Provided in Store
                </h2>
                <p className="text-xs text-emerald-900 leading-relaxed">
                  Eligible product orders placed through the <strong>EaziPrints Store</strong> are covered by Store refunds for damaged, defective, or unshipped items.
                </p>
              </div>
            </div>
          </div>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-950 pb-2 border-b border-slate-100 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-500"></span>
              1. Taking Prints (Print Orders) — No Refund Policy
            </h2>
            <p>
              EaziPrints operates as an automated QR and cloud printing platform connecting you with local independent print shops.{' '}
              <strong>We do not provide refunds for taking prints</strong> once a print order is placed.
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-slate-700 space-y-1.5">
                <p className="font-bold text-slate-900">
                  If any problem happens with your print, connect directly with the shop owner:
                </p>
                <p>
                  For any print-related issue — such as paper jams, ink smudges, wrong print settings, incomplete pages, printer downtime, or counter delays — please show your pickup token and speak directly with the <strong>print shop owner</strong> at the counter for an on-spot reprint or direct resolution.
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-950 pb-2 border-b border-slate-100 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
              2. EaziPrints Store Orders — Refunds Provided in Store
            </h2>
            <p>
              While print orders are non-refundable through the platform, <strong>refunds are provided in the EaziPrints Store</strong> for eligible Store purchases (such as paper boxes, inks, printer consumables, laminated signs, and store supplies) in any of the following cases:
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <li className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="text-xs"><strong>Damaged or Defective Product:</strong> Store item arrived physically damaged, leaked, or unusable.</span>
              </li>
              <li className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="text-xs"><strong>Wrong Item Delivered:</strong> Product received in your Store order differs from the item or option ordered.</span>
              </li>
              <li className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="text-xs"><strong>Order Cancelled Before Dispatch:</strong> Store orders cancelled prior to supplier dispatch are eligible for full Store refund.</span>
              </li>
              <li className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="text-xs"><strong>Failed or Duplicate Store Billing:</strong> Any extra charge for a Store order is refunded back to your source account.</span>
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-950 pb-2 border-b border-slate-100 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
              3. Store Refund Turnaround
            </h2>
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex items-center gap-4">
              <Clock className="w-8 h-8 text-indigo-600 shrink-0" />
              <div>
                <h3 className="font-bold text-xs sm:text-sm text-slate-900">Store Order Refund Timeline</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Approved EaziPrints Store refunds are initiated to your original payment source (UPI, Debit/Credit Card, or NetBanking) and typically reflect within <strong>3–5 banking business days</strong>.
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-950 pb-2 border-b border-slate-100 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
              4. How to Resolve an Issue
            </h2>
            <ol className="list-decimal pl-5 space-y-2 text-xs sm:text-sm text-slate-600">
              <li>
                <strong>For Taking Prints (Print Orders):</strong> Connect directly with the{' '}
                <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                  <Store className="w-3.5 h-3.5 text-indigo-600" />
                  shop owner
                </span>{' '}
                at the counter with your pickup token so they can help resolve any printing issue right away.
              </li>
              <li>
                <strong>For Store Orders:</strong> Message us directly on{' '}
                <a
                  href={APP_WHATSAPP_SUPPORT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-700 font-bold underline hover:text-emerald-800"
                >
                  WhatsApp Support
                </a>{' '}
                or email{' '}
                <a href="mailto:eazi.prints1@gmail.com" className="text-indigo-600 font-bold hover:underline">
                  eazi.prints1@gmail.com
                </a>{' '}
                with your Store Order ID.
              </li>
            </ol>
          </section>

          {/* Official Business & Support Contact Details */}
          <section className="bg-slate-900 text-slate-200 p-6 sm:p-7 rounded-2xl border border-slate-800 space-y-3">
            <h3 className="text-white font-extrabold text-base flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-indigo-400" />
              Official Business Contact &amp; Store Support
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              For EaziPrints Store order refunds or platform support, reach our team directly:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  <strong>Email:</strong>{' '}
                  <a href="mailto:eazi.prints1@gmail.com" className="hover:underline text-white">
                    eazi.prints1@gmail.com
                  </a>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  <strong>WhatsApp Support:</strong>{' '}
                  <a
                    href={APP_WHATSAPP_SUPPORT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-300 font-bold underline hover:text-emerald-200"
                  >
                    Message directly on WhatsApp
                  </a>
                </span>
              </div>
              <div className="sm:col-span-2 text-slate-400 text-[11px] pt-1">
                <strong>Registered Business Office:</strong> EaziPrints Technologies, Near Municipal Bus Stand, Thrissur, Kerala - 680001, India.
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
