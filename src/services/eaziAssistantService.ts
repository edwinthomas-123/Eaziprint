import { EaziPose } from '../components/eazi/EaziMascot';

export interface EaziQuickAction {
  id: string;
  label: string;
  path?: string;
  action?: string;
  icon?: string;
  requiresConfirmation?: boolean;
  confirmationMessage?: string;
}

export interface EaziMessage {
  id: string;
  sender: 'eazi' | 'user';
  text: string;
  timestamp: Date;
  pose?: EaziPose;
  quickActions?: EaziQuickAction[];
  redirectTo?: string;
  confirmation?: {
    action: string;
    message: string;
    confirmLabel: string;
    cancelLabel: string;
    payload?: any;
  };
}

export interface EaziContext {
  pathname: string;
  role: 'customer' | 'partner' | 'admin';
  isPartner: boolean;
  isAuthenticated?: boolean;
  userEmail?: string;
  displayName?: string;
}

export interface EaziResponseResult {
  text: string;
  pose: EaziPose;
  quickActions?: EaziQuickAction[];
  confirmation?: EaziMessage['confirmation'];
  redirectTo?: string;
}

export interface AppPage {
  id: string;
  title: string;
  path: string;
  keywords: string[];
  isPartnerOnly?: boolean;
  isAdminOnly?: boolean;
  description: string;
}

export const APP_PAGES: AppPage[] = [
  // Public Customer Pages
  {
    id: 'home',
    title: 'Document Upload & Home',
    path: '/',
    keywords: ['home', 'upload', 'print document', 'start print', 'print file', 'main page', 'index', 'xerox order', 'home page', 'upload page'],
    description: 'Upload your PDF or Word document and select a nearby print shop in Kerala for instant pickup.',
  },
  {
    id: 'tools',
    title: 'PDF & Image Tools',
    path: '/tools',
    keywords: ['tool', 'tools', 'pdf', 'compress', 'compressor', 'passport', 'id card', 'password', 'receipt', 'merge', 'utility', 'utilities', 'crop', 'image compressor'],
    description: 'Free client-side tools to compress PDFs, create passport photos, print smart IDs, remove passwords, and generate quick receipts.',
  },
  {
    id: 'track',
    title: 'Order Tracking',
    path: '/track',
    keywords: ['track', 'tracking', 'token', 'order status', 'check order', 'pickup token', 'where is my print', 'where is my order', 'status page'],
    description: 'Track the live progress of your print order using your 6-digit order token.',
  },
  {
    id: 'store',
    title: 'Supplies Store',
    path: '/store',
    keywords: ['store', 'supplies', 'paper', 'ink', 'copier', 'cartridge', 'thermal', 'thermal rolls', 'shop supplies', 'buy paper', 'buy ink', 'products', 'catalog', 'shopping'],
    description: 'Order 70/75 GSM A4 copier paper reams, original ink cartridges, and thermal billing rolls with doorstep Kerala delivery.',
  },
  {
    id: 'store-categories',
    title: 'Store Categories',
    path: '/store/categories',
    keywords: ['category', 'categories', 'browse store', 'product categories'],
    description: 'Browse print supplies by category: Paper, Inks & Toners, Thermal Rolls, and Accessories.',
  },
  {
    id: 'store-cart',
    title: 'Shopping Cart',
    path: '/store/cart',
    keywords: ['cart', 'basket', 'my cart', 'view cart', 'shopping cart'],
    description: 'Review the items in your shopping cart and calculate order totals.',
  },
  {
    id: 'store-checkout',
    title: 'Store Checkout',
    path: '/store/checkout',
    keywords: ['checkout', 'pay store', 'place order', 'buy now', 'order payment'],
    description: 'Enter your Kerala delivery address and pay via Safest Online Banking & UPI (Google Pay, PhonePe, Cards) or Cash on Delivery.',
  },
  {
    id: 'store-orders',
    title: 'My Store Orders',
    path: '/store/my-orders',
    keywords: ['my store orders', 'my orders', 'supply orders', 'past orders', 'order history', 'store purchases'],
    description: 'View status and tracking for your past supply store orders.',
  },
  {
    id: 'pricing',
    title: 'Partner Plans & Pricing',
    path: '/pricing',
    keywords: ['pricing', 'plans', 'partner plan', 'partner plans', 'subscription', 'upgrade', 'business plus', 'starter plan', 'membership', 'cost', 'fee', 'monthly plan', 'rates plan'],
    description: 'Compare EaziPrints partner tiers: Starter (Free) and Business Plus (Zero-Click Print Bridge & WhatsApp updates).',
  },
  {
    id: 'about',
    title: 'About Us',
    path: '/about',
    keywords: ['about', 'about us', 'who are you', 'company', 'story', 'mission'],
    description: 'Learn about EaziPrints, Kerala\'s premier decentralized print network connecting customers with local print shops.',
  },
  {
    id: 'contact',
    title: 'Contact Us',
    path: '/contact',
    keywords: ['contact', 'contact us', 'phone', 'email', 'support', 'help desk', 'reach us', 'address', 'customer care'],
    description: 'Get in touch with the EaziPrints support team via email or WhatsApp.',
  },
  {
    id: 'faq',
    title: 'Frequently Asked Questions',
    path: '/faq',
    keywords: ['faq', 'frequently asked questions', 'help center', 'questions', 'answers'],
    description: 'Answers to common questions about uploading documents, pickup tokens, and print shop setup.',
  },
  {
    id: 'terms',
    title: 'Terms & Conditions',
    path: '/terms',
    keywords: ['terms', 'conditions', 'terms of service', 'tos', 'legal'],
    description: 'The standard terms and conditions governing the use of the EaziPrints platform.',
  },
  {
    id: 'privacy',
    title: 'Privacy Policy',
    path: '/privacy',
    keywords: ['privacy', 'privacy policy', 'data security', 'confidentiality'],
    description: 'How EaziPrints safely stores and automatically purges customer documents after printing.',
  },
  {
    id: 'cookies',
    title: 'Cookie Policy',
    path: '/cookies',
    keywords: ['cookie', 'cookies', 'cookie policy'],
    description: 'Information regarding the cookies and local storage tokens used by EaziPrints.',
  },
  {
    id: 'aup',
    title: 'Acceptable Use Policy',
    path: '/aup',
    keywords: ['aup', 'acceptable use', 'content policy'],
    description: 'Guidelines on acceptable content and documents permitted for printing on the network.',
  },
  {
    id: 'disclaimer',
    title: 'Disclaimer',
    path: '/disclaimer',
    keywords: ['disclaimer', 'legal disclaimer'],
    description: 'Platform service disclaimer and limitations of liability.',
  },
  {
    id: 'profile',
    title: 'Account Profile',
    path: '/profile',
    keywords: ['profile', 'account', 'my account', 'user settings'],
    description: 'Manage your user account details and profile information.',
  },

  // Partner-Only Pages (Strictly gated!)
  {
    id: 'dashboard',
    title: 'Partner Shop Dashboard',
    path: '/dashboard',
    keywords: ['dashboard', 'partner dashboard', 'shop dashboard', 'incoming orders', 'print queue', 'manage orders', 'my shop', 'partner portal', 'shop portal'],
    isPartnerOnly: true,
    description: 'The central command center for print shop partners to view incoming orders and dispatch print jobs.',
  },
  {
    id: 'dashboard-setup',
    title: 'Shop Profile & GPS Setup',
    path: '/dashboard/setup',
    keywords: ['shop setup', 'shop settings', 'gps', 'location', 'operating hours', 'shop name', 'upi qr', 'banner', 'profile setup', 'setup shop'],
    isPartnerOnly: true,
    description: 'Configure your shop name, contact number, GPS pin, working hours, and shop UPI QR code.',
  },
  {
    id: 'dashboard-pricing',
    title: 'Shop Print Rates',
    path: '/dashboard/pricing',
    keywords: ['shop pricing', 'print rates', 'page rates', 'color rate', 'bw rate', 'pvc rate', 'pricing setup', 'rates setup', 'shop rates'],
    isPartnerOnly: true,
    description: 'Set your shop\'s custom per-page rates for B&W, Color, Double-Sided, and PVC card prints.',
  },
  {
    id: 'partner-store',
    title: 'Partner Wholesale Supplies',
    path: '/dashboard/partner-store',
    keywords: ['partner store', 'wholesale', 'b2b store', 'bulk paper', 'wholesale price', 'partner supplies', 'discounted paper', 'wholesale store'],
    isPartnerOnly: true,
    description: 'Exclusive wholesale bulk pricing on A4 paper boxes, bulk toners, and lamination pouches for verified partners.',
  },
  {
    id: 'vendor-dashboard',
    title: 'Vendor Dashboard',
    path: '/store/vendor',
    keywords: ['vendor', 'vendor dashboard', 'supplier'],
    isPartnerOnly: true,
    description: 'Dashboard for supply vendors to manage inventory dispatch and orders.',
  },
  {
    id: 'store-admin',
    title: 'Admin Store Management',
    path: '/store/admin',
    keywords: ['admin store', 'manage store', 'add product', 'catalog admin'],
    isAdminOnly: true,
    description: 'Master Admin control to add or edit supply products in the store catalog.',
  },
  {
    id: 'master-admin',
    title: 'Master Admin Panel',
    path: '/admin',
    keywords: ['admin', 'master admin', 'superadmin', 'verify shop', 'platform admin'],
    isAdminOnly: true,
    description: 'Administrative panel to verify and approve partner shops across Kerala.',
  },
];

// Memory of conversation topics for multi-turn understanding
let currentTopic: 'general' | 'printing' | 'store' | 'orders' | 'pricing' | 'account' | 'setup' = 'general';

/**
 * Finds the most relevant application page from the catalog based on the query.
 */
export function findMatchingAppPage(rawQuery: string): AppPage | null {
  const q = rawQuery.toLowerCase().trim();

  // 1. Direct path check
  for (const page of APP_PAGES) {
    if (q === page.path.toLowerCase()) return page;
  }

  // 2. Exact or substring keyword matching scored by length
  let bestMatch: AppPage | null = null;
  let highestScore = 0;

  for (const page of APP_PAGES) {
    let score = 0;
    for (const kw of page.keywords) {
      if (q === kw) {
        score = Math.max(score, kw.length * 2);
      } else if (q.includes(kw)) {
        score = Math.max(score, kw.length);
      }
    }
    if (score > highestScore) {
      highestScore = score;
      bestMatch = page;
    }
  }

  return highestScore > 0 ? bestMatch : null;
}

/**
 * Provides the contextual initial greeting based on the current page and user role.
 */
export function getContextualGreeting(context: EaziContext): {
  greeting: string;
  pose: EaziPose;
  quickActions: EaziQuickAction[];
} {
  const { pathname, role, isPartner, displayName } = context;
  const name = displayName ? ` ${displayName}` : '';

  // 1. Master Admin Page (Admin only)
  if (pathname.startsWith('/admin') && role === 'admin') {
    return {
      greeting: `Welcome to the Master Admin Panel,${name}! 🛡️ You can verify new partner shops, monitor platform volume, manage the global store catalog, and audit platform activity.`,
      pose: 'support',
      quickActions: [
        { id: 'admin-shops', label: 'Verify Partner Shops', path: '/admin' },
        { id: 'admin-store', label: 'Manage Supply Store', path: '/store/admin' },
        { id: 'admin-plans', label: 'Review Subscriptions', path: '/pricing' },
      ],
    };
  }

  // 2. Partner Shop Dashboard (Partner only)
  if (isPartner && (pathname.startsWith('/dashboard') || pathname.startsWith('/shop-setup'))) {
    if (pathname.includes('/setup')) {
      return {
        greeting: `Let's make sure your print shop profile looks attractive to nearby customers! 📍 You can configure your GPS location, UPI ID, operating hours, and banner.`,
        pose: 'guide',
        quickActions: [
          { id: 'setup-rates', label: 'Set Page Rates', path: '/dashboard/pricing' },
          { id: 'setup-printers', label: 'Configure Printers', path: '/dashboard' },
          { id: 'setup-store', label: 'Buy Wholesale Supplies', path: '/dashboard/partner-store' },
        ],
      };
    }

    if (pathname.includes('/pricing')) {
      return {
        greeting: `Here you can set your custom per-page print rates for Black & White, Color, Glossy Photo, and PVC ID cards! 💵`,
        pose: 'tip',
        quickActions: [
          { id: 'rates-dash', label: 'Back to Orders', path: '/dashboard' },
          { id: 'rates-plans', label: 'Subscription Plans', path: '/pricing' },
        ],
      };
    }

    return {
      greeting: `Hi${name}! 👋 Welcome to your Partner Control Hub. Here you can see incoming print orders in real-time, print jobs directly to Windows/Mac printers, and update order statuses.`,
      pose: 'printer',
      quickActions: [
        { id: 'dash-bridge', label: 'Zero-Click Print Bridge', action: 'open_print_bridge' },
        { id: 'dash-pricing', label: 'Update Shop Rates', path: '/dashboard/pricing' },
        { id: 'dash-setup', label: 'Shop Settings', path: '/dashboard/setup' },
        { id: 'dash-store', label: 'Wholesale Store', path: '/dashboard/partner-store' },
      ],
    };
  }

  // 3. EaziPrints Supplies Store
  if (pathname.startsWith('/store')) {
    if (pathname.includes('/cart')) {
      return {
        greeting: `Ready to order supplies? 🛒 Review your selected copier paper, ink bottles, and thermal rolls before checking out.`,
        pose: 'store',
        quickActions: [
          { id: 'cart-checkout', label: 'Proceed to Checkout', path: '/store/checkout' },
          { id: 'cart-more', label: 'Continue Shopping', path: '/store' },
        ],
      };
    }

    if (pathname.includes('/checkout')) {
      return {
        greeting: `Almost done! 📦 Verify your shipping address in Kerala and select your payment method (Safest Online Banking & UPI or Cash on Delivery).`,
        pose: 'order',
        quickActions: [
          { id: 'checkout-orders', label: 'View My Past Orders', path: '/store/my-orders' },
        ],
      };
    }

    return {
      greeting: `Welcome to the EaziPrints Supply Store! 📦 Looking for high-speed copier paper, ink cartridges, thermal billing rolls, or PVC ID blanks? I can guide you right to them.`,
      pose: 'store',
      quickActions: [
        { id: 'store-a4', label: 'A4 Copier Paper', path: '/store?category=Paper' },
        { id: 'store-ink', label: 'Inks & Toners', path: '/store?category=Ink' },
        { id: 'store-thermal', label: 'Thermal Rolls', path: '/store?category=Thermal' },
        { id: 'store-my-orders', label: 'My Store Orders', path: '/store/my-orders' },
      ],
    };
  }

  // 4. PDF Tools Page
  if (pathname.startsWith('/tools')) {
    return {
      greeting: `Need to prepare files before printing? 🛠️ Use our free PDF tools to compress large files, remove passwords, make passport photos, or build quick invoices!`,
      pose: 'tip',
      quickActions: [
        { id: 'tool-compress', label: 'Compress Image/PDF', action: 'tool_compress' },
        { id: 'tool-passport', label: 'Passport Photo Maker', action: 'tool_passport' },
        { id: 'tool-id', label: 'Smart ID Card Print', action: 'tool_id' },
        { id: 'tool-home', label: 'Back to Upload', path: '/' },
      ],
    };
  }

  // 5. Subscription / Pricing Page
  if (pathname.startsWith('/pricing') || pathname.startsWith('/subscription')) {
    return {
      greeting: `Explore EaziPrints Partner Plans! 🚀 Upgrade to Business Plus for automated zero-click printing, custom WhatsApp order updates, and priority customer listings.`,
      pose: 'welcome',
      quickActions: [
        { id: 'price-starter', label: 'Starter Plan (Free)', path: '/pricing' },
        { id: 'price-plus', label: 'Business Plus', path: '/pricing' },
        ...(isPartner
          ? [{ id: 'price-dash', label: 'Go to Dashboard', path: '/dashboard' }]
          : [{ id: 'price-tools', label: 'Free PDF Tools', path: '/tools' }]),
      ],
    };
  }

  // 6. Order Tracking
  if (pathname.startsWith('/track')) {
    return {
      greeting: `Tracking your print order in real-time! 🔎 When your shop finishes printing your files, you'll see a green "Ready for Pickup" badge right here.`,
      pose: 'order',
      quickActions: [
        { id: 'track-home', label: 'Upload Another Document', path: '/' },
        { id: 'track-store', label: 'Visit Supplies Store', path: '/store' },
        { id: 'track-tools', label: 'PDF Utilities', path: '/tools' },
      ],
    };
  }

  // 7. Default Homepage (Customer Upload Flow)
  return {
    greeting: `Hi! I'm Eazi, your EaziPrints virtual assistant. 👋 Need help uploading a document to print, finding a nearby print shop, or ordering supplies? Ask me anything or let me take you anywhere in the app!`,
    pose: 'welcome',
    quickActions: [
      { id: 'home-upload', label: 'How to Print Files', action: 'explain_upload' },
      { id: 'home-track', label: 'Track Order', path: '/track' },
      { id: 'home-store', label: 'Visit Store', path: '/store' },
      { id: 'home-tools', label: 'Free PDF Tools', path: '/tools' },
      ...(isPartner
        ? [{ id: 'home-partner', label: 'Go to Shop Dashboard', path: '/dashboard' }]
        : [{ id: 'home-pricing', label: 'Partner Plans', path: '/pricing' }]),
    ],
  };
}

/**
 * Intelligent rule-based conversation and redirection engine.
 */
export async function getEaziResponse(
  userQuery: string,
  context: EaziContext,
  history: EaziMessage[] = []
): Promise<EaziResponseResult> {
  const query = userQuery.toLowerCase().trim();

  // =========================================================================
  // 1. Direct Redirection & Navigation Handling
  // =========================================================================
  const isNavigationIntent =
    query.startsWith('go to') ||
    query.startsWith('take me to') ||
    query.startsWith('redirect to') ||
    query.startsWith('redirect me to') ||
    query.startsWith('open ') ||
    query.startsWith('navigate to') ||
    query.startsWith('load ') ||
    query.startsWith('show me ') ||
    query.includes('redirect') ||
    query.includes('navigate') ||
    query.includes('take me') ||
    query.startsWith('open');

  const matchedPage = findMatchingAppPage(query);

  // If the user is asking to navigate OR specifically named a known page
  if (matchedPage && (isNavigationIntent || query === matchedPage.id || query === matchedPage.title.toLowerCase())) {
    // A. Check Admin restriction
    if (matchedPage.isAdminOnly && context.role !== 'admin') {
      return {
        text: `🔒 **Admin Access Only**: The **${matchedPage.title}** is reserved exclusively for the EaziPrints Platform Administrator.`,
        pose: 'support',
        quickActions: [
          { id: 'act-home', label: 'Go to Home', path: '/' },
          { id: 'act-tools', label: 'Explore PDF Tools', path: '/tools' },
        ],
      };
    }

    // B. Check Partner restriction (STRICT GATE: Only for approved partners)
    if (matchedPage.isPartnerOnly && !context.isPartner) {
      return {
        text: `🔒 **Partner Shop Exclusive**: The **${matchedPage.title}** is exclusively available for verified EaziPrints print shop partners.\n\nIf you run a print shop or cyber café in Kerala, you can explore our **Partner Plans** or sign in to your verified partner account to unlock this page!`,
        pose: 'guide',
        quickActions: [
          { id: 'act-plans', label: 'View Partner Plans', path: '/pricing' },
          ...(!context.isAuthenticated
            ? [{ id: 'act-login', label: 'Shop Partner Login', action: 'trigger_login' }]
            : []),
          { id: 'act-home', label: 'Back to Home', path: '/' },
        ],
      };
    }

    // C. Authorized Navigation: Redirect immediately!
    return {
      text: `Taking you to **${matchedPage.title}** now! 🚀\n\n${matchedPage.description}`,
      pose: 'guide',
      redirectTo: matchedPage.path,
      quickActions: [
        { id: `nav-${matchedPage.id}`, label: `Open ${matchedPage.title}`, path: matchedPage.path },
      ],
    };
  }

  // =========================================================================
  // 2. Querying "what pages can you take me to?" or site directory
  // =========================================================================
  if (
    query.includes('what pages') ||
    query.includes('where can you take me') ||
    query.includes('list pages') ||
    query.includes('all pages') ||
    query.includes('sitemap') ||
    query.includes('menu')
  ) {
    if (context.isPartner) {
      return {
        text: `As a **Verified Partner**, you have complete access across the application! Tell me where you'd like to go, or tap an option below:\n\n• **Partner Hub**: Shop Dashboard, Print Rates, Shop GPS Setup, Wholesale Supplies\n• **Store**: Catalog, Categories, Cart, Past Orders\n• **Utilities**: PDF Tools, Order Tracking, Pricing Plans\n• **Info**: About Us, Contact, FAQ, Terms, Privacy Policy`,
        pose: 'guide',
        quickActions: [
          { id: 'p-dash', label: 'Shop Dashboard', path: '/dashboard' },
          { id: 'p-pricing', label: 'Shop Rates', path: '/dashboard/pricing' },
          { id: 'p-setup', label: 'Shop Settings', path: '/dashboard/setup' },
          { id: 'p-wholesale', label: 'Wholesale Store', path: '/dashboard/partner-store' },
          { id: 'p-tools', label: 'PDF Tools', path: '/tools' },
        ],
      };
    }

    return {
      text: `I can guide you to any public section of EaziPrints! Tell me where you want to go or tap below:\n\n• **Document Printing**: Upload & Home, Order Tracking\n• **Supplies Store**: Store Catalog, Cart, Past Orders\n• **Tools**: Free PDF & Image Utilities (compress, passport, ID)\n• **Partner Info**: Partner Plans & Pricing\n• **Help & Company**: About Us, Contact, FAQ, Terms, Privacy Policy`,
      pose: 'guide',
      quickActions: [
        { id: 'p-home', label: 'Upload Document', path: '/' },
        { id: 'p-tools', label: 'PDF Tools', path: '/tools' },
        { id: 'p-store', label: 'Supplies Store', path: '/store' },
        { id: 'p-track', label: 'Track Order', path: '/track' },
        { id: 'p-plans', label: 'Partner Plans', path: '/pricing' },
      ],
    };
  }

  // =========================================================================
  // 3. Backend AI API (if configured)
  // =========================================================================
  try {
    const aiResponse = await fetch('/api/eazi-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, context, history: history.slice(-6) }),
    });
    if (aiResponse.ok) {
      const data = await aiResponse.json();
      if (data && data.text) {
        // Enforce safety filter on AI response for non-partners
        let sanitizedActions = data.quickActions;
        if (!context.isPartner && Array.isArray(sanitizedActions)) {
          sanitizedActions = sanitizedActions.filter(
            (act: EaziQuickAction) =>
              !act.path ||
              (!act.path.startsWith('/dashboard') &&
                !act.path.startsWith('/shop-setup') &&
                !act.path.startsWith('/admin'))
          );
        }

        return {
          text: data.text,
          pose: data.pose || 'support',
          quickActions: sanitizedActions,
          confirmation: data.confirmation,
          redirectTo: context.isPartner ? data.redirectTo : undefined,
        };
      }
    }
  } catch (_) {
    // Fall back to rule-based engine
  }

  // =========================================================================
  // 4. Intelligent Topic & Intent Recognition
  // =========================================================================

  // Intent: Windows / Mac Printer Bridge & Zero-Click Printing
  if (
    query.includes('printer') ||
    query.includes('print bridge') ||
    query.includes('zero click') ||
    query.includes('canon') ||
    query.includes('epson') ||
    query.includes('hp') ||
    query.includes('spooler') ||
    (currentTopic === 'printing' && (query.includes('how') || query.includes('connect') || query.includes('download')))
  ) {
    currentTopic = 'printing';
    if (context.isPartner) {
      return {
        text: `Our **EaziPrints Print Bridge** connects physical Windows or macOS printers (Canon, Epson, HP, Brother) directly to your shop dashboard for zero-click auto-printing!\n\n1. Go to your **Shop Dashboard**.\n2. Click **Print Bridge** in the top action bar.\n3. Download the pre-configured ZIP for your OS and run the starter script.\n4. Incoming customer orders print automatically!`,
        pose: 'printer',
        quickActions: [
          { id: 'act-bridge', label: 'Open Print Bridge Setup', action: 'open_print_bridge' },
          { id: 'act-dash', label: 'Go to Shop Dashboard', path: '/dashboard' },
        ],
      };
    }

    return {
      text: `The **EaziPrints Print Bridge** is an automated desktop tool for verified partner print shops that connects Windows and Mac printers for zero-click auto printing.\n\nIf you run a print shop, you can learn more and unlock the Print Bridge through our **Business Plus Partner Plan**!`,
      pose: 'welcome',
      quickActions: [
        { id: 'act-plans', label: 'Learn About Business Plus', path: '/pricing' },
        { id: 'act-tools', label: 'Try Free PDF Tools', path: '/tools' },
      ],
    };
  }

  // Intent: Supplies / Store / Products
  if (
    query.includes('add product') ||
    query.includes('sell') ||
    query.includes('store') ||
    query.includes('paper') ||
    query.includes('ink') ||
    query.includes('thermal') ||
    (currentTopic === 'store' && (query.includes('price') || query.includes('buy') || query.includes('order')))
  ) {
    currentTopic = 'store';
    if (context.role === 'admin') {
      return {
        text: `As Master Admin, you can add new supplies, set wholesale prices, and manage inventory in the **Admin Store Management** section.`,
        pose: 'store',
        quickActions: [
          { id: 'act-store-admin', label: 'Add Store Product', path: '/store/admin' },
          { id: 'act-store-view', label: 'View Public Store', path: '/store' },
        ],
      };
    }

    if (context.isPartner) {
      return {
        text: `As a **Verified Partner**, you get access to discounted B2B wholesale rates on:\n\n• **Paper**: 70 GSM & 75 GSM A4 copier boxes (JK Copier, TNPL)\n• **Inks**: Original Epson, Canon, and HP bulk ink bottles\n• **Thermal**: POS billing rolls & lamination films\n\nDelivery is supported across Kerala with Cash on Delivery and online payments!`,
        pose: 'store',
        quickActions: [
          { id: 'act-wholesale', label: 'Open Wholesale Store', path: '/dashboard/partner-store' },
          { id: 'act-my-orders', label: 'View My Past Orders', path: '/store/my-orders' },
        ],
      };
    }

    return {
      text: `In the **EaziPrints Store**, you can order quality printing supplies delivered anywhere in Kerala:\n\n• **Paper**: 70 GSM & 75 GSM A4 copier reams\n• **Inks**: Original Epson, Canon, and HP ink bottles\n• **Thermal**: 2-inch & 3-inch billing rolls\n\nFast delivery across all Kerala districts with UPI and Cash on Delivery!`,
      pose: 'order',
      quickActions: [
        { id: 'act-store-home', label: 'Open Store Catalog', path: '/store' },
        { id: 'act-cart', label: 'View Shopping Cart', path: '/store/cart' },
      ],
    };
  }

  // Intent: Managing orders / Cancelling / Status
  if (
    query.includes('manage order') ||
    query.includes('cancel') ||
    query.includes('refund') ||
    query.includes('track') ||
    query.includes('status') ||
    (currentTopic === 'orders' && query.includes('how'))
  ) {
    currentTopic = 'orders';
    if (query.includes('cancel') && query.includes('order')) {
      if (context.isPartner) {
        return {
          text: `Are you sure you want to cancel an order? To safeguard transactions, cancellations must be confirmed manually.`,
          pose: 'error',
          confirmation: {
            action: 'cancel_order_prompt',
            message: 'Would you like to navigate to your order dashboard to select the order to cancel?',
            confirmLabel: 'Yes, Take Me to Orders',
            cancelLabel: 'Nevermind',
          },
        };
      }
      return {
        text: `To cancel a customer print order, please contact the print shop directly or check your pickup token on our **Order Tracking** page.`,
        pose: 'support',
        quickActions: [{ id: 'act-track', label: 'Track Order', path: '/track' }],
      };
    }

    if (context.isPartner) {
      return {
        text: `You can manage incoming customer print jobs in the **Partner Dashboard**:\n\n• **Pending**: Newly uploaded files.\n• **Printing**: Active jobs being dispatched to printer.\n• **Ready**: Customer is notified via token to pick up!\n• **Completed**: Customer has collected prints.`,
        pose: 'guide',
        quickActions: [
          { id: 'act-dash-orders', label: 'View Active Orders', path: '/dashboard' },
          { id: 'act-store-orders', label: 'View Store Supplies Orders', path: '/store/my-orders' },
        ],
      };
    }

    if (query.includes('refund')) {
      return {
        text: `**Refund Policy:**\n\n• **Taking Prints:** We do **not** provide refunds for print orders. If any problem occurs while printing, please **connect directly with the shop owner**.\n• **Store Orders:** Refunds **are provided in the EaziPrints Store** for eligible Store product orders.`,
        pose: 'support',
        quickActions: [
          { id: 'act-refund-policy', label: 'View Refund Policy', path: '/refund' },
          { id: 'act-contact-support', label: 'Contact Support', path: '/contact' },
        ],
      };
    }

    return {
      text: `You can track any active print order using your **6-digit Order Token**! Enter your token on our tracking page to view real-time status.`,
      pose: 'order',
      quickActions: [{ id: 'act-track', label: 'Track My Order', path: '/track' }],
    };
  }

  // Intent: Razorpay & Payments
  if (
    query.includes('razorpay') ||
    query.includes('payment') ||
    query.includes('upi') ||
    query.includes('qr') ||
    query.includes('money') ||
    query.includes('get paid')
  ) {
    currentTopic = 'pricing';
    if (context.isPartner) {
      return {
        text: `EaziPrints supports flexible, safest banking payments for your print business:\n\n1. **Customer Print Orders**: Customers pay you directly via cash or your custom **Shop UPI QR code** configured in Shop Settings.\n2. **Store Supplies**: Buy materials via Safest Online Banking (UPI, Cards) or Cash on Delivery.\n3. **Partner Subscriptions**: Activate Business Plus via Safest Banking Autopay!`,
        pose: 'payment',
        quickActions: [
          { id: 'act-qr', label: 'Setup My Shop UPI QR', path: '/dashboard/setup' },
          { id: 'act-plans', label: 'View Subscription Plans', path: '/pricing' },
        ],
      };
    }

    return {
      text: `EaziPrints allows safe, transparent payments:\n\n1. **Document Printing**: Pay at the local shop counter via cash or the shop's direct UPI QR code upon pickup.\n2. **Supplies Store**: Pay online via Safest Banking & UPI (GPay, PhonePe, Paytm, Cards) or select Cash on Delivery.`,
      pose: 'payment',
      quickActions: [
        { id: 'act-store', label: 'Browse Supplies Store', path: '/store' },
        { id: 'act-upload', label: 'Upload Document to Print', path: '/' },
      ],
    };
  }

  // Intent: Subscriptions & Partner Plans
  if (
    query.includes('subscription') ||
    query.includes('plan') ||
    query.includes('partner') ||
    query.includes('business plus') ||
    query.includes('cost') ||
    query.includes('free')
  ) {
    currentTopic = 'pricing';
    return {
      text: `EaziPrints offers two partner tiers for print shops:\n\n• **Starter Plan (Free)**: Unlimited customer uploads, manual print downloads, digital QR poster, and store access.\n• **Business Plus**: Automated zero-click Windows/Mac print bridge, automated WhatsApp customer notifications, and priority shop discovery!`,
      pose: 'welcome',
      quickActions: [
        { id: 'act-pricing-page', label: 'Compare Plans & Upgrade', path: '/pricing' },
        ...(context.isPartner ? [{ id: 'act-dash', label: 'Go to Dashboard', path: '/dashboard' }] : []),
      ],
    };
  }

  // Intent: Shop Profile & Settings (Strictly for partners!)
  if (
    query.includes('setting') ||
    query.includes('profile') ||
    query.includes('address') ||
    query.includes('location') ||
    query.includes('timing') ||
    query.includes('hours')
  ) {
    currentTopic = 'setup';
    if (context.isPartner) {
      return {
        text: `You can customize your print shop profile from **Shop Settings**:\n\n• Shop Name & Contact Number\n• Exact GPS Pin on the Map\n• Kerala District & Pincode\n• Working Hours (Open/Closed status)\n• Custom UPI QR Code for instant payments`,
        pose: 'guide',
        quickActions: [
          { id: 'act-setup', label: 'Open Shop Settings', path: '/dashboard/setup' },
          { id: 'act-rates', label: 'Update Print Rates', path: '/dashboard/pricing' },
        ],
      };
    }

    return {
      text: `Looking for nearby print shops? On our homepage, you can view operating hours, addresses, and GPS locations of print shops across Kerala!`,
      pose: 'guide',
      quickActions: [
        { id: 'act-home', label: 'Find Nearby Shops', path: '/' },
        { id: 'act-plans', label: 'Register as a Partner Shop', path: '/pricing' },
      ],
    };
  }

  // Intent: How to print / upload document
  if (
    query.includes('how to print') ||
    query.includes('upload') ||
    query.includes('document') ||
    query.includes('pdf') ||
    query.includes('xerox')
  ) {
    currentTopic = 'printing';
    return {
      text: `Printing with EaziPrints takes less than a minute! 🚀\n\n1. Select your document (PDF, Word, or Photo).\n2. Choose a nearby print shop in Kerala.\n3. Configure your print options (B&W or Color, Single or Double-sided, copies).\n4. Receive your unique **Pickup Token**.\n5. Walk into the shop and collect your freshly printed documents without waiting!`,
      pose: 'welcome',
      quickActions: [
        { id: 'act-home-upload', label: 'Start Printing Now', path: '/' },
        { id: 'act-tools', label: 'Free PDF Tools', path: '/tools' },
      ],
    };
  }

  // Intent: Human Support / Contact
  if (query.includes('support') || query.includes('contact') || query.includes('help') || query.includes('call')) {
    return {
      text: `Need extra assistance? I'm always right here! You can also reach our team via our official Contact page or email us at **eazi.prints1@gmail.com**.`,
      pose: 'support',
      quickActions: [
        { id: 'act-contact', label: 'Contact Us Page', path: '/contact' },
        { id: 'act-faq', label: 'Read FAQ', path: '/faq' },
      ],
    };
  }

  // Intent: Greeting / Welcome
  if (query.includes('hi') || query.includes('hello') || query.includes('hey') || query.includes('who are you')) {
    return {
      text: `Hello there! I'm **Eazi**, the official digital mascot and virtual assistant of EaziPrints. 👋\n\nI can answer questions, guide you through printing documents or buying supplies, and redirect you to any page in the app. What would you like to do today?`,
      pose: 'welcome',
      quickActions: [
        { id: 'act-tour', label: 'Show Platform Tour', action: 'show_onboarding' },
        { id: 'act-store', label: 'Browse Supplies Store', path: '/store' },
        { id: 'act-tools', label: 'Free PDF Tools', path: '/tools' },
        ...(context.isPartner
          ? [{ id: 'act-dash', label: 'Partner Dashboard', path: '/dashboard' }]
          : [{ id: 'act-plans', label: 'Partner Plans', path: '/pricing' }]),
      ],
    };
  }

  // General fallback response
  return {
    text: `I'm happy to help with that! You can ask me questions or ask me to redirect you to any page. Here are popular places you can visit:`,
    pose: 'guide',
    quickActions: [
      { id: 'act-upload', label: 'Upload & Print Files', path: '/' },
      { id: 'act-store', label: 'Buy Paper & Supplies', path: '/store' },
      { id: 'act-tools', label: 'PDF Utilities', path: '/tools' },
      ...(context.isPartner
        ? [{ id: 'act-dash', label: 'Partner Dashboard', path: '/dashboard' }]
        : [{ id: 'act-plans', label: 'Partner Plans', path: '/pricing' }]),
    ],
  };
}
