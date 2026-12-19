import { createContext, useContext, useState, useEffect } from "react";
import authService from "../api/authService";
import STORAGE_KEYS from "../constants/storageKeys";
import { clearBookingSessionData } from "../domain/usecases/pricingBookingFlow";

const AuthContext = createContext(null);

const isSessionExpiredRedirect = () => {
  try {
    return new URLSearchParams(window.location.search).get("sessionExpired") === "true";
  } catch {
    return false;
  }
};

export function AuthProvider({ children }) {
  const [expiredOnLoad] = useState(() => {
    const expired = isSessionExpiredRedirect();
    if (expired) authService.logout();
    return expired;
  });
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(
    () =>
      expiredOnLoad
        ? null
        : sessionStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN) ||
          localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN)
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadUser() {
      const storedToken =
        sessionStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN) ||
        localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
      if (storedToken) {
        if (!sessionStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN)) {
          sessionStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, storedToken);
        }
        try {
          const res = await authService.getCurrentUser();
          if (res?.data) {
            const avatar = localStorage.getItem(`storage_user_avatar_${res.data.id}`);
            const userData = { ...res.data, avatarUrl: avatar || res.data.avatarUrl || null };
            setUser(userData);
            const serialized = JSON.stringify(userData);
            sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER, serialized);
            localStorage.setItem(STORAGE_KEYS.CURRENT_USER, serialized);
          }
        } catch (err) {
          console.warn("Phiên đăng nhập không hợp lệ hoặc đã hết hạn:", err.message);
          authService.logout();
          setUser(null);
          setToken(null);
        }
      }
      setLoading(false);
    }
    loadUser();
  }, []);

  const updateUser = (partial) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...partial };
      const serialized = JSON.stringify(next);
      sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER, serialized);
      localStorage.setItem(STORAGE_KEYS.CURRENT_USER, serialized);
      return next;
    });
  };

  const updateAvatar = (avatarUrl) => {
    if (user?.id) {
      if (avatarUrl) {
        localStorage.setItem(`storage_user_avatar_${user.id}`, avatarUrl);
      } else {
        localStorage.removeItem(`storage_user_avatar_${user.id}`);
      }
    }
    updateUser({ avatarUrl: avatarUrl || null });
  };

  const refreshUser = async () => {
    try {
      const res = await authService.getCurrentUser();
      if (res?.data) {
        const avatar = localStorage.getItem(`storage_user_avatar_${res.data.id}`);
        const userData = { ...res.data, avatarUrl: avatar || res.data.avatarUrl || null };
        setUser(userData);
        const serialized = JSON.stringify(userData);
        sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER, serialized);
        localStorage.setItem(STORAGE_KEYS.CURRENT_USER, serialized);
        return userData;
      }
    } catch (err) {
      console.warn("Refresh user error:", err);
    }
  };

  const adoptSession = (res) => {
    const accessToken = res?.data?.accessToken;
    const rawUser = res?.data?.user;
    if (!accessToken || !rawUser) return null;
    sessionStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, accessToken);
    localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, accessToken);
    const avatar = localStorage.getItem(`storage_user_avatar_${rawUser.id}`);
    const userData = { ...rawUser, avatarUrl: avatar || rawUser.avatarUrl || null };
    const serialized = JSON.stringify(userData);
    sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER, serialized);
    localStorage.setItem(STORAGE_KEYS.CURRENT_USER, serialized);
    setToken(accessToken);
    setUser(userData);
    return userData;
  };

  const login = async (email, password) => {
    const res = await authService.login({ email, password });
    if (res?.data?.accessToken) {
      setToken(res.data.accessToken);
      const avatar = localStorage.getItem(`storage_user_avatar_${res.data.user?.id}`);
      const userData = { ...res.data.user, avatarUrl: avatar || res.data.user?.avatarUrl || null };
      setUser(userData);
    }
    return res;
  };

  const verifyOtp = async (email, otpCode) => {
    const res = await authService.verifyOtp({ email, otpCode });
    if (res?.data?.accessToken) {
      setToken(res.data.accessToken);
      const avatar = localStorage.getItem(`storage_user_avatar_${res.data.user?.id}`);
      const userData = { ...res.data.user, avatarUrl: avatar || res.data.user?.avatarUrl || null };
      setUser(userData);
    }
    return res;
  };

  const googleLogin = async (idToken) => {
    const res = await authService.googleLogin(idToken);
    if (res?.data?.accessToken) {
      setToken(res.data.accessToken);
      const avatar = localStorage.getItem(`storage_user_avatar_${res.data.user?.id}`);
      const userData = { ...res.data.user, avatarUrl: avatar || res.data.user?.avatarUrl || null };
      setUser(userData);
    }
    return res;
  };

  const logout = () => {
    authService.logout();
    clearBookingSessionData();
    setUser(null);
    setToken(null);
  };

  const value = {
    user,
    token,
    isAuthenticated: !!token,
    loading,
    login,
    adoptSession,
    register: authService.register,
    verifyOtp,
    resendOtp: authService.resendOtp,
    googleLogin,
    logout,
    updateUser,
    updateAvatar,
    refreshUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

export default AuthContext;
