import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Users,
  Wallet,
  AlertTriangle,
  Clock,
} from "lucide-react";

import { getDashboardData } from "../../api/fees";
import StatCard from "../../components/dashboard/StatCard";

export default function OperatorDashboard() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDashboardData()
      .then((res) => setData(res.data))
      .catch((err) => console.error("Operator dashboard error:", err))
      .finally(() => setLoading(false));
  }, []);

  const cards = [
    {
      title: t("dashboard.totalStudents"),
      value: loading ? "…" : data?.total_students ?? 0,
      icon: Users,
    },
    {
      title: t("dashboard.collectedThisMonth"),
      value: loading
        ? "…"
        : `₹${(data?.month_received ?? 0).toLocaleString()}`,
      icon: Wallet,
    },
    {
      title: t("dashboard.studentsWithDues"),
      value: loading ? "…" : data?.pending_students ?? 0,
      icon: AlertTriangle,
    },
    {
      title: t("dashboard.latePaymentsRecorded"),
      value: loading ? "…" : data?.late_payments_count ?? 0,
      icon: Clock,
    },
  ];

  const myPendingPayments = data?.my_pending_payments ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">
          {t("dashboard.operatorTitle")}
        </h1>

        <p className="text-gray-600 mt-2">
          {t("dashboard.operatorSubtitle")}
        </p>
      </div>

      {/* Dashboard statistics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {cards.map((card) => (
          <StatCard
            key={card.title}
            title={card.title}
            value={card.value}
            icon={card.icon}
          />
        ))}
      </div>

      {/* Payment approval status */}
      <div
        className="
          bg-white
          border
          border-yellow-200
          rounded-lg
          p-5
        "
      >
        <div className="flex items-center gap-4">
          <div className="p-3 bg-yellow-100 rounded-lg">
            <Clock
              size={24}
              className="text-yellow-700"
            />
          </div>

          <div>
            <p className="text-sm text-gray-500">
              {t("dashboard.yourPaymentsAwaitingApproval")}
            </p>

            <p className="text-2xl font-bold text-gray-900 mt-1">
              {loading ? "…" : myPendingPayments}
            </p>

            <p className="text-sm text-gray-500 mt-1">
              {myPendingPayments === 0
                ? t("dashboard.noOperatorPaymentsWaiting")
                : t("dashboard.operatorPaymentsWaiting")}
            </p>
          </div>
        </div>

        {myPendingPayments > 0 && (
          <div className="mt-4 pt-4 border-t border-gray-100">
            <p className="text-sm text-yellow-700">
              {t("dashboard.paymentsRemainPending")}
            </p>
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="bg-white rounded-xl border p-5">
        <h3 className="text-sm font-semibold text-gray-800 mb-3">
          {t("dashboard.quickActions")}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          <a
            href="/operator/students"
            className="px-3.5 py-2.5 rounded-lg border bg-gray-50/70 text-blue-600 hover:bg-blue-50 hover:border-blue-200 font-medium transition"
          >
            → {t("dashboard.viewStudents")}
          </a>

          <a
            href="/operator/fee-sheet"
            className="px-3.5 py-2.5 rounded-lg border bg-gray-50/70 text-blue-600 hover:bg-blue-50 hover:border-blue-200 font-medium transition"
          >
            → {t("nav.feeSheet")}
          </a>

          <a
            href="/operator/events"
            className="px-3.5 py-2.5 rounded-lg border bg-gray-50/70 text-blue-600 hover:bg-blue-50 hover:border-blue-200 font-medium transition"
          >
            → {t("dashboard.manageEvents")}
          </a>

          <a
            href="/operator/ledger"
            className="px-3.5 py-2.5 rounded-lg border bg-gray-50/70 text-blue-600 hover:bg-blue-50 hover:border-blue-200 font-medium transition"
          >
            → {t("dashboard.viewExpenses")}
          </a>
        </div>
      </div>
    </div>
  );
}