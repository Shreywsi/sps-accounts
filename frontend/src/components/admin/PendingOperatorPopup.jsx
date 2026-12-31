import { useEffect, useState } from "react";
import { CheckCircle2, UserCheck, X, XCircle } from "lucide-react";
import toast from "react-hot-toast";
import API from "../../api/axios";
import { getStaffCategories } from "../../api/salary";

export default function PendingOperatorPopup() {
  const [pendingUsers, setPendingUsers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [dismissedIds, setDismissedIds] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [designation, setDesignation] = useState("Accountant");
  const [busy, setBusy] = useState(false);

  const checkPending = async () => {
    try {
      const [pendingRes, catRes] = await Promise.all([
        API.get("/auth/users/pending/"),
        getStaffCategories(),
      ]);
      const list = pendingRes.data || [];
      const cats = catRes.data.results || catRes.data || [];
      setPendingUsers(list);
      setCategories(cats);
      if (!selectedCategory && cats.length > 0) {
        const nonTeaching = cats.find((c) =>
          c.name.toLowerCase().includes("non-teaching")
        );
        setSelectedCategory((nonTeaching || cats[0]).id);
      }
    } catch {
      // ignore transient errors during background polling
    }
  };

  useEffect(() => {
    checkPending();
    const timer = setInterval(checkPending, 15000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = pendingUsers.find((u) => !dismissedIds.includes(u.id));
  if (!current) return null;

  const handleApprove = async () => {
    setBusy(true);
    try {
      await API.post(`/auth/users/${current.id}/approve/`, {
        category: selectedCategory || null,
        designation: designation.trim() || "Accountant",
      });
      toast.success(
        `${current.username} approved and added to Employees (${designation || "Accountant"}).`
      );
      window.dispatchEvent(new Event("staff:updated"));
      await checkPending();
    } catch {
      toast.error("Failed to approve operator.");
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    setBusy(true);
    try {
      await API.post(`/auth/users/${current.id}/revoke/`);
      toast.success(`${current.username} rejected.`);
      await checkPending();
    } catch {
      toast.error("Failed to reject operator.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-blue-100">
        <div className="bg-blue-600 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <UserCheck size={20} />
            <div>
              <h3 className="font-semibold text-sm">
                Operator Sign-In / Approval Request
              </h3>
              <p className="text-[11px] text-blue-100">
                {pendingUsers.length} pending request(s)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDismissedIds((prev) => [...prev, current.id])}
            className="text-blue-100 hover:text-white cursor-pointer"
            title="Dismiss for now"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="bg-gray-50 rounded-xl p-3.5 text-sm space-y-1 border">
            <p className="font-semibold text-gray-900">
              {current.first_name} {current.last_name}{" "}
              <span className="text-xs font-normal text-gray-500">
                (@{current.username})
              </span>
            </p>
            {current.email && (
              <p className="text-xs text-gray-600">Email: {current.email}</p>
            )}
            {current.phone && (
              <p className="text-xs text-gray-600">Phone: {current.phone}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Employee Category
              </label>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Role / Designation
              </label>
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g. Accountant, HR"
                className="w-full px-3 py-2 border rounded-lg text-sm"
              />
            </div>
          </div>

          <p className="text-[11px] text-gray-500">
            Approving will grant login access and automatically add this person
            to the Employees section. You can revoke access anytime from Employees.
          </p>

          <div className="flex items-center justify-end gap-2 pt-2 border-t">
            <button
              type="button"
              disabled={busy}
              onClick={handleReject}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-300 text-rose-700 text-xs font-medium hover:bg-rose-50 cursor-pointer disabled:opacity-50"
            >
              <XCircle size={14} />
              Reject
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleApprove}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 size={14} />
              Approve &amp; Add to Employees
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
