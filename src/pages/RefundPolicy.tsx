import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw, ShieldCheck, CheckCircle2, AlertCircle, Clock, Mail, Phone, HelpCircle } from 'lucide-react';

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
            100% Transparent, Fair, and Customer-First Guarantee. Last Updated: {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
          </p>
        </div>

        {/* Content Body */}
        <div className="p-6 sm:p-10 md:p-12 space-y-8 text-slate-700 text-sm leading-relaxed">
          {/* Commitment Highlight */}
          <div className="bg-emerald-50/80 border border-emerald-200/80 rounded-2xl p-5 sm:p-6 flex items-start gap-4">
            <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-emerald-950 font-extrabold text-base">Our Zero Hidden Fees &amp; Fair Print Guarantee</h2>
              <p className="text-xs sm:text-sm text-emerald-800 leading-relaxed">
                We believe you should only pay for prints that meet high-quality standards. There are zero surprise service charges, hidden restocking fees, or cancellation penalties on verified quality claims.
              </p>
            </div>
          </div>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-950 pb-2 border-b border-slate-100 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
              1. When You Are Eligible for a Full Refund or Instant Free Reprint
            </h2>
            <p>
              Because print orders are custom-manufactured on physical paper, once printing has commenced they cannot be reused. However, you are 100% covered and entitled to an immediate reprint or full monetary refund in any of the following scenarios:
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <li className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="text-xs"><strong>Printer Hardware Failure:</strong> Paper jams, toner streaks, misaligned margins, or smudged ink caused by shop machinery.</span>
              </li>
              <li className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="text-xs"><strong>Incorrect Print Settings:</strong> Color print requested but printed in Black &amp; White, or incorrect paper size (e.g. A3 instead of A4).</span>
              </li>
              <li className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="text-xs"><strong>Shop Unavailability / Closure:</strong> If the chosen print shop is closed, power-out, or unable to fulfill your print job within the agreed pickup window.</span>
              </li>
              <li className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="text-xs"><strong>Duplicate / Double Billing:</strong> Any gateway glitch resulting in multiple charges for the same order ID will be refunded automatically.</span>
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-950 pb-2 border-b border-slate-100 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
              2. Order Cancellation Window
            </h2>
            <p>
              You can cancel your order free of charge at any moment <strong>before</strong> the destination shop's counter operator starts printing:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li><strong>Pending / Queued Status:</strong> 100% full instant refund to your original payment method.</li>
              <li><strong>In-Progress / Completed Status:</strong> As physical materials and toner have already been expended, cancellations cannot be processed unless there is a verifiable print defect upon counter inspection.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-950 pb-2 border-b border-slate-100 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
              3. Refund Turnaround &amp; Payment Methods
            </h2>
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex items-center gap-4">
              <Clock className="w-8 h-8 text-indigo-600 shrink-0" />
              <div>
                <h3 className="font-bold text-xs sm:text-sm text-slate-900">Swift 24-Hour Review &amp; Settlement</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Approved refunds are initiated immediately to your original payment source (UPI, Google Pay, PhonePe, Debit/Credit Card, or NetBanking). Funds typically reflect in your bank account within <strong>24 to 48 hours</strong> (or maximum 3–5 banking business days depending on your issuing bank).
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-950 pb-2 border-b border-slate-100 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
              4. How to Request a Refund
            </h2>
            <p>
              We make the refund process simple and frictionless:
            </p>
            <ol className="list-decimal pl-5 space-y-2 text-xs sm:text-sm text-slate-600">
              <li><strong>At the Counter:</strong> Show the print defect directly to the shop counter operator. They will instantly trigger a free reprint or cancel the order from their partner terminal.</li>
              <li><strong>Online via Order Tracking:</strong> Open your <Link to="/" className="text-indigo-600 underline font-semibold">Track Order page</Link> using your Order ID and select "Report Issue / Request Refund".</li>
              <li><strong>Direct Help Desk:</strong> Email us with your Order ID and an optional snapshot of the defective print at <a href="mailto:eazi.prints1@gmail.com" className="text-indigo-600 font-bold hover:underline">eazi.prints1@gmail.com</a>.</li>
            </ol>
          </section>

          {/* Official Business & Dispute Escalation Details */}
          <section className="bg-slate-900 text-slate-200 p-6 sm:p-7 rounded-2xl border border-slate-800 space-y-3">
            <h3 className="text-white font-extrabold text-base flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-indigo-400" />
              Official Business Contact &amp; Dispute Escalation
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              For any billing questions, refund status, or customer support escalations, our operations team is available:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-emerald-400 shrink-0" />
                <span><strong>Email:</strong> eazi.prints1@gmail.com</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
                <span><strong>Support Line:</strong> +91 94470 12345 (Mon–Sat, 8 AM–9 PM IST)</span>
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
