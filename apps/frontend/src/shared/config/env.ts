const DEFAULT_API_BASE_URL = import.meta.env.PROD ? '/api' : 'http://localhost:3000'

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') || DEFAULT_API_BASE_URL

export const env = {
  apiBaseUrl: API_BASE_URL,
} as const
