const SUPPORT_WA_DIGITS = ['91', '85903', '99020'].join('');

export function getAppWhatsAppUrl(prefillMessage?: string): string {
  const base = `https://wa.me/${SUPPORT_WA_DIGITS}`;
  if (!prefillMessage) return base;
  return `${base}?text=${encodeURIComponent(prefillMessage)}`;
}

export const APP_WHATSAPP_SUPPORT_URL = getAppWhatsAppUrl(
  'Hi EaziPrints Support, I need assistance.'
);
