import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { listDocsHtml } from './ci/docs-html.mjs';

export default defineConfig({
  plugins: [react()],
  /* 어드민 「서비스 문서」의 HTML 계획서 목록(경로·제목만, 본문은 번들에 넣지 않음) — ci/docs-html.mjs */
  define: { __DOCS_HTML__: JSON.stringify(listDocsHtml()) },
  server: {
    port: 3000,
    open: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        secure: false,
      },
      '/admin/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        secure: false,
      }
    }
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          /* React core + router — rarely changes, long-term cache */
          vendor: ['react', 'react-dom', 'react-router-dom'],
          /* DOMPurify — used only by PriSignalIssue */
          sanitize: ['dompurify'],
        },
      },
    },
  },
});
