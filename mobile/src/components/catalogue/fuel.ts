import type { IconName } from '@/components/ui';
import type { Translate } from '@/i18n';
import type { catalogue } from '@/i18n/strings/catalogue';

/** Fuel types are free text set by admins; recognise the common ones for icon and label. */
export function fuelMeta(fuel: string, t: Translate<typeof catalogue.en>): { label: string; icon: IconName } {
  const value = fuel.toLowerCase();
  if (value.includes('pellet')) return { label: t('fuelPellet'), icon: 'leaf-outline' };
  if (value.includes('chip') || value.includes('cippato')) return { label: t('fuelWoodChip'), icon: 'layers-outline' };
  if (value.includes('log') || value.includes('legna') || value.includes('wood'))
    return { label: t('fuelLogWood'), icon: 'bonfire-outline' };
  return { label: fuel, icon: 'flame-outline' };
}
