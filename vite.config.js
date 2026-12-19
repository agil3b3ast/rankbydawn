import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' lets the same build work on a GitHub Pages sub-path (user.github.io/repo/)
// and on a custom domain / Cloudflare Pages root.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 900 }
});
