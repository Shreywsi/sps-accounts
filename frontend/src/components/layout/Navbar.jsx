import { Languages, Menu, CircleUserRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../context/AuthContext";
import NotificationBell from "../notifications/NotificationBell";

export default function Navbar({ onToggleSidebar = () => {} }) {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();

  const isHindi = i18n.language?.startsWith("hi");
  const toggleLanguage = () => {
    i18n.changeLanguage(isHindi ? "en" : "hi");
  };

  const roleLabel =
    user?.role === "ADMIN"
      ? t("common.admin")
      : user?.role === "OPERATOR"
        ? t("common.operator")
        : t("common.user");

  return (
    <header
      className={`
      h-16
      bg-white
      border-b
      px-4 md:px-8
      flex
      items-center
      justify-between
      sticky
      top-0
      z-20
      `}
    >
      <div className="flex items-center gap-3">
        <button
          className="md:hidden p-2 rounded-md text-gray-700"
          onClick={onToggleSidebar}
          aria-label={t("common.openMenu")}
        >
          <Menu size={20} />
        </button>

        <div>
          <h1 className="text-xl font-semibold text-gray-800">{t("navbar.title")}</h1>
          <p className="text-sm text-gray-500">{t("navbar.subtitle")}</p>
        </div>
      </div>

      <div className="flex items-center gap-4 md:gap-6">
        <button
          type="button"
          onClick={toggleLanguage}
          title={t("common.switchLanguage")}
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-gray-200 text-sm text-gray-700 hover:text-blue-600 hover:border-blue-300 transition cursor-pointer"
        >
          <Languages size={18} />
          <span>{isHindi ? t("common.hindi") : t("common.english")}</span>
        </button>

        <NotificationBell />

        <div className="flex items-center gap-2">
          <CircleUserRound size={24} className="text-gray-500" />

          <div>
            <p className="text-sm font-medium">
              {user?.username || (user?.role === "OPERATOR" ? t("common.operator") : t("common.admin"))}
            </p>
            <p className="text-xs text-gray-500 capitalize">
              {roleLabel}
            </p>
          </div>
        </div>
      </div>
    </header>
  );
}