import { useState, useEffect } from "react";
import {
  X,
  Printer,
  ChevronDown,
  ChevronUp,
  Info,
  AlertTriangle,
  CheckCircle,
  Clock,
} from "lucide-react";
import toast from "react-hot-toast";

import {
  getClassMappingByClass,
  getGroupFeeHeads,
  getUniformItems,
  createFeeAssignmentFromTemplate,
  getActiveFeeSession,
  getFeeSettings,
} from "../../api/feeStructure";

import {
  recordMonthlyPayment,
  getOrCreateMonthlyRecord,
} from "../../api/fees";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// Student.gender is stored as MALE / FEMALE / OTHER,
// while UniformFeeItem.gender is stored as boys / girls.
const mapStudentGenderToUniform = (gender) => {
  if (!gender) return null;

  const normalized = gender.toUpperCase();

  if (normalized === "MALE") return "boys";
  if (normalized === "FEMALE") return "girls";

  return null;
};

const formatCurrency = (value) => {
  const number = Number(value || 0);

  return `₹${number.toFixed(2)}`;
};

const getPaymentStatusLabel = (status) => {
  if (!status) return "UNKNOWN";

  return String(status).toUpperCase();
};

const getStatusClasses = (status) => {
  const normalized = String(status || "").toUpperCase();

  switch (normalized) {
    case "PAID":
      return "bg-green-100 text-green-700 border-green-200";

    case "PARTIAL":
      return "bg-yellow-100 text-yellow-700 border-yellow-200";

    case "PENDING":
    case "UNPAID":
      return "bg-blue-100 text-blue-700 border-blue-200";

    case "OVERDUE":
      return "bg-red-100 text-red-700 border-red-200";

    case "REJECTED":
      return "bg-red-100 text-red-700 border-red-200";

    default:
      return "bg-gray-100 text-gray-700 border-gray-200";
  }
};

/**
 * Single reusable fee collection component.
 *
 * Used by:
 *   - StudentDetailWithFees
 *   - NewFeeCollection
 *
 * Monthly payments are linked directly to MonthlyFeeRecord.
 * Approved payments are the financial source of truth for the
 * monthly paid amount.
 */
export default function FeeCollectionPanel({
  student,
  initialYear,
  initialMonth,
  onPaymentRecorded,
}) {
  const now = new Date();

  const [loading, setLoading] = useState(false);

  // ------------------------------------------------------------
  // Fee structure
  // ------------------------------------------------------------

  const [activeSession, setActiveSession] = useState(null);
  const [feeAssignment, setFeeAssignment] = useState(null);
  const [feeHeads, setFeeHeads] = useState([]);
  const [uniformItems, setUniformItems] = useState([]);
  const [uniformGender, setUniformGender] = useState("boys");
  const [selectedUniformItems, setSelectedUniformItems] = useState({});
  const [feeSettings, setFeeSettings] = useState(null);

  // ------------------------------------------------------------
  // Payment fields
  // ------------------------------------------------------------

  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [transactionRef, setTransactionRef] = useState("");
  const [installments, setInstallments] = useState(1);
  const [notes, setNotes] = useState("");

  // ------------------------------------------------------------
  // Monthly ledger
  // ------------------------------------------------------------

  const [selectedYear, setSelectedYear] = useState(
    initialYear ?? now.getFullYear()
  );

  const [selectedMonth, setSelectedMonth] = useState(
    initialMonth ?? now.getMonth() + 1
  );

  const [monthlyRecord, setMonthlyRecord] = useState(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [recordError, setRecordError] = useState("");

  // ------------------------------------------------------------
  // UI
  // ------------------------------------------------------------

  const [showFeeDetails, setShowFeeDetails] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);

  // Keep the submitted payment separate from the form.
  // The form is cleared after submission, but the receipt still
  // needs to display the exact payment that was just recorded.
  const [receiptPaymentAmount, setReceiptPaymentAmount] = useState("");
  const [receiptPaymentMethod, setReceiptPaymentMethod] = useState("cash");

  // The exact payment object returned by the API when the
  // payment was created. This takes priority over everything
  // else when rendering the receipt.
  const [receiptPayment, setReceiptPayment] = useState(null);

  // ------------------------------------------------------------
  // Fee settings
  // ------------------------------------------------------------

  useEffect(() => {
    getFeeSettings()
      .then((res) => {
        setFeeSettings(res.data);
      })
      .catch((err) => {
        console.error("Failed to load fee settings:", err);
      });
  }, []);

  // ------------------------------------------------------------
  // Student gender
  // ------------------------------------------------------------

  const detectedUniformGender = mapStudentGenderToUniform(
    student?.gender
  );

  // ------------------------------------------------------------
  // Load fee structure
  // ------------------------------------------------------------

  useEffect(() => {
    if (student?.id) {
      loadFeeStructure(student);
    }

    // loadFeeStructure intentionally handles its own async lifecycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student?.id]);

  const loadFeeStructure = async (targetStudent) => {
    setFeeHeads([]);
    setUniformItems([]);
    setFeeAssignment(null);
    setSelectedUniformItems({});

    try {
      setLoading(true);

      const sessionRes = await getActiveFeeSession();
      const session = sessionRes.data;

      setActiveSession(session);

      // ----------------------------------------------------------
      // Uniforms
      // ----------------------------------------------------------

      const gender =
        mapStudentGenderToUniform(targetStudent.gender) ||
        uniformGender;

      setUniformGender(gender);

      try {
        const uniformRes = await getUniformItems({
          session: session?.id,
          gender,
        });

        setUniformItems(uniformRes.data || []);
      } catch (error) {
        console.error("Failed to load uniform items:", error);
      }

      // ----------------------------------------------------------
      // Class fee structure
      // ----------------------------------------------------------

      const boardingType =
        targetStudent.boarding_type || "day_scholar";

      const className =
        targetStudent.school_class_name ||
        targetStudent.school_class;

      const mappingRes = await getClassMappingByClass(
        className,
        session?.id
      );

      if (!mappingRes.data) {
        toast.error(
          "No fee structure configured for this student's class"
        );
        return;
      }

      const mapping = mappingRes.data;

      const groupId =
        boardingType === "hostel"
          ? mapping.hostel_group
          : mapping.day_scholar_group;

      if (!groupId) {
        toast.error(
          `No ${boardingType} fee group configured for this class`
        );
        return;
      }

      const headsRes = await getGroupFeeHeads(groupId);

      const heads = (headsRes.data || []).map((head) => ({
        ...head,
        custom_amount: head.amount,
        is_active: true,
      }));

      setFeeHeads(heads);

      // ----------------------------------------------------------
      // Student fee assignment
      // ----------------------------------------------------------

      try {
        const assignmentRes =
          await createFeeAssignmentFromTemplate({
            student_id: targetStudent.id,
            session_id: session?.id,
            boarding_type: boardingType,
          });

        setFeeAssignment(assignmentRes.data);
      } catch (error) {
        console.error(
          "Could not create/load fee assignment:",
          error
        );

        // Preserve existing fallback behaviour.
        setFeeAssignment({
          fee_heads: heads,
          boarding_type: boardingType,
        });
      }
    } catch (error) {
      console.error("Failed to load fee structure:", error);
      toast.error("Failed to load fee structure");
    } finally {
      setLoading(false);
    }
  };

  // ------------------------------------------------------------
  // Monthly ledger record
  // ------------------------------------------------------------

  const loadMonthlyRecord = async (studentId, year, month) => {
    if (!studentId) return;

    try {
      setLoadingRecord(true);
      setRecordError("");

      const res = await getOrCreateMonthlyRecord(
        studentId,
        year,
        month
      );

      setMonthlyRecord(res.data);
    } catch (error) {
      console.error("Failed to load monthly fee record:", error);

      setMonthlyRecord(null);
      setRecordError(
        `Failed to load ${MONTH_NAMES[month - 1]} ${year} fee record.`
      );

      toast.error("Failed to load this month's ledger record");
    } finally {
      setLoadingRecord(false);
    }
  };

  // Re-fetch whenever student/month/year changes.
  useEffect(() => {
    if (student?.id) {
      loadMonthlyRecord(student.id, selectedYear, selectedMonth);
    }
  }, [student?.id, selectedYear, selectedMonth]);

  // ------------------------------------------------------------
  // Monthly financial calculations
  // ------------------------------------------------------------

  const monthlyExpected = Number(monthlyRecord?.expected_amount || 0);

  // IMPORTANT:
  // amount_paid comes from MonthlyFeeRecord and represents
  // approved payments only.
  const approvedPaid = Number(monthlyRecord?.amount_paid || 0);

  // Outstanding is intentionally calculated from the approved
  // amount only.
  const monthlyOutstanding = Math.max(0, monthlyExpected - approvedPaid);

  const pendingPayments = (monthlyRecord?.payments || []).filter(
    (payment) => String(payment.status || "").toUpperCase() === "PENDING"
  );

  const pendingPaymentAmount = pendingPayments.reduce(
    (sum, payment) => sum + Number(payment.amount || 0),
    0
  );

  const rejectedPaymentAmount = (monthlyRecord?.payments || [])
    .filter(
      (payment) => String(payment.status || "").toUpperCase() === "REJECTED"
    )
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);

  const monthlyStatus = String(monthlyRecord?.status || "").toUpperCase();

  // ------------------------------------------------------------
  // Fee calculations
  // ------------------------------------------------------------

  const getLateFeeAmount = () => parseFloat(student?.late_fee_due || 0);

  const getDaysLate = () => {
    if (!feeSettings?.fee_due_day) return 0;

    const today = new Date();
    const dueDay = Number(feeSettings.fee_due_day);

    if (today.getDate() <= dueDay) return 0;

    return today.getDate() - dueDay;
  };

  const calculateOneTimeFees = () =>
    feeHeads
      .filter((head) => head.is_active && head.frequency === "one_time")
      .reduce(
        (sum, head) => sum + parseFloat(head.custom_amount || head.amount || 0),
        0
      );

  const calculateAnnualFees = () =>
    feeHeads
      .filter((head) => head.is_active && head.frequency === "yearly")
      .reduce(
        (sum, head) => sum + parseFloat(head.custom_amount || head.amount || 0),
        0
      );

  const calculateMonthlyFees = () =>
    feeHeads
      .filter((head) => head.is_active && head.frequency === "monthly")
      .reduce(
        (sum, head) => sum + parseFloat(head.custom_amount || head.amount || 0),
        0
      );

  const calculateUniformTotal = () =>
    uniformItems
      .filter((item) => selectedUniformItems[item.id])
      .reduce((sum, item) => sum + parseFloat(item.price || 0), 0);

  const calculateTotal = () => {
    let total = 0;

    feeHeads.forEach((head) => {
      if (head.is_active) {
        total += parseFloat(head.custom_amount || head.amount || 0);
      }
    });

    uniformItems.forEach((item) => {
      if (selectedUniformItems[item.id]) {
        total += parseFloat(item.price || 0);
      }
    });

    total += getLateFeeAmount();

    return total;
  };

  // ------------------------------------------------------------
  // Fee head controls
  // ------------------------------------------------------------

  const handleFeeAmountChange = (headId, value) => {
    setFeeHeads((previous) =>
      previous.map((head) =>
        head.id === headId ? { ...head, custom_amount: value } : head
      )
    );
  };

  const handleToggleFeeHead = (headId) => {
    setFeeHeads((previous) =>
      previous.map((head) =>
        head.id === headId
          ? { ...head, is_active: !head.is_active }
          : head
      )
    );
  };

  const handleToggleUniformItem = (itemId) => {
    setSelectedUniformItems((previous) => ({
      ...previous,
      [itemId]: !previous[itemId],
    }));
  };

  const handleUniformGenderChange = async (gender) => {
    setUniformGender(gender);

    try {
      const uniformRes = await getUniformItems({
        session: activeSession?.id,
        gender,
      });

      setUniformItems(uniformRes.data || []);
      setSelectedUniformItems({});
    } catch (error) {
      console.error("Failed to load uniform items:", error);
    }
  };

  // ------------------------------------------------------------
  // Payment amount helpers
  // ------------------------------------------------------------

  const enteredPaymentAmount = Number(paymentAmount || 0);

  const remainingAfterCurrentPayment = Math.max(
    0,
    monthlyOutstanding - enteredPaymentAmount
  );

  const exceedsOutstanding =
    enteredPaymentAmount > monthlyOutstanding && monthlyOutstanding > 0;

  const pendingCoversOutstanding =
    pendingPaymentAmount >= monthlyOutstanding && monthlyOutstanding > 0;

  const calculateInstallmentAmount = () => {
    const total = calculateTotal();

    if (!installments || installments <= 0) {
      return "0.00";
    }

    return (total / installments).toFixed(2);
  };

  // ------------------------------------------------------------
  // Payment submission
  // ------------------------------------------------------------

  const handlePayment = async (e) => {
    e.preventDefault();

    const amount = Number(paymentAmount);

    if (!paymentAmount || amount <= 0) {
      toast.error("Please enter a valid payment amount");
      return;
    }

    if (!monthlyRecord) {
      toast.error("This month's fee record is not loaded yet.");
      return;
    }

    // Always use approved amount from MonthlyFeeRecord.
    const expected = Number(monthlyRecord.expected_amount || 0);
    const approved = Number(monthlyRecord.amount_paid || 0);
    const outstanding = Math.max(0, expected - approved);

    const pending = (monthlyRecord.payments || [])
      .filter(
        (payment) => String(payment.status || "").toUpperCase() === "PENDING"
      )
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);

    if (outstanding <= 0) {
      toast.error("This month's fee is already fully paid.");
      return;
    }

    if (pending >= outstanding) {
      toast.error(
        `A pending payment of ${formatCurrency(
          pending
        )} already covers this month's outstanding balance. Wait for admin approval.`
      );
      return;
    }

    if (amount > outstanding) {
      toast.error(
        `Payment amount cannot exceed the outstanding balance of ${formatCurrency(
          outstanding
        )}.`
      );
      return;
    }

    try {
      setLoading(true);

      // IMPORTANT:
      // The payment is linked directly to this exact MonthlyFeeRecord.
      const response = await recordMonthlyPayment({
        student: student.id,
        payment_type: "MONTHLY",
        amount: paymentAmount,
        payment_method: paymentMethod,
        transaction_reference: transactionRef,
        notes,
        monthly_fee_record: monthlyRecord.id,
      });

      toast.success("Payment recorded and sent for admin approval.");

      // Save the submitted amount/method before clearing the form,
      // and capture the exact created payment object if returned.
      // The receipt must show the payment that was just recorded,
      // never one derived only from the refreshed ledger.
      const submittedPaymentAmount = paymentAmount;
      const submittedPaymentMethod = paymentMethod;
      const createdPayment = response?.data || null;

      // Refresh this month's ledger so payment history stays current.
      await loadMonthlyRecord(student.id, selectedYear, selectedMonth);

      // Refresh the parent student page/dashboard once.
      if (onPaymentRecorded) {
        await onPaymentRecorded();
      }

      // Open the receipt using the exact submitted payment.
      setReceiptPayment(createdPayment);
      setReceiptPaymentAmount(submittedPaymentAmount);
      setReceiptPaymentMethod(submittedPaymentMethod);
      setShowReceipt(true);

      // Clear the payment form after successful submission.
      setPaymentAmount("");
      setTransactionRef("");
      setNotes("");
    } catch (error) {
      console.error("Failed to record monthly payment:", error);

      const backendMessage =
        error?.response?.data?.monthly_fee_record?.[0] ||
        error?.response?.data?.detail ||
        error?.response?.data?.amount?.[0] ||
        "Failed to record payment.";

      toast.error(backendMessage);
    } finally {
      setLoading(false);
    }
  };

  // ------------------------------------------------------------
  // Empty student guard
  // ------------------------------------------------------------

  if (!student) {
    return null;
  }

  // ------------------------------------------------------------
  // UI
  // ------------------------------------------------------------

  return (
    <div className="space-y-6">
      {/* ======================================================
          SESSION / STUDENT FEE STRUCTURE
          ====================================================== */}

      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">
          {feeAssignment?.boarding_type === "hostel" ? "Hostel" : "Day Scholar"}{" "}
          fee structure for {student.school_class_name || student.school_class}
        </p>

        <div className="text-right">
          <p className="text-sm text-gray-500">Session</p>

          <p className="font-medium">
            {activeSession?.session_label || "—"}
          </p>
        </div>
      </div>

      {loading && feeHeads.length === 0 ? (
        <div className="flex items-center justify-center h-32">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        </div>
      ) : (
        <>
          {/* ==================================================
              FEE STRUCTURE
              ================================================== */}

          <div className="bg-white border rounded-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">Fee Structure</h3>

              <button
                type="button"
                onClick={() => setShowFeeDetails(!showFeeDetails)}
                className="text-sm text-blue-600 flex items-center gap-1"
              >
                {showFeeDetails ? "Hide" : "Show"} Details
                {showFeeDetails ? (
                  <ChevronUp size={16} />
                ) : (
                  <ChevronDown size={16} />
                )}
              </button>
            </div>

            {showFeeDetails && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-2 w-8" />
                      <th className="text-left py-2">Fee Head</th>
                      <th className="text-left py-2">Frequency</th>
                      <th className="text-right py-2">Amount</th>
                    </tr>
                  </thead>

                  <tbody>
                    {feeHeads.map((head) => (
                      <tr key={head.id} className="border-b">
                        <td className="py-2">
                          <input
                            type="checkbox"
                            checked={head.is_active}
                            onChange={() => handleToggleFeeHead(head.id)}
                          />
                        </td>

                        <td className="py-2">{head.label}</td>

                        <td className="py-2 capitalize">{head.frequency}</td>

                        <td className="py-2 text-right">
                          <input
                            type="number"
                            step="0.01"
                            value={head.custom_amount}
                            onChange={(e) =>
                              handleFeeAmountChange(head.id, e.target.value)
                            }
                            className="w-24 text-right border rounded px-2 py-1"
                            disabled={!head.is_active}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-600">One-time Fees:</span>
                <span>{formatCurrency(calculateOneTimeFees())}</span>
              </div>

              <div className="flex justify-between">
                <span className="text-gray-600">Annual Fees:</span>
                <span>{formatCurrency(calculateAnnualFees())}</span>
              </div>

              <div className="flex justify-between">
                <span className="text-gray-600">Monthly Fees:</span>
                <span>{formatCurrency(calculateMonthlyFees())}</span>
              </div>
            </div>
          </div>

          {/* ==================================================
              UNIFORM
              ================================================== */}

          <div className="bg-white border rounded-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">Uniform</h3>

              {detectedUniformGender ? (
                <span className="px-3 py-1 rounded text-sm bg-blue-600 text-white">
                  {detectedUniformGender === "boys" ? "Boys" : "Girls"}
                  <span className="ml-1 text-blue-100 text-xs">
                    (auto-detected)
                  </span>
                </span>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleUniformGenderChange("boys")}
                    className={`px-3 py-1 rounded text-sm ${
                      uniformGender === "boys"
                        ? "bg-blue-600 text-white"
                        : "bg-gray-100"
                    }`}
                  >
                    Boys
                  </button>

                  <button
                    type="button"
                    onClick={() => handleUniformGenderChange("girls")}
                    className={`px-3 py-1 rounded text-sm ${
                      uniformGender === "girls"
                        ? "bg-blue-600 text-white"
                        : "bg-gray-100"
                    }`}
                  >
                    Girls
                  </button>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-2 w-8" />
                    <th className="text-left py-2">Item</th>
                    <th className="text-right py-2">Price</th>
                  </tr>
                </thead>

                <tbody>
                  {uniformItems.map((item) => (
                    <tr key={item.id} className="border-b">
                      <td className="py-2">
                        <input
                          type="checkbox"
                          checked={selectedUniformItems[item.id] || false}
                          onChange={() => handleToggleUniformItem(item.id)}
                        />
                      </td>

                      <td className="py-2">{item.item_name}</td>

                      <td className="py-2 text-right">
                        {formatCurrency(item.price)}
                      </td>
                    </tr>
                  ))}

                  {uniformItems.length === 0 && (
                    <tr>
                      <td
                        colSpan={3}
                        className="py-4 text-center text-sm text-gray-400"
                      >
                        No uniform items configured.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex justify-between font-medium">
              <span>Uniform Total:</span>
              <span>{formatCurrency(calculateUniformTotal())}</span>
            </div>
          </div>

          {/* ==================================================
              TOTAL FEE STRUCTURE SUMMARY
              ================================================== */}

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
            <div className="space-y-2">
              {feeSettings && (
                <div className="flex justify-between text-sm text-gray-600 border-b border-blue-100 pb-2 mb-1">
                  <span className="flex items-center gap-1">
                    {getLateFeeAmount() > 0 && (
                      <AlertTriangle size={14} className="text-amber-500" />
                    )}
                    Late Fee
                    {getDaysLate() > 0 && getLateFeeAmount() > 0 && (
                      <span className="text-gray-400">
                        ({getDaysLate()} day{getDaysLate() === 1 ? "" : "s"}{" "}
                        past the {feeSettings.fee_due_day}
                        {feeSettings.fee_due_day === 1
                          ? "st"
                          : feeSettings.fee_due_day === 2
                          ? "nd"
                          : feeSettings.fee_due_day === 3
                          ? "rd"
                          : "th"}{" "}
                        due day)
                      </span>
                    )}
                    {getLateFeeAmount() === 0 && (
                      <span className="text-green-600">(no balance due)</span>
                    )}
                  </span>

                  <span
                    className={
                      getLateFeeAmount() > 0
                        ? "text-amber-600 font-medium"
                        : ""
                    }
                  >
                    {formatCurrency(getLateFeeAmount())}
                  </span>
                </div>
              )}

              <div className="flex justify-between text-lg font-semibold">
                <span>Total Due:</span>
                <span>{formatCurrency(calculateTotal())}</span>
              </div>

              <div className="text-sm text-gray-600">
                <Info size={14} className="inline mr-1" />
                This includes one-time, annual, monthly fees, uniform, and any
                applicable late fee.
              </div>
            </div>
          </div>

          {/* ==================================================
              MONTHLY LEDGER
              ================================================== */}

          <div className="bg-white border rounded-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold">Monthly Fee Ledger</h3>

                <p className="text-sm text-gray-500 mt-1">
                  Payments are counted as paid only after admin approval.
                </p>
              </div>
            </div>

            {/* Month / Year selectors */}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Month
                </label>

                <select
                  value={selectedMonth}
                  onChange={(e) =>
                    setSelectedMonth(parseInt(e.target.value, 10))
                  }
                  className="w-full border rounded-md px-3 py-2"
                >
                  {MONTH_NAMES.map((name, index) => (
                    <option key={name} value={index + 1}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Year
                </label>

                <select
                  value={selectedYear}
                  onChange={(e) =>
                    setSelectedYear(parseInt(e.target.value, 10))
                  }
                  className="w-full border rounded-md px-3 py-2"
                >
                  {[
                    now.getFullYear() - 1,
                    now.getFullYear(),
                    now.getFullYear() + 1,
                  ].map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Loading */}

            {loadingRecord && (
              <div className="py-8 text-center">
                <div className="inline-flex items-center gap-2 text-sm text-gray-500">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600" />
                  Loading {MONTH_NAMES[selectedMonth - 1]} {selectedYear} fee
                  record...
                </div>
              </div>
            )}

            {/* Error */}

            {!loadingRecord && recordError && (
              <div className="bg-red-50 border border-red-200 rounded-md p-4 text-sm text-red-700">
                {recordError}

                <button
                  type="button"
                  onClick={() =>
                    loadMonthlyRecord(student.id, selectedYear, selectedMonth)
                  }
                  className="ml-2 underline font-medium"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Monthly record */}

            {!loadingRecord && !recordError && monthlyRecord && (
              <div className="space-y-5">
                {/* Summary cards */}

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="rounded-lg border p-4">
                    <p className="text-xs text-gray-500 uppercase">
                      Expected
                    </p>
                    <p className="text-lg font-semibold mt-1">
                      {formatCurrency(monthlyExpected)}
                    </p>
                  </div>

                  <div className="rounded-lg border p-4">
                    <p className="text-xs text-gray-500 uppercase">
                      Approved Paid
                    </p>
                    <p className="text-lg font-semibold text-green-700 mt-1">
                      {formatCurrency(approvedPaid)}
                    </p>
                  </div>

                  <div className="rounded-lg border p-4">
                    <p className="text-xs text-gray-500 uppercase">
                      Outstanding
                    </p>
                    <p className="text-lg font-semibold text-red-700 mt-1">
                      {formatCurrency(monthlyOutstanding)}
                    </p>
                  </div>

                  <div className="rounded-lg border p-4">
                    <p className="text-xs text-gray-500 uppercase">
                      Pending Payment
                    </p>
                    <p className="text-lg font-semibold text-blue-700 mt-1">
                      {formatCurrency(pendingPaymentAmount)}
                    </p>
                  </div>
                </div>

                {/* Status */}

                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm text-gray-500">Status:</span>

                  <span
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full border text-xs font-semibold ${getStatusClasses(
                      monthlyStatus
                    )}`}
                  >
                    {monthlyStatus === "PAID" && <CheckCircle size={14} />}
                    {monthlyStatus === "PENDING" && <Clock size={14} />}
                    {getPaymentStatusLabel(monthlyStatus)}
                  </span>

                  {monthlyRecord.due_date && (
                    <span className="text-sm text-gray-500">
                      Due: {monthlyRecord.due_date}
                    </span>
                  )}
                </div>

                {/* Pending warning */}

                {pendingPaymentAmount > 0 && (
                  <div className="bg-yellow-50 border border-yellow-200 rounded-md p-4">
                    <div className="flex items-start gap-2">
                      <Clock size={18} className="text-yellow-700 mt-0.5" />

                      <div className="text-sm text-yellow-800">
                        <p className="font-medium">
                          Payment awaiting admin approval
                        </p>

                        <p className="mt-1">
                          Pending amount:{" "}
                          <strong>
                            {formatCurrency(pendingPaymentAmount)}
                          </strong>
                        </p>

                        <p className="mt-1">
                          This amount is not included in Approved Paid or
                          deducted from the displayed outstanding balance
                          until an admin approves it.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Rejected information */}

                {rejectedPaymentAmount > 0 && (
                  <div className="bg-red-50 border border-red-200 rounded-md p-4 text-sm text-red-700">
                    Rejected payments in this month:{" "}
                    {formatCurrency(rejectedPaymentAmount)}
                  </div>
                )}

                {/* Payment history */}

                <div>
                  <h4 className="font-semibold mb-3">Payment History</h4>

                  {monthlyRecord.payments?.length > 0 ? (
                    <div className="overflow-x-auto border rounded-lg">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="text-left px-4 py-3">
                              Receipt Number
                            </th>
                            <th className="text-left px-4 py-3">
                              Payment Date
                            </th>
                            <th className="text-right px-4 py-3">Amount</th>
                            <th className="text-left px-4 py-3">Method</th>
                            <th className="text-left px-4 py-3">Status</th>
                            <th className="text-left px-4 py-3">
                              Received By
                            </th>
                          </tr>
                        </thead>

                        <tbody>
                          {monthlyRecord.payments.map((payment) => {
                            const status = String(
                              payment.status || ""
                            ).toUpperCase();

                            return (
                              <tr key={payment.id} className="border-t">
                                <td className="px-4 py-3 font-medium">
                                  {payment.receipt_number || "—"}
                                </td>

                                <td className="px-4 py-3">
                                  {payment.payment_date || "—"}
                                </td>

                                <td className="px-4 py-3 text-right">
                                  {formatCurrency(payment.amount)}
                                </td>

                                <td className="px-4 py-3 capitalize">
                                  {payment.payment_method || "—"}
                                </td>

                                <td className="px-4 py-3">
                                  <span
                                    className={`inline-flex px-2 py-1 rounded-full border text-xs font-medium ${getStatusClasses(
                                      status
                                    )}`}
                                  >
                                    {status || "UNKNOWN"}
                                  </span>
                                </td>

                                <td className="px-4 py-3">
                                  {payment.received_by_name ||
                                    payment.received_by ||
                                    "—"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="border rounded-lg p-6 text-center text-sm text-gray-400">
                      No payments recorded for{" "}
                      {MONTH_NAMES[selectedMonth - 1]} {selectedYear}.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* No record */}

            {!loadingRecord && !recordError && !monthlyRecord && (
              <div className="py-8 text-center text-sm text-gray-400">
                No monthly fee record available.
              </div>
            )}
          </div>

          {/* ==================================================
              PAYMENT FORM
              ================================================== */}

          <div className="bg-white border rounded-lg p-6">
            <div className="mb-5">
              <h3 className="text-lg font-semibold">
                Collect Monthly Payment
              </h3>

              <p className="text-sm text-gray-500 mt-1">
                {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
              </p>
            </div>

            {/* Payment summary */}

            {!loadingRecord && monthlyRecord && (
              <div className="bg-gray-50 border rounded-lg p-4 mb-5">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-gray-500">Expected</p>
                    <p className="font-semibold">
                      {formatCurrency(monthlyExpected)}
                    </p>
                  </div>

                  <div>
                    <p className="text-gray-500">Already Approved Paid</p>
                    <p className="font-semibold text-green-700">
                      {formatCurrency(approvedPaid)}
                    </p>
                  </div>

                  <div>
                    <p className="text-gray-500">Pending Payment</p>
                    <p className="font-semibold text-blue-700">
                      {formatCurrency(pendingPaymentAmount)}
                    </p>
                  </div>

                  <div>
                    <p className="text-gray-500">Outstanding</p>
                    <p className="font-semibold text-red-700">
                      {formatCurrency(monthlyOutstanding)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Duplicate pending warning */}

            {pendingCoversOutstanding && (
              <div className="bg-yellow-50 border border-yellow-200 rounded-md p-4 mb-5">
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    size={18}
                    className="text-yellow-700 mt-0.5"
                  />

                  <div className="text-sm text-yellow-800">
                    <p className="font-medium">
                      A payment is already awaiting approval
                    </p>

                    <p className="mt-1">
                      Pending:{" "}
                      <strong>{formatCurrency(pendingPaymentAmount)}</strong>
                    </p>

                    <p className="mt-1">
                      Please wait for admin approval before recording another
                      payment for this outstanding balance.
                    </p>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handlePayment} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Payment Amount
                  </label>

                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    className="w-full border rounded-md px-3 py-2"
                    placeholder="Enter amount"
                    disabled={
                      loadingRecord ||
                      !monthlyRecord ||
                      monthlyOutstanding <= 0 ||
                      pendingCoversOutstanding
                    }
                    required
                  />

                  {enteredPaymentAmount > 0 && monthlyRecord && (
                    <div className="mt-2 text-sm">
                      <span className="text-gray-500">
                        Remaining after this payment:
                      </span>{" "}
                      <span
                        className={
                          exceedsOutstanding
                            ? "font-semibold text-red-600"
                            : "font-semibold text-green-700"
                        }
                      >
                        {formatCurrency(remainingAfterCurrentPayment)}
                      </span>
                    </div>
                  )}

                  {exceedsOutstanding && (
                    <p className="text-xs text-red-600 mt-1">
                      Amount exceeds the approved outstanding balance.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">
                    Payment Method
                  </label>

                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full border rounded-md px-3 py-2"
                    disabled={loading || pendingCoversOutstanding}
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                    <option value="bank">Bank Transfer</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Transaction Reference
                  <span className="text-gray-400 font-normal"> (Optional)</span>
                </label>

                <input
                  type="text"
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  className="w-full border rounded-md px-3 py-2"
                  placeholder="Enter reference number"
                  disabled={loading || pendingCoversOutstanding}
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Installments
                </label>

                <select
                  value={installments}
                  onChange={(e) =>
                    setInstallments(parseInt(e.target.value, 10))
                  }
                  className="w-full border rounded-md px-3 py-2"
                  disabled={loading || pendingCoversOutstanding}
                >
                  <option value={1}>1 Payment (Full)</option>
                  <option value={2}>2 Installments</option>
                  <option value={3}>3 Installments</option>
                </select>

                {installments > 1 && (
                  <p className="text-sm text-gray-500 mt-1">
                    {formatCurrency(calculateInstallmentAmount())} per
                    installment (for reference only — this does not create
                    multiple backend payments)
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Notes{" "}
                  <span className="text-gray-400 font-normal">(Optional)</span>
                </label>

                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full border rounded-md px-3 py-2"
                  rows={2}
                  placeholder="Add any notes..."
                  disabled={loading || pendingCoversOutstanding}
                />
              </div>

              <button
                type="submit"
                disabled={
                  loading ||
                  loadingRecord ||
                  !monthlyRecord ||
                  monthlyOutstanding <= 0 ||
                  pendingCoversOutstanding ||
                  exceedsOutstanding
                }
                className="w-full bg-blue-600 text-white py-3 rounded-md font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading
                  ? "Processing..."
                  : pendingCoversOutstanding
                  ? "Awaiting Admin Approval"
                  : monthlyOutstanding <= 0
                  ? "Month Fully Paid"
                  : "Collect Payment"}
              </button>
            </form>
          </div>
        </>
      )}

      {/* ======================================================
          RECEIPT
          ====================================================== */}

      {showReceipt && (
        <ReceiptModal
          student={student}
          payment={receiptPayment}
          receiptPaymentAmount={receiptPaymentAmount}
          receiptPaymentMethod={receiptPaymentMethod}
          monthlyRecord={monthlyRecord}
          selectedYear={selectedYear}
          selectedMonth={selectedMonth}
          onClose={() => setShowReceipt(false)}
        />
      )}
    </div>
  );
}

// ============================================================
// RECEIPT MODAL
// ============================================================

function ReceiptModal({
  student,
  payment,
  receiptPaymentAmount,
  receiptPaymentMethod,
  monthlyRecord,
  selectedYear,
  selectedMonth,
  onClose,
}) {
  const monthlyExpected = Number(monthlyRecord?.expected_amount || 0);
  const previouslyApproved = Number(monthlyRecord?.amount_paid || 0);

  // Last-resort fallback only: the newest payment on the record.
  // This must never be the primary source for the receipt, since
  // it can point at a different payment than the one just submitted.
  const latestPayment = monthlyRecord?.payments?.length
    ? [...monthlyRecord.payments].sort(
        (a, b) =>
          new Date(b.created_at || b.payment_date || 0) -
          new Date(a.created_at || a.payment_date || 0)
      )[0]
    : null;

  // Priority: the exact created payment object > the amount/method
  // saved right after submission > the latest payment on the record.
  const currentPayment =
    Number(payment?.amount || 0) ||
    Number(receiptPaymentAmount || 0) ||
    Number(latestPayment?.amount || 0);

  const displayPaymentMethod =
    payment?.payment_method || receiptPaymentMethod || latestPayment?.payment_method || "—";

  const displayStatus = String(
    payment?.status || latestPayment?.status || "PENDING"
  ).toUpperCase();

  const displayReceiptNumber =
    payment?.receipt_number ||
    latestPayment?.receipt_number ||
    "Generated after recording";

  const displayPaymentDate =
    payment?.payment_date || latestPayment?.payment_date || null;

  // IMPORTANT:
  // This is the monthly balance after considering the current
  // payment, for receipt display only. The ledger's outstanding
  // balance remains based on approved payments only.
  const remainingMonthlyBalance = Math.max(
    0,
    monthlyExpected - previouslyApproved - currentPayment
  );

  const existingPending = (monthlyRecord?.payments || [])
    .filter(
      (p) => String(p.status || "").toUpperCase() === "PENDING"
    )
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const feeMonth = `${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}

        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-semibold">Payment Receipt</h2>

          <button
            onClick={onClose}
            type="button"
            aria-label="Close receipt"
            className="p-1 rounded hover:bg-gray-100"
          >
            <X size={20} />
          </button>
        </div>

        <div className="border rounded-lg p-6 space-y-4">
          {/* School */}

          <div className="text-center border-b pb-4">
            <h3 className="text-lg font-bold">SPS Accounts</h3>
            <p className="text-sm text-gray-500">Fee Payment Receipt</p>
          </div>

          {/* Student */}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-gray-500">Student:</span>
              <span className="ml-2">
                {student?.first_name} {student?.last_name}
              </span>
            </div>

            <div>
              <span className="text-gray-500">Admission No:</span>
              <span className="ml-2">{student?.admission_no}</span>
            </div>

            <div>
              <span className="text-gray-500">Class:</span>
              <span className="ml-2">
                {student?.school_class_name || student?.school_class}
              </span>
            </div>

            <div>
              <span className="text-gray-500">Date:</span>
              <span className="ml-2">
                {displayPaymentDate || new Date().toLocaleDateString()}
              </span>
            </div>
          </div>

          {/* Monthly fee */}

          <div className="border-t pt-4">
            <h4 className="font-semibold mb-3">Monthly Fee Breakdown</h4>

            <div className="bg-blue-50 border border-blue-100 rounded-md p-3 mb-3 text-sm text-blue-800">
              This receipt is specifically for <strong>{feeMonth}</strong>{" "}
              monthly tuition. Registration, admission, annual, uniform, and
              other unrelated fees are not included in this monthly payment.
            </div>

            <table className="w-full text-sm">
              <tbody>
                <tr>
                  <td className="py-1">Fee Month</td>
                  <td className="py-1 text-right font-medium">{feeMonth}</td>
                </tr>

                <tr>
                  <td className="py-1">Monthly Fee</td>
                  <td className="py-1 text-right">
                    {formatCurrency(monthlyExpected)}
                  </td>
                </tr>

                <tr>
                  <td className="py-1">Previously Approved</td>
                  <td className="py-1 text-right text-green-700">
                    {formatCurrency(previouslyApproved)}
                  </td>
                </tr>

                <tr>
                  <td className="py-1 font-medium">Current Payment</td>
                  <td className="py-1 text-right font-medium">
                    {formatCurrency(currentPayment)}
                  </td>
                </tr>

                <tr className="border-t">
                  <td className="py-2 font-semibold">
                    Remaining Monthly Balance
                  </td>
                  <td className="py-2 text-right font-semibold">
                    {formatCurrency(remainingMonthlyBalance)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Payment information */}

          <div className="border-t pt-4 text-sm space-y-2">
            <div className="flex justify-between">
              <span className="text-gray-500">Receipt Number:</span>
              <span className="font-medium">{displayReceiptNumber}</span>
            </div>

            <div className="flex justify-between">
              <span className="text-gray-500">Payment Method:</span>
              <span className="capitalize">{displayPaymentMethod}</span>
            </div>

            <div className="flex justify-between">
              <span className="text-gray-500">Payment Status:</span>
              <span
                className={`font-medium ${
                  displayStatus === "APPROVED"
                    ? "text-green-700"
                    : displayStatus === "REJECTED"
                    ? "text-red-700"
                    : "text-yellow-700"
                }`}
              >
                {displayStatus}
              </span>
            </div>
          </div>

          {/* Pending payment information */}

          {displayStatus === "PENDING" && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-md p-3 text-sm text-yellow-800">
              This payment is pending admin approval. It will not increase
              the approved paid amount until an admin approves it.
            </div>
          )}

          {existingPending > 0 && (
            <div className="flex justify-between text-sm text-blue-700 border-t pt-3">
              <span>Total Existing Pending Payments:</span>
              <span className="font-medium">
                {formatCurrency(existingPending)}
              </span>
            </div>
          )}

          {/* Approval result explanation */}

          {displayStatus === "APPROVED" && (
            <div className="bg-green-50 border border-green-200 rounded-md p-3 text-sm text-green-800">
              This payment has been approved and is included in the monthly
              paid amount.
            </div>
          )}

          {displayStatus === "REJECTED" && (
            <div className="bg-red-50 border border-red-200 rounded-md p-3 text-sm text-red-800">
              This payment was rejected and is not included in the approved
              paid amount.
            </div>
          )}
        </div>

        {/* Buttons */}

        <div className="flex justify-end gap-2 mt-4">
          <button
            onClick={onClose}
            type="button"
            className="px-4 py-2 border rounded-md text-sm"
          >
            Close
          </button>

          <button
            onClick={() => window.print()}
            type="button"
            className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm flex items-center gap-2"
          >
            <Printer size={16} />
            Print
          </button>
        </div>
      </div>
    </div>
  );
}