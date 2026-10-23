import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Relative paths so the build runs from file:// (Tizen package, Android WebView)
// and from the Home Assistant add-on alike.
// target es2015: older TV browsers (Tizen 4/5, VIDAA) have old Chromium engines.
export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    target: 'es2015',
    outDir: mode === 'single' ? 'dist-single' : 'dist',
  },
  plugins: mode === 'single' ? [viteSingleFile()] : [],
}));
