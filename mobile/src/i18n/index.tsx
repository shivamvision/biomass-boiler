/**
 * Minimal i18n: English and Italian.
 *
 * Strings live next to the feature that uses them (src/i18n/strings/*.ts), each
 * file defining both languages with `defineStrings`, so the compiler rejects an
 * Italian table that is missing a key. Screens call `useT(strings)`.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type Language = 'en' | 'it';
export const LANGUAGES: { value: Language; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'it', label: 'Italiano' },
];

const STORAGE_KEY = 'bb.language';

type Table = Record<string, string>;
export type Strings<T extends Table> = { en: T; it: { [K in keyof T]: string } };

export function defineStrings<T extends Table>(strings: Strings<T>): Strings<T> {
  return strings;
}

function deviceLanguage(): Language {
  try {
    return getLocales()[0]?.languageCode === 'it' ? 'it' : 'en';
  } catch {
    return 'en';
  }
}

interface LanguageState {
  language: Language;
  ready: boolean;
  setLanguage: (language: Language) => void;
}

const LanguageContext = createContext<LanguageState | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(deviceLanguage);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (stored === 'en' || stored === 'it') setLanguageState(stored);
      })
      .finally(() => setReady(true));
  }, []);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  }, []);

  const value = useMemo(() => ({ language, ready, setLanguage }), [language, ready, setLanguage]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageState {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used inside LanguageProvider');
  return context;
}

export type Translate<T extends Table> = (key: keyof T & string, params?: Record<string, string | number>) => string;

export function interpolate(template: string, params?: Record<string, string | number>) {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    params[name] === undefined ? match : String(params[name]),
  );
}

/** `const t = useT(homeStrings); t('greeting', { name })` */
export function useT<T extends Table>(strings: Strings<T>): Translate<T> {
  const { language } = useLanguage();
  return useCallback(
    (key, params) => interpolate((strings[language] as T)[key] ?? strings.en[key] ?? key, params),
    [language, strings],
  );
}
