import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Relative base so the same build works on GitHub Pages under /<repo>/ and from a local folder.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist' },
  test: { include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'] },
});
