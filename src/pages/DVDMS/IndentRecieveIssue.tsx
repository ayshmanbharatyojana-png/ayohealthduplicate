import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react"
import {
  ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from "recharts"
import {
  Building2, MapPin, ClipboardList, PackageCheck,
  RefreshCw, Printer, Download, CalendarClock,
} from "lucide-react"

import { PageHeader } from "@/components/shared/PageHeader"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

type IndentIssueRow = {
  location: string
  facilityType: string
  facilityName: string
  lastIndentDate: string
  lastReceiveDate: string
  lastIssueDate: string
}

const CSV_PATH = `${import.meta.env.BASE_URL}data/IndentRecieveIssue.csv`
const numberFormat = new Intl.NumberFormat("en-IN")
const PINK = "#fce7f3"
const LIGHT_YELLOW = "#fef9c3"

function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth() + months, date.getDate())
  // Clamp month-end dates (e.g. 31 Jan + 1 month -> last day of Feb).
  if (result.getDate() !== date.getDate()) result.setDate(0)
  return result
}

function indentIsOverdue(row: IndentIssueRow, today: Date): boolean {
  const indent = parseDate(row.lastIndentDate)
  if (!indent) return false
  const type = row.facilityType.toUpperCase().replace(/\s+/g, " ").trim()
  if (["DH", "SH", "DHQ", "DISTRICT HOSPITAL", "SUB-DISTRICT HOSPITAL"].includes(type)) {
    return today.getTime() - indent.getTime() > 15 * 24 * 60 * 60 * 1000
  }
  const months = type === "CHC" ? 1
    : ["PHC", "UPHC"].includes(type) ? 2
    : ["UHWC", "HWC"].includes(type) ? 3
    : 0
  return months > 0 && today > addMonths(indent, months)
}

function dateCellStyle(row: IndentIssueRow, field: "indent" | "receive" | "issue", today: Date): CSSProperties {
  const indent = parseDate(row.lastIndentDate)
  if (field === "indent" && indentIsOverdue(row, today)) return { backgroundColor: PINK }
  if (field === "receive") {
    const receive = parseDate(row.lastReceiveDate)
    if (receive && indent) {
      if (receive < indent) return { backgroundColor: LIGHT_YELLOW }
      if ((receive.getTime() - indent.getTime()) > 7 * 24 * 60 * 60 * 1000) return { backgroundColor: PINK }
    }
  }
  if (field === "issue") {
    const issue = parseDate(row.lastIssueDate)
    if (issue && (issue.getMonth() !== today.getMonth() || issue.getFullYear() !== today.getFullYear())) return { backgroundColor: PINK }
  }
  return {}
}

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

function parseDate(value: string): Date | null {
  const raw = value.trim()
  if (!raw) return null

  // Handles source values such as 19-Sep-26 and ISO-style dates.
  const match = raw.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/)
  if (match) {
    const yearValue = Number(match[3])
    const year = match[3].length === 2 ? 2000 + yearValue : yearValue
    const parsed = new Date(`${match[2]} ${Number(match[1])}, ${year}`)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  const parsed = new Date(raw)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function displayDate(value: string): string {
  const date = parseDate(value)
  return date
    ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(date)
    : "—"
}

function parseIndentCsv(text: string): IndentIssueRow[] {
  const rows = parseCsv(text)
  if (rows.length < 2) return []

  const headers = rows[0].map(value => value.trim().replace(/^\uFEFF/, "").toLowerCase())
  const index = (name: string) => headers.indexOf(name.toLowerCase())
  const columns = {
    location: index("Location"),
    facilityType: index("Facility Type"),
    facilityName: index("Facility Name"),
    lastIndentDate: index("Last Indent Date"),
    lastReceiveDate: index("Last Receive Date"),
    lastIssueDate: index("Date of last issue"),
  }

  if (Object.values(columns).some(value => value < 0)) {
    throw new Error("CSV headers do not match the expected IndentRecieveIssue.csv columns.")
  }

  return rows.slice(1).map(values => ({
    location: (values[columns.location] ?? "").trim(),
    facilityType: (values[columns.facilityType] ?? "").trim(),
    facilityName: (values[columns.facilityName] ?? "").trim(),
    lastIndentDate: (values[columns.lastIndentDate] ?? "").trim(),
    lastReceiveDate: (values[columns.lastReceiveDate] ?? "").trim(),
    lastIssueDate: (values[columns.lastIssueDate] ?? "").trim(),
  })).filter(row => row.facilityName || row.location || row.facilityType)
}

function Kpi({ label, value, icon: Icon, color, hint }: {
  label: string
  value: string
  icon: typeof Building2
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

export function IndentRecieveIssue() {
  const [data, setData] = useState<IndentIssueRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [locationFilter, setLocationFilter] = useState("all")
  const [facilityTypeFilter, setFacilityTypeFilter] = useState("all")
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [page, setPage] = useState(1)
  const pageSize = 20

  const loadData = useCallback(() => {
    setLoading(true)
    fetch(`${CSV_PATH}?v=${Date.now()}`, { cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error(`CSV request failed (${response.status})`)
        return response.text()
      })
      .then(text => {
        setData(parseIndentCsv(text))
        setLoadError("")
        setLastUpdated(new Date())
      })
      .catch(error => setLoadError(error instanceof Error ? error.message : "Unable to load CSV data"))
      .finally(() => setLoading(false))
  }, [])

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
  }, [loadData])

  const locations = useMemo(() => [...new Set(data.map(row => row.location).filter(Boolean))].sort(), [data])
  const facilityTypes = useMemo(() => [...new Set(data.map(row => row.facilityType).filter(Boolean))].sort(), [data])

  const filtered = useMemo(() => data.filter(row =>
    (locationFilter === "all" || row.location === locationFilter) &&
    (facilityTypeFilter === "all" || row.facilityType === facilityTypeFilter)
  ), [data, locationFilter, facilityTypeFilter])

  const totals = useMemo(() => {
    const today = new Date()
    const receivedWithinSevenDays = (row: IndentIssueRow) => {
      const indent = parseDate(row.lastIndentDate)
      const receive = parseDate(row.lastReceiveDate)
      if (!indent || !receive) return false
      const days = (receive.getTime() - indent.getTime()) / (24 * 60 * 60 * 1000)
      return days >= 0 && days <= 7
    }
    const issuedWithinMonth = (row: IndentIssueRow) => {
      const issue = parseDate(row.lastIssueDate)
      return Boolean(issue && issue.getMonth() === today.getMonth() && issue.getFullYear() === today.getFullYear())
    }
    return {
      facilities: filtered.length,
      indentWithinTimeline: filtered.filter(row => {
        const type = row.facilityType.toUpperCase().replace(/\s+/g, " ").trim()
        const supported = ["DH", "SH", "DHQ", "DISTRICT HOSPITAL", "SUB-DISTRICT HOSPITAL", "CHC", "PHC", "UPHC", "UHWC", "HWC"].includes(type)
        return supported && Boolean(parseDate(row.lastIndentDate)) && !indentIsOverdue(row, today)
      }).length,
      receiveWithinSevenDays: filtered.filter(receivedWithinSevenDays).length,
      issueWithinMonth: filtered.filter(issuedWithinMonth).length,
    }
  }, [filtered])

  const locationChart = useMemo(() => {
    const map = new Map<string, number>()
    filtered.forEach(row => map.set(row.location || "Not specified", (map.get(row.location || "Not specified") ?? 0) + 1))
    return [...map.entries()].map(([name, facilities]) => ({ name, facilities })).sort((a, b) => b.facilities - a.facilities)
  }, [filtered])

  const typeChart = useMemo(() => {
    const map = new Map<string, number>()
    filtered.forEach(row => map.set(row.facilityType || "Not specified", (map.get(row.facilityType || "Not specified") ?? 0) + 1))
    return [...map.entries()].map(([name, facilities]) => ({ name, facilities })).sort((a, b) => b.facilities - a.facilities)
  }, [filtered])

  const sortedRows = useMemo(() => [...filtered].sort((a, b) =>
    a.location.localeCompare(b.location) || a.facilityName.localeCompare(b.facilityName)
  ), [filtered])
  const pageCount = Math.max(1, Math.ceil(sortedRows.length / pageSize))
  const pageRows = sortedRows.slice((page - 1) * pageSize, page * pageSize)

  useEffect(() => { setPage(1) }, [locationFilter, facilityTypeFilter])

  const exportCsv = () => {
    const header = ["Location", "Facility Type", "Facility Name", "Last Indent Date", "Last Receive Date", "Date of last issue"]
    const lines = filtered.map(row => [
      row.location, row.facilityType, row.facilityName,
      row.lastIndentDate, row.lastReceiveDate, row.lastIssueDate,
    ].map(value => `"${String(value).replace(/"/g, '""')}"`).join(","))
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "IndentRecieveIssue_filtered.csv"
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5 indent-receive-issue-dashboard">
      <style>{`
        @page { size: A4 landscape; margin: 12mm; }
        @media print {
          body { background: #fff !important; color: #111 !important; }
          .indent-receive-issue-dashboard { color: #111 !important; }
          .indent-receive-issue-dashboard .no-print, header, aside { display: none !important; }
          main { padding: 0 !important; }
          .indent-receive-issue-dashboard [data-slot="card"] { break-inside: avoid; box-shadow: none !important; }
          .indent-receive-issue-dashboard .print-table-wrap { overflow: visible !important; }
          .indent-receive-issue-dashboard table { width: 100% !important; font-size: 8pt !important; }
          .indent-receive-issue-dashboard th, .indent-receive-issue-dashboard td { padding: 4px !important; }
          .indent-receive-issue-dashboard .recharts-responsive-container { min-width: 0 !important; }
        }
      `}</style>

      <PageHeader
        crumbs={[{ label: "Drugs & Supply Management" }, { label: "Indent Receive & Issue" }]}
        title="Indent Receive & Issue Dashboard"
        description="Facility-wise monitoring of latest indent, receipt and issue dates."
        actions={<div className="no-print flex flex-wrap gap-2">
          <Button variant="outline" onClick={loadData} disabled={loading}><RefreshCw className="size-4" /> Refresh data</Button>
          <Button variant="outline" onClick={exportCsv} disabled={!filtered.length}><Download className="size-4" /> Export CSV</Button>
          <Button onClick={() => window.print()}><Printer className="size-4" /> Print PDF</Button>
        </div>}
      />

      {loading && <Card><CardContent className="p-5 text-sm text-muted-foreground">Loading IndentRecieveIssue.csv…</CardContent></Card>}
      {!loading && loadError && <Card><CardContent className="p-5 text-sm text-destructive">Unable to load {CSV_PATH}: {loadError}. Confirm that IndentRecieveIssue.csv is deployed in public/data.</CardContent></Card>}

      <div className="no-print rounded-xl border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Dashboard filters</h2>
          <Button variant="ghost" size="sm" onClick={() => { setLocationFilter("all"); setFacilityTypeFilter("all") }}>Reset filters</Button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-sm"><span className="mb-1 block text-muted-foreground">Location / Block</span>
            <select value={locationFilter} onChange={event => setLocationFilter(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3">
              <option value="all">All Locations</option>{locations.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="text-sm"><span className="mb-1 block text-muted-foreground">Facility Type</span>
            <select value={facilityTypeFilter} onChange={event => setFacilityTypeFilter(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3">
              <option value="all">All Facility Types</option>{facilityTypes.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Total Facilities" value={numberFormat.format(totals.facilities)} icon={Building2} color="#2563eb" hint="Facilities in current selection" />
        <Kpi label="Facility Indenting Within Timeline" value={numberFormat.format(totals.indentWithinTimeline)} icon={ClipboardList} color="#0d9488" hint="Latest indent is within the facility-type timeline" />
        <Kpi label="Facility Received Within 7 Days" value={numberFormat.format(totals.receiveWithinSevenDays)} icon={PackageCheck} color="#9333ea" hint="Receipt is 0–7 days after indent" />
        <Kpi label="Facility Issued Within a Month" value={numberFormat.format(totals.issueWithinMonth)} icon={CalendarClock} color="#d97706" hint="Issue date falls in the current month" />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Location-wise facility count</CardTitle></CardHeader>
          <CardContent><div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={locationChart} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                <Tooltip formatter={value => numberFormat.format(Number(value ?? 0))} />
                <Legend />
                <Bar dataKey="facilities" name="Facilities" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div></CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Facility type-wise count</CardTitle></CardHeader>
          <CardContent><div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={typeChart} layout="vertical" margin={{ top: 4, right: 20, left: 18, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="name" width={65} tick={{ fontSize: 11 }} />
                <Tooltip formatter={value => numberFormat.format(Number(value ?? 0))} />
                <Bar dataKey="facilities" name="Facilities" fill="#0d9488" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div></CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Facility-wise Indent, Receive & Issue Report</CardTitle>
          <p className="text-xs text-muted-foreground">{numberFormat.format(filtered.length)} facilities · Sorted by location and facility name</p>
        </CardHeader>
        <CardContent className="pb-5">
          <div className="mb-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2"><span className="size-3 rounded-sm border" style={{ backgroundColor: PINK }} /> Pink: overdue indent / delayed receipt / issue date not in current month</span>
            <span className="inline-flex items-center gap-2"><span className="size-3 rounded-sm border" style={{ backgroundColor: LIGHT_YELLOW }} /> Light yellow: receipt date before indent date</span>
          </div>
          <div className="print-table-wrap overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-3 py-3">#</th>
                <th className="px-3 py-3">Location</th>
                <th className="px-3 py-3">Facility Type</th>
                <th className="px-3 py-3">Facility Name</th>
                <th className="px-3 py-3">Last Indent Date</th>
                <th className="px-3 py-3">Last Receive Date</th>
                <th className="px-3 py-3">Date of Last Issue</th>
              </tr></thead>
              <tbody>
                {pageRows.map((row, index) => (
                  <tr key={`${row.location}-${row.facilityName}-${(page - 1) * pageSize + index}`} className="border-b last:border-0">
                    <td className="px-3 py-2 text-muted-foreground">{(page - 1) * pageSize + index + 1}</td>
                    <td className="px-3 py-2"><span className="inline-flex items-center gap-1"><MapPin className="size-3 text-muted-foreground" />{row.location || "—"}</span></td>
                    <td className="px-3 py-2">{row.facilityType || "—"}</td>
                    <td className="px-3 py-2 font-medium">{row.facilityName || "—"}</td>
                    <td className="px-3 py-2 tabular-nums" style={dateCellStyle(row, "indent", new Date())}>{displayDate(row.lastIndentDate)}</td>
                    <td className="px-3 py-2 tabular-nums" style={dateCellStyle(row, "receive", new Date())}>{displayDate(row.lastReceiveDate)}</td>
                    <td className="px-3 py-2 tabular-nums" style={dateCellStyle(row, "issue", new Date())}>{displayDate(row.lastIssueDate)}</td>
                  </tr>
                ))}
                {pageRows.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">No facilities match the selected filters.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="no-print mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">Showing {filtered.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, sortedRows.length)} of {numberFormat.format(sortedRows.length)} facilities</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</Button>
              <span className="tabular-nums text-muted-foreground">Page {page} of {pageCount}</span>
              <Button size="sm" variant="outline" disabled={page >= pageCount} onClick={() => setPage(value => value + 1)}>Next</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p>Source: public/data/IndentRecieveIssue.csv · Auto-refresh every 60 seconds when the dashboard is open.</p>
        <p>{lastUpdated ? `Last refreshed: ${lastUpdated.toLocaleTimeString("en-IN")}` : "Waiting for first data refresh"}</p>
      </div>
    </div>
  )
}
