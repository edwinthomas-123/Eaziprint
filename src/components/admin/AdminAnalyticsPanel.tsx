import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Globe,
  Loader2,
  Monitor,
  QrCode,
  RefreshCw,
  Search,
  Smartphone,
  Tablet,
  UserCheck,
  UserPlus,
  Wrench,
  Eye,
  Clock,
} from 'lucide-react';
import {
  AnalyticsDevice,
  AnalyticsSource,
  fetchWebsiteAnalytics,
  getAnalyticsDateKey,
  SiteAnalyticsDailyDoc,
  SiteAnalyticsEventDoc,
} from '../../services/analyticsService';

type RangeDays = 1 | 7 | 30 | 90;
type ChartMetric = 'visitors' | 'pageViews' | 'toolOpens';
type EventFilter = 'all' | 'visit' | 'tool_open' | 'qr_scan';

const PAGE_LABELS: Record<string, string> = {
  home: 'Home Page (/)',
  tools: 'Free & AI Tools (/tools)',
  upload_qr: 'QR Upload Page (/shop/.../upload)',
  pricing: 'Pricing & Plans (/pricing)',
  shop_profile: 'Shop Profiles (/shop/...)',
  dashboard: 'Partner Dashboard (/dashboard)',
  shop_setup: 'Shop Setup (/dashboard/setup)',
  track: 'Order Tracking (/track/...)',
  review: 'Order Review (/shop/.../review)',
  profile: 'User Profile (/profile)',
  about: 'About Us',
  contact: 'Contact Us',
  faq: 'FAQ',
  other: 'Other Pages',
};

const SOURCE_META: Record<AnalyticsSource, { label: string; color: string }> = {
  direct: { label: 'Direct / Bookmark / QR', color: 'bg-slate-800' },
  google: { label: 'Google Search', color: 'bg-blue-600' },
  whatsapp: { label: 'WhatsApp', color: 'bg-emerald-600' },
  instagram: { label: 'Instagram', color: 'bg-pink-600' },
  facebook: { label: 'Facebook', color: 'bg-indigo-600' },
  youtube: { label: 'YouTube', color: 'bg-red-600' },
  other: { label: 'Other Referral', color: 'bg-amber-500' },
};

const DEVICE_META: Record<AnalyticsDevice, { label: string; color: string; icon: React.ComponentType<any> }> = {
  mobile: { label: 'Mobile', color: 'bg-indigo-600', icon: Smartphone },
  desktop: { label: 'Desktop / Laptop', color: 'bg-slate-800', icon: Monitor },
  tablet: { label: 'Tablet', color: 'bg-emerald-600', icon: Tablet },
};

function formatToolName(slug: string, knownTitles: Record<string, string>): string {
  if (knownTitles[slug]) return knownTitles[slug];
  return slug
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => {
      const upper = word.toUpperCase();
      if (['AI', 'PDF', 'JPG', 'PNG', 'QR', 'DPI', 'ID', 'DTP', 'OCR', 'RGB', 'CMYK', 'GST', 'URL', 'CSV', 'SVG', 'VIP'].includes(upper)) {
        return upper;
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

function formatShortDate(dateKey: string): string {
  try {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    return dt.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  } catch {
    return dateKey;
  }
}

function formatTimeAgo(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function AdminAnalyticsPanel() {
  const [rangeDays, setRangeDays] = useState<RangeDays>(7);
  const [chartMetric, setChartMetric] = useState<ChartMetric>('visitors');
  const [eventFilter, setEventFilter] = useState<EventFilter>('all');
  const [toolSearch, setToolSearch] = useState('');
  const [showAllTools, setShowAllTools] = useState(false);

  const [dailyDocs, setDailyDocs] = useState<SiteAnalyticsDailyDoc[]>([]);
  const [recentEvents, setRecentEvents] = useState<SiteAnalyticsEventDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  const loadAnalytics = useCallback(async (days: RangeDays) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchWebsiteAnalytics(days);
      setDailyDocs(result.daily);
      setRecentEvents(result.recentEvents);
      setLastUpdated(Date.now());
    } catch (err: any) {
      setError(err?.message || 'Unable to load website analytics. Please check admin permissions and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics(rangeDays);
  }, [rangeDays, loadAnalytics]);

  // Build continuous daily timeline so days with 0 traffic still display neatly
  const timeline = useMemo(() => {
    const map = new Map<string, SiteAnalyticsDailyDoc>();
    for (const d of dailyDocs) map.set(d.date, d);

    const daysToBuild = rangeDays === 1 ? 1 : rangeDays;
    const rows: SiteAnalyticsDailyDoc[] = [];
    for (let i = daysToBuild - 1; i >= 0; i--) {
      const key = getAnalyticsDateKey(Date.now() - i * 86_400_000);
      rows.push(
        map.get(key) || {
          date: key,
          pageViews: 0,
          visits: 0,
          newVisitors: 0,
          returningVisitors: 0,
          toolOpens: 0,
          qrScans: 0,
          devices: {},
          sources: {},
          pages: {},
          tools: {},
          updatedAt: 0,
        }
      );
    }
    return rows;
  }, [dailyDocs, rangeDays]);

  const knownToolTitles = useMemo(() => {
    const titles: Record<string, string> = {};
    for (const evt of recentEvents) {
      if (evt.toolSlug && evt.toolTitle && !titles[evt.toolSlug]) {
        titles[evt.toolSlug] = evt.toolTitle;
      }
    }
    return titles;
  }, [recentEvents]);

  const knownToolCategories = useMemo(() => {
    const cats: Record<string, string> = {};
    for (const evt of recentEvents) {
      if (evt.toolSlug && evt.toolCategory && !cats[evt.toolSlug]) {
        cats[evt.toolSlug] = evt.toolCategory;
      }
    }
    return cats;
  }, [recentEvents]);

  const summary = useMemo(() => {
    let pageViews = 0;
    let visits = 0;
    let newVisitors = 0;
    let returningVisitors = 0;
    let toolOpens = 0;
    let qrScans = 0;

    const devices: Record<AnalyticsDevice, number> = { mobile: 0, desktop: 0, tablet: 0 };
    const sources: Record<AnalyticsSource, number> = {
      direct: 0,
      google: 0,
      whatsapp: 0,
      instagram: 0,
      facebook: 0,
      youtube: 0,
      other: 0,
    };
    const pages: Record<string, number> = {};
    const tools: Record<string, number> = {};

    for (const docItem of timeline) {
      pageViews += Number(docItem.pageViews || 0);
      visits += Number(docItem.visits || 0);
      newVisitors += Number(docItem.newVisitors || 0);
      returningVisitors += Number(docItem.returningVisitors || 0);
      toolOpens += Number(docItem.toolOpens || 0);
      qrScans += Number(docItem.qrScans || 0);

      if (docItem.devices) {
        for (const [k, v] of Object.entries(docItem.devices)) {
          if (k in devices) devices[k as AnalyticsDevice] += Number(v || 0);
        }
      }
      if (docItem.sources) {
        for (const [k, v] of Object.entries(docItem.sources)) {
          if (k in sources) sources[k as AnalyticsSource] += Number(v || 0);
        }
      }
      if (docItem.pages) {
        for (const [k, v] of Object.entries(docItem.pages)) {
          pages[k] = (pages[k] || 0) + Number(v || 0);
        }
      }
      if (docItem.tools) {
        for (const [k, v] of Object.entries(docItem.tools)) {
          tools[k] = (tools[k] || 0) + Number(v || 0);
        }
      }
    }

    const totalSessions = Math.max(visits, newVisitors + returningVisitors);
    const topTools = Object.entries(tools)
      .map(([slug, count]) => ({
        slug,
        title: formatToolName(slug, knownToolTitles),
        category: knownToolCategories[slug] || '',
        count,
        share: toolOpens > 0 ? Math.round((count / toolOpens) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const topPages = Object.entries(pages)
      .map(([key, count]) => ({
        key,
        label: PAGE_LABELS[key] || key,
        count,
        share: pageViews > 0 ? Math.round((count / pageViews) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const totalDeviceVisits = devices.mobile + devices.desktop + devices.tablet;
    const totalSourceVisits = Object.values(sources).reduce((a, b) => a + b, 0);

    return {
      pageViews,
      visits: totalSessions,
      newVisitors,
      returningVisitors,
      toolOpens,
      qrScans,
      uniqueToolsCount: topTools.length,
      devices,
      totalDeviceVisits,
      sources,
      totalSourceVisits,
      topTools,
      topPages,
    };
  }, [timeline, knownToolTitles, knownToolCategories]);

  const filteredTools = useMemo(() => {
    const q = toolSearch.trim().toLowerCase();
    const list = q
      ? summary.topTools.filter(
          (t) => t.title.toLowerCase().includes(q) || t.slug.toLowerCase().includes(q) || t.category.toLowerCase().includes(q)
        )
      : summary.topTools;
    return showAllTools ? list : list.slice(0, 12);
  }, [summary.topTools, toolSearch, showAllTools]);

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'all') return recentEvents;
    return recentEvents.filter((e) => e.type === eventFilter);
  }, [recentEvents, eventFilter]);

  const maxChartValue = useMemo(() => {
    let max = 1;
    for (const d of timeline) {
      const val =
        chartMetric === 'visitors'
          ? Number(d.newVisitors || 0) + Number(d.returningVisitors || 0)
          : chartMetric === 'pageViews'
          ? Number(d.pageViews || 0)
          : Number(d.toolOpens || 0);
      if (val > max) max = val;
    }
    return max;
  }, [timeline, chartMetric]);

  const activeHoverDay = useMemo(
    () => (hoveredDate ? timeline.find((d) => d.date === hoveredDate) || null : null),
    [hoveredDate, timeline]
  );

  const hasAnyData =
    summary.pageViews > 0 || summary.visits > 0 || summary.toolOpens > 0 || recentEvents.length > 0;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <BarChart3 className="w-4 h-4" />
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
              Website Analytics &amp; Tool Usage
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Privacy-safe live stats for new vs returning visitors, popular tools, traffic sources, and QR scans.
            {lastUpdated && (
              <span className="ml-2 text-slate-400">
                Updated {formatTimeAgo(lastUpdated)}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 rounded-xl p-1 gap-1">
            {(
              [
                { days: 1 as RangeDays, label: 'Today' },
                { days: 7 as RangeDays, label: '7 Days' },
                { days: 30 as RangeDays, label: '30 Days' },
                { days: 90 as RangeDays, label: '90 Days' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.days}
                type="button"
                onClick={() => setRangeDays(opt.days)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  rangeDays === opt.days
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadAnalytics(rangeDays)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-2xl p-4 text-xs font-medium">
          {error}
        </div>
      )}

      {loading && dailyDocs.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200/90 p-16 flex flex-col items-center justify-center gap-2 text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <span className="text-xs font-semibold">Loading website analytics...</span>
        </div>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">New Visitors</span>
                <UserPlus className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-slate-900">{summary.newVisitors.toLocaleString('en-IN')}</div>
              <p className="text-[11px] text-emerald-700 font-semibold">
                {summary.visits > 0 ? Math.round((summary.newVisitors / summary.visits) * 100) : 0}% of total visits
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Returning</span>
                <UserCheck className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-black text-slate-900">{summary.returningVisitors.toLocaleString('en-IN')}</div>
              <p className="text-[11px] text-indigo-700 font-semibold">
                {summary.visits > 0 ? Math.round((summary.returningVisitors / summary.visits) * 100) : 0}% repeat sessions
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Page Views</span>
                <Eye className="w-4 h-4 text-slate-500" />
              </div>
              <div className="text-2xl font-black text-slate-900">{summary.pageViews.toLocaleString('en-IN')}</div>
              <p className="text-[11px] text-slate-500">
                {summary.visits.toLocaleString('en-IN')} total sessions
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Tools Used</span>
                <Wrench className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-black text-slate-900">{summary.toolOpens.toLocaleString('en-IN')}</div>
              <p className="text-[11px] text-slate-500">
                {summary.uniqueToolsCount} distinct tools opened
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-1 col-span-2 md:col-span-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">QR Scans</span>
                <QrCode className="w-4 h-4 text-violet-600" />
              </div>
              <div className="text-2xl font-black text-slate-900">{summary.qrScans.toLocaleString('en-IN')}</div>
              <p className="text-[11px] text-slate-500">Counter upload visits</p>
            </div>
          </div>

          {!hasAnyData && (
            <div className="bg-indigo-50/70 border border-indigo-200/80 rounded-2xl p-5 flex items-start gap-3">
              <Activity className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-bold text-indigo-950">Tracking is active and waiting for public visits</p>
                <p className="text-indigo-800/80 leading-relaxed">
                  Open the home page, tools page, or any shop QR upload link in a normal tab to start recording stats. Visits inside the Admin panel are excluded so your own checks never skew the numbers.
                </p>
              </div>
            </div>
          )}

          {/* Daily Trend Chart */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Daily Activity Trend ({rangeDays === 1 ? 'Today' : `Last ${rangeDays} Days`})
                </h3>
                {activeHoverDay ? (
                  <p className="text-xs text-slate-600 mt-0.5 font-medium">
                    <span className="font-bold text-slate-900">{formatShortDate(activeHoverDay.date)}:</span>{' '}
                    {Number(activeHoverDay.newVisitors || 0)} new · {Number(activeHoverDay.returningVisitors || 0)} returning ·{' '}
                    {Number(activeHoverDay.pageViews || 0)} views · {Number(activeHoverDay.toolOpens || 0)} tool opens
                  </p>
                ) : (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Hover or tap any bar to inspect that day&apos;s exact numbers.
                  </p>
                )}
              </div>

              <div className="inline-flex bg-slate-100 rounded-xl p-1 gap-1 self-start sm:self-auto">
                {(
                  [
                    { id: 'visitors' as ChartMetric, label: 'Visitors' },
                    { id: 'pageViews' as ChartMetric, label: 'Page Views' },
                    { id: 'toolOpens' as ChartMetric, label: 'Tool Opens' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setChartMetric(m.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      chartMetric === m.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {chartMetric === 'visitors' && (
              <div className="flex items-center gap-4 text-[11px] font-semibold text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                  New Visitors
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" />
                  Returning Visitors
                </span>
              </div>
            )}

            <div className="overflow-x-auto pb-1">
              <div className="flex items-end gap-1.5 sm:gap-2 h-48 min-w-[260px] pt-4 border-b border-slate-100">
                {timeline.map((day) => {
                  const newV = Number(day.newVisitors || 0);
                  const retV = Number(day.returningVisitors || 0);
                  const total =
                    chartMetric === 'visitors'
                      ? newV + retV
                      : chartMetric === 'pageViews'
                      ? Number(day.pageViews || 0)
                      : Number(day.toolOpens || 0);
                  const heightPct = total > 0 ? Math.max(6, Math.round((total / maxChartValue) * 100)) : 2;
                  const newPct = total > 0 ? (newV / total) * 100 : 0;
                  const retPct = total > 0 ? (retV / total) * 100 : 0;
                  const isHovered = hoveredDate === day.date;
                  const showLabel =
                    timeline.length <= 14 ||
                    day.date === timeline[0].date ||
                    day.date === timeline[timeline.length - 1].date ||
                    timeline.indexOf(day) % (rangeDays >= 90 ? 15 : 5) === 0;

                  return (
                    <div
                      key={day.date}
                      onMouseEnter={() => setHoveredDate(day.date)}
                      onMouseLeave={() => setHoveredDate(null)}
                      onClick={() => setHoveredDate(day.date)}
                      className="flex-1 flex flex-col items-center justify-end h-full min-w-[10px] group cursor-pointer"
                    >
                      {timeline.length <= 14 && total > 0 && (
                        <span className="text-[10px] font-bold text-slate-600 mb-1 tabular-nums">
                          {total}
                        </span>
                      )}
                      <div
                        style={{ height: `${heightPct}%` }}
                        className={`w-full max-w-[34px] rounded-t-md overflow-hidden flex flex-col justify-end transition-all ${
                          total === 0
                            ? 'bg-slate-100'
                            : isHovered
                            ? 'ring-2 ring-slate-900/20 opacity-100'
                            : 'opacity-90 group-hover:opacity-100'
                        }`}
                        title={`${formatShortDate(day.date)}: ${total}`}
                      >
                        {total > 0 && chartMetric === 'visitors' && (
                          <>
                            {retV > 0 && (
                              <div style={{ height: `${retPct}%` }} className="w-full bg-indigo-500" />
                            )}
                            {newV > 0 && (
                              <div style={{ height: `${newPct}%` }} className="w-full bg-emerald-500" />
                            )}
                          </>
                        )}
                        {total > 0 && chartMetric === 'pageViews' && (
                          <div className="w-full h-full bg-slate-800" />
                        )}
                        {total > 0 && chartMetric === 'toolOpens' && (
                          <div className="w-full h-full bg-amber-500" />
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 mt-1.5 h-4 whitespace-nowrap">
                        {showLabel ? formatShortDate(day.date) : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Most Used Tools Leaderboard */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-amber-600" />
                  Most Used Tools
                </h3>
                <p className="text-xs text-slate-500">
                  Ranked by total tool opens across {rangeDays === 1 ? 'today' : `the last ${rangeDays} days`}.
                </p>
              </div>

              {summary.topTools.length > 0 && (
                <div className="relative w-full sm:w-60">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={toolSearch}
                    onChange={(e) => setToolSearch(e.target.value)}
                    placeholder="Filter tools..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              )}
            </div>

            {filteredTools.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 font-medium">
                {toolSearch ? 'No tools match that filter.' : 'No tool opens recorded yet for this date range.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredTools.map((tool, idx) => (
                  <div key={tool.slug} className="space-y-1">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-black shrink-0 ${
                            idx === 0
                              ? 'bg-amber-100 text-amber-800'
                              : idx === 1
                              ? 'bg-slate-200 text-slate-800'
                              : idx === 2
                              ? 'bg-orange-100 text-orange-800'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="font-bold text-slate-900 truncate">{tool.title}</span>
                        {tool.category && (
                          <span className="hidden sm:inline text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                            {tool.category}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums">
                        <span className="font-extrabold text-slate-900">{tool.count}</span>
                        <span className="text-[11px] text-slate-400 w-9 text-right">{tool.share}%</span>
                      </div>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          idx === 0 ? 'bg-indigo-600' : idx === 1 ? 'bg-indigo-500' : 'bg-slate-400'
                        }`}
                        style={{
                          width: `${Math.max(3, Math.round((tool.count / (summary.topTools[0]?.count || 1)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}

                {summary.topTools.length > 12 && !toolSearch && (
                  <button
                    type="button"
                    onClick={() => setShowAllTools((prev) => !prev)}
                    className="pt-2 text-xs font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                  >
                    {showAllTools ? 'Show Top 12' : `Show All ${summary.topTools.length} Tools`}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 3-Column Breakdown: Top Pages, Traffic Sources, Devices */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Top Pages */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Globe className="w-4 h-4 text-indigo-600" />
                Top Pages Visited
              </h3>
              {summary.topPages.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">No page views yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {summary.topPages.slice(0, 8).map((page) => (
                    <div key={page.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-semibold text-slate-700 truncate">{page.label}</span>
                        <span className="font-bold text-slate-900 tabular-nums shrink-0">
                          {page.count} <span className="text-slate-400 font-normal">({page.share}%)</span>
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${Math.max(3, page.share)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Traffic Sources */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-600" />
                Traffic Sources
              </h3>
              {summary.totalSourceVisits === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">No session source data yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {(Object.entries(summary.sources) as [AnalyticsSource, number][])
                    .filter(([, count]) => count > 0)
                    .sort((a, b) => b[1] - a[1])
                    .map(([src, count]) => {
                      const pct = Math.round((count / summary.totalSourceVisits) * 100);
                      const meta = SOURCE_META[src];
                      return (
                        <div key={src} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-semibold text-slate-700">{meta.label}</span>
                            <span className="font-bold text-slate-900 tabular-nums">
                              {count} <span className="text-slate-400 font-normal">({pct}%)</span>
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${meta.color}`} style={{ width: `${Math.max(3, pct)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Device Breakdown */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-slate-700" />
                Devices Used
              </h3>
              {summary.totalDeviceVisits === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">No device data yet.</p>
              ) : (
                <div className="space-y-3">
                  {(['mobile', 'desktop', 'tablet'] as AnalyticsDevice[]).map((dev) => {
                    const count = summary.devices[dev];
                    const pct = summary.totalDeviceVisits > 0 ? Math.round((count / summary.totalDeviceVisits) * 100) : 0;
                    const meta = DEVICE_META[dev];
                    const Icon = meta.icon;
                    return (
                      <div key={dev} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                            <Icon className="w-3.5 h-3.5 text-slate-500" />
                            {meta.label}
                          </span>
                          <span className="font-bold text-slate-900 tabular-nums">
                            {count} <span className="text-slate-400 font-normal">({pct}%)</span>
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${meta.color}`} style={{ width: `${count > 0 ? Math.max(4, pct) : 0}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Recent Live Activity Feed */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-600" />
                  Recent Visitor Activity (Anonymous)
                </h3>
                <p className="text-xs text-slate-500">Latest 50 visits, QR scans, and tool launches.</p>
              </div>

              <div className="inline-flex bg-slate-100 rounded-xl p-1 gap-1 self-start sm:self-auto">
                {(
                  [
                    { id: 'all' as EventFilter, label: 'All' },
                    { id: 'visit' as EventFilter, label: 'Visits' },
                    { id: 'tool_open' as EventFilter, label: 'Tools' },
                    { id: 'qr_scan' as EventFilter, label: 'QR Scans' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setEventFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      eventFilter === f.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredEvents.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 font-medium">
                No recent activity events yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                {filteredEvents.map((evt) => {
                  const sourceLabel = SOURCE_META[evt.source]?.label || evt.source;
                  return (
                    <div
                      key={evt.id}
                      className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            evt.type === 'tool_open'
                              ? 'bg-amber-50 text-amber-700'
                              : evt.type === 'qr_scan'
                              ? 'bg-violet-50 text-violet-700'
                              : evt.isNew
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-indigo-50 text-indigo-700'
                          }`}
                        >
                          {evt.type === 'tool_open' ? (
                            <Wrench className="w-4 h-4" />
                          ) : evt.type === 'qr_scan' ? (
                            <QrCode className="w-4 h-4" />
                          ) : evt.isNew ? (
                            <UserPlus className="w-4 h-4" />
                          ) : (
                            <UserCheck className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">
                            {evt.type === 'tool_open'
                              ? `Opened ${evt.toolTitle || formatToolName(evt.toolSlug || 'tool', knownToolTitles)}`
                              : evt.type === 'qr_scan'
                              ? `Scanned Shop QR (${evt.path || '/upload'})`
                              : evt.isNew
                              ? `New visitor on ${PAGE_LABELS[evt.page || 'other'] || evt.path || '/'}`
                              : `Returning visitor on ${PAGE_LABELS[evt.page || 'other'] || evt.path || '/'}`}
                          </div>
                          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                            <span className="capitalize">{evt.device}</span>
                            {evt.browser && <span>• {evt.browser}</span>}
                            <span>• {sourceLabel}</span>
                            <span className="text-slate-400">• {evt.visitorTag}</span>
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-slate-400 shrink-0 tabular-nums">
                        {formatTimeAgo(evt.createdAt)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
