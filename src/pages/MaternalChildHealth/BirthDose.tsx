import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, LabelList
} from "recharts";

type DataRow = {
  Month: string;
  Unit: string;
  "Health Facility Name": string;
  [key: string]: string | number;
};

const SYSTEMS = ["HMIS", "MaNTrA", "UWIN"] as const;
const INDICATORS = ["LiveBirth", "HepB", "OPV0", "BCG"] as const;
const COLORS: Record<string, string> = {
  HMIS: "#2563eb", MaNTrA: "#0d9488", UWIN: "#d97706"
};

const formatNumber = (value: number) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value);
const asNumber = (value: unknown) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  // Accept values such as "1,234", " 123 " and "123.0" from Excel-exported CSVs.
  const cleaned = String(value ?? "").trim().replace(/,/g, "").replace(/%$/, "");
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
};

// CSV parser supports quoted fields, commas inside quoted values and escaped quotes.
function parseCSV(text: string): DataRow[] {
  const records: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (inQuotes && text[i + 1] === '"') {
        currentCell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      currentRow.push(currentCell);
      currentCell = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && text[i + 1] === "\n") i++;
      currentRow.push(currentCell);
      currentCell = "";
      if (currentRow.some((v) => v.trim() !== "")) records.push(currentRow);
      currentRow = [];
    } else {
      currentCell += char;
    }
  }
  if (currentCell.length || currentRow.length) {
    currentRow.push(currentCell);
    records.push(currentRow);
  }

  const canonicalHeaders = [
    "Month", "Unit", "Health Facility Name",
    "HMIS LiveBirth", "HMIS HepB", "HMIS OPV0", "HMIS BCG",
    "MaNTrA LiveBirth", "MaNTrA HepB", "MaNTrA OPV0", "MaNTrA BCG",
    "UWIN LiveBirth", "UWIN HepB", "UWIN OPV0", "UWIN BCG"
  ];
  const normalizeHeader = (header: string) =>
    header.replace(/^\uFEFF/, "").trim().replace(/\s+/g, "").toLowerCase();
  const headerLookup = new Map(canonicalHeaders.map((name) => [normalizeHeader(name), name]));
  const headers = (records.shift() ?? []).map((h) =>
    headerLookup.get(normalizeHeader(h)) ?? h.replace(/^\uFEFF/, "").trim()
  );

  return records.map((values) => {
    const result: Record<string, string | number> = {};
    headers.forEach((header, index) => {
      const value = (values[index] ?? "").trim();
      result[header] = ["Month", "Unit", "Health Facility Name"].includes(header)
        ? value
        : asNumber(value);
    });
    return result as DataRow;
  });
}

const tooltipContent = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-lg text-sm">
      <p className="mb-1 font-semibold text-slate-800">{label}</p>
      {payload.map((item: any) => (
        <p key={item.dataKey} style={{ color: item.color }}>
          {item.name}: {formatNumber(asNumber(item.value))}
        </p>
      ))}
    </div>
  );
};

export function BirthDose() {
  const [rows, setRows] = useState<DataRow[]>([]);
  const [loadError, setLoadError] = useState("");
  const [fromMonth, setFromMonth] = useState("");
  const [toMonth, setToMonth] = useState("");
  const [unit, setUnit] = useState("All Units");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}data/BirthDose.csv?updated=${Date.now()}`)
      .then((response) => {
        if (!response.ok) throw new Error("Could not find public/data/BirthDose.csv");
        return response.text();
      })
      .then((csv) => {
        if (cancelled) return;
        const parsed = parseCSV(csv);
        const firstNumericValue = parsed[0]?.["HMIS LiveBirth"];
        const numericColumns = [
          "HMIS LiveBirth", "HMIS HepB", "HMIS OPV0", "HMIS BCG",
          "MaNTrA LiveBirth", "MaNTrA HepB", "MaNTrA OPV0", "MaNTrA BCG",
          "UWIN LiveBirth", "UWIN HepB", "UWIN OPV0", "UWIN BCG"
        ];
        const numericTotal = parsed.reduce(
          (sum, row) => sum + numericColumns.reduce((rowSum, column) => rowSum + asNumber(row[column]), 0),
          0
        );
        if (!parsed.length || !Number.isFinite(Number(firstNumericValue)) || numericTotal === 0) {
          throw new Error("CSV was found, but its indicator columns could not be read. Check that the headings match the dashboard CSV template.");
        }
        console.info("BirthDose CSV loaded:", {
          rows: parsed.length,
          firstHMISLiveBirth: firstNumericValue,
          totalAcrossIndicatorColumns: numericTotal
        });
        setRows(parsed);
        const monthList = [...new Set(parsed.map((row) => String(row.Month)))];
        if (monthList.length) {
          setFromMonth(monthList[0]);
          setToMonth(monthList[monthList.length - 1]);
        }
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : "Unable to load CSV");
      });
    return () => { cancelled = true; };
  }, []);

  const months = useMemo(
    () => [...new Set(rows.map((row) => String(row.Month)))],
    [rows]
  );
  const units = useMemo(
    () => [...new Set(rows.map((row) => String(row.Unit)))].sort((a, b) => a.localeCompare(b)),
    [rows]
  );

  const monthRange = useMemo(() => {
    const start = months.indexOf(fromMonth);
    const end = months.indexOf(toMonth);
    const first = Math.max(0, Math.min(start < 0 ? 0 : start, end < 0 ? months.length - 1 : end));
    const last = Math.max(0, Math.max(start < 0 ? 0 : start, end < 0 ? months.length - 1 : end));
    return new Set(months.slice(first, last + 1));
  }, [months, fromMonth, toMonth]);

  const filteredRows = useMemo(() => rows.filter((row) =>
    monthRange.has(String(row.Month)) &&
    (unit === "All Units" || row.Unit === unit)
  ), [rows, monthRange, unit]);

  const total = (column: string) =>
    filteredRows.reduce((sum, row) => sum + asNumber(row[column]), 0);

  const kpiData = INDICATORS.map((indicator) => ({
    indicator,
    values: SYSTEMS.map((system) => ({
      system,
      value: total(`${system} ${indicator}`)
    }))
  }));

  const indicatorChartData = INDICATORS.map((indicator) => {
    const item: Record<string, string | number> = { indicator };
    SYSTEMS.forEach((system) => {
      item[system] = total(`${system} ${indicator}`);
    });
    return item;
  });

  const monthTrendData = months.filter((month) => monthRange.has(month)).map((month) => {
    const monthRows = filteredRows.filter((row) => row.Month === month);
    const item: Record<string, string | number> = { month };
    SYSTEMS.forEach((system) => {
      item[system] = monthRows.reduce(
        (sum, row) => sum + asNumber(row[`${system} LiveBirth`]), 0
      );
    });
    return item;
  });

  const unitChartData = units
    .filter((name) => unit === "All Units" || name === unit)
    .map((name) => {
      const unitRows = filteredRows.filter((row) => row.Unit === name);
      const item: Record<string, string | number> = { unit: name };
      SYSTEMS.forEach((system) => {
        item[system] = unitRows.reduce(
          (sum, row) => sum + asNumber(row[`${system} LiveBirth`]), 0
        );
      });
      return item;
    });

  const visibleRows = useMemo(() => filteredRows
    .filter((row) =>
      `${row.Unit} ${row["Health Facility Name"]}`.toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) =>
      months.indexOf(String(a.Month)) - months.indexOf(String(b.Month)) ||
      String(a.Unit).localeCompare(String(b.Unit)) ||
      String(a["Health Facility Name"]).localeCompare(String(b["Health Facility Name"]))
    ), [filteredRows, search, months]);

  const exportTable = () => {
    const columns = [
      "Month", "Unit", "Health Facility Name",
      ...SYSTEMS.flatMap((system) => INDICATORS.map((indicator) => `${system} ${indicator}`))
    ];
    const escapeCSV = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const csv = [
      columns.map(escapeCSV).join(","),
      ...visibleRows.map((row) => columns.map((column) => escapeCSV(row[column])).join(","))
    ].join("\r\n");
    const blobUrl = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = "BirthDose_Filtered_Spill_Table.csv";
    link.click();
    URL.revokeObjectURL(blobUrl);
  };

  const resetFilters = () => {
    setFromMonth(months[0] ?? "");
    setToMonth(months[months.length - 1] ?? "");
    setUnit("All Units");
    setSearch("");
  };

  const FilterSelect = ({ label, value, onChange, options }: {
    label: string; value: string; onChange: (value: string) => void; options: string[];
  }) => (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 outline-none focus:border-blue-500"
      >
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );

  if (loadError) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-rose-700">
        <b>Birth Dose CSV could not be loaded.</b>
        <p className="mt-1 text-sm">{loadError}</p>
        <p className="mt-2 text-sm">Place the file at <code>public/data/BirthDose.csv</code> and refresh.</p>
      </div>
    );
  }
  if (!rows.length) return <div className="p-6 text-slate-600">Loading Birth Dose data…</div>;

  return (
    <main className="min-h-screen space-y-5 bg-slate-50 p-4 text-slate-800 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-blue-700">Ayodhya District Health Dashboard</p>
          <h1 className="text-2xl font-bold text-[#10243b] md:text-3xl">Birth Dose Comparative Dashboard</h1>
          <p className="mt-1 text-sm text-slate-500">HMIS vs MaNTrA vs UWIN · Live Birth, HepB, OPV0 and BCG</p>
        </div>
        <button onClick={exportTable} className="rounded-lg bg-[#10243b] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700">
          Export filtered table
        </button>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-800">Dashboard Filters</h2>
          <button onClick={resetFilters} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Reset Filters</button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <FilterSelect label="From Month" value={fromMonth} onChange={setFromMonth} options={months} />
          <FilterSelect label="To Month" value={toMonth} onChange={setToMonth} options={months} />
          <FilterSelect label="Unit" value={unit} onChange={setUnit} options={["All Units", ...units]} />
        </div>
        <p className="mt-3 text-xs text-slate-500">
          {formatNumber(filteredRows.length)} matching facility-month records · {formatNumber(new Set(filteredRows.map((row) => row["Health Facility Name"])).size)} facilities
        </p>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpiData.map((item) => (
          <div key={item.indicator} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="mb-3 text-sm font-bold text-slate-700">{item.indicator}</p>
            <div className="space-y-2">
              {item.values.map(({ system, value }) => (
                <div key={system} className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-medium" style={{ color: COLORS[system] }}>{system}</span>
                  <b className="tabular-nums text-slate-900">{formatNumber(value)}</b>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-semibold">Indicator-wise System Comparison</h2>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={indicatorChartData} margin={{ top: 25, right: 12, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="indicator" />
                <YAxis />
                <Tooltip content={tooltipContent} />
                <Legend />
                {SYSTEMS.map((system) => (
                  <Bar key={system} dataKey={system} fill={COLORS[system]} radius={[4, 4, 0, 0]}>
                    <LabelList dataKey={system} position="top" formatter={(value: any) => formatNumber(asNumber(value))} fontSize={10} />
                  </Bar>
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-semibold">Month-wise Live Birth Trend</h2>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthTrendData} margin={{ top: 34, right: 24, left: 8, bottom: 12 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip content={tooltipContent} />
                <Legend />
                {SYSTEMS.map((system) => (
                  <Line
                    key={system}
                    type="monotone"
                    dataKey={system}
                    stroke={COLORS[system]}
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                    activeDot={{ r: 6 }}
                  >
                    <LabelList
                      dataKey={system}
                      content={(props: any) => {
                        const value = asNumber(props.value);
                        // Separate the three series labels so close lines do not overlap.
                        const verticalOffset =
                          system === "HMIS" ? -13 :
                          system === "MaNTrA" ? 17 : -11;
                        return (
                          <text
                            x={props.x}
                            y={props.y + verticalOffset}
                            textAnchor="middle"
                            fontSize={9}
                            fontWeight={600}
                            fill={COLORS[system]}
                            stroke="#ffffff"
                            strokeWidth={3}
                            paintOrder="stroke"
                          >
                            {formatNumber(value)}
                          </text>
                        );
                      }}
                    />
                  </Line>
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-2">
          <h2 className="mb-3 font-semibold">Unit-wise Live Birth Comparison</h2>
          <div className="h-[430px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={unitChartData} layout="vertical" margin={{ top: 8, right: 35, left: 20, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" />
                <YAxis type="category" dataKey="unit" width={125} tick={{ fontSize: 11 }} />
                <Tooltip content={tooltipContent} />
                <Legend />
                {SYSTEMS.map((system) => (
                  <Bar key={system} dataKey={system} fill={COLORS[system]} radius={[0, 4, 4, 0]}>
                    <LabelList dataKey={system} position="right" formatter={(value: any) => formatNumber(asNumber(value))} fontSize={9} />
                  </Bar>
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-800">Complete Facility-wise Spill Table</h2>
            <p className="mt-1 text-xs text-slate-500">All records matching the selected month range and unit are shown continuously. No pagination.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search unit or facility…"
              className="w-56 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
            <button onClick={exportTable} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50">Export CSV</button>
          </div>
        </div>
        <div className="max-h-[680px] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[1450px] border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700">
              <tr>
                {[
                  "Month", "Unit", "Health Facility Name",
                  ...SYSTEMS.flatMap((system) => INDICATORS.map((indicator) => `${system} ${indicator}`))
                ].map((column) => (
                  <th key={column} className="whitespace-nowrap border-b border-slate-200 px-3 py-3 text-right font-bold first:text-left">{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row, index) => (
                <tr key={`${row.Month}-${row.Unit}-${row["Health Facility Name"]}-${index}`} className="border-b border-slate-100 odd:bg-white even:bg-slate-50 hover:bg-blue-50">
                  <td className="whitespace-nowrap px-3 py-2">{row.Month}</td>
                  <td className="whitespace-nowrap px-3 py-2">{row.Unit}</td>
                  <td className="min-w-48 px-3 py-2">{row["Health Facility Name"]}</td>
                  {SYSTEMS.flatMap((system) => INDICATORS.map((indicator) => (
                    <td key={`${system}-${indicator}`} className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                      {formatNumber(asNumber(row[`${system} ${indicator}`]))}
                    </td>
                  )))}
                </tr>
              ))}
              {!visibleRows.length && (
                <tr><td colSpan={15} className="px-4 py-8 text-center text-slate-500">No records match the selected filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>Showing all {formatNumber(visibleRows.length)} matching rows · Pagination disabled</span>
          <span>Horizontal and vertical scrolling available</span>
        </div>
      </section>

      <p className="text-xs text-slate-500">
        Data note: HMIS, MaNTrA and UWIN are separate reporting systems. Their counts are compared side by side and should not be added together to estimate unique beneficiaries.
        To refresh the dashboard data, replace <code>public/data/BirthDose.csv</code> with the updated CSV using the same column headings, then refresh the page.
      </p>
    </main>
  );
}


export default BirthDose;
