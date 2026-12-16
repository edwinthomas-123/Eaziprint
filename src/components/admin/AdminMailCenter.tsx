import React, { useState, useEffect, useMemo } from 'react';
import {
  Mail,
  Send,
  Server,
  Inbox,
  Megaphone,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Eye,
  ShieldCheck,
  Copy,
  Check,
  Zap,
  KeyRound,
  Download,
  Loader2,
  Reply,
  Globe,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Shop } from '../../types';
import { adminService } from '../../services/adminService';

type MailboxKey = 'sales' | 'info' | 'edwin';
type MailSubTab = 'updates' | 'mailboxes' | 'automation' | 'stalwart';
type AudienceFilter = 'verified' | 'all' | 'paid' | 'free' | 'custom';

interface AdminMailCenterProps {
  shops: Shop[];
  userEmail: string;
  getAdminHeaders: () => Promise<Record<string, string>>;
  mailStatus: any;
  onRefreshMailStatus: () => Promise<void>;
  onAnnouncementSynced?: () => void;
}

const UPDATE_PRESETS = [
  {
    id: 'release',
    label: 'New App Update',
    subject: 'New Update in EaziPrints: Faster Auto-Print & Clean A4 Workflow',
    versionTag: 'v4.5.4',
    headline: 'New EaziPrints Features Are Now Live',
    intro:
      'We have rolled out our latest platform upgrade for all verified print partners across Kerala. Update your shop printer connector and enjoy faster checkout, cleaner A4 routing, and automatic weekly payouts.',
    highlights: [
      'Windows Printer Connector v4.5.4: Fixes silent CMD launch issues across Windows 7/8/10/11',
      'Streamlined A4 Plain Paper (Color & B&W) selection with printer-capability auto-matching',
      'Faster Razorpay order confirmation & automated dispatch to your desk printer',
      'Automated email receipts & Sunday UPI payout confirmations',
    ],
    ctaLabel: 'Open Partner Dashboard',
    ctaUrl: 'https://eaziprints.com/dashboard',
  },
  {
    id: 'connector',
    label: 'Connector v4.5.4 Notice',
    subject: 'Action Required: Update Your EaziPrints Printer Connector to v4.5.4',
    versionTag: 'Agent v4.5.4',
    headline: 'Update Your Shop Printer Connector (v4.5.4)',
    intro:
      'A new Windows Printer Connector (v4.5.4) is now ready in your Shop Dashboard. It resolves Command Prompt startup issues and improves background Cloud Sync stability.',
    highlights: [
      'Guaranteed CMD launcher compatibility on all Windows PCs (even usernames with spaces)',
      'Instant auto-reconnect on port 17777 with Cloud Relay fallback',
      'Supports A4 Color & Black & White routing directly to mapped printers',
    ],
    ctaLabel: 'Download Update in Dashboard',
    ctaUrl: 'https://eaziprints.com/dashboard',
  },
  {
    id: 'upgrade',
    label: 'Partner Plan Growth',
    subject: 'Unlock Unlimited Monthly Print Orders on EaziPrints Business',
    versionTag: 'Partner Growth',
    headline: 'Grow Your Print Shop Volume with Business Unlimited',
    intro:
      'Upgrade from the starter tier to accept unlimited online & Counter QR print orders with priority placement and Sunday UPI settlements.',
    highlights: [
      'Starter Plan (₹99/mo): Up to 200 online print orders monthly',
      'Business Unlimited (₹599/mo) or Annual Pass (₹5,999/yr): Zero order caps',
      'VIP Business Plus: Dedicated technical onboarding & custom branding tools',
    ],
    ctaLabel: 'Compare Partner Plans',
    ctaUrl: 'https://eaziprints.com/pricing',
  },
];

const STALWART_DNS_RECORDS = [
  { type: 'A', host: 'mail', value: '<YOUR_VPS_PUBLIC_IP>', note: 'Points mail.eaziprints.com to your Stalwart VPS' },
  { type: 'MX', host: '@', value: '10 mail.eaziprints.com', note: 'Inbound mail routing for @eaziprints.com' },
  { type: 'TXT', host: '@', value: 'v=spf1 mx a:mail.eaziprints.com -all', note: 'SPF authorization for Stalwart server' },
  { type: 'TXT', host: '_dmarc', value: 'v=DMARC1; p=quarantine; rua=mailto:edwin@eaziprints.com', note: 'DMARC alignment & reports' },
  { type: 'TXT', host: 'default._domainkey', value: '<COPY_FROM_STALWART_ADMIN_DKIM>', note: '2048-bit DKIM signing key from Stalwart UI' },
  { type: 'SRV', host: '_jmap._tcp', value: '0 1 443 mail.eaziprints.com', note: 'Auto-discovery for JMAP clients' },
];

export function AdminMailCenter({
  shops,
  userEmail,
  getAdminHeaders,
  mailStatus,
  onRefreshMailStatus,
  onAnnouncementSynced,
}: AdminMailCenterProps) {
  const [subTab, setSubTab] = useState<MailSubTab>('updates');

  // === 1. SALES UPDATES BROADCAST STATE (sales@eaziprints.com) ===
  const [audience, setAudience] = useState<AudienceFilter>('verified');
  const [customEmailsInput, setCustomEmailsInput] = useState('');
  const [updateSubject, setUpdateSubject] = useState(UPDATE_PRESETS[0].subject);
  const [updateVersionTag, setUpdateVersionTag] = useState(UPDATE_PRESETS[0].versionTag);
  const [updateHeadline, setUpdateHeadline] = useState(UPDATE_PRESETS[0].headline);
  const [updateIntro, setUpdateIntro] = useState(UPDATE_PRESETS[0].intro);
  const [updateHighlightsText, setUpdateHighlightsText] = useState(UPDATE_PRESETS[0].highlights.join('\n'));
  const [updateCtaLabel, setUpdateCtaLabel] = useState(UPDATE_PRESETS[0].ctaLabel);
  const [updateCtaUrl, setUpdateCtaUrl] = useState(UPDATE_PRESETS[0].ctaUrl);
  const [syncInAppBanner, setSyncInAppBanner] = useState(true);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [campaigns, setCampaigns] = useState<any[]>([]);

  // === 2. MAILBOXES & INBOX STATE (sales@, info@, edwin@) ===
  const [activeMailbox, setActiveMailbox] = useState<MailboxKey>('sales');
  const [directTo, setDirectTo] = useState('');
  const [directSubject, setDirectSubject] = useState('');
  const [directHeadline, setDirectHeadline] = useState('');
  const [directMessage, setDirectMessage] = useState('');
  const [sendingDirect, setSendingDirect] = useState(false);
  const [inboxState, setInboxState] = useState<{
    loading: boolean;
    connected: boolean;
    note?: string;
    messages: Array<{ id: string; from: string; subject: string; preview: string; receivedAt: string; unread: boolean }>;
  }>({ loading: false, connected: false, messages: [] });

  // === 3. AUTOMATION & DIAGNOSTICS STATE ===
  const [testRecipient, setTestRecipient] = useState('edwin@eaziprints.com');
  const [testMailbox, setTestMailbox] = useState<MailboxKey>('sales');
  const [sendingTest, setSendingTest] = useState(false);
  const [savingTriggers, setSavingTriggers] = useState(false);

  // === 4. STALWART CONFIG STATE ===
  const [provider, setProvider] = useState<'auto' | 'stalwart' | 'gmail'>('auto');
  const [transportMode, setTransportMode] = useState<'auto' | 'smtp' | 'jmap'>('auto');
  const [stalwartHost, setStalwartHost] = useState('');
  const [stalwartPort, setStalwartPort] = useState('465');
  const [stalwartJmapUrl, setStalwartJmapUrl] = useState('');
  const [stalwartAdminUser, setStalwartAdminUser] = useState('admin');
  const [stalwartAdminPass, setStalwartAdminPass] = useState('');
  const [stalwartMasterUser, setStalwartMasterUser] = useState('');
  const [stalwartMasterPass, setStalwartMasterPass] = useState('');
  const [mailboxInputs, setMailboxInputs] = useState<
    Record<MailboxKey, { displayName: string; signature: string; password: string }>
  >({
    sales: { displayName: 'EaziPrints Sales', signature: '', password: '' },
    info: { displayName: 'EaziPrints Support', signature: '', password: '' },
    edwin: { displayName: 'Edwin · EaziPrints', signature: '', password: '' },
  });
  const [gmailUser, setGmailUser] = useState('');
  const [gmailAppPassword, setGmailAppPassword] = useState('');
  const [gmailRefreshToken, setGmailRefreshToken] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<any>(null);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionDetails, setProvisionDetails] = useState<Array<{ address: string; status: string }>>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    adminService.getMailCampaigns(20).then(setCampaigns).catch(() => {});
  }, []);

  useEffect(() => {
    if (!mailStatus) return;
    setProvider(mailStatus.provider || 'auto');
    setTransportMode(mailStatus.stalwartTransportMode || 'auto');
    setStalwartHost(mailStatus.stalwartHost || '');
    setStalwartPort(String(mailStatus.stalwartPort || 465));
    setStalwartJmapUrl(mailStatus.stalwartJmapUrl || '');
    setStalwartAdminUser(mailStatus.stalwartAdminUser || 'admin');
    setStalwartMasterUser(mailStatus.stalwartMasterUser || '');
    setGmailUser(mailStatus.user || 'eazi.prints1@gmail.com');

    if (Array.isArray(mailStatus.mailboxes)) {
      const next: any = { ...mailboxInputs };
      for (const mb of mailStatus.mailboxes) {
        if (mb.key === 'sales' || mb.key === 'info' || mb.key === 'edwin') {
          next[mb.key] = {
            displayName: mb.displayName || next[mb.key].displayName,
            signature: mb.signature || '',
            password: '',
          };
        }
      }
      setMailboxInputs(next);
    }
  }, [mailStatus]);

  const targetRecipients = useMemo(() => {
    if (audience === 'custom') {
      return customEmailsInput
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
        .map((email) => ({ email, name: 'EaziPrints Partner' }));
    }

    const filtered = shops.filter((s) => {
      if (!s.email || !s.email.includes('@')) return false;
      const plan = s.plan || s.subscription?.plan || 'free';
      if (audience === 'verified') return s.status === 'approved';
      if (audience === 'paid') return plan !== 'free';
      if (audience === 'free') return plan === 'free';
      return true;
    });

    const dedup = new Map<string, { email: string; name?: string }>();
    for (const s of filtered) {
      const clean = String(s.email).trim().toLowerCase();
      if (!dedup.has(clean)) {
        dedup.set(clean, { email: clean, name: s.name || s.upiName || 'Partner Print Shop' });
      }
    }
    return Array.from(dedup.values());
  }, [audience, customEmailsInput, shops]);

  const applyPreset = (preset: (typeof UPDATE_PRESETS)[number]) => {
    setUpdateSubject(preset.subject);
    setUpdateVersionTag(preset.versionTag);
    setUpdateHeadline(preset.headline);
    setUpdateIntro(preset.intro);
    setUpdateHighlightsText(preset.highlights.join('\n'));
    setUpdateCtaLabel(preset.ctaLabel);
    setUpdateCtaUrl(preset.ctaUrl);
    setPreviewHtml(null);
    toast.success(`Loaded "${preset.label}" template`);
  };

  const handlePreviewUpdate = async () => {
    setLoadingPreview(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/mail/preview-update', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          versionTag: updateVersionTag,
          headline: updateHeadline,
          intro: updateIntro,
          highlights: updateHighlightsText.split('\n').map((l) => l.trim()).filter(Boolean),
          ctaLabel: updateCtaLabel,
          ctaUrl: updateCtaUrl,
          recipientName: 'Sample Print Shop',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not render preview');
      setPreviewHtml(data.html);
    } catch (err: any) {
      toast.error(err?.message || 'Preview failed');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleSendSalesBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (targetRecipients.length === 0) {
      toast.error('No valid recipient emails found for this audience.');
      return;
    }
    if (!updateSubject.trim() || !updateHeadline.trim()) {
      toast.error('Subject and headline are required.');
      return;
    }

    setSendingBroadcast(true);
    const toastId = toast.loading(`Sending update via sales@eaziprints.com to ${targetRecipients.length} recipient(s)...`);
    try {
      const headers = await getAdminHeaders();
      const highlights = updateHighlightsText.split('\n').map((l) => l.trim()).filter(Boolean);
      const res = await fetch('/api/admin/mail/broadcast-update', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          recipients: targetRecipients,
          subject: updateSubject.trim(),
          versionTag: updateVersionTag.trim(),
          headline: updateHeadline.trim(),
          intro: updateIntro.trim(),
          highlights,
          ctaLabel: updateCtaLabel.trim(),
          ctaUrl: updateCtaUrl.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Broadcast failed');

      const campaignId = `cmp_${Date.now()}`;
      await adminService.saveMailCampaign({
        id: campaignId,
        mailbox: 'sales',
        subject: updateSubject.trim(),
        versionTag: updateVersionTag.trim(),
        headline: updateHeadline.trim(),
        audience,
        totalRecipients: data.total || targetRecipients.length,
        sentCount: data.sent || 0,
        simulatedCount: data.simulated || 0,
        failedCount: data.failed || 0,
        sentBy: userEmail,
        createdAt: Date.now(),
      });

      if (syncInAppBanner) {
        const bannerMsg = updateVersionTag.trim()
          ? `[${updateVersionTag.trim()}] ${updateHeadline.trim()} — ${updateIntro.split('\n')[0].slice(0, 140)}`
          : `${updateHeadline.trim()} — ${updateIntro.split('\n')[0].slice(0, 140)}`;
        await adminService.setAnnouncement({
          active: true,
          type: 'info',
          message: bannerMsg.slice(0, 300),
        });
        onAnnouncementSynced?.();
      }

      adminService.getMailCampaigns(20).then(setCampaigns).catch(() => {});
      await onRefreshMailStatus();

      if (data.sent > 0) {
        toast.success(`Delivered ${data.sent} live update email(s) via sales@eaziprints.com!`, { id: toastId });
      } else {
        toast.success(`Prepared ${data.simulated} queued email(s) (connect Stalwart server to deliver live).`, { id: toastId });
      }
    } catch (err: any) {
      toast.error(err?.message || 'Broadcast failed', { id: toastId });
    } finally {
      setSendingBroadcast(false);
    }
  };

  const loadInboxFor = async (mb: MailboxKey) => {
    setInboxState((prev) => ({ ...prev, loading: true }));
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/mail/inbox?mailbox=${encodeURIComponent(mb)}`, { headers });
      const data = await res.json();
      setInboxState({
        loading: false,
        connected: Boolean(data.connected),
        note: data.note,
        messages: Array.isArray(data.messages) ? data.messages : [],
      });
    } catch (err: any) {
      setInboxState({
        loading: false,
        connected: false,
        note: err?.message || 'Could not load inbox',
        messages: [],
      });
    }
  };

  useEffect(() => {
    if (subTab === 'mailboxes') {
      loadInboxFor(activeMailbox);
    }
  }, [subTab, activeMailbox]);

  const handleSendDirectMail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directTo.trim() || !directSubject.trim() || !directMessage.trim()) {
      toast.error('Recipient, subject, and message are required.');
      return;
    }
    setSendingDirect(true);
    const toastId = toast.loading(`Sending from ${activeMailbox}@eaziprints.com...`);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/mail/send-direct', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mailbox: activeMailbox,
          to: directTo.trim(),
          subject: directSubject.trim(),
          headline: directHeadline.trim() || directSubject.trim(),
          message: directMessage,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Send failed');
      toast.success(
        data.simulated
          ? `Queued from ${activeMailbox}@eaziprints.com (connect Stalwart for live delivery)`
          : `Sent live from ${activeMailbox}@eaziprints.com!`,
        { id: toastId }
      );
      setDirectTo('');
      setDirectSubject('');
      setDirectHeadline('');
      setDirectMessage('');
      onRefreshMailStatus();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send message', { id: toastId });
    } finally {
      setSendingDirect(false);
    }
  };

  const handleToggleTrigger = async (triggerKey: string, nextValue: boolean) => {
    setSavingTriggers(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/mail/save-credentials', {
        method: 'POST',
        headers,
        body: JSON.stringify({ triggers: { [triggerKey]: nextValue } }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not update trigger');
      await onRefreshMailStatus();
      toast.success('Automation rule updated');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update rule');
    } finally {
      setSavingTriggers(false);
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testRecipient.trim()) return;
    setSendingTest(true);
    const toastId = toast.loading(`Sending diagnostic test from ${testMailbox}@eaziprints.com...`);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/mail/send-test', {
        method: 'POST',
        headers,
        body: JSON.stringify({ toEmail: testRecipient.trim(), mailbox: testMailbox }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Test failed');
      toast.success(
        data.simulated
          ? 'Diagnostic email logged in server queue (configure Stalwart for live inbox delivery).'
          : `Live test delivered via ${data.transport || 'mail server'}!`,
        { id: toastId }
      );
      onRefreshMailStatus();
    } catch (err: any) {
      toast.error(err?.message || 'Test send error', { id: toastId });
    } finally {
      setSendingTest(false);
    }
  };

  const handleSaveStalwartConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    const toastId = toast.loading('Saving Stalwart & Mailbox configuration...');
    try {
      const headers = await getAdminHeaders();
      const payload: any = {
        provider,
        stalwartTransportMode: transportMode,
        stalwartHost: stalwartHost.trim(),
        stalwartPort: Number(stalwartPort) || 465,
        stalwartSecure: Number(stalwartPort) !== 587,
        stalwartJmapUrl: stalwartJmapUrl.trim(),
        stalwartAdminUser: stalwartAdminUser.trim() || 'admin',
        stalwartMasterUser: stalwartMasterUser.trim(),
        mailboxes: {
          sales: {
            displayName: mailboxInputs.sales.displayName,
            signature: mailboxInputs.sales.signature,
            ...(mailboxInputs.sales.password.trim() ? { password: mailboxInputs.sales.password.trim() } : {}),
          },
          info: {
            displayName: mailboxInputs.info.displayName,
            signature: mailboxInputs.info.signature,
            ...(mailboxInputs.info.password.trim() ? { password: mailboxInputs.info.password.trim() } : {}),
          },
          edwin: {
            displayName: mailboxInputs.edwin.displayName,
            signature: mailboxInputs.edwin.signature,
            ...(mailboxInputs.edwin.password.trim() ? { password: mailboxInputs.edwin.password.trim() } : {}),
          },
        },
        ...(gmailUser.trim() ? { user: gmailUser.trim() } : {}),
      };
      if (stalwartAdminPass.trim()) payload.stalwartAdminPass = stalwartAdminPass.trim();
      if (stalwartMasterPass.trim()) payload.stalwartMasterPass = stalwartMasterPass.trim();
      if (gmailAppPassword.trim()) payload.appPassword = gmailAppPassword.trim();
      if (gmailRefreshToken.trim()) payload.refreshToken = gmailRefreshToken.trim();

      const res = await fetch('/api/admin/mail/save-credentials', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not save config');

      setStalwartAdminPass('');
      setStalwartMasterPass('');
      setGmailAppPassword('');
      setGmailRefreshToken('');
      setMailboxInputs((prev) => ({
        sales: { ...prev.sales, password: '' },
        info: { ...prev.info, password: '' },
        edwin: { ...prev.edwin, password: '' },
      }));
      await onRefreshMailStatus();
      toast.success('Stalwart & EaziPrints mailbox configuration saved!', { id: toastId });
    } catch (err: any) {
      toast.error(err?.message || 'Save failed', { id: toastId });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestStalwartConnection = async () => {
    setTestingConn(true);
    setConnResult(null);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/mail/test-connection', { method: 'POST', headers });
      const data = await res.json();
      setConnResult(data);
      if (data.smtpOk || data.jmapOk) {
        toast.success('Stalwart Mail Server connection verified!');
      } else {
        toast.error('Could not verify live Stalwart connection yet.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Connection test error');
    } finally {
      setTestingConn(false);
    }
  };

  const handleProvisionStalwartMailboxes = async () => {
    setProvisioning(true);
    setProvisionDetails([]);
    const toastId = toast.loading('Provisioning sales@, info@, and edwin@ on Stalwart...');
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/mail/provision-stalwart', { method: 'POST', headers });
      const data = await res.json();
      if (Array.isArray(data.details)) setProvisionDetails(data.details);
      if (!res.ok || !data.success) throw new Error(data.error || 'Provisioning failed');
      toast.success('Stalwart principal provisioning complete!', { id: toastId });
      await onRefreshMailStatus();
    } catch (err: any) {
      toast.error(err?.message || 'Could not provision mailboxes', { id: toastId });
    } finally {
      setProvisioning(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success('Copied to clipboard');
      setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 2000);
    } catch {
      toast.error('Copy failed');
    }
  };

  const downloadDockerBundle = () => {
    const content = `# Stalwart Mail Server (stalwartlabs/stalwart) for EaziPrints
# 1. Put this in a folder as docker-compose.yml on your VPS
# 2. Run: docker compose up -d
# 3. Configure DNS records shown in Admin Panel -> Stalwart Setup
services:
  stalwart:
    image: stalwartlabs/stalwart:latest
    container_name: eaziprints-stalwart
    restart: unless-stopped
    ports:
      - "25:25"
      - "465:465"
      - "587:587"
      - "993:993"
      - "443:443"
      - "8080:8080"
    volumes:
      - ./stalwart-data:/opt/stalwart
    environment:
      - STALWART_HOSTNAME=mail.eaziprints.com
`;
    const blob = new Blob([content], { type: 'text/yaml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'stalwart-docker-compose.yml';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const engineLabel =
    mailStatus?.activeEngine === 'stalwart_smtp'
      ? 'Stalwart SMTP TLS Live'
      : mailStatus?.activeEngine === 'stalwart_jmap'
        ? 'Stalwart JMAP HTTPS Live'
        : mailStatus?.activeEngine === 'gmail'
          ? 'Gmail Fallback Active'
          : 'Diagnostic Queue Mode';

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
            <ShieldCheck className="w-4 h-4 text-indigo-600" />
            <span>Admin-Only Mail Infrastructure</span>
            <span aria-hidden="true">·</span>
            <span>Stalwart Mail Server (SMTP + JMAP)</span>
            <span aria-hidden="true">·</span>
            <span className={mailStatus?.isTransporterActive ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
              {engineLabel}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
            EaziPrints Official Mail &amp; Sales Updates Center
          </h2>
          <p className="text-xs text-slate-500">
            Active identities: <strong className="text-slate-700">sales@eaziprints.com</strong> ·{' '}
            <strong className="text-slate-700">info@eaziprints.com</strong> ·{' '}
            <strong className="text-slate-700">edwin@eaziprints.com</strong>
          </p>
        </div>

        {/* Sub-navigation */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl self-start lg:self-auto">
          {[
            { id: 'updates', label: 'Send App Updates (sales@)', icon: Megaphone },
            { id: 'mailboxes', label: '3 Mailboxes & Inbox', icon: Inbox },
            { id: 'automation', label: 'Auto-Triggers & Logs', icon: Zap },
            { id: 'stalwart', label: 'Stalwart Setup', icon: Server },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id as MailSubTab)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                  subTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SUB-TAB 1: SEND NEW APP UPDATES VIA sales@eaziprints.com */}
      {subTab === 'updates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSendSalesBroadcast}
            className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Broadcast App Update from sales@eaziprints.com
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Send release announcements, pricing promos, or connector updates to shop partners.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {UPDATE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">Target Shop Audience</label>
                <select
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as AudienceFilter)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium"
                >
                  <option value="verified">Verified Shops Only</option>
                  <option value="all">All Registered Shops</option>
                  <option value="paid">Paid Plan Shops (Starter / Business / Plus)</option>
                  <option value="free">Free Plan Shops (Upgrade Target)</option>
                  <option value="custom">Custom Email Recipients</option>
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  {targetRecipients.length} shop email(s) matched
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">Release Version / Label</label>
                <input
                  type="text"
                  value={updateVersionTag}
                  onChange={(e) => setUpdateVersionTag(e.target.value)}
                  placeholder="e.g. v4.5.4 or December Release"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            </div>

            {audience === 'custom' && (
              <div className="text-xs">
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Recipient Emails (comma or newline separated)
                </label>
                <textarea
                  rows={2}
                  value={customEmailsInput}
                  onChange={(e) => setCustomEmailsInput(e.target.value)}
                  placeholder="partner1@gmail.com, shop2@example.com"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                />
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email Subject Line</label>
                <input
                  type="text"
                  required
                  value={updateSubject}
                  onChange={(e) => setUpdateSubject(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email Headline</label>
                <input
                  type="text"
                  required
                  value={updateHeadline}
                  onChange={(e) => setUpdateHeadline(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Announcement Intro</label>
                <textarea
                  rows={3}
                  value={updateIntro}
                  onChange={(e) => setUpdateIntro(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Key Feature Highlights (one per line)
                </label>
                <textarea
                  rows={4}
                  value={updateHighlightsText}
                  onChange={(e) => setUpdateHighlightsText(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Button Text</label>
                  <input
                    type="text"
                    value={updateCtaLabel}
                    onChange={(e) => setUpdateCtaLabel(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Button Destination URL</label>
                  <input
                    type="url"
                    value={updateCtaUrl}
                    onChange={(e) => setUpdateCtaUrl(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncInAppBanner}
                  onChange={(e) => setSyncInAppBanner(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600"
                />
                <span className="text-xs font-medium text-slate-700">
                  Also publish this update as a live in-app banner across the app
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handlePreviewUpdate}
                disabled={loadingPreview}
                className="px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                {loadingPreview ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
                <span>Preview Email</span>
              </button>

              <button
                type="submit"
                disabled={sendingBroadcast || targetRecipients.length === 0}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-2 cursor-pointer"
              >
                {sendingBroadcast ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>
                  {sendingBroadcast
                    ? 'Sending Broadcast...'
                    : `Send via sales@eaziprints.com (${targetRecipients.length})`}
                </span>
              </button>
            </div>
          </form>

          {/* Right column: Live HTML Email Preview & Past Campaigns */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Rendered Email Preview</h3>
                <button
                  type="button"
                  onClick={handlePreviewUpdate}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                >
                  Refresh Preview
                </button>
              </div>
              {previewHtml ? (
                <iframe
                  title="Sales Update Email Preview"
                  sandbox=""
                  srcDoc={previewHtml}
                  className="w-full h-[420px] rounded-xl border border-slate-200 bg-slate-50"
                />
              ) : (
                <div className="h-[240px] rounded-xl border border-dashed border-slate-200 flex flex-col items-center justify-center text-center p-6 text-xs text-slate-500 gap-2">
                  <Mail className="w-6 h-6 text-slate-300" />
                  <p>Click <strong>Preview Email</strong> to inspect the exact HTML template sent by sales@eaziprints.com.</p>
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2.5">
                Recent Sales Update Campaigns
              </h3>
              {campaigns.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">No broadcasts recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {campaigns.slice(0, 8).map((c) => (
                    <div key={c.id} className="py-2.5 text-xs space-y-0.5">
                      <div className="font-semibold text-slate-900 truncate">{c.headline || c.subject}</div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                        <span>{new Date(c.createdAt).toLocaleString('en-IN')}</span>
                        <span aria-hidden="true">·</span>
                        <span>{c.sentCount} live / {c.simulatedCount} queued</span>
                        {c.versionTag && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{c.versionTag}</span>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: 3 DEDICATED MAILBOXES & LIVE JMAP INBOX */}
      {subTab === 'mailboxes' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(
              [
                {
                  key: 'sales',
                  email: 'sales@eaziprints.com',
                  title: 'Sales & Plan Billing',
                  desc: 'Plan purchases, renewals, app update broadcasts & B2B store orders',
                },
                {
                  key: 'info',
                  email: 'info@eaziprints.com',
                  title: 'Support & Onboarding',
                  desc: 'Shop verification approvals, rejections, onboarding & order confirmations',
                },
                {
                  key: 'edwin',
                  email: 'edwin@eaziprints.com',
                  title: 'Edwin · Founder Desk',
                  desc: 'Sunday UPI payout receipts, executive alerts & direct partner outreach',
                },
              ] as const
            ).map((mb) => {
              const statusMb = mailStatus?.mailboxes?.find((m: any) => m.key === mb.key);
              const isSelected = activeMailbox === mb.key;
              return (
                <button
                  key={mb.key}
                  type="button"
                  onClick={() => setActiveMailbox(mb.key)}
                  className={`text-left p-5 rounded-2xl border transition cursor-pointer space-y-1.5 ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={isSelected ? 'text-slate-300 font-semibold' : 'text-slate-500 font-semibold'}>
                      {mb.title}
                    </span>
                    <span
                      className={
                        statusMb?.smtpReady || statusMb?.jmapReady
                          ? isSelected
                            ? 'text-emerald-300 font-semibold'
                            : 'text-emerald-700 font-semibold'
                          : isSelected
                            ? 'text-amber-300'
                            : 'text-amber-700'
                      }
                    >
                      {statusMb?.smtpReady || statusMb?.jmapReady ? 'Ready' : 'Fallback / Queue'}
                    </span>
                  </div>
                  <div className="font-mono text-sm font-bold">{mb.email}</div>
                  <p className={`text-xs leading-relaxed ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}>
                    {mb.desc}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Compose from selected identity */}
            <form
              onSubmit={handleSendDirectMail}
              className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4 text-xs"
            >
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">
                  Compose from {activeMailbox}@eaziprints.com
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Sends a formatted EaziPrints email with reply-to set to {activeMailbox}@eaziprints.com.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">To</label>
                <input
                  type="email"
                  required
                  value={directTo}
                  onChange={(e) => setDirectTo(e.target.value)}
                  placeholder="partner@shop.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Subject</label>
                <input
                  type="text"
                  required
                  value={directSubject}
                  onChange={(e) => setDirectSubject(e.target.value)}
                  placeholder="Regarding your EaziPrints shop account"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Header Title (Optional)</label>
                <input
                  type="text"
                  value={directHeadline}
                  onChange={(e) => setDirectHeadline(e.target.value)}
                  placeholder="Defaults to subject"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Message</label>
                <textarea
                  required
                  rows={6}
                  value={directMessage}
                  onChange={(e) => setDirectMessage(e.target.value)}
                  placeholder="Write your professional message..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={sendingDirect}
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                {sendingDirect ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Send from {activeMailbox}@eaziprints.com</span>
              </button>
            </form>

            {/* Live Stalwart JMAP Inbox */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Inbox · {activeMailbox}@eaziprints.com
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Live Stalwart JMAP feed (read &amp; reply behind Admin Panel)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => loadInboxFor(activeMailbox)}
                  disabled={inboxState.loading}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${inboxState.loading ? 'animate-spin' : ''}`} />
                  <span>Sync Inbox</span>
                </button>
              </div>

              {inboxState.loading ? (
                <div className="py-12 flex items-center justify-center text-xs text-slate-500 gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Querying Stalwart JMAP...</span>
                </div>
              ) : !inboxState.connected ? (
                <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2.5">
                  <div className="font-semibold text-slate-800">Stalwart JMAP Inbox Not Connected Yet</div>
                  <p className="text-slate-600 leading-relaxed">
                    {inboxState.note || 'Enter your Stalwart Server URL & mailbox passwords in the Stalwart Setup tab to read inbound messages here.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubTab('stalwart')}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 text-white font-semibold text-xs cursor-pointer"
                  >
                    Open Stalwart Setup
                  </button>
                </div>
              ) : inboxState.messages.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  Inbox for {activeMailbox}@eaziprints.com is empty.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {inboxState.messages.map((msg) => (
                    <div key={msg.id} className="py-3 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900">
                          {msg.subject}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const emailMatch = msg.from.match(/<([^>]+)>/);
                            setDirectTo(emailMatch ? emailMatch[1] : msg.from);
                            setDirectSubject(msg.subject.startsWith('Re:') ? msg.subject : `Re: ${msg.subject}`);
                            toast('Reply pre-filled in composer');
                          }}
                          className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Reply className="w-3 h-3" />
                          <span>Reply</span>
                        </button>
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                        <span>{msg.from}</span>
                        {msg.receivedAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{new Date(msg.receivedAt).toLocaleString('en-IN')}</span>
                          </>
                        )}
                      </div>
                      {msg.preview && <p className="text-xs text-slate-600 line-clamp-2">{msg.preview}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: AUTO-SEND TRIGGERS & DELIVERY LOGS */}
      {subTab === 'automation' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Automated Lifecycle Rules</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Control which system events trigger automatic branded emails.
                </p>
              </div>
              <div className="divide-y divide-slate-100">
                {[
                  {
                    key: 'planPurchased',
                    title: 'Shop Plan Purchase & Upgrades',
                    sender: 'sales@eaziprints.com',
                    desc: 'Fires immediately on Razorpay checkout, webhook activation, free selection, or admin grant.',
                  },
                  {
                    key: 'planRenewed',
                    title: 'Autopay Monthly Renewals',
                    sender: 'sales@eaziprints.com',
                    desc: 'Fires automatically when Razorpay subscription.charged renews a partner plan.',
                  },
                  {
                    key: 'shopVerified',
                    title: 'Shop Verification Approved / Rejected',
                    sender: 'info@eaziprints.com',
                    desc: 'Sends partner welcome + QR/Connector guide when approved, or review note if rejected.',
                  },
                  {
                    key: 'settlementPaid',
                    title: 'Sunday UPI Payout Receipts',
                    sender: 'edwin@eaziprints.com',
                    desc: 'Sends itemized net payout confirmation when Admin marks shop orders settled.',
                  },
                  {
                    key: 'storeOrders',
                    title: 'B2B & Public Store Orders',
                    sender: 'sales@ / info@',
                    desc: 'Sends order confirmation on checkout.',
                  },
                  {
                    key: 'printOrders',
                    title: 'Paid Customer Print Jobs',
                    sender: 'info@eaziprints.com',
                    desc: 'Confirms paid print jobs with tracking link.',
                  },
                  {
                    key: 'adminAlerts',
                    title: 'Executive Copy to edwin@eaziprints.com',
                    sender: 'edwin@eaziprints.com',
                    desc: 'Automatically BCCs edwin@eaziprints.com on plan purchases, verifications, and payouts.',
                  },
                ].map((item) => {
                  const enabled = mailStatus?.triggers?.[item.key] !== false;
                  return (
                    <div key={item.key} className="py-3 flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-xs font-bold text-slate-900">{item.title}</div>
                        <div className="text-[11px] font-mono text-indigo-700">{item.sender}</div>
                        <p className="text-[11px] text-slate-500">{item.desc}</p>
                      </div>
                      <button
                        type="button"
                        disabled={savingTriggers}
                        onClick={() => handleToggleTrigger(item.key, !enabled)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition shrink-0 cursor-pointer ${
                          enabled
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                        }`}
                      >
                        {enabled ? 'Active' : 'Paused'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Diagnostic Test Sender */}
            <form onSubmit={handleSendTest} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900">Send Diagnostic Test Email</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={testMailbox}
                  onChange={(e) => setTestMailbox(e.target.value as MailboxKey)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono text-xs"
                >
                  <option value="sales">sales@</option>
                  <option value="info">info@</option>
                  <option value="edwin">edwin@</option>
                </select>
                <input
                  type="email"
                  required
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  placeholder="Recipient email"
                  className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={sendingTest}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                {sendingTest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Send Test Email</span>
              </button>
            </form>
          </div>

          {/* Mail Delivery Logs */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Mail Delivery Audit Log</h3>
                <p className="text-[11px] text-slate-500">Recent outbound emails across all 3 mailboxes</p>
              </div>
              <button
                type="button"
                onClick={onRefreshMailStatus}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>

            {!mailStatus?.recentLogs?.length ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No emails dispatched yet in this session.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                      <th className="py-2 pr-3">Time</th>
                      <th className="py-2 pr-3">From</th>
                      <th className="py-2 pr-3">To</th>
                      <th className="py-2 pr-3">Subject</th>
                      <th className="py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {mailStatus.recentLogs.map((log: any) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3 text-slate-500 whitespace-nowrap">
                          {new Date(log.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-800">{log.from}</td>
                        <td className="py-2.5 pr-3 text-slate-700 max-w-[150px] truncate">{log.to}</td>
                        <td className="py-2.5 pr-3 text-slate-900 max-w-[200px] truncate" title={log.subject}>
                          {log.subject}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <span
                            className={`text-[11px] font-bold ${
                              log.status === 'SENT'
                                ? 'text-emerald-700'
                                : log.status === 'FAILED'
                                  ? 'text-rose-600'
                                  : 'text-amber-700'
                            }`}
                          >
                            {log.status} · {log.transport}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: STALWART MAIL SERVER SETUP */}
      {subTab === 'stalwart' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveStalwartConfig}
            className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-5 text-xs"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Connect Stalwart Mail Server (stalwartlabs/stalwart)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Credentials are stored strictly on the server and never exposed outside the Admin Panel.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleTestStalwartConnection}
                  disabled={testingConn}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  {testingConn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                  <span>Test Connection</span>
                </button>
              </div>
            </div>

            {connResult && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1 text-xs">
                <div className="flex items-center gap-2">
                  {connResult.smtpOk ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-600" />
                  )}
                  <span>
                    <strong>SMTP:</strong> {connResult.smtpMessage}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {connResult.jmapOk ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-600" />
                  )}
                  <span>
                    <strong>JMAP HTTPS:</strong> {connResult.jmapMessage}
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mail Engine Mode</label>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="auto">Auto (Stalwart primary, Gmail fallback)</option>
                  <option value="stalwart">Stalwart Mail Server Only</option>
                  <option value="gmail">Gmail Fallback Only</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Stalwart Delivery Protocol</label>
                <select
                  value={transportMode}
                  onChange={(e) => setTransportMode(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="auto">Auto (SMTP TLS first, JMAP HTTPS backup)</option>
                  <option value="smtp">SMTP Submission (465 / 587)</option>
                  <option value="jmap">JMAP HTTPS API (Port 443)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Stalwart SMTP Hostname</label>
                <input
                  type="text"
                  value={stalwartHost}
                  onChange={(e) => setStalwartHost(e.target.value)}
                  placeholder="mail.eaziprints.com"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">SMTP Port</label>
                <select
                  value={stalwartPort}
                  onChange={(e) => setStalwartPort(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono"
                >
                  <option value="465">465 (Implicit TLS)</option>
                  <option value="587">587 (STARTTLS)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Stalwart HTTPS / JMAP Base URL (for Inbox Sync &amp; Principal Provisioning)
              </label>
              <input
                type="url"
                value={stalwartJmapUrl}
                onChange={(e) => setStalwartJmapUrl(e.target.value)}
                placeholder="https://mail.eaziprints.com"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Stalwart Admin User</label>
                <input
                  type="text"
                  value={stalwartAdminUser}
                  onChange={(e) => setStalwartAdminUser(e.target.value)}
                  placeholder="admin"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Stalwart Admin Password {mailStatus?.hasStalwartAdminPass && '(Saved)'}
                </label>
                <input
                  type="password"
                  value={stalwartAdminPass}
                  onChange={(e) => setStalwartAdminPass(e.target.value)}
                  placeholder={mailStatus?.hasStalwartAdminPass ? 'Leave blank to keep existing' : 'Admin password'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Shared Relay User (Optional)</label>
                <input
                  type="text"
                  value={stalwartMasterUser}
                  onChange={(e) => setStalwartMasterUser(e.target.value)}
                  placeholder="relay@eaziprints.com"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Shared Relay Password {mailStatus?.hasStalwartMasterPass && '(Saved)'}
                </label>
                <input
                  type="password"
                  value={stalwartMasterPass}
                  onChange={(e) => setStalwartMasterPass(e.target.value)}
                  placeholder={mailStatus?.hasStalwartMasterPass ? 'Leave blank to keep existing' : 'Optional shared secret'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                />
              </div>
            </div>

            {/* Individual 3-mailbox credentials */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-900">Mailbox Credentials &amp; Signatures</h4>
                <button
                  type="button"
                  onClick={handleProvisionStalwartMailboxes}
                  disabled={provisioning}
                  className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold text-[11px] flex items-center gap-1.5 cursor-pointer"
                >
                  {provisioning ? <Loader2 className="w-3 h-3 animate-spin" /> : <Globe className="w-3 h-3" />}
                  <span>Create Mailboxes via Stalwart API</span>
                </button>
              </div>

              {provisionDetails.length > 0 && (
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-[11px] space-y-1">
                  {provisionDetails.map((d) => (
                    <div key={d.address}>
                      <strong>{d.address}:</strong> {d.status}
                    </div>
                  ))}
                </div>
              )}

              {(['sales', 'info', 'edwin'] as MailboxKey[]).map((key) => {
                const statusMb = mailStatus?.mailboxes?.find((m: any) => m.key === key);
                const val = mailboxInputs[key];
                return (
                  <div key={key} className="p-3.5 rounded-xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-slate-900">{key}@eaziprints.com</span>
                      <span className="text-[11px] text-slate-500">
                        {statusMb?.hasPassword ? 'Password saved' : 'Uses shared relay or set password'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={val.displayName}
                        onChange={(e) =>
                          setMailboxInputs((prev) => ({
                            ...prev,
                            [key]: { ...prev[key], displayName: e.target.value },
                          }))
                        }
                        placeholder="Sender display name"
                        className="px-3 py-2 rounded-lg border border-slate-200"
                      />
                      <input
                        type="password"
                        value={val.password}
                        onChange={(e) =>
                          setMailboxInputs((prev) => ({
                            ...prev,
                            [key]: { ...prev[key], password: e.target.value },
                          }))
                        }
                        placeholder={statusMb?.hasPassword ? 'Leave blank to keep saved password' : `Password for ${key}@eaziprints.com`}
                        className="px-3 py-2 rounded-lg border border-slate-200"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Gmail Fallback Collapsible Section */}
            <details className="rounded-xl border border-slate-200 p-4 bg-slate-50">
              <summary className="font-semibold text-slate-800 cursor-pointer flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-600" />
                <span>Optional Gmail Fallback ({mailStatus?.user || 'eazi.prints1@gmail.com'})</span>
              </summary>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3">
                <input
                  type="email"
                  value={gmailUser}
                  onChange={(e) => setGmailUser(e.target.value)}
                  placeholder="Fallback Gmail address"
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white"
                />
                <input
                  type="password"
                  value={gmailAppPassword}
                  onChange={(e) => setGmailAppPassword(e.target.value)}
                  placeholder={mailStatus?.hasAppPassword ? 'App Password saved (blank to keep)' : 'Gmail 16-char App Password'}
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white"
                />
              </div>
            </details>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingConfig}
                className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer"
              >
                {savingConfig ? 'Saving...' : 'Save & Reload Mail Engine'}
              </button>
            </div>
          </form>

          {/* Right column: Self-Host Stalwart Deployment Guide & DNS Records */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Self-Host Stalwart on Your Server</h3>
                  <p className="text-[11px] text-slate-500">From github.com/stalwartlabs/stalwart</p>
                </div>
                <button
                  type="button"
                  onClick={downloadDockerBundle}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-[11px] flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Docker Compose</span>
                </button>
              </div>

              <div className="space-y-2 text-slate-600 leading-relaxed">
                <div><strong>Step 1:</strong> Run <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono">docker compose up -d</code> using the repo&rsquo;s <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono">stalwart/docker-compose.yml</code> on your Linux VPS.</div>
                <div><strong>Step 2:</strong> Add these DNS records on <strong>eaziprints.com</strong>:</div>
              </div>

              <div className="space-y-2">
                {STALWART_DNS_RECORDS.map((rec, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-slate-900">
                        {rec.type} · {rec.host}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(`dns_${idx}`, rec.value)}
                        className="text-indigo-600 hover:text-indigo-700 flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                      >
                        {copiedKey === `dns_${idx}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>Copy</span>
                      </button>
                    </div>
                    <div className="font-mono text-[11px] text-slate-800 break-all">{rec.value}</div>
                    <div className="text-[10px] text-slate-500">{rec.note}</div>
                  </div>
                ))}
              </div>

              <div className="text-[11px] text-slate-500 pt-1">
                Step 3: Enter <strong>mail.eaziprints.com</strong> above and click <strong>Create Mailboxes via Stalwart API</strong> to provision <span className="font-mono">sales@</span>, <span className="font-mono">info@</span>, and <span className="font-mono">edwin@eaziprints.com</span>.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
