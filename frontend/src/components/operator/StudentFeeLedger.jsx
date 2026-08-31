import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  X,
} from "lucide-react";
import { getStudentLedger } from "../../api/fees";
import FeeCollectionPanel from "../fees/FeeCollectionPanel";

const STATUS_STYLES = {
  PAID: "bg-green-100 text-green-700 border-green-200",
  PARTIAL: "bg-yellow-100 text-yellow-700 border-yellow-200",
  PENDING: "bg-gray-100 text-gray-700 border-gray-200",
  UNPAID: "bg-gray-100 text-gray-700 border-gray-200",
  OVERDUE: "bg-red-100 text-red-700 border-red-200",
};

const money = (value) => `₹${Number(value || 0).toFixed(2)}`;

const numberValue = (value) => {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/*
 * The backend MonthlyFeeRecord status is the source of truth.
 *
 * PENDING means there is no approved amount yet.
 * We display that as UNPAID in the student-facing ledger because
 * "pending payment" is separately shown from the monthly status.
 */
const statusLabel = (status) => {
  if (status === "PENDING") return "UNPAID";
  if (status === "UNPAID") return "UNPAID";
  return status || "UNPAID";
};

function getCurrentAcademicStartYear() {
  const now = new Date();

  // Academic year runs April -> March.
  return now.getMonth() >= 3
    ? now.getFullYear()
    : now.getFullYear() - 1;
}

function getPendingAmount(row) {
  return (row?.payments || [])
    .filter((payment) => payment.status === "PENDING")
    .reduce(
      (sum, payment) => sum + numberValue(payment.amount),
      0
    );
}

function getApprovedAmountFromPayments(row) {
  return (row?.payments || [])
    .filter((payment) => payment.status === "APPROVED")
    .reduce(
      (sum, payment) => sum + numberValue(payment.amount),
      0
    );
}

export default function StudentFeeLedger({ student }) {
  const [academicStartYear, setAcademicStartYear] = useState(
    getCurrentAcademicStartYear()
  );

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [selectedRow, setSelectedRow] = useState(null);
  const [collectingRow, setCollectingRow] = useState(null);

  const academicEndYear = academicStartYear + 1;

  /*
   * Loads both calendar years required for one academic year.
   *
   * Example:
   * 2026-27 =
   * April 2026 -> December 2026
   * January 2027 -> March 2027
   */
  const loadLedger = async () => {
    if (!student?.id) return;

    setLoading(true);
    setError("");

    try {
      const [firstYearResponse, secondYearResponse] =
        await Promise.all([
          getStudentLedger(
            student.id,
            academicStartYear
          ),
          getStudentLedger(
            student.id,
            academicEndYear
          ),
        ]);

      const firstYear =
        firstYearResponse.data?.results ||
        firstYearResponse.data ||
        [];

      const secondYear =
        secondYearResponse.data?.results ||
        secondYearResponse.data ||
        [];

      const academicRows = [
        ...firstYear.filter(
          (row) => Number(row.month) >= 4
        ),
        ...secondYear.filter(
          (row) => Number(row.month) <= 3
        ),
      ].sort((a, b) => {
        const aDate =
          Number(a.year) * 100 + Number(a.month);

        const bDate =
          Number(b.year) * 100 + Number(b.month);

        return aDate - bDate;
      });

      setRows(academicRows);
    } catch (err) {
      console.error(
        "Failed to load student fee ledger:",
        err
      );

      setRows([]);
      setError(
        "Couldn't load the fee ledger for this student."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLedger();

    // loadLedger intentionally depends on the selected academic year
    // and student. We don't need it recreated as a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student?.id, academicStartYear]);

  /*
   * Yearly totals are calculated ONLY from MonthlyFeeRecord fields.
   *
   * expected_amount = expected
   * amount_paid     = approved paid
   * balance         = outstanding
   *
   * Pending SimplePayments are deliberately excluded from Paid.
   */
  const summary = useMemo(() => {
    const totalExpected = rows.reduce(
      (sum, row) =>
        sum + Math.max(0, numberValue(row.expected_amount)),
      0
    );

    const totalPaid = rows.reduce(
      (sum, row) =>
        sum + Math.max(0, numberValue(row.amount_paid)),
      0
    );

    const totalOutstanding = rows.reduce(
      (sum, row) =>
        sum + Math.max(0, numberValue(row.balance)),
      0
    );

    const pendingPayment = rows.reduce(
      (sum, row) =>
        sum + getPendingAmount(row),
      0
    );

    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    const currentRow = rows.find(
      (row) =>
        Number(row.month) === currentMonth &&
        Number(row.year) === currentYear
    );

    return {
      totalExpected,
      totalPaid,
      totalOutstanding,
      pendingPayment,
      currentRow,
    };
  }, [rows]);

  const years = Array.from(
    { length: 5 },
    (_, index) =>
      getCurrentAcademicStartYear() - 2 + index
  );

  if (!student) return null;

  return (
    <div className="mt-2 space-y-6">

      {/* =====================================================
          ACADEMIC YEAR
      ====================================================== */}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">

        <div>
          <p className="text-sm font-medium text-gray-700">
            Academic Year
          </p>

          <select
            value={academicStartYear}
            onChange={(e) =>
              setAcademicStartYear(
                Number(e.target.value)
              )
            }
            className="mt-1 border rounded-md px-3 py-2 bg-white text-sm"
            disabled={loading}
          >
            {years.map((year) => (
              <option
                key={year}
                value={year}
              >
                {year}-
                {String(year + 1).slice(-2)}
              </option>
            ))}
          </select>
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading fee ledger...
          </div>
        )}

      </div>

      {/* =====================================================
          ERROR
      ====================================================== */}

      {error && (
        <div className="flex items-start gap-2 bg-red-50 text-red-700 text-sm px-4 py-3 rounded-md border border-red-200">

          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />

          <span>{error}</span>

        </div>
      )}

      {/* =====================================================
          EMPTY
      ====================================================== */}

      {!loading &&
        !error &&
        rows.length === 0 && (
          <div className="bg-gray-50 border rounded-lg p-6 text-sm text-gray-500">
            No monthly fee records exist for{" "}
            {academicStartYear}-
            {String(academicEndYear).slice(-2)} yet.
          </div>
        )}

      {/* =====================================================
          DATA
      ====================================================== */}

      {!loading &&
        !error &&
        rows.length > 0 && (
          <>

            {/* =================================================
                YEARLY SUMMARY
            ================================================== */}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">

              <SummaryCard
                label="Total Expected"
                value={money(
                  summary.totalExpected
                )}
              />

              <SummaryCard
                label="Total Paid"
                value={money(
                  summary.totalPaid
                )}
                valueClass="text-green-700"
              />

              <SummaryCard
                label="Outstanding"
                value={money(
                  summary.totalOutstanding
                )}
                valueClass={
                  summary.totalOutstanding > 0
                    ? "text-red-700"
                    : "text-green-700"
                }
              />

              <SummaryCard
                label="Current Month Due"
                value={
                  summary.currentRow
                    ? money(
                        Math.max(
                          0,
                          numberValue(
                            summary.currentRow
                              .balance
                          )
                        )
                      )
                    : "Not in selected year"
                }
              />

              <SummaryCard
                label="Current Month Status"
                value={
                  summary.currentRow
                    ? statusLabel(
                        summary.currentRow.status
                      )
                    : "Not in selected year"
                }
              />

            </div>

            {/* =================================================
                PENDING YEARLY NOTICE
            ================================================== */}

            {summary.pendingPayment > 0 && (
              <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 text-blue-800 rounded-lg p-4 text-sm">

                <Clock className="w-4 h-4 mt-0.5 shrink-0" />

                <div>

                  <p className="font-medium">
                    Pending payments are not included
                    in Paid.
                  </p>

                  <p className="mt-1">
                    Pending across this academic year:{" "}
                    <strong>
                      {money(
                        summary.pendingPayment
                      )}
                    </strong>
                  </p>

                </div>

              </div>
            )}

            {/* =================================================
                MONTHLY LEDGER
            ================================================== */}

            <div className="border rounded-lg overflow-hidden">

              <div className="px-4 py-3 border-b bg-gray-50">

                <h3 className="font-semibold text-gray-900">
                  Monthly Fee Ledger
                </h3>

                <p className="text-xs text-gray-500 mt-1">
                  Approved payments increase Paid.
                  Pending payments are shown separately.
                </p>

              </div>

              <div className="overflow-x-auto">

                <table className="w-full min-w-[900px] text-sm">

                  <thead className="bg-gray-50 border-b">

                    <tr>

                      <th className="text-left px-4 py-3 font-medium text-gray-600">
                        Month
                      </th>

                      <th className="text-right px-4 py-3 font-medium text-gray-600">
                        Expected
                      </th>

                      <th className="text-right px-4 py-3 font-medium text-gray-600">
                        Paid
                      </th>

                      <th className="text-right px-4 py-3 font-medium text-gray-600">
                        Outstanding
                      </th>

                      <th className="text-left px-4 py-3 font-medium text-gray-600">
                        Due Date
                      </th>

                      <th className="text-left px-4 py-3 font-medium text-gray-600">
                        Status
                      </th>

                      <th className="text-left px-4 py-3 font-medium text-gray-600">
                        Action
                      </th>

                    </tr>

                  </thead>

                  <tbody className="divide-y">

                    {rows.map((row) => {

                      const pending =
                        getPendingAmount(row);

                      const expected =
                        Math.max(
                          0,
                          numberValue(
                            row.expected_amount
                          )
                        );

                      const approvedPaid =
                        Math.max(
                          0,
                          numberValue(
                            row.amount_paid
                          )
                        );

                      /*
                       * Monthly outstanding is based on the
                       * MonthlyFeeRecord, never on legacy
                       * student fee totals.
                       */
                      const outstanding =
                        Math.max(
                          0,
                          expected -
                            approvedPaid
                        );

                      const canCollect =
                        row.status !== "PAID" &&
                        outstanding > 0;

                      return (
                        <tr
                          key={row.id}
                          className="hover:bg-gray-50"
                        >

                          {/* Month */}

                          <td className="px-4 py-3 font-medium text-gray-900">
                            {row.month_label ||
                              `${row.month}/${row.year}`}
                          </td>

                          {/* Expected */}

                          <td className="px-4 py-3 text-right">
                            {money(expected)}
                          </td>

                          {/* Approved Paid */}

                          <td className="px-4 py-3 text-right text-green-700 font-medium">
                            {money(approvedPaid)}
                          </td>

                          {/* Outstanding */}

                          <td
                            className={`px-4 py-3 text-right font-medium ${
                              outstanding > 0
                                ? "text-red-700"
                                : "text-green-700"
                            }`}
                          >
                            {money(outstanding)}
                          </td>

                          {/* Due Date */}

                          <td className="px-4 py-3">
                            {row.due_date || "-"}
                          </td>

                          {/* Status */}

                          <td className="px-4 py-3">

                            <div className="flex flex-col items-start gap-1">

                              <span
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-xs font-medium ${
                                  STATUS_STYLES[
                                    row.status
                                  ] ||
                                  STATUS_STYLES.PENDING
                                }`}
                              >

                                {row.status ===
                                  "PAID" && (
                                  <CheckCircle2 className="w-3 h-3" />
                                )}

                                {statusLabel(
                                  row.status
                                )}

                              </span>

                              {pending > 0 && (
                                <span className="text-xs text-blue-700 font-medium">
                                  Pending{" "}
                                  {money(pending)}
                                </span>
                              )}

                            </div>

                          </td>

                          {/* Actions */}

                          <td className="px-4 py-3">

                            <div className="flex flex-wrap gap-2">

                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedRow(
                                    selectedRow?.id ===
                                      row.id
                                      ? null
                                      : row
                                  )
                                }
                                className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 text-xs font-medium"
                              >
                                <Eye className="w-3.5 h-3.5" />

                                Details
                              </button>

                              {canCollect && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollectingRow(
                                      collectingRow?.id ===
                                        row.id
                                        ? null
                                        : row
                                    )
                                  }
                                  className="text-xs bg-blue-600 text-white rounded-md px-2.5 py-1.5 hover:bg-blue-700"
                                >
                                  Collect Payment
                                </button>
                              )}

                            </div>

                          </td>

                        </tr>
                      );
                    })}

                  </tbody>

                </table>

              </div>

            </div>

            {/* =================================================
                MONTH DETAILS
            ================================================== */}

            {selectedRow && (
              <MonthDetails
                row={selectedRow}
                onClose={() =>
                  setSelectedRow(null)
                }
              />
            )}

            {/* =================================================
                PAYMENT COLLECTION
            ================================================== */}

            {collectingRow && (
              <div className="border rounded-lg bg-gray-50 p-4">

                <div className="flex items-center justify-between mb-3">

                  <div>

                    <h3 className="font-semibold text-gray-900">
                      Collect Payment:{" "}
                      {collectingRow.month_label ||
                        `${collectingRow.month}/${collectingRow.year}`}
                    </h3>

                    <p className="text-xs text-gray-500 mt-1">
                      Expected:{" "}
                      {money(
                        collectingRow.expected_amount
                      )}
                      {" · "}
                      Approved Paid:{" "}
                      {money(
                        collectingRow.amount_paid
                      )}
                      {" · "}
                      Outstanding:{" "}
                      {money(
                        Math.max(
                          0,
                          numberValue(
                            collectingRow.balance
                          )
                        )
                      )}
                    </p>

                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setCollectingRow(null)
                    }
                    className="text-gray-500 hover:text-gray-700"
                    aria-label="Close payment collection"
                  >
                    <X className="w-5 h-5" />
                  </button>

                </div>

                <FeeCollectionPanel
                  key={collectingRow.id}
                  student={student}
                  initialYear={collectingRow.year}
                  initialMonth={collectingRow.month}
                  onPaymentRecorded={async () => {
                    /*
                     * Refresh the complete student ledger after
                     * payment creation.
                     *
                     * This refreshes:
                     * - monthly ledger
                     * - approved amount
                     * - pending amount
                     * - status
                     * - yearly summary
                     */
                    await loadLedger();

                    setCollectingRow(null);
                  }}
                />

              </div>
            )}

          </>
        )}

    </div>
  );
}

/* =========================================================
   SUMMARY CARD
========================================================= */

function SummaryCard({
  label,
  value,
  valueClass = "text-gray-900",
}) {
  return (
    <div className="border rounded-lg p-4 bg-white">

      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
        {label}
      </p>

      <p
        className={`text-xl font-bold mt-1 ${valueClass}`}
      >
        {value}
      </p>

    </div>
  );
}

/* =========================================================
   MONTH DETAILS
========================================================= */

function MonthDetails({ row, onClose }) {
  const pendingPayments =
    (row.payments || []).filter(
      (payment) =>
        payment.status === "PENDING"
    );

  const approvedPayments =
    (row.payments || []).filter(
      (payment) =>
        payment.status === "APPROVED"
    );

  const pendingTotal =
    pendingPayments.reduce(
      (sum, payment) =>
        sum + numberValue(payment.amount),
      0
    );

  const approvedTotal =
    approvedPayments.reduce(
      (sum, payment) =>
        sum + numberValue(payment.amount),
      0
    );

  const expected =
    Math.max(
      0,
      numberValue(row.expected_amount)
    );

  const approvedPaid =
    Math.max(
      0,
      numberValue(row.amount_paid)
    );

  const outstanding =
    Math.max(
      0,
      expected - approvedPaid
    );

  return (
    <div className="border rounded-lg p-5 bg-white">

      {/* Header */}

      <div className="flex items-start justify-between gap-3">

        <div>

          <h3 className="text-lg font-semibold text-gray-900">
            {row.month_label ||
              `${row.month}/${row.year}`}{" "}
            Details
          </h3>

          <p className="text-sm text-gray-500">
            Academic Year{" "}
            {row.year}-
            {String(
              Number(row.year) + 1
            ).slice(-2)}
          </p>

        </div>

        <button
          type="button"
          onClick={onClose}
          className="text-sm text-gray-500 hover:text-gray-700"
        >
          Close
        </button>

      </div>

      {/* Month summary */}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-4">

        <DetailValue
          label="Expected Fee"
          value={money(expected)}
        />

        <DetailValue
          label="Approved Paid"
          value={money(approvedPaid)}
        />

        <DetailValue
          label="Outstanding"
          value={money(outstanding)}
        />

        <DetailValue
          label="Due Date"
          value={row.due_date || "-"}
        />

        <DetailValue
          label="Status"
          value={statusLabel(row.status)}
        />

      </div>

      {/* Pending payment */}

      {pendingTotal > 0 && (
        <div className="mt-4 bg-blue-50 border border-blue-200 rounded-md px-3 py-3 text-sm text-blue-800">

          <p className="font-medium">
            Pending Payment:{" "}
            {money(pendingTotal)}
          </p>

          <p className="mt-1">
            Pending payments are not included in
            Approved Paid or Outstanding calculations
            until an admin approves them.
          </p>

        </div>
      )}

      {/* Payment history */}

      <div className="mt-5">

        <h4 className="font-semibold text-gray-900 mb-2">
          Payment History
        </h4>

        {row.payments?.length ? (

          <div className="overflow-x-auto border rounded-md">

            <table className="w-full min-w-[750px] text-sm">

              <thead className="bg-gray-50 border-b">

                <tr>

                  <th className="text-left px-3 py-2">
                    Receipt Number
                  </th>

                  <th className="text-left px-3 py-2">
                    Payment Date
                  </th>

                  <th className="text-right px-3 py-2">
                    Amount
                  </th>

                  <th className="text-left px-3 py-2">
                    Method
                  </th>

                  <th className="text-left px-3 py-2">
                    Status
                  </th>

                  <th className="text-left px-3 py-2">
                    Received By
                  </th>

                </tr>

              </thead>

              <tbody className="divide-y">

                {row.payments.map(
                  (payment) => (
                    <tr
                      key={payment.id}
                    >

                      <td className="px-3 py-2 font-medium">
                        {payment.receipt_number ||
                          "-"}
                      </td>

                      <td className="px-3 py-2">
                        {payment.payment_date ||
                          "-"}
                      </td>

                      <td className="px-3 py-2 text-right">
                        {money(
                          payment.amount
                        )}
                      </td>

                      <td className="px-3 py-2 capitalize">
                        {payment.payment_method ||
                          "-"}
                      </td>

                      <td className="px-3 py-2">

                        <span
                          className={`px-2 py-1 rounded-full border text-xs font-medium ${
                            STATUS_STYLES[
                              payment.status
                            ] ||
                            STATUS_STYLES.PENDING
                          }`}
                        >
                          {payment.status}
                        </span>

                      </td>

                      <td className="px-3 py-2">
                        {payment.received_by_name ||
                          "-"}
                      </td>

                    </tr>
                  )
                )}

              </tbody>

            </table>

          </div>

        ) : (

          <p className="text-sm text-gray-500">
            No payments recorded for this month.
          </p>

        )}

        {approvedPayments.length > 0 && (
          <p className="text-xs text-gray-500 mt-2">
            Approved payment total:{" "}
            {money(approvedTotal)}
          </p>
        )}

      </div>

    </div>
  );
}

/* =========================================================
   DETAIL VALUE
========================================================= */

function DetailValue({
  label,
  value,
}) {
  return (
    <div className="bg-gray-50 rounded-md p-3">

      <p className="text-xs text-gray-500">
        {label}
      </p>

      <p className="font-semibold text-gray-900 mt-1">
        {value}
      </p>

    </div>
  );
}