import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => ({
  plugins: [react()],
  // Published at https://<user>.github.io/daily-timetable/.
  base: command === 'build' || isPreview ? '/daily-timetable/' : '/',
}))
