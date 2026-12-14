import axios from 'axios';

export const API_BASE = import.meta.env.VITE_API_URL || '/api';

// Single Axios instance: sends the httpOnly session cookie and normalizes errors.
export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
});

let handleUnauthorized = () => {};
/** Registered once at startup (see main.jsx) to sign the user out on any 401. */
export function setUnauthorizedHandler(fn) {
  handleUnauthorized = fn;
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const serverError = error.response?.data?.error;
    const message =
      serverError?.message ||
      (status ? `Request failed (${status})` : 'Cannot reach the server. Check your connection and try again.');

    if (status === 401) handleUnauthorized();

    const normalized = new Error(message);
    normalized.status = status;
    normalized.code = serverError?.code;
    return Promise.reject(normalized);
  }
);
