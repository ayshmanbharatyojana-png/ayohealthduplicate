import { useEffect, useMemo, useState } from "react"
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LabelList,
} from "recharts"
import { Printer, Search, RefreshCw, Activity } from "lucide-react"

import { PageHeader } from "@/components/shared/PageHeader"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

type DeliveryRow = {
  month: string
  unit: string
  facility: string
  hmis: number
  mantra: number
  uwin: number
}

type Totals = { hmis: number; mantra: number; uwin: number }

const CSV_PATH = `${import.meta.env.BASE_URL}data/HmisMantraUwin.csv`
const numberFormat = new Intl.NumberFormat("en-IN")
const chartColors = { hmis: "#2563eb", mantra: "#0d9488", uwin: "#9333ea" }

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let quoted = false

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"'
        i += 1
      } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ",") {
      row.push(field)
      field = ""
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""))
      if (row.some(value => value.trim() !== "")) rows.push(row)
      row = []
      field = ""
    } else field += char
  }

  row.push(field.replace(/\r$/, ""))
  if (row.some(value => value.trim() !== "")) rows.push(row)
  return rows
}

function excelMonthToIso(value: string): string {
  const raw = value.trim()
  if (/^\d{4}-\d{2}$/.test(raw)) return `${raw}-01`
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  const serial = Number(raw)
  if (!Number.isFinite(serial) || serial <= 0) return raw
  return new Date(Date.UTC(1899, 11, 30) + serial * 86400000).toISOString().slice(0, 10)
}

function monthLabel(value: string): string {
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-IN", { month: "short", year: "2-digit" })
}

function parseDeliveryCsv(text: string): DeliveryRow[] {
  const rows = parseCsv(text)
  if (rows.length < 2) return []
  const headers = rows[0].map(value => value.trim().replace(/^\uFEFF/, "").toLowerCase())
  const index = (name: string) => headers.indexOf(name.toLowerCase())
  const columns = {
    month: index("Month"),
    unit: index("Unit"),
    facility: index("Health Facility Name"),
    hmis: index("Delivery HMIS"),
    mantra: index("Delivery MaNTrA"),
    uwin: index("Delivery UWIN"),
  }
  if (Object.values(columns).some(value => value < 0)) {
    throw new Error("CSV headers do not match the expected HmisMantraUwin.csv format.")
  }

  const parsed = rows.slice(1).map((values, index) => {
    const monthRaw = (values[columns.month] ?? "").trim()
    const unit = (values[columns.unit] ?? "").trim()
    const facility = (values[columns.facility] ?? "").trim()
    const numericValues = [values[columns.hmis], values[columns.mantra], values[columns.uwin]]
    const numbers = numericValues.map(value => {
      const raw = (value ?? "").trim().replace(/,/g, "")
      return raw === "" ? NaN : Number(raw)
    })

    if (!monthRaw || !unit || !facility) {
      throw new Error(`CSV row ${index + 2}: Month, Unit and Health Facility Name are required.`)
    }
    if (numbers.some(value => !Number.isFinite(value) || value < 0)) {
      throw new Error(`CSV row ${index + 2}: delivery values must be valid non-negative numbers.`)
    }

    return {
      month: excelMonthToIso(monthRaw),
      unit,
      facility,
      hmis: numbers[0],
      mantra: numbers[1],
      uwin: numbers[2],
    }
  })

  if (parsed.length === 0) throw new Error("CSV contains no data rows.")
  return parsed
}

function addTotals(rows: DeliveryRow[]): Totals {
  return rows.reduce((total, row) => ({
    hmis: total.hmis + row.hmis,
    mantra: total.mantra + row.mantra,
    uwin: total.uwin + row.uwin,
  }), { hmis: 0, mantra: 0, uwin: 0 })
}

function Kpi({ label, value, icon: Icon, color }: {
  label: string
  value: number
  icon: typeof Activity
  color: string
}) {
  return (
    <Card className="premium-kpi-card min-w-0 overflow-hidden border-white/70 bg-card/90 shadow-[0_8px_28px_rgba(16,36,59,0.07)] backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_16px_36px_rgba(16,36,59,0.13)]">
      <CardContent className="flex min-h-[100px] items-center gap-3 p-4">
        <div className="premium-kpi-icon flex size-12 shrink-0 items-center justify-center rounded-2xl shadow-sm ring-1 ring-white/70" style={{ background: `linear-gradient(145deg, ${color}28, ${color}12)`, color }}>
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground">{label}</p>
          <p className="mt-1 text-[26px] font-extrabold tracking-tight tabular-nums text-foreground">{numberFormat.format(value)}</p>
        </div>
      </CardContent>
    </Card>
  )
}

export function HmisMantraUwin() {
  const [data, setData] = useState<DeliveryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [fromMonth, setFromMonth] = useState("")
  const [toMonth, setToMonth] = useState("")
  const [unit, setUnit] = useState("all")
  const [facility, setFacility] = useState("all")
  const [query, setQuery] = useState("")

  const loadData = () => {
    setLoading(true)
    fetch(`${CSV_PATH}?v=${Date.now()}`, { cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error(`CSV request failed (${response.status})`)
        return response.text()
      })
      .then(text => {
        setData(parseDeliveryCsv(text))
        setLoadError("")
      })
      .catch(error => setLoadError(error instanceof Error ? error.message : "Unable to load CSV data"))
      .finally(() => setLoading(false))
  }

  // Load the linked repository CSV on mount, then periodically check for updates.
  // GitHub Pages serves the latest committed CSV; cache-busting avoids stale browser copies.
  useEffect(() => {
    loadData()

    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") loadData()
    }

    const intervalId = window.setInterval(refreshIfVisible, 60_000)
    window.addEventListener("focus", refreshIfVisible)
    document.addEventListener("visibilitychange", refreshIfVisible)

    return () => {
      window.clearInterval(intervalId)
      window.removeEventListener("focus", refreshIfVisible)
      document.removeEventListener("visibilitychange", refreshIfVisible)
    }
  }, [])

  const months = useMemo(() => [...new Set(data.map(row => row.month))].sort(), [data])
  const units = useMemo(() => [...new Set(data.map(row => row.unit))].sort((a, b) => a.localeCompare(b)), [data])
  const facilities = useMemo(() => [...new Set(data.filter(row => unit === "all" || row.unit === unit).map(row => row.facility))].sort((a, b) => a.localeCompare(b)), [data, unit])

  const filtered = useMemo(() => data.filter(row =>
    (!fromMonth || row.month >= fromMonth) &&
    (!toMonth || row.month <= toMonth) &&
    (unit === "all" || row.unit === unit) &&
    (facility === "all" || row.facility === facility) &&
    (!query || `${row.unit} ${row.facility}`.toLowerCase().includes(query.toLowerCase()))
  ), [data, fromMonth, toMonth, unit, facility, query])

  const totals = useMemo(() => addTotals(filtered), [filtered])

  const monthlyData = useMemo(() => {
    const map = new Map<string, Totals>()
    filtered.forEach(row => {
      const current = map.get(row.month) ?? { hmis: 0, mantra: 0, uwin: 0 }
      current.hmis += row.hmis
      current.mantra += row.mantra
      current.uwin += row.uwin
      map.set(row.month, current)
    })
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, values]) => ({ month: monthLabel(date), ...values }))
  }, [filtered])

  const unitData = useMemo(() => {
    const map = new Map<string, Totals>()
    filtered.forEach(row => {
      const current = map.get(row.unit) ?? { hmis: 0, mantra: 0, uwin: 0 }
      current.hmis += row.hmis
      current.mantra += row.mantra
      current.uwin += row.uwin
      map.set(row.unit, current)
    })
    return [...map.entries()].map(([name, values]) => ({ unit: name, ...values }))
      .sort((a, b) => (b.hmis + b.mantra + b.uwin) - (a.hmis + a.mantra + a.uwin))
  }, [filtered])

  const facilityData = useMemo(() => {
    const map = new Map<string, Totals>()
    filtered.forEach(row => {
      const key = `${row.unit}|||${row.facility}`
      const current = map.get(key) ?? { hmis: 0, mantra: 0, uwin: 0 }
      current.hmis += row.hmis
      current.mantra += row.mantra
      current.uwin += row.uwin
      map.set(key, current)
    })
    return [...map.entries()].map(([key, values]) => {
      const [unitName, facilityName] = key.split("|||")
      return { unit: unitName, facility: facilityName, ...values, combined: values.hmis + values.mantra + values.uwin }
    }).sort((a, b) => b.combined - a.combined)
  }, [filtered])

  const printDashboard = () => window.print()

  return (
    <div className="hmis-dashboard space-y-5">
      <style>{`
        @page { size: A4 landscape; margin: 12mm; }
        @media print {
          body { background: #fff !important; color: #111 !important; }
          .hmis-dashboard { color: #111 !important; }
          .no-print, header, aside { display: none !important; }
          main { padding: 0 !important; }
          .hmis-dashboard .bg-card, .hmis-dashboard [data-slot="card"] { break-inside: avoid; box-shadow: none !important; }
          .hmis-dashboard .print-table-wrap { overflow: visible !important; }
          .hmis-dashboard table { width: 100% !important; font-size: 8pt !important; }
          .hmis-dashboard th, .hmis-dashboard td { padding: 4px 5px !important; }
          .hmis-dashboard .recharts-responsive-container { min-width: 0 !important; }
          .hmis-dashboard .print-chart { break-inside: avoid; }
        }
      `}</style>

      <PageHeader
        crumbs={[{ label: "Maternal & Child Health", href: "/sales" }, { label: "HMIS vs MaNTrA vs UWIN" }]}
        title="HMIS vs MaNTrA vs UWIN"
        description="Monthly, unit-wise and facility-wise comparison of reported deliveries. Data refreshes automatically from the linked repository CSV."
        actions={<div className="no-print flex flex-wrap gap-2">
          <Button variant="outline" onClick={loadData} disabled={loading}><RefreshCw className="size-4" /> Refresh data</Button>
          <Button onClick={printDashboard}><Printer className="size-4" /> Print PDF</Button>
        </div>}
      />

      {loading && <Card><CardContent className="p-5 text-sm text-muted-foreground">Loading HMIS, MaNTrA and UWIN delivery data…</CardContent></Card>}
      {!loading && loadError && <Card><CardContent className="p-5 text-sm text-destructive">Unable to load {CSV_PATH}: {loadError}. Confirm that HmisMantraUwin.csv is deployed in public/data.</CardContent></Card>}

      <div className="no-print rounded-2xl border border-border/70 bg-card/85 p-4 shadow-[0_8px_26px_rgba(16,36,59,0.055)] backdrop-blur-xl sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-semibold">Dashboard filters</h2>
          <Button variant="ghost" size="sm" onClick={() => { setFromMonth(""); setToMonth(""); setUnit("all"); setFacility("all"); setQuery("") }}>Reset filters</Button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">From Month</span>
            <select
              value={fromMonth}
              onChange={event => {
                const value = event.target.value
                setFromMonth(value)
                if (value && toMonth && value > toMonth) setToMonth(value)
              }}
              className="h-10 w-full rounded-md border bg-background px-3"
            >
              <option value="">From beginning</option>
              {months.map(value => (
                <option key={value} value={value}>{monthLabel(value)}</option>
              ))}
            </select>
          </label>

          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">To Month</span>
            <select
              value={toMonth}
              onChange={event => {
                const value = event.target.value
                setToMonth(value)
                if (value && fromMonth && value < fromMonth) setFromMonth(value)
              }}
              className="h-10 w-full rounded-md border bg-background px-3"
            >
              <option value="">To latest</option>
              {months.map(value => (
                <option key={value} value={value}>{monthLabel(value)}</option>
              ))}
            </select>
          </label>

          <label className="text-sm"><span className="mb-1 block text-muted-foreground">Unit / Block</span>
            <select value={unit} onChange={event => { setUnit(event.target.value); setFacility("all") }} className="h-10 w-full rounded-md border bg-background px-3"><option value="all">All Units</option>{units.map(value => <option key={value} value={value}>{value}</option>)}</select>
          </label>
          <label className="text-sm"><span className="mb-1 block text-muted-foreground">Health Facility</span>
            <select value={facility} onChange={event => setFacility(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3"><option value="all">All Facilities</option>{facilities.map(value => <option key={value} value={value}>{value}</option>)}</select>
          </label>
          <label className="text-sm"><span className="mb-1 block text-muted-foreground">Search facility / unit</span>
            <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search…" className="h-10 w-full rounded-md border bg-background pl-9 pr-3" /></div>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi label="Delivery HMIS" value={totals.hmis} icon={Activity} color={chartColors.hmis} />
        <Kpi label="Delivery MaNTrA" value={totals.mantra} icon={Activity} color={chartColors.mantra} />
        <Kpi label="Delivery UWIN" value={totals.uwin} icon={Activity} color={chartColors.uwin} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card className="print-chart">
          <CardHeader className="pb-3"><CardTitle className="text-[15px] font-bold tracking-tight">Monthly delivery comparison</CardTitle></CardHeader>
          <CardContent className="pb-5"><div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%"><BarChart data={monthlyData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="month" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip formatter={(value) => numberFormat.format(Number(value ?? 0))} /><Legend /><Bar dataKey="hmis" name="HMIS" fill={chartColors.hmis} radius={[4, 4, 0, 0]}>
  <LabelList dataKey="hmis" position="top" formatter={(value) => numberFormat.format(Number(value ?? 0))} fontSize={10} />
</Bar>

<Bar dataKey="mantra" name="MaNTrA" fill={chartColors.mantra} radius={[4, 4, 0, 0]}>
  <LabelList dataKey="mantra" position="top" formatter={(value) => numberFormat.format(Number(value ?? 0))} fontSize={10} />
</Bar>

<Bar dataKey="uwin" name="UWIN" fill={chartColors.uwin} radius={[4, 4, 0, 0]}>
  <LabelList dataKey="uwin" position="top" formatter={(value) => numberFormat.format(Number(value ?? 0))} fontSize={10} />
</Bar></BarChart></ResponsiveContainer>
          </div></CardContent>
        </Card>

        <Card className="print-chart">
          <CardHeader className="pb-3"><CardTitle className="text-[15px] font-bold tracking-tight">Unit-wise delivery comparison</CardTitle></CardHeader>
          <CardContent className="pb-5"><div className="h-[340px]">
            <ResponsiveContainer width="100%" height="100%"><BarChart data={unitData} layout="vertical" margin={{ top: 4, right: 24, left: 18, bottom: 4 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} /><XAxis type="number" tick={{ fontSize: 10 }} /><YAxis type="category" dataKey="unit" width={105} tick={{ fontSize: 10 }} /><Tooltip formatter={(value) => numberFormat.format(Number(value ?? 0))} /><Legend /><Bar dataKey="hmis" name="HMIS" fill={chartColors.hmis} radius={[0, 4, 4, 0]}>
                    <LabelList dataKey="hmis" position="right" formatter={(value) => numberFormat.format(Number(value ?? 0))} fontSize={10} />
                  </Bar>
                  <Bar dataKey="mantra" name="MaNTrA" fill={chartColors.mantra} radius={[0, 4, 4, 0]}>
                    <LabelList dataKey="mantra" position="right" formatter={(value) => numberFormat.format(Number(value ?? 0))} fontSize={10} />
                  </Bar>
                  <Bar dataKey="uwin" name="UWIN" fill={chartColors.uwin} radius={[0, 4, 4, 0]}>
                    <LabelList dataKey="uwin" position="right" formatter={(value) => numberFormat.format(Number(value ?? 0))} fontSize={10} />
                  </Bar></BarChart></ResponsiveContainer>
          </div></CardContent>
        </Card>
      </div>

      <Card className="print-chart">
        <CardHeader className="pb-3"><CardTitle className="text-[15px] font-bold tracking-tight">Facility-wise delivery comparison</CardTitle><p className="text-xs text-muted-foreground">Top 15 facilities by combined reported deliveries. The complete facility list is shown in the table below.</p></CardHeader>
        <CardContent className="pb-5"><div className="h-[440px]">
          <ResponsiveContainer width="100%" height="100%"><BarChart data={facilityData.slice(0, 15)} layout="vertical" margin={{ top: 4, right: 24, left: 12, bottom: 4 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} /><XAxis type="number" tick={{ fontSize: 10 }} /><YAxis type="category" dataKey="facility" width={150} tick={{ fontSize: 9 }} /><Tooltip formatter={(value) => numberFormat.format(Number(value ?? 0))} /><Legend /><Bar dataKey="hmis" name="HMIS" fill={chartColors.hmis}>
                <LabelList dataKey="hmis" position="right" formatter={(value) => numberFormat.format(Number(value ?? 0))} fontSize={9} />
              </Bar>
              <Bar dataKey="mantra" name="MaNTrA" fill={chartColors.mantra}>
                <LabelList dataKey="mantra" position="right" formatter={(value) => numberFormat.format(Number(value ?? 0))} fontSize={9} />
              </Bar>
              <Bar dataKey="uwin" name="UWIN" fill={chartColors.uwin}>
                <LabelList dataKey="uwin" position="right" formatter={(value) => numberFormat.format(Number(value ?? 0))} fontSize={9} />
              </Bar></BarChart></ResponsiveContainer>
        </div></CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-[15px] font-bold tracking-tight">Facility-wise delivery comparison — complete list</CardTitle><p className="text-xs text-muted-foreground">{numberFormat.format(facilityData.length)} facilities in the current selection</p></CardHeader>
        <CardContent className="pb-5">
          <div className="print-table-wrap overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="px-3 py-2">#</th><th className="px-3 py-2">Unit</th><th className="px-3 py-2">Health Facility Name</th><th className="px-3 py-2 text-right">Delivery HMIS</th><th className="px-3 py-2 text-right">Delivery MaNTrA</th><th className="px-3 py-2 text-right">Delivery UWIN</th></tr></thead>
              <tbody>{facilityData.map((row, index) => <tr key={`${row.unit}-${row.facility}`} className="border-b last:border-0"><td className="px-3 py-2 text-muted-foreground">{index + 1}</td><td className="px-3 py-2">{row.unit}</td><td className="px-3 py-2 font-medium">{row.facility}</td><td className="px-3 py-2 text-right tabular-nums">{numberFormat.format(row.hmis)}</td><td className="px-3 py-2 text-right tabular-nums">{numberFormat.format(row.mantra)}</td><td className="px-3 py-2 text-right tabular-nums">{numberFormat.format(row.uwin)}</td></tr>)}</tbody>
              <tfoot><tr className="border-t-2 font-bold"><td className="px-3 py-2" colSpan={3}>Total</td><td className="px-3 py-2 text-right">{numberFormat.format(totals.hmis)}</td><td className="px-3 py-2 text-right">{numberFormat.format(totals.mantra)}</td><td className="px-3 py-2 text-right">{numberFormat.format(totals.uwin)}</td></tr></tfoot>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Showing all {numberFormat.format(facilityData.length)} facilities. Values are summed across the selected month(s).</p>
        </CardContent>
      </Card>

      {!loading && !loadError && filtered.length === 0 && <Card><CardContent className="p-5 text-center text-sm text-muted-foreground">No records match the selected filters.</CardContent></Card>}
      <p className="text-xs text-muted-foreground">Source: public/data/HmisMantraUwin.csv · {numberFormat.format(filtered.length)} source records in current selection · Auto-refresh every 60 seconds.</p>
    </div>
  )
}

// Backward compatibility for the existing Customers route
export const Customers = HmisMantraUwin
