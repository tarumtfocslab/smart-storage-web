import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    watch: {
      // The RFID Hub imports nothing from vision/. Watching it makes Windows hold a handle on every folder
      // there, so the Vision model updater cannot swap .runtime/edge-models while `npm run dev` is running.
      ignored: ['**/vision/**'],
    },
  },
})
