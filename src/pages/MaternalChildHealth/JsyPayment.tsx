import { useEffect, useMemo, useRef, useState } from "react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, LabelList, LineChart, Line
} from "recharts";

type RowData = {
  Month: string;
  Unit: string;
  "Health Facility Name": string;
  Status: string;
  "Aadhaar Status": string;
  "Pin Verification": string;
  "Not Paid": number;
  "Payment Completed": number;
  "Proposal Initiated": number;
  "Total Delivery": number;
};

const TABLE_COLUMNS: (keyof RowData)[] = [
  "Month", "Unit", "Health Facility Name", "Status", "Aadhaar Status",
  "Pin Verification", "Not Paid", "Proposal Initiated", "Payment Completed", "Total Delivery"
];
const COLORS = {
  blue: "#2864df", green: "#169b7b", amber: "#d97706",
  teal: "#0d9488", purple: "#7c3aed", slate: "#64748b"
};
const BAD_UNIT = "UP02506085";

function parseCsv(text: string): RowData[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === "," && !quoted) {
      row.push(cell); cell = "";
    } else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some(v => v.trim())) rows.push(row);
      row = []; cell = "";
    } else cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  const headers = (rows.shift() || []).map(v => v.replace(/^\uFEFF/, "").trim());
  const required = TABLE_COLUMNS as string[];
  const missing = required.filter(h => !headers.includes(h));
  if (missing.length) throw new Error(`CSV columns missing: ${missing.join(", ")}`);
  return rows.map(values => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => obj[h] = (values[i] ?? "").trim());
    return {
      Month: obj.Month, Unit: obj.Unit, "Health Facility Name": obj["Health Facility Name"],
      Status: obj.Status, "Aadhaar Status": obj["Aadhaar Status"],
      "Pin Verification": obj["Pin Verification"],
      "Not Paid": Number(obj["Not Paid"]) || 0,
      "Payment Completed": Number(obj["Payment Completed"]) || 0,
      "Proposal Initiated": Number(obj["Proposal Initiated"]) || 0,
      "Total Delivery": Number(obj["Total Delivery"]) || 0
    };
  });
}

function monthDate(value: string): number {
  const match = value.trim().match(/^([A-Za-z]{3})-(\d{2}|\d{4})$/);
  if (!match) return NaN;
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const month = months.findIndex(m => m.toLowerCase() === match[1].toLowerCase());
  if (month < 0) return NaN;
  let year = Number(match[2]);
  if (year < 100) year += 2000;
  return year * 12 + month;
}
const fmt = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n);
const percent = (n: number, d: number) => d ? `${(n / d * 100).toFixed(1)}%` : "0.0%";

function Tip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900">
    <div className="mb-1 font-bold text-slate-800 dark:text-slate-100">{label}</div>
    {payload.map((p: any) => <div key={p.dataKey} style={{ color: p.color }}>{p.name}: {fmt(Number(p.value) || 0)}</div>)}
  </div>;
}

function EllipseRateLabel(props: any) {
  const { x, y, width, value } = props;
  if (x == null || y == null || width == null) return null;
  const cx = Number(x) + Number(width) / 2;
  const cy = Math.max(18, Number(y) - 48);
  return <g>
    <ellipse cx={cx} cy={cy} rx={31} ry={14} fill="#e9d5ff" stroke="#7c3aed" strokeWidth={1.8} />
    <text x={cx} y={cy + 4} textAnchor="middle" fontSize={9} fontWeight={700} fill="#075985">
      {`${Number(value || 0).toFixed(1)}%`}
    </text>
  </g>;
}

export default function JsyPaymentReviewDashboard() {
  const [allRows, setAllRows] = useState<RowData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [fromMonth, setFromMonth] = useState("");
  const [toMonth, setToMonth] = useState("");
  const [status, setStatus] = useState("All Statuses");
  const [unit, setUnit] = useState("All Units");
  const [facility, setFacility] = useState("All Facilities");
  const [search, setSearch] = useState("");
  const [isDarkTheme, setIsDarkTheme] = useState(false);
  const dashboardRef = useRef<HTMLElement | null>(null);

  // Detect the dashboard's actual rendered background first. This prevents a
  // stale global `dark` class from forcing dark row colours in light mode.
  useEffect(() => {
    const detectTheme = () => {
      const root = document.documentElement;
      const body = document.body;
      const dashboard = dashboardRef.current;
      const themeText = `${root.className} ${body.className} ${root.getAttribute("data-theme") || ""} ${body.getAttribute("data-theme") || ""}`.toLowerCase();
      const explicitTheme = root.getAttribute("data-theme") || body.getAttribute("data-theme") || "";
      const classSaysDark = /(^|\s)(dark|dark-mode)(\s|$)/.test(themeText) || themeText.includes("theme-dark");
      const target = dashboard || document.querySelector("main");
      let backgroundIsDark: boolean | null = null;
      if (target) {
        const bg = getComputedStyle(target).backgroundColor;
        const match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (match) {
          const [, r, g, b] = match.map(Number);
          backgroundIsDark = (0.2126 * r + 0.7152 * g + 0.0722 * b) < 115;
        }
      }
      const next = explicitTheme === "light" ? false : explicitTheme === "dark" ? true : (backgroundIsDark ?? classSaysDark);
      setIsDarkTheme(next);
    };
    detectTheme();
    const observer = new MutationObserver(detectTheme);
    let node: Element | null = dashboardRef.current;
    while (node) {
      observer.observe(node, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
      node = node.parentElement;
    }
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    observer.observe(document.body, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}data/JsyPayment.csv?updated=${Date.now()}`)
      .then(r => { if (!r.ok) throw new Error("Could not load public/data/JsyPayment.csv"); return r.text(); })
      .then(t => { if (!cancelled) { const parsed = parseCsv(t); setAllRows(parsed); setLoading(false); } })
      .catch(e => { if (!cancelled) { setError(e instanceof Error ? e.message : "Unable to load CSV"); setLoading(false); } });
    return () => { cancelled = true; };
  }, []);

  const months = useMemo(() => [...new Set(allRows.map(r => r.Month).filter(v => Number.isFinite(monthDate(v))))].sort((a,b) => monthDate(a)-monthDate(b)), [allRows]);
  useEffect(() => {
    if (months.length && !fromMonth && !toMonth) { setFromMonth(months[0]); setToMonth(months[months.length-1]); }
  }, [months, fromMonth, toMonth]);

  const statusOptions = useMemo(() => [...new Set(allRows.map(r => r.Status).filter(Boolean))].sort(), [allRows]);
  const unitOptions = useMemo(() => [...new Set(allRows.map(r => r.Unit).filter(Boolean))].sort(), [allRows]);
  const monthFiltered = useMemo(() => allRows.filter(r => {
    const m = monthDate(r.Month);
    return (!fromMonth || m >= monthDate(fromMonth)) && (!toMonth || m <= monthDate(toMonth));
  }), [allRows, fromMonth, toMonth]);
  const facilities = useMemo(() => [...new Set(monthFiltered
    .filter(r => (status === "All Statuses" || r.Status === status) && (unit === "All Units" || r.Unit === unit))
    .map(r => r["Health Facility Name"]).filter(Boolean))].sort(), [monthFiltered, status, unit]);
  useEffect(() => { if (facility !== "All Facilities" && !facilities.includes(facility)) setFacility("All Facilities"); }, [facilities, facility]);

  const filtered = useMemo(() => monthFiltered.filter(r =>
    (status === "All Statuses" || r.Status === status) &&
    (unit === "All Units" || r.Unit === unit) &&
    (facility === "All Facilities" || r["Health Facility Name"] === facility)
  ), [monthFiltered, status, unit, facility]);

  const sum = (rows: RowData[], key: keyof RowData) => rows.reduce((a,r) => a + (Number(r[key]) || 0), 0);
  const total = sum(filtered, "Total Delivery");
  const paid = sum(filtered, "Payment Completed");
  const notPaid = sum(filtered, "Not Paid");
  const proposal = sum(filtered, "Proposal Initiated");
  const aadhaarVerified = sum(filtered.filter(r => r["Aadhaar Status"] === "Verified"), "Total Delivery");
  const aadhaarNot = sum(filtered.filter(r => r["Aadhaar Status"] === "Not Verified"), "Total Delivery");
  const pinVerified = sum(filtered.filter(r => r["Pin Verification"] === "Verified"), "Total Delivery");
  const pinNot = sum(filtered.filter(r => r["Pin Verification"] === "Not Verified"), "Total Delivery");

  const unitData = useMemo(() => {
    const map = new Map<string, { name: string; total: number; paid: number; paymentRate: number }>();
    filtered.filter(r => r.Unit !== BAD_UNIT).forEach(r => {
      const v = map.get(r.Unit) || { name: r.Unit, total: 0, paid: 0, paymentRate: 0 };
      v.total += r["Total Delivery"]; v.paid += r["Payment Completed"]; map.set(r.Unit, v);
    });
    return [...map.values()].map(v => ({ ...v, paymentRate: v.total ? v.paid / v.total * 100 : 0 })).sort((a,b) => a.total-b.total);
  }, [filtered]);

  const monthlyData = useMemo(() => {
    const map = new Map<string, { month: string; total: number; paid: number }>();
    filtered.forEach(r => {
      const v = map.get(r.Month) || { month: r.Month, total: 0, paid: 0 };
      v.total += r["Total Delivery"]; v.paid += r["Payment Completed"]; map.set(r.Month, v);
    });
    return [...map.values()].sort((a,b) => monthDate(a.month)-monthDate(b.month));
  }, [filtered]);

  const facilityDataAll = useMemo(() => {
    const map = new Map<string, { name: string; notPaid: number; proposal: number; paid: number; total: number }>();
    filtered.forEach(r => {
      const name = r["Health Facility Name"];
      const v = map.get(name) || { name, notPaid: 0, proposal: 0, paid: 0, total: 0 };
      v.notPaid += r["Not Paid"];
      v.proposal += r["Proposal Initiated"];
      v.paid += r["Payment Completed"];
      v.total += r["Total Delivery"];
      map.set(name, v);
    });
    return [...map.values()].sort((a,b) => b.total-a.total);
  }, [filtered]);
  const facilityChartHeight = Math.max(470, facilityDataAll.length * 36 + 70);

  const visibleRows = useMemo(() => filtered.filter(r =>
    TABLE_COLUMNS.map(c => String(r[c] ?? "")).join(" ").toLowerCase().includes(search.toLowerCase())
  ), [filtered, search]);

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const content = [TABLE_COLUMNS.map(esc).join(","), ...visibleRows.map(r => TABLE_COLUMNS.map(c => esc(r[c])).join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a"); a.href = url; a.download = "JSY_Facility_Month_Review.csv"; a.click(); URL.revokeObjectURL(url);
  };
  const reset = () => { setFromMonth(months[0] || ""); setToMonth(months[months.length-1] || ""); setStatus("All Statuses"); setUnit("All Units"); setFacility("All Facilities"); setSearch(""); };

  if (loading) return <div className="p-6 text-slate-600 dark:text-slate-300">Loading JSY dashboard…</div>;
  if (error) return <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-rose-700"><b>CSV loading error</b><p className="mt-1 text-sm">{error}</p><p className="mt-2 text-sm">Place the updated file at <code>public/data/JsyPayment.csv</code>.</p></div>;

  const Card = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900"><h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{title}</h3><div className="space-y-3">{children}</div></section>;
  const Metric = ({ label, value, rate, color }: { label: string; value: number; rate?: string; color: string }) => <div className="flex items-center justify-between gap-2"><div><div className="text-xs text-slate-600 dark:text-slate-300">{label}</div><div className="text-xl font-bold tabular-nums text-[#10243b] dark:text-slate-100">{fmt(value)}</div></div>{rate && <span className="text-sm font-bold" style={{color}}>{rate}</span>}</div>;

  return <main ref={dashboardRef} className="min-h-screen space-y-5 bg-slate-50 p-4 text-slate-800 transition-colors duration-200 dark:bg-slate-950 dark:text-slate-100 md:p-6">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-blue-700">Ayodhya District Health Dashboard</p><h1 className="text-2xl font-bold text-[#10243b] dark:text-slate-100 md:text-3xl">JSY Delivery & Payment Review Dashboard</h1><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Aggregated month-wise and facility-wise review</p></div><button onClick={exportCsv} className="rounded-lg bg-[#10243b] px-4 py-2.5 text-sm font-semibold text-white">Export filtered table</button></header>

    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap justify-between gap-2"><h2 className="font-semibold text-slate-800 dark:text-slate-100">Dashboard Filters</h2><button onClick={reset} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Reset Filters</button></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">From Month<select value={fromMonth} onChange={e=>setFromMonth(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">{months.map(m=><option key={m}>{m}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">To Month<select value={toMonth} onChange={e=>setToMonth(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">{months.map(m=><option key={m}>{m}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">Status<select value={status} onChange={e=>setStatus(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"><option>All Statuses</option>{statusOptions.map(v=><option key={v}>{v}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">Unit<select value={unit} onChange={e=>{setUnit(e.target.value);setFacility("All Facilities");}} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"><option>All Units</option>{unitOptions.map(v=><option key={v}>{v}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">Health Facility Name<select value={facility} onChange={e=>setFacility(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"><option>All Facilities</option>{facilities.map(v=><option key={v}>{v}</option>)}</select></label>
      </div>
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{fmt(total)} deliveries · {filtered.length.toLocaleString("en-IN")} facility-month rows</p>
    </section>

    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Card title="1. Total Delivery"><Metric label="Total deliveries" value={total} color={COLORS.blue}/></Card>
      <Card title="2. Aadhaar Verification"><Metric label="Verified" value={aadhaarVerified} rate={percent(aadhaarVerified,total)} color={COLORS.green}/><Metric label="Not verified" value={aadhaarNot} rate={percent(aadhaarNot,total)} color={COLORS.amber}/></Card>
      <Card title="3. PIN Verification"><Metric label="Verified" value={pinVerified} rate={percent(pinVerified,total)} color={COLORS.green}/><Metric label="Not verified" value={pinNot} rate={percent(pinNot,total)} color={COLORS.amber}/></Card>
      <Card title="4. Payment Status"><Metric label="Payment completed" value={paid} rate={percent(paid,total)} color={COLORS.green}/><Metric label="Not paid" value={notPaid} rate={percent(notPaid,total)} color={COLORS.amber}/><Metric label="Proposal initiated" value={proposal} rate={percent(proposal,total)} color={COLORS.blue}/></Card>
    </section>

    <section className="grid grid-cols-1 gap-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900"><h2 className="mb-2 font-semibold text-slate-800 dark:text-slate-100">Unit-wise Total Delivery vs Payment Done</h2><p className="mb-2 text-xs text-slate-500 dark:text-slate-400">Purple elliptical labels show Payment Done ÷ Total Delivery.</p><div className="h-[420px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={unitData} margin={{top:75,right:35,left:10,bottom:8}}><CartesianGrid stroke="#94a3b8" strokeOpacity={0.35} strokeDasharray="3 3" vertical={false}/><XAxis dataKey="name" interval={0} angle={-25} textAnchor="end" height={75} tick={{fontSize:10, fill:"#64748b"}}/><YAxis tick={{fill:"#64748b", fontSize:10}}/><Tooltip content={<Tip/>}/><Legend/><Bar dataKey="total" name="Total Delivery" fill={COLORS.blue} radius={[5,5,0,0]}><LabelList dataKey="paymentRate" content={(p:any)=><EllipseRateLabel {...p}/>} /><LabelList dataKey="total" position="top" formatter={(v:any)=>fmt(Number(v)||0)}/></Bar><Bar dataKey="paid" name="Payment Done" fill={COLORS.green} radius={[5,5,0,0]}><LabelList dataKey="paid" position="top" formatter={(v:any)=>fmt(Number(v)||0)}/></Bar></BarChart></ResponsiveContainer></div></div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900"><h2 className="mb-2 font-semibold text-slate-800 dark:text-slate-100">Month-wise Delivery & Payment Trend</h2><div className="h-[420px]"><ResponsiveContainer width="100%" height="100%"><LineChart data={monthlyData} margin={{top:30,right:20,left:10,bottom:8}}><CartesianGrid stroke="#94a3b8" strokeOpacity={0.35} strokeDasharray="3 3"/><XAxis dataKey="month" tick={{fontSize:10, fill:"#64748b"}}/><YAxis tick={{fill:"#64748b", fontSize:10}}/><Tooltip content={<Tip/>}/><Legend/><Line type="monotone" dataKey="total" name="Total Delivery" stroke={COLORS.blue} strokeWidth={2.5} dot={{r:4}}><LabelList dataKey="total" position="top" formatter={(v:any)=>fmt(Number(v)||0)} fill={COLORS.blue} fontSize={10} fontWeight={700}/></Line><Line type="monotone" dataKey="paid" name="Payment Done" stroke={COLORS.green} strokeWidth={2.5} dot={{r:4}}><LabelList dataKey="paid" position="bottom" formatter={(v:any)=>fmt(Number(v)||0)} fill={COLORS.green} fontSize={10} fontWeight={700}/></Line></LineChart></ResponsiveContainer></div></div>
    </section>

    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-semibold text-slate-800 dark:text-slate-100">All Health Facilities — JSY Payment Status</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Stacked delivery counts by facility: Not Paid, Proposal Initiated and Payment Done</p></div>
        <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{facilityDataAll.length} facilities · Scroll to view all</div>
      </div>
      <div className="h-[470px] overflow-y-auto overflow-x-auto rounded-lg border border-slate-200 scrollbar-thin scrollbar-thumb-slate-400 scrollbar-track-slate-100">
        <div style={{ height: facilityChartHeight, minWidth: 720 }}>
          <ResponsiveContainer width="100%" height="100%"><BarChart data={facilityDataAll} layout="vertical" margin={{top:8,right:85,left:24,bottom:8}}><CartesianGrid stroke="#94a3b8" strokeOpacity={0.35} strokeDasharray="3 3" horizontal={false}/><XAxis type="number" domain={[0, 'dataMax * 1.20']} allowDataOverflow={false} tick={{fill:"#64748b",fontSize:10}}/><YAxis type="category" dataKey="name" width={170} tick={{fontSize:10, fill:"#64748b"}}/><Tooltip content={<Tip/>}/><Legend/><Bar dataKey="notPaid" name="Not Paid" stackId="payment" fill="#f59e0b"><LabelList dataKey="notPaid" position="center" formatter={(v:any)=>Number(v)>0?fmt(Number(v)):""} fill="#422006" fontSize={9}/></Bar><Bar dataKey="proposal" name="Proposal Initiated" stackId="payment" fill="#3b82f6"><LabelList dataKey="proposal" position="center" formatter={(v:any)=>Number(v)>0?fmt(Number(v)):""} fill="#ffffff" fontSize={9}/></Bar><Bar dataKey="paid" name="Payment Done" stackId="payment" fill="#159b78" radius={[0,4,4,0]}><LabelList dataKey="paid" position="center" formatter={(v:any)=>Number(v)>0?fmt(Number(v)):""} fill="#ffffff" fontSize={9}/><LabelList dataKey="paid" content={(p:any)=>{const idx=Number.isInteger(p?.index)?p.index:-1; const row=(idx>=0?facilityDataAll[idx]:undefined)||p?.payload; const total=Number(row?.total)||0; const done=Number(row?.paid)||0; const x0=Number(p?.x); const y0=Number(p?.y); const w=Number(p?.width); const h=Number(p?.height); if(!total||!Number.isFinite(x0)||!Number.isFinite(y0)||!Number.isFinite(w)||!Number.isFinite(h))return null; const x=x0+w+9; const y=y0+h/2; return <text x={x} y={y} textAnchor="start" dominantBaseline="middle" fill="#10243b" fontSize={11} fontWeight={700} stroke="#ffffff" strokeWidth={3} paintOrder="stroke">{((done/total)*100).toFixed(1)}%</text>;}}/></Bar></BarChart></ResponsiveContainer>
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Scroll vertically using the scrollbar on the right to view every facility. The stacked bar segments show the absolute number in each payment category.</p>
    </section>

    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Complete Facility-Month Spill Table</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">All 10 source columns · scroll vertically through all filtered rows · no pagination</p></div><div className="flex gap-2"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search table…" className="w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"/><button onClick={exportCsv} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">Export CSV</button></div></div>
      <div className="h-[680px] overflow-y-scroll overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700"><table className="w-full min-w-[1300px] border-collapse text-xs"><thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800"><tr>{TABLE_COLUMNS.map(c=><th key={c} className="whitespace-nowrap border-b border-slate-200 px-3 py-3 text-left font-bold text-slate-700 dark:border-slate-700 dark:text-slate-100">{c}</th>)}</tr></thead><tbody>{visibleRows.map((r,i)=>{
        const rowKind = r["Not Paid"] > 0 ? "warning" : r["Proposal Initiated"] === 0 && r["Not Paid"] === 0 ? "complete" : "pending";
        const rowColors = isDarkTheme
          ? rowKind === "warning" ? { backgroundColor: "#422006", color: "#fef3c7", borderColor: "#78350f" }
            : rowKind === "complete" ? { backgroundColor: "#064e3b", color: "#d1fae5", borderColor: "#065f46" }
            : { backgroundColor: "#172554", color: "#dbeafe", borderColor: "#1e40af" }
          : rowKind === "warning" ? { backgroundColor: "#fef3c7", color: "#78350f", borderColor: "#fcd34d" }
            : rowKind === "complete" ? { backgroundColor: "#dcfce7", color: "#14532d", borderColor: "#86efac" }
            : { backgroundColor: "#dbeafe", color: "#1e3a8a", borderColor: "#93c5fd" };
        return <tr key={`${r.Month}-${r.Unit}-${r["Health Facility Name"]}-${i}`} style={rowColors} className="border-b">
          {TABLE_COLUMNS.map(c=><td key={c} style={{ color: rowColors.color }} className="whitespace-nowrap px-3 py-2">{typeof r[c]==="number"?fmt(r[c] as number):(r[c]||"—")}</td>)}
        </tr>})}{!visibleRows.length&&<tr><td colSpan={TABLE_COLUMNS.length} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">No matching records.</td></tr>}</tbody></table></div>
      <div className="mt-3 flex justify-between gap-2 text-xs text-slate-500 dark:text-slate-400"><span>Showing {fmt(visibleRows.length)} of {fmt(filtered.length)} rows · Pagination disabled</span><span>{BAD_UNIT} is not expected in this revised aggregate CSV; if present, excluded only from Unit chart.</span></div>
    </section>
  </main>;
}
