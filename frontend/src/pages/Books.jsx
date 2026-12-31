import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Lock,
  Plus,
  Save,
  Trash2,
  Unlock,
  X,
  XCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext";
import {
  approveBookEditRequest,
  approveBookEntry,
  createBookClass,
  createBookEditRequest,
  deleteBookClass,
  getBookClasses,
  getBookEditRequests,
  rejectBookEditRequest,
  rejectBookEntry,
  updateBookEntry,
} from "../api/books";

function formatInr(val) {
  return `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function StatusBadge({ status }) {
  if (status === "APPROVED") {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700">
        <Lock size={11} />
        Approved
      </span>
    );
  }
  if (status === "REJECTED") {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-100 text-rose-700">
        <XCircle size={11} />
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
      <Clock size={11} />
      Pending
    </span>
  );
}

function BookSetCard({
  entry,
  label,
  isAdmin,
  onSaved,
  onRequestChange,
}) {
  const [quantity, setQuantity] = useState(String(entry.quantity ?? 0));
  const [costPerSet, setCostPerSet] = useState(String(entry.cost_per_set ?? "0"));
  const [notes, setNotes] = useState(entry.notes || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setQuantity(String(entry.quantity ?? 0));
    setCostPerSet(String(entry.cost_per_set ?? "0"));
    setNotes(entry.notes || "");
  }, [entry.id, entry.quantity, entry.cost_per_set, entry.notes, entry.status]);

  const isLocked = entry.status === "APPROVED";
  const liveTotal =
    Math.max(0, Number(quantity || 0)) * Math.max(0, Number(costPerSet || 0));

  const isDirty =
    String(entry.quantity ?? 0) !== String(quantity) ||
    Number(entry.cost_per_set ?? 0) !== Number(costPerSet || 0) ||
    (entry.notes || "") !== notes;

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateBookEntry(entry.id, {
        quantity: Number(quantity || 0),
        cost_per_set: costPerSet === "" ? "0.00" : costPerSet,
        notes,
      });
      toast.success(`${label} saved.`);
      await onSaved();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Could not save entry.");
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async () => {
    try {
      await approveBookEntry(entry.id);
      toast.success(`${label} approved and locked.`);
      await onSaved();
    } catch {
      toast.error("Failed to approve.");
    }
  };

  const handleReject = async () => {
    const reason = window.prompt(`Reason for rejecting ${label}:`);
    if (!reason || !reason.trim()) return;
    try {
      await rejectBookEntry(entry.id, reason.trim());
      toast.success(`${label} rejected.`);
      await onSaved();
    } catch {
      toast.error("Failed to reject.");
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className={`rounded-xl border p-4 space-y-4 ${
        isLocked ? "bg-gray-50/70 border-emerald-200" : "bg-white border-gray-200"
      }`}
    >
      <div className="flex items-center justify-between">
        <h4 className="font-semibold text-gray-900">{label}</h4>
        <StatusBadge status={entry.status} />
      </div>

      {entry.status === "REJECTED" && entry.rejection_reason && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <span className="font-semibold">Rejected:</span> {entry.rejection_reason}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">
            Number of Sets
          </label>
          <input
            type="number"
            min="0"
            disabled={isLocked}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg text-sm bg-white disabled:bg-gray-100 disabled:text-gray-600"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">
            Cost per Set (₹)
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            disabled={isLocked}
            value={costPerSet}
            onChange={(e) => setCostPerSet(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg text-sm bg-white disabled:bg-gray-100 disabled:text-gray-600"
          />
        </div>
      </div>

      <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-blue-50/70 border border-blue-100">
        <span className="text-xs font-medium text-blue-900">Total Money</span>
        <span className="text-base font-bold text-blue-900">
          {formatInr(liveTotal)}
        </span>
      </div>

      <div>
        <input
          type="text"
          disabled={isLocked}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional note (publisher / remarks)"
          className="w-full px-3 py-1.5 border rounded-lg text-xs bg-white disabled:bg-gray-100 disabled:text-gray-600"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
        {!isLocked ? (
          <button
            type="submit"
            disabled={saving}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer disabled:opacity-50 ${
              isDirty ? "bg-blue-600 hover:bg-blue-700" : "bg-gray-700 hover:bg-gray-800"
            }`}
          >
            <Save size={13} />
            {saving ? "Saving..." : "Save"}
          </button>
        ) : entry.has_pending_edit_request ? (
          <span className="text-xs text-amber-700 font-medium">
            Change requested (awaiting admin)
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onRequestChange(entry)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-400 bg-amber-50 text-amber-800 text-xs font-medium hover:bg-amber-100 cursor-pointer"
          >
            <Unlock size={13} />
            Request Change
          </button>
        )}

        {isAdmin && !isLocked && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleReject}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-300 text-rose-700 text-xs font-medium hover:bg-rose-50 cursor-pointer"
            >
              <XCircle size={13} />
              Reject
            </button>
            <button
              type="button"
              onClick={handleApprove}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 cursor-pointer"
            >
              <CheckCircle2 size={13} />
              Approve
            </button>
          </div>
        )}
      </div>
    </form>
  );
}

export default function Books() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";

  const [classes, setClasses] = useState([]);
  const [editRequests, setEditRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedClassId, setExpandedClassId] = useState(null);

  // Add class modal
  const [addClassOpen, setAddClassOpen] = useState(false);
  const [newClassName, setNewClassName] = useState("");
  const [addingClass, setAddingClass] = useState(false);

  // Change request modal
  const [requestEntry, setRequestEntry] = useState(null);
  const [requestReason, setRequestReason] = useState("");
  const [submittingRequest, setSubmittingRequest] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      const [clsRes, reqRes] = await Promise.all([
        getBookClasses(),
        getBookEditRequests({ status: "PENDING" }),
      ]);
      const clsList = clsRes.data.results || clsRes.data || [];
      setClasses(clsList);
      setEditRequests(reqRes.data.results || reqRes.data || []);
      if (clsList.length > 0 && !expandedClassId) {
        setExpandedClassId(clsList[0].id);
      }
    } catch {
      toast.error("Failed to load books.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const grandTotal = useMemo(() => {
    return classes.reduce((sum, cls) => {
      const clsSum = (cls.set_entries || []).reduce(
        (s, e) => s + Number(e.total_amount || 0),
        0
      );
      return sum + clsSum;
    }, 0);
  }, [classes]);

  const handleAddClass = async (e) => {
    e.preventDefault();
    if (!newClassName.trim()) return;
    setAddingClass(true);
    try {
      const res = await createBookClass({ name: newClassName.trim() });
      setNewClassName("");
      setAddClassOpen(false);
      toast.success("Class added.");
      await loadData();
      setExpandedClassId(res.data.id);
    } catch (err) {
      toast.error(err.response?.data?.name?.[0] || "Could not add class.");
    } finally {
      setAddingClass(false);
    }
  };

  const handleDeleteClass = async (cls, e) => {
    e.stopPropagation();
    if (!window.confirm(`Remove "${cls.name}" and its book entries?`)) return;
    try {
      await deleteBookClass(cls.id);
      toast.success("Class removed.");
      await loadData();
    } catch {
      toast.error("Failed to remove class.");
    }
  };

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    if (!requestEntry || !requestReason.trim()) return;
    setSubmittingRequest(true);
    try {
      await createBookEditRequest({
        entry: requestEntry.id,
        reason: requestReason.trim(),
      });
      setRequestEntry(null);
      setRequestReason("");
      toast.success("Change request sent to admin.");
      await loadData();
    } catch (err) {
      toast.error(
        err.response?.data?.[0] ||
          err.response?.data?.detail ||
          "Could not send change request."
      );
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleApproveEditRequest = async (reqId) => {
    try {
      await approveBookEditRequest(reqId);
      toast.success("Change request approved — entry unlocked.");
      await loadData();
    } catch {
      toast.error("Failed to approve request.");
    }
  };

  const handleRejectEditRequest = async (reqId) => {
    try {
      await rejectBookEditRequest(reqId);
      toast.success("Change request rejected.");
      await loadData();
    } catch {
      toast.error("Failed to reject request.");
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Books</h1>
          <p className="text-sm text-gray-500">
            Click any class to view or update its Hindi Set and Bengali Set.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="bg-white border rounded-xl px-4 py-2 text-right">
            <p className="text-[11px] text-gray-500 uppercase">Grand Total</p>
            <p className="text-base font-bold text-gray-900">
              {formatInr(grandTotal)}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setAddClassOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 cursor-pointer"
          >
            <Plus size={16} />
            Add Class
          </button>
        </div>
      </div>

      {/* Admin Change Requests */}
      {isAdmin && editRequests.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5">
          <p className="text-sm font-semibold text-amber-900 flex items-center gap-2">
            <Unlock size={16} />
            Change Requests ({editRequests.length})
          </p>
          {editRequests.map((req) => (
            <div
              key={req.id}
              className="bg-white border border-amber-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div>
                <p className="text-sm font-medium text-gray-900">
                  {req.entry_label}
                </p>
                <p className="text-xs text-gray-600">
                  {req.requested_by_name}: &ldquo;{req.reason}&rdquo;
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

      {/* Class Accordion List */}
      {loading ? (
        <div className="bg-white rounded-xl border p-8 text-center text-sm text-gray-500">
          Loading classes...
        </div>
      ) : classes.length === 0 ? (
        <div className="bg-white rounded-xl border p-8 text-center text-sm text-gray-500">
          No classes found. Click &ldquo;Add Class&rdquo; to create one.
        </div>
      ) : (
        <div className="space-y-3">
          {classes.map((cls) => {
            const isOpen = expandedClassId === cls.id;
            const hindi = cls.set_entries?.find((e) => e.language_set === "HINDI");
            const bengali = cls.set_entries?.find((e) => e.language_set === "BENGALI");
            const clsTotal =
              Number(hindi?.total_amount || 0) + Number(bengali?.total_amount || 0);

            return (
              <div
                key={cls.id}
                className={`bg-white rounded-xl border transition ${
                  isOpen ? "border-blue-300 shadow-sm" : "border-gray-200"
                }`}
              >
                {/* Class Header */}
                <div
                  onClick={() =>
                    setExpandedClassId(isOpen ? null : cls.id)
                  }
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 cursor-pointer hover:bg-gray-50/70 rounded-xl"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`p-2 rounded-lg ${
                        isOpen
                          ? "bg-blue-600 text-white"
                          : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      <BookOpen size={18} />
                    </div>
                    <div>
                      <h3 className="font-semibold text-gray-900">
                        {cls.name}
                      </h3>
                      <p className="text-xs text-gray-500">
                        Hindi: {hindi?.quantity ?? 0} sets ({formatInr(hindi?.total_amount)}) · Bengali:{" "}
                        {bengali?.quantity ?? 0} sets ({formatInr(bengali?.total_amount)})
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-sm font-bold text-gray-900">
                        {formatInr(clsTotal)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => handleDeleteClass(cls, e)}
                      className="p-1.5 text-gray-400 hover:text-red-600 rounded-md hover:bg-red-50"
                      title="Remove class"
                    >
                      <Trash2 size={15} />
                    </button>

                    {isOpen ? (
                      <ChevronDown size={18} className="text-blue-600" />
                    ) : (
                      <ChevronRight size={18} className="text-gray-400" />
                    )}
                  </div>
                </div>

                {/* Expanded Body: Side-by-Side Hindi Set & Bengali Set */}
                {isOpen && (
                  <div className="px-5 pb-5 pt-2 border-t bg-gray-50/40 rounded-b-xl">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {hindi && (
                        <BookSetCard
                          entry={hindi}
                          label="Hindi Set"
                          isAdmin={isAdmin}
                          onSaved={loadData}
                          onRequestChange={setRequestEntry}
                        />
                      )}
                      {bengali && (
                        <BookSetCard
                          entry={bengali}
                          label="Bengali Set"
                          isAdmin={isAdmin}
                          onSaved={loadData}
                          onRequestChange={setRequestEntry}
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add Class Modal */}
      {addClassOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">Add Class</h3>
              <button
                type="button"
                onClick={() => setAddClassOpen(false)}
                className="text-gray-400 hover:text-gray-700"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleAddClass} className="space-y-4">
              <input
                type="text"
                required
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="e.g. LKG, UKG, Class 11"
                className="w-full px-3 py-2 border rounded-lg text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddClassOpen(false)}
                  className="px-4 py-2 rounded-lg border text-sm text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingClass}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
                >
                  {addingClass ? "Adding..." : "Add Class"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Request Change Modal */}
      {requestEntry && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">
                Request Change
              </h3>
              <button
                type="button"
                onClick={() => setRequestEntry(null)}
                className="text-gray-400 hover:text-gray-700"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSubmitRequest} className="space-y-4">
              <p className="text-xs text-gray-600">
                <span className="font-semibold">
                  {requestEntry.book_class_name} — {requestEntry.language_set_label}
                </span>{" "}
                is approved and locked. Explain why it needs to be changed:
              </p>
              <textarea
                rows={3}
                required
                value={requestReason}
                onChange={(e) => setRequestReason(e.target.value)}
                placeholder="Reason for change..."
                className="w-full px-3 py-2 border rounded-lg text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRequestEntry(null)}
                  className="px-4 py-2 rounded-lg border text-sm text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRequest}
                  className="px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700"
                >
                  {submittingRequest ? "Sending..." : "Send Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
