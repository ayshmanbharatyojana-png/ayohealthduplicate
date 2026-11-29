import { useCallback, useEffect, useMemo, useState } from "react"
import {
  ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  LineChart, Line, LabelList,
} from "recharts"
import { Users, Building2, MapPin, Search, RefreshCw, Printer } from "lucide-react"
import { PageHeader } from "@/components/shared/PageHeader"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

type RecordRow = {
  date: string
  unit: string
  facility: string
  department: string
  complaint: string
  patients: number
}
type HPVRow = {
  date: string
  unit: string
  facility: string
  planned: number
  held: number
  vaccinated: number
}

// Load the source CSV from public/data. The parser supports quoted CSV fields.
const CSV_PATH = `${import.meta.env.BASE_URL}data/ArogyaMela.csv`
const NEW_CSV_PATH = `${import.meta.env.BASE_URL}data/MelaHPV.csv`

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let quoted = false

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i += 1 }
      else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ",") { row.push(field); field = "" }
    else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      if (row.some(value => value.trim() !== "")) rows.push(row)
      row = []; field = ""
    } else field += char
  }
  row.push(field.replace(/\r$/, ""))
  if (row.some(value => value.trim() !== "")) rows.push(row)
  return rows
}

function parseMealDate(value: string): string {
  const clean = value.trim()
  const match = clean.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/)
  if (!match) return clean
  const [, day, monthText, yearText] = match
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].findIndex(m => m.toLowerCase() === monthText.toLowerCase())
  if (month < 0) return clean
  const year = yearText.length === 2 ? Number(`20${yearText}`) : Number(yearText)
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(Number(day)).padStart(2, "0")}`
}

function parseArogyaMelaCsv(text: string): RecordRow[] {
  const rows = parseCsvRows(text)
  if (!rows.length) return []
  const headers = rows[0].map(value => value.trim().replace(/^\uFEFF/, "").toLowerCase())
  const column = (name: string) => headers.indexOf(name.toLowerCase())
  const dateIndex = column("Meal Date")
  const unitIndex = column("Unit")
  const facilityIndex = column("Facility Name")
  const departmentIndex = column("Department")
  const complaintIndex = column("Chief Complaint")
  const patientsIndex = column("No of Patients")
  const required = [dateIndex, unitIndex, facilityIndex, departmentIndex, complaintIndex, patientsIndex]
  if (required.some(index => index < 0)) {
    throw new Error("CSV headers do not match the expected ArogyaMela format.")
  }
  return rows.slice(1).map(values => ({
    date: parseMealDate(values[dateIndex] ?? ""),
    unit: (values[unitIndex] ?? "").trim(),
    facility: (values[facilityIndex] ?? "").trim(),
    department: (values[departmentIndex] ?? "").trim(),
    complaint: (values[complaintIndex] ?? "").trim(),
    patients: Number((values[patientsIndex] ?? "0").trim()) || 0,
  })).filter(row => row.date && row.facility && Number.isFinite(row.patients))
}

function parseMelaHPVCsv(text: string): HPVRow[] {
  const rows = parseCsvRows(text)
  if (!rows.length) return []

  const headers = rows[0].map(v =>
    v.trim().replace(/^\uFEFF/, "").toLowerCase()
  )

  const col = (name: string) => headers.indexOf(name.toLowerCase())

  const date = col("Mela Date")
  const unit = col("Unit")
  const facility = col("Facility Name")
  const planned = col("Session Planned")
  const held = col("Session Held")
  const vaccinated = col("HPV Vaccination")

  if ([date, unit, facility, planned, held, vaccinated].some(i => i < 0)) {
    throw new Error("MelaHPV.csv headers are incorrect.")
  }

  return rows.slice(1).map(r => ({
    date: parseMealDate(r[date] ?? ""),
    unit: (r[unit] ?? "").trim(),
    facility: (r[facility] ?? "").trim(),
    planned: Number(r[planned]) || 0,
    held: Number(r[held]) || 0,
    vaccinated: Number(r[vaccinated]) || 0,
  })).filter(r => r.date && r.unit && r.facility)
}

const numberFormat = new Intl.NumberFormat("en-IN")
const dateLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", {
  day: "2-digit", month: "short", year: "2-digit",
})
const sumPatients = (rows: RecordRow[]) => rows.reduce((sum, row) => sum + row.patients, 0)
const unique = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b))

function KpiCard({ title, value, note, icon: Icon }: {
  title: string; value: string; note: string; icon: typeof Users
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{title}</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-foreground">{value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{note}</p>
        </div>
        <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><Icon className="size-5" /></div>
      </CardContent>
    </Card>
  )
}

export function ArogyaMela() {
  const [data, setData] = useState<RecordRow[]>([])
  const [hpvData, setHpvData] = useState<HPVRow[]>([])
  const [hpvError, setHpvError] = useState("")
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")

  const [refreshing, setRefreshing] = useState(false)

  const loadCsv = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true)
    try {
      // Cache-busting URL plus no-store ensures the latest committed CSV is requested.
      const separator = CSV_PATH.includes("?") ? "&" : "?"
      const response = await fetch(`${CSV_PATH}${separator}v=${Date.now()}`, {
        cache: "no-store",
      })
      if (!response.ok) throw new Error(`CSV request failed (${response.status})`)
      const csvText = await response.text()
      const parsed = parseArogyaMelaCsv(csvText)
      if (!parsed.length) throw new Error("The CSV file contains no usable data rows.")
      setData(parsed)
      setLoadError("")
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Unable to load ArogyaMela CSV.")
    }

    // Load HPV vaccination data separately so an HPV CSV error never breaks the main dashboard.
    try {
      const hpvSeparator = NEW_CSV_PATH.includes("?") ? "&" : "?"
      const hpvResponse = await fetch(`${NEW_CSV_PATH}${hpvSeparator}v=${Date.now()}`, {
        cache: "no-store",
      })
      if (!hpvResponse.ok) throw new Error(`MelaHPV.csv request failed (${hpvResponse.status})`)
      const hpvText = await hpvResponse.text()
      const hpvParsed = parseMelaHPVCsv(hpvText)
      setHpvData(hpvParsed)
      setHpvError(hpvParsed.length ? "" : "MelaHPV.csv contains no usable data rows.")
    } catch (error) {
      setHpvError(error instanceof Error ? error.message : "Unable to load MelaHPV.csv.")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void loadCsv()

    // Refresh automatically every 5 minutes and whenever the user returns to this tab.
    const intervalId = window.setInterval(() => {
      void loadCsv()
    }, 5 * 60 * 1000)

    const handleFocus = () => {
      if (document.visibilityState === "visible") void loadCsv()
    }
    window.addEventListener("focus", handleFocus)
    document.addEventListener("visibilitychange", handleFocus)

    return () => {
      window.clearInterval(intervalId)
      window.removeEventListener("focus", handleFocus)
      document.removeEventListener("visibilitychange", handleFocus)
    }
  }, [loadCsv])

  const [unit, setUnit] = useState("All")
  const [facility, setFacility] = useState("All")
  const [department, setDepartment] = useState("All")
  const [fromDate, setFromDate] = useState("")
  const [toDate, setToDate] = useState("")
  const [query, setQuery] = useState("")

  const units = useMemo(() => unique(data.map(r => r.unit)), [data])
  const facilities = useMemo(() => unique(data.filter(r => unit === "All" || r.unit === unit).map(r => r.facility)), [data, unit])
  const departments = useMemo(() => unique(data.map(r => r.department)), [data])
  const dateBounds = useMemo(() => {
    const sorted = data.map(r => r.date).filter(Boolean).sort()
    return { min: sorted[0] ?? "", max: sorted[sorted.length - 1] ?? "" }
  }, [data])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return data.filter(r =>
      (unit === "All" || r.unit === unit) &&
      (facility === "All" || r.facility === facility) &&
      (department === "All" || r.department === department) &&
      (!fromDate || r.date >= fromDate) &&
      (!toDate || r.date <= toDate) &&
      (!q || r.complaint.toLowerCase().includes(q) || r.facility.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) || r.unit.toLowerCase().includes(q))
    )
  }, [data, unit, facility, department, fromDate, toDate, query])

  const kpis = useMemo(() => ({
    patients: sumPatients(filtered),
    records: filtered.length,
    facilities: new Set(filtered.map(r => r.facility)).size,
    units: new Set(filtered.map(r => r.unit)).size,
    departments: new Set(filtered.map(r => r.department)).size,
    dates: new Set(filtered.map(r => r.date)).size,
  }), [filtered])

  const byDate = useMemo(() => {
    const map = new Map<string, number>()
    filtered.forEach(r => map.set(r.date, (map.get(r.date) || 0) + r.patients))
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([day, patients]) => ({ day: dateLabel(day), patients }))
  }, [filtered])

  const byUnit = useMemo(() => {
    const map = new Map<string, number>()
    filtered.forEach(r => map.set(r.unit, (map.get(r.unit) || 0) + r.patients))
    return [...map.entries()].map(([name, patients]) => ({ name, patients }))
      .sort((a, b) => b.patients - a.patients).slice(0, 10)
  }, [filtered])

  // HPV data shares the Unit, Facility and Date filters with the main dashboard.
  const filteredHPV = useMemo(() => hpvData.filter(r =>
    (unit === "All" || r.unit === unit) &&
    (facility === "All" || r.facility === facility) &&
    (!fromDate || r.date >= fromDate) &&
    (!toDate || r.date <= toDate)
  ), [hpvData, unit, facility, fromDate, toDate])

  const hpvByUnit = useMemo(() => {
    const map = new Map<string, { planned: number; held: number; vaccinated: number }>()
    filteredHPV.forEach(r => {
      const item = map.get(r.unit) || { planned: 0, held: 0, vaccinated: 0 }
      item.planned += r.planned
      item.held += r.held
      item.vaccinated += r.vaccinated
      map.set(r.unit, item)
    })
    return [...map.entries()]
      .map(([name, values]) => ({ name, ...values }))
      .sort((a, b) => b.vaccinated - a.vaccinated)
  }, [filteredHPV])

  const hpvTotals = useMemo(() => ({
    planned: filteredHPV.reduce((sum, r) => sum + r.planned, 0),
    held: filteredHPV.reduce((sum, r) => sum + r.held, 0),
    vaccinated: filteredHPV.reduce((sum, r) => sum + r.vaccinated, 0),
  }), [filteredHPV])

  const byComplaint = useMemo(() => {
    const map = new Map<string, number>()
    filtered.forEach(r => map.set(r.complaint, (map.get(r.complaint) || 0) + r.patients))
    return [...map.entries()].map(([name, patients]) => ({ name, patients }))
      .sort((a, b) => b.patients - a.patients)
  }, [filtered])

  const byFacility = useMemo(() => {
    const map = new Map<string, { patients: number; records: number; unit: string }>()
    filtered.forEach(r => {
      const item = map.get(r.facility) || { patients: 0, records: 0, unit: r.unit }
      item.patients += r.patients
      item.records += 1
      map.set(r.facility, item)
    })
    return [...map.entries()].map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.patients - a.patients)
  }, [filtered])

  const printDashboard = () => {
    window.print()
  }

  const resetFilters = () => {
    setUnit("All"); setFacility("All"); setDepartment("All"); setFromDate(""); setToDate(""); setQuery("")
  }

  return (
    <div className="arogya-mela-print space-y-5">
      <style>{`
        @media print {
          @page { size: A4 landscape; margin: 10mm; }
          body * { visibility: hidden !important; }
          .arogya-mela-print,
          .arogya-mela-print * { visibility: visible !important; }
          .arogya-mela-print {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            background: white !important;
            color: black !important;
          }
          .arogya-mela-print .print-hide { display: none !important; }
          .arogya-mela-print [class*="shadow"] { box-shadow: none !important; }
          .arogya-mela-print .recharts-responsive-container { page-break-inside: avoid; }
          .arogya-mela-print tr,
          .arogya-mela-print .rounded-xl,
          .arogya-mela-print .rounded-lg {
            break-inside: avoid;
            page-break-inside: avoid;
          }
          .arogya-mela-print * {
            print-color-adjust: exact;
            -webkit-print-color-adjust: exact;
          }
        }
      `}</style>
      {loading && <Card><CardContent className="p-6 text-sm text-muted-foreground">Loading ArogyaMela data from public/data/ArogyaMela.csv…</CardContent></Card>}
      {!loading && loadError && <Card><CardContent className="p-6 text-sm text-destructive">Unable to load ArogyaMela data: {loadError}. Check that public/data/ArogyaMela.csv exists and is deployed.</CardContent></Card>}
      <PageHeader
        crumbs={[{ label: "Health Programmes", href: "/" }, { label: "ArogyaMela" }]}
        title="ArogyaMela Dashboard"
        description="Patient attendance and service utilisation analysis from the ArogyaMela register."
        actions={<div className="print-hide flex flex-wrap gap-2">
          <button onClick={() => void loadCsv(true)} disabled={refreshing} className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50">
            <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} /> {refreshing ? "Refreshing..." : "Refresh data"}
          </button>
          <button onClick={printDashboard} className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted">
            <Printer className="size-4" /> Print PDF
          </button>
        </div>} 
      />

      <Card className="print-hide">
        <CardHeader className="pb-3"><CardTitle className="text-base">Dashboard filters</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6">
          <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Unit / Block</span>
            <select className="h-10 rounded-md border bg-background px-3" value={unit} onChange={e => { setUnit(e.target.value); setFacility("All") }}>
              <option>All</option>{units.map(v => <option key={v}>{v}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Facility</span>
            <select className="h-10 rounded-md border bg-background px-3" value={facility} onChange={e => setFacility(e.target.value)}>
              <option>All</option>{facilities.map(v => <option key={v}>{v}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Department</span>
            <select className="h-10 rounded-md border bg-background px-3" value={department} onChange={e => setDepartment(e.target.value)}>
              <option>All</option>{departments.map(v => <option key={v}>{v}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm"><span className="text-muted-foreground">From Date</span>
            <input type="date" className="h-10 rounded-md border bg-background px-3" value={fromDate}
              min={dateBounds.min} max={toDate || dateBounds.max} onChange={e => setFromDate(e.target.value)} />
          </label>
          <label className="grid gap-1 text-sm"><span className="text-muted-foreground">To Date</span>
            <input type="date" className="h-10 rounded-md border bg-background px-3" value={toDate}
              min={fromDate || dateBounds.min} max={dateBounds.max} onChange={e => setToDate(e.target.value)} />
          </label>
          <div className="flex items-end"><button onClick={resetFilters} className="h-10 w-full rounded-md border px-3 text-sm font-medium hover:bg-muted">Reset filters</button></div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard title="Patients attended" value={numberFormat.format(kpis.patients)} note="Sum of No of Patients" icon={Users} />
        <KpiCard title="Facilities reporting" value={numberFormat.format(kpis.facilities)} note="Distinct facility names" icon={Building2} />
        <KpiCard title="Units / blocks covered" value={numberFormat.format(kpis.units)} note="Distinct units in selection" icon={MapPin} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Patient attendance by date</CardTitle></CardHeader>
          <CardContent><div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
  data={byDate}
  margin={{ top: 30, right: 25, left: 5, bottom: 8 }}
>
  <CartesianGrid strokeDasharray="3 3" vertical={false} />

  <XAxis
    dataKey="day"
    tick={{ fontSize: 10 }}
    interval="preserveStartEnd"
  />

  <YAxis
    tick={{ fontSize: 11 }}
    domain={[0, "dataMax + 150"]}
  />

  <Tooltip />

  <Line
    type="monotone"
    dataKey="patients"
    name="Patients"
    stroke="#2563eb"
    strokeWidth={2.5}
    dot={{ r: 3 }}
  >
    <LabelList
      dataKey="patients"
      position="top"
      offset={8}
      style={{ fontSize: 11, fill: "#333", fontWeight: 600 }}
    />
  </Line>
</LineChart>
            </ResponsiveContainer>
          </div></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Top 10 units by patients</CardTitle></CardHeader>
          <CardContent><div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
  data={byUnit}
  layout="vertical"
  margin={{ top: 8, right: 40, left: 30, bottom: 8 }}
>
  <CartesianGrid strokeDasharray="3 3" horizontal={false} />

  <XAxis
    type="number"
    tick={{ fontSize: 11 }}
    domain={[0, "dataMax + 25"]}
  />

  <YAxis
    type="category"
    dataKey="name"
    width={100}
    tick={{ fontSize: 11 }}
  />

  <Tooltip />

  <Bar
    dataKey="patients"
    name="Patients"
    fill="#0d9488"
    radius={[0, 5, 5, 0]}
  >
    <LabelList
      dataKey="patients"
      position="right"
      offset={5}
      style={{ fontSize: 11, fill: "#333", fontWeight: 600 }}
    />
  </Bar>
</BarChart>
            </ResponsiveContainer>
          </div></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Chief complaints-wise counts</CardTitle></CardHeader>
          <CardContent><div className="h-[330px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
  data={byComplaint.slice(0, 10)}
  layout="vertical"
  margin={{ top: 8, right: 40, left: 20, bottom: 8 }}
>
  <CartesianGrid strokeDasharray="3 3" horizontal={false} />

  <XAxis
    type="number"
    tick={{ fontSize: 11 }}
    domain={[0, "dataMax + 25"]}
  />

  <YAxis
    type="category"
    dataKey="name"
    width={170}
    tick={{ fontSize: 10 }}
  />

  <Tooltip />

  <Bar
    dataKey="patients"
    name="Patient count"
    fill="#7c3aed"
    radius={[0, 5, 5, 0]}
  >
    <LabelList
      dataKey="patients"
      position="right"
      offset={5}
      style={{ fontSize: 11, fill: "#333", fontWeight: 600 }}
    />
  </Bar>
</BarChart>
            </ResponsiveContainer>
          </div></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Chief complaints and coverage summary</CardTitle></CardHeader>
          <CardContent>
            <div className="mb-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-muted/60 p-3"><p className="text-xs text-muted-foreground">Chief complaints represented</p><p className="mt-1 text-xl font-bold">{numberFormat.format(byComplaint.length)}</p></div>
              <div className="rounded-lg bg-muted/60 p-3"><p className="text-xs text-muted-foreground">Dates represented</p><p className="mt-1 text-xl font-bold">{numberFormat.format(kpis.dates)}</p></div>
            </div>
            <div className="space-y-3">
              {byComplaint.slice(0, 7).map(item => {
                const pct = kpis.patients ? item.patients / kpis.patients * 100 : 0
                return <div key={item.name}>
                  <div className="mb-1 flex justify-between gap-3 text-sm"><span className="truncate">{item.name}</span><span className="font-medium tabular-nums">{numberFormat.format(item.patients)} ({pct.toFixed(1)}%)</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
                </div>
              })}
            </div>
          </CardContent>
        </Card>
      </div>

   <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><CardTitle>Facility-wise performance</CardTitle><p className="mt-1 text-sm text-muted-foreground">Ranked by total patients in the selected filters.</p></div>
          <div className="print-hide relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search facility, unit, department..." className="h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm" />
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-muted-foreground">
                <th className="px-3 py-2 font-bold">#</th>
                <th className="px-3 py-2 font-bold">Unit</th>
                <th className="px-3 py-2 font-bold">Facility</th>
                <th className="px-3 py-2 text-right font-bold">Chief Complaints</th>
                <th className="px-3 py-2 text-right font-bold">Patients</th>
              </tr></thead>
              <tbody>
                {byFacility.slice(0, 50).map((r, i) => <tr key={r.name} className="border-b last:border-0 hover:bg-muted/40">
                  <td className="px-3 py-1 text-muted-foreground">{i + 1}</td>
                  <td className="px-3 py-1">{r.unit}</td>
                  <td className="px-3 py-1 font-medium">{r.name}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{numberFormat.format(r.records)}</td>
                  <td className="px-3 py-1 text-right font-semibold tabular-nums">{numberFormat.format(r.patients)}</td>
                </tr>)}
                {byFacility.length === 0 && <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">No records match the selected filters.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Showing up to 50 facilities. Total filtered records: {numberFormat.format(kpis.records)}.</p>
        </CardContent>
      </Card>
      
      <Card>
        <CardHeader>
          <CardTitle>HPV Vaccination – Unit-wise Performance</CardTitle>
          <p className="text-sm text-muted-foreground">Source: public/data/MelaHPV.csv</p>
        </CardHeader>
        <CardContent>
          <div className="mb-5 grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-muted/60 p-2">
              <p className="text-xs text-muted-foreground">Sessions Planned</p>
              <p className="mt-1 text-lg font-bold tabular-nums">{numberFormat.format(hpvTotals.planned)}</p>
            </div>
            <div className="rounded-lg bg-muted/60 p-2">
              <p className="text-xs text-muted-foreground">Sessions Held</p>
              <p className="mt-1 text-lg font-bold tabular-nums">{numberFormat.format(hpvTotals.held)}</p>
            </div>
            <div className="rounded-lg bg-muted/60 p-2">
              <p className="text-xs text-muted-foreground">HPV Vaccinated</p>
              <p className="mt-1 text-lg font-bold tabular-nums">{numberFormat.format(hpvTotals.vaccinated)}</p>
            </div>
          </div>

          {hpvError ? (
            <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              Unable to load HPV data: {hpvError}. Check that public/data/MelaHPV.csv exists and is deployed.
            </p>
          ) : hpvByUnit.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No HPV records match the selected Unit, Facility and Date filters.</p>
          ) : (
            <div className="space-y-4">
              {hpvByUnit.map((item, index) => {
                const maxVaccinated = hpvByUnit[0]?.vaccinated || 1
                const percentage = (item.vaccinated / maxVaccinated) * 100
                return (
                  <div key={item.name}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                      <span className="font-medium">{index + 1}. {item.name}</span>
                      <span className="font-bold tabular-nums">{numberFormat.format(item.vaccinated)}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-teal-600" style={{ width: `${percentage}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Sessions held: {numberFormat.format(item.held)} / {numberFormat.format(item.planned)} planned
                    </p>
                  </div>
                )
              })}
            </div>
          )}
          <p className="mt-4 text-xs text-muted-foreground">ranked by total HPV vaccinations</p>
        </CardContent>
      </Card>
      </div>
      <p className="text-xs text-muted-foreground"> Both datasets refresh every 5 minutes and when this tab becomes active. Total source records loaded: {numberFormat.format(data.length)}. No target-based achievement percentage is calculated because the source does not contain targets.</p>
    </div>
  )
}