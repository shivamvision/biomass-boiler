import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { useLanguage, useT } from '@/i18n';
import { common } from '@/i18n/strings/common';
import { colors } from '@/theme';
import { api } from '@/lib/api';
import type {
  BoilerFeature,
  BoilerModelBrief,
  CategoryCount,
  DocumentCategory,
  IssuePriority,
  IssueStatus,
} from '@/types';

export type IconName = keyof typeof Ionicons.glyphMap;

export interface Tone {
  fg: string;
  bg: string;
}

/** Colour tokens an administrator can pick for a category. */
const TONES: Record<string, Tone> = {
  primary: { fg: colors.primary, bg: colors.primarySoft },
  teal: { fg: colors.teal, bg: colors.tealSoft },
  danger: { fg: colors.dangerText, bg: colors.dangerSoft },
  purple: { fg: colors.purple, bg: colors.purpleSoft },
  info: { fg: colors.info, bg: colors.infoSoft },
  warning: { fg: colors.warning, bg: colors.warningSoft },
  slate: { fg: colors.slate, bg: colors.slateSoft },
};

const NEUTRAL: Tone = TONES.slate;

export interface CategoryMeta {
  value: DocumentCategory;
  label: string;
  icon: IconName;
  tone: Tone;
  count: number;
  position: number;
}

/**
 * The server's seeded categories. Only used until /documents/categories answers
 * (first launch, or a cold start with no connection); afterwards the admin's own
 * list, labels, icons and colours win.
 */
const DEFAULTS: { value: string; label: string; icon: IconName; color: string }[] = [
  { value: 'installation', label: 'Installation', icon: 'construct-outline', color: 'primary' },
  { value: 'assembly_guide', label: 'Assembly Guide', icon: 'cube-outline', color: 'primary' },
  { value: 'operation', label: 'Operation', icon: 'settings-outline', color: 'teal' },
  { value: 'troubleshooting', label: 'Troubleshooting', icon: 'warning-outline', color: 'danger' },
  { value: 'maintenance', label: 'Maintenance', icon: 'build-outline', color: 'purple' },
  { value: 'user_manual', label: 'User Manual', icon: 'book-outline', color: 'info' },
  { value: 'service_manual', label: 'Service Manual', icon: 'document-text-outline', color: 'danger' },
  { value: 'technical_manual', label: 'Technical Manual', icon: 'library-outline', color: 'info' },
  { value: 'service_bulletin', label: 'Service Bulletin', icon: 'megaphone-outline', color: 'warning' },
  { value: 'technical_bulletin', label: 'Technical Bulletin', icon: 'newspaper-outline', color: 'warning' },
  { value: 'wiring_diagram', label: 'Wiring Diagram', icon: 'git-network-outline', color: 'warning' },
  { value: 'parts_image', label: 'Parts Image', icon: 'cube-outline', color: 'slate' },
  { value: 'image', label: 'Image', icon: 'image-outline', color: 'slate' },
  { value: 'other', label: 'Other', icon: 'document-outline', color: 'slate' },
];

/** `service_bulletin` -> `Service bulletin`, for a category the app has never seen. */
function humanise(slug: string) {
  const words = slug.replace(/[_-]+/g, ' ').trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : slug;
}

/** An icon name an administrator typed, checked against the icon set. */
export function iconFor(name: string | null | undefined, fallback: IconName = 'document-outline'): IconName {
  return name && name in Ionicons.glyphMap ? (name as IconName) : fallback;
}

const DEFAULT_LIST: CategoryMeta[] = DEFAULTS.map((row, index) => ({
  value: row.value,
  label: row.label,
  icon: row.icon,
  tone: TONES[row.color] ?? NEUTRAL,
  count: 0,
  position: index * 10,
}));

function toMeta(row: CategoryCount): CategoryMeta {
  const fallback = DEFAULTS.find((d) => d.value === row.value);
  return {
    value: row.value,
    label: row.label || fallback?.label || humanise(row.value),
    icon: iconFor(row.icon ?? fallback?.icon),
    tone: TONES[row.color ?? ''] ?? (fallback ? TONES[fallback.color] : undefined) ?? NEUTRAL,
    count: row.count,
    position: row.position,
  };
}

/** Presentation for a category the list does not contain (deleted, or brand new). */
function unknownMeta(value: DocumentCategory): CategoryMeta {
  const fallback = DEFAULT_LIST.find((c) => c.value === value);
  return fallback ?? { value, label: humanise(value), icon: 'document-outline', tone: NEUTRAL, count: 0, position: 999 };
}

/**
 * Document categories are rows an administrator maintains, so the app reads them
 * from the API rather than hard-coding a list. Cached for a day and persisted by
 * the offline query cache, with the seeded defaults as the first-render fallback.
 */
export function useCategories(boilerModelId?: string) {
  const categories = useQuery({
    queryKey: ['categories', boilerModelId ?? 'all'],
    queryFn: () => api.categories(boilerModelId),
    staleTime: 24 * 60 * 60_000,
  });

  const list = useMemo<CategoryMeta[]>(
    () => (categories.data?.length ? categories.data.map(toMeta) : DEFAULT_LIST),
    [categories.data],
  );

  const meta = useCallback(
    (value: DocumentCategory) => list.find((c) => c.value === value) ?? unknownMeta(value),
    [list],
  );

  return { list, meta, isLoading: categories.isLoading, refetch: categories.refetch };
}

/** Same lookup for a CategoryCount list that is already to hand (model detail). */
export function categoryMetaFrom(rows: CategoryCount[], value: DocumentCategory): CategoryMeta {
  const row = rows.find((c) => c.value === value);
  return row ? toMeta(row) : unknownMeta(value);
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
    // Category labels are the administrator's wording and come from the API:
    // see useCategories(). Only the fixed UI strings around them are translated.
    status: (value: IssueStatus) => t(`status_${value}` as keyof typeof common.en & string),
    priority: (value: IssuePriority) => t(`priority_${value}` as keyof typeof common.en & string),
    feature: (value: BoilerFeature) => t(`feature_${value}` as keyof typeof common.en & string),
  };
}
