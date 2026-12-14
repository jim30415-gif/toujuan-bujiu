import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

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
    plugins: [react(), viteSingleFile()],
    define: {
      __BUILD_GOOGLE_CLIENT_ID__: JSON.stringify(googleClientId),
    },
    build: {
      outDir: 'dist-singlefile',
      assetsInlineLimit: 100000000,
      cssCodeSplit: false,
    },
  };
});
