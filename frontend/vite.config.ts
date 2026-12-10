import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // Terser avoids an esbuild minifier bug that drops a declaration inside
    // xterm's DECRQM handler and crashes terminal rendering (ReferenceError).
    minify: 'terser',
    rollupOptions: {
      output: {
        manualChunks: {
          highlight: ['highlight.js/lib/common'],
          markdown: ['react-markdown', 'remark-gfm', 'rehype-highlight'],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        ws: true,
      },
      '/mcp': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
})
