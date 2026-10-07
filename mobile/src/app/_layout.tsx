import { useFonts } from 'expo-font';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DefaultTheme, Stack, ThemeProvider, router, useRootNavigationState, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';

import { BootSplash } from '@/components/BootSplash';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { LanguageProvider, useLanguage } from '@/i18n';
import { api } from '@/lib/api';
import { loadOfflineIndex } from '@/lib/offline';
import { CACHE_MAX_AGE, queryClient, queryPersister } from '@/lib/queryClient';
import { colors, fontAssets } from '@/theme';

SplashScreen.preventAutoHideAsync();

/** Routes a signed-out user may visit. */
const PUBLIC_ROUTES = new Set(['login', 'forgot-password', 'support']);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const fontsReady = fontsLoaded || Boolean(fontError);

  useEffect(() => {
    loadOfflineIndex();
  }, []);

  // Swap the native splash for the branded JS one as soon as fonts can render it.
  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync();
  }, [fontsReady]);

  if (!fontsReady) return null;

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister: queryPersister, maxAge: CACHE_MAX_AGE }}>
      <ThemeProvider
        value={{
          ...DefaultTheme,
          colors: {
            ...DefaultTheme.colors,
            primary: colors.primary,
            background: colors.background,
            card: colors.white,
            text: colors.navy,
            border: colors.border,
          },
        }}>
        <LanguageProvider>
          <AuthProvider>
            <StatusBar style="dark" />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
            <AuthGate />
            <LanguageSync />
          </AuthProvider>
        </LanguageProvider>
      </ThemeProvider>
    </PersistQueryClientProvider>
  );
}

/** Keeps the route in step with the session, and covers boot with the splash. */
function AuthGate() {
  const { user, loading } = useAuth();
  const { ready: languageReady } = useLanguage();
  const segments = useSegments();
  const navigatorReady = Boolean(useRootNavigationState()?.key);
  const [minimumElapsed, setMinimumElapsed] = useState(false);

  // Long enough to read the splash, short enough not to feel like a delay.
  useEffect(() => {
    const timer = setTimeout(() => setMinimumElapsed(true), 1200);
    return () => clearTimeout(timer);
  }, []);

  const booting = loading || !languageReady || !navigatorReady || !minimumElapsed;

  useEffect(() => {
    if (loading || !navigatorReady) return;
    const root = segments[0] as string | undefined;
    const onPublic = root !== undefined && PUBLIC_ROUTES.has(root);

    if (!user) {
      if (!onPublic) router.replace('/login');
    } else if (user.must_change_password) {
      if (root !== 'change-password') router.replace('/change-password');
    } else if (root === 'login' || root === 'forgot-password' || root === 'change-password') {
      router.replace('/');
    }
  }, [user, loading, segments, navigatorReady]);

  return <BootSplash visible={booting} progress={[!loading, languageReady, navigatorReady, minimumElapsed]} />;
}

/**
 * The language picked in the app is authoritative; mirror it to the account so
 * AI answers, notifications and emails use it too.
 */
function LanguageSync() {
  const { user, setUser } = useAuth();
  const { language } = useLanguage();

  useEffect(() => {
    if (!user || user.language === language) return;
    api
      .updateMe({ language })
      .then(setUser)
      .catch(() => {
        /* offline: retried next time either value changes */
      });
  }, [user, language, setUser]);

  return null;
}
