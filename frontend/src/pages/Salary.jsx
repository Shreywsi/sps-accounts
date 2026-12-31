import { useEffect, useMemo, useState } from "react";
import {
  Banknote,
  Briefcase,
  FolderPlus,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldOff,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import API from "../api/axios";
import {
  createEmployee,
  createStaffCategory,
  deleteEmployee,
  deleteStaffCategory,
  getEmployees,
  getStaffCategories,
  revokeEmployeeAccess,
  updateEmployee,
} from "../api/salary";

const EMPTY_FORM = {
  name: "",
  email: "",
  phone: "",
  designation: "",
  category: "",
  monthly_salary: "",
  joining_date: "",
  address: "",
  bank_account_no: "",
  ifsc_code: "",
  notes: "",
  is_active: true,
  extra_details: [],
};

function formatInr(amount) {
  const num = Number(amount || 0);
  return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function EmployeeAvatar({ employee, size = "md" }) {
  const dims = size === "lg" ? "w-16 h-16 text-xl" : "w-10 h-10 text-sm";
  if (employee?.photo_url) {
    return (
      <img
        src={employee.photo_url}
        alt={employee.name}
        className={`${dims} rounded-full object-cover border border-gray-200 shrink-0`}
      />
    );
  }
  const initials = (employee?.name || "?")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <div
      className={`${dims} rounded-full bg-blue-100 text-blue-700 font-semibold flex items-center justify-center shrink-0`}
    >
      {initials}
    </div>
  );
}

export default function Salary() {
  const [employees, setEmployees] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pendingOperators, setPendingOperators] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Employee create / edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [saving, setSaving] = useState(false);

  // Category manager modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newCatDesc, setNewCatDesc] = useState("");
  const [catSaving, setCatSaving] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      const [empRes, catRes, pendRes] = await Promise.all([
        getEmployees(),
        getStaffCategories(),
        API.get("/auth/users/pending/").catch(() => ({ data: [] })),
      ]);
      setEmployees(empRes.data.results || empRes.data || []);
      setCategories(catRes.data.results || catRes.data || []);
      setPendingOperators(pendRes.data || []);
    } catch {
      toast.error("Failed to load employees or categories.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const onUpdated = () => loadData();
    window.addEventListener("staff:updated", onUpdated);
    return () => window.removeEventListener("staff:updated", onUpdated);
  }, []);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      if (selectedCategory !== "ALL" && String(emp.category || "") !== String(selectedCategory)) {
        return false;
      }
      if (statusFilter === "ACTIVE" && !emp.is_active) return false;
      if (statusFilter === "INACTIVE" && emp.is_active) return false;
      if (!q) return true;
      return (
        emp.name?.toLowerCase().includes(q) ||
        emp.email?.toLowerCase().includes(q) ||
        emp.phone?.toLowerCase().includes(q) ||
        emp.designation?.toLowerCase().includes(q) ||
        emp.category_name?.toLowerCase().includes(q)
      );
    });
  }, [employees, selectedCategory, statusFilter, searchQuery]);

  const stats = useMemo(() => {
    const active = employees.filter((e) => e.is_active);
    const totalPayroll = active.reduce(
      (sum, e) => sum + Number(e.monthly_salary || 0),
      0
    );
    return {
      total: employees.length,
      active: active.length,
      totalPayroll,
      categories: categories.length,
    };
  }, [employees, categories]);

  const openCreateModal = () => {
    setEditingEmployee(null);
    setForm({
      ...EMPTY_FORM,
      category: selectedCategory !== "ALL" ? selectedCategory : "",
    });
    setPhotoFile(null);
    setPhotoPreview(null);
    setRemovePhoto(false);
    setModalOpen(true);
  };

  const openEmployeeModal = (emp) => {
    setEditingEmployee(emp);
    setForm({
      name: emp.name || "",
      email: emp.email || "",
      phone: emp.phone || "",
      designation: emp.designation || "",
      category: emp.category || "",
      monthly_salary: emp.monthly_salary ?? "",
      joining_date: emp.joining_date || "",
      address: emp.address || "",
      bank_account_no: emp.bank_account_no || "",
      ifsc_code: emp.ifsc_code || "",
      notes: emp.notes || "",
      is_active: emp.is_active ?? true,
      extra_details: Array.isArray(emp.extra_details)
        ? emp.extra_details.map((d) => ({ label: d.label || "", value: d.value || "" }))
        : [],
    });
    setPhotoFile(null);
    setPhotoPreview(emp.photo_url || null);
    setRemovePhoto(false);
    setModalOpen(true);
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
    setRemovePhoto(false);
  };

  const handleRemovePhoto = () => {
    setPhotoFile(null);
    setPhotoPreview(null);
    setRemovePhoto(true);
  };

  const addExtraDetailRow = () => {
    setForm((prev) => ({
      ...prev,
      extra_details: [...prev.extra_details, { label: "", value: "" }],
    }));
  };

  const updateExtraDetailRow = (idx, key, value) => {
    setForm((prev) => ({
      ...prev,
      extra_details: prev.extra_details.map((row, i) =>
        i === idx ? { ...row, [key]: value } : row
      ),
    }));
  };

  const removeExtraDetailRow = (idx) => {
    setForm((prev) => ({
      ...prev,
      extra_details: prev.extra_details.filter((_, i) => i !== idx),
    }));
  };

  const handleSaveEmployee = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Employee name is required.");
      return;
    }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("name", form.name.trim());
      fd.append("email", form.email.trim());
      fd.append("phone", form.phone.trim());
      fd.append("designation", form.designation.trim());
      fd.append("category", form.category || "");
      fd.append("monthly_salary", form.monthly_salary === "" ? "0" : String(form.monthly_salary));
      fd.append("joining_date", form.joining_date || "");
      fd.append("address", form.address.trim());
      fd.append("bank_account_no", form.bank_account_no.trim());
      fd.append("ifsc_code", form.ifsc_code.trim());
      fd.append("notes", form.notes.trim());
      fd.append("is_active", form.is_active ? "true" : "false");
      fd.append(
        "extra_details",
        JSON.stringify(form.extra_details.filter((d) => d.label.trim()))
      );

      if (photoFile) {
        fd.append("photo", photoFile);
      } else if (removePhoto) {
        fd.append("remove_photo", "true");
      }

      if (editingEmployee) {
        await updateEmployee(editingEmployee.id, fd);
        toast.success("Employee updated.");
      } else {
        await createEmployee(fd);
        toast.success("Employee added.");
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      const msg =
        err.response?.data?.detail ||
        err.response?.data?.monthly_salary?.[0] ||
        err.response?.data?.email?.[0] ||
        "Failed to save employee.";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEmployee = async (emp, e) => {
    if (e) e.stopPropagation();
    if (!window.confirm(`Delete employee "${emp.name}"? This cannot be undone.`)) {
      return;
    }
    try {
      await deleteEmployee(emp.id);
      toast.success("Employee deleted.");
      if (editingEmployee?.id === emp.id) {
        setModalOpen(false);
      }
      await loadData();
    } catch {
      toast.error("Failed to delete employee.");
    }
  };

  const handleRevokeAccess = async (emp, e) => {
    if (e) e.stopPropagation();
    if (
      !window.confirm(
        `Revoke operator login access for "${emp.name}" (@${emp.username})?`
      )
    ) {
      return;
    }
    try {
      await revokeEmployeeAccess(emp.id);
      toast.success(`Login access revoked for ${emp.name}.`);
      if (editingEmployee?.id === emp.id) {
        setModalOpen(false);
      }
      await loadData();
    } catch {
      toast.error("Failed to revoke access.");
    }
  };

  const handleApprovePendingOperator = async (op) => {
    const defaultCat =
      categories.find((c) => c.name.toLowerCase().includes("non-teaching")) ||
      categories[0];
    try {
      await API.post(`/auth/users/${op.id}/approve/`, {
        category: defaultCat?.id || null,
        designation: "Accountant",
      });
      toast.success(`${op.username} approved and added to Employees.`);
      await loadData();
    } catch {
      toast.error("Failed to approve operator.");
    }
  };

  const handleRejectPendingOperator = async (op) => {
    try {
      await API.post(`/auth/users/${op.id}/revoke/`);
      toast.success(`${op.username} rejected.`);
      await loadData();
    } catch {
      toast.error("Failed to reject operator.");
    }
  };

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setCatSaving(true);
    try {
      await createStaffCategory({
        name: newCatName.trim(),
        description: newCatDesc.trim(),
      });
      setNewCatName("");
      setNewCatDesc("");
      toast.success("Category created.");
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.name?.[0] || "Could not create category.");
    } finally {
      setCatSaving(false);
    }
  };

  const handleDeleteCategory = async (cat) => {
    if (!window.confirm(`Delete category "${cat.name}"? Employees in it will become uncategorized.`)) {
      return;
    }
    try {
      await deleteStaffCategory(cat.id);
      if (String(selectedCategory) === String(cat.id)) {
        setSelectedCategory("ALL");
      }
      toast.success("Category deleted.");
      await loadData();
    } catch {
      toast.error("Failed to delete category.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">
            Salary &amp; Employees
          </h1>
          <p className="text-sm text-gray-500">
            Manage school staff, categories, salaries, and employee records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setCatModalOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-gray-300 bg-white text-sm font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            <FolderPlus size={16} />
            Manage Categories
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 cursor-pointer"
          >
            <UserPlus size={16} />
            Add Employee
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border p-4 flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-blue-50 text-blue-600">
            <Users size={20} />
          </div>
          <div>
            <p className="text-xs text-gray-500">Total Employees</p>
            <p className="text-xl font-bold text-gray-900">{stats.total}</p>
          </div>
        </div>

        <div className="bg-white rounded-xl border p-4 flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-600">
            <Briefcase size={20} />
          </div>
          <div>
            <p className="text-xs text-gray-500">Active Staff</p>
            <p className="text-xl font-bold text-gray-900">{stats.active}</p>
          </div>
        </div>

        <div className="bg-white rounded-xl border p-4 flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-amber-50 text-amber-600">
            <Banknote size={20} />
          </div>
          <div>
            <p className="text-xs text-gray-500">Monthly Payroll (Active)</p>
            <p className="text-xl font-bold text-gray-900">
              {formatInr(stats.totalPayroll)}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-xl border p-4 flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-purple-50 text-purple-600">
            <FolderPlus size={20} />
          </div>
          <div>
            <p className="text-xs text-gray-500">Categories</p>
            <p className="text-xl font-bold text-gray-900">{stats.categories}</p>
          </div>
        </div>
      </div>

      {/* Pending Operator Approvals Banner (if any) */}
      {pendingOperators.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5">
          <p className="text-sm font-semibold text-amber-900 flex items-center gap-2">
            <UserCheck size={16} />
            Pending Operator Approvals ({pendingOperators.length})
          </p>
          <div className="space-y-2">
            {pendingOperators.map((op) => (
              <div
                key={op.id}
                className="bg-white border border-amber-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="text-xs">
                  <p className="font-semibold text-gray-900">
                    {op.first_name} {op.last_name} (@{op.username})
                  </p>
                  <p className="text-gray-600">{op.email}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleApprovePendingOperator(op)}
                    className="px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 cursor-pointer"
                  >
                    Approve &amp; Add
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRejectPendingOperator(op)}
                    className="px-3 py-1.5 rounded-md border text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Category Filter Pills & Search */}
      <div className="bg-white rounded-xl border p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory("ALL")}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
              selectedCategory === "ALL"
                ? "bg-blue-600 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            All ({employees.length})
          </button>

          {categories.map((cat) => {
            const count = employees.filter(
              (e) => String(e.category || "") === String(cat.id)
            ).length;
            const active = String(selectedCategory) === String(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                  active
                    ? "bg-blue-600 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                }`}
              >
                {cat.name} ({count})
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
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, designation, email, or phone..."
              className="w-full pl-9 pr-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Status</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>
        </div>
      </div>

      {/* Employee List */}
      <div className="bg-white rounded-xl border overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-gray-500">
            Loading employees...
          </div>
        ) : filteredEmployees.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-gray-600 font-medium">No employees found</p>
            <p className="text-xs text-gray-400">
              Try changing the category filter or add a new employee.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 border-b text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3 text-right">Monthly Salary</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredEmployees.map((emp) => (
                  <tr
                    key={emp.id}
                    onClick={() => openEmployeeModal(emp)}
                    className="hover:bg-blue-50/40 cursor-pointer transition"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <EmployeeAvatar employee={emp} />
                        <div>
                          <p className="font-medium text-gray-900">{emp.name}</p>
                          <p className="text-xs text-gray-500">
                            {emp.designation || "—"}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700">
                        {emp.category_name || "Uncategorized"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600 space-y-0.5">
                      {emp.email && (
                        <div className="flex items-center gap-1.5">
                          <Mail size={12} className="text-gray-400" />
                          <span>{emp.email}</span>
                        </div>
                      )}
                      {emp.phone && (
                        <div className="flex items-center gap-1.5">
                          <Phone size={12} className="text-gray-400" />
                          <span>{emp.phone}</span>
                        </div>
                      )}
                      {!emp.email && !emp.phone && <span>—</span>}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-900">
                      {formatInr(emp.monthly_salary)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                            emp.is_active
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-gray-200 text-gray-600"
                          }`}
                        >
                          {emp.is_active ? "Active" : "Inactive"}
                        </span>
                        {emp.has_operator_access && (
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-100 text-blue-700">
                            Login Active (@{emp.username})
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {emp.has_operator_access && (
                          <button
                            type="button"
                            onClick={(e) => handleRevokeAccess(emp, e)}
                            className="p-1.5 text-amber-600 hover:text-amber-800 rounded-md hover:bg-amber-50"
                            title="Revoke operator login access"
                          >
                            <ShieldOff size={15} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEmployeeModal(emp);
                          }}
                          className="p-1.5 text-gray-500 hover:text-blue-600 rounded-md hover:bg-blue-50"
                          title="Edit employee"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteEmployee(emp, e)}
                          className="p-1.5 text-gray-500 hover:text-red-600 rounded-md hover:bg-red-50"
                          title="Delete employee"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Employee Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h2 className="text-lg font-semibold text-gray-900">
                {editingEmployee ? `Edit Employee: ${editingEmployee.name}` : "Add New Employee"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="overflow-y-auto p-6 space-y-5">
              {/* Photo */}
              <div className="flex items-center gap-4">
                {photoPreview ? (
                  <img
                    src={photoPreview}
                    alt="Preview"
                    className="w-16 h-16 rounded-full object-cover border"
                  />
                ) : (
                  <EmployeeAvatar employee={{ name: form.name || "?" }} size="lg" />
                )}
                <div className="space-y-1.5">
                  <label className="inline-block px-3 py-1.5 rounded-md border text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer">
                    Upload Photograph
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoChange}
                      className="hidden"
                    />
                  </label>
                  {photoPreview && (
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      className="ml-2 text-xs text-red-600 hover:underline"
                    >
                      Remove photo
                    </button>
                  )}
                  <p className="text-[11px] text-gray-400">
                    Optional staff photograph (JPG, PNG)
                  </p>
                </div>
              </div>

              {/* Core Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg text-sm"
                    placeholder="e.g. Ramesh Kumar"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Category
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Designation / Role
                  </label>
                  <input
                    type="text"
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg text-sm"
                    placeholder="e.g. Driver, Clerk, Math Teacher"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Monthly Salary (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.monthly_salary}
                    onChange={(e) => setForm({ ...form, monthly_salary: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg text-sm"
                    placeholder="0.00"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg text-sm"
                    placeholder="employee@school.com"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg text-sm"
                    placeholder="Phone number"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Joining Date
                  </label>
                  <input
                    type="date"
                    value={form.joining_date}
                    onChange={(e) => setForm({ ...form, joining_date: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg text-sm"
                  />
                </div>

                <div className="flex items-center gap-2 pt-5">
                  <input
                    id="emp-active"
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                    className="rounded border-gray-300"
                  />
                  <label htmlFor="emp-active" className="text-sm text-gray-700">
                    Active Employee
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Bank Account Number
                  </label>
                  <input
                    type="text"
                    value={form.bank_account_no}
                    onChange={(e) => setForm({ ...form, bank_account_no: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    IFSC Code
                  </label>
                  <input
                    type="text"
                    value={form.ifsc_code}
                    onChange={(e) => setForm({ ...form, ifsc_code: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Address
                </label>
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg text-sm"
                />
              </div>

              {/* Flexible Custom Details */}
              <div className="border-t pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-medium text-gray-800">
                      Additional Information
                    </h3>
                    <p className="text-xs text-gray-500">
                      Add or remove any extra details (e.g. Aadhaar, PAN, Shift, Emergency Contact).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addExtraDetailRow}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-gray-100 hover:bg-gray-200 text-xs font-medium text-gray-700 cursor-pointer"
                  >
                    <Plus size={14} />
                    Add Info
                  </button>
                </div>

                {form.extra_details.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Label (e.g. Aadhaar)"
                      value={row.label}
                      onChange={(e) => updateExtraDetailRow(idx, "label", e.target.value)}
                      className="w-1/3 px-3 py-1.5 border rounded-lg text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Value"
                      value={row.value}
                      onChange={(e) => updateExtraDetailRow(idx, "value", e.target.value)}
                      className="flex-1 px-3 py-1.5 border rounded-lg text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => removeExtraDetailRow(idx)}
                      className="p-1.5 text-gray-400 hover:text-red-600"
                      title="Remove field"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-4 border-t">
                <div className="flex items-center gap-2">
                  {editingEmployee && (
                    <button
                      type="button"
                      onClick={() => handleDeleteEmployee(editingEmployee)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 size={15} />
                      Delete Employee
                    </button>
                  )}
                  {editingEmployee?.has_operator_access && (
                    <button
                      type="button"
                      onClick={() => handleRevokeAccess(editingEmployee)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-amber-700 hover:bg-amber-50 cursor-pointer"
                    >
                      <ShieldOff size={15} />
                      Revoke Access
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-lg border text-sm text-gray-700 hover:bg-gray-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? "Saving..." : editingEmployee ? "Save Changes" : "Add Employee"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Categories Modal */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900">
                Staff Categories
              </h2>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateCategory} className="space-y-2">
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="New category name (e.g. Support Staff)"
                className="w-full px-3 py-2 border rounded-lg text-sm"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCatDesc}
                  onChange={(e) => setNewCatDesc(e.target.value)}
                  placeholder="Optional description"
                  className="flex-1 px-3 py-2 border rounded-lg text-sm"
                />
                <button
                  type="submit"
                  disabled={catSaving}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  Add
                </button>
              </div>
            </form>

            <div className="divide-y max-h-64 overflow-y-auto border rounded-lg">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between px-3 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-medium text-gray-900">{cat.name}</p>
                    {cat.description && (
                      <p className="text-xs text-gray-500">{cat.description}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(cat)}
                    className="p-1.5 text-gray-400 hover:text-red-600"
                    title="Delete category"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              {categories.length === 0 && (
                <p className="p-4 text-center text-xs text-gray-400">
                  No categories yet.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
