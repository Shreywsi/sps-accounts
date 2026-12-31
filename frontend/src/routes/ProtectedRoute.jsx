import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function ProtectedRoute({ children, allowedRole }) {
  const { isAuthenticated, user, logout } = useAuth();

  // Not logged in
  if (!isAuthenticated && !localStorage.getItem("accessToken")) {
    return <Navigate to="/" replace />;
  }

  // If token exists without user metadata (corrupted/partial storage), clear session and redirect
  if (isAuthenticated && !user) {
    logout();
    return <Navigate to="/" replace />;
  }

  // Wrong role (handle both single role and array of roles)
  if (allowedRole && user) {
    const allowedRoles = Array.isArray(allowedRole) ? allowedRole : [allowedRole];
    if (!allowedRoles.includes(user.role)) {
      if (user.role === "ADMIN") {
        return <Navigate to="/dashboard" replace />;
      }
      if (user.role === "OPERATOR") {
        return <Navigate to="/operator/dashboard" replace />;
      }
      return <Navigate to="/" replace />;
    }
  }

  return children;
}