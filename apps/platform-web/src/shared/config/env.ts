const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') || '/api'

export const env = {
  apiBaseUrl: API_BASE_URL,
} as const
