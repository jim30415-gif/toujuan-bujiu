/// <reference types="vite/client" />

declare const __BUILD_GOOGLE_CLIENT_ID__: string;
declare const __BUILD_GOOGLE_CLIENT_ID_STATUS__: 'ok' | 'empty' | 'looks_like_secret' | 'invalid_format';
declare const __BUILD_SUPABASE_URL__: string;
declare const __BUILD_SUPABASE_ANON_KEY__: string;

declare module 'pdfjs-dist/build/pdf.worker.min.mjs' {
  export const WorkerMessageHandler: unknown;
}
