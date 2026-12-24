import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Camera,
  Store,
  ArrowRight,
  Lock,
  Layers,
  Scissors,
  Minimize2,
  FileImage,
  Grid2x2,
  SlidersHorizontal,
  Hash,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { QRScannerModal } from '../components/QRScannerModal';

export function Home() {
  const navigate = useNavigate();
  const [isQRModalOpen, setIsQRModalOpen] = useState(false);
  const [quickCodeInput, setQuickCodeInput] = useState('');

  const handleQuickCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickCodeInput.trim();
    if (!trimmed) {
      toast.error('Enter a shop code');
      return;
    }
    navigate(`/shop/${trimmed}`);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12">
      {/* Main Customer Action Card */}
      <section className="bg-slate-900 text-white rounded-3xl p-7 sm:p-10 space-y-6">
        <div className="max-w-xl space-y-2.5">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-balance">
            Print at any counter in seconds.
          </h1>
          <p className="text-sm sm:text-base text-slate-300">
            Scan the shop QR code or enter the counter ID to upload and print instantly.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => setIsQRModalOpen(true)}
            className="bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-semibold text-sm py-3 px-6 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <Camera className="w-4 h-4" />
            <span>Scan Shop QR</span>
          </button>

          <form
            onSubmit={handleQuickCodeSubmit}
            className="flex items-center gap-2 flex-1 max-w-sm"
          >
            <input
              type="text"
              value={quickCodeInput}
              onChange={(e) => setQuickCodeInput(e.target.value)}
              placeholder="Or enter shop code"
              className="w-full px-3.5 py-3 rounded-xl bg-white/10 border border-white/15 text-sm text-white placeholder:text-slate-400 outline-none focus:bg-white/15 focus:border-white/40 transition"
            />
            <button
              type="submit"
              className="px-4 py-3 rounded-xl bg-white hover:bg-slate-100 text-slate-900 text-sm font-semibold transition flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <span>Go</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </section>

      {/* 3 Simple Steps */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { num: '01', title: 'Scan QR', text: 'Scan the counter standee or enter the shop code.' },
          { num: '02', title: 'Upload & Choose', text: 'Select PDF, photos, ID card, or collage settings.' },
          { num: '03', title: 'Collect Prints', text: 'Your job prints at the counter right away.' },
        ].map((step) => (
          <div
            key={step.num}
            className="bg-white border border-slate-200 rounded-2xl p-5 space-y-1.5"
          >
            <span className="text-xs font-mono font-semibold text-slate-400 tabular-nums">{step.num}</span>
            <h2 className="text-sm font-bold text-slate-900">{step.title}</h2>
            <p className="text-xs text-slate-500 leading-relaxed">{step.text}</p>
          </div>
        ))}
      </section>

      {/* Quick Document & Print Tools */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Document &amp; Print Tools</h2>
          <Link
            to="/tools"
            className="text-xs font-semibold text-slate-700 hover:text-slate-950 inline-flex items-center gap-1"
          >
            <span>All tools</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { label: 'Merge PDF', slug: 'merge-pdf', icon: Layers },
            { label: 'Compress PDF', slug: 'compress-pdf', icon: Minimize2 },
            { label: 'Split PDF', slug: 'split-pdf', icon: Scissors },
            { label: 'Unlock PDF', slug: 'remove-password', icon: Lock },
            { label: 'PDF to Images', slug: 'pdf-to-image', icon: FileImage },
            { label: '2-Up / 4-Up Sheet', slug: 'pdf-nup', icon: Grid2x2 },
            { label: 'Photo Editor', slug: 'image-editor', icon: SlidersHorizontal },
            { label: 'Page Numbers', slug: 'pdf-page-numbers', icon: Hash },
          ].map(({ label, slug, icon: Icon }) => (
            <Link
              key={slug}
              to={`/tools?tool=${slug}`}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 hover:border-slate-300 text-slate-800 hover:text-slate-950 text-xs font-semibold transition"
            >
              <Icon className="w-4 h-4 text-slate-600 shrink-0" />
              <span className="truncate">{label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Shop Partner Card */}
      <section>
        <Link
          to="/shop-setup"
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-2xl p-5 flex items-center justify-between gap-4 transition group"
        >
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <Store className="w-4 h-4" />
            </div>
            <div className="space-y-1 min-w-0">
              <h3 className="text-sm font-bold text-slate-900">Own a Print Shop?</h3>
              <p className="text-xs text-slate-500">Connect your printer &amp; get your counter QR code</p>
              <p className="text-xs text-slate-600 pt-0.5 tabular-nums">
                <span className="font-semibold text-slate-900">1000+ shops already registered all over India</span>{' '}
                with EaziPrints, saving{' '}
                <span className="font-semibold text-emerald-700">50,000+ hours</span>.{' '}
                <span className="font-semibold text-slate-900">You&apos;re next.</span>
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 shrink-0 transition" />
        </Link>
      </section>

      <QRScannerModal isOpen={isQRModalOpen} onClose={() => setIsQRModalOpen(false)} />
    </div>
  );
}
