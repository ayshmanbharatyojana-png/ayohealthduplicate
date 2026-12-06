import { useTheme } from "@/components/layout/ThemeProvider";
import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer, ComposedChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, PieChart, Pie, Cell,
  LabelList
} from "recharts";
import {
  Download, CalendarDays, Filter, RotateCcw,
  Printer, Activity, Users, CheckCircle2, Clock3,
  XCircle, BriefcaseMedical
} from "lucide-react";

type RawRow = {
  "MLC/PMR Create Date": string;
  "Report Type (MLR/PMR)": string;
  "Institute Name": string;
  "Name of Doctor": string;
  "Report Frozen/Pending": string;
  "Total Cases": string | number;
};

const COLORS = ["#17a66a", "#f2a33a", "#e45462", "#8b98aa"];
const money = (n: number) => n.toLocaleString("en-IN");
const parseCsv = (text: string): RawRow[] => {
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const cells = (line: string) => {
    const out: string[] = []; let value = "", quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') { value += '"'; i++; }
        else quoted = !quoted;
      } else if (ch === "," && !quoted) { out.push(value); value = ""; }
      else value += ch;
    }
    out.push(value); return out;
  };
  const headers = cells(lines[0] || "");
  return lines.slice(1).filter(Boolean).map(line => {
    const values = cells(line);
    return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""])) as RawRow;
  });
};
const parseDate = (value: string) => {
  const m = value.trim().match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/);
  if (!m) return null;
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const month = months.findIndex(x => x.toLowerCase() === m[2].toLowerCase());
  if (month < 0) return null;
  let year = Number(m[3]); if (m[3].length === 2) year += year >= 50 ? 1900 : 2000;
  const d = new Date(year, month, Number(m[1]));
  return Number.isNaN(d.getTime()) ? null : d;
};
const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const asDate = (value: string) => { const d = parseDate(value); return d ? isoDate(d) : ""; };
const shortDate = (value: string) => {
  const d = new Date(value + "T00:00:00");
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"2-digit"});
};
const count = (v: string | number) => Number(v) || 0;
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
const monthLabel = (key: string) => {
  const [y,m] = key.split("-").map(Number);
  return new Date(y,m-1,1).toLocaleDateString("en-IN",{month:"short",year:"2-digit"});
};

export function MedleaprDashboard() {
  const [rows,setRows] = useState<RawRow[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const { theme } = useTheme();
  const dark = theme === "dark";
  const [fromDate,setFromDate] = useState("");
  const [toDate,setToDate] = useState("");
  const [reportType,setReportType] = useState("All");
  const [status,setStatus] = useState("All");
  const [institute,setInstitute] = useState("All");

  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}data/MedleaprConsolidatedReport.csv`)
      .then(r => { if (!r.ok) throw new Error(`CSV loading failed (${r.status})`); return r.text(); })
      .then(text => {
        if (cancelled) return;
        const parsed = parseCsv(text); setRows(parsed);
        const dates = parsed.map(r => parseDate(r["MLC/PMR Create Date"])).filter(Boolean) as Date[];
        if (dates.length) {
          setFromDate(isoDate(new Date(Math.min(...dates.map(d=>d.getTime())))));
          setToDate(isoDate(new Date(Math.max(...dates.map(d=>d.getTime())))));
        }
        setLoading(false);
      })
      .catch(e => { if (!cancelled) { setError(e.message || "Unable to load CSV"); setLoading(false); } });
    return () => { cancelled = true; };
  }, []);

  const reportTypes = useMemo(() => [...new Set(rows.map(r=>r["Report Type (MLR/PMR)"]).filter(Boolean))].sort(),[rows]);
  const statuses = useMemo(() => [...new Set(rows.map(r=>r["Report Frozen/Pending"]).filter(Boolean))].sort(),[rows]);
  const institutes = useMemo(() => [...new Set(rows.map(r=>r["Institute Name"]).filter(Boolean))].sort(),[rows]);
  const filtered = useMemo(() => rows.filter(r => {
    const d = asDate(r["MLC/PMR Create Date"]);
    return (!fromDate || d >= fromDate) && (!toDate || d <= toDate)
      && (reportType === "All" || r["Report Type (MLR/PMR)"] === reportType)
      && (status === "All" || r["Report Frozen/Pending"] === status)
      && (institute === "All" || r["Institute Name"] === institute);
  }),[rows,fromDate,toDate,reportType,status,institute]);

  const totalCases = filtered.reduce((s,r)=>s+count(r["Total Cases"]),0);
  const frozen = filtered.filter(r=>r["Report Frozen/Pending"]==="Frozen").reduce((s,r)=>s+count(r["Total Cases"]),0);
  const pending = filtered.filter(r=>r["Report Frozen/Pending"]==="Under Process").reduce((s,r)=>s+count(r["Total Cases"]),0);
  const cancelled = filtered.filter(r=>r["Report Frozen/Pending"]==="Cancel").reduce((s,r)=>s+count(r["Total Cases"]),0);
  const unknown = filtered.filter(r=>!["Frozen","Under Process","Cancel"].includes(r["Report Frozen/Pending"])).reduce((s,r)=>s+count(r["Total Cases"]),0);
  const doctorCount = new Set(filtered.map(r=>r["Name of Doctor"]).filter(Boolean)).size;
  const instituteCount = new Set(filtered.map(r=>r["Institute Name"]).filter(Boolean)).size;
  const percent = (n:number) => totalCases ? `${(n/totalCases*100).toFixed(1)}%` : "0.0%";

  const monthlyData = useMemo(() => {
    const map = new Map<string, { frozen: number; pending: number; cancelled: number; other: number; cases: number }>();
    filtered.forEach(r => {
      const d = parseDate(r["MLC/PMR Create Date"]);
      if (!d) return;
      const key = monthKey(d);
      const item = map.get(key) || { frozen: 0, pending: 0, cancelled: 0, other: 0, cases: 0 };
      const value = count(r["Total Cases"]);
      item.cases += value;
      if (r["Report Frozen/Pending"] === "Frozen") item.frozen += value;
      else if (r["Report Frozen/Pending"] === "Under Process") item.pending += value;
      else if (r["Report Frozen/Pending"] === "Cancel") item.cancelled += value;
      else item.other += value;
      map.set(key, item);
    });
    let running = 0;
    return [...map].sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => {
      running += item.cases;
      return { month: monthLabel(key), ...item, cumulative: running };
    });
  }, [filtered]);
  const instituteData = useMemo(() => {
    const map = new Map<string, { cases: number; frozen: number; pending: number; cancelled: number; other: number }>();
    filtered.forEach(r => {
      const name = r["Institute Name"] || "Unknown";
      const x = map.get(name) || { cases: 0, frozen: 0, pending: 0, cancelled: 0, other: 0 };
      const value = count(r["Total Cases"]);
      x.cases += value;
      if (r["Report Frozen/Pending"] === "Frozen") x.frozen += value;
      else if (r["Report Frozen/Pending"] === "Under Process") x.pending += value;
      else if (r["Report Frozen/Pending"] === "Cancel") x.cancelled += value;
      else x.other += value;
      map.set(name, x);
    });
    return [...map].map(([name, value]) => ({ name, ...value })).sort((a, b) => b.cases - a.cases);
  }, [filtered]);

  const doctorData = useMemo(() => {
    const map = new Map<string, { cases: number; frozen: number; pending: number; cancelled: number; other: number }>();
    filtered.forEach(r => {
      const name = r["Name of Doctor"] || "Unknown";
      const x = map.get(name) || { cases: 0, frozen: 0, pending: 0, cancelled: 0, other: 0 };
      const value = count(r["Total Cases"]);
      x.cases += value;
      if (r["Report Frozen/Pending"] === "Frozen") x.frozen += value;
      else if (r["Report Frozen/Pending"] === "Under Process") x.pending += value;
      else if (r["Report Frozen/Pending"] === "Cancel") x.cancelled += value;
      else x.other += value;
      map.set(name, x);
    });
    return [...map].map(([name, value]) => ({ name, ...value })).sort((a, b) => b.cases - a.cases);
  }, [filtered]);
  const statusData = [
    {name:"Frozen",value:frozen},{name:"Pending",value:pending},{name:"Cancelled",value:cancelled},{name:"Other",value:unknown}
  ].filter(x=>x.value>0);

  const reset = () => {
    const dates=rows.map(r=>parseDate(r["MLC/PMR Create Date"])).filter(Boolean) as Date[];
    setFromDate(dates.length?isoDate(new Date(Math.min(...dates.map(d=>d.getTime())))):"");
    setToDate(dates.length?isoDate(new Date(Math.max(...dates.map(d=>d.getTime())))):"");
    setReportType("All");setStatus("All");setInstitute("All");
  };
  const exportCsv = () => {
    const header=["MLC/PMR Create Date","Report Type (MLR/PMR)","Institute Name","Name of Doctor","Report Frozen/Pending","Total Cases"];
    const quote=(v:unknown)=>`"${String(v??"").replace(/"/g,'""')}"`;
    const csv=[header.map(quote).join(","),...filtered.map(r=>header.map(h=>quote(r[h as keyof RawRow])).join(","))].join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));
    const a=document.createElement("a");a.href=url;a.download="Medleapr_Filtered_Report.csv";a.click();URL.revokeObjectURL(url);
  };

  return <div className={`medleapr-shell ${dark?"dark":""}`}>
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700;800&display=swap');
      .medleapr-shell{--bg:#f2f6fb;--surface:#fff;--surface-alt:#f8fafd;--ink:#102744;--muted:#71829a;--line:#e2eaf3;--nav:#09243d;--nav2:#103a58;--blue:#1765a8;--teal:#0ba99b;--shadow:0 5px 18px rgba(16,43,72,.075);min-height:100vh;background:var(--bg);color:var(--ink);font-family:"Poppins",sans-serif}
      .dark .medleapr-shell{--bg:#0b1726;--surface:#122338;--surface-alt:#172b42;--ink:#eaf2fb;--muted:#9aadc4;--line:#2a4058;--nav:#071525;--nav2:#0e2b43;--blue:#65a8ef;--teal:#35c8b7;--shadow:0 7px 20px rgba(0,0,0,.18)}
      .ml-layout{display:block;min-height:100vh}.ml-sidebar{display:none!important}.ml-sidebar{background:linear-gradient(180deg,var(--nav),var(--nav2));color:#eaf4fc;padding:24px 14px;display:flex;flex-direction:column;gap:24px}.ml-brand{text-align:center;padding:3px 4px 20px;border-bottom:1px solid #ffffff20}.ml-brand-mark{width:48px;height:48px;margin:0 auto 8px;border-radius:15px;background:linear-gradient(145deg,#17c2bd,#1974b8);display:grid;place-items:center;color:#fff}.ml-brand-name{font-family:"Poppins",sans-serif;font-size:26px;font-weight:700;letter-spacing:.3px}.ml-brand-sub{font-size:11px;color:#b9d1e4;margin-top:4px}.ml-nav{display:grid;gap:7px}.ml-nav button{border:0;background:transparent;color:#d7e5f1;display:flex;align-items:center;gap:13px;text-align:left;padding:12px 13px;border-radius:10px;font-size:13px;font-weight:600;cursor:pointer}.ml-nav button.active{background:linear-gradient(90deg,#08aa9e,#14b9b0);color:white;box-shadow:0 7px 16px #00a99b40}.ml-nav button:hover{background:#ffffff13}.ml-sidebar-foot{margin-top:auto;color:#9fb9ce;font-size:10px;line-height:1.6;padding:12px}
      .ml-main{min-width:0;padding:23px 25px 30px}.ml-header{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:18px}.ml-title{font-family:"Poppins",sans-serif;font-size:26px;font-weight:700;letter-spacing:-.5px;margin:0;color:var(--ink)}.ml-subtitle{font-size:12px;color:var(--muted);margin-top:5px}.ml-actions{display:flex;align-items:center;gap:9px}.ml-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:9px;padding:9px 12px;font-size:12px;font-weight:650;cursor:pointer}.ml-btn.primary{background:#0ca58f;color:#fff;border-color:#0ca58f}.ml-period{display:flex;align-items:center;gap:9px;border:1px solid var(--line);background:var(--surface);border-radius:10px;padding:9px 12px;color:var(--muted);font-size:11px}.ml-period strong{display:block;color:var(--ink);font-size:12px;margin-top:2px}
      .ml-filters{display:grid;grid-template-columns:repeat(5,minmax(120px,1fr)) auto auto;gap:10px;align-items:end;background:var(--surface);border:1px solid var(--line);padding:13px;border-radius:13px;box-shadow:var(--shadow);margin-bottom:15px}.ml-field{display:grid;gap:5px;min-width:0}.ml-field label{font-size:10px;font-weight:750;color:var(--muted);text-transform:uppercase;letter-spacing:.55px}.ml-field input,.ml-field select{width:100%;min-width:0;background:var(--surface-alt);border:1px solid var(--line);border-radius:8px;color:var(--ink);padding:9px 8px;font-size:11px}
      .ml-kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:11px;margin-bottom:16px}.ml-kpi{border:1px solid var(--line);border-radius:13px;padding:14px 14px 13px;background:var(--surface);box-shadow:var(--shadow);min-width:0}.ml-kpi.blue{background:linear-gradient(135deg,#1765a8,#0e477b);color:white;border-color:#1765a8}.ml-kpi.green{background:linear-gradient(145deg,#effbf5,var(--surface));}.dark .ml-kpi.green{background:linear-gradient(145deg,#153a35,var(--surface))}.ml-kpi.amber{background:linear-gradient(145deg,#fff8ec,var(--surface))}.dark .ml-kpi.amber{background:linear-gradient(145deg,#45351e,var(--surface))}.ml-kpi.red{background:linear-gradient(145deg,#fff1f2,var(--surface))}.dark .ml-kpi.red{background:linear-gradient(145deg,#482731,var(--surface))}.ml-kpi.violet{background:linear-gradient(145deg,#f4f1ff,var(--surface))}.dark .ml-kpi.violet{background:linear-gradient(145deg,#302849,var(--surface))}.ml-kpi.sky{background:linear-gradient(145deg,#edf7ff,var(--surface))}.dark .ml-kpi.sky{background:linear-gradient(145deg,#18334b,var(--surface))}.ml-kpi-label{font-size:10px;font-weight:750;letter-spacing:.35px;opacity:.78;display:flex;align-items:center;justify-content:space-between;gap:5px}.ml-kpi-value{font-size:26px;font-weight:800;letter-spacing:-.8px;margin-top:8px;white-space:nowrap}.ml-kpi-note{font-size:10px;opacity:.7;margin-top:4px}
      .ml-section-head{display:flex;justify-content:space-between;align-items:center;margin:20px 2px 10px}.ml-section-head h2{font-size:14px;margin:0;font-weight:800}.ml-section-head span{font-size:10px;color:var(--muted)}.ml-grid-main{display:grid;grid-template-columns:1.55fr 1fr;gap:13px}.ml-panel{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:15px 16px;box-shadow:var(--shadow);min-width:0}.ml-panel-head{display:flex;justify-content:space-between;align-items:start;gap:10px;margin-bottom:8px}.ml-panel-head h3{font-size:13px;margin:0;font-weight:800}.ml-panel-head p{font-size:10px;color:var(--muted);margin:4px 0 0}.ml-chip{font-size:9px;font-weight:800;color:var(--blue);background:color-mix(in srgb,var(--blue) 10%,transparent);padding:5px 8px;border-radius:20px;white-space:nowrap}.ml-chart{height:285px}.ml-lower{display:grid;grid-template-columns:1fr 1fr 1.28fr;gap:13px;margin-top:13px}.ml-rank-chart{min-height:245px;height:auto}.ml-status{display:flex;align-items:center;gap:14px;min-height:205px}.ml-donut{width:145px;height:145px;flex:none}.ml-status-list{display:grid;gap:12px;min-width:0;flex:1}.ml-status-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px}.ml-status-label{display:flex;align-items:center;gap:7px;color:var(--muted)}.ml-status-dot{width:8px;height:8px;border-radius:3px;flex:none}.ml-table-wrap{overflow:auto;margin-top:10px} .ml-table{width:100%;border-collapse:collapse;min-width:470px}.ml-table th{background:var(--surface-alt);color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:.45px;padding:9px 8px;text-align:left}.ml-table td{font-size:10px;padding:9px 8px;border-bottom:1px solid var(--line)}.ml-table td.num,.ml-table th.num{text-align:right;font-variant-numeric:tabular-nums}.ml-table tfoot td{background:var(--nav2);color:#fff;font-weight:800}.ml-rank{color:var(--muted);width:28px}.ml-error{padding:14px;background:#fff1f2;color:#a51d31;border-radius:10px;font-size:12px}.ml-loading{padding:30px;text-align:center;color:var(--muted)}.ml-footer{font-size:10px;color:var(--muted);text-align:right;margin-top:12px}
      @media(max-width:1250px){.ml-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.ml-filters{grid-template-columns:repeat(3,minmax(120px,1fr))}.ml-lower{grid-template-columns:1fr 1fr}.ml-lower .ml-table-panel{grid-column:1/-1}}
      @media(max-width:850px){.ml-layout{grid-template-columns:1fr}.ml-sidebar{display:none}.ml-main{padding:16px}.ml-header{align-items:flex-start;flex-wrap:wrap}.ml-grid-main{grid-template-columns:1fr}.ml-lower{grid-template-columns:1fr}.ml-lower .ml-table-panel{grid-column:auto}.ml-filters{grid-template-columns:repeat(2,minmax(0,1fr))}.ml-title{font-size:21px}}
      @media(max-width:520px){.ml-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.ml-filters{grid-template-columns:1fr 1fr}.ml-period{display:none}.ml-actions{width:100%}.ml-status{align-items:flex-start;flex-direction:column}.ml-chart{height:260px}}
      @media print{.ml-sidebar,.ml-actions,.ml-filters{display:none!important}.ml-layout{display:block}.ml-main{padding:0}.medleapr-shell{background:#fff!important;color:#102744!important}.ml-panel,.ml-kpi{break-inside:avoid;box-shadow:none}.ml-grid-main,.ml-lower{break-inside:avoid}}
    `}</style>
    <div className="ml-layout">
      <main className="ml-main">
        <header className="ml-header">
          <div><h1 className="ml-title">Medleapr – Medico-Legal Report Analytics</h1><div className="ml-subtitle">Ayodhya District · Executive overview</div></div>
          <div className="ml-actions">
            <div className="ml-period"><CalendarDays size={18}/><div>REPORTING PERIOD<strong>{fromDate?shortDate(fromDate):"—"} – {toDate?shortDate(toDate):"—"}</strong></div></div>
            <button className="ml-btn" onClick={exportCsv}><Download size={15}/> Export</button>
            <button className="ml-btn primary" onClick={()=>window.print()}><Printer size={15}/> Print / PDF</button>
          </div>
        </header>
        <section className="ml-filters">
          <div className="ml-field"><label>From Date</label><input type="date" value={fromDate} max={toDate||undefined} onChange={e=>setFromDate(e.target.value)}/></div>
          <div className="ml-field"><label>To Date</label><input type="date" value={toDate} min={fromDate||undefined} onChange={e=>setToDate(e.target.value)}/></div>
          <div className="ml-field"><label>Report Type</label><select value={reportType} onChange={e=>setReportType(e.target.value)}><option value="All">All MLR / PMR</option>{reportTypes.map(x=><option key={x}>{x}</option>)}</select></div>
          <div className="ml-field"><label>Case Status</label><select value={status} onChange={e=>setStatus(e.target.value)}><option value="All">All Statuses</option>{statuses.map(x=><option key={x}>{x}</option>)}</select></div>
          <div className="ml-field"><label>Institute</label><select value={institute} onChange={e=>setInstitute(e.target.value)}><option value="All">All Institutes</option>{institutes.map(x=><option key={x}>{x}</option>)}</select></div>
          <button className="ml-btn primary" onClick={()=>{}}><Filter size={14}/> Apply</button>
          <button className="ml-btn" onClick={reset}><RotateCcw size={14}/> Reset</button>
        </section>
        {error&&<div className="ml-error">Unable to load MedleaprConsolidatedReport.csv: {error}</div>}
        {loading?<div className="ml-loading">Loading Medleapr report data…</div>:<>
        <section className="ml-kpis">
          <div className="ml-kpi blue"><div className="ml-kpi-label">TOTAL CASES <Activity size={16}/></div><div className="ml-kpi-value">{money(totalCases)}</div><div className="ml-kpi-note">{money(filtered.length)} source records</div></div>
          <div className="ml-kpi green"><div className="ml-kpi-label">FROZEN CASES <CheckCircle2 size={16}/></div><div className="ml-kpi-value">{money(frozen)}</div><div className="ml-kpi-note">{percent(frozen)} of total cases</div></div>
          <div className="ml-kpi amber"><div className="ml-kpi-label">PENDING CASES <Clock3 size={16}/></div><div className="ml-kpi-value">{money(pending)}</div><div className="ml-kpi-note">{percent(pending)} of total cases</div></div>
          <div className="ml-kpi red"><div className="ml-kpi-label">CANCELLED CASES <XCircle size={16}/></div><div className="ml-kpi-value">{money(cancelled)}</div><div className="ml-kpi-note">{percent(cancelled)} of total cases</div></div>
          <div className="ml-kpi violet"><div className="ml-kpi-label">TOTAL DOCTORS <Users size={16}/></div><div className="ml-kpi-value">{money(doctorCount)}</div><div className="ml-kpi-note">Unique doctors in selection</div></div>
          <div className="ml-kpi sky"><div className="ml-kpi-label">TOTAL INSTITUTES <BriefcaseMedical size={16}/></div><div className="ml-kpi-value">{money(instituteCount)}</div><div className="ml-kpi-note">Reporting facilities</div></div>
        </section>
        <div className="ml-section-head"><h2>Performance overview</h2><span>Monthly activity · cumulative progress · distribution</span></div>
        <section className="ml-grid-main">
          <div className="ml-panel"><div className="ml-panel-head"><div><h3>Monthly Case Trend (MLR + PMR)</h3><p>Monthly case volume with progressive cumulative total</p></div><span className="ml-chip">TREND ANALYSIS</span></div>
            <div className="ml-chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={monthlyData} margin={{top:24,right:24,left:0,bottom:3}}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)"/><XAxis dataKey="month" tick={{fontSize:10,fill:"var(--muted)"}}/><YAxis yAxisId="left" tick={{fontSize:10,fill:"var(--muted)"}} allowDecimals={false}/><YAxis yAxisId="right" orientation="right" tick={{fontSize:10,fill:"#0ba99b"}} allowDecimals={false}/><Tooltip contentStyle={{background:"var(--surface)",border:"1px solid var(--line)",borderRadius:10,color:"var(--ink)"}}/><Legend wrapperStyle={{fontSize:10}}/>
              <Bar yAxisId="left" dataKey="frozen" name="Frozen" stackId="monthly" fill="#17a66a" maxBarSize={35}><LabelList dataKey="frozen" position="center" style={{fontSize:9,fill:"#fff",fontWeight:700}}/></Bar>
              <Bar yAxisId="left" dataKey="pending" name="Pending" stackId="monthly" fill="#f2a33a" maxBarSize={35}><LabelList dataKey="pending" position="center" style={{fontSize:9,fill:"#fff",fontWeight:700}}/></Bar>
              <Bar yAxisId="left" dataKey="cancelled" name="Cancelled" stackId="monthly" fill="#e45462" maxBarSize={35}><LabelList dataKey="cancelled" position="center" style={{fontSize:9,fill:"#fff",fontWeight:700}}/></Bar>
              <Bar yAxisId="left" dataKey="other" name="Other" stackId="monthly" fill="#8b98aa" maxBarSize={35}><LabelList dataKey="other" position="center" style={{fontSize:9,fill:"#fff",fontWeight:700}}/></Bar>
              <Line yAxisId="right" type="monotone" dataKey="cumulative" name="Cumulative Cases" stroke="#0ba99b" strokeWidth={3} dot={{r:3,fill:"#0ba99b",stroke:"#fff",strokeWidth:1}}><LabelList dataKey="cumulative" position="top" style={{fontSize:8,fill:"#0ba99b",fontWeight:700}}/></Line>
            </ComposedChart></ResponsiveContainer></div>
          </div>
          <div className="ml-panel"><div className="ml-panel-head"><div><h3>Case Status Distribution</h3><p>Cases grouped by report status</p></div><span className="ml-chip">STATUS MIX</span></div>
            <div className="ml-status"><div className="ml-donut"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={statusData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={68} paddingAngle={3} stroke="none" label={({value}: any) => value ? money(Number(value)) : ""} labelLine={{stroke:"var(--muted)",strokeWidth:1}}>{statusData.map((x,i)=><Cell key={x.name} fill={COLORS[i%COLORS.length]}/>)}</Pie><Tooltip formatter={(v:any)=>money(Number(v))}/></PieChart></ResponsiveContainer></div>
              <div className="ml-status-list">{statusData.map((x,i)=><div className="ml-status-row" key={x.name}><span className="ml-status-label"><i className="ml-status-dot" style={{background:COLORS[i%COLORS.length]}}/>{x.name}</span><strong>{money(x.value)} <span style={{color:"var(--muted)",fontWeight:500}}>({percent(x.value)})</span></strong></div>)}</div>
            </div>
          </div>
        </section>
        <section className="ml-lower">
          <div className="ml-panel"><div className="ml-panel-head"><div><h3>Institute Wise Cases by Case Status</h3><p>All institutes · ranked by total cases</p></div><span className="ml-chip">INSTITUTES</span></div><div className="ml-rank-chart" style={{height: `${Math.max(245, instituteData.length * 34 + 70)}px`}}><ResponsiveContainer width="100%" height="100%"><BarChart data={instituteData} layout="vertical" margin={{top:4,right:28,left:4,bottom:4}}><CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--line)"/><XAxis type="number" tick={{fontSize:9,fill:"var(--muted)"}}/><YAxis type="category" dataKey="name" width={125} tick={{fontSize:9,fill:"var(--ink)"}}/><Tooltip formatter={(value) => money(Number(value))}/><Legend wrapperStyle={{fontSize:10}}/><Bar dataKey="frozen" name="Frozen" stackId="status" fill="#17a66a"><LabelList dataKey="frozen" position="center" style={{fontSize:9,fill:"#fff",fontWeight:700}}/></Bar><Bar dataKey="pending" name="Pending" stackId="status" fill="#f2a33a"><LabelList dataKey="pending" position="center" style={{fontSize:9,fill:"#fff",fontWeight:700}}/></Bar><Bar dataKey="cancelled" name="Cancelled" stackId="status" fill="#e45462"><LabelList dataKey="cancelled" position="center" style={{fontSize:9,fill:"#fff",fontWeight:700}}/></Bar><Bar dataKey="other" name="Other" stackId="status" fill="#8b98aa"><LabelList dataKey="other" position="center" style={{fontSize:9,fill:"#fff",fontWeight:700}}/></Bar></BarChart></ResponsiveContainer></div></div>
          <div className="ml-panel"><div className="ml-panel-head"><div><h3>Doctor Wise Cases by Case Status</h3><p>All doctors · ranked by total cases</p></div><span className="ml-chip">DOCTORS</span></div><div className="ml-rank-chart" style={{height: `${Math.max(245, doctorData.length * 34 + 70)}px`}}><ResponsiveContainer width="100%" height="100%"><BarChart data={doctorData} layout="vertical" margin={{top:4,right:28,left:4,bottom:4}}><CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--line)"/><XAxis type="number" tick={{fontSize:9,fill:"var(--muted)"}}/><YAxis type="category" dataKey="name" width={125} tick={{fontSize:9,fill:"var(--ink)"}}/><Tooltip formatter={(value) => money(Number(value))}/><Legend wrapperStyle={{fontSize:10}}/><Bar dataKey="frozen" name="Frozen" stackId="status" fill="#17a66a"><LabelList dataKey="frozen" position="center" style={{fontSize:9,fill:"#fff",fontWeight:700}}/></Bar><Bar dataKey="pending" name="Pending" stackId="status" fill="#f2a33a"><LabelList dataKey="pending" position="center" style={{fontSize:9,fill:"#fff",fontWeight:700}}/></Bar><Bar dataKey="cancelled" name="Cancelled" stackId="status" fill="#e45462"><LabelList dataKey="cancelled" position="center" style={{fontSize:9,fill:"#fff",fontWeight:700}}/></Bar><Bar dataKey="other" name="Other" stackId="status" fill="#8b98aa"><LabelList dataKey="other" position="center" style={{fontSize:9,fill:"#fff",fontWeight:700}}/></Bar></BarChart></ResponsiveContainer></div></div>
          <div className="ml-panel ml-table-panel"><div className="ml-panel-head"><div><h3>Institute Wise Summary</h3><p>Frozen, pending and cancelled breakdown</p></div><button className="ml-btn" onClick={exportCsv}><Download size={13}/> Export</button></div>
            <div className="ml-table-wrap"><table className="ml-table"><thead><tr><th>#</th><th>Institute</th><th className="num">Total</th><th className="num">Frozen</th><th className="num">Pending</th><th className="num">Cancelled</th></tr></thead><tbody>{instituteData.map((x,i)=><tr key={x.name}><td className="ml-rank">{i+1}</td><td>{x.name}</td><td className="num">{money(x.cases)}</td><td className="num">{money(x.frozen)}</td><td className="num">{money(x.pending)}</td><td className="num">{money(x.cancelled)}</td></tr>)}</tbody><tfoot><tr><td colSpan={2}>Total</td><td className="num">{money(totalCases)}</td><td className="num">{money(frozen)}</td><td className="num">{money(pending)}</td><td className="num">{money(cancelled)}</td></tr></tfoot></table></div>
          </div>
        </section>
        <div className="ml-footer">Source: MedleaprConsolidatedReport.csv · {money(filtered.length)} filtered records · {money(unknown)} cases with other status values</div>
        </>}
      </main>
    </div>
  </div>;
}
export default MedleaprDashboard;
