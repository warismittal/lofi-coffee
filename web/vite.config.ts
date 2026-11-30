import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The API runs on :8000 (uvicorn). In dev, /api is proxied there so the
// web app auto-detects the server brain; without it, it thinks on-device.
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { port: 5173, fs: { allow: ['..'] }, proxy: { '/api': 'http://localhost:8000' } },
  build: { outDir: 'dist', sourcemap: false },
})
