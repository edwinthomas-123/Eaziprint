export interface ProductImagePreset {
  id: string;
  name: string;
  category: string;
  url: string;
  thumbnail: string;
  description: string;
}

export const PRINT_PRODUCT_IMAGE_PRESETS: ProductImagePreset[] = [
  {
    id: 'visiting-cards',
    name: 'Visiting & Business Cards',
    category: 'cards-stationery',
    url: 'https://images.unsplash.com/photo-1589070340819-218a02a76f64?auto=format&fit=crop&w=800&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1589070340819-218a02a76f64?auto=format&fit=crop&w=200&q=80',
    description: 'Crisp 350 GSM matte/gloss laminated visiting cards'
  },
  {
    id: 'copier-paper',
    name: 'A4 Copier Paper (75/80 GSM)',
    category: 'paper',
    url: 'https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=800&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=200&q=80',
    description: 'Pristine white A4 reams for high-speed printing'
  },
  {
    id: 'ceramic-mug',
    name: 'Custom Ceramic Coffee Mug',
    category: 'apparel-gifts',
    url: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=200&q=80',
    description: '11oz white sublimation ceramic coffee mug'
  },
  {
    id: 'custom-tshirt',
    name: 'Custom Printed T-Shirt',
    category: 'apparel-gifts',
    url: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=800&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=200&q=80',
    description: '100% bio-wash combed cotton round neck apparel'
  },
  {
    id: 'passport-photo',
    name: 'Passport & Studio Photos',
    category: 'photos-portraits',
    url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=800&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
    description: 'Official Indian passport, visa & biometric photo prints'
  },
  {
    id: 'printer-inks',
    name: 'Epson / Canon Refill Inks',
    category: 'printer-supplies',
    url: 'https://images.unsplash.com/photo-1563770660941-20978e870e26?auto=format&fit=crop&w=800&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1563770660941-20978e870e26?auto=format&fit=crop&w=200&q=80',
    description: 'Bulk 70ml & 100ml CMYK dye & pigment ink bottles'
  },
  {
    id: 'rollup-standee',
    name: 'Roll-up Flex Banner Standee',
    category: 'marketing-promotions',
    url: 'https://images.unsplash.com/photo-1559526324-4b87b5e36e44?auto=format&fit=crop&w=800&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1559526324-4b87b5e36e44?auto=format&fit=crop&w=200&q=80',
    description: '6ft x 2.5ft aluminum standee with star flex print'
  },
  {
    id: 'restaurant-menu',
    name: 'Laminated Restaurant Menu',
    category: 'hospitality-menus',
    url: 'https://images.unsplash.com/photo-1544816155-12df9643f363?auto=format&fit=crop&w=800&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1544816155-12df9643f363?auto=format&fit=crop&w=200&q=80',
    description: 'Spill-resistant hardbound & bi-fold dining menus'
  },
  {
    id: 'id-cards',
    name: 'PVC ID Cards & Badges',
    category: 'id-pvc',
    url: 'https://images.unsplash.com/photo-1557804506-669a67965ba0?auto=format&fit=crop&w=800&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1557804506-669a67965ba0?auto=format&fit=crop&w=200&q=80',
    description: 'CR80 waterproof PVC employee & student identity cards'
  },
  {
    id: 'wedding-cards',
    name: 'Kerala Wedding Invitations',
    category: 'invitations-events',
    url: 'https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=800&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=200&q=80',
    description: 'Traditional and modern foil-stamped event invitation cards'
  },
  {
    id: 'spiral-binding',
    name: 'Binding Coils & Booklets',
    category: 'binding',
    url: 'https://images.unsplash.com/photo-1544717302-de2939b7ef71?auto=format&fit=crop&w=800&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1544717302-de2939b7ef71?auto=format&fit=crop&w=200&q=80',
    description: 'Spiral coils, comb binding, transparent PVC sheets'
  },
  {
    id: 'lamination-pouches',
    name: 'Thermal Lamination Pouches',
    category: 'lamination',
    url: 'https://images.unsplash.com/photo-1607344645866-009c320c5ab8?auto=format&fit=crop&w=800&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1607344645866-009c320c5ab8?auto=format&fit=crop&w=200&q=80',
    description: '125-micron crystal clear A4 thermal lamination film'
  },
  {
    id: 'vinyl-stickers',
    name: 'Custom Vinyl Stickers & Labels',
    category: 'marketing-promotions',
    url: 'https://images.unsplash.com/photo-1572375992501-4b0892d50c69?auto=format&fit=crop&w=800&q=80',
    thumbnail: 'https://images.unsplash.com/photo-1572375992501-4b0892d50c69?auto=format&fit=crop&w=200&q=80',
    description: 'Die-cut glossy waterproof vinyl stickers & branding labels'
  }
];

export function getPresetForCategory(categoryId?: string): string {
  if (!categoryId) return PRINT_PRODUCT_IMAGE_PRESETS[0].url;
  const match = PRINT_PRODUCT_IMAGE_PRESETS.find(p => p.category === categoryId);
  return match ? match.url : PRINT_PRODUCT_IMAGE_PRESETS[0].url;
}
