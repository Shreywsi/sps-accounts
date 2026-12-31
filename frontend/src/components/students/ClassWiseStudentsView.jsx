import { Fragment, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  IndianRupee,
  Search,
  User,
} from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../../context/AuthContext";
import { getClassFeeOverview } from "../../api/fees";
import { getClasses } from "../../api/academics";

function formatInr(val) {
  return `₹${Number(val || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;
}

function FeeStatusCell({ status, paid, expected, due }) {
  if (status === "N/A") {
    return <span className="text-xs text-gray-400">N/A</span>;
  }
  if (status === "PAID") {
    return (
      <div className="space-y-0.5">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700">
          <CheckCircle2 size={11} />
          Paid
        </span>
        <p className="text-[11px] text-gray-500">{formatInr(paid)}</p>
      </div>
    );
  }
  if (status === "PARTIAL") {
    return (
      <div className="space-y-0.5">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
          <Clock size={11} />
          Partial
        </span>
        <p className="text-[11px] text-amber-800">
          Due {formatInr(due)}
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-0.5">
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-700">
        <AlertCircle size={11} />
        Unpaid
      </span>
      <p className="text-[11px] text-rose-700">
        {formatInr(due || expected)}
      </p>
    </div>
  );
}

export default function ClassWiseStudentsView() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [meta, setMeta] = useState({
    session_label: "",
    fee_due_day: 10,
    late_fee_per_day: 10,
  });
  const [loading, setLoading] = useState(true);

  const [selectedClassId, setSelectedClassId] = useState("ALL");
  const [search, setSearch] = useState("");
  const [dueFilter, setDueFilter] = useState("ALL"); // ALL | DUE | PAID
  const [selectedMonth, setSelectedMonth] = useState(null); // { studentId, monthObj }

  const loadData = async () => {
    try {
      setLoading(true);
      const [clsRes, overviewRes] = await Promise.all([
        getClasses(),
        getClassFeeOverview(),
      ]);
      setClasses(clsRes.data.results || clsRes.data || []);
      setStudents(overviewRes.data.students || []);
      setMeta({
        session_label: overviewRes.data.session_label || "",
        fee_due_day: overviewRes.data.fee_due_day ?? 10,
        late_fee_per_day: overviewRes.data.late_fee_per_day ?? 10,
      });
    } catch {
      toast.error("Failed to load class-wise student fee overview.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (
        selectedClassId !== "ALL" &&
        String(s.school_class || "") !== String(selectedClassId)
      ) {
        return false;
      }
      if (dueFilter === "DUE" && s.total_due <= 0) return false;
      if (dueFilter === "PAID" && s.total_due > 0) return false;
      if (!q) return true;
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.admission_no.toLowerCase().includes(q) ||
        String(s.roll_number || "").includes(q)
      );
    });
  }, [students, selectedClassId, dueFilter, search]);

  const summary = useMemo(() => {
    const totalDue = filteredStudents.reduce((s, st) => s + st.total_due, 0);
    const withDues = filteredStudents.filter((st) => st.total_due > 0).length;
    return {
      count: filteredStudents.length,
      withDues,
      totalDue,
    };
  }, [filteredStudents]);

  return (
    <div className="space-y-5">
      {/* Class Filter & Search */}
      <div className="bg-white rounded-xl border p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-gray-800">
              Class-Wise Fee Status{" "}
              {meta.session_label ? `(${meta.session_label})` : ""}
            </h2>
            <p className="text-xs text-gray-500">
              Due day: {meta.fee_due_day}th of each month · Late fee:{" "}
              {formatInr(meta.late_fee_per_day)}/day
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="px-2.5 py-1 rounded-md bg-gray-100 text-gray-700 font-medium">
              Students: {summary.count}
            </span>
            <span className="px-2.5 py-1 rounded-md bg-rose-50 text-rose-700 font-medium">
              With Dues: {summary.withDues} ({formatInr(summary.totalDue)})
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedClassId("ALL")}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
              selectedClassId === "ALL"
                ? "bg-blue-600 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            All Students ({students.length})
          </button>

          {classes.map((cls) => {
            const count = students.filter(
              (s) => String(s.school_class || "") === String(cls.id)
            ).length;
            const active = String(selectedClassId) === String(cls.id);
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => setSelectedClassId(cls.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                  active
                    ? "bg-blue-600 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                }`}
              >
                {cls.name} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student by name, admission no, or roll no..."
              className="w-full pl-9 pr-3 py-2 border rounded-lg text-sm"
            />
          </div>

          <select
            value={dueFilter}
            onChange={(e) => setDueFilter(e.target.value)}
            className="px-3 py-2 border rounded-lg text-sm bg-white"
          >
            <option value="ALL">All Students</option>
            <option value="DUE">Has Pending Dues</option>
            <option value="PAID">All Dues Cleared</option>
          </select>
        </div>

        {/* Status Legend */}
        <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] text-gray-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            Paid
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            Unpaid / Overdue (+Late Fee)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            Partial
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-gray-300" />
            Upcoming / Not Due Yet
          </span>
        </div>
      </div>

      {/* Student-by-Student Fee Grid */}
      {loading ? (
        <div className="bg-white rounded-xl border p-8 text-center text-sm text-gray-500">
          Loading class-wise student fee details...
        </div>
      ) : filteredStudents.length === 0 ? (
        <div className="bg-white rounded-xl border p-8 text-center text-sm text-gray-500">
          No students match the selected class or filter.
        </div>
      ) : (
        <div className="bg-white rounded-xl border overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 border-b text-[11px] uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3 min-w-[200px]">Student</th>
                  <th className="px-3 py-3 min-w-[100px]">Annual Fee</th>
                  <th className="px-3 py-3 min-w-[115px]">Registration Fee</th>
                  <th className="px-3 py-3 min-w-[95px]">Cab Fee</th>
                  <th className="px-3 py-3 min-w-[420px]">12-Month Fee</th>
                  <th className="px-4 py-3 text-right min-w-[120px]">Total Due</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredStudents.map((student) => {
                  const focused =
                    selectedMonth?.studentId === student.id
                      ? selectedMonth.monthObj
                      : null;

                  return (
                    <Fragment key={student.id}>
                      <tr className="hover:bg-gray-50/70 align-top">
                        {/* Student */}
                        <td className="px-4 py-3">
                          <div
                            onClick={() => navigate(`/students/${student.id}`)}
                            className="flex items-center gap-2.5 cursor-pointer group"
                          >
                            {student.photo ? (
                              <img
                                src={student.photo}
                                alt={student.full_name}
                                className="w-9 h-9 rounded-full object-cover border shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                                <User size={16} />
                              </div>
                            )}
                            <div>
                              <p className="font-semibold text-gray-900 group-hover:text-blue-600">
                                {student.full_name}
                              </p>
                              <p className="text-[11px] text-gray-500">
                                {student.school_class_name}
                                {student.section_name
                                  ? ` (${student.section_name})`
                                  : ""}{" "}
                                · {student.admission_no}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Annual Fee */}
                        <td className="px-3 py-3">
                          <FeeStatusCell
                            status={student.annual_status}
                            paid={student.annual_paid}
                            expected={student.annual_expected}
                            due={student.annual_due}
                          />
                        </td>

                        {/* Registration Fee */}
                        <td className="px-3 py-3">
                          <FeeStatusCell
                            status={student.registration_status}
                            paid={student.one_time_paid}
                            expected={student.one_time_expected}
                            due={student.one_time_due}
                          />
                        </td>

                        {/* Cab Fee */}
                        <td className="px-3 py-3">
                          <FeeStatusCell
                            status={student.cab_status}
                            paid={student.cab_paid}
                            expected={student.cab_expected}
                            due={student.cab_due}
                          />
                        </td>

                        {/* 12-Month Fee Grid */}
                        <td className="px-3 py-3">
                          <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                            {student.months.map((m) => {
                              let cls =
                                "bg-gray-100 text-gray-500 border-gray-200";
                              if (m.status === "PAID") {
                                cls =
                                  "bg-emerald-50 text-emerald-700 border-emerald-200";
                              } else if (m.status === "OVERDUE") {
                                cls =
                                  "bg-rose-50 text-rose-700 border-rose-300";
                              } else if (m.status === "PARTIAL") {
                                cls =
                                  "bg-amber-50 text-amber-800 border-amber-300";
                              }

                              const isPicked =
                                focused?.year === m.year &&
                                focused?.month === m.month;

                              return (
                                <button
                                  key={`${m.year}-${m.month}`}
                                  type="button"
                                  onClick={() =>
                                    setSelectedMonth(
                                      isPicked
                                        ? null
                                        : { studentId: student.id, monthObj: m }
                                    )
                                  }
                                  className={`px-1.5 py-1 rounded border text-[11px] font-medium text-center cursor-pointer transition ${cls} ${
                                    isPicked ? "ring-2 ring-blue-500" : ""
                                  }`}
                                  title={`${m.month_name} ${m.year}: ${m.status}`}
                                >
                                  <div>{m.short_name}</div>
                                  {m.late_fee > 0 && (
                                    <div className="text-[9px] font-bold leading-tight">
                                      +{formatInr(m.late_fee)}
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </td>

                        {/* Total Due */}
                        <td className="px-4 py-3 text-right">
                          {student.total_due > 0 ? (
                            <div>
                              <p className="font-bold text-rose-700">
                                {formatInr(student.total_due)}
                              </p>
                              {student.total_late_fee > 0 && (
                                <p className="text-[10px] text-rose-600">
                                  incl. {formatInr(student.total_late_fee)} late
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
                              Cleared
                            </span>
                          )}
                        </td>
                      </tr>

                      {/* Clicked Month Detail Row */}
                      {focused && (
                        <tr className="bg-blue-50/50">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div className="text-xs space-y-0.5">
                                <p className="font-semibold text-gray-900">
                                  {student.full_name} — {focused.month_name}{" "}
                                  {focused.year} (
                                  {focused.status === "PAID"
                                    ? "Paid"
                                    : focused.status === "OVERDUE"
                                      ? "Not Paid"
                                      : focused.status === "PARTIAL"
                                        ? "Partially Paid"
                                        : focused.status === "NO_FEE"
                                          ? "No Fee Assigned"
                                          : "Upcoming"}
                                  )
                                </p>
                                <p className="text-gray-600">
                                  Fee: {formatInr(focused.expected_amount)} ·
                                  Paid: {formatInr(focused.amount_paid)} · Base
                                  Due: {formatInr(focused.base_due)}
                                  {focused.days_late > 0 && (
                                    <span className="text-rose-700 font-medium">
                                      {" "}
                                      + Late Fee: {formatInr(focused.late_fee)}{" "}
                                      ({focused.days_late} days)
                                    </span>
                                  )}
                                  {focused.total_needed > 0 && (
                                    <span className="font-bold text-gray-900">
                                      {" "}
                                      → Total Needed:{" "}
                                      {formatInr(focused.total_needed)}
                                    </span>
                                  )}
                                </p>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate(`/students/${student.id}`)
                                  }
                                  className="px-3 py-1.5 rounded-lg border bg-white text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
                                >
                                  Full Ledger
                                </button>
                                {focused.base_due > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate(
                                        user?.role === "OPERATOR"
                                          ? "/operator/fee-sheet"
                                          : "/fee-sheet"
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
                                  >
                                    <IndianRupee size={13} />
                                    Collect Fee
                                  </button>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
