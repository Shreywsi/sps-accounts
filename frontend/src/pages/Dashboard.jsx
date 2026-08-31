import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Users,
  Wallet,
  Clock,
  ChevronRight,
} from "lucide-react";

import { getDashboardData } from "../api/fees";

import StatCard from "../components/dashboard/StatCard";
import RecentPayments from "../components/dashboard/RecentPayments";
import UnpaidStudents from "../features/dashboard/UnpaidStudents";

export default function Dashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDashboardData()
      .then((res) => {
        console.log("Dashboard data:", res.data);
        setData(res.data);
      })
      .catch((err) => {
        console.error("Dashboard error:", err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="text-gray-500">
        Loading dashboard...
      </div>
    );
  }

  const cards = [
    {
      title: "Total Students",
      value: data?.total_students ?? 0,
      icon: Users,
      onClick: () => navigate("/students"),
    },
    {
      title: "Financial",
      value: "View Dashboard",
      icon: Wallet,
      onClick: () => navigate("/financial-dashboard"),
    },
  ];

  const pendingPayments = data?.pending_payments ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-800">
          Dashboard
        </h1>

        <p className="text-sm text-gray-500">
          School financial overview
        </p>
      </div>

      {/* Main dashboard cards */}
      <div
        className="
          grid
          grid-cols-1
          md:grid-cols-2
          gap-5
        "
      >
        {cards.map((card) => (
          <StatCard
            key={card.title}
            title={card.title}
            value={card.value}
            icon={card.icon}
            onClick={card.onClick}
          />
        ))}
      </div>

      {/* Fee payment approval section */}
      <div
        className="
          bg-white
          border
          border-yellow-200
          rounded-lg
          p-5
          cursor-pointer
          hover:border-yellow-400
          hover:bg-yellow-50
          transition
        "
        onClick={() => navigate("/admin/fee-review")}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-yellow-100 rounded-lg">
              <Clock
                size={24}
                className="text-yellow-700"
              />
            </div>

            <div>
              <p className="text-sm text-gray-500">
                Fee Payments Awaiting Approval
              </p>

              <p className="text-2xl font-bold text-gray-900 mt-1">
                {pendingPayments}
              </p>

              <p className="text-sm text-gray-500 mt-1">
                {pendingPayments === 0
                  ? "No fee payments are waiting for review."
                  : "Operator-recorded payments are waiting for admin verification."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-blue-600 font-medium">
            <span>Review Payments</span>
            <ChevronRight size={20} />
          </div>
        </div>
      </div>

      <UnpaidStudents />

      <RecentPayments
        payments={data?.recent_payments || []}
      />
    </div>
  );
}