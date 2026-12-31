import { createContext, useContext, useEffect, useState } from "react";

const AuthContext = createContext();

function readStoredUser() {
  try {
    const raw = localStorage.getItem("user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    localStorage.removeItem("user");
    return null;
  }
}

export function AuthProvider({ children }) {

  const [user, setUser] = useState(readStoredUser);

  const [accessToken, setAccessToken] = useState(
    localStorage.getItem("accessToken")
  );


  useEffect(() => {
    if (accessToken) {
      localStorage.setItem("accessToken", accessToken);
    } else {
      localStorage.removeItem("accessToken");
    }
  }, [accessToken]);

  useEffect(() => {
    const onRefreshed = (e) => {
      if (e.detail) {
        setAccessToken(e.detail);
      }
    };
    const onLogout = () => {
      setUser(null);
      setAccessToken(null);
    };
    window.addEventListener("auth:token-refreshed", onRefreshed);
    window.addEventListener("auth:logout", onLogout);
    return () => {
      window.removeEventListener("auth:token-refreshed", onRefreshed);
      window.removeEventListener("auth:logout", onLogout);
    };
  }, []);


  const login = (userData, token) => {

    setUser(userData);
    setAccessToken(token);

    localStorage.setItem(
      "user",
      JSON.stringify(userData)
    );
  };


  const logout = () => {
  setUser(null);
  setAccessToken(null);

  localStorage.removeItem("accessToken");
  localStorage.removeItem("refreshToken");
  localStorage.removeItem("user");
  
  // Only redirect if not already on login page
  if (window.location.pathname !== "/") {
    window.location.href = "/";
  }
};


  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        login,
        logout,
        isAuthenticated: !!accessToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}


// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}