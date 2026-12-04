import React, { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, BarChart, Bar, PieChart, Pie, Cell, LabelList
} from "recharts";

type RawRow = {
  "MLC/PMR Create Date": string;
  "Report Type (MLR/PMR)": string;
  "Institute Name": string;
  "Name of Doctor": string;
  "Report Frozen/Pending": string;
  "Total Cases": string | number;
};

const parseCsv = (text: string): RawRow[] => {
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const cells = (line: string) => {
    const out: string[] = [];
    let value = "", quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') { value += '"'; i++; }
        else quoted = !quoted;
      } else if (ch === "," && !quoted) { out.push(value); value = ""; }
      else value += ch;
    }
    out.push(value);
    return out;
  };
  const headers = cells(lines[0]);
  return lines.slice(1).filter(Boolean).map(line => {
    const values = cells(line);
    return Object.fromEntries(headers.map((header, i) => [header, values[i] ?? ""])) as RawRow;
  });
};
const COLORS = ["#16a34a", "#f59e0b", "#ef4444", "#64748b"];
const shortDate = (value: string) => {
  const d = new Date(value + "T00:00:00");
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" });
};
const parseDate = (value: string) => {
  const match = value.trim().match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/);
  if (!match) return null;
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const month = months.findIndex(m => m.toLowerCase() === match[2].toLowerCase());
  if (month < 0) return null;
  let year = Number(match[3]);
  if (match[3].length === 2) year += year >= 50 ? 1900 : 2000;
  const d = new Date(year, month, Number(match[1]));
  return Number.isNaN(d.getTime()) ? null : d;
};
const toISO = (value: string | Date) => {
  const d = value instanceof Date ? value : parseDate(value);
  if (!d) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const numberOf = (value: string | number) => Number(value) || 0;

export function MedleaprDashboard() {
  const [rows, setRows] = useState<RawRow[]>([]);
  const [, setCsvLoading] = useState(true);
  const [, setCsvError] = useState("");


  const validDates = rows.map(r => parseDate(r["MLC/PMR Create Date"])).filter(Boolean) as Date[];
  const minDate = validDates.length ? new Date(Math.min(...validDates.map(d => d.getTime()))) : new Date();
  const maxDate = validDates.length ? new Date(Math.max(...validDates.map(d => d.getTime()))) : new Date();
  const [fromDate, setFromDate] = useState(toISO(minDate));
  const [toDate, setToDate] = useState(toISO(maxDate));
  const [reportType, setReportType] = useState("All");
  const [status, setStatus] = useState("All");
    useEffect(() => {
    let cancelled = false;

    fetch(`${import.meta.env.BASE_URL}data/MedleaprConsolidatedReport.csv`)
      .then(response => {
        if (!response.ok) {
          throw new Error(`CSV loading failed: ${response.status}`);
        }
        return response.text();
      })
      .then(text => {
        if (cancelled) return;

        const parsed = parseCsv(text);
        setRows(parsed);

        const dates = parsed
          .map(r => parseDate(r["MLC/PMR Create Date"]))
          .filter(Boolean) as Date[];

        if (dates.length) {
          setFromDate(toISO(new Date(Math.min(...dates.map(d => d.getTime())))));
          setToDate(toISO(new Date(Math.max(...dates.map(d => d.getTime())))));
        }

        setCsvLoading(false);
      })
      .catch(error => {
        if (!cancelled) {
          setCsvError(error.message || "Unable to load CSV");
          setCsvLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => rows.filter(r => {
    const d = parseDate(r["MLC/PMR Create Date"]);
    const iso = d ? toISO(d) : "";
    return (!fromDate || iso >= fromDate) && (!toDate || iso <= toDate)
      && (reportType === "All" || r["Report Type (MLR/PMR)"] === reportType)
      && (status === "All" || r["Report Frozen/Pending"] === status);
  }), [fromDate, toDate, reportType, status]);

  const totalCases = filtered.reduce((s, r) => s + numberOf(r["Total Cases"]), 0);
  const totalReports = filtered.length;
  const frozenCases = filtered.filter(r => r["Report Frozen/Pending"] === "Frozen").reduce((s, r) => s + numberOf(r["Total Cases"]), 0);
  const pendingCases = filtered.filter(r => r["Report Frozen/Pending"] === "Under Process").reduce((s, r) => s + numberOf(r["Total Cases"]), 0);

  const allReportTypes = [...new Set(rows.map(r => r["Report Type (MLR/PMR)"]))].sort();

  const progressiveLineData = useMemo(() => {
    const daily = new Map<string, Record<string, string | number>>();
    filtered.forEach(r => {
      const parsed = parseDate(r["MLC/PMR Create Date"]);
      if (!parsed) return;
      const date = toISO(parsed);
      const type = r["Report Type (MLR/PMR)"] || "Unknown";
      if (!daily.has(date)) daily.set(date, { date });
      const point = daily.get(date)!;
      point[type] = Number(point[type] || 0) + numberOf(r["Total Cases"]);
    });

    const running: Record<string, number> = {};
    let runningTotal = 0;
    return [...daily.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, values]) => {
        const point: Record<string, string | number> = { date };
        allReportTypes.forEach(type => {
          running[type] = (running[type] || 0) + Number(values[type] || 0);
          point[type] = running[type];
        });
        runningTotal += allReportTypes.reduce((sum, type) => sum + Number(values[type] || 0), 0);
        point.Total = runningTotal;
        return point;
      });
  }, [filtered]);

  const instituteData = useMemo(() => {
    const map = new Map<string, number>();
    filtered.forEach(r => map.set(r["Institute Name"], (map.get(r["Institute Name"]) || 0) + numberOf(r["Total Cases"])));
    return [...map].map(([name, cases]) => ({ name, cases })).sort((a, b) => b.cases - a.cases);
  }, [filtered]);

  const doctorData = useMemo(() => {
    const map = new Map<string, number>();
    filtered.forEach(r => map.set(r["Name of Doctor"], (map.get(r["Name of Doctor"]) || 0) + numberOf(r["Total Cases"])));
    return [...map].map(([name, cases]) => ({ name, cases })).sort((a, b) => b.cases - a.cases).slice(0, 20);
  }, [filtered]);

  const statusData = useMemo(() => {
    const map = new Map<string, number>();
    filtered.forEach(r => map.set(r["Report Frozen/Pending"], (map.get(r["Report Frozen/Pending"]) || 0) + numberOf(r["Total Cases"])));
    return [...map].map(([name, value]) => ({ name: name === "Under Process" ? "Pending (Under Process)" : name, value }));
  }, [filtered]);

  const reportTypes = [...new Set(rows.map(r => r["Report Type (MLR/PMR)"]))].sort();
  const statuses = [...new Set(rows.map(r => r["Report Frozen/Pending"]))].sort();

  const cardStyle: React.CSSProperties = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16, minWidth: 0 };
  const headingStyle: React.CSSProperties = { color: "#0f172a", fontSize: 16, fontWeight: 700, margin: "0 0 14px" };
  const axisStyle = { fontSize: 11, fill: "#64748b" };

  return (
    <main style={{ background: "#f1f5f9", minHeight: "100vh", padding: 20, color: "#0f172a", fontFamily: "Arial, sans-serif" }}>
      <div style={{ maxWidth: 1500, margin: "0 auto" }}>
        <header style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, alignItems: "center", marginBottom: 18 }}>
          <div>
            <div style={{ color: "#2563eb", fontSize: 12, fontWeight: 700, letterSpacing: 1 }}>AYODHYA HEALTH DASHBOARD</div>
            <h1 style={{ fontSize: 26, margin: "5px 0" }}>Medico-Legal Case (MLC/PMR) Dashboard</h1>
            <div style={{ color: "#64748b", fontSize: 13 }}>Progressive cumulative case trends, institute and doctor performance, and report status</div>
          </div>
          <button onClick={() => window.print()} style={{ border: "1px solid #cbd5e1", background: "#fff", borderRadius: 8, padding: "9px 14px", cursor: "pointer" }}>Print / Save PDF</button>
        </header>

        <section style={{ ...cardStyle, display: "flex", flexWrap: "wrap", gap: 14, alignItems: "end", marginBottom: 16 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "#475569" }}>From date<input type="date" value={fromDate} max={toDate || undefined} onChange={e => setFromDate(e.target.value)} style={{ padding: 8, border: "1px solid #cbd5e1", borderRadius: 7 }} /></label>
          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "#475569" }}>To date<input type="date" value={toDate} min={fromDate || undefined} onChange={e => setToDate(e.target.value)} style={{ padding: 8, border: "1px solid #cbd5e1", borderRadius: 7 }} /></label>
          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "#475569" }}>Report type<select value={reportType} onChange={e => setReportType(e.target.value)} style={{ padding: 9, minWidth: 210, border: "1px solid #cbd5e1", borderRadius: 7 }}><option>All</option>{reportTypes.map(x => <option key={x}>{x}</option>)}</select></label>
          <label style={{ display: "grid", gap: 5, fontSize: 12, color: "#475569" }}>Report status<select value={status} onChange={e => setStatus(e.target.value)} style={{ padding: 9, minWidth: 170, border: "1px solid #cbd5e1", borderRadius: 7 }}><option>All</option>{statuses.map(x => <option key={x}>{x}</option>)}</select></label>
          <button onClick={() => { setFromDate(toISO(minDate)); setToDate(toISO(maxDate)); setReportType("All"); setStatus("All"); }} style={{ padding: "9px 14px", border: "1px solid #cbd5e1", background: "#f8fafc", borderRadius: 7, cursor: "pointer" }}>Reset filters</button>
        </section>

        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12, marginBottom: 16 }}>
          {[
            ["Total Cases", totalCases.toLocaleString("en-IN"), "#1d4ed8"],
            ["Total Reports", totalReports.toLocaleString("en-IN"), "#0f766e"],
            ["Frozen Cases", frozenCases.toLocaleString("en-IN"), "#15803d"],
            ["Pending Cases", pendingCases.toLocaleString("en-IN"), "#d97706"]
          ].map(([label, value, color]) => <div key={label} style={cardStyle}><div style={{ color: "#64748b", fontSize: 13 }}>{label}</div><div style={{ fontSize: 28, fontWeight: 800, color, marginTop: 7 }}>{value}</div></div>)}
        </section>

        <section style={{ ...cardStyle, marginBottom: 16 }}>
          <h2 style={headingStyle}>Progressive (Cumulative) Total Cases by Report Type</h2>
          <div style={{ height: 360 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={progressiveLineData} margin={{ top: 12, right: 30, left: 4, bottom: 55 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" tickFormatter={shortDate} angle={-45} textAnchor="end" interval="preserveStartEnd" height={65} tick={axisStyle} />
                <YAxis allowDecimals={false} tick={axisStyle} label={{ value: "Cumulative cases", angle: -90, position: "insideLeft", style: axisStyle }} />
                <Tooltip labelFormatter={v => shortDate(String(v))} />
                <Legend />
                {allReportTypes.map((type, index) => (
                  <Line
                    key={type}
                    type="monotone"
                    dataKey={type}
                    name={type}
                    stroke={["#2563eb", "#0d9488", "#db2777", "#d97706", "#7c3aed", "#64748b"][index % 6]}
                    strokeWidth={2}
                    dot={false}
                    connectNulls
                  />
                ))}
                <Line type="monotone" dataKey="Total" name="All Report Types (Cumulative)" stroke="#142b45" strokeWidth={3.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,480px),1fr))", gap: 16, marginBottom: 16 }}>
          <div style={cardStyle}>
            <h2 style={headingStyle}>Institute-wise Total Cases</h2>
            <div style={{ height: Math.max(320, instituteData.length * 30) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={instituteData} layout="vertical" margin={{ top: 4, right: 38, left: 12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={axisStyle} />
                  <YAxis type="category" dataKey="name" width={145} tick={axisStyle} />
                  <Tooltip />
                  <Bar dataKey="cases" name="Total Cases" fill="#2563eb" radius={[0, 5, 5, 0]}><LabelList dataKey="cases" position="right" style={{ fontSize: 10, fill: "#334155" }} /></Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div style={cardStyle}>
            <h2 style={headingStyle}>Doctor-wise Total Cases (Top 20)</h2>
            <div style={{ height: 600 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={doctorData} layout="vertical" margin={{ top: 4, right: 38, left: 12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={axisStyle} />
                  <YAxis type="category" dataKey="name" width={175} tick={axisStyle} />
                  <Tooltip />
                  <Bar dataKey="cases" name="Total Cases" fill="#0d9488" radius={[0, 5, 5, 0]}><LabelList dataKey="cases" position="right" style={{ fontSize: 10, fill: "#334155" }} /></Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        <section style={{ ...cardStyle, marginBottom: 16 }}>
          <h2 style={headingStyle}>Report Frozen / Pending Status (by Total Cases)</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", alignItems: "center", gap: 12 }}>
            <div style={{ height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={statusData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={72} outerRadius={112} paddingAngle={3} label={({ name, percent }) => `${name}: ${((percent ?? 0) * 100).toFixed(1)}%`}>
                    {statusData.map((entry, i) => <Cell key={entry.name} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div style={{ display: "grid", gap: 10 }}>
              {statusData.map((item, i) => <div key={item.name} style={{ display: "flex", justifyContent: "space-between", gap: 15, borderBottom: "1px solid #e2e8f0", padding: "10px 0" }}><span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 10, background: COLORS[i % COLORS.length], marginRight: 8 }} />{item.name}</span><strong>{item.value.toLocaleString("en-IN")}</strong></div>)}
              <small style={{ color: "#64748b" }}>Pending represents records marked “Under Process”. Cancel and Unknown are retained as separate statuses.</small>
            </div>
          </div>
        </section>
        <footer style={{ color: "#64748b", fontSize: 11, textAlign: "right" }}>Source: MedleparConsolidatedReport.csv · {filtered.length.toLocaleString("en-IN")} filtered records</footer>
      </div>
      <style>{`@media print { main { padding: 0 !important; background: white !important; } button { display:none !important; } section { break-inside: avoid; } }`}</style>
    </main>
  );
}

export default MedleaprDashboard;
