import React, { useState, useRef, useEffect } from 'react';
import { 
  ArrowLeft, Download, Upload, User, LayoutTemplate, Edit3, Image as ImageIcon,
  Palette, CheckCircle2, AlertCircle, FileText, Sparkles, RefreshCw, Eye, EyeOff,
  Plus, Trash2, ChevronDown, ChevronUp, ZoomIn, ZoomOut, Printer, Share2, ShieldCheck,
  Briefcase, GraduationCap, Award, Code, FolderGit2, Languages, Link as LinkIcon, HelpCircle
} from 'lucide-react';
import toast from 'react-hot-toast';
import { 
  ResumeData, ResumeTemplateId, DEFAULT_RESUME_DATA, RESUME_TEMPLATES, 
  RESUME_COLORS, RESUME_FONTS, SAMPLE_PROFILES, calculateATSScore 
} from '../types/resume';
import { ResumePreview } from './resume/ResumePreview';

const STORAGE_KEY = 'eaziprints_reactive_resume_v4';

export function CVBuilderTool({ onBack }: { onBack: () => void }) {
  // Load saved resume or default
  const [data, setData] = useState<ResumeData>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return DEFAULT_RESUME_DATA;
  });

  const [activeTab, setActiveTab] = useState<'content' | 'templates' | 'design' | 'ats'>('content');
  const [activeSection, setActiveSection] = useState<string>('basics');
  const [zoomScale, setZoomScale] = useState<number>(0.85);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [showATSModal, setShowATSModal] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const jsonImportRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  // Auto-save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (_) {}
  }, [data]);

  const atsAnalysis = calculateATSScore(data);

  // Profile image upload
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 3 * 1024 * 1024) {
        toast.error('Image size must be under 3MB');
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        const url = event.target?.result as string;
        setData(prev => ({
          ...prev,
          basics: {
            ...prev.basics,
            picture: { ...prev.basics.picture, url, visible: true }
          }
        }));
        toast.success('Profile photo updated!');
      };
      reader.readAsDataURL(file);
    }
  };

  // Export PDF
  const handleExportPDF = async () => {
    const paperEl = document.getElementById('reactive-resume-paper');
    if (!paperEl) {
      toast.error('Could not locate resume element');
      return;
    }

    try {
      setIsExporting(true);
      const toastId = toast.loading('Generating high-resolution print PDF...');
      const domtoimage = (await import('dom-to-image-more')).default;
      const { jsPDF } = await import('jspdf');

      const originalTransform = paperEl.style.transform;
      paperEl.style.transform = 'none';

      const elemW = 794; // A4 standard pixel width at 96 DPI
      const elemH = paperEl.scrollHeight || 1123;

      const imgData = await domtoimage.toJpeg(paperEl, {
        quality: 0.98,
        scale: 3,
        bgcolor: '#ffffff',
        width: elemW,
        height: elemH
      });

      paperEl.style.transform = originalTransform;

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (elemH * pdfWidth) / elemW;
      const pageHeight = pdf.internal.pageSize.getHeight();

      let heightLeft = pdfHeight;
      let position = 0;

      pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, pdfHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position -= pageHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, pdfHeight);
        heightLeft -= pageHeight;
      }

      const fileName = `${data.basics.name.replace(/\s+/g, '_')}_Reactive_Resume.pdf`;
      pdf.save(fileName);
      toast.success('Resume PDF exported successfully!', { id: toastId });
    } catch (err) {
      console.error('Error generating PDF:', err);
      toast.error('PDF export failed. Try using browser print (Ctrl+P).');
    } finally {
      setIsExporting(false);
    }
  };

  // Quick In-Browser Print / Dispatch to EaziPrints
  const handleQuickPrint = () => {
    window.print();
  };

  // Export JSON (Reactive Resume v4 compatible)
  const handleExportJSON = () => {
    const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(JSON.stringify(data, null, 2))}`;
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', jsonString);
    downloadAnchor.setAttribute('download', `${data.basics.name.replace(/\s+/g, '_')}_ReactiveResume.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    toast.success('Reactive Resume JSON exported!');
  };

  // Import JSON
  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const parsed = JSON.parse(event.target?.result as string);
          if (parsed && (parsed.basics || parsed.sections)) {
            setData(prev => ({
              ...prev,
              ...parsed,
              metadata: { ...prev.metadata, ...(parsed.metadata || {}) }
            }));
            toast.success('Resume loaded from JSON successfully!');
          } else {
            toast.error('Invalid Reactive Resume file format.');
          }
        } catch (_) {
          toast.error('Could not parse JSON file.');
        }
      };
      reader.readAsText(file);
    }
  };

  // Load a pre-configured sample profile
  const handleLoadSample = (profileId: string) => {
    const profile = SAMPLE_PROFILES.find(p => p.id === profileId);
    if (profile && profile.data) {
      setData(prev => ({
        ...prev,
        ...profile.data,
        metadata: {
          ...prev.metadata,
          ...(profile.data.metadata || {})
        }
      } as ResumeData));
      toast.success(`Loaded sample: ${profile.name}`);
    }
  };

  // Section toggle helper
  const toggleSectionVisibility = (sectionKey: keyof ResumeData['sections']) => {
    setData(prev => ({
      ...prev,
      sections: {
        ...prev.sections,
        [sectionKey]: {
          ...prev.sections[sectionKey],
          visible: !prev.sections[sectionKey].visible
        }
      }
    }));
  };

  return (
    <div className="flex flex-col h-[88vh] bg-slate-900 rounded-3xl overflow-hidden border border-slate-800 shadow-2xl print:h-auto print:bg-white print:border-none print:shadow-none text-slate-100">
      {/* ========================================================================= */}
      {/* 1. TOP TOOLBAR & CONTROLS                                                 */}
      {/* ========================================================================= */}
      <div className="flex flex-wrap items-center justify-between px-4 sm:px-6 py-3 bg-slate-950 border-b border-slate-800/80 gap-3 shrink-0 print:hidden">
        {/* Left: Back & Title */}
        <div className="flex items-center space-x-3">
          <button
            onClick={onBack}
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition cursor-pointer"
            title="Back to Tools"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-black text-white tracking-tight flex items-center gap-1.5">
                <span>Reactive CV Studio</span>
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                v4.0
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              ATS-Optimized Resumes & Real-Time Layout Customization
            </p>
          </div>
        </div>

        {/* Center: ATS Score Badge & Sample Loader */}
        <div className="flex items-center gap-2">
          {/* ATS Score Indicator */}
          <button
            onClick={() => setShowATSModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold transition cursor-pointer"
            title="Click to view full ATS score breakdown"
          >
            <div className={`w-2 h-2 rounded-full ${atsAnalysis.score >= 80 ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            <span className="text-slate-300">ATS Score:</span>
            <span className={atsAnalysis.score >= 80 ? 'text-emerald-400 font-extrabold' : 'text-amber-400 font-extrabold'}>
              {atsAnalysis.score}%
            </span>
          </button>

          {/* Sample Profile Selector */}
          <select
            onChange={(e) => handleLoadSample(e.target.value)}
            defaultValue=""
            className="text-xs bg-slate-900 border border-slate-800 text-slate-300 rounded-xl px-2.5 py-1.5 font-medium focus:outline-none cursor-pointer"
          >
            <option value="" disabled>Load Sample...</option>
            {SAMPLE_PROFILES.map(p => (
              <option key={p.id} value={p.id}>{p.name} ({p.title.split(' ')[0]})</option>
            ))}
          </select>
        </div>

        {/* Right: Zoom & Export Actions */}
        <div className="flex items-center gap-1.5">
          {/* Zoom Controls */}
          <div className="hidden lg:flex items-center bg-slate-900 border border-slate-800 rounded-xl p-0.5 mr-1 text-slate-400">
            <button
              onClick={() => setZoomScale(prev => Math.max(0.5, prev - 0.1))}
              className="p-1.5 hover:text-white rounded-lg hover:bg-slate-800 transition cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono px-1.5 font-bold text-slate-300">
              {Math.round(zoomScale * 100)}%
            </span>
            <button
              onClick={() => setZoomScale(prev => Math.min(1.4, prev + 0.1))}
              className="p-1.5 hover:text-white rounded-lg hover:bg-slate-800 transition cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Quick Print Button */}
          <button
            onClick={handleQuickPrint}
            className="p-2 text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-800 rounded-xl transition cursor-pointer"
            title="Print or Save via System Dialog"
          >
            <Printer className="w-4 h-4" />
          </button>

          {/* Export JSON */}
          <button
            onClick={handleExportJSON}
            className="hidden sm:flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 transition cursor-pointer"
            title="Download Reactive Resume JSON Schema"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>

          {/* Import JSON hidden input */}
          <input
            type="file"
            accept=".json"
            ref={jsonImportRef}
            onChange={handleImportJSON}
            className="hidden"
          />
          <button
            onClick={() => jsonImportRef.current?.click()}
            className="hidden sm:flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 transition cursor-pointer"
            title="Import Resume JSON"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import</span>
          </button>

          {/* Export PDF Primary Action */}
          <button
            onClick={handleExportPDF}
            disabled={isExporting}
            className="flex items-center space-x-2 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-bold shadow-lg shadow-indigo-600/30 transition disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isExporting ? 'Exporting...' : 'Export PDF'}</span>
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. MAIN WORKBENCH (SIDEBAR + PREVIEW)                                      */}
      {/* ========================================================================= */}
      <div className="flex flex-1 overflow-hidden print:overflow-visible">
        {/* Left Side: Reactive Controls Sidebar */}
        <div className="w-full sm:w-96 lg:w-[430px] bg-slate-950 border-r border-slate-800 flex flex-col shrink-0 print:hidden overflow-y-auto">
          {/* Tab Navigation */}
          <div className="grid grid-cols-4 p-1.5 bg-slate-900/90 border-b border-slate-800 text-xs font-bold sticky top-0 z-20 backdrop-blur-md">
            <button
              onClick={() => setActiveTab('content')}
              className={`py-2 rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeTab === 'content'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Content</span>
            </button>
            <button
              onClick={() => setActiveTab('templates')}
              className={`py-2 rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeTab === 'templates'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
            >
              <LayoutTemplate className="w-3.5 h-3.5" />
              <span>Templates</span>
            </button>
            <button
              onClick={() => setActiveTab('design')}
              className={`py-2 rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeTab === 'design'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Design</span>
            </button>
            <button
              onClick={() => setActiveTab('ats')}
              className={`py-2 rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeTab === 'ats'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>ATS & Tips</span>
            </button>
          </div>

          {/* TAB 1: CONTENT EDITOR */}
          {activeTab === 'content' && (
            <div className="p-4 space-y-4">
              {/* Basics Section Accordion */}
              <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden">
                <button
                  onClick={() => setActiveSection(activeSection === 'basics' ? '' : 'basics')}
                  className="w-full flex items-center justify-between p-3.5 text-left font-bold text-xs text-white hover:bg-slate-800/40 transition cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-indigo-400" />
                    <span>Personal Info & Photo</span>
                  </div>
                  {activeSection === 'basics' ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                </button>

                {activeSection === 'basics' && (
                  <div className="p-3.5 pt-0 space-y-3 border-t border-slate-800/60">
                    {/* Picture upload row */}
                    <div className="flex items-center gap-3 pt-3">
                      {data.basics.picture.url ? (
                        <img
                          src={data.basics.picture.url}
                          alt="Avatar"
                          className="w-12 h-12 rounded-xl object-cover border border-slate-700"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-500">
                          <User className="w-6 h-6" />
                        </div>
                      )}
                      <div className="flex-1 space-y-1">
                        <button
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload Photo</span>
                        </button>
                        <input
                          type="file"
                          accept="image/*"
                          ref={fileInputRef}
                          onChange={handleImageUpload}
                          className="hidden"
                        />
                      </div>
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={data.basics.picture.visible}
                          onChange={(e) => setData(prev => ({
                            ...prev,
                            basics: { ...prev.basics, picture: { ...prev.basics.picture, visible: e.target.checked } }
                          }))}
                          className="rounded text-indigo-600 focus:ring-0"
                        />
                        <span>Visible</span>
                      </label>
                    </div>

                    <div className="space-y-2">
                      <input
                        type="text"
                        value={data.basics.name}
                        onChange={(e) => setData(prev => ({ ...prev, basics: { ...prev.basics, name: e.target.value } }))}
                        placeholder="Full Name (e.g. Arjun Menon)"
                        className="w-full text-xs bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:border-indigo-500 focus:outline-none font-bold"
                      />
                      <input
                        type="text"
                        value={data.basics.headline}
                        onChange={(e) => setData(prev => ({ ...prev, basics: { ...prev.basics, headline: e.target.value } }))}
                        placeholder="Headline / Target Role (e.g. Senior Software Engineer)"
                        className="w-full text-xs bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="email"
                          value={data.basics.email}
                          onChange={(e) => setData(prev => ({ ...prev, basics: { ...prev.basics, email: e.target.value } }))}
                          placeholder="Email Address"
                          className="text-xs bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={data.basics.phone}
                          onChange={(e) => setData(prev => ({ ...prev, basics: { ...prev.basics, phone: e.target.value } }))}
                          placeholder="Phone (e.g. +91 98470 12345)"
                          className="text-xs bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={data.basics.location}
                          onChange={(e) => setData(prev => ({ ...prev, basics: { ...prev.basics, location: e.target.value } }))}
                          placeholder="Location (City, Country)"
                          className="text-xs bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={data.basics.website}
                          onChange={(e) => setData(prev => ({ ...prev, basics: { ...prev.basics, website: e.target.value } }))}
                          placeholder="Website or Portfolio URL"
                          className="text-xs bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Summary Section Accordion */}
              <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden">
                <div className="flex items-center justify-between p-3.5 border-b border-slate-800/40">
                  <button
                    onClick={() => setActiveSection(activeSection === 'summary' ? '' : 'summary')}
                    className="flex-1 flex items-center gap-2 text-left font-bold text-xs text-white cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-indigo-400" />
                    <span>{data.sections.summary.title}</span>
                  </button>
                  <button
                    onClick={() => toggleSectionVisibility('summary')}
                    className="p-1 text-slate-400 hover:text-white"
                    title="Toggle Visibility"
                  >
                    {data.sections.summary.visible ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                </div>
                {activeSection === 'summary' && (
                  <div className="p-3.5 space-y-2">
                    <textarea
                      value={data.sections.summary.content}
                      onChange={(e) => setData(prev => ({
                        ...prev,
                        sections: {
                          ...prev.sections,
                          summary: { ...prev.sections.summary, content: e.target.value }
                        }
                      }))}
                      rows={4}
                      placeholder="Write an impactful 3-4 sentence professional summary highlighting your key achievements and core value..."
                      className="w-full text-xs bg-slate-950 border border-slate-800 rounded-xl p-3 text-white focus:border-indigo-500 focus:outline-none leading-relaxed"
                    />
                    <div className="text-[10px] text-slate-400 flex justify-between">
                      <span>Tip: Mention years of experience, core domains, and major impact metrics.</span>
                      <span>{data.sections.summary.content.split(/\s+/).filter(Boolean).length} words</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Experience Section Accordion */}
              <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden">
                <div className="flex items-center justify-between p-3.5 border-b border-slate-800/40">
                  <button
                    onClick={() => setActiveSection(activeSection === 'experience' ? '' : 'experience')}
                    className="flex-1 flex items-center gap-2 text-left font-bold text-xs text-white cursor-pointer"
                  >
                    <Briefcase className="w-4 h-4 text-indigo-400" />
                    <span>{data.sections.experience.title} ({data.sections.experience.items.length})</span>
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => toggleSectionVisibility('experience')}
                      className="p-1 text-slate-400 hover:text-white"
                      title="Toggle Visibility"
                    >
                      {data.sections.experience.visible ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {activeSection === 'experience' && (
                  <div className="p-3.5 space-y-3">
                    {data.sections.experience.items.map((exp, idx) => (
                      <div key={exp.id} className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider">Role #{idx + 1}</span>
                          <button
                            onClick={() => {
                              setData(prev => ({
                                ...prev,
                                sections: {
                                  ...prev.sections,
                                  experience: {
                                    ...prev.sections.experience,
                                    items: prev.sections.experience.items.filter(item => item.id !== exp.id)
                                  }
                                }
                              }));
                            }}
                            className="text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={exp.position}
                          onChange={(e) => {
                            const val = e.target.value;
                            setData(prev => ({
                              ...prev,
                              sections: {
                                ...prev.sections,
                                experience: {
                                  ...prev.sections.experience,
                                  items: prev.sections.experience.items.map(item => item.id === exp.id ? { ...item, position: val } : item)
                                }
                              }
                            }));
                          }}
                          placeholder="Position / Title (e.g. Lead Engineer)"
                          className="w-full text-xs bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white font-bold"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={exp.company}
                            onChange={(e) => {
                              const val = e.target.value;
                              setData(prev => ({
                                ...prev,
                                sections: {
                                  ...prev.sections,
                                  experience: {
                                    ...prev.sections.experience,
                                    items: prev.sections.experience.items.map(item => item.id === exp.id ? { ...item, company: val } : item)
                                  }
                                }
                              }));
                            }}
                            placeholder="Company Name"
                            className="text-xs bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white"
                          />
                          <input
                            type="text"
                            value={exp.date}
                            onChange={(e) => {
                              const val = e.target.value;
                              setData(prev => ({
                                ...prev,
                                sections: {
                                  ...prev.sections,
                                  experience: {
                                    ...prev.sections.experience,
                                    items: prev.sections.experience.items.map(item => item.id === exp.id ? { ...item, date: val } : item)
                                  }
                                }
                              }));
                            }}
                            placeholder="Date (e.g. 2021 - Present)"
                            className="text-xs bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white"
                          />
                        </div>
                        <textarea
                          value={exp.description}
                          onChange={(e) => {
                            const val = e.target.value;
                            setData(prev => ({
                              ...prev,
                              sections: {
                                ...prev.sections,
                                experience: {
                                  ...prev.sections.experience,
                                  items: prev.sections.experience.items.map(item => item.id === exp.id ? { ...item, description: val } : item)
                                }
                              }
                            }));
                          }}
                          rows={3}
                          placeholder="• Led team of 8 engineers&#10;• Reduced latency by 40% using Redis&#10;• Built real-time notification engine"
                          className="w-full text-xs bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-white leading-relaxed font-mono"
                        />
                      </div>
                    ))}

                    <button
                      onClick={() => {
                        const newItem = {
                          id: `exp_${Date.now()}`,
                          company: '',
                          position: '',
                          location: '',
                          date: '2023 - Present',
                          description: '• Achieved measurable milestone...'
                        };
                        setData(prev => ({
                          ...prev,
                          sections: {
                            ...prev.sections,
                            experience: {
                              ...prev.sections.experience,
                              items: [...prev.sections.experience.items, newItem]
                            }
                          }
                        }));
                      }}
                      className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-indigo-300 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Experience Item</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Education Section Accordion */}
              <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden">
                <div className="flex items-center justify-between p-3.5 border-b border-slate-800/40">
                  <button
                    onClick={() => setActiveSection(activeSection === 'education' ? '' : 'education')}
                    className="flex-1 flex items-center gap-2 text-left font-bold text-xs text-white cursor-pointer"
                  >
                    <GraduationCap className="w-4 h-4 text-indigo-400" />
                    <span>{data.sections.education.title} ({data.sections.education.items.length})</span>
                  </button>
                  <button
                    onClick={() => toggleSectionVisibility('education')}
                    className="p-1 text-slate-400 hover:text-white"
                  >
                    {data.sections.education.visible ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {activeSection === 'education' && (
                  <div className="p-3.5 space-y-3">
                    {data.sections.education.items.map((edu) => (
                      <div key={edu.id} className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                        <div className="flex justify-between items-center">
                          <input
                            type="text"
                            value={edu.studyType}
                            onChange={(e) => {
                              const val = e.target.value;
                              setData(prev => ({
                                ...prev,
                                sections: {
                                  ...prev.sections,
                                  education: {
                                    ...prev.sections.education,
                                    items: prev.sections.education.items.map(item => item.id === edu.id ? { ...item, studyType: val } : item)
                                  }
                                }
                              }));
                            }}
                            placeholder="Degree (e.g. B.Tech / B.S.)"
                            className="text-xs bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-white font-bold"
                          />
                          <button
                            onClick={() => {
                              setData(prev => ({
                                ...prev,
                                sections: {
                                  ...prev.sections,
                                  education: {
                                    ...prev.sections.education,
                                    items: prev.sections.education.items.filter(item => item.id !== edu.id)
                                  }
                                }
                              }));
                            }}
                            className="text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={edu.institution}
                          onChange={(e) => {
                            const val = e.target.value;
                            setData(prev => ({
                              ...prev,
                              sections: {
                                ...prev.sections,
                                education: {
                                  ...prev.sections.education,
                                  items: prev.sections.education.items.map(item => item.id === edu.id ? { ...item, institution: val } : item)
                                }
                              }
                            }));
                          }}
                          placeholder="College / University"
                          className="w-full text-xs bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-white"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={edu.area}
                            onChange={(e) => {
                              const val = e.target.value;
                              setData(prev => ({
                                ...prev,
                                sections: {
                                  ...prev.sections,
                                  education: {
                                    ...prev.sections.education,
                                    items: prev.sections.education.items.map(item => item.id === edu.id ? { ...item, area: val } : item)
                                  }
                                }
                              }));
                            }}
                            placeholder="Field / Major"
                            className="text-xs bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-white"
                          />
                          <input
                            type="text"
                            value={edu.date}
                            onChange={(e) => {
                              const val = e.target.value;
                              setData(prev => ({
                                ...prev,
                                sections: {
                                  ...prev.sections,
                                  education: {
                                    ...prev.sections.education,
                                    items: prev.sections.education.items.map(item => item.id === edu.id ? { ...item, date: val } : item)
                                  }
                                }
                              }));
                            }}
                            placeholder="Years (e.g. 2018 - 2022)"
                            className="text-xs bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-white"
                          />
                        </div>
                      </div>
                    ))}

                    <button
                      onClick={() => {
                        const newItem = {
                          id: `edu_${Date.now()}`,
                          institution: '',
                          studyType: 'Bachelor of Technology',
                          area: 'Computer Science',
                          score: '8.5 CGPA',
                          date: '2020 - 2024'
                        };
                        setData(prev => ({
                          ...prev,
                          sections: {
                            ...prev.sections,
                            education: {
                              ...prev.sections.education,
                              items: [...prev.sections.education.items, newItem]
                            }
                          }
                        }));
                      }}
                      className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-indigo-300 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Education Item</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Technical Skills Section Accordion */}
              <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden">
                <div className="flex items-center justify-between p-3.5 border-b border-slate-800/40">
                  <button
                    onClick={() => setActiveSection(activeSection === 'skills' ? '' : 'skills')}
                    className="flex-1 flex items-center gap-2 text-left font-bold text-xs text-white cursor-pointer"
                  >
                    <Code className="w-4 h-4 text-indigo-400" />
                    <span>{data.sections.skills.title} ({data.sections.skills.items.length})</span>
                  </button>
                  <button
                    onClick={() => toggleSectionVisibility('skills')}
                    className="p-1 text-slate-400 hover:text-white"
                  >
                    {data.sections.skills.visible ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {activeSection === 'skills' && (
                  <div className="p-3.5 space-y-3">
                    {data.sections.skills.items.map((skill) => (
                      <div key={skill.id} className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                        <div className="flex justify-between items-center gap-2">
                          <input
                            type="text"
                            value={skill.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setData(prev => ({
                                ...prev,
                                sections: {
                                  ...prev.sections,
                                  skills: {
                                    ...prev.sections.skills,
                                    items: prev.sections.skills.items.map(item => item.id === skill.id ? { ...item, name: val } : item)
                                  }
                                }
                              }));
                            }}
                            placeholder="Skill Category (e.g. Frontend Stack)"
                            className="flex-1 text-xs bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1 text-white font-bold"
                          />
                          <select
                            value={skill.level}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setData(prev => ({
                                ...prev,
                                sections: {
                                  ...prev.sections,
                                  skills: {
                                    ...prev.sections.skills,
                                    items: prev.sections.skills.items.map(item => item.id === skill.id ? { ...item, level: val } : item)
                                  }
                                }
                              }));
                            }}
                            className="text-xs bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-slate-300"
                          >
                            <option value={5}>5/5 Expert</option>
                            <option value={4}>4/5 Advanced</option>
                            <option value={3}>3/5 Proficient</option>
                            <option value={2}>2/5 Intermediate</option>
                            <option value={1}>1/5 Beginner</option>
                          </select>
                          <button
                            onClick={() => {
                              setData(prev => ({
                                ...prev,
                                sections: {
                                  ...prev.sections,
                                  skills: {
                                    ...prev.sections.skills,
                                    items: prev.sections.skills.items.filter(item => item.id !== skill.id)
                                  }
                                }
                              }));
                            }}
                            className="text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={skill.keywords?.join(', ')}
                          onChange={(e) => {
                            const val = e.target.value.split(',').map(s => s.trim()).filter(Boolean);
                            setData(prev => ({
                              ...prev,
                              sections: {
                                ...prev.sections,
                                skills: {
                                  ...prev.sections.skills,
                                  items: prev.sections.skills.items.map(item => item.id === skill.id ? { ...item, keywords: val } : item)
                                }
                              }
                            }));
                          }}
                          placeholder="Keywords separated by comma (e.g. React, TypeScript, Next.js)"
                          className="w-full text-xs bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                    ))}

                    <button
                      onClick={() => {
                        const newItem = {
                          id: `skill_${Date.now()}`,
                          name: 'New Skill Category',
                          level: 4,
                          keywords: ['Tool 1', 'Tool 2', 'Tool 3']
                        };
                        setData(prev => ({
                          ...prev,
                          sections: {
                            ...prev.sections,
                            skills: {
                              ...prev.sections.skills,
                              items: [...prev.sections.skills.items, newItem]
                            }
                          }
                        }));
                      }}
                      className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-indigo-300 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Skill Category</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: TEMPLATES SELECTOR */}
          {activeTab === 'templates' && (
            <div className="p-4 space-y-3">
              <div className="text-xs text-slate-400 pb-1">
                Select an ATS-tested layout preset inspired by Reactive Resume:
              </div>

              <div className="grid gap-3">
                {RESUME_TEMPLATES.map((tmpl) => (
                  <button
                    key={tmpl.id}
                    onClick={() => setData(prev => ({
                      ...prev,
                      metadata: { ...prev.metadata, template: tmpl.id }
                    }))}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                      data.metadata.template === tmpl.id
                        ? 'border-indigo-500 bg-indigo-950/40 ring-1 ring-indigo-500 shadow-md'
                        : 'border-slate-800 bg-slate-900 hover:border-slate-700 hover:bg-slate-850'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-extrabold text-sm text-white flex items-center gap-2">
                        <span>{tmpl.name}</span>
                        {data.metadata.template === tmpl.id && (
                          <span className="text-[10px] bg-indigo-500 text-white px-2 py-0.2 rounded-full font-bold">
                            Active
                          </span>
                        )}
                      </span>
                      <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                        {tmpl.atsScore}
                      </span>
                    </div>
                    <p className="text-xs text-indigo-300 font-semibold">{tmpl.tagline}</p>
                    <p className="text-[11px] text-slate-400 mt-1">{tmpl.style}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: DESIGN & STYLING */}
          {activeTab === 'design' && (
            <div className="p-4 space-y-5">
              {/* Primary Accent Color Palette */}
              <div className="space-y-2.5">
                <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
                  Primary Brand Accent
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {RESUME_COLORS.map(c => (
                    <button
                      key={c.value}
                      onClick={() => setData(prev => ({
                        ...prev,
                        metadata: {
                          ...prev.metadata,
                          theme: { ...prev.metadata.theme, primary: c.value }
                        }
                      }))}
                      className={`h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer relative ${
                        data.metadata.theme.primary === c.value ? 'ring-2 ring-white scale-105' : 'hover:scale-105 opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c.value }}
                      title={c.name}
                    >
                      {data.metadata.theme.primary === c.value && (
                        <CheckCircle2 className="w-4 h-4 text-white drop-shadow" />
                      )}
                    </button>
                  ))}
                </div>
                {/* Custom Hex Picker */}
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="color"
                    value={data.metadata.theme.primary}
                    onChange={(e) => setData(prev => ({
                      ...prev,
                      metadata: {
                        ...prev.metadata,
                        theme: { ...prev.metadata.theme, primary: e.target.value }
                      }
                    }))}
                    className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                  />
                  <input
                    type="text"
                    value={data.metadata.theme.primary}
                    onChange={(e) => setData(prev => ({
                      ...prev,
                      metadata: {
                        ...prev.metadata,
                        theme: { ...prev.metadata.theme, primary: e.target.value }
                      }
                    }))}
                    placeholder="#4f46e5"
                    className="flex-1 text-xs bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-white font-mono"
                  />
                </div>
              </div>

              {/* Typography Font Family */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
                  Typography Font
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {RESUME_FONTS.map(f => (
                    <button
                      key={f.id}
                      onClick={() => setData(prev => ({
                        ...prev,
                        metadata: {
                          ...prev.metadata,
                          typography: { ...prev.metadata.typography, font: f.id as any }
                        }
                      }))}
                      className={`p-3 rounded-xl border text-left text-xs transition cursor-pointer ${
                        data.metadata.typography.font === f.id
                          ? 'border-indigo-500 bg-indigo-950/50 text-white font-bold'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      <div>{f.name}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Font Sizing / Spacing Density */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
                  Page Spacing Density
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'compact', label: 'Compact (1-Page)' },
                    { id: 'normal', label: 'Standard' },
                    { id: 'spacious', label: 'Spacious' }
                  ].map(s => (
                    <button
                      key={s.id}
                      onClick={() => setData(prev => ({
                        ...prev,
                        metadata: {
                          ...prev.metadata,
                          typography: { ...prev.metadata.typography, size: s.id as any }
                        }
                      }))}
                      className={`p-2 rounded-xl border text-center text-xs transition cursor-pointer ${
                        data.metadata.typography.size === s.id
                          ? 'border-indigo-500 bg-indigo-950/50 text-white font-bold'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Photo Shape */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
                  Avatar Photo Shape
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'circle', label: 'Circle' },
                    { id: 'rounded', label: 'Rounded' },
                    { id: 'square', label: 'Square' }
                  ].map(sh => (
                    <button
                      key={sh.id}
                      onClick={() => setData(prev => ({
                        ...prev,
                        basics: {
                          ...prev.basics,
                          picture: { ...prev.basics.picture, shape: sh.id as any }
                        }
                      }))}
                      className={`p-2 rounded-xl border text-center text-xs transition cursor-pointer ${
                        data.basics.picture.shape === sh.id
                          ? 'border-indigo-500 bg-indigo-950/50 text-white font-bold'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      {sh.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: ATS CHECKLIST & TIPS */}
          {activeTab === 'ats' && (
            <div className="p-4 space-y-4">
              {/* Score Header */}
              <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-950 p-4 rounded-2xl border border-indigo-900/50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">ATS Readiness Score</span>
                  <span className="text-lg font-black text-emerald-400">{atsAnalysis.score} / 100</span>
                </div>
                <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-indigo-500 to-emerald-400 h-full rounded-full transition-all duration-500"
                    style={{ width: `${atsAnalysis.score}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {atsAnalysis.score >= 85
                    ? 'Excellent! Your resume follows modern ATS parser best practices.'
                    : 'Good foundation. Follow the checklist below to maximize your interview callback rate.'}
                </p>
              </div>

              {/* Checklist */}
              <div className="space-y-2.5">
                {atsAnalysis.checks.map((chk, i) => (
                  <div
                    key={i}
                    className={`p-3 rounded-xl border text-xs space-y-1 ${
                      chk.passed
                        ? 'bg-emerald-950/20 border-emerald-800/40 text-emerald-200'
                        : 'bg-amber-950/20 border-amber-800/40 text-amber-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold">
                      {chk.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <span>{chk.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed pl-6">
                      {chk.feedback}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* Right Side: Live A4 Canvas Preview                                        */}
        {/* ========================================================================= */}
        <div className="flex-1 bg-slate-950/80 p-4 sm:p-8 overflow-y-auto overflow-x-auto flex justify-center items-start print:p-0 print:bg-white print:overflow-visible relative">
          <div className="py-4">
            <ResumePreview data={data} scale={zoomScale} innerRef={previewRef} />
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 3. ATS SCORE BREAKDOWN MODAL                                              */}
      {/* ========================================================================= */}
      {showATSModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-5 text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <h3 className="font-bold text-base">ATS Compatibility Report</h3>
              </div>
              <button
                onClick={() => setShowATSModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between bg-slate-950 p-4 rounded-2xl border border-slate-800">
                <div>
                  <div className="text-2xl font-black text-emerald-400">{atsAnalysis.score}%</div>
                  <div className="text-xs text-slate-400">Recruiter Keyword & Structure Score</div>
                </div>
                <div className="text-right text-xs text-slate-300">
                  {atsAnalysis.checks.filter(c => c.passed).length} of {atsAnalysis.checks.length} criteria met
                </div>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {atsAnalysis.checks.map((chk, i) => (
                  <div key={i} className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80 text-xs flex items-start gap-2.5">
                    {chk.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-bold text-white">{chk.title}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{chk.feedback}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button
              onClick={() => setShowATSModal(false)}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold text-xs transition cursor-pointer"
            >
              Continue Editing
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
