import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import handler from './api/ask.ts'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'GROQ_')
  process.env.GROQ_API_KEY ||= env.GROQ_API_KEY || ''
  process.env.GROQ_MODEL ||= env.GROQ_MODEL || ''
  return {
    base: './',
    plugins: [
      react(),
      {
        name: 'perch-local-api',
        configureServer(server) {
          server.middlewares.use('/api/ask', handler)
        },
        configurePreviewServer(server) {
          server.middlewares.use('/api/ask', handler)
        },
      },
    ],
  }
})
