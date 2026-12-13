import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import fs from 'fs';
import path from 'path';

export interface MailConfig {
  user: string;
  clientId: string;
  clientSecret: string;
  projectId: string;
  refreshToken?: string;
  appPassword?: string;
}

export interface MailLogEntry {
  id: string;
  timestamp: number;
  to: string;
  subject: string;
  type: 'STORE_ORDER' | 'PARTNER_SUBSCRIPTION' | 'ADMIN_ALERT' | 'TEST';
  status: 'SENT' | 'SIMULATED' | 'FAILED';
  error?: string;
}

// Credentials config file path for runtime persistence
const CREDENTIALS_FILE = path.resolve(process.cwd(), 'mail-credentials.json');

// Default credentials provided by user
const DEFAULT_CONFIG: MailConfig = {
  user: process.env.GOOGLE_MAIL_USER || 'eazi.prints1@gmail.com',
  clientId: process.env.GOOGLE_MAIL_CLIENT_ID || '',
  clientSecret: process.env.GOOGLE_MAIL_CLIENT_SECRET || '',
  projectId: process.env.GOOGLE_MAIL_PROJECT_ID || '',
  refreshToken: process.env.GOOGLE_MAIL_REFRESH_TOKEN || '',
  appPassword: process.env.GOOGLE_MAIL_APP_PASSWORD || ''
};

// In-memory state
let currentConfig: MailConfig = loadConfig();
let transporter: Transporter | null = null;
const recentLogs: MailLogEntry[] = [];

function loadConfig(): MailConfig {
  try {
    if (fs.existsSync(CREDENTIALS_FILE)) {
      const data = JSON.parse(fs.readFileSync(CREDENTIALS_FILE, 'utf-8'));
      return { ...DEFAULT_CONFIG, ...data };
    }
  } catch (err) {
    console.warn('[MailService] Failed to read credentials file, using defaults:', err);
  }
  return { ...DEFAULT_CONFIG };
}

function saveConfig(updated: Partial<MailConfig>) {
  currentConfig = { ...currentConfig, ...updated };
  try {
    fs.writeFileSync(CREDENTIALS_FILE, JSON.stringify(currentConfig, null, 2), 'utf-8');
    console.log('[MailService] Saved updated mail credentials to mail-credentials.json');
  } catch (err) {
    console.error('[MailService] Failed to write mail credentials file:', err);
  }
  initTransporter();
}

/**
 * Initialize Nodemailer transport using OAuth2 or Google App Password
 */
export function initTransporter(): Transporter | null {
  try {
    // 1. Try OAuth2 with Refresh Token
    if (currentConfig.refreshToken && currentConfig.refreshToken.trim()) {
      transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          type: 'OAuth2',
          user: currentConfig.user,
          clientId: currentConfig.clientId,
          clientSecret: currentConfig.clientSecret,
          refreshToken: currentConfig.refreshToken.trim()
        }
      });
      console.log(`[MailService] Nodemailer initialized with Google OAuth2 for ${currentConfig.user}`);
      return transporter;
    }

    // 2. Try Gmail SMTP with App Password
    if (currentConfig.appPassword && currentConfig.appPassword.trim()) {
      transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: currentConfig.user,
          pass: currentConfig.appPassword.trim()
        }
      });
      console.log(`[MailService] Nodemailer initialized with Gmail App Password for ${currentConfig.user}`);
      return transporter;
    }

    console.log(`[MailService] Ready in diagnostic/queue mode for ${currentConfig.user}. Set GOOGLE_MAIL_REFRESH_TOKEN or GOOGLE_MAIL_APP_PASSWORD to enable live delivery.`);
    transporter = null;
    return null;
  } catch (err: any) {
    console.error('[MailService] Failed to initialize transporter:', err.message);
    transporter = null;
    return null;
  }
}

// Initial transporter setup
initTransporter();

/**
 * Send an email with automatic live delivery or queued simulation fallback
 */
export async function sendEmail(options: {
  to: string;
  bcc?: string;
  subject: string;
  html: string;
  text?: string;
  type: 'STORE_ORDER' | 'PARTNER_SUBSCRIPTION' | 'ADMIN_ALERT' | 'TEST';
}): Promise<{ success: boolean; simulated?: boolean; messageId?: string; error?: string }> {
  const logId = `mail_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const textBody = options.text || options.html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

  // If transporter is configured, attempt live sending
  if (transporter) {
    try {
      const info = await transporter.sendMail({
        from: `"EaziPrints Kerala" <${currentConfig.user}>`,
        to: options.to,
        bcc: options.bcc,
        subject: options.subject,
        html: options.html,
        text: textBody
      });

      recentLogs.unshift({
        id: logId,
        timestamp: Date.now(),
        to: options.to,
        subject: options.subject,
        type: options.type,
        status: 'SENT'
      });
      if (recentLogs.length > 50) recentLogs.pop();

      console.log(`[MailService] Sent live email to ${options.to}. Subject: "${options.subject}" (ID: ${info.messageId})`);
      return { success: true, messageId: info.messageId };
    } catch (sendErr: any) {
      console.error(`[MailService] Failed to send live email to ${options.to}:`, sendErr.message);

      recentLogs.unshift({
        id: logId,
        timestamp: Date.now(),
        to: options.to,
        subject: options.subject,
        type: options.type,
        status: 'FAILED',
        error: sendErr.message
      });
      if (recentLogs.length > 50) recentLogs.pop();

      // Return simulated success so order flow continues smoothly
      return { success: false, error: sendErr.message };
    }
  }

  // Diagnostic / Simulation mode when token is awaiting first OAuth authorization
  recentLogs.unshift({
    id: logId,
    timestamp: Date.now(),
    to: options.to,
    subject: options.subject,
    type: options.type,
    status: 'SIMULATED'
  });
  if (recentLogs.length > 50) recentLogs.pop();

  console.log(`\n======================================================`);
  console.log(`[MailService 📤 EMAIL SIMULATION / READY TO SEND]`);
  console.log(`From:    ${currentConfig.user}`);
  console.log(`To:      ${options.to}`);
  if (options.bcc) console.log(`Bcc:     ${options.bcc}`);
  console.log(`Subject: ${options.subject}`);
  console.log(`Type:    ${options.type}`);
  console.log(`Preview: ${textBody.slice(0, 180)}...`);
  console.log(`======================================================\n`);

  return { success: true, simulated: true };
}

/**
 * Send automated Public Store Order confirmation email
 */
export async function sendStoreOrderConfirmationEmail(order: any): Promise<boolean> {
  const customerEmail = order.customerEmail || order.deliveryAddress?.email;
  const adminEmail = currentConfig.user;

  const html = generateStoreOrderEmailHtml(order);
  const subject = `🎉 Order Confirmed #${order.orderNumber} - EaziPrints Kerala`;

  try {
    // 1. Send confirmation to customer if email is available
    if (customerEmail && customerEmail.includes('@')) {
      await sendEmail({
        to: customerEmail,
        bcc: adminEmail, // Admin automatically receives a copy
        subject,
        html,
        type: 'STORE_ORDER'
      });
    } else {
      // If customer has no email, send directly to admin
      await sendEmail({
        to: adminEmail,
        subject: `[Admin Alert] New Order #${order.orderNumber} Placed (₹${order.totalAmount})`,
        html,
        type: 'ADMIN_ALERT'
      });
    }

    return true;
  } catch (err: any) {
    console.error('[MailService] Error sending store order email:', err.message);
    return false;
  }
}

/**
 * Send automated Partner Subscription purchase welcome email
 */
export async function sendPartnerSubscriptionConfirmationEmail(params: {
  shop: any;
  planId: string;
  amount: number;
  isAutopay: boolean;
  transactionId?: string;
}): Promise<boolean> {
  const { shop, planId, amount, isAutopay, transactionId } = params;
  const partnerEmail = shop?.email || shop?.ownerEmail;
  const adminEmail = currentConfig.user;

  const html = generatePartnerSubscriptionEmailHtml({
    shop,
    planId,
    amount,
    isAutopay,
    transactionId
  });

  const planTitles: Record<string, string> = {
    free: 'Free Explorer',
    starter: 'Starter Partner (₹99)',
    business: 'Business Pro (₹499)',
    business_plus: 'Enterprise Business Plus'
  };
  const planName = planTitles[planId] || planId.toUpperCase();
  const subject = `🚀 Welcome to EaziPrints Partner Network! ${planName} Plan Activated`;

  try {
    if (partnerEmail && partnerEmail.includes('@')) {
      await sendEmail({
        to: partnerEmail,
        bcc: adminEmail,
        subject,
        html,
        type: 'PARTNER_SUBSCRIPTION'
      });
    } else {
      await sendEmail({
        to: adminEmail,
        subject: `[Admin Alert] Shop ${shop?.name || shop?.id} Subscribed to ${planName}`,
        html,
        type: 'ADMIN_ALERT'
      });
    }
    return true;
  } catch (err: any) {
    console.error('[MailService] Error sending partner subscription email:', err.message);
    return false;
  }
}

/**
 * Generate responsive, styled HTML email for Public Store Orders
 */
export function generateStoreOrderEmailHtml(order: any): string {
  const customerName = order.customerName || order.deliveryAddress?.contactName || 'Valued Customer';
  const orderNumber = order.orderNumber || order.id || 'EZP-ORD';
  const orderDate = new Date(order.createdAt || Date.now()).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const items = Array.isArray(order.items) ? order.items : [];
  const addr = order.deliveryAddress || {};

  // Build items rows HTML
  const itemsHtml = items.map((item: any, idx: number) => {
    const customData = item.customizationData || {};
    const customFiles = Array.isArray(item.customizationFiles) ? item.customizationFiles : [];

    // Format custom fields entered by the customer
    const specEntries = Object.entries(customData).filter(([k, v]) => {
      return v && typeof v === 'string' && !['quantity', 'notes'].includes(k);
    });

    const specsHtml = specEntries.length > 0
      ? `<div style="margin-top: 8px; padding: 8px 12px; background-color: #f8fafc; border-radius: 8px; font-size: 12px; border-left: 3px solid #6366f1;">
          <div style="font-weight: 700; color: #4338ca; margin-bottom: 4px; text-transform: uppercase; font-size: 10px; letter-spacing: 0.5px;">Custom Specifications:</div>
          ${specEntries.map(([k, v]) => `<div style="color: #334155; margin-bottom: 2px;"><strong style="color: #0f172a;">${formatKeyLabel(k)}:</strong> ${escapeHtml(String(v))}</div>`).join('')}
        </div>`
      : '';

    // Format attached files badge
    const filesHtml = customFiles.length > 0
      ? `<div style="margin-top: 6px; font-size: 11px; color: #0284c7; background-color: #f0f9ff; padding: 4px 8px; border-radius: 6px; display: inline-block;">
          📎 <strong>${customFiles.length} Artwork / Photo File(s) Attached</strong>: ${customFiles.map((f: any) => escapeHtml(f.originalName || f.fileName || 'File')).join(', ')}
        </div>`
      : '';

    // Options (finish, sides, etc.)
    const optionsHtml = item.selectedOptions && Object.keys(item.selectedOptions).length > 0
      ? `<div style="font-size: 11px; color: #64748b; margin-top: 2px;">
          Options: ${Object.entries(item.selectedOptions).map(([k, v]) => `${k}: ${v}`).join(' • ')}
        </div>`
      : '';

    return `
      <tr>
        <td style="padding: 14px 12px; border-bottom: 1px solid #e2e8f0; vertical-align: top;">
          <div style="font-weight: 700; color: #0f172a; font-size: 14px;">${escapeHtml(item.productTitle || item.title || 'Custom Print Product')}</div>
          ${optionsHtml}
          ${specsHtml}
          ${filesHtml}
        </td>
        <td style="padding: 14px 12px; border-bottom: 1px solid #e2e8f0; vertical-align: top; text-align: center; color: #334155; font-weight: 600; font-size: 13px;">
          ${item.quantity || 1}
        </td>
        <td style="padding: 14px 12px; border-bottom: 1px solid #e2e8f0; vertical-align: top; text-align: right; color: #0f172a; font-weight: 700; font-size: 13px;">
          ₹${((item.unitPrice || 0) * (item.quantity || 1)).toLocaleString('en-IN')}
        </td>
      </tr>
    `;
  }).join('');

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Order Confirmed #${orderNumber}</title>
    </head>
    <body style="margin: 0; padding: 0; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
      <div style="max-width: 640px; margin: 24px auto; background-color: #ffffff; border-radius: 18px; overflow: hidden; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.08); border: 1px solid #e2e8f0;">
        
        <!-- Header Banner -->
        <div style="background: linear-gradient(135deg, #4f46e5 0%, #3730a3 100%); padding: 32px 28px; text-align: center; color: #ffffff;">
          <div style="font-size: 26px; font-weight: 900; letter-spacing: -0.5px; margin-bottom: 4px;">
            EAZIPRINTS <span style="font-size: 14px; font-weight: 600; background: rgba(255,255,255,0.2); padding: 2px 8px; border-radius: 12px; margin-left: 6px;">KERALA</span>
          </div>
          <p style="margin: 0; font-size: 13px; opacity: 0.9; font-weight: 400;">Professional Print & Merchandise Delivery Across Kerala</p>
          
          <div style="margin-top: 20px; display: inline-block; background-color: #ffffff; color: #4338ca; padding: 8px 18px; border-radius: 30px; font-weight: 800; font-size: 13px; box-shadow: 0 2px 8px rgba(0,0,0,0.15);">
            ✓ ORDER RECEIVED & IN PRODUCTION QUEUE
          </div>
        </div>

        <!-- Greeting & Order Meta -->
        <div style="padding: 28px 28px 20px 28px;">
          <h2 style="margin: 0 0 10px 0; font-size: 18px; font-weight: 800; color: #0f172a;">
            Hello ${escapeHtml(customerName)},
          </h2>
          <p style="margin: 0 0 16px 0; font-size: 14px; line-height: 1.6; color: #475569;">
            Thank you for ordering with <strong>EaziPrints Kerala</strong>! We have successfully registered your print order. Our print technicians are verifying your specifications and artwork files.
          </p>

          <!-- Order Summary Card -->
          <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 18px; margin-bottom: 24px;">
            <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
              <tr>
                <td style="padding: 4px 0; color: #64748b; font-weight: 600;">Order Number:</td>
                <td style="padding: 4px 0; text-align: right; font-weight: 800; color: #4338ca; font-size: 13px;">#${orderNumber}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #64748b; font-weight: 600;">Date & Time:</td>
                <td style="padding: 4px 0; text-align: right; color: #1e293b; font-weight: 600;">${orderDate}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #64748b; font-weight: 600;">Payment Method:</td>
                <td style="padding: 4px 0; text-align: right; color: #1e293b; font-weight: 600;">${escapeHtml(order.paymentMethod || 'Online Payment')}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #64748b; font-weight: 600;">Status:</td>
                <td style="padding: 4px 0; text-align: right; color: #059669; font-weight: 700;">Pending Review & Fulfilment</td>
              </tr>
            </table>
          </div>

          <!-- Items Table -->
          <h3 style="margin: 0 0 12px 0; font-size: 14px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: #334155;">
            Order Items & Specifications
          </h3>
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
            <thead>
              <tr style="background-color: #f8fafc; text-align: left;">
                <th style="padding: 10px 12px; font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; border-bottom: 2px solid #e2e8f0;">Product Details</th>
                <th style="padding: 10px 12px; font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; text-align: center; border-bottom: 2px solid #e2e8f0;">Qty</th>
                <th style="padding: 10px 12px; font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; text-align: right; border-bottom: 2px solid #e2e8f0;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>

          <!-- Price Summary -->
          <div style="background-color: #f8fafc; border-radius: 12px; padding: 14px 18px; margin-bottom: 24px; border: 1px solid #e2e8f0;">
            <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
              <tr>
                <td style="padding: 4px 0; color: #64748b;">Subtotal:</td>
                <td style="padding: 4px 0; text-align: right; color: #1e293b; font-weight: 600;">₹${(order.subtotal || 0).toLocaleString('en-IN')}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #64748b;">Delivery Fee:</td>
                <td style="padding: 4px 0; text-align: right; color: #1e293b; font-weight: 600;">${order.deliveryCharges ? `₹${order.deliveryCharges}` : 'FREE'}</td>
              </tr>
              ${order.partnerDiscountTotal ? `
              <tr>
                <td style="padding: 4px 0; color: #059669;">Partner Wholesale Savings:</td>
                <td style="padding: 4px 0; text-align: right; color: #059669; font-weight: 700;">-₹${order.partnerDiscountTotal}</td>
              </tr>` : ''}
              <tr>
                <td style="padding: 10px 0 4px 0; font-size: 15px; font-weight: 800; color: #0f172a; border-top: 1px solid #cbd5e1;">Total Paid:</td>
                <td style="padding: 10px 0 4px 0; text-align: right; font-size: 18px; font-weight: 900; color: #4338ca; border-top: 1px solid #cbd5e1;">₹${(order.totalAmount || 0).toLocaleString('en-IN')}</td>
              </tr>
            </table>
          </div>

          <!-- Delivery Address -->
          <div style="background-color: #f8fafc; border-radius: 12px; padding: 14px 18px; margin-bottom: 24px; border: 1px solid #e2e8f0;">
            <div style="font-weight: 800; font-size: 12px; text-transform: uppercase; color: #475569; margin-bottom: 6px; letter-spacing: 0.5px;">
              📍 Kerala Delivery Address:
            </div>
            <div style="font-size: 13px; line-height: 1.5; color: #1e293b;">
              <strong>${escapeHtml(addr.contactName || customerName)}</strong><br>
              ${addr.shopName ? `<em>${escapeHtml(addr.shopName)}</em><br>` : ''}
              ${escapeHtml(addr.houseBuilding ? `${addr.houseBuilding}, ` : '')}${escapeHtml(addr.address || '')}<br>
              ${addr.locality ? `${escapeHtml(addr.locality)}, ` : ''}${addr.postOffice ? `PO: ${escapeHtml(addr.postOffice)}, ` : ''}${escapeHtml(addr.district || 'Ernakulam')}, ${escapeHtml(addr.state || 'Kerala')} - <strong>${escapeHtml(addr.pinCode || '')}</strong><br>
              📞 <strong>Phone:</strong> ${escapeHtml(addr.phone || 'N/A')}
            </div>
          </div>

          <!-- Need Help / Contact Banner -->
          <div style="background: linear-gradient(to right, #eff6ff, #f5f3ff); border: 1px solid #c7d2fe; border-radius: 12px; padding: 16px; text-align: center;">
            <p style="margin: 0 0 6px 0; font-size: 13px; font-weight: 700; color: #3730a3;">
              Questions about this order or design changes?
            </p>
            <p style="margin: 0; font-size: 12px; color: #4338ca;">
              Reach our customer care team anytime at <a href="mailto:eazi.prints1@gmail.com" style="color: #4338ca; font-weight: 700; text-decoration: underline;">eazi.prints1@gmail.com</a>
            </p>
          </div>
        </div>

        <!-- Footer -->
        <div style="background-color: #0f172a; padding: 20px 28px; text-align: center; color: #94a3b8; font-size: 11px;">
          <p style="margin: 0 0 4px 0; color: #e2e8f0; font-weight: 700;">EaziPrints Kerala Cloud Printing Platform</p>
          <p style="margin: 0 0 8px 0;">Automated print routing across 14 Kerala districts • Quality guaranteed</p>
          <p style="margin: 0; color: #64748b;">© ${new Date().getFullYear()} EaziPrints Technologies. All rights reserved.</p>
          <p style="margin: 8px 0 0 0; color: #64748b; font-size: 10px;">
            You are receiving this transactional email regarding your order. 
            <a href="https://eaziprints.in/privacy" style="color: #818cf8; text-decoration: underline;">Privacy Policy</a> &bull; 
            <a href="https://eaziprints.in/data-deletion" style="color: #f87171; text-decoration: underline;">Data Erasure</a> &bull; 
            <a href="mailto:eazi.prints1@gmail.com?subject=Unsubscribe%20Notification%20Preferences" style="color: #94a3b8; text-decoration: underline;">Unsubscribe / Manage Preferences</a>
          </p>
        </div>

      </div>
    </body>
    </html>
  `;
}

/**
 * Generate responsive, styled HTML email for Partner Subscription Welcome
 */
export function generatePartnerSubscriptionEmailHtml(params: {
  shop: any;
  planId: string;
  amount: number;
  isAutopay: boolean;
  transactionId?: string;
}): string {
  const { shop, planId, amount, isAutopay, transactionId } = params;
  const shopName = shop?.name || 'Partner Print Shop';
  const ownerName = shop?.ownerName || 'Print Shop Owner';

  const planTitles: Record<string, string> = {
    free: 'Free Explorer',
    starter: 'Starter Partner (₹99/mo)',
    business: 'Business Pro (₹499/mo)',
    business_plus: 'Enterprise Business Plus'
  };
  const planName = planTitles[planId] || planId.toUpperCase();

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Welcome to EaziPrints Partner Network</title>
    </head>
    <body style="margin: 0; padding: 0; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
      <div style="max-width: 640px; margin: 24px auto; background-color: #ffffff; border-radius: 18px; overflow: hidden; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.08); border: 1px solid #e2e8f0;">
        
        <!-- Header Banner -->
        <div style="background: linear-gradient(135deg, #1e1b4b 0%, #4338ca 100%); padding: 36px 28px; text-align: center; color: #ffffff;">
          <div style="font-size: 26px; font-weight: 900; letter-spacing: -0.5px; margin-bottom: 4px;">
            EAZIPRINTS <span style="font-size: 13px; font-weight: 700; background: #10b981; color: #ffffff; padding: 3px 10px; border-radius: 12px; margin-left: 6px;">PARTNER NETWORK</span>
          </div>
          <p style="margin: 0; font-size: 13px; opacity: 0.9;">Kerala's Premier Digital Print & Fulfilment Ecosystem</p>
          
          <div style="margin-top: 22px; display: inline-block; background-color: #ffffff; color: #3730a3; padding: 9px 20px; border-radius: 30px; font-weight: 800; font-size: 14px; box-shadow: 0 2px 10px rgba(0,0,0,0.2);">
            🚀 SUBSCRIPTION ACTIVATED: ${escapeHtml(planName.toUpperCase())}
          </div>
        </div>

        <!-- Greeting & Content -->
        <div style="padding: 30px 28px 24px 28px;">
          <h2 style="margin: 0 0 10px 0; font-size: 19px; font-weight: 800; color: #0f172a;">
            Welcome to the Network, ${escapeHtml(shopName)}!
          </h2>
          <p style="margin: 0 0 20px 0; font-size: 14px; line-height: 1.6; color: #475569;">
            Congratulations ${escapeHtml(ownerName)}! Your partner membership subscription has been verified and is now live. Your print shop is empowered with full cloud tools, automated billing, and Kerala print network order routing.
          </p>

          <!-- Subscription Summary Card -->
          <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px 20px; margin-bottom: 24px;">
            <div style="font-weight: 800; font-size: 12px; text-transform: uppercase; color: #475569; margin-bottom: 10px; letter-spacing: 0.5px;">
              Membership Details
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
              <tr>
                <td style="padding: 6px 0; color: #64748b; font-weight: 600;">Subscribed Plan:</td>
                <td style="padding: 6px 0; text-align: right; font-weight: 800; color: #4338ca; font-size: 14px;">${escapeHtml(planName)}</td>
              </tr>
              <tr>
                <td style="padding: 6px 0; color: #64748b; font-weight: 600;">Monthly Fee:</td>
                <td style="padding: 6px 0; text-align: right; color: #0f172a; font-weight: 700;">₹${amount.toLocaleString('en-IN')} / month</td>
              </tr>
              <tr>
                <td style="padding: 6px 0; color: #64748b; font-weight: 600;">Renewal & Autopay:</td>
                <td style="padding: 6px 0; text-align: right; color: #059669; font-weight: 700;">
                  ${isAutopay ? '✓ UPI Autopay / e-Mandate Active' : 'Manual Monthly Renewal'}
                </td>
              </tr>
              ${transactionId ? `
              <tr>
                <td style="padding: 6px 0; color: #64748b; font-weight: 600;">Transaction ID:</td>
                <td style="padding: 6px 0; text-align: right; color: #475569; font-family: monospace; font-size: 11px;">${escapeHtml(transactionId)}</td>
              </tr>` : ''}
              <tr>
                <td style="padding: 6px 0; color: #64748b; font-weight: 600;">Shop District:</td>
                <td style="padding: 6px 0; text-align: right; color: #0f172a; font-weight: 600;">${escapeHtml(shop?.district || 'Kerala')}</td>
              </tr>
            </table>
          </div>

          <!-- Unlocked Features -->
          <h3 style="margin: 0 0 14px 0; font-size: 14px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: #334155;">
            Unlocked Partner Capabilities
          </h3>
          <div style="margin-bottom: 24px; font-size: 13px; color: #334155; line-height: 1.8;">
            <div style="margin-bottom: 8px;">🎯 <strong>Kerala Public Store Routing:</strong> Receive verified customer print orders placed within your district directly to your dashboard.</div>
            <div style="margin-bottom: 8px;">📑 <strong>POS Invoicing & GST Bills:</strong> Instant computerized bill generation, thermal receipt printing, and WhatsApp invoice sharing.</div>
            <div style="margin-bottom: 8px;">📦 <strong>Wholesale Partner Store:</strong> Access exclusive partner rates on bulk card stocks, printable sublimation blanks, and materials.</div>
            <div style="margin-bottom: 8px;">📲 <strong>Customer Desk QR Code:</strong> Let walk-in customers scan your unique shop QR code to upload documents and photos directly to your queue.</div>
            <div>⚡ <strong>Priority Technical Support:</strong> Direct hotline to our engineering & fulfilment desk for uninterrupted operations.</div>
          </div>

          <!-- Support & Help -->
          <div style="background-color: #f1f5f9; border-radius: 12px; padding: 16px; text-align: center; margin-top: 10px;">
            <p style="margin: 0 0 4px 0; font-size: 13px; font-weight: 700; color: #0f172a;">
              Need help onboarding or setting up printer hardware?
            </p>
            <p style="margin: 0; font-size: 12px; color: #475569;">
              Contact our partner onboarding desk at <a href="mailto:eazi.prints1@gmail.com" style="color: #4338ca; font-weight: 700;">eazi.prints1@gmail.com</a>
            </p>
          </div>
        </div>

        <!-- Footer -->
        <div style="background-color: #0f172a; padding: 20px 28px; text-align: center; color: #94a3b8; font-size: 11px;">
          <p style="margin: 0 0 4px 0; color: #e2e8f0; font-weight: 700;">EaziPrints Kerala Partner Network</p>
          <p style="margin: 0 0 8px 0;">Empowering local print entrepreneurs across all 14 districts of Kerala</p>
          <p style="margin: 0; color: #64748b;">© ${new Date().getFullYear()} EaziPrints Technologies. All rights reserved.</p>
          <p style="margin: 8px 0 0 0; color: #64748b; font-size: 10px;">
            You are receiving this partner service email. 
            <a href="https://eaziprints.in/privacy" style="color: #818cf8; text-decoration: underline;">Privacy Policy</a> &bull; 
            <a href="https://eaziprints.in/data-deletion" style="color: #f87171; text-decoration: underline;">Data Erasure</a> &bull; 
            <a href="mailto:eazi.prints1@gmail.com?subject=Unsubscribe%20Partner%20Notifications" style="color: #94a3b8; text-decoration: underline;">Unsubscribe / Update Contact Preferences</a>
          </p>
        </div>

      </div>
    </body>
    </html>
  `;
}

/**
 * Diagnostic test email sender
 */
export async function sendTestEmail(toEmail: string): Promise<{ success: boolean; error?: string }> {
  const result = await sendEmail({
    to: toEmail,
    subject: `🧪 EaziPrints Automated Mail Diagnostics Test`,
    html: `
      <div style="font-family: sans-serif; padding: 24px; max-width: 500px; margin: auto; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="color: #4338ca; margin-top: 0;">✓ EaziPrints Mail Service Operational</h2>
        <p style="color: #334155; font-size: 14px; line-height: 1.5;">
          This test email confirms that your Google Mail credentials (<strong>${escapeHtml(currentConfig.user)}</strong>) are successfully configured with the EaziPrints application.
        </p>
        <div style="background: #f8fafc; padding: 12px; border-radius: 8px; font-size: 12px; color: #64748b; margin: 16px 0;">
          <div><strong>Timestamp:</strong> ${new Date().toISOString()}</div>
          <div><strong>Client ID:</strong> ${currentConfig.clientId.substring(0, 16)}...</div>
          <div><strong>Status:</strong> Active</div>
        </div>
        <p style="font-size: 12px; color: #94a3b8; margin-bottom: 0;">
          Automated notifications will now trigger upon Public Store purchases and Partner subscriptions.
        </p>
      </div>
    `,
    type: 'TEST'
  });

  return { success: result.success, error: result.error };
}

/**
 * Get current mail service configuration and diagnostic status
 */
export function getMailStatus() {
  return {
    user: currentConfig.user,
    clientId: currentConfig.clientId,
    projectId: currentConfig.projectId,
    hasRefreshToken: !!(currentConfig.refreshToken && currentConfig.refreshToken.trim()),
    hasAppPassword: !!(currentConfig.appPassword && currentConfig.appPassword.trim()),
    isTransporterActive: transporter !== null,
    recentLogs: recentLogs.slice(0, 20)
  };
}

/**
 * Save updated credentials
 */
export function updateMailCredentials(updates: Partial<MailConfig>) {
  saveConfig(updates);
  return getMailStatus();
}

/**
 * Exchange Google OAuth code for refresh token
 */
export async function exchangeOAuthCode(code: string, redirectUri: string) {
  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: currentConfig.clientId,
        client_secret: currentConfig.clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code'
      })
    });

    const data = await res.json();
    if (!res.ok || data.error) {
      throw new Error(data.error_description || data.error || 'Failed to exchange authorization code');
    }

    if (data.refresh_token) {
      saveConfig({ refreshToken: data.refresh_token });
      return { success: true, message: 'Google OAuth refresh token acquired and saved successfully!' };
    }

    return { success: true, message: 'Tokens acquired (no new refresh token returned, existing token preserved)' };
  } catch (err: any) {
    console.error('[MailService] OAuth exchange error:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Helper to escape HTML characters
 */
function escapeHtml(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Helper to format camelCase keys into human-readable labels
 */
function formatKeyLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}
