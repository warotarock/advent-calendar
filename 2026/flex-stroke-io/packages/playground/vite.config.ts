import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      'flex-stroke-render': resolve(import.meta.dirname, '../flex-stroke-render/src/index.ts'),
      'flex-stroke-input': resolve(import.meta.dirname, '../flex-stroke-input/src/index.ts'),
    },
  },
})
