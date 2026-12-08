export const API_CONFIG = {
  publicApiUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1',
  internalApiUrl:
    process.env.INTERNAL_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://localhost:4000/api/v1',
};
