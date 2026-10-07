import type { Ionicons } from '@expo/vector-icons';
import { useCallback } from 'react';

import { useLanguage, useT } from '@/i18n';
import { common } from '@/i18n/strings/common';
import { colors } from '@/theme';
import type {
  BoilerFeature,
  BoilerModelBrief,
  DocumentCategory,
  IssuePriority,
  IssueStatus,
} from '@/types';

export type IconName = keyof typeof Ionicons.glyphMap;

export interface Tone {
  fg: string;
  bg: string;
}

/** Filter order and look, following the design's Browse Documentation screen. */
export const CATEGORIES: { value: DocumentCategory; icon: IconName; tone: Tone }[] = [
  { value: 'installation', icon: 'construct-outline', tone: { fg: colors.primary, bg: colors.primarySoft } },
  { value: 'operation', icon: 'settings-outline', tone: { fg: colors.teal, bg: colors.tealSoft } },
  { value: 'troubleshooting', icon: 'warning-outline', tone: { fg: colors.dangerText, bg: colors.dangerSoft } },
  { value: 'maintenance', icon: 'build-outline', tone: { fg: colors.purple, bg: colors.purpleSoft } },
  { value: 'user_manual', icon: 'book-outline', tone: { fg: colors.info, bg: colors.infoSoft } },
  { value: 'service_manual', icon: 'document-text-outline', tone: { fg: colors.dangerText, bg: colors.dangerSoft } },
  { value: 'wiring_diagram', icon: 'git-network-outline', tone: { fg: colors.warning, bg: colors.warningSoft } },
  { value: 'image', icon: 'image-outline', tone: { fg: colors.slate, bg: colors.slateSoft } },
  { value: 'other', icon: 'document-outline', tone: { fg: colors.slate, bg: colors.slateSoft } },
];

export function categoryMeta(value: DocumentCategory) {
  return CATEGORIES.find((c) => c.value === value) ?? CATEGORIES[CATEGORIES.length - 1];
}

export const FEATURE_ICONS: Record<BoilerFeature, IconName> = {
  high_efficiency: 'leaf-outline',
  automatic_operation: 'settings-outline',
  low_emissions: 'cloud-outline',
  condensing_technology: 'water-outline',
  compact_design: 'cube-outline',
  remote_monitoring: 'phone-portrait-outline',
  multi_fuel: 'flame-outline',
  quiet_operation: 'volume-low-outline',
};

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);

export function isImage(extension: string) {
  return IMAGE_EXTENSIONS.has(extension.toLowerCase());
}

export function statusTone(status: IssueStatus): Tone {
  switch (status) {
    case 'open':
      return { fg: colors.dangerText, bg: colors.dangerSoft };
    case 'in_progress':
      return { fg: colors.warning, bg: colors.warningSoft };
    case 'resolved':
      return { fg: colors.primary, bg: colors.primarySoft };
    default:
      return { fg: colors.slate, bg: colors.slateSoft };
  }
}

export function priorityTone(priority: IssuePriority): Tone {
  switch (priority) {
    case 'critical':
      return { fg: colors.danger, bg: colors.dangerSoft };
    case 'high':
      return { fg: colors.warning, bg: colors.warningSoft };
    case 'medium':
      return { fg: colors.info, bg: colors.infoSoft };
    default:
      return { fg: colors.slate, bg: colors.slateSoft };
  }
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** i;
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

export function formatKw(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** "351 - 501 kW", "up to 501 kW", or null. */
export function outputRange(min: number | null, max: number | null): string | null {
  if (min != null && max != null) return min === max ? `${formatKw(max)} kW` : `${formatKw(min)} - ${formatKw(max)} kW`;
  if (max != null) return `≤ ${formatKw(max)} kW`;
  if (min != null) return `≥ ${formatKw(min)} kW`;
  return null;
}

export function modelLabel(model: BoilerModelBrief | null | undefined) {
  if (!model) return null;
  return model.model_number && !model.name.includes(model.model_number)
    ? `${model.name} ${model.model_number}`
    : model.name;
}

export function initials(name: string | null | undefined) {
  return (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
}

/** Language-aware labels and dates. */
export function useFormat() {
  const t = useT(common);
  const { language } = useLanguage();
  const locale = language === 'it' ? 'it-IT' : 'en-GB';

  const relative = useCallback(
    (iso: string | null | undefined) => {
      if (!iso) return '';
      const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
      if (seconds < 45) return t('justNow');
      const minutes = Math.round(seconds / 60);
      if (minutes < 60) return t('minutesAgo', { n: minutes });
      const hours = Math.round(minutes / 60);
      if (hours < 24) return t('hoursAgo', { n: hours });
      const days = Math.round(hours / 24);
      if (days < 7) return t('daysAgo', { n: days });
      return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
    },
    [t, locale],
  );

  const date = useCallback(
    (iso: string | null | undefined) =>
      iso ? new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : '—',
    [locale],
  );

  const dateTime = useCallback(
    (iso: string | null | undefined) =>
      iso
        ? new Date(iso).toLocaleString(locale, {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : '—',
    [locale],
  );

  return {
    t,
    locale,
    relative,
    date,
    dateTime,
    category: (value: DocumentCategory) => t(`category_${value}` as keyof typeof common.en & string),
    status: (value: IssueStatus) => t(`status_${value}` as keyof typeof common.en & string),
    priority: (value: IssuePriority) => t(`priority_${value}` as keyof typeof common.en & string),
    feature: (value: BoilerFeature) => t(`feature_${value}` as keyof typeof common.en & string),
  };
}
