const fs = require('fs');
const path = require('path');

const config = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
const projectId = config.projectId;
const dbId = config.firestoreDatabaseId;
const apiKey = config.apiKey;

function encodeValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: val.toString() };
    return { doubleValue: val };
  }
  if (typeof val === 'boolean') return { booleanValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(encodeValue) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = encodeValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

async function writeDoc(collectionName, docId, data) {
  const fields = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) {
      fields[k] = encodeValue(v);
    }
  }
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/${collectionName}/${docId}?key=${apiKey}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields })
  });
  if (!res.ok) {
    const errText = await res.text();
    console.error(`Failed to write ${collectionName}/${docId}:`, errText);
  } else {
    console.log(`Saved ${collectionName}/${docId}`);
  }
}

async function deleteDoc(collectionName, docId) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/${collectionName}/${docId}?key=${apiKey}`;
  const res = await fetch(url, { method: 'DELETE' });
  console.log(`Deleted ${collectionName}/${docId}:`, res.status);
}

async function run() {
  console.log("Starting store catalog sync...");

  // 1. First, check existing products in Firestore and remove items that are ad-hoc uploaded image items
  const queryUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents:runQuery?key=${apiKey}`;
  const prodsRes = await fetch(queryUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'store_products' }] } })
  });
  const prodsData = await prodsRes.json();
  for (const p of prodsData) {
    if (p.document) {
      const docName = p.document.name.split('/').pop();
      const name = p.document.fields?.name?.stringValue || '';
      // Delete messy ad-hoc test items like "visiting card * 500" with uploaded image
      if (name.toLowerCase().includes('visiting card *') || docName.startsWith('custom_') || !docName.startsWith('pub-') && !docName.startsWith('sup-')) {
        console.log(`Cleaning up test product: ${docName} ("${name}")`);
        await deleteDoc('store_products', docName);
      }
    }
  }

  // 2. Load Seed Categories and Products
  // Public categories
  const publicCategories = [
    {
      id: 'cards-stationery',
      slug: 'cards-stationery',
      name: 'Visiting & Business Cards',
      description: 'Premium visiting cards, luxury business cards, letterheads, and corporate envelopes.',
      iconName: 'CreditCard',
      order: 1,
      active: true,
      storeTarget: 'PUBLIC_STORE'
    },
    {
      id: 'photos-portraits',
      slug: 'photos-portraits',
      name: 'Photos & Passport Studio',
      description: 'Official Indian & international passport photos, HD photo prints, and framed canvas portraits.',
      iconName: 'Camera',
      order: 2,
      active: true,
      storeTarget: 'PUBLIC_STORE'
    },
    {
      id: 'apparel-gifts',
      slug: 'apparel-gifts',
      name: 'Custom T-Shirts & Mugs',
      description: 'Personalized ceramic coffee mugs, magic mugs, company team t-shirts, and photo gifts.',
      iconName: 'Shirt',
      order: 3,
      active: true,
      storeTarget: 'PUBLIC_STORE'
    },
    {
      id: 'marketing-promotions',
      slug: 'marketing-promotions',
      name: 'Marketing & Banners',
      description: 'High-visibility roll-up standees, flex banners, promotional flyers, brochures, stickers, and labels.',
      iconName: 'Megaphone',
      order: 4,
      active: true,
      storeTarget: 'PUBLIC_STORE'
    },
    {
      id: 'hospitality-menus',
      slug: 'hospitality-menus',
      name: 'Restaurant Menus & Dining',
      description: 'Waterproof restaurant menus, laminated food cards, table mats, and cafe counter displays.',
      iconName: 'Utensils',
      order: 5,
      active: true,
      storeTarget: 'PUBLIC_STORE'
    },
    {
      id: 'invitations-events',
      slug: 'invitations-events',
      name: 'Invitations & Events',
      description: 'Traditional Kerala wedding invitations, birthday cards, certificates, and customized calendars.',
      iconName: 'Heart',
      order: 6,
      active: true,
      storeTarget: 'PUBLIC_STORE'
    },
    {
      id: 'id-pvc',
      slug: 'id-pvc',
      name: 'ID Cards & PVC Badges',
      description: 'Durable employee identity cards, student IDs, visitor badges, and printed satin lanyards.',
      iconName: 'UserCheck',
      order: 7,
      active: true,
      storeTarget: 'PUBLIC_STORE'
    },
    {
      id: 'books-catalogues',
      slug: 'books-catalogues',
      name: 'Booklets & Catalogues',
      description: 'Commercial product catalogues, school booklets, multi-page magazines, and spiral manuals.',
      iconName: 'BookOpen',
      order: 8,
      active: true,
      storeTarget: 'PUBLIC_STORE'
    }
  ];

  // Wholesale partner categories
  const partnerCategories = [
    { id: 'paper', slug: 'paper', name: 'Copier & Speciality Paper', order: 10, active: true, storeTarget: 'PARTNER_STORE' },
    { id: 'printer-supplies', slug: 'printer-supplies', name: 'Inks, Toners & Cartridges', order: 11, active: true, storeTarget: 'PARTNER_STORE' },
    { id: 'lamination', slug: 'lamination', name: 'Lamination Films & Rolls', order: 12, active: true, storeTarget: 'PARTNER_STORE' },
    { id: 'binding', slug: 'binding', name: 'Binding Supplies & Rings', order: 13, active: true, storeTarget: 'PARTNER_STORE' },
    { id: 'sublimation', slug: 'sublimation', name: 'Sublimation Blanks & Papers', order: 14, active: true, storeTarget: 'PARTNER_STORE' },
    { id: 't-shirt-printing', slug: 't-shirt-printing', name: 'Plain T-Shirts & Vinyls', order: 15, active: true, storeTarget: 'PARTNER_STORE' },
    { id: 'id-card-supplies', slug: 'id-card-supplies', name: 'ID Card Supplies & PVC Blanks', order: 16, active: true, storeTarget: 'PARTNER_STORE' },
    { id: 'photo-products', slug: 'photo-products', name: 'Photo Frames & Photo Paper', order: 17, active: true, storeTarget: 'PARTNER_STORE' },
    { id: 'stationery', slug: 'stationery', name: 'Office Stationery & Files', order: 18, active: true, storeTarget: 'PARTNER_STORE' },
    { id: 'packaging', slug: 'packaging', name: 'Packaging & Dispatch', order: 19, active: true, storeTarget: 'PARTNER_STORE' },
    { id: 'computer-accessories', slug: 'computer-accessories', name: 'Computer Accessories & Storage', order: 20, active: true, storeTarget: 'PARTNER_STORE' },
    { id: 'other-supplies', slug: 'other-supplies', name: 'Other Shop Essentials', order: 21, active: true, storeTarget: 'PARTNER_STORE' }
  ];

  for (const cat of [...publicCategories, ...partnerCategories]) {
    await writeDoc('store_categories', cat.id, cat);
  }

  // 3. Write all Public Products
  const publicProducts = [
    {
      id: 'pub-visiting-cards-standard',
      sku: 'PUB-VC-350G',
      name: 'Visiting Cards — 350 GSM Matte Lamination (Pack of 100)',
      description: 'Professional business cards printed on premium 350 GSM art card with silky matte thermal lamination on both sides. Crisp offset-grade quality delivered across Kerala.',
      categoryId: 'cards-stationery',
      categoryName: 'Visiting & Business Cards',
      images: [
        'https://images.unsplash.com/photo-1589070340819-218a02a76f64?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1559526324-4b87b5e36e44?auto=format&fit=crop&w=800&q=80'
      ],
      price: 349,
      publicPrice: 349,
      partnerPrice: 249,
      partnerDiscountType: 'fixed',
      partnerDiscountValue: 100,
      partnerPriceEnabled: true,
      visibility: 'PUBLIC_STORE',
      isPublicPrintable: true,
      unit: 'per 100 cards',
      moq: 1,
      stock: 500,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      featured: true,
      salesCount: 428,
      createdAt: 1704100000000
    },
    {
      id: 'pub-passport-photos-pack',
      sku: 'PUB-PASS-PHOTO',
      name: 'Official Passport Size Photos (Pack of 8)',
      description: 'Govt. compliant passport photos conforming to Indian Passport, Visa, Driving Licence, and KPSC specifications. Printed on true silver halide glossy photographic paper.',
      categoryId: 'photos-portraits',
      categoryName: 'Photos & Passport Studio',
      images: [
        'https://images.unsplash.com/photo-1544717305-2782549b5136?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=800&q=80'
      ],
      price: 99,
      publicPrice: 99,
      partnerPrice: 49,
      partnerDiscountType: 'fixed',
      partnerDiscountValue: 50,
      partnerPriceEnabled: true,
      visibility: 'PUBLIC_STORE',
      isPublicPrintable: true,
      unit: 'per pack (8 photos)',
      moq: 1,
      stock: 999,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      featured: true,
      salesCount: 650,
      createdAt: 1704100000000
    },
    {
      id: 'pub-4x6-hd-photo-prints',
      sku: 'PUB-PHOTO-4X6',
      name: '4x6 HD Glossy Photo Prints (Pack of 10 Prints)',
      description: 'Studio grade 4x6 inch photographic prints on 260 GSM high-gloss photo paper with UV protection and vibrant true-to-life colors.',
      categoryId: 'photos-portraits',
      categoryName: 'Photos & Passport Studio',
      images: [
        'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1526047932273-341f2a7631f9?auto=format&fit=crop&w=800&q=80'
      ],
      price: 149,
      publicPrice: 149,
      partnerPrice: 89,
      partnerDiscountType: 'fixed',
      partnerDiscountValue: 60,
      partnerPriceEnabled: true,
      visibility: 'PUBLIC_STORE',
      isPublicPrintable: true,
      unit: 'per pack (10 prints)',
      moq: 1,
      stock: 800,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      salesCount: 310,
      createdAt: 1704100000000
    },
    {
      id: 'pub-custom-roundneck-tshirt',
      sku: 'PUB-TSHIRT-CUSTOM',
      name: 'Custom Printed Round Neck T-Shirt (Bio-Washed Cotton)',
      description: 'Personalized 180 GSM 100% combed cotton t-shirt with high-definition digital vinyl or DTF chest & back print. Fade-resistant and comfortable for daily wear.',
      categoryId: 'apparel-gifts',
      categoryName: 'Custom T-Shirts & Mugs',
      images: [
        'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?auto=format&fit=crop&w=800&q=80'
      ],
      price: 399,
      publicPrice: 399,
      partnerPrice: 249,
      partnerDiscountType: 'fixed',
      partnerDiscountValue: 150,
      partnerPriceEnabled: true,
      visibility: 'PUBLIC_STORE',
      isPublicPrintable: true,
      unit: 'per piece',
      moq: 1,
      stock: 350,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      featured: true,
      salesCount: 280,
      createdAt: 1704100000000
    },
    {
      id: 'pub-custom-ceramic-photo-mug',
      sku: 'PUB-MUG-11OZ',
      name: 'Personalized Ceramic Photo Coffee Mug (11 oz White)',
      description: 'Glossy white ceramic coffee mug with edge-to-edge sublimation photo printing. Microwave & dishwasher safe with crystal-clear color reproduction.',
      categoryId: 'apparel-gifts',
      categoryName: 'Custom T-Shirts & Mugs',
      images: [
        'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1577937927133-66ef06acdf18?auto=format&fit=crop&w=800&q=80'
      ],
      price: 249,
      publicPrice: 249,
      partnerPrice: 149,
      partnerDiscountType: 'fixed',
      partnerDiscountValue: 100,
      partnerPriceEnabled: true,
      visibility: 'PUBLIC_STORE',
      isPublicPrintable: true,
      unit: 'per mug',
      moq: 1,
      stock: 450,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      featured: true,
      salesCount: 520,
      createdAt: 1704100000000
    },
    {
      id: 'pub-waterproof-restaurant-menu',
      sku: 'PUB-MENU-LAMINATED',
      name: 'Waterproof Laminated Restaurant Menu Cards (A4 Double-Sided)',
      description: 'Durable, spill-proof restaurant menus printed on 300 GSM art card with 250 micron heavy thermal lamination. Wipe-clean and long lasting for cafes and hotels.',
      categoryId: 'hospitality-menus',
      categoryName: 'Restaurant Menus & Dining',
      images: [
        'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80'
      ],
      price: 199,
      publicPrice: 199,
      partnerPrice: 129,
      partnerDiscountType: 'fixed',
      partnerDiscountValue: 70,
      partnerPriceEnabled: true,
      visibility: 'PUBLIC_STORE',
      isPublicPrintable: true,
      unit: 'per menu card',
      moq: 1,
      stock: 600,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      salesCount: 195,
      createdAt: 1704100000000
    },
    {
      id: 'pub-flex-banner-outdoor',
      sku: 'PUB-BANNER-FLEX',
      name: 'Outdoor Heavy-Duty Flex Banner (6ft x 3ft)',
      description: 'Weatherproof high-resolution digital flex banner with metal eyelets on corners. Perfect for store openings, event promotions, and outdoor marketing.',
      categoryId: 'marketing-promotions',
      categoryName: 'Marketing & Banners',
      images: [
        'https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=800&q=80'
      ],
      price: 360,
      publicPrice: 360,
      partnerPrice: 230,
      partnerDiscountType: 'fixed',
      partnerDiscountValue: 130,
      partnerPriceEnabled: true,
      visibility: 'PUBLIC_STORE',
      isPublicPrintable: true,
      unit: 'per banner (18 sq.ft)',
      moq: 1,
      stock: 200,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      salesCount: 160,
      createdAt: 1704100000000
    },
    {
      id: 'pub-pvc-employee-id-card',
      sku: 'PUB-ID-PVC-CARD',
      name: 'Custom PVC Employee Identity Card & Satin Lanyard',
      description: 'Credit-card thick CR80 PVC identity card printed in rich vibrant colors with a printed or plain satin neck lanyard and transparent badge holder.',
      categoryId: 'id-pvc',
      categoryName: 'ID Cards & PVC Badges',
      images: [
        'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=800&q=80'
      ],
      price: 149,
      publicPrice: 149,
      partnerPrice: 79,
      partnerDiscountType: 'fixed',
      partnerDiscountValue: 70,
      partnerPriceEnabled: true,
      visibility: 'PUBLIC_STORE',
      isPublicPrintable: true,
      unit: 'per card + lanyard',
      moq: 1,
      stock: 1000,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      salesCount: 410,
      createdAt: 1704100000000
    },
    {
      id: 'pub-kerala-wedding-invitations',
      sku: 'PUB-WEDDING-INVITE',
      name: 'Traditional Kerala Wedding Invitations (Pack of 100 Cards)',
      description: 'Elegant golden embossed multi-color wedding invitation cards on textured metallic cardstock with matching designer envelopes.',
      categoryId: 'invitations-events',
      categoryName: 'Invitations & Events',
      images: [
        'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=800&q=80'
      ],
      price: 1499,
      publicPrice: 1499,
      partnerPrice: 999,
      partnerDiscountType: 'fixed',
      partnerDiscountValue: 500,
      partnerPriceEnabled: true,
      visibility: 'PUBLIC_STORE',
      isPublicPrintable: true,
      unit: 'per pack (100 cards)',
      moq: 1,
      stock: 120,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      salesCount: 85,
      createdAt: 1704100000000
    },
    {
      id: 'pub-spiral-product-catalogue',
      sku: 'PUB-CATALOGUE-A4',
      name: 'Product Catalogues & Booklets (A4, 16 Pages, Pack of 25)',
      description: 'Full color commercial product booklets printed on 170 GSM gloss art paper with 300 GSM cover and premium spiral or saddle-stitch binding.',
      categoryId: 'books-catalogues',
      categoryName: 'Booklets & Catalogues',
      images: [
        'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&w=800&q=80'
      ],
      price: 1850,
      publicPrice: 1850,
      partnerPrice: 1250,
      partnerDiscountType: 'fixed',
      partnerDiscountValue: 600,
      partnerPriceEnabled: true,
      visibility: 'PUBLIC_STORE',
      isPublicPrintable: true,
      unit: 'per pack (25 booklets)',
      moq: 1,
      stock: 90,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      salesCount: 75,
      createdAt: 1704100000000
    }
  ];

  for (const prod of publicProducts) {
    await writeDoc('store_products', prod.id, prod);
  }

  // 4. Update Wholesale Partner Products in Firestore with PARTNER_STORE visibility and clear partner discounts
  const partnerProducts = [
    {
      id: 'sup-jk-copier-a4-75gsm',
      sku: 'RAW-PAP-JK75',
      name: 'JK Copier A4 Paper (75 GSM, Ream of 500 Sheets)',
      description: 'Wholesale A4 standard 75 GSM high-speed copier paper. Jam-free for Canon, HP, Epson, and Konica Minolta production machines.',
      categoryId: 'paper',
      categoryName: 'Copier & Speciality Paper',
      images: ['https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=800&q=80'],
      price: 380, // MRP
      publicPrice: 380,
      partnerPrice: 245, // Partner Discounted Price
      partnerPriceEnabled: true,
      partnerDiscountType: 'percentage',
      partnerDiscountValue: 35,
      visibility: 'PARTNER_STORE',
      isPartnerSupply: true,
      unit: 'per ream (500 sheets)',
      moq: 5,
      stock: 450,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      createdAt: 1704100000000
    },
    {
      id: 'sup-universal-cmyk-refill-ink',
      sku: 'RAW-INK-CMYK4',
      name: 'Universal CMYK Premium Refill Dye Ink (4 x 100ml Set)',
      description: 'High-purity anti-clogging dye ink set (Cyan, Magenta, Yellow, Black) for Epson EcoTank, Canon MegaTank, and Brother ink tanks.',
      categoryId: 'printer-supplies',
      categoryName: 'Inks, Toners & Cartridges',
      images: ['https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=800&q=80'],
      price: 650,
      publicPrice: 650,
      partnerPrice: 390,
      partnerPriceEnabled: true,
      partnerDiscountType: 'percentage',
      partnerDiscountValue: 40,
      visibility: 'PARTNER_STORE',
      isPartnerSupply: true,
      unit: 'per 4-color set',
      moq: 2,
      stock: 280,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      createdAt: 1704100000000
    },
    {
      id: 'sup-hp-88a-toner-cartridge',
      sku: 'RAW-TONER-88A',
      name: 'HP Compatible 88A / Canon 328 Black Laser Toner Cartridge',
      description: 'Premium grade OPC drum laser toner cartridge delivering up to 1,800 dark, crisp copies. Compatible with HP LaserJet 1007, 1008, M1136, Canon LBP 2900.',
      categoryId: 'printer-supplies',
      categoryName: 'Inks, Toners & Cartridges',
      images: ['https://images.unsplash.com/photo-1612815154858-60aa4c59eaa6?auto=format&fit=crop&w=800&q=80'],
      price: 850,
      publicPrice: 850,
      partnerPrice: 420,
      partnerPriceEnabled: true,
      partnerDiscountType: 'percentage',
      partnerDiscountValue: 50,
      visibility: 'PARTNER_STORE',
      isPartnerSupply: true,
      unit: 'per cartridge',
      moq: 2,
      stock: 190,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      createdAt: 1704100000000
    },
    {
      id: 'sup-a4-gloss-lamination-pouches',
      sku: 'RAW-LAM-A4-125M',
      name: 'A4 High Gloss Thermal Laminating Pouches (125 Micron, Box of 100)',
      description: 'Crystal-clear 125 micron hot thermal laminating film sheets. Bubble-free adhesive bond for certificates, menus, and ID cards.',
      categoryId: 'lamination',
      categoryName: 'Lamination Films & Rolls',
      images: ['https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=800&q=80'],
      price: 450,
      publicPrice: 450,
      partnerPrice: 280,
      partnerPriceEnabled: true,
      partnerDiscountType: 'percentage',
      partnerDiscountValue: 38,
      visibility: 'PARTNER_STORE',
      isPartnerSupply: true,
      unit: 'per box (100 pouches)',
      moq: 2,
      stock: 350,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      createdAt: 1704100000000
    },
    {
      id: 'sup-blank-cr80-pvc-cards',
      sku: 'RAW-PVC-CR80',
      name: 'Blank CR80 Plain White PVC Cards (Box of 250 Cards)',
      description: 'Standard 30 mil (0.76mm) ISO compliant blank white plastic cards. Compatible with Evolis, Zebra, Magicard, and Fargo card printers.',
      categoryId: 'id-card-supplies',
      categoryName: 'ID Card Supplies & PVC Blanks',
      images: ['https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=800&q=80'],
      price: 1100,
      publicPrice: 1100,
      partnerPrice: 650,
      partnerPriceEnabled: true,
      partnerDiscountType: 'percentage',
      partnerDiscountValue: 41,
      visibility: 'PARTNER_STORE',
      isPartnerSupply: true,
      unit: 'per box (250 cards)',
      moq: 1,
      stock: 220,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      createdAt: 1704100000000
    },
    {
      id: 'sup-11oz-sublimation-mugs-carton',
      sku: 'RAW-SUB-MUG36',
      name: '11oz Premium White Ceramic Sublimation Blank Mugs (Carton of 36)',
      description: 'High-density polymer double-coated sublimation ceramic mugs. Scratch-proof gloss coating for sharp, vibrant photo heat transfer.',
      categoryId: 'sublimation',
      categoryName: 'Sublimation Blanks & Papers',
      images: ['https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80'],
      price: 2400,
      publicPrice: 2400,
      partnerPrice: 1440, // ₹40/mug
      partnerPriceEnabled: true,
      partnerDiscountType: 'percentage',
      partnerDiscountValue: 40,
      visibility: 'PARTNER_STORE',
      isPartnerSupply: true,
      unit: 'per carton (36 mugs)',
      moq: 1,
      stock: 140,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      createdAt: 1704100000000
    },
    {
      id: 'sup-plastic-spiral-binding-coils',
      sku: 'RAW-BIND-SPIRAL12',
      name: 'Plastic Spiral Binding Coils 12mm Black (Box of 100 Pieces)',
      description: 'Durable flexible 12mm spiral coils holding up to 80 sheets. Ideal for school project files, college manuals, and office documentation.',
      categoryId: 'binding',
      categoryName: 'Binding Supplies & Rings',
      images: ['https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&w=800&q=80'],
      price: 350,
      publicPrice: 350,
      partnerPrice: 210,
      partnerPriceEnabled: true,
      partnerDiscountType: 'percentage',
      partnerDiscountValue: 40,
      visibility: 'PARTNER_STORE',
      isPartnerSupply: true,
      unit: 'per box (100 coils)',
      moq: 2,
      stock: 300,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      createdAt: 1704100000000
    },
    {
      id: 'sup-plain-bio-cotton-tshirts-pack',
      sku: 'RAW-TSHIRT-PACK10',
      name: 'Plain 180 GSM Bio-Washed Cotton T-Shirts (Pack of 10, Assorted Sizes)',
      description: 'Export quality 100% combed cotton blank t-shirts ready for screen printing, DTF, or vinyl transfer. Pre-shrunk with lycra ribbed neck.',
      categoryId: 't-shirt-printing',
      categoryName: 'Plain T-Shirts & Vinyls',
      images: ['https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=800&q=80'],
      price: 1990,
      publicPrice: 1990,
      partnerPrice: 1190, // ₹119/tshirt
      partnerPriceEnabled: true,
      partnerDiscountType: 'percentage',
      partnerDiscountValue: 40,
      visibility: 'PARTNER_STORE',
      isPartnerSupply: true,
      unit: 'per pack (10 shirts)',
      moq: 1,
      stock: 180,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      createdAt: 1704100000000
    },
    {
      id: 'sup-tamper-evident-courier-bags',
      sku: 'RAW-PKG-BAGS100',
      name: 'Tamper-Evident Courier Security Bags 10x14" (Pack of 100 Bags)',
      description: 'Heavy duty 60-micron POD jacket courier dispatch envelopes with strong hot-melt peel-and-seal adhesive for safe print job dispatch.',
      categoryId: 'packaging',
      categoryName: 'Packaging & Dispatch',
      images: ['https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=800&q=80'],
      price: 490,
      publicPrice: 490,
      partnerPrice: 290,
      partnerPriceEnabled: true,
      partnerDiscountType: 'percentage',
      partnerDiscountValue: 41,
      visibility: 'PARTNER_STORE',
      isPartnerSupply: true,
      unit: 'per pack (100 bags)',
      moq: 2,
      stock: 400,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      createdAt: 1704100000000
    },
    {
      id: 'sup-high-gloss-4r-photo-paper',
      sku: 'RAW-PHOTO-4R100',
      name: 'High Gloss 4R Photo Paper 230 GSM (Pack of 100 Sheets)',
      description: 'Cast-coated water-resistant photo sheets (102 x 152 mm) giving laboratory-grade contrast and instant drying for inkjet photo printers.',
      categoryId: 'photo-products',
      categoryName: 'Photo Frames & Photo Paper',
      images: ['https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=800&q=80'],
      price: 250,
      publicPrice: 250,
      partnerPrice: 150,
      partnerPriceEnabled: true,
      partnerDiscountType: 'percentage',
      partnerDiscountValue: 40,
      visibility: 'PARTNER_STORE',
      isPartnerSupply: true,
      unit: 'per pack (100 sheets)',
      moq: 2,
      stock: 320,
      inStock: true,
      supplierId: 'supplier-apex',
      supplierName: 'Apex Print Solutions & Paper Mills',
      active: true,
      createdAt: 1704100000000
    }
  ];

  for (const prod of partnerProducts) {
    await writeDoc('store_products', prod.id, prod);
  }

  console.log("Successfully synced store catalog to Firestore!");
}

run().catch(err => console.error("Sync error:", err));
