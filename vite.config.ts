import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // Keep SVG art as real files so Phaser can load them by URL in production.
    assetsInlineLimit: 0,
  },
});
