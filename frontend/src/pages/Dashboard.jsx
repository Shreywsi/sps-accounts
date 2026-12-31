import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Activity,
  AlertCircle,
  Banknote,
  BookOpen,
  ChevronRight,
  Clock,
  FolderKanban,
  TrendingUp,
  UserCheck,
  Wallet,
} from "lucide-react";

import { getDashboardData } from "../api/fees";

function formatInr(val) {
  return `₹${Number(val || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  })}`;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDashboardData()
      .then((res) => setData(res.data))
      .catch((err) => console.error("Dashboard error:", err))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="text-gray-500">{t("dashboard.loading")}</div>;
  }

  const ds = data?.director_summary || {};
  const pendingPayments = data?.pending_payments ?? 0;

  const approvalItems = [
    {
      label: "Fee Payments",
      count: pendingPayments,
      sub: formatInr(data?.pending_amount),
      icon: Clock,
      color: "amber",
      path: "/admin/fee-review",
    },
    {
      label: "Events",
      count: ds.pending_events ?? 0,
      sub: "Submitted for review",
      icon: FolderKanban,
      color: "blue",
      path: "/admin/events",
    },
    {
      label: "Books & Requests",
      count: (ds.pending_book_entries ?? 0) + (ds.pending_book_requests ?? 0),
      sub: `${ds.pending_book_requests ?? 0} change request(s)`,
      icon: BookOpen,
      color: "purple",
      path: "/books",
    },
    {
      label: "Operator Signups",
      count: ds.pending_users ?? 0,
      sub: "Awaiting approval",
      icon: UserCheck,
      color: "emerald",
      path: "/salary",
    },
  ];

  const activities = ds.recent_activities || [];

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800">
            {t("dashboard.title")}
          </h1>
          <p className="text-sm text-gray-500">{t("dashboard.subtitle")}</p>
        </div>

        <button
          type="button"
          onClick={() => navigate("/financial-dashboard")}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border bg-white text-sm font-medium text-gray-700 hover:bg-gray-50 cursor-pointer self-start sm:self-auto"
        >
          <Wallet size={16} className="text-blue-600" />
          {t("dashboard.viewDashboard")}
          <ChevronRight size={16} />
        </button>
      </div>

      {/* 1. Cash-Flow & School Snapshot */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => navigate("/financial-dashboard")}
          className="bg-white rounded-xl border p-4 cursor-pointer hover:border-blue-300 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500">
              Collected This Month
            </span>
            <TrendingUp size={18} className="text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-1">
            {formatInr(data?.total_collected)}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            Cash: {formatInr(ds.cash_collected)} · Digital:{" "}
            {formatInr(ds.digital_collected)}
          </p>
        </div>

        <div
          onClick={() => navigate("/financial-dashboard")}
          className="bg-white rounded-xl border p-4 cursor-pointer hover:border-blue-300 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500">
              Net Balance (Month)
            </span>
            <Wallet size={18} className="text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-1">
            {formatInr(data?.net_income)}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            Expenses: {formatInr(data?.monthly_expenses)}
          </p>
        </div>

        <div
          onClick={() => navigate("/students")}
          className="bg-white rounded-xl border p-4 cursor-pointer hover:border-blue-300 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500">
              Outstanding Student Dues
            </span>
            <AlertCircle size={18} className="text-rose-600" />
          </div>
          <p className="text-2xl font-bold text-rose-700 mt-1">
            {formatInr(data?.total_due)}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {data?.pending_students ?? 0} students · {data?.total_students ?? 0}{" "}
            total active
          </p>
        </div>

        <div
          onClick={() => navigate("/salary")}
          className="bg-white rounded-xl border p-4 cursor-pointer hover:border-blue-300 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500">
              Monthly Staff Payroll
            </span>
            <Banknote size={18} className="text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-1">
            {formatInr(ds.monthly_payroll)}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {ds.staff_count ?? 0} active staff · Books:{" "}
            {formatInr(ds.books_total_value)}
          </p>
        </div>
      </div>

      {/* 2. Director's Approval Queue */}
      <div className="bg-white rounded-xl border p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-800">
            Approval Queue (Waiting for Your Review)
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {approvalItems.map((item) => {
            const Icon = item.icon;
            const hasPending = item.count > 0;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => navigate(item.path)}
                className={`text-left p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between ${
                  hasPending
                    ? "bg-amber-50/70 border-amber-200 hover:border-amber-400"
                    : "bg-gray-50/60 border-gray-200 hover:bg-gray-50"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`p-2 rounded-lg ${
                      hasPending
                        ? "bg-amber-100 text-amber-700"
                        : "bg-gray-200/70 text-gray-500"
                    }`}
                  >
                    <Icon size={18} />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-gray-600">
                      {item.label}
                    </p>
                    <p className="text-lg font-bold text-gray-900">
                      {item.count}
                    </p>
                    <p className="text-[11px] text-gray-500">{item.sub}</p>
                  </div>
                </div>
                <ChevronRight size={16} className="text-gray-400" />
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Recent Activity Feed */}
      <div className="bg-white rounded-xl border p-5 space-y-3">
        <h2 className="text-sm font-semibold text-gray-800 flex items-center gap-2">
          <Activity size={16} className="text-blue-600" />
          Recent Activity Feed
        </h2>

        {activities.length === 0 ? (
          <p className="text-xs text-gray-500 py-4">
            No recent activity recorded yet.
          </p>
        ) : (
          <div className="divide-y">
            {activities.map((act) => (
              <div key={act.id} className="py-2.5 flex justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-gray-900">
                    {act.description}
                  </p>
                  <p className="text-[11px] text-gray-500">
                    {act.actor__username || "System"} ({act.actor_role})
                  </p>
                </div>
                <span className="text-[11px] text-gray-400 shrink-0">
                  {new Date(act.timestamp).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
