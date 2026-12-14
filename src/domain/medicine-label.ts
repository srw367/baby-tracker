import { hasVisibleChar } from './text';

export const MEDICINE_PRODUCT_PREFIX = 'medicineProduct:';
export const PRESET_MEDICINE_LABELS = ['Tylenol', 'Motrin'] as const;

/** Comparison only. Neither the stored display label nor the product UUID changes. */
export function medicineLabelKey(label: string): string {
  return label.normalize('NFKC')
    .replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}\u2800]/gu, '')
    .replace(/\s+/gu, ' ').trim().toLowerCase().normalize('NFC');
}

const reserved = new Set(PRESET_MEDICINE_LABELS.map(medicineLabelKey));
export const isDistinctMedicineLabel = (key: string): boolean => hasVisibleChar(key) && !reserved.has(key);
