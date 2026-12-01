import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer,
  Tooltip, XAxis, YAxis
} from "recharts";
import { Download, Printer, RefreshCw, Search } from "lucide-react";

type Row = {
  unit: string; village: string;
  familyTarget: number; familyAchievement: number;
  memberTarget: number; memberAchievement: number;
};
const num = (v: unknown) => Number.isFinite(Number(v)) ? Number(v) : 0;
const fmt = (v: number) => new Intl.NumberFormat("en-IN").format(v);
const rate = (a: number, t: number) => t ? a / t * 100 : 0;

export default function GoldenCardDrive() {
  const [rows, setRows] = useState<Row[]>([]);
  const [unit, setUnit] = useState("All Units");
  const [village, setVillage] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = async () => {
    setLoading(true); setError("");
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}data/GoldenCardDrive.xlsx`);
      if (!res.ok) throw new Error("Unable to find public/data/GoldenCardDrive.xlsx");
      const wb = XLSX.read(await res.arrayBuffer(), { type: "array" });
      const ws = wb.Sheets["GoldenCardDrive"] || wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: 0 });
      setRows(raw.map((r: Record<string, unknown>): Row => ({
        unit: String(r["Unit"] ?? "").trim(),
        village: String(r["Village Name"] ?? "").trim(),
        familyTarget: num(r["Family Target"]),
        familyAchievement: num(r["Family Achievement"]),
        memberTarget: num(r["Member Target"]),
        memberAchievement: num(r["Member Achievement"]),
      })).filter((r: Row) => r.unit && r.village));
    } catch (e) { setError(e instanceof Error ? e.message : "Data loading failed"); }
    finally { setLoading(false); }
  };
  useEffect(() => { loadData(); }, []);

  const units = useMemo(() => ["All Units", ...Array.from(new Set(rows.map(r => r.unit))).sort(),], [rows]);
  const filtered = useMemo(() => rows.filter(r =>
    (unit === "All Units" || r.unit === unit) &&
    r.village.toLowerCase().includes(village.trim().toLowerCase())
  ), [rows, unit, village]);

  const totals = useMemo(() => filtered.reduce((a, r) => ({
    familyTarget: a.familyTarget + r.familyTarget,
    familyAchievement: a.familyAchievement + r.familyAchievement,
    memberTarget: a.memberTarget + r.memberTarget,
    memberAchievement: a.memberAchievement + r.memberAchievement,
  }), { familyTarget: 0, familyAchievement: 0, memberTarget: 0, memberAchievement: 0 }), [filtered]);

  const unitData = useMemo(() => {
    const map = new Map<string, { unit: string; familyTarget: number; familyAchievement: number; memberTarget: number; memberAchievement: number }>();
    filtered.forEach(r => {
      const x = map.get(r.unit) || { unit: r.unit, familyTarget: 0, familyAchievement: 0, memberTarget: 0, memberAchievement: 0 };
      x.familyTarget += r.familyTarget; x.familyAchievement += r.familyAchievement;
      x.memberTarget += r.memberTarget; x.memberAchievement += r.memberAchievement;
      map.set(r.unit, x);
    });
    return [...map.values()].sort((a, b) => a.unit.localeCompare(b.unit));
  }, [filtered]);

  const exportExcel = () => {
    const ws = XLSX.utils.json_to_sheet(filtered.map(r => ({
      Unit: r.unit, "Village Name": r.village,
      "Family Target": r.familyTarget, "Family Achievement": r.familyAchievement,
      "Family Achievement %": Number(rate(r.familyAchievement, r.familyTarget).toFixed(1)),
      "Member Target": r.memberTarget, "Member Achievement": r.memberAchievement,
      "Member Achievement %": Number(rate(r.memberAchievement, r.memberTarget).toFixed(1)),
    })));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Village Details");
    XLSX.writeFile(wb, "GoldenCardDrive_Report.xlsx");
  };

  const kpi = (title: string, value: number, sub: string) => (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-sm font-medium text-slate-500">{title}</p>
      <p className="mt-2 text-2xl font-bold text-[#10243b]">{fmt(value)}</p>
      <p className="mt-1 text-xs font-semibold text-emerald-700">{sub}</p>
    </div>
  );
  const chart = (title: string, targetKey: "familyTarget" | "memberTarget", achievedKey: "familyAchievement" | "memberAchievement", targetLabel: string, achievedLabel: string, color: string) => (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="font-semibold text-slate-800">{title}</h2>
          <p className="text-xs text-slate-500">Unit-wise target compared with achievement</p></div>
        <span className="text-lg font-bold" style={{ color }}>{rate(totals[achievedKey], totals[targetKey]).toFixed(1)}%</span>
      </div>
      <div className="h-[310px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={unitData} margin={{ top: 25, right: 20, left: 4, bottom: 50 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false}/>
            <XAxis dataKey="unit" angle={-30} textAnchor="end" interval={0} height={65} tick={{ fontSize: 10 }}/>
            <YAxis tickFormatter={v => new Intl.NumberFormat("en-IN", { notation: "compact" }).format(v)} tick={{ fontSize: 10 }}/>
            <Tooltip formatter={(value) => fmt(Number(value ?? 0))}/>
            <Legend wrapperStyle={{ fontSize: 11 }}/>
            
<Bar
  dataKey={targetKey}
  name={targetLabel}
  fill="#cbd5e1"
  radius={[3,3,0,0]}
/>

<Bar
  dataKey={achievedKey}
  name={achievedLabel}
  fill={color}
  radius={[3,3,0,0]}
>
  <LabelList
    content={(props: any) => {
      const { x, y, width, index } = props;
      const item = unitData[index];

      if (!item || x == null || y == null) return null;

      const percentage = item[targetKey] > 0
        ? (item[achievedKey] / item[targetKey]) * 100
        : 0;

      return (
        <text
          x={Number(x) + Number(width) / 2}
          y={Number(y) - 8}
          textAnchor="middle"
          fill="#334155"
          fontSize={10}
          fontWeight={600}
        >
          {percentage.toFixed(1)}%
        </text>
      );
    }}
  />
</Bar>
              <LabelList
                dataKey={achievedKey}
                position="top"
                content={(props: any) => {
                  const item = props.payload;
                  if (!item || !props.x || !props.y) return null;
                  const percentage = item[targetKey]
                    ? (item[achievedKey] / item[targetKey]) * 100
                    : 0;
                  return (
                    <text
                      x={Number(props.x) + Number(props.width || 0) / 2}
                      y={Number(props.y) - 6}
                      textAnchor="middle"
                      fill="#334155"
                      fontSize={10}
                      fontWeight={600}
                    >
                      {percentage.toFixed(1)}%
                    </text>
                  );
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );

  if (loading) return <div className="p-8 text-slate-600">Loading Golden Card Drive data…</div>;
  if (error) return <div className="m-6 rounded-xl border border-red-200 bg-red-50 p-5 text-red-700">
    <b>Golden Card Drive data could not be loaded.</b><p className="mt-1 text-sm">{error}</p>
    <p className="mt-2 text-sm">Keep the workbook at public/data/GoldenCardDrive.xlsx.</p>
    <button onClick={loadData} className="mt-3 rounded-lg bg-red-700 px-4 py-2 text-white">Retry</button>
  </div>;

  return <main className="min-h-screen bg-slate-50 p-4 md:p-6">
    <div className="mx-auto max-w-[1500px] space-y-5">
      <header className="flex flex-col justify-between gap-4 rounded-2xl bg-[#10243b] p-5 text-white md:flex-row md:items-center">
        <div><p className="text-xs font-semibold uppercase tracking-widest text-blue-200">Ayodhya District · PM-JAY</p>
          <h1 className="mt-1 text-2xl font-bold">Golden Card Drive Dashboard</h1>
          <p className="mt-1 text-sm text-slate-300">Unit-wise and village-wise family and member coverage</p></div>
        <div className="flex flex-wrap gap-2">
          <button onClick={loadData} className="inline-flex items-center gap-2 rounded-lg border border-white/30 px-3 py-2 text-sm"><RefreshCw size={16}/> Refresh</button>
          <button onClick={exportExcel} className="inline-flex items-center gap-2 rounded-lg border border-white/30 px-3 py-2 text-sm"><Download size={16}/> Export Excel</button>
          <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-[#10243b]"><Printer size={16}/> Print PDF</button>
        </div>
      </header>

      {/* Filters stay at the top, immediately below the page header. */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 text-sm font-semibold text-slate-700">Dashboard Filters</div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="text-xs font-medium text-slate-600">Unit / Block
            <select value={unit} onChange={e => setUnit(e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800">
              {units.map(u => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600 md:col-span-2">Search Village
            <div className="relative mt-1"><Search size={16} className="absolute left-3 top-3 text-slate-400"/>
              <input value={village} onChange={e => setVillage(e.target.value)} placeholder="Type village name…" className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 text-sm text-slate-800 outline-none focus:border-blue-500"/>
            </div>
          </label>
        </div>
        <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
          <span>Showing {fmt(filtered.length)} of {fmt(rows.length)} villages</span>
          <button onClick={() => { setUnit("All Units"); setVillage(""); }} className="font-semibold text-blue-700 hover:underline">Clear filters</button>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpi("Family Target", totals.familyTarget, "Total targeted families")}
        {kpi("Family Achievement", totals.familyAchievement, `${rate(totals.familyAchievement, totals.familyTarget).toFixed(1)}% achieved`)}
        {kpi("Member Target", totals.memberTarget, "Total targeted members")}
        {kpi("Member Achievement", totals.memberAchievement, `${rate(totals.memberAchievement, totals.memberTarget).toFixed(1)}% achieved`)}
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {chart("Family Achievement – Unit-wise", "familyTarget", "familyAchievement", "Family Target", "Family Achievement", "#0f766e")}
        {chart("Member Achievement – Unit-wise", "memberTarget", "memberAchievement", "Member Target", "Member Achievement", "#2563eb")}
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-4">
          <div><h2 className="font-semibold text-slate-800">Village-wise Details</h2><p className="text-xs text-slate-500">Filtered village-level family and member performance</p></div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{fmt(filtered.length)} records</span>
        </div>
        <div className="max-h-[560px] overflow-auto">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <thead className="sticky top-0 bg-slate-100 text-left text-xs uppercase text-slate-600"><tr>
              <th className="p-3">Unit</th><th className="p-3">Village Name</th>
              <th className="p-3 text-right">Family Target</th><th className="p-3 text-right">Family Achievement</th><th className="p-3 text-right">Family %</th>
              <th className="p-3 text-right">Member Target</th><th className="p-3 text-right">Member Achievement</th><th className="p-3 text-right">Member %</th>
            </tr></thead>
            <tbody>{filtered.map((r, i) => <tr key={`${r.unit}-${r.village}-${i}`} className="border-t border-slate-100 hover:bg-slate-50">
              <td className="p-3 font-medium">{r.unit}</td><td className="p-3">{r.village}</td>
              <td className="p-3 text-right tabular-nums">{fmt(r.familyTarget)}</td><td className="p-3 text-right tabular-nums">{fmt(r.familyAchievement)}</td><td className="p-3 text-right tabular-nums">{rate(r.familyAchievement,r.familyTarget).toFixed(1)}%</td>
              <td className="p-3 text-right tabular-nums">{fmt(r.memberTarget)}</td><td className="p-3 text-right tabular-nums">{fmt(r.memberAchievement)}</td><td className="p-3 text-right tabular-nums">{rate(r.memberAchievement,r.memberTarget).toFixed(1)}%</td>
            </tr>)}</tbody>
          </table>
          {filtered.length === 0 && <p className="p-8 text-center text-sm text-slate-500">No villages match the selected filters.</p>}
        </div>
      </section>
      <p className="text-center text-xs text-slate-400">Source: GoldenCardDrive.xlsx · Worksheet: GoldenCardDrive</p>
    </div>
    <style>{`@media print { main { background:white!important; padding:0!important; } button, select, input { display:none!important; } section { break-inside:avoid; } }`}</style>
  </main>;
}
