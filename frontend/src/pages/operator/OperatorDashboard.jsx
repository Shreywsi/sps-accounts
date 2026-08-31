import { useEffect, useState } from "react";
import {
  Users,
  Wallet,
  AlertTriangle,
  Clock,
} from "lucide-react";

import { getDashboardData } from "../../api/fees";
import StatCard from "../../components/dashboard/StatCard";
import RecentPayments from "../../components/dashboard/RecentPayments";

export default function OperatorDashboard() {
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
      title: "Total Students",
      value: loading ? "…" : data?.total_students ?? 0,
      icon: Users,
    },
    {
      title: "Collected This Month",
      value: loading
        ? "…"
        : `₹${(data?.month_received ?? 0).toLocaleString()}`,
      icon: Wallet,
    },
    {
      title: "Students With Dues",
      value: loading ? "…" : data?.pending_students ?? 0,
      icon: AlertTriangle,
    },
    {
      title: "Late Payments Recorded",
      value: loading ? "…" : data?.late_payments_count ?? 0,
      icon: Clock,
    },
  ];

  const myPendingPayments = data?.my_pending_payments ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">
          Operator Dashboard
        </h1>

        <p className="text-gray-600 mt-2">
          Welcome to the Operator Panel. Manage students, payments, and activities.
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
              Your Payments Awaiting Approval
            </p>

            <p className="text-2xl font-bold text-gray-900 mt-1">
              {loading ? "…" : myPendingPayments}
            </p>

            <p className="text-sm text-gray-500 mt-1">
              {myPendingPayments === 0
                ? "You have no payments waiting for admin approval."
                : "These payments were recorded by you and are waiting for admin verification."}
            </p>
          </div>
        </div>

        {myPendingPayments > 0 && (
          <div className="mt-4 pt-4 border-t border-gray-100">
            <p className="text-sm text-yellow-700">
              Payments remain pending until an admin approves them.
            </p>
          </div>
        )}
      </div>

      {/* Quick actions + recent payments */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-2">
            Quick Actions
          </h3>

          <div className="space-y-2">
            <a
              href="/operator/students"
              className="block text-blue-600 hover:text-blue-800"
            >
              → View Students
            </a>

            <a
              href="/operator/events"
              className="block text-blue-600 hover:text-blue-800"
            >
              → Manage Events
            </a>

            <a
              href="/operator/ledger"
              className="block text-blue-600 hover:text-blue-800"
            >
              → View Expenses
            </a>

            <a
              href="/operator/financial-dashboard"
              className="block text-blue-600 hover:text-blue-800"
            >
              → Financial Overview
            </a>
          </div>
        </div>

        <div className="md:col-span-2">
          <RecentPayments
            payments={data?.recent_payments || []}
          />
        </div>
      </div>
    </div>
  );
}