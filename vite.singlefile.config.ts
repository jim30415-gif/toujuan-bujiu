import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const rawGoogleClientId = String(
    env.GOOGLE_CLIENT_ID ||
      env.VITE_GOOGLE_CLIENT_ID ||
      env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
      process.env.GOOGLE_CLIENT_ID ||
      process.env.VITE_GOOGLE_CLIENT_ID ||
      process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
      '',
  )
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, '');

  const isValidCid =
    rawGoogleClientId.length >= 20 &&
    rawGoogleClientId.endsWith('.apps.googleusercontent.com') &&
    !rawGoogleClientId.includes('..');

  const looksLikeSecret = /^GOCSPX-/i.test(rawGoogleClientId);
  const buildCidStatus = !rawGoogleClientId
    ? 'empty'
    : isValidCid
      ? 'ok'
      : looksLikeSecret
        ? 'looks_like_secret'
        : 'invalid_format';

  const rawSupabaseUrl = String(
    env.SUPABASE_URL ||
      env.VITE_SUPABASE_URL ||
      env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      '',
  )
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\/+$/, '');

  const rawSupabaseAnonKey = String(
    env.SUPABASE_ANON_KEY ||
      env.VITE_SUPABASE_ANON_KEY ||
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      env.SUPABASE_PUBLISHABLE_KEY ||
      env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      '',
  )
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, '');

  const isValidSupabaseUrl = /^https:\/\/[^\s"'<>]+$/i.test(rawSupabaseUrl);

  return {
    plugins: [react(), viteSingleFile()],
    define: {
      __BUILD_GOOGLE_CLIENT_ID__: JSON.stringify(isValidCid ? rawGoogleClientId : ''),
      __BUILD_GOOGLE_CLIENT_ID_STATUS__: JSON.stringify(buildCidStatus),
      __BUILD_SUPABASE_URL__: JSON.stringify(isValidSupabaseUrl ? rawSupabaseUrl : ''),
      __BUILD_SUPABASE_ANON_KEY__: JSON.stringify(isValidSupabaseUrl ? rawSupabaseAnonKey : ''),
    },
    build: {
      outDir: 'dist-singlefile',
      assetsInlineLimit: 100000000,
      cssCodeSplit: false,
    },
  };
});
