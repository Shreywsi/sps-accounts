import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  FolderOpen,
  Lock,
  Paperclip,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Unlock,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext";
import { getClasses } from "../api/academics";
import {
  approveFeeEditRequest,
  approvePayment,
  createFeeEditRequest,
  deleteFeeReceipt,
  getClassFeeOverview,
  getFeeEditRequests,
  getFeeReceipts,
  rejectFeeEditRequest,
  rejectPayment,
  saveFeeSheet,
  undoApprovePayment,
  uploadFeeReceipt,
} from "../api/fees";

function formatInr(val) {
  return `₹${Number(val || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  })}`;
}

function cellKey(studentId, colKey) {
  return `${studentId}::${colKey}`;
}

const METHOD_LABELS = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  bank: "Bank",
  cheque: "Cheque",
  mix: "Mix",
};

export default function StudentFeeSheet() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";

  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [editRequests, setEditRequests] = useState([]);
  const [meta, setMeta] = useState({
    session_label: "",
    fee_due_day: 10,
    late_fee_per_day: 10,
  });
  const [loading, setLoading] = useState(true);

  const [selectedClassId, setSelectedClassId] = useState("ALL");
  const [search, setSearch] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");

  // Dirty cell edits: { "studentId::colKey": { student_id, fee_type, year?, month?, amount } }
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(false);

  // Receipt folder modal
  const [receiptStudent, setReceiptStudent] = useState(null);
  const [receipts, setReceipts] = useState([]);
  const [receiptLabel, setReceiptLabel] = useState("");
  const [receiptFile, setReceiptFile] = useState(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  // Edit-request modal (for approved/locked cells)
  const [requestTarget, setRequestTarget] = useState(null); // { paymentId, label }
  const [requestReason, setRequestReason] = useState("");
  const [submittingReq, setSubmittingReq] = useState(false);

  // Cell refs for Excel-like keyboard navigation (Arrow keys / Enter)
  const cellRefs = useRef({});

  const loadData = async () => {
    try {
      setLoading(true);
      const [clsRes, overviewRes, reqRes] = await Promise.all([
        getClasses(),
        getClassFeeOverview(),
        getFeeEditRequests({ status: "PENDING" }),
      ]);
      setClasses(clsRes.data.results || clsRes.data || []);
      setStudents(overviewRes.data.students || []);
      setEditRequests(reqRes.data.results || reqRes.data || []);
      setMeta({
        session_label: overviewRes.data.session_label || "",
        fee_due_day: overviewRes.data.fee_due_day ?? 10,
        late_fee_per_day: overviewRes.data.late_fee_per_day ?? 10,
      });
    } catch {
      toast.error("Failed to load fee sheet.");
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
      if (!q) return true;
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.admission_no.toLowerCase().includes(q) ||
        String(s.roll_number || "").includes(q)
      );
    });
  }, [students, selectedClassId, search]);

  const monthColumns = useMemo(() => {
    if (students.length === 0) return [];
    return students[0].months.map((m) => ({
      key: `M-${m.year}-${m.month}`,
      label: m.short_name,
      year: m.year,
      month: m.month,
    }));
  }, [students]);

  const allColKeys = useMemo(
    () => [
      "ANNUAL",
      "REGISTRATION",
      "CAB",
      ...monthColumns.map((m) => m.key),
    ],
    [monthColumns]
  );

  const handleCellChange = (studentId, colKey, feeType, rawVal, extra = {}, currentMethod = null) => {
    const key = cellKey(studentId, colKey);
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        student_id: studentId,
        fee_type: feeType,
        amount: rawVal,
        payment_method: prev[key]?.payment_method || currentMethod || paymentMethod,
        ...extra,
      },
    }));
  };

  const handleCellMethodChange = (studentId, colKey, feeType, method, currentAmount, extra = {}) => {
    const key = cellKey(studentId, colKey);
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        student_id: studentId,
        fee_type: feeType,
        amount: prev[key]?.amount ?? currentAmount ?? "0",
        payment_method: method,
        ...extra,
      },
    }));
  };

  const handleCellKeyDown = (e, rowIdx, colIdx) => {
    let nextRow = rowIdx;
    let nextCol = colIdx;
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      nextRow = Math.min(filteredStudents.length - 1, rowIdx + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      nextRow = Math.max(0, rowIdx - 1);
    } else if (e.key === "ArrowRight") {
      if (e.target.selectionStart === e.target.value?.length) {
        e.preventDefault();
        nextCol = Math.min(allColKeys.length - 1, colIdx + 1);
      } else {
        return;
      }
    } else if (e.key === "ArrowLeft") {
      if (e.target.selectionStart === 0) {
        e.preventDefault();
        nextCol = Math.max(0, colIdx - 1);
      } else {
        return;
      }
    } else {
      return;
    }

    const targetStudent = filteredStudents[nextRow];
    const targetCol = allColKeys[nextCol];
    if (targetStudent && targetCol) {
      const ref = cellRefs.current[cellKey(targetStudent.id, targetCol)];
      if (ref) ref.focus();
    }
  };

  const dirtyCount = Object.keys(drafts).length;

  const handleSaveSheet = async () => {
    if (dirtyCount === 0) {
      toast("No changes to save.");
      return;
    }
    const entries = Object.values(drafts).map((d) => ({
      ...d,
      amount: d.amount === "" ? "0" : d.amount,
    }));
    setSaving(true);
    try {
      await saveFeeSheet(entries);
      setDrafts({});
      toast.success("Saved and sent to admin for approval.");
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to save fee sheet.");
    } finally {
      setSaving(false);
    }
  };

  const handleApproveCell = async (paymentId, label) => {
    try {
      await approvePayment(paymentId);
      toast.success(`${label} approved and locked.`);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Could not approve payment.");
    }
  };

  const handleRejectCell = async (paymentId, label) => {
    const reason = window.prompt(`Question / reason for ${label} (will notify accountant):`);
    if (!reason || !reason.trim()) return;
    try {
      await rejectPayment(paymentId, reason.trim());
      toast.success(`Question/rejection sent for ${label}.`);
      await loadData();
    } catch {
      toast.error("Could not send question/rejection.");
    }
  };

  const handleUndoApproveCell = async (paymentId, label) => {
    if (!window.confirm(`Undo approval for ${label}? It will return to Pending.`)) {
      return;
    }
    try {
      await undoApprovePayment(paymentId);
      toast.success(`Approval undone for ${label}.`);
      await loadData();
    } catch {
      toast.error("Could not undo approval.");
    }
  };

  const openReceiptFolder = async (student) => {
    setReceiptStudent(student);
    setReceipts([]);
    try {
      const res = await getFeeReceipts(student.id);
      setReceipts(res.data.results || res.data || []);
    } catch {
      toast.error("Failed to load receipts.");
    }
  };

  const handleUploadReceipt = async (e) => {
    e.preventDefault();
    if (!receiptStudent || !receiptFile) return;
    setUploadingReceipt(true);
    try {
      const fd = new FormData();
      fd.append("student", receiptStudent.id);
      fd.append("file", receiptFile);
      fd.append("label", receiptLabel.trim() || receiptFile.name);
      await uploadFeeReceipt(fd);
      setReceiptLabel("");
      setReceiptFile(null);
      toast.success("Receipt uploaded.");
      const res = await getFeeReceipts(receiptStudent.id);
      setReceipts(res.data.results || res.data || []);
      await loadData();
    } catch {
      toast.error("Failed to upload receipt.");
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleDeleteReceipt = async (id) => {
    if (!window.confirm("Remove this receipt?")) return;
    try {
      await deleteFeeReceipt(id);
      setReceipts((prev) => prev.filter((r) => r.id !== id));
      await loadData();
    } catch {
      toast.error("Failed to remove receipt.");
    }
  };

  const handleSendEditRequest = async (e) => {
    e.preventDefault();
    if (!requestTarget || !requestReason.trim()) return;
    setSubmittingReq(true);
    try {
      await createFeeEditRequest({
        payment: requestTarget.paymentId,
        reason: requestReason.trim(),
      });
      setRequestTarget(null);
      setRequestReason("");
      toast.success("Edit access request sent to admin.");
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.[0] || "Could not send edit request.");
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleApproveEditRequest = async (id) => {
    try {
      await approveFeeEditRequest(id);
      toast.success("Edit request approved — cell unlocked.");
      await loadData();
    } catch {
      toast.error("Failed to approve request.");
    }
  };

  const handleRejectEditRequest = async (id) => {
    try {
      await rejectFeeEditRequest(id);
      toast.success("Edit request rejected.");
      await loadData();
    } catch {
      toast.error("Failed to reject request.");
    }
  };

  const renderCell = ({
    student,
    colKey,
    colIdx,
    rowIdx,
    feeType,
    paid,
    pending,
    due,
    status,
    pendingId,
    approvedId,
    extra = {},
    label,
    cellMethod = "cash",
    rejectedAmount = 0,
    rejectionReason = "",
  }) => {
    const key = cellKey(student.id, colKey);
    const hasDraft = key in drafts;
    const isApproved = status === "PAID" && approvedId && !pendingId;
    const isQuestioned = Boolean(rejectionReason) && !pendingId && !hasDraft;
    const displayValue = hasDraft
      ? drafts[key].amount
      : pending > 0
        ? String(pending)
        : paid > 0
          ? String(paid)
          : rejectedAmount > 0
            ? String(rejectedAmount)
            : "";
    const activeMethod = hasDraft
      ? drafts[key].payment_method
      : cellMethod || "cash";

    let bg = "bg-white";
    if (isApproved) bg = "bg-emerald-50/80";
    else if (pending > 0 || hasDraft) bg = "bg-amber-50/80";
    else if (isQuestioned || status === "OVERDUE") bg = "bg-rose-50/60";

    if (isAdmin) {
      const enteredAmt = pending > 0 ? pending : paid;
      return (
        <td
          key={colKey}
          className={`border border-gray-200 p-2 min-w-[110px] align-top ${bg}`}
        >
          {enteredAmt > 0 ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-gray-900">
                  {formatInr(enteredAmt)}
                </span>
                {isApproved && (
                  <Lock size={11} className="text-emerald-700 shrink-0" title="Approved & Locked" />
                )}
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 text-[9px] font-medium">
                  via {METHOD_LABELS[cellMethod] || cellMethod}
                </span>
                {pendingId ? (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleApproveCell(pendingId, `${student.full_name} (${label})`)
                      }
                      title="Approve & Lock"
                      className="text-emerald-600 hover:text-emerald-800 cursor-pointer"
                    >
                      <CheckCircle2 size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleRejectCell(pendingId, `${student.full_name} (${label})`)
                      }
                      title="Question / Reject"
                      className="text-rose-600 hover:text-rose-800 cursor-pointer"
                    >
                      <XCircle size={13} />
                    </button>
                  </div>
                ) : isApproved ? (
                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-[9px] text-emerald-700 font-medium">Approved</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleUndoApproveCell(approvedId, `${student.full_name} (${label})`)
                      }
                      title="Undo Approval"
                      className="inline-flex items-center gap-0.5 text-[9px] text-amber-700 hover:text-amber-900 font-medium cursor-pointer"
                    >
                      <RotateCcw size={10} />
                      Undo
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-gray-400">
              {isQuestioned ? (
                <div className="space-y-0.5">
                  <span className="inline-block px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[9px] font-semibold">
                    Questioned ({formatInr(rejectedAmount)})
                  </span>
                  <p className="text-[10px] text-rose-700 leading-tight" title={rejectionReason}>
                    {rejectionReason}
                  </p>
                </div>
              ) : (
                <>
                  <span>—</span>
                  {due > 0 && (
                    <p className="text-[10px] text-rose-600 mt-0.5">
                      Due {formatInr(due)}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </td>
      );
    }

    return (
      <td
        key={colKey}
        className={`border border-gray-200 p-1 min-w-[104px] align-top ${bg}`}
      >
        <div className="flex items-center gap-1">
          <input
            ref={(el) => {
              cellRefs.current[key] = el;
            }}
            type="number"
            min="0"
            step="1"
            disabled={isApproved}
            value={displayValue}
            placeholder={due > 0 ? String(due) : "0"}
            onChange={(e) =>
              handleCellChange(student.id, colKey, feeType, e.target.value, extra, activeMethod)
            }
            onKeyDown={(e) => handleCellKeyDown(e, rowIdx, colIdx)}
            className={`w-full px-1.5 py-1 text-xs text-right rounded border focus:outline-none focus:ring-1 focus:ring-blue-500 ${
              isApproved
                ? "bg-transparent border-transparent text-emerald-800 font-semibold cursor-not-allowed"
                : "bg-white border-gray-200"
            }`}
          />
          {isApproved && (
            <button
              type="button"
              onClick={() =>
                setRequestTarget({
                  paymentId: approvedId,
                  label: `${student.full_name} — ${label}`,
                })
              }
              title="Approved & Locked. Click to request edit access."
              className="text-emerald-700 hover:text-amber-700 shrink-0 cursor-pointer"
            >
              <Lock size={12} />
            </button>
          )}
        </div>

        {/* Per-payment method selector (or locked method badge) */}
        <div className="mt-1 flex items-center justify-between gap-1">
          {isApproved ? (
            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-semibold">
              {METHOD_LABELS[activeMethod] || activeMethod}
            </span>
          ) : (
            <select
              value={activeMethod}
              onChange={(e) =>
                handleCellMethodChange(
                  student.id,
                  colKey,
                  feeType,
                  e.target.value,
                  displayValue,
                  extra
                )
              }
              className="w-full px-1 py-0.5 text-[10px] border border-gray-200 rounded bg-white text-gray-700"
              title="Payment mode for this entry"
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="mix">Mix</option>
              <option value="bank">Bank</option>
              <option value="cheque">Cheque</option>
            </select>
          )}
        </div>

        {/* Sub-info: Pending admin actions, admin question, or due hint */}
        <div className="mt-0.5 px-0.5 text-[10px]">
          {isQuestioned ? (
            <div className="text-rose-700 leading-tight">
              <span className="font-semibold">Admin Doubt:</span>{" "}
              <span>{rejectionReason}</span>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              {pending > 0 && !hasDraft ? (
                <span className="text-amber-800 font-medium">Pending</span>
              ) : isApproved ? (
                <span className="text-emerald-700">Locked</span>
              ) : due > 0 ? (
                <span className="text-rose-600">Due {formatInr(due)}</span>
              ) : (
                <span className="text-gray-400">—</span>
              )}
            </div>
          )}
        </div>
      </td>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">
            Student Fee Sheet {meta.session_label ? `(${meta.session_label})` : ""}
          </h1>
          <p className="text-sm text-gray-500">
            {isAdmin
              ? "Review accountant-entered fee amounts and payment modes. Approve to lock, or question/reject if you have any doubt."
              : "Excel-style entry: type paid amounts directly, choose Cash/UPI/Card/Mix, attach optional receipts, and send to admin for approval."}
          </p>
        </div>

        {!isAdmin && (
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="px-3 py-2 border rounded-lg text-sm bg-white"
              title="Default payment method for new entries"
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="mix">Mix (Cash + Digital)</option>
              <option value="bank">Bank Transfer</option>
              <option value="cheque">Cheque</option>
            </select>

            <button
              type="button"
              onClick={handleSaveSheet}
              disabled={saving || dirtyCount === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              <Save size={16} />
              {saving
                ? "Saving..."
                : dirtyCount > 0
                  ? `Save & Send to Admin (${dirtyCount})`
                  : "Save & Send to Admin"}
            </button>
          </div>
        )}
      </div>

      {/* Admin: Pending Edit Access Requests */}
      {isAdmin && editRequests.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2">
          <p className="text-sm font-semibold text-amber-900 flex items-center gap-2">
            <Unlock size={16} />
            Fee Edit Access Requests ({editRequests.length})
          </p>
          {editRequests.map((req) => (
            <div
              key={req.id}
              className="bg-white border border-amber-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="text-xs">
                <p className="font-semibold text-gray-900">
                  {req.student_name} — {req.payment_type} ({formatInr(req.payment_amount)})
                </p>
                <p className="text-gray-600">
                  Requested by {req.requested_by_name}: &ldquo;{req.reason}&rdquo;
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleApproveEditRequest(req.id)}
                  className="px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 cursor-pointer"
                >
                  Approve &amp; Unlock
                </button>
                <button
                  type="button"
                  onClick={() => handleRejectEditRequest(req.id)}
                  className="px-3 py-1.5 rounded-md border text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Class Filter & Search */}
      <div className="bg-white rounded-xl border p-4 space-y-3">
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
            All Classes ({students.length})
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

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student name or admission no..."
              className="w-full pl-9 pr-3 py-2 border rounded-lg text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-600">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-emerald-200 border border-emerald-400" />
              Approved (Locked)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-amber-200 border border-amber-400" />
              Pending / Unsaved
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-rose-200 border border-rose-400" />
              Overdue
            </span>
          </div>
        </div>
      </div>

      {/* Excel-like Spreadsheet Grid */}
      {loading ? (
        <div className="bg-white rounded-xl border p-8 text-center text-sm text-gray-500">
          Loading spreadsheet...
        </div>
      ) : (
        <div className="bg-white rounded-xl border overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-gray-100 text-gray-700 font-semibold">
                  <th className="sticky left-0 z-10 bg-gray-100 border border-gray-200 px-3 py-2.5 text-left min-w-[190px]">
                    Student Name
                  </th>
                  <th className="border border-gray-200 px-2 py-2.5 text-center">
                    Annual
                  </th>
                  <th className="border border-gray-200 px-2 py-2.5 text-center">
                    Registration
                  </th>
                  <th className="border border-gray-200 px-2 py-2.5 text-center">
                    Cab
                  </th>
                  {monthColumns.map((mc) => (
                    <th
                      key={mc.key}
                      className="border border-gray-200 px-2 py-2.5 text-center"
                    >
                      {mc.label}
                    </th>
                  ))}
                  <th className="border border-gray-200 px-2 py-2.5 text-center min-w-[90px]">
                    Receipts
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((student, rowIdx) => (
                  <tr key={student.id} className="hover:bg-blue-50/20">
                    {/* Sticky Student Name */}
                    <td className="sticky left-0 z-10 bg-white border border-gray-200 px-3 py-2 align-top">
                      <p className="font-semibold text-gray-900 truncate max-w-[175px]">
                        {student.full_name}
                      </p>
                      <p className="text-[10px] text-gray-500">
                        {student.school_class_name} · {student.admission_no}
                      </p>
                    </td>

                    {renderCell({
                      student,
                      colKey: "ANNUAL",
                      colIdx: 0,
                      rowIdx,
                      feeType: "ANNUAL",
                      paid: student.annual_paid,
                      pending: student.annual_pending,
                      due: student.annual_due,
                      status: student.annual_status,
                      pendingId: student.annual_pending_id,
                      approvedId: student.annual_approved_id,
                      cellMethod: student.annual_method,
                      rejectedAmount: student.annual_rejected_amount,
                      rejectionReason: student.annual_rejection_reason,
                      label: "Annual Fee",
                    })}

                    {renderCell({
                      student,
                      colKey: "REGISTRATION",
                      colIdx: 1,
                      rowIdx,
                      feeType: "REGISTRATION",
                      paid: student.one_time_paid,
                      pending: student.registration_pending,
                      due: student.one_time_due,
                      status: student.registration_status,
                      pendingId: student.registration_pending_id,
                      approvedId: student.registration_approved_id,
                      cellMethod: student.registration_method,
                      rejectedAmount: student.registration_rejected_amount,
                      rejectionReason: student.registration_rejection_reason,
                      label: "Registration Fee",
                    })}

                    {renderCell({
                      student,
                      colKey: "CAB",
                      colIdx: 2,
                      rowIdx,
                      feeType: "CAB",
                      paid: student.cab_paid,
                      pending: student.cab_pending,
                      due: student.cab_due,
                      status: student.cab_status,
                      pendingId: student.cab_pending_id,
                      approvedId: student.cab_approved_id,
                      cellMethod: student.cab_method,
                      rejectedAmount: student.cab_rejected_amount,
                      rejectionReason: student.cab_rejection_reason,
                      label: "Cab Fee",
                    })}

                    {student.months.map((m, mIdx) =>
                      renderCell({
                        student,
                        colKey: `M-${m.year}-${m.month}`,
                        colIdx: 3 + mIdx,
                        rowIdx,
                        feeType: "MONTHLY",
                        paid: m.amount_paid,
                        pending: m.pending_amount,
                        due: m.base_due,
                        status: m.status,
                        pendingId: m.pending_payment_id,
                        approvedId: m.approved_payment_id,
                        cellMethod: m.payment_method,
                        rejectedAmount: m.rejected_amount,
                        rejectionReason: m.rejection_reason,
                        extra: { year: m.year, month: m.month },
                        label: `${m.short_name} ${m.year}`,
                      })
                    )}

                    {/* Optional Receipt Folder */}
                    <td className="border border-gray-200 p-1.5 text-center align-middle">
                      <button
                        type="button"
                        onClick={() => openReceiptFolder(student)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-gray-200 bg-gray-50 hover:bg-blue-50 hover:border-blue-300 text-[11px] font-medium text-gray-700 cursor-pointer"
                      >
                        <FolderOpen size={12} className="text-blue-600" />
                        <span>{student.receipts_count || 0}</span>
                      </button>
                    </td>
                  </tr>
                ))}

                {filteredStudents.length === 0 && (
                  <tr>
                    <td
                      colSpan={5 + monthColumns.length}
                      className="p-8 text-center text-gray-500"
                    >
                      No students found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Optional Receipt Folder Modal */}
      {receiptStudent && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">
                  Receipts Folder — {receiptStudent.full_name}
                </h3>
                <p className="text-xs text-gray-500">
                  Optional: attach scanned receipts or payment proofs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptStudent(null)}
                className="text-gray-400 hover:text-gray-700"
              >
                <X size={20} />
              </button>
            </div>

            {!isAdmin && (
              <form onSubmit={handleUploadReceipt} className="space-y-2 border-b pb-4">
                <input
                  type="text"
                  value={receiptLabel}
                  onChange={(e) => setReceiptLabel(e.target.value)}
                  placeholder="Receipt label (e.g. Sept + Cab Receipt)"
                  className="w-full px-3 py-2 border rounded-lg text-sm"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    required
                    onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                    className="flex-1 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={uploadingReceipt || !receiptFile}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    <Upload size={14} />
                    {uploadingReceipt ? "Uploading..." : "Attach"}
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {receipts.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-4">
                  No receipts attached yet.
                </p>
              ) : (
                receipts.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between p-2.5 rounded-lg border text-xs"
                  >
                    <a
                      href={r.file_url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 text-blue-600 hover:underline font-medium"
                    >
                      <Paperclip size={14} />
                      <span>{r.label || "Receipt"}</span>
                    </a>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-gray-400">
                        {new Date(r.created_at).toLocaleDateString()}
                      </span>
                      {!isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteReceipt(r.id)}
                          className="text-gray-400 hover:text-red-600"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Request Edit Access Modal */}
      {requestTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">
                Request Access to Edit
              </h3>
              <button
                type="button"
                onClick={() => setRequestTarget(null)}
                className="text-gray-400 hover:text-gray-700"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSendEditRequest} className="space-y-4">
              <p className="text-xs text-gray-600">
                <span className="font-semibold">{requestTarget.label}</span> is
                approved and locked. Explain why you need to change it:
              </p>
              <textarea
                rows={3}
                required
                value={requestReason}
                onChange={(e) => setRequestReason(e.target.value)}
                placeholder="Reason for edit request..."
                className="w-full px-3 py-2 border rounded-lg text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRequestTarget(null)}
                  className="px-4 py-2 rounded-lg border text-sm text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReq}
                  className="px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700"
                >
                  {submittingReq ? "Sending..." : "Send Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
