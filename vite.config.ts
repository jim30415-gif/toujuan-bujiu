import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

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

  if (mode === 'production') {
    console.info(
      `[toujuan-bujiu] GOOGLE_CLIENT_ID build status: ${buildCidStatus} (len=${rawGoogleClientId.length})`,
    );
  }

  return {
    plugins: [react()],
    define: {
      __BUILD_GOOGLE_CLIENT_ID__: JSON.stringify(isValidCid ? rawGoogleClientId : ''),
      __BUILD_GOOGLE_CLIENT_ID_STATUS__: JSON.stringify(buildCidStatus),
    },
    server: {
      host: '0.0.0.0',
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:3001',
          changeOrigin: true,
        },
        '/ws': {
          target: 'ws://127.0.0.1:3001',
          ws: true,
        },
      },
    },
    optimizeDeps: {
      include: ['jspdf', 'lucide-react', 'motion/react'],
    },
  };
});
