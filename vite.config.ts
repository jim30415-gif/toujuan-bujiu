import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const googleClientId = String(
    env.GOOGLE_CLIENT_ID ||
      env.VITE_GOOGLE_CLIENT_ID ||
      process.env.GOOGLE_CLIENT_ID ||
      process.env.VITE_GOOGLE_CLIENT_ID ||
      '',
  ).trim();

  return {
    plugins: [react()],
    define: {
      __BUILD_GOOGLE_CLIENT_ID__: JSON.stringify(googleClientId),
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
