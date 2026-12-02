import { useEffect, useMemo, useState } from "react"
import {
  ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from "recharts"
import {
  Wallet, TrendingUp, BadgeIndianRupee, AlertTriangle,
  Search, RefreshCw, Printer, Download,
} from "lucide-react"

import { PageHeader } from "@/components/shared/PageHeader"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

type BudgetRow = {
  budget: string
  location: string
  facilityType: string
  facility: string
  carryForward: number
  allocated: number
  utilized: number
  balance: number
  sourceUtilization: number
}

const CSV_PATH = `${import.meta.env.BASE_URL}data/BudgetUtilization.csv`
const numberFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 })
const currency = (value: number) => `₹${numberFormat.format(value)}`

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

function parseNumber(value: string | undefined): number {
  const raw = (value ?? "").trim().replace(/,/g, "").replace(/₹/g, "")
  if (!raw || raw.toLowerCase() === "null" || raw === "-") return 0
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : 0
}

function parseBudgetCsv(text: string): BudgetRow[] {
  const rows = parseCsv(text)
  if (rows.length < 2) return []
  const headers = rows[0].map(value => value.trim().replace(/^\uFEFF/, "").toLowerCase())
  const index = (name: string) => headers.indexOf(name.toLowerCase())
  const columns = {
    budget: index("Budget"),
    location: index("Location"),
    facilityType: index("Facility Type"),
    facility: index("Facility Name"),
    carryForward: index("Carry Forward Budget"),
    allocated: index("Allocated Budget"),
    utilized: index("Utilized Budget"),
    balance: index("Balance Budget"),
    sourceUtilization: index("% Utilized Budget"),
  }

  if (Object.values(columns).some(value => value < 0)) {
    throw new Error("CSV headers do not match the expected BudgetUtilization.csv columns.")
  }

  return rows.slice(1).map(values => ({
    budget: (values[columns.budget] ?? "").trim(),
    location: (values[columns.location] ?? "").trim(),
    facilityType: (values[columns.facilityType] ?? "").trim(),
    facility: (values[columns.facility] ?? "").trim(),
    carryForward: parseNumber(values[columns.carryForward]),
    allocated: parseNumber(values[columns.allocated]),
    utilized: parseNumber(values[columns.utilized]),
    balance: parseNumber(values[columns.balance]),
    sourceUtilization: parseNumber(values[columns.sourceUtilization]),
  })).filter(row => row.facility || row.budget || row.location || row.facilityType)
}

function Kpi({ label, value, icon: Icon, color, hint }: {
  label: string
  value: string
  icon: typeof Wallet
  color: string
  hint?: string
}) {
  return (
    <Card className="min-w-0">
      <CardContent className="flex min-h-[112px] items-center gap-3 p-4">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${color}20`, color }}>
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 truncate text-xl font-bold tabular-nums text-foreground">{value}</p>
          {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  )
}

export function BudgetUtilization() {
  const [data, setData] = useState<BudgetRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [budgetFilter, setBudgetFilter] = useState("all")
  const [locationFilter, setLocationFilter] = useState("all")
  const [facilityTypeFilter, setFacilityTypeFilter] = useState("all")
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const pageSize = 20

  const loadData = () => {
    setLoading(true)
    fetch(`${CSV_PATH}?v=${Date.now()}`, { cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error(`CSV request failed (${response.status})`)
        return response.text()
      })
      .then(text => {
        setData(parseBudgetCsv(text))
        setLoadError("")
      })
      .catch(error => setLoadError(error instanceof Error ? error.message : "Unable to load CSV data"))
      .finally(() => setLoading(false))
  }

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

  const budgets = useMemo(() => [...new Set(data.map(row => row.budget).filter(Boolean))].sort(), [data])
  const locations = useMemo(() => [...new Set(data.map(row => row.location).filter(Boolean))].sort(), [data])
  const facilityTypes = useMemo(() => [...new Set(data.map(row => row.facilityType).filter(Boolean))].sort(), [data])

  const filtered = useMemo(() => data.filter(row =>
    (budgetFilter === "all" || row.budget === budgetFilter) &&
    (locationFilter === "all" || row.location === locationFilter) &&
    (facilityTypeFilter === "all" || row.facilityType === facilityTypeFilter) &&
    (!query || `${row.facility} ${row.budget} ${row.location} ${row.facilityType}`.toLowerCase().includes(query.toLowerCase()))
  ), [data, budgetFilter, locationFilter, facilityTypeFilter, query])

  const totals = useMemo(() => filtered.reduce((sum, row) => ({
    carryForward: sum.carryForward + row.carryForward,
    allocated: sum.allocated + row.allocated,
    utilized: sum.utilized + row.utilized,
    balance: sum.balance + row.balance,
  }), { carryForward: 0, allocated: 0, utilized: 0, balance: 0 }), [filtered])

  const available = totals.carryForward + totals.allocated
  const utilization = available !== 0 ? (totals.utilized / available) * 100 : 0

  const budgetChart = useMemo(() => {
    const map = new Map<string, { available: number; utilized: number; balance: number }>()
    filtered.forEach(row => {
      const current = map.get(row.budget) ?? { available: 0, utilized: 0, balance: 0 }
      current.available += row.carryForward + row.allocated
      current.utilized += row.utilized
      current.balance += row.balance
      map.set(row.budget, current)
    })
    return [...map.entries()].map(([name, values]) => ({ name, ...values }))
      .sort((a, b) => b.utilized - a.utilized)
  }, [filtered])

  const facilityTypeChart = useMemo(() => {
    const map = new Map<string, { available: number; utilized: number; balance: number }>()
    filtered.forEach(row => {
      const current = map.get(row.facilityType) ?? { available: 0, utilized: 0, balance: 0 }
      current.available += row.carryForward + row.allocated
      current.utilized += row.utilized
      current.balance += row.balance
      map.set(row.facilityType, current)
    })
    return [...map.entries()].map(([name, values]) => ({ name, ...values }))
      .sort((a, b) => b.utilized - a.utilized)
  }, [filtered])

  const sortedRows = useMemo(() => [...filtered].sort((a, b) => b.utilized - a.utilized), [filtered])
  const pageCount = Math.max(1, Math.ceil(sortedRows.length / pageSize))
  const pageRows = sortedRows.slice((page - 1) * pageSize, page * pageSize)

  useEffect(() => { setPage(1) }, [budgetFilter, locationFilter, facilityTypeFilter, query])

  const exportCsv = () => {
    const header = ["Budget", "Location", "Facility Type", "Facility Name", "Carry Forward Budget", "Allocated Budget", "Utilized Budget", "Balance Budget", "% Utilized Budget", "Calculated Utilization %"]
    const lines = filtered.map(row => {
      const rowAvailable = row.carryForward + row.allocated
      const rowUtilization = rowAvailable !== 0 ? (row.utilized / rowAvailable) * 100 : 0
      return [row.budget, row.location, row.facilityType, row.facility, row.carryForward, row.allocated, row.utilized, row.balance, (row.sourceUtilization * 100).toFixed(2), rowUtilization.toFixed(2)]
        .map(value => `"${String(value).replace(/"/g, '""')}"`).join(",")
    })
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "BudgetUtilization_filtered.csv"
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5 budget-utilization-dashboard">
      <style>{`
        @page { size: A4 landscape; margin: 12mm; }
        @media print {
          body { background: #fff !important; color: #111 !important; }
          .budget-utilization-dashboard { color: #111 !important; }
          .budget-utilization-dashboard .no-print, header, aside { display: none !important; }
          main { padding: 0 !important; }
          .budget-utilization-dashboard [data-slot="card"] { break-inside: avoid; box-shadow: none !important; }
          .budget-utilization-dashboard .print-table-wrap { overflow: visible !important; }
          .budget-utilization-dashboard table { width: 100% !important; font-size: 7.5pt !important; }
          .budget-utilization-dashboard th, .budget-utilization-dashboard td { padding: 4px !important; }
          .budget-utilization-dashboard .recharts-responsive-container { min-width: 0 !important; }
        }
      `}</style>

      <PageHeader
        crumbs={[{ label: "Drugs & Supply Management" }, { label: "Budget Utilization" }]}
        title="Budget Utilization"
        description="Scheme-wise, category-wise and facility-wise view of carry forward, allocation, expenditure and balance."
        actions={<div className="no-print flex flex-wrap gap-2">
          <Button variant="outline" onClick={loadData} disabled={loading}><RefreshCw className="size-4" /> Refresh data</Button>
          <Button variant="outline" onClick={exportCsv} disabled={!filtered.length}><Download className="size-4" /> Export CSV</Button>
          <Button onClick={() => window.print()}><Printer className="size-4" /> Print PDF</Button>
        </div>}
      />

      {loading && <Card><CardContent className="p-5 text-sm text-muted-foreground">Loading BudgetUtilization.csv…</CardContent></Card>}
      {!loading && loadError && <Card><CardContent className="p-5 text-sm text-destructive">Unable to load {CSV_PATH}: {loadError}. Confirm that BudgetUtilization.csv is deployed in public/data.</CardContent></Card>}

      <div className="no-print rounded-xl border bg-card p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-semibold">Dashboard filters</h2>
          <Button variant="ghost" size="sm" onClick={() => { setBudgetFilter("all"); setLocationFilter("all"); setFacilityTypeFilter("all"); setQuery("") }}>Reset filters</Button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="text-sm"><span className="mb-1 block text-muted-foreground">Budget / Scheme</span>
            <select value={budgetFilter} onChange={event => setBudgetFilter(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3"><option value="all">All Budgets</option>{budgets.map(value => <option key={value} value={value}>{value}</option>)}</select>
          </label>
          <label className="text-sm"><span className="mb-1 block text-muted-foreground">Location</span>
            <select value={locationFilter} onChange={event => setLocationFilter(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3"><option value="all">All Locations</option>{locations.map(value => <option key={value} value={value}>{value}</option>)}</select>
          </label>
          <label className="text-sm"><span className="mb-1 block text-muted-foreground">Facility Type</span>
            <select value={facilityTypeFilter} onChange={event => setFacilityTypeFilter(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3"><option value="all">All Facility Types</option>{facilityTypes.map(value => <option key={value} value={value}>{value}</option>)}</select>
          </label>
          <label className="text-sm"><span className="mb-1 block text-muted-foreground">Search facility</span>
            <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search facility, budget or location…" className="h-10 w-full rounded-md border bg-background pl-9 pr-3" /></div>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Total Available Budget" value={currency(available)} icon={Wallet} color="#2563eb" hint="Carry Forward + Allocated" />
        <Kpi label="Total Utilized Budget" value={currency(totals.utilized)} icon={BadgeIndianRupee} color="#0d9488" hint="Reported expenditure" />
        <Kpi label="Remaining Balance" value={currency(totals.balance)} icon={TrendingUp} color="#9333ea" hint="Sum of CSV balance values" />
        <Kpi label="Overall Utilization" value={`${utilization.toFixed(2)}%`} icon={AlertTriangle} color="#d97706" hint="Utilized ÷ Available × 100" />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Budget-wise utilization</CardTitle></CardHeader>
          <CardContent><div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={budgetChart} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={value => `₹${(Number(value) / 100000).toFixed(0)}L`} />
                <Tooltip formatter={value => currency(Number(value ?? 0))} />
                <Legend />
                <Bar dataKey="utilized" name="Utilized" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="balance" name="Balance (CSV)" fill="#0d9488" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div></CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Facility type-wise expenditure</CardTitle></CardHeader>
          <CardContent><div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={facilityTypeChart} layout="vertical" margin={{ top: 4, right: 20, left: 18, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={value => `₹${(Number(value) / 100000).toFixed(0)}L`} />
                <YAxis type="category" dataKey="name" width={55} tick={{ fontSize: 11 }} />
                <Tooltip formatter={value => currency(Number(value ?? 0))} />
                <Bar dataKey="utilized" name="Utilized Budget" fill="#0d9488" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div></CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Facility-wise Budget Utilization</CardTitle>
          <p className="text-xs text-muted-foreground">{numberFormat.format(filtered.length)} records · Sorted by utilized budget, highest first</p>
        </CardHeader>
        <CardContent className="pb-5">
          <div className="print-table-wrap overflow-x-auto">
            <table className="w-full min-w-[1450px] text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-3 py-3">#</th><th className="px-3 py-3">Budget</th><th className="px-3 py-3">Location</th><th className="px-3 py-3">Facility Type</th><th className="px-3 py-3">Facility Name</th>
                <th className="px-3 py-3 text-right">Carry Forward</th><th className="px-3 py-3 text-right">Allocated</th><th className="px-3 py-3 text-right">Available</th>
                <th className="px-3 py-3 text-right">Utilized</th><th className="px-3 py-3 text-right">Balance</th><th className="px-3 py-3 text-right">CSV Utilized %</th><th className="px-3 py-3 text-right">Calculated %</th>
              </tr></thead>
              <tbody>
                {pageRows.map((row, index) => {
                  const rowAvailable = row.carryForward + row.allocated
                  const rowUtilization = rowAvailable !== 0 ? (row.utilized / rowAvailable) * 100 : 0
                  return <tr key={`${row.budget}-${row.facility}-${(page - 1) * pageSize + index}`} className="border-b last:border-0">
                    <td className="px-3 py-2 text-muted-foreground">{(page - 1) * pageSize + index + 1}</td>
                    <td className="px-3 py-2">{row.budget}</td><td className="px-3 py-2">{row.location}</td><td className="px-3 py-2">{row.facilityType}</td><td className="px-3 py-2 font-medium">{row.facility}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{numberFormat.format(row.carryForward)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{numberFormat.format(row.allocated)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{numberFormat.format(rowAvailable)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{numberFormat.format(row.utilized)}</td>
                    <td className={`px-3 py-2 text-right tabular-nums ${row.balance < 0 ? "font-semibold text-red-600" : ""}`}>{numberFormat.format(row.balance)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{(row.sourceUtilization * 100).toFixed(2)}%</td>
                    <td className="px-3 py-2 text-right tabular-nums">{rowUtilization.toFixed(2)}%</td>
                  </tr>
                })}
              </tbody>
              <tfoot><tr className="border-t-2 font-bold">
                <td className="px-3 py-3" colSpan={5}>Total</td>
                <td className="px-3 py-3 text-right">{numberFormat.format(totals.carryForward)}</td>
                <td className="px-3 py-3 text-right">{numberFormat.format(totals.allocated)}</td>
                <td className="px-3 py-3 text-right">{numberFormat.format(available)}</td>
                <td className="px-3 py-3 text-right">{numberFormat.format(totals.utilized)}</td>
                <td className="px-3 py-3 text-right">{numberFormat.format(totals.balance)}</td>
                <td className="px-3 py-3 text-right">—</td>
                <td className="px-3 py-3 text-right">{utilization.toFixed(2)}%</td>
              </tr></tfoot>
            </table>
          </div>
          <div className="no-print mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">Showing {filtered.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, sortedRows.length)} of {numberFormat.format(sortedRows.length)} records</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</Button>
              <span className="tabular-nums text-muted-foreground">Page {page} of {pageCount}</span>
              <Button size="sm" variant="outline" disabled={page >= pageCount} onClick={() => setPage(value => value + 1)}>Next</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {!loading && !loadError && filtered.length === 0 && <Card><CardContent className="p-5 text-center text-sm text-muted-foreground">No records match the selected filters.</CardContent></Card>}
      <p className="text-xs text-muted-foreground">Source: public/data/BudgetUtilization.csv · {numberFormat.format(filtered.length)} source records in current selection · Auto-refresh every 60 seconds. Calculated utilization = Utilized Budget ÷ (Carry Forward Budget + Allocated Budget) × 100. The CSV-reported percentage is retained separately in the table and export.</p>
    </div>
  )
}
