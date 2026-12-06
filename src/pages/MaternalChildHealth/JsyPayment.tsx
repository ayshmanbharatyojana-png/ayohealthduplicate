import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, LabelList, LineChart, Line
} from "recharts";

type RowData = {
  Completeness: string;
  Unit: string;
  "Health Facility Name": string;
  "Mantra Unique Id": string;
  "Date of Delivery": string;
  Status: string;
  "Aadhaar Status": string;
  "Pin Verification": string;
  "Payment Status": string;
};

const COLORS = {
  blue: "#2563eb",
  teal: "#0d9488",
  amber: "#d97706",
  purple: "#7c3aed",
  green: "#159b77",
  red: "#dc2626",
  slate: "#64748b",
};

const UNIT_CODE_TO_EXCLUDE_FROM_CHART = "UP02506085";
const TABLE_COLUMNS: (keyof RowData)[] = [
  "Unit",
  "Health Facility Name",
  "Mantra Unique Id",
  "Date of Delivery",
  "Status",
  "Aadhaar Status",
  "Pin Verification",
  "Payment Status",
];

function parseCSV(text: string): RowData[] {
  const records: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (ch === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((v) => v.trim() !== "")) records.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
    records.push(row);
  }

  const headers = (records.shift() ?? []).map((h) =>
    h.replace(/^\uFEFF/, "").trim().replace(/\s+/g, " ")
  );
  const required = [
    "Completeness", "Unit", "Health Facility Name", "Mantra Unique Id",
    "Date of Delivery", "Status", "Aadhaar Status", "Pin Verification", "Payment Status",
  ];
  const missing = required.filter((h) => !headers.includes(h));
  if (missing.length) {
    throw new Error(`CSV headings not recognized: ${missing.join(", ")}. Check the uploaded file and its column headings.`);
  }

  return records.map((values) => {
    const obj: Record<string, string> = {};
    headers.forEach((header, index) => {
      obj[header] = (values[index] ?? "").trim();
    });
    return {
      Completeness: obj["Completeness"] ?? "",
      Unit: obj["Unit"] ?? "",
      "Health Facility Name": obj["Health Facility Name"] ?? "",
      "Mantra Unique Id": obj["Mantra Unique Id"] ?? "",
      "Date of Delivery": obj["Date of Delivery"] ?? "",
      Status: obj["Status"] ?? "",
      "Aadhaar Status": obj["Aadhaar Status"] ?? "",
      "Pin Verification": obj["Pin Verification"] ?? "",
      "Payment Status": obj["Payment Status"] ?? "",
    };
  });
}

// Source Date of Delivery is strictly DD-MM-YY.
// Do not use new Date("DD-MM-YY"): JavaScript may interpret that as MM-DD-YY
// or apply browser-dependent parsing. Convert day/month/year explicitly.
function parseDeliveryMonth(value: string): string | null {
  const raw = value.trim();
  if (!raw || raw === "00-01-00") return null;

  const match = raw.match(/^(\d{2})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const twoDigitYear = Number(match[3]);
  const year = 2000 + twoDigitYear;

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  // Validate the actual calendar date (e.g. reject 31-02-26).
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) return null;

  return `${year}-${String(month).padStart(2, "0")}`;
}

const monthLabel = (key: string) => {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
};
const fmt = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n);
const pct = (n: number, denominator: number) => denominator ? `${(n / denominator * 100).toFixed(1)}%` : "0.0%";
const count = (rows: RowData[], field: keyof RowData, value: string) =>
  rows.filter((r) => r[field] === value).length;

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm shadow-lg">
      <div className="mb-1 font-semibold text-slate-800">{label}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} style={{ color: p.color }}>
          {p.name ?? p.dataKey}: {fmt(Number(p.value) || 0)}
        </div>
      ))}
    </div>
  );
}

export default function JsyPaymentReviewDashboard() {
  const [allRows, setAllRows] = useState<RowData[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [completeness, setCompleteness] = useState("All Completeness");
  const [fromMonth, setFromMonth] = useState("All Months");
  const [toMonth, setToMonth] = useState("All Months");
  const [unit, setUnit] = useState("All Units");
  const [facility, setFacility] = useState("All Facilities");
  const [paymentStatus, setPaymentStatus] = useState("All Payment Statuses");
  const [tableSearch, setTableSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}data/JsyPayment.csv?updated=${Date.now()}`)
      .then((res) => {
        if (!res.ok) throw new Error("Could not load public/data/JsyPayment.csv");
        return res.text();
      })
      .then((text) => {
        if (cancelled) return;
        const parsed = parseCSV(text);
        setAllRows(parsed);
        const availableMonths = parsed
          .map((r) => parseDeliveryMonth(r["Date of Delivery"]))
          .filter((m): m is string => Boolean(m))
          .sort();
        if (availableMonths.length) {
          setFromMonth(availableMonths[0]);
          setToMonth(availableMonths[availableMonths.length - 1]);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load JSY CSV");
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, []);

  const completenessOptions = useMemo(
    () => [...new Set(allRows.map((r) => r.Completeness).filter(Boolean))].sort(),
    [allRows]
  );
  const monthOptions = useMemo(
    () => [...new Set(allRows
      .map((r) => parseDeliveryMonth(r["Date of Delivery"]))
      .filter((m): m is string => Boolean(m)))].sort(),
    [allRows]
  );
  const unitOptions = useMemo(
    () => [...new Set(allRows.map((r) => r.Unit).filter(Boolean))]
      .filter((v) => v !== UNIT_CODE_TO_EXCLUDE_FROM_CHART)
      .sort((a, b) => a.localeCompare(b)),
    [allRows]
  );
  const paymentStatusOptions = useMemo(
    () => [...new Set(allRows.map((r) => r["Payment Status"]).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b)),
    [allRows]
  );

  const afterCompleteness = useMemo(
    () => allRows.filter((r) => completeness === "All Completeness" || r.Completeness === completeness),
    [allRows, completeness]
  );
  const facilitiesForUnit = useMemo(
    () => [...new Set(afterCompleteness
      .filter((r) => unit === "All Units" || r.Unit === unit)
      .map((r) => r["Health Facility Name"])
      .filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [afterCompleteness, unit]
  );

  useEffect(() => {
    if (facility !== "All Facilities" && !facilitiesForUnit.includes(facility)) {
      setFacility("All Facilities");
    }
  }, [facilitiesForUnit, facility]);

  const filteredRows = useMemo(
    () => afterCompleteness.filter((r) => {
      const deliveryMonth = parseDeliveryMonth(r["Date of Delivery"]);
      const withinFrom = fromMonth === "All Months" || (deliveryMonth !== null && deliveryMonth >= fromMonth);
      const withinTo = toMonth === "All Months" || (deliveryMonth !== null && deliveryMonth <= toMonth);
      return withinFrom && withinTo &&
        (unit === "All Units" || r.Unit === unit) &&
        (facility === "All Facilities" || r["Health Facility Name"] === facility) &&
        (paymentStatus === "All Payment Statuses" ||
          (paymentStatus === "__BLANK__" ? !r["Payment Status"] : r["Payment Status"] === paymentStatus));
    }),
    [afterCompleteness, fromMonth, toMonth, unit, facility, paymentStatus]
  );

  const total = filteredRows.length;
  const completed = count(filteredRows, "Completeness", "Delivery_Completed");
  const incomplete = count(filteredRows, "Completeness", "Delivery_Incompleted");
  const aadhaarVerified = count(filteredRows, "Aadhaar Status", "Verified");
  const aadhaarNotVerified = count(filteredRows, "Aadhaar Status", "Not Verified");
  const aadhaarOther = total - aadhaarVerified - aadhaarNotVerified;
  const pinVerified = count(filteredRows, "Pin Verification", "Verified");
  const pinNotVerified = count(filteredRows, "Pin Verification", "Not Verified");
  const pinOther = total - pinVerified - pinNotVerified;
  const paid = count(filteredRows, "Payment Status", "Payment Completed");
  const notPaid = count(filteredRows, "Payment Status", "Not Paid");
  const proposal = count(filteredRows, "Payment Status", "Proposal Initiated");
  const paymentOther = total - paid - notPaid - proposal;

  const chartRows = useMemo(
    () => filteredRows.filter((r) => r.Unit !== UNIT_CODE_TO_EXCLUDE_FROM_CHART),
    [filteredRows]
  );
  const unitChartData = useMemo(() => {
    const map = new Map<string, number>();
    chartRows.forEach((r) => map.set(r.Unit, (map.get(r.Unit) ?? 0) + 1));
    return [...map.entries()].map(([name, records]) => ({ name, records }))
      .sort((a, b) => a.records - b.records);
  }, [chartRows]);

  const facilityChartData = useMemo(() => {
    const map = new Map<string, number>();
    filteredRows.forEach((r) => map.set(r["Health Facility Name"], (map.get(r["Health Facility Name"]) ?? 0) + 1));
    return [...map.entries()].map(([name, records]) => ({ name, records }))
      .sort((a, b) => b.records - a.records).slice(0, 10).reverse();
  }, [filteredRows]);

  const deliveryStatusData = [
    { name: "Completed", records: completed },
    { name: "Incomplete", records: incomplete },
  ];
  const verificationData = [
    { name: "Aadhaar", verified: aadhaarVerified, notVerified: aadhaarNotVerified, other: aadhaarOther },
    { name: "PIN", verified: pinVerified, notVerified: pinNotVerified, other: pinOther },
  ];
  const paymentData = [
    { name: "Paid", records: paid },
    { name: "Not Paid", records: notPaid },
    { name: "Proposal", records: proposal },
    { name: "Blank / Other", records: paymentOther },
  ];

  const monthlyData = useMemo(() => {
    const map = new Map<string, number>();
    filteredRows.forEach((r) => {
      const key = parseDeliveryMonth(r["Date of Delivery"]);
      if (key) map.set(key, (map.get(key) ?? 0) + 1);
    });
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([month, records]) => ({ month: monthLabel(month), records }));
  }, [filteredRows]);

  const visibleRows = useMemo(
    () => filteredRows.filter((r) =>
      TABLE_COLUMNS.map((c) => r[c]).join(" ").toLowerCase().includes(tableSearch.toLowerCase())
    ),
    [filteredRows, tableSearch]
  );

  const exportCSV = () => {
    const escape = (value: string) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const lines = [
      TABLE_COLUMNS.map(escape).join(","),
      ...visibleRows.map((r) => TABLE_COLUMNS.map((c) => escape(r[c])).join(",")),
    ];
    const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "JSY_Filtered_Review_Spill_Table.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetFilters = () => {
    setCompleteness("All Completeness");
    setFromMonth(monthOptions[0] ?? "All Months");
    setToMonth(monthOptions[monthOptions.length - 1] ?? "All Months");
    setUnit("All Units");
    setFacility("All Facilities");
    setPaymentStatus("All Payment Statuses");
    setTableSearch("");
  };

  if (loading) return <div className="p-6 text-slate-600">Loading JSY review data…</div>;
  if (error) return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-rose-700">
      <b>JSY CSV could not be loaded.</b>
      <p className="mt-1 text-sm">{error}</p>
      <p className="mt-2 text-sm">Upload the file to <code>public/data/JsyPayment.csv</code> and refresh.</p>
    </div>
  );

  const BreakdownCard = ({ title, items }: {
    title: string; items: { label: string; value: number; color: string; percentage: boolean }[];
  }) => (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">{title}</h3>
      <div className="space-y-3">
        {items.map((item) => (
          <div key={item.label} className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-600">{item.label}</div>
              <div className="mt-0.5 text-xl font-bold tabular-nums text-[#10243b]">{fmt(item.value)}</div>
            </div>
            {item.percentage && (
              <span className="shrink-0 text-sm font-semibold tabular-nums" style={{ color: item.color }}>
                {pct(item.value, total)}
              </span>
            )}
          </div>
        ))}
      </div>
    </section>
  );

  return (
    <main className="min-h-screen space-y-5 bg-slate-50 p-4 text-slate-800 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-blue-700">Ayodhya District Health Dashboard</p>
          <h1 className="text-2xl font-bold text-[#10243b] md:text-3xl">JSY Delivery & Payment Review Dashboard</h1>
          <p className="mt-1 text-sm text-slate-500">Delivery completeness · Aadhaar & PIN verification · Payment pipeline</p>
        </div>
        <button onClick={exportCSV} className="rounded-lg bg-[#10243b] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700">
          Export filtered table
        </button>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Dashboard Filters</h2>
          <button onClick={resetFilters} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50">Reset Filters</button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            From Month (Delivery Date)
            <select value={fromMonth} onChange={(e) => setFromMonth(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800">
              <option value="All Months">All Months</option>
              {monthOptions.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            To Month (Delivery Date)
            <select value={toMonth} onChange={(e) => setToMonth(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800">
              <option value="All Months">All Months</option>
              {monthOptions.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            1. Completeness
            <select value={completeness} onChange={(e) => setCompleteness(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800">
              <option>All Completeness</option>
              {completenessOptions.map((v) => <option key={v}>{v}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            2. Unit
            <select value={unit} onChange={(e) => { setUnit(e.target.value); setFacility("All Facilities"); }} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800">
              <option>All Units</option>
              {unitOptions.map((v) => <option key={v}>{v}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            3. Health Facility Name
            <select value={facility} onChange={(e) => setFacility(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800">
              <option>All Facilities</option>
              {facilitiesForUnit.map((v) => <option key={v}>{v}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            4. Payment Status
            <select value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800">
              <option value="All Payment Statuses">All Payment Statuses</option>
              {paymentStatusOptions.map((v) => <option key={v} value={v}>{v}</option>)}
              <option value="__BLANK__">Blank / Not recorded</option>
            </select>
          </label>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          {fmt(total)} matching delivery records · {fmt(new Set(filteredRows.map((r) => r["Health Facility Name"])).size)} facilities · Delivery month range: {fromMonth === "All Months" ? "All" : monthLabel(fromMonth)} to {toMonth === "All Months" ? "All" : monthLabel(toMonth)}
        </p>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <BreakdownCard title="1. Total Delivery" items={[
          { label: "Completed", value: completed, color: COLORS.blue, percentage: false },
          { label: "Incomplete", value: incomplete, color: COLORS.amber, percentage: false },
        ]} />
        <BreakdownCard title="2. Aadhaar Verification" items={[
          { label: "Verified", value: aadhaarVerified, color: COLORS.teal, percentage: true },
          { label: "Not verified", value: aadhaarNotVerified, color: COLORS.amber, percentage: true },
          ...(aadhaarOther ? [{ label: "Other / unclassified", value: aadhaarOther, color: COLORS.purple, percentage: true }] : []),
        ]} />
        <BreakdownCard title="3. PIN Verification" items={[
          { label: "Verified", value: pinVerified, color: COLORS.teal, percentage: true },
          { label: "Not verified", value: pinNotVerified, color: COLORS.amber, percentage: true },
          ...(pinOther ? [{ label: "Other / unclassified", value: pinOther, color: COLORS.purple, percentage: true }] : []),
        ]} />
        <BreakdownCard title="4. Payment Status" items={[
          { label: "Paid", value: paid, color: COLORS.teal, percentage: true },
          { label: "Not paid", value: notPaid, color: COLORS.amber, percentage: true },
          { label: "Proposal initiated", value: proposal, color: COLORS.blue, percentage: true },
          ...(paymentOther ? [{ label: "Blank / other", value: paymentOther, color: COLORS.purple, percentage: true }] : []),
        ]} />
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-semibold">Delivery Completeness</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deliveryStatusData} margin={{ top: 25, right: 8, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="records" name="Records" fill={COLORS.blue} radius={[5,5,0,0]}>
                  <LabelList dataKey="records" position="top" formatter={(v: any) => fmt(Number(v) || 0)} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-semibold">Aadhaar & PIN Verification</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={verificationData} margin={{ top: 25, right: 8, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip content={<ChartTooltip />} />
                <Legend />
                <Bar dataKey="verified" name="Verified" fill={COLORS.green}>
                  <LabelList dataKey="verified" position="top" formatter={(v: any) => fmt(Number(v) || 0)} />
                </Bar>
                <Bar dataKey="notVerified" name="Not Verified" fill={COLORS.amber}>
                  <LabelList dataKey="notVerified" position="top" formatter={(v: any) => fmt(Number(v) || 0)} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-semibold">Payment Status Distribution</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={paymentData} margin={{ top: 25, right: 8, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="records" name="Records" fill={COLORS.teal} radius={[5,5,0,0]}>
                  <LabelList dataKey="records" position="top" formatter={(v: any) => fmt(Number(v) || 0)} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-semibold">Unit-wise Delivery Records</h2>
          <p className="mb-2 text-xs text-slate-500">Unrecognized Unit code excluded from this chart only: {UNIT_CODE_TO_EXCLUDE_FROM_CHART} ({fmt(allRows.filter((r) => r.Unit === UNIT_CODE_TO_EXCLUDE_FROM_CHART).length)} record). It remains in KPI totals and the spill table.</p>
          <div className="h-[430px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={unitChartData} layout="vertical" margin={{ top: 8, right: 35, left: 15, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" />
                <YAxis type="category" dataKey="name" width={125} tick={{ fontSize: 11 }} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="records" name="Delivery records" fill={COLORS.blue} radius={[0,4,4,0]}>
                  <LabelList dataKey="records" position="right" formatter={(v: any) => fmt(Number(v) || 0)} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-semibold">Top 10 Facilities by Delivery Records</h2>
          <div className="h-[430px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={facilityChartData} layout="vertical" margin={{ top: 8, right: 35, left: 12, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" />
                <YAxis type="category" dataKey="name" width={145} tick={{ fontSize: 10 }} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="records" name="Delivery records" fill={COLORS.teal} radius={[0,4,4,0]}>
                  <LabelList dataKey="records" position="right" formatter={(v: any) => fmt(Number(v) || 0)} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 font-semibold">Month-wise Delivery Trend</h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={monthlyData} margin={{ top: 25, right: 18, left: 8, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" />
              <YAxis />
              <Tooltip content={<ChartTooltip />} />
              <Line type="monotone" dataKey="records" name="Delivery records" stroke={COLORS.blue} strokeWidth={2.5} dot={{ r: 4 }}>
                <LabelList dataKey="records" position="top" formatter={(v: any) => fmt(Number(v) || 0)} />
              </Line>
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Complete Record-wise Spill Table</h2>
            <p className="mt-1 text-xs text-slate-500">Eight requested fields · all filtered records · no pagination</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input value={tableSearch} onChange={(e) => setTableSearch(e.target.value)} placeholder="Search table…" className="w-56 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <button onClick={exportCSV} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50">Export CSV</button>
          </div>
        </div>
        <div className="max-h-[680px] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[1250px] border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100">
              <tr>
                {TABLE_COLUMNS.map((c) => <th key={c} className="whitespace-nowrap border-b border-slate-200 px-3 py-3 text-left font-bold text-slate-700">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((r, i) => (
                <tr key={`${r["Mantra Unique Id"]}-${i}`} className="border-b border-slate-100 odd:bg-white even:bg-slate-50 hover:bg-blue-50">
                  {TABLE_COLUMNS.map((c) => <td key={c} className="whitespace-nowrap px-3 py-2">{r[c] || "—"}</td>)}
                </tr>
              ))}
              {!visibleRows.length && <tr><td colSpan={TABLE_COLUMNS.length} className="px-4 py-8 text-center text-slate-500">No matching records.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
          <span>Showing {fmt(visibleRows.length)} of {fmt(filteredRows.length)} filtered records · Pagination disabled</span>
          <span>Excluded Unit code remains visible here: {UNIT_CODE_TO_EXCLUDE_FROM_CHART}</span>
        </div>
      </section>
    </main>
  );
}
