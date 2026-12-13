import React from 'react';
import { 
  Mail, Phone, MapPin, Globe, Linkedin, Github, ExternalLink, 
  Briefcase, GraduationCap, Award, Code, FolderGit2, Languages, CheckCircle2, Calendar, Star
} from 'lucide-react';
import { ResumeData } from '../../types/resume';

interface ResumePreviewProps {
  data: ResumeData;
  scale?: number;
  innerRef?: React.RefObject<HTMLDivElement | null>;
}

export function ResumePreview({ data, scale = 1, innerRef }: ResumePreviewProps) {
  const { basics, sections, metadata } = data;
  const primaryColor = metadata.theme.primary || '#4f46e5';

  const fontClass = {
    inter: 'font-sans',
    outfit: 'font-sans tracking-wide',
    merriweather: 'font-serif',
    jetbrains: 'font-mono'
  }[metadata.typography.font] || 'font-sans';

  const sizeStyles = {
    compact: { base: 'text-[11px] leading-[1.35]', h1: 'text-2xl', h2: 'text-sm', h3: 'text-xs', pad: 'p-6 sm:p-8' },
    normal: { base: 'text-xs leading-[1.45]', h1: 'text-3xl', h2: 'text-base', h3: 'text-sm', pad: 'p-8 sm:p-10' },
    spacious: { base: 'text-[13px] leading-relaxed', h1: 'text-4xl', h2: 'text-lg', h3: 'text-base', pad: 'p-10 sm:p-12' }
  }[metadata.typography.size] || { base: 'text-xs leading-normal', h1: 'text-3xl', h2: 'text-base', h3: 'text-sm', pad: 'p-8' };

  const photoRadius = {
    circle: 'rounded-full',
    rounded: 'rounded-2xl',
    square: 'rounded-none'
  }[basics.picture.shape] || 'rounded-xl';

  // Render social icon
  const renderSocialIcon = (network: string) => {
    const n = network.toLowerCase();
    if (n.includes('linkedin')) return <Linkedin className="w-3.5 h-3.5 shrink-0" />;
    if (n.includes('github')) return <Github className="w-3.5 h-3.5 shrink-0" />;
    return <Globe className="w-3.5 h-3.5 shrink-0" />;
  };

  // Helper for skill dots/bars
  const renderSkillLevel = (level: number) => {
    return (
      <div className="flex gap-1 items-center">
        {[1, 2, 3, 4, 5].map((dot) => (
          <span
            key={dot}
            className={`w-1.5 h-1.5 rounded-full ${
              dot <= level ? 'opacity-100' : 'opacity-25'
            }`}
            style={{ backgroundColor: dot <= level ? primaryColor : '#cbd5e1' }}
          />
        ))}
      </div>
    );
  };

  const a4WidthPx = 794;
  const a4HeightPx = 1123;
  const scaledWidth = Math.round(a4WidthPx * scale);
  const scaledHeight = Math.round(a4HeightPx * scale);

  return (
    <div
      className="reactive-resume-wrapper relative print:block print:w-auto print:h-auto"
      style={{
        width: `${scaledWidth}px`,
        height: `${scaledHeight}px`,
        maxWidth: '100%',
        margin: '0 auto',
        flexShrink: 0
      }}
    >
      <div
        ref={innerRef}
        id="reactive-resume-paper"
        style={{
          width: '794px',
          minHeight: '1123px',
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          backgroundColor: '#ffffff',
          color: metadata.theme.text || '#0f172a'
        }}
        className={`shadow-2xl print:shadow-none print:m-0 print:transform-none select-text ${fontClass} ${sizeStyles.base} box-border transition-transform duration-100 absolute top-0 left-0 rounded-sm overflow-hidden`}
      >
      {/* ========================================================= */}
      {/* TEMPLATE 1: KAKUNA (Reactive Resume Signature 2-Column)    */}
      {/* ========================================================= */}
      {metadata.template === 'kakuna' && (
        <div className={`grid grid-cols-12 gap-8 ${sizeStyles.pad} h-full`}>
          {/* Header span full 12 cols */}
          <div className="col-span-12 border-b pb-6 flex items-center justify-between gap-6" style={{ borderColor: '#e2e8f0' }}>
            <div className="space-y-1.5 flex-1">
              <h1 className={`${sizeStyles.h1} font-extrabold tracking-tight text-slate-900`}>
                {basics.name}
              </h1>
              <p className="text-sm font-semibold tracking-wide" style={{ color: primaryColor }}>
                {basics.headline}
              </p>
              {/* Contact Bar */}
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600 pt-2 text-[11px]">
                {basics.email && (
                  <span className="flex items-center gap-1.5">
                    <Mail className="w-3 h-3 text-slate-400" />
                    <span>{basics.email}</span>
                  </span>
                )}
                {basics.phone && (
                  <span className="flex items-center gap-1.5">
                    <Phone className="w-3 h-3 text-slate-400" />
                    <span>{basics.phone}</span>
                  </span>
                )}
                {basics.location && (
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3 h-3 text-slate-400" />
                    <span>{basics.location}</span>
                  </span>
                )}
                {basics.website && (
                  <span className="flex items-center gap-1.5">
                    <Globe className="w-3 h-3 text-slate-400" />
                    <span>{basics.website.replace(/^https?:\/\//, '')}</span>
                  </span>
                )}
                {basics.profiles?.map(p => (
                  <span key={p.id} className="flex items-center gap-1.5">
                    {renderSocialIcon(p.network)}
                    <span>{p.username || p.network}</span>
                  </span>
                ))}
              </div>
            </div>
            {basics.picture.visible && basics.picture.url && (
              <img
                src={basics.picture.url}
                alt={basics.name}
                style={{ width: `${basics.picture.size}px`, height: `${basics.picture.size}px` }}
                className={`object-cover shadow-sm border-2 border-white ring-2 ring-slate-100 shrink-0 ${photoRadius}`}
              />
            )}
          </div>

          {/* Left Column (5 of 12) */}
          <div className="col-span-4 space-y-6">
            {/* Education */}
            {sections.education.visible && sections.education.items.length > 0 && (
              <div className="space-y-3">
                <h2 className={`${sizeStyles.h2} font-bold uppercase tracking-wider flex items-center gap-1.5 pb-1 border-b-2`} style={{ borderColor: primaryColor, color: primaryColor }}>
                  <GraduationCap className="w-4 h-4" />
                  <span>{sections.education.title}</span>
                </h2>
                <div className="space-y-3">
                  {sections.education.items.map(edu => (
                    <div key={edu.id} className="space-y-0.5">
                      <div className="font-bold text-slate-900 text-xs">{edu.studyType}</div>
                      <div className="text-slate-700 text-[11px] font-medium">{edu.institution}</div>
                      <div className="text-slate-500 text-[10px] flex justify-between">
                        <span>{edu.date}</span>
                        {edu.score && <span className="font-semibold">{edu.score}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Technical Skills */}
            {sections.skills.visible && sections.skills.items.length > 0 && (
              <div className="space-y-3">
                <h2 className={`${sizeStyles.h2} font-bold uppercase tracking-wider flex items-center gap-1.5 pb-1 border-b-2`} style={{ borderColor: primaryColor, color: primaryColor }}>
                  <Code className="w-4 h-4" />
                  <span>{sections.skills.title}</span>
                </h2>
                <div className="space-y-2.5">
                  {sections.skills.items.map(s => (
                    <div key={s.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-800">{s.name}</span>
                        {renderSkillLevel(s.level)}
                      </div>
                      {s.keywords && s.keywords.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {s.keywords.map((kw, i) => (
                            <span key={i} className="text-[9.5px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                              {kw}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Certifications */}
            {sections.certifications.visible && sections.certifications.items.length > 0 && (
              <div className="space-y-2.5">
                <h2 className={`${sizeStyles.h2} font-bold uppercase tracking-wider flex items-center gap-1.5 pb-1 border-b-2`} style={{ borderColor: primaryColor, color: primaryColor }}>
                  <Award className="w-4 h-4" />
                  <span>{sections.certifications.title}</span>
                </h2>
                <div className="space-y-2 text-xs">
                  {sections.certifications.items.map(cert => (
                    <div key={cert.id}>
                      <div className="font-bold text-slate-900 leading-tight">{cert.name}</div>
                      <div className="text-[11px] text-slate-500">{cert.issuer} • {cert.date}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Languages */}
            {sections.languages.visible && sections.languages.items.length > 0 && (
              <div className="space-y-2">
                <h2 className={`${sizeStyles.h2} font-bold uppercase tracking-wider flex items-center gap-1.5 pb-1 border-b-2`} style={{ borderColor: primaryColor, color: primaryColor }}>
                  <Languages className="w-4 h-4" />
                  <span>{sections.languages.title}</span>
                </h2>
                <div className="space-y-1 text-xs">
                  {sections.languages.items.map(lang => (
                    <div key={lang.id} className="flex justify-between items-center text-[11px]">
                      <span className="font-semibold text-slate-800">{lang.name}</span>
                      <span className="text-slate-500 font-medium">{lang.fluency}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Column (8 of 12) */}
          <div className="col-span-8 space-y-6">
            {/* Summary */}
            {sections.summary.visible && sections.summary.content && (
              <div className="space-y-2">
                <h2 className={`${sizeStyles.h2} font-bold uppercase tracking-wider flex items-center gap-1.5 pb-1 border-b-2`} style={{ borderColor: primaryColor, color: primaryColor }}>
                  <span>{sections.summary.title}</span>
                </h2>
                <p className="text-slate-700 leading-relaxed text-xs sm:text-[12px] whitespace-pre-line">
                  {sections.summary.content}
                </p>
              </div>
            )}

            {/* Experience */}
            {sections.experience.visible && sections.experience.items.length > 0 && (
              <div className="space-y-4">
                <h2 className={`${sizeStyles.h2} font-bold uppercase tracking-wider flex items-center gap-1.5 pb-1 border-b-2`} style={{ borderColor: primaryColor, color: primaryColor }}>
                  <Briefcase className="w-4 h-4" />
                  <span>{sections.experience.title}</span>
                </h2>
                <div className="space-y-4">
                  {sections.experience.items.map(exp => (
                    <div key={exp.id} className="space-y-1">
                      <div className="flex justify-between items-baseline flex-wrap">
                        <h3 className="font-bold text-slate-900 text-sm">{exp.position}</h3>
                        <span className="text-slate-500 text-[10px] font-semibold">{exp.date}</span>
                      </div>
                      <div className="text-xs font-semibold flex items-center justify-between" style={{ color: primaryColor }}>
                        <span>{exp.company}</span>
                        {exp.location && <span className="text-slate-400 font-normal text-[10px]">{exp.location}</span>}
                      </div>
                      <p className="text-slate-700 text-xs leading-relaxed whitespace-pre-line pt-0.5">
                        {exp.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Projects */}
            {sections.projects.visible && sections.projects.items.length > 0 && (
              <div className="space-y-3">
                <h2 className={`${sizeStyles.h2} font-bold uppercase tracking-wider flex items-center gap-1.5 pb-1 border-b-2`} style={{ borderColor: primaryColor, color: primaryColor }}>
                  <FolderGit2 className="w-4 h-4" />
                  <span>{sections.projects.title}</span>
                </h2>
                <div className="space-y-3">
                  {sections.projects.items.map(proj => (
                    <div key={proj.id} className="space-y-1 bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
                      <div className="flex justify-between items-baseline">
                        <h3 className="font-bold text-slate-900 text-xs">{proj.name}</h3>
                        {proj.date && <span className="text-[10px] text-slate-400 font-medium">{proj.date}</span>}
                      </div>
                      <p className="text-slate-700 text-[11px] leading-relaxed">
                        {proj.description}
                      </p>
                      {proj.keywords && proj.keywords.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {proj.keywords.map((kw, i) => (
                            <span key={i} className="text-[9px] px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 font-semibold border border-indigo-100">
                              {kw}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Awards */}
            {sections.awards.visible && sections.awards.items.length > 0 && (
              <div className="space-y-2">
                <h2 className={`${sizeStyles.h2} font-bold uppercase tracking-wider flex items-center gap-1.5 pb-1 border-b-2`} style={{ borderColor: primaryColor, color: primaryColor }}>
                  <Award className="w-4 h-4" />
                  <span>{sections.awards.title}</span>
                </h2>
                <div className="space-y-2">
                  {sections.awards.items.map(aw => (
                    <div key={aw.id} className="text-xs">
                      <div className="font-bold text-slate-900">{aw.title}</div>
                      <div className="text-[11px] text-slate-500">{aw.awarder} • {aw.date}</div>
                      {aw.summary && <p className="text-slate-600 text-[11px] mt-0.5">{aw.summary}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TEMPLATE 2: GLALIE (Executive Single-Column Clean ATS)      */}
      {/* ========================================================= */}
      {metadata.template === 'glalie' && (
        <div className={`space-y-6 ${sizeStyles.pad}`}>
          {/* Header */}
          <div className="text-center space-y-2 pb-5 border-b-2" style={{ borderColor: primaryColor }}>
            <h1 className={`${sizeStyles.h1} font-extrabold tracking-tight text-slate-900 uppercase`}>
              {basics.name}
            </h1>
            <p className="text-sm font-semibold tracking-wide text-slate-700">
              {basics.headline}
            </p>
            <div className="flex flex-wrap justify-center items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-1">
              {basics.email && <span>{basics.email}</span>}
              {basics.phone && <span>• {basics.phone}</span>}
              {basics.location && <span>• {basics.location}</span>}
              {basics.website && <span>• {basics.website.replace(/^https?:\/\//, '')}</span>}
              {basics.profiles?.map(p => (
                <span key={p.id}>• {p.network}: {p.username}</span>
              ))}
            </div>
          </div>

          {/* Summary */}
          {sections.summary.visible && sections.summary.content && (
            <div className="space-y-1.5">
              <h2 className={`${sizeStyles.h2} font-bold tracking-wider uppercase text-slate-900 border-b pb-1`} style={{ borderColor: '#e2e8f0' }}>
                {sections.summary.title}
              </h2>
              <p className="text-slate-700 leading-relaxed text-xs whitespace-pre-line">
                {sections.summary.content}
              </p>
            </div>
          )}

          {/* Experience */}
          {sections.experience.visible && sections.experience.items.length > 0 && (
            <div className="space-y-3">
              <h2 className={`${sizeStyles.h2} font-bold tracking-wider uppercase text-slate-900 border-b pb-1`} style={{ borderColor: '#e2e8f0' }}>
                {sections.experience.title}
              </h2>
              <div className="space-y-3.5">
                {sections.experience.items.map(exp => (
                  <div key={exp.id} className="space-y-1">
                    <div className="flex justify-between items-baseline font-bold text-slate-900 text-xs sm:text-sm">
                      <span>{exp.position} — <span style={{ color: primaryColor }}>{exp.company}</span></span>
                      <span className="text-slate-500 text-xs font-medium">{exp.date}</span>
                    </div>
                    {exp.location && <div className="text-[11px] text-slate-500 italic">{exp.location}</div>}
                    <p className="text-slate-700 text-xs leading-relaxed whitespace-pre-line">
                      {exp.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Education & Skills 2-col split */}
          <div className="grid grid-cols-2 gap-6 pt-1">
            {sections.education.visible && sections.education.items.length > 0 && (
              <div className="space-y-2">
                <h2 className={`${sizeStyles.h2} font-bold tracking-wider uppercase text-slate-900 border-b pb-1`} style={{ borderColor: '#e2e8f0' }}>
                  {sections.education.title}
                </h2>
                <div className="space-y-2 text-xs">
                  {sections.education.items.map(edu => (
                    <div key={edu.id}>
                      <div className="font-bold text-slate-900">{edu.studyType} in {edu.area}</div>
                      <div className="text-slate-700">{edu.institution}</div>
                      <div className="text-[11px] text-slate-500">{edu.date} {edu.score && `• ${edu.score}`}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {sections.skills.visible && sections.skills.items.length > 0 && (
              <div className="space-y-2">
                <h2 className={`${sizeStyles.h2} font-bold tracking-wider uppercase text-slate-900 border-b pb-1`} style={{ borderColor: '#e2e8f0' }}>
                  {sections.skills.title}
                </h2>
                <div className="space-y-1.5 text-xs">
                  {sections.skills.items.map(s => (
                    <div key={s.id}>
                      <span className="font-bold text-slate-900">{s.name}: </span>
                      <span className="text-slate-700">{s.keywords?.join(', ')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Projects */}
          {sections.projects.visible && sections.projects.items.length > 0 && (
            <div className="space-y-2">
              <h2 className={`${sizeStyles.h2} font-bold tracking-wider uppercase text-slate-900 border-b pb-1`} style={{ borderColor: '#e2e8f0' }}>
                {sections.projects.title}
              </h2>
              <div className="space-y-2.5">
                {sections.projects.items.map(proj => (
                  <div key={proj.id} className="text-xs">
                    <div className="flex justify-between font-bold text-slate-900">
                      <span>{proj.name}</span>
                      <span className="text-slate-400 font-normal text-[11px]">{proj.date}</span>
                    </div>
                    <p className="text-slate-700 text-xs mt-0.5">{proj.description}</p>
                    {proj.keywords && <div className="text-[10px] text-slate-500 font-mono mt-0.5">Tech: {proj.keywords.join(' • ')}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* TEMPLATE 3: ONYX (Executive Dark Sidebar Contrast)        */}
      {/* ========================================================= */}
      {metadata.template === 'onyx' && (
        <div className="grid grid-cols-12 min-h-[297mm]">
          {/* Deep Contrast Left Sidebar */}
          <div className="col-span-4 bg-slate-900 text-slate-100 p-6 sm:p-8 space-y-6 flex flex-col justify-between">
            <div className="space-y-6">
              {/* Photo & Identity */}
              <div className="space-y-3 text-center sm:text-left">
                {basics.picture.visible && basics.picture.url && (
                  <img
                    src={basics.picture.url}
                    alt={basics.name}
                    style={{ width: `${basics.picture.size}px`, height: `${basics.picture.size}px` }}
                    className={`object-cover shadow-lg border-2 border-indigo-400 mx-auto sm:mx-0 ${photoRadius}`}
                  />
                )}
                <div>
                  <h1 className="text-2xl font-black text-white tracking-tight leading-tight">
                    {basics.name}
                  </h1>
                  <p className="text-xs font-semibold text-indigo-300 mt-1">
                    {basics.headline}
                  </p>
                </div>
              </div>

              {/* Contact */}
              <div className="space-y-2 border-t border-slate-800 pt-4 text-xs">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Contact</div>
                <div className="space-y-2 text-slate-300 text-[11px]">
                  {basics.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="w-3 h-3 text-indigo-400 shrink-0" />
                      <span className="break-all">{basics.email}</span>
                    </div>
                  )}
                  {basics.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3 h-3 text-indigo-400 shrink-0" />
                      <span>{basics.phone}</span>
                    </div>
                  )}
                  {basics.location && (
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3 h-3 text-indigo-400 shrink-0" />
                      <span>{basics.location}</span>
                    </div>
                  )}
                  {basics.website && (
                    <div className="flex items-center gap-2">
                      <Globe className="w-3 h-3 text-indigo-400 shrink-0" />
                      <span>{basics.website.replace(/^https?:\/\//, '')}</span>
                    </div>
                  )}
                  {basics.profiles?.map(p => (
                    <div key={p.id} className="flex items-center gap-2">
                      {renderSocialIcon(p.network)}
                      <span>{p.username}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Technical Skills */}
              {sections.skills.visible && sections.skills.items.length > 0 && (
                <div className="space-y-2 border-t border-slate-800 pt-4">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    {sections.skills.title}
                  </div>
                  <div className="space-y-2.5">
                    {sections.skills.items.map(s => (
                      <div key={s.id} className="space-y-1">
                        <div className="flex justify-between text-xs text-white font-medium">
                          <span>{s.name}</span>
                          <span className="text-[10px] text-indigo-300">{s.level}/5</span>
                        </div>
                        <div className="w-full bg-slate-800 h-1 rounded-full overflow-hidden">
                          <div className="bg-indigo-400 h-full rounded-full" style={{ width: `${(s.level / 5) * 100}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Languages */}
              {sections.languages.visible && sections.languages.items.length > 0 && (
                <div className="space-y-1.5 border-t border-slate-800 pt-3 text-xs">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Languages</div>
                  {sections.languages.items.map(l => (
                    <div key={l.id} className="flex justify-between text-[11px] text-slate-300">
                      <span>{l.name}</span>
                      <span className="text-slate-400">{l.fluency}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="text-[9px] text-slate-500 pt-4 border-t border-slate-800">
              Generated via EaziPrints Resume Hub
            </div>
          </div>

          {/* Right Main Body */}
          <div className="col-span-8 p-6 sm:p-8 space-y-6 bg-white">
            {/* Summary */}
            {sections.summary.visible && sections.summary.content && (
              <div className="space-y-2">
                <h2 className="text-sm font-black uppercase tracking-wider text-slate-900 border-b-2 pb-1" style={{ borderColor: primaryColor }}>
                  {sections.summary.title}
                </h2>
                <p className="text-slate-700 text-xs leading-relaxed whitespace-pre-line">
                  {sections.summary.content}
                </p>
              </div>
            )}

            {/* Work Experience */}
            {sections.experience.visible && sections.experience.items.length > 0 && (
              <div className="space-y-4">
                <h2 className="text-sm font-black uppercase tracking-wider text-slate-900 border-b-2 pb-1" style={{ borderColor: primaryColor }}>
                  {sections.experience.title}
                </h2>
                <div className="space-y-4">
                  {sections.experience.items.map(exp => (
                    <div key={exp.id} className="space-y-1">
                      <div className="flex justify-between items-baseline">
                        <h3 className="font-bold text-slate-900 text-sm">{exp.position}</h3>
                        <span className="text-slate-400 text-xs font-medium">{exp.date}</span>
                      </div>
                      <div className="text-xs font-bold" style={{ color: primaryColor }}>
                        {exp.company} {exp.location && `• ${exp.location}`}
                      </div>
                      <p className="text-slate-700 text-xs leading-relaxed whitespace-pre-line">
                        {exp.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Education */}
            {sections.education.visible && sections.education.items.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-sm font-black uppercase tracking-wider text-slate-900 border-b-2 pb-1" style={{ borderColor: primaryColor }}>
                  {sections.education.title}
                </h2>
                <div className="space-y-2.5">
                  {sections.education.items.map(edu => (
                    <div key={edu.id} className="text-xs">
                      <div className="font-bold text-slate-900">{edu.studyType} in {edu.area}</div>
                      <div className="text-slate-600">{edu.institution} • {edu.date}</div>
                      {edu.score && <div className="text-[11px] font-semibold text-slate-500">Grade: {edu.score}</div>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Key Projects */}
            {sections.projects.visible && sections.projects.items.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-sm font-black uppercase tracking-wider text-slate-900 border-b-2 pb-1" style={{ borderColor: primaryColor }}>
                  {sections.projects.title}
                </h2>
                <div className="space-y-2.5">
                  {sections.projects.items.map(proj => (
                    <div key={proj.id} className="text-xs space-y-0.5">
                      <div className="flex justify-between font-bold text-slate-900">
                        <span>{proj.name}</span>
                        <span className="text-slate-400 text-[10px]">{proj.date}</span>
                      </div>
                      <p className="text-slate-600 text-xs">{proj.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TEMPLATE 4: PIKACHU (Modern Tech with Border Bar Accents)  */}
      {/* ========================================================= */}
      {metadata.template === 'pikachu' && (
        <div className={`space-y-6 ${sizeStyles.pad}`}>
          {/* Header */}
          <div className="flex items-center gap-6 pb-6 border-b-2 border-slate-100">
            {basics.picture.visible && basics.picture.url && (
              <img
                src={basics.picture.url}
                alt={basics.name}
                style={{ width: `${basics.picture.size}px`, height: `${basics.picture.size}px` }}
                className={`object-cover shadow-md border-2 border-slate-200 shrink-0 ${photoRadius}`}
              />
            )}
            <div className="flex-1 space-y-1">
              <h1 className={`${sizeStyles.h1} font-black tracking-tight text-slate-900`}>
                {basics.name}
              </h1>
              <p className="text-sm font-bold tracking-wide" style={{ color: primaryColor }}>
                {basics.headline}
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600 pt-2 text-xs">
                {basics.email && <span>{basics.email}</span>}
                {basics.phone && <span>• {basics.phone}</span>}
                {basics.location && <span>• {basics.location}</span>}
                {basics.website && <span>• {basics.website.replace(/^https?:\/\//, '')}</span>}
              </div>
            </div>
          </div>

          {/* Experience with border left highlight */}
          {sections.experience.visible && sections.experience.items.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-black uppercase tracking-wider text-slate-900 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: primaryColor }} />
                <span>{sections.experience.title}</span>
              </h2>
              <div className="space-y-4 pl-3 border-l-2" style={{ borderColor: primaryColor }}>
                {sections.experience.items.map(exp => (
                  <div key={exp.id} className="space-y-1">
                    <div className="flex justify-between items-baseline">
                      <h3 className="font-bold text-slate-900 text-sm">{exp.position}</h3>
                      <span className="text-slate-400 text-xs font-semibold">{exp.date}</span>
                    </div>
                    <div className="text-xs font-bold text-slate-700">{exp.company} {exp.location && `• ${exp.location}`}</div>
                    <p className="text-slate-600 text-xs leading-relaxed whitespace-pre-line">{exp.description}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Skills Grid */}
          {sections.skills.visible && sections.skills.items.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-sm font-black uppercase tracking-wider text-slate-900 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: primaryColor }} />
                <span>{sections.skills.title}</span>
              </h2>
              <div className="grid grid-cols-2 gap-3">
                {sections.skills.items.map(s => (
                  <div key={s.id} className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                    <div className="font-bold text-slate-800 text-xs">{s.name}</div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {s.keywords?.map((kw, i) => (
                        <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-medium">
                          {kw}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* FALLBACK / OTHER TEMPLATES (Castform, Gengar, Leafish, etc)*/}
      {/* ========================================================= */}
      {!['kakuna', 'glalie', 'onyx', 'pikachu'].includes(metadata.template) && (
        <div className={`space-y-6 ${sizeStyles.pad}`}>
          {/* Universal Dynamic Clean Template */}
          <div className="border-b-2 pb-6 space-y-2" style={{ borderColor: primaryColor }}>
            <h1 className={`${sizeStyles.h1} font-black text-slate-900 tracking-tight`}>
              {basics.name}
            </h1>
            <p className="text-base font-semibold" style={{ color: primaryColor }}>
              {basics.headline}
            </p>
            <div className="flex flex-wrap gap-4 text-xs text-slate-600 pt-1">
              {basics.email && <span>{basics.email}</span>}
              {basics.phone && <span>{basics.phone}</span>}
              {basics.location && <span>{basics.location}</span>}
              {basics.website && <span>{basics.website}</span>}
            </div>
          </div>

          {sections.summary.visible && sections.summary.content && (
            <div className="space-y-1.5">
              <h2 className="text-sm font-bold uppercase tracking-wider" style={{ color: primaryColor }}>
                {sections.summary.title}
              </h2>
              <p className="text-slate-700 text-xs leading-relaxed whitespace-pre-line">
                {sections.summary.content}
              </p>
            </div>
          )}

          {sections.experience.visible && sections.experience.items.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider" style={{ color: primaryColor }}>
                {sections.experience.title}
              </h2>
              <div className="space-y-4">
                {sections.experience.items.map(exp => (
                  <div key={exp.id} className="space-y-0.5">
                    <div className="flex justify-between font-bold text-slate-900 text-xs sm:text-sm">
                      <span>{exp.position} • {exp.company}</span>
                      <span className="text-slate-400 text-xs font-normal">{exp.date}</span>
                    </div>
                    <p className="text-slate-700 text-xs leading-relaxed whitespace-pre-line">{exp.description}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {sections.education.visible && sections.education.items.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-sm font-bold uppercase tracking-wider" style={{ color: primaryColor }}>
                {sections.education.title}
              </h2>
              <div className="space-y-2">
                {sections.education.items.map(edu => (
                  <div key={edu.id} className="text-xs">
                    <span className="font-bold text-slate-900">{edu.studyType} in {edu.area}</span> — <span className="text-slate-600">{edu.institution} ({edu.date})</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
