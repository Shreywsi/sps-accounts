import axios from "axios";

const API = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://127.0.0.1:8000/api/v1",
  headers: {
    "Content-Type": "application/json",
  },
});

// Attach access token to protected requests
API.interceptors.request.use(
  (config) => {
    if (
      config.url?.includes("/auth/login/") ||
      config.url?.includes("/auth/signup/") ||
      config.url?.includes("/auth/refresh/")
    ) {
      return config;
    }

    const token = localStorage.getItem("accessToken");

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    if (config.data instanceof FormData) {
      delete config.headers["Content-Type"];
    }

    return config;
  },
  (error) => Promise.reject(error)
);
// Automatically refresh expired access tokens (with queue to avoid concurrent refresh races)
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

API.interceptors.response.use(
  (response) => response,

  async (error) => {
    const originalRequest = error.config;

    const isAuthRequest = ["/auth/login/", "/auth/signup/", "/auth/refresh/", "/auth/forgot-password/", "/auth/reset-password/"]
      .some((path) => originalRequest?.url?.includes(path));

    if (
      error.response?.status === 401 &&
      !isAuthRequest &&
      !originalRequest?._retry
    ) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers = originalRequest.headers || {};
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return API(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = localStorage.getItem("refreshToken");

        if (!refreshToken) {
          throw new Error("No refresh token available");
        }

        const res = await API.post(
          "/auth/refresh/",
          {
            refresh: refreshToken,
          }
        );

        const newAccess = res.data.access;
        localStorage.setItem("accessToken", newAccess);

        if (res.data.refresh) {
          localStorage.setItem("refreshToken", res.data.refresh);
        }

        window.dispatchEvent(
          new CustomEvent("auth:token-refreshed", { detail: newAccess })
        );

        processQueue(null, newAccess);

        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${newAccess}`;

        return API(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        localStorage.removeItem("accessToken");
        localStorage.removeItem("refreshToken");
        localStorage.removeItem("user");
        window.dispatchEvent(new Event("auth:logout"));

        // Only redirect if not already on login page
        if (window.location.pathname !== "/") {
          window.location.href = "/";
        }

        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export default API;