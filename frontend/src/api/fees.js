import API from "./axios";

// Categories
export const getFeeCategories = () =>
  API.get("/fees/categories/");

export const createFeeCategory = (data) =>
  API.post("/fees/categories/", data);

export const deleteFeeCategory = (id) =>
  API.delete(`/fees/categories/${id}/`);

// Structures
export const getFeeStructures = (params = {}) =>
  API.get("/fees/structures/", { params });

export const createFeeStructure = (data) =>
  API.post("/fees/structures/", data);

export const updateFeeStructure = (id, data) =>
  API.patch(`/fees/structures/${id}/`, data);

export const deleteFeeStructure = (id) =>
  API.delete(`/fees/structures/${id}/`);

// Structure items (per-category amounts inside a structure)
export const createFeeStructureItem = (data) =>
  API.post("/fees/structure-items/", data);

export const updateFeeStructureItem = (id, data) =>
  API.patch(`/fees/structure-items/${id}/`, data);

export const deleteFeeStructureItem = (id) =>
  API.delete(`/fees/structure-items/${id}/`);

// Assignment
export const assignFeeToClass = (data) =>
  API.post("/fees/student-fees/assign-class/", data);

export const getStudentFees = (params = {}) =>
  API.get("/fees/student-fees/", { params });

// Payments (legacy FeeStructure-based flow - being phased out, see
// MIGRATION_GUIDE.md. New code should use the ledger + simple-payments
// flow below instead.)
export const collectPayment = (data) =>
  API.post("/fees/payments/", data);

// Monthly fee ledger - the source of truth for "which months has this
// student paid". One row per student per calendar month.
// NOTE: these hit apps.fees.simple_urls, registered at api/v1/fees/
// (no "/simple/" segment - see backend/config/urls.py).
export const getStudentLedger = (studentId, year) =>
  API.get("/fees/ledger/", { params: { student: studentId, year } });

export const generateLedgerYear = (studentId, year) =>
  API.post("/fees/ledger/generate/", { student: studentId, year });

// Single-month equivalent of generateLedgerYear, open to operators (not
// admin-only): returns the existing MonthlyFeeRecord for (student, year,
// month) or creates it first if it doesn't exist yet. Use this before
// recording a monthly payment so there's always a record to attach it to.
export const getOrCreateMonthlyRecord = (studentId, year, month) =>
  API.post("/fees/ledger/get_or_create/", { student: studentId, year, month });

// Operator entry -> goes to PENDING, admin must approve/reject before it
// affects any balance.
export const recordMonthlyPayment = (data) =>
  API.post("/fees/simple-payments/", data);

export const getPendingPayments = (params = {}) =>
  API.get("/fees/simple-payments/", { params: { status: "PENDING", ...params } });

export const approvePayment = (id) =>
  API.post(`/fees/simple-payments/${id}/approve/`);

export const rejectPayment = (id, reason) =>
  API.post(`/fees/simple-payments/${id}/reject/`, { reason });

export const undoApprovePayment = (id) =>
  API.post(`/fees/simple-payments/${id}/undo-approve/`);

// Corrections to an already-approved payment - never edit the payment
// itself, always create an adjustment.
export const createPaymentAdjustment = (data) =>
  API.post("/fees/adjustments/", data);

// Dashboard / reports
// Backend route is registered at api/v1/fees/dashboard/ (see
// apps/fees/simple_urls.py + config/urls.py) - there is no "/simple/"
// segment. Calling the wrong path silently 404s and the dashboard falls
// back to showing zeros everywhere, so keep this in sync with simple_urls.py.
export const getDashboardData = () =>
  API.get("/fees/dashboard/");

export const getDueFeesReport = () =>
  API.get("/fees/reports/due-fees/");

export const getClassFeeOverview = (params = {}) =>
  API.get("/fees/ledger/class-overview/", { params });

export const saveFeeSheet = (entries) =>
  API.post("/fees/ledger/sheet-save/", { entries });

export const getFeeReceipts = (studentId) =>
  API.get("/fees/receipts/", { params: { student: studentId } });

export const uploadFeeReceipt = (formData) =>
  API.post("/fees/receipts/", formData);

export const deleteFeeReceipt = (id) =>
  API.delete(`/fees/receipts/${id}/`);

export const getFeeEditRequests = (params = {}) =>
  API.get("/fees/edit-requests/", { params });

export const createFeeEditRequest = (data) =>
  API.post("/fees/edit-requests/", data);

export const approveFeeEditRequest = (id) =>
  API.post(`/fees/edit-requests/${id}/approve/`);

export const rejectFeeEditRequest = (id) =>
  API.post(`/fees/edit-requests/${id}/reject/`);