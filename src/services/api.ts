import axios from 'axios';
import { getCurrentIdToken } from '../lib/firebase.ts';

export const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Automatically attach a fresh short-lived Firebase ID token on demand (never stored in localStorage)
api.interceptors.request.use(async (config) => {
  const token = await getCurrentIdToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});
