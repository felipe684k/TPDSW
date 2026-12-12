export const API_PORT = import.meta.env.VITE_API_PORT || 3000;
export const API_BASE_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:${API_PORT}/api`;
export const RECAPTCHA_SITE_KEY = import.meta.env.VITE_RECAPTCHA_SITE_KEY || '';