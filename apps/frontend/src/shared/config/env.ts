const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:3000'

export const env = {
  apiBaseUrl: API_BASE_URL,
} as const
