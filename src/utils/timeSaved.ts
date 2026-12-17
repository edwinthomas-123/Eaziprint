import { OrderFile, PrintOrder, PrintSettings } from '../types';

/**
 * Internal per-print-type manual counter time estimates (in minutes).
 * Kept strictly internal for calculating total time saved in the shop dashboard.
 */
const PRINT_TYPE_BASE_MINUTES = {
  document: 7,
  photo: 8,
  collage: 10,
  idCard: 12,
} as const;

const PRINT_TYPE_EXTRA_FILE_MINUTES = {
  document: 2,
  photo: 3,
  collage: 5,
  idCard: 6,
} as const;

type PrintCategory = keyof typeof PRINT_TYPE_BASE_MINUTES;

function detectPrintCategory(
  settings?: Partial<PrintSettings> | null,
  file?: Partial<OrderFile> | null
): PrintCategory {
  if (file?.isIdCard || file?.settings?.isIdCard || settings?.isIdCard) {
    return 'idCard';
  }
  if (file?.isCollage || file?.settings?.isCollage || settings?.isCollage) {
    return 'collage';
  }
  const paperSize = file?.settings?.paperSize || settings?.paperSize;
  const paperType = file?.settings?.paperType || settings?.paperType;
  if (
    paperSize === '6x4 Photo' ||
    paperSize === '7x5 Photo' ||
    paperSize === '8x6 Photo' ||
    paperType === 'Glossy'
  ) {
    return 'photo';
  }
  return 'document';
}

export function calculateOrderTimeSavedMinutes(order: PrintOrder): number {
  if (!order || order.status === 'Cancelled') return 0;

  const files = Array.isArray(order.files) ? order.files : [];
  if (files.length === 0) {
    const category = detectPrintCategory(order.settings, null);
    return PRINT_TYPE_BASE_MINUTES[category];
  }

  let total = 0;
  files.forEach((file, index) => {
    const category = detectPrintCategory(order.settings, file);
    if (index === 0) {
      total += PRINT_TYPE_BASE_MINUTES[category];
    } else if (index <= 10) {
      total += PRINT_TYPE_EXTRA_FILE_MINUTES[category];
    }
  });

  return total;
}

export function calculateTotalTimeSavedMinutes(orders: PrintOrder[]): number {
  return orders.reduce((sum, order) => sum + calculateOrderTimeSavedMinutes(order), 0);
}

export function formatTimeSaved(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins === 0) return '0 mins';
  if (mins < 60) return `${mins} ${mins === 1 ? 'min' : 'mins'}`;

  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  const hourPart = `${hours} ${hours === 1 ? 'hr' : 'hrs'}`;
  if (rem === 0) return hourPart;
  return `${hourPart} ${rem} ${rem === 1 ? 'min' : 'mins'}`;
}
