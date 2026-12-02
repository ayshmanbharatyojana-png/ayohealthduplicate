import { useCallback, useEffect, useMemo, useState } from "react"
import type { ReactNode } from "react"
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  PieChart, Pie, Cell, LabelList,
} from "recharts"
import {
  Wallet, TrendingUp, BadgeIndianRupee, Building2, Pill, ClipboardList,
  PackageCheck, CalendarClock, RefreshCw, Activity,
} from "lucide-react"

import { PageHeader } from "@/components/shared/PageHeader"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

type BudgetRow = {
  budget: string; location: string; facilityType: string; facility: string
  carryForward: number; allocated: number; utilized: number; balance: number
  sourceUtilization: number
}
type EdlRow = {
  location: string; facility: string; facilityType: string
  edl: number; stock: number; availability: number
}
type IndentRow = {
  location: string; facilityType: string; facilityName: string
  lastIndentDate: string; lastReceiveDate: string; lastIssueDate: string
}

const DATA_BASE = `${import.meta.env.BASE_URL}data/`
const FILES = {
  budget: `${DATA_BASE}BudgetUtilization.csv`,
  edl: `${DATA_BASE}FacilityEdl.csv`,
  indent: `${DATA_BASE}IndentRecieveIssue.csv`,
}
const REFRESH_MS = 60_000
const COLORS = ["#2563eb", "#0d9488", "#9333ea", "#d97706", "#dc5b70", "#64748b", "#0891b2"]
const fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 })
const money = (value: number) => `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value)}`

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = "", quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i += 1 }
      else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ",") { row.push(field); field = "" }
    else if (char === "\n") {
      row.push(field.replace(/\r$/, ""))
      if (row.some(value => value.trim())) rows.push(row)
      row = []; field = ""
    } else field += char
  }
  row.push(field.replace(/\r$/, ""))
  if (row.some(value => value.trim())) rows.push(row)
  return rows
}
function headerMap(rows: string[][]) {
  const headers = (rows[0] ?? []).map(value => value.trim().replace(/^\uFEFF/, "").toLowerCase())
  return (name: string) => headers.indexOf(name.toLowerCase())
}
function requiredColumns(index: (name: string) => number, names: string[], file: string) {
  if (names.some(name => index(name) < 0)) throw new Error(`${file}: required columns missing (${names.join(", ")}).`)
}
function num(value: string | undefined) {
  const raw = (value ?? "").trim().replace(/,/g, "").replace(/[₹%]/g, "")
  const parsed = Number(raw)
  return raw && Number.isFinite(parsed) ? parsed : 0
}
function parseBudget(text: string): BudgetRow[] {
  const rows = parseCsv(text); if (rows.length < 2) return []
  const i = headerMap(rows)
  const names = ["Budget", "Location", "Facility Type", "Facility Name", "Carry Forward Budget", "Allocated Budget", "Utilized Budget", "Balance Budget", "% Utilized Budget"]
  requiredColumns(i, names, "BudgetUtilization.csv")
  return rows.slice(1).map(r => ({
    budget: r[i("Budget")] ?? "", location: r[i("Location")] ?? "",
    facilityType: r[i("Facility Type")] ?? "", facility: r[i("Facility Name")] ?? "",
    carryForward: num(r[i("Carry Forward Budget")]), allocated: num(r[i("Allocated Budget")]),
    utilized: num(r[i("Utilized Budget")]), balance: num(r[i("Balance Budget")]),
    sourceUtilization: num(r[i("% Utilized Budget")]),
  })).filter(r => r.facility || r.budget || r.location || r.facilityType)
}
function parseEdl(text: string): EdlRow[] {
  const rows = parseCsv(text); if (rows.length < 2) return []
  const i = headerMap(rows)
  const names = ["Location", "Facility Name", "Facility Type", "Number of EDL", "Active Stock Count", "% Availability"]
  requiredColumns(i, names, "FacilityEdl.csv")
  return rows.slice(1).map(r => ({
    location: r[i("Location")] ?? "", facility: r[i("Facility Name")] ?? "",
    facilityType: r[i("Facility Type")] ?? "", edl: num(r[i("Number of EDL")]),
    stock: num(r[i("Active Stock Count")]), availability: num(r[i("% Availability")]),
  })).filter(r => r.facility)
}
function parseIndent(text: string): IndentRow[] {
  const rows = parseCsv(text); if (rows.length < 2) return []
  const i = headerMap(rows)
  const names = ["Location", "Facility Type", "Facility Name", "Last Indent Date", "Last Receive Date", "Date of last issue"]
  requiredColumns(i, names, "IndentRecieveIssue.csv")
  return rows.slice(1).map(r => ({
    location: r[i("Location")] ?? "", facilityType: r[i("Facility Type")] ?? "",
    facilityName: r[i("Facility Name")] ?? "", lastIndentDate: r[i("Last Indent Date")] ?? "",
    lastReceiveDate: r[i("Last Receive Date")] ?? "", lastIssueDate: r[i("Date of last issue")] ?? "",
  })).filter(r => r.facilityName || r.location || r.facilityType)
}
function parseDate(value: string): Date | null {
  const raw = value.trim()
  if (!raw) return null
  const match = raw.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/)
  if (match) {
    const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3])
    const parsed = new Date(`${match[2]} ${Number(match[1])}, ${year}`)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  const parsed = new Date(raw)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}
function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth() + months, date.getDate())
  if (result.getDate() !== date.getDate()) result.setDate(0)
  return result
}
function isIndentWithinTimeline(row: IndentRow, today: Date): boolean | null {
  const type = row.facilityType.trim().toUpperCase()
  const indentDate = parseDate(row.lastIndentDate)
  const limits: Record<string, { days?: number; months?: number }> = {
    DH: { days: 15 }, SH: { days: 15 }, CHC: { months: 1 },
    PHC: { months: 2 }, UPHC: { months: 2 }, UHWC: { months: 3 }, HWC: { months: 3 },
  }
  const limit = limits[type]
  // MC and any unlisted facility type have no user-defined timeline.
  if (!limit || !indentDate) return null
  const cutoff = limit.days
    ? new Date(today.getFullYear(), today.getMonth(), today.getDate() - limit.days)
    : addMonths(today, -(limit.months ?? 0))
  return indentDate >= cutoff && indentDate <= today
}
function isReceivedWithinSevenDays(row: IndentRow): boolean {
  const indentDate = parseDate(row.lastIndentDate)
  const receiveDate = parseDate(row.lastReceiveDate)
  if (!indentDate || !receiveDate) return false
  const days = Math.round((receiveDate.getTime() - indentDate.getTime()) / 86400000)
  return days >= 0 && days <= 7
}
function isIssuedInUploadMonth(row: IndentRow, uploadDate: Date): boolean {
  const issueDate = parseDate(row.lastIssueDate)
  return Boolean(issueDate && issueDate.getFullYear() === uploadDate.getFullYear()
    && issueDate.getMonth() === uploadDate.getMonth())
}
function Kpi({ label, value, icon: Icon, color, hint }: {
  label: string; value: string; icon: typeof Wallet; color: string; hint?: string
}) {
  return <Card className="min-w-0">
    <CardContent className="flex min-h-[106px] items-center gap-3 p-4">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${color}20`, color }}><Icon className="size-5" /></div>
      <div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 truncate text-xl font-bold tabular-nums">{value}</p>{hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}</div>
    </CardContent>
  </Card>
}
function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent><div className="h-[290px] w-full">{children}</div></CardContent></Card>
}

export function DvdmsDashboard() {
  const [budget, setBudget] = useState<BudgetRow[]>([])
  const [edl, setEdl] = useState<EdlRow[]>([])
  const [indent, setIndent] = useState<IndentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [errors, setErrors] = useState<string[]>([])
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  const loadData = useCallback(async () => {
    const results = await Promise.allSettled(
      Object.values(FILES).map(async path => {
        const response = await fetch(`${path}?v=${Date.now()}`, { cache: "no-store" })
        if (!response.ok) throw new Error(`${path.split("/").pop()} returned HTTP ${response.status}`)
        return response.text()
      })
    )
    const nextErrors: string[] = []
    const texts: (string | null)[] = results.map((result, index) => {
      if (result.status === "fulfilled") return result.value
      nextErrors.push(result.reason instanceof Error ? result.reason.message : `Unable to load ${Object.values(FILES)[index]}`)
      return null
    })
    try {
      if (texts[0] !== null) setBudget(parseBudget(texts[0]))
      else nextErrors.push("Budget charts are waiting for BudgetUtilization.csv.")
    } catch (error) { nextErrors.push(error instanceof Error ? error.message : "Budget CSV parsing failed.") }
    try {
      if (texts[1] !== null) setEdl(parseEdl(texts[1]))
      else nextErrors.push("EDL charts are waiting for FacilityEdl.csv.")
    } catch (error) { nextErrors.push(error instanceof Error ? error.message : "Facility EDL CSV parsing failed.") }
    try {
      if (texts[2] !== null) setIndent(parseIndent(texts[2]))
      else nextErrors.push("Indent charts are waiting for IndentRecieveIssue.csv.")
    } catch (error) { nextErrors.push(error instanceof Error ? error.message : "Indent CSV parsing failed.") }
    setErrors(nextErrors)
    setLastUpdated(new Date())
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadData()
    const refresh = () => { if (document.visibilityState === "visible") void loadData() }
    const timer = window.setInterval(refresh, REFRESH_MS)
    window.addEventListener("focus", refresh)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener("focus", refresh)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [loadData])

  const budgetTotals = useMemo(() => budget.reduce((s, r) => ({
    carry: s.carry + r.carryForward, allocated: s.allocated + r.allocated,
    utilized: s.utilized + r.utilized, balance: s.balance + r.balance,
  }), { carry: 0, allocated: 0, utilized: 0, balance: 0 }), [budget])
  const available = budgetTotals.carry + budgetTotals.allocated
  const budgetUtilization = available ? budgetTotals.utilized / available * 100 : 0

  const budgetByScheme = useMemo(() => {
    const map = new Map<string, { name: string; utilized: number; balance: number }>()
    budget.forEach(r => {
      const key = r.budget || "Not specified"
      const v = map.get(key) ?? { name: key, utilized: 0, balance: 0 }
      v.utilized += r.utilized; v.balance += r.balance; map.set(key, v)
    })
    return [...map.values()].sort((a, b) => b.utilized - a.utilized)
  }, [budget])
  const budgetByType = useMemo(() => {
    const map = new Map<string, number>()
    budget.forEach(r => map.set(r.facilityType || "Not specified", (map.get(r.facilityType || "Not specified") ?? 0) + r.utilized))
    return [...map].map(([name, utilized]) => ({ name, utilized })).sort((a, b) => b.utilized - a.utilized)
  }, [budget])

  const edlAverage = edl.length ? edl.reduce((s, r) => s + r.availability, 0) / edl.length : 0
  const edlByLocation = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>()
    edl.forEach(r => {
      const key = r.location || "Not specified"
      const v = map.get(key) ?? { total: 0, count: 0 }
      v.total += r.availability; v.count += 1; map.set(key, v)
    })
    return [...map].map(([name, v]) => ({ name, availability: v.total / v.count }))
      .sort((a, b) => b.availability - a.availability)
  }, [edl])
  const edlByType = useMemo(() => {
    const map = new Map<string, number>()
    edl.forEach(r => map.set(r.facilityType || "Not specified", (map.get(r.facilityType || "Not specified") ?? 0) + 1))
    return [...map].map(([name, facilities]) => ({ name, facilities }))
  }, [edl])

  // Criteria are evaluated against the current CSV upload/view date.
  // DH/SH: 15 days; CHC: 1 month; PHC/UPHC: 2 months; UHWC/HWC: 3 months.
  // MC is intentionally excluded because no timeline was defined for it.
  const uploadDate = new Date()
  const indentTimelineEligible = indent.filter(r =>
    ["DH", "SH", "CHC", "PHC", "UPHC", "UHWC", "HWC"].includes(r.facilityType.trim().toUpperCase())
      && Boolean(parseDate(r.lastIndentDate))
  )
  const indentWithinTimeline = indent.filter(r => isIndentWithinTimeline(r, uploadDate) === true).length
  const receivedWithinSevenDays = indent.filter(isReceivedWithinSevenDays).length
  const issuedWithinMonth = indent.filter(r => isIssuedInUploadMonth(r, uploadDate)).length

  const indentByLocation = useMemo(() => {
    const map = new Map<string, number>()
    indent.forEach(r => map.set(r.location || "Not specified", (map.get(r.location || "Not specified") ?? 0) + 1))
    return [...map].map(([name, facilities]) => ({ name, facilities })).sort((a, b) => b.facilities - a.facilities)
  }, [indent])
  const indentByType = useMemo(() => {
    const map = new Map<string, number>()
    indent.forEach(r => map.set(r.facilityType || "Not specified", (map.get(r.facilityType || "Not specified") ?? 0) + 1))
    return [...map].map(([name, facilities]) => ({ name, facilities })).sort((a, b) => b.facilities - a.facilities)
  }, [indent])

  return (
    <div className="space-y-6 dvdms-dashboard">
      <PageHeader
        crumbs={[{ label: "Drugs & Supply Management" }, { label: "DVDMS Dashboard" }]}
        title="DVDMS Dashboard"
        description="Key performance indicators and graphical monitoring of budget, facility EDL and indent, receipt and issue activity."
        actions={<Button variant="outline" onClick={() => void loadData()} disabled={loading}><RefreshCw className="size-4" /> Refresh data</Button>}
      />

      {errors.length > 0 && <Card><CardContent className="space-y-1 p-4 text-sm text-amber-700">
        <p className="font-semibold">Some source data could not be loaded.</p>
        {errors.map((message, index) => <p key={index}>{message}</p>)}
        <p className="text-xs text-muted-foreground">Check that all three CSV files are in public/data/ and that their headers match the source dashboard files.</p>
      </CardContent></Card>}

      {loading && <p className="text-sm text-muted-foreground">Loading DVDMS CSV data…</p>}

      <section className="space-y-3">
        <div><h2 className="text-lg font-semibold">Budget Utilization – Key Points</h2><p className="text-xs text-muted-foreground">Source: BudgetUtilization.csv</p></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label="Total Available Budget" value={money(available)} icon={Wallet} color="#2563eb" hint="Carry forward + allocated" />
          <Kpi label="Total Utilized Budget" value={money(budgetTotals.utilized)} icon={BadgeIndianRupee} color="#0d9488" />
          <Kpi label="Remaining Balance" value={money(budgetTotals.balance)} icon={TrendingUp} color="#9333ea" hint="CSV balance total" />
          <Kpi label="Overall Utilization" value={`${budgetUtilization.toFixed(1)}%`} icon={Activity} color="#d97706" />
        </div>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <ChartCard title="Budget / Scheme – Utilized vs Balance">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={budgetByScheme} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={v => `₹${(Number(v) / 100000).toFixed(0)}L`} />
                <Tooltip formatter={v => money(Number(v ?? 0))} /><Legend />
                <Bar dataKey="utilized" name="Utilized" fill="#2563eb" radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="utilized" position="insideTop" formatter={(value) => fmt.format(Number(value ?? 0))} fill="#ffffff" fontSize={10} />
                </Bar>
                <Bar dataKey="balance" name="Balance" fill="#0d9488" radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="balance" position="insideTop" formatter={(value) => fmt.format(Number(value ?? 0))} fill="#ffffff" fontSize={10} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <ChartCard title="Facility Type-wise Expenditure">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={budgetByType} layout="vertical" margin={{ top: 5, right: 18, left: 12, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={v => `₹${(Number(v) / 100000).toFixed(0)}L`} />
                <YAxis type="category" dataKey="name" width={65} tick={{ fontSize: 11 }} />
                <Tooltip formatter={v => money(Number(v ?? 0))} />
                <Bar dataKey="utilized" name="Utilized Budget" fill="#0d9488" radius={[0, 4, 4, 0]}>
                  <LabelList dataKey="utilized" position="right" formatter={(value) => fmt.format(Number(value ?? 0))} fill="currentColor" fontSize={10} stroke="var(--background)" strokeWidth={3} paintOrder="stroke" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      </section>

      <section className="space-y-3">
        <div><h2 className="text-lg font-semibold">Facility EDL – Key Points</h2><p className="text-xs text-muted-foreground">Source: FacilityEdl.csv</p></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Kpi label="Total Facilities" value={fmt.format(edl.length)} icon={Building2} color="#2563eb" />
          <Kpi label="Average EDL Availability" value={`${edlAverage.toFixed(1)}%`} icon={Pill} color="#0d9488" />
        </div>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <ChartCard title="Block-wise Average EDL Availability">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={edlByLocation} layout="vertical" margin={{ top: 5, right: 18, left: 12, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 10 }} />
                <Tooltip formatter={v => `${Number(v ?? 0).toFixed(1)}%`} />
                <Bar dataKey="availability" name="Average Availability" fill="#2563eb" radius={[0, 4, 4, 0]}>
                  <LabelList dataKey="availability" position="right" formatter={(value) => `${fmt.format(Number(value ?? 0))}%`} fill="currentColor" fontSize={10} stroke="var(--background)" strokeWidth={3} paintOrder="stroke" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <ChartCard title="Facility Distribution by Type">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={edlByType} dataKey="facilities" nameKey="name" cx="50%" cy="50%" outerRadius={95} label={({ name, value }) => `${name}: ${fmt.format(Number(value))}`} labelLine>
                  <LabelList dataKey="facilities" position="inside" formatter={(value) => fmt.format(Number(value ?? 0))} fill="#ffffff" fontSize={11} />
                  {edlByType.map((entry, index) => <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />)}
                </Pie>
                <Tooltip /><Legend />
              </PieChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      </section>

      <section className="space-y-3">
        <div><h2 className="text-lg font-semibold">Indent, Receive & Issue – Key Points</h2><p className="text-xs text-muted-foreground">Source: IndentRecieveIssue.csv</p></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label="Total Facilities" value={fmt.format(indent.length)} icon={Building2} color="#2563eb" />
          <Kpi label="Facilities Indenting Within Timeline" value={fmt.format(indentWithinTimeline)} icon={ClipboardList} color="#0d9488" hint={`${indentTimelineEligible.length} eligible · MC excluded`} />
          <Kpi label="Facilities Received Within 7 Days" value={fmt.format(receivedWithinSevenDays)} icon={PackageCheck} color="#9333ea" hint="Receipt date 0–7 days after indent" />
          <Kpi label="Facilities Issued Within a Month" value={fmt.format(issuedWithinMonth)} icon={CalendarClock} color="#d97706" hint="Issue month matches CSV upload month" />
        </div>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <ChartCard title="Location-wise Facility Count">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={indentByLocation} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="facilities" name="Facilities" fill="#2563eb" radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="facilities" position="top" formatter={(value) => fmt.format(Number(value ?? 0))} fill="currentColor" fontSize={10} stroke="var(--background)" strokeWidth={3} paintOrder="stroke" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <ChartCard title="Facility Type-wise Count">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={indentByType} layout="vertical" margin={{ top: 5, right: 18, left: 12, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="name" width={75} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="facilities" name="Facilities" fill="#9333ea" radius={[0, 4, 4, 0]}>
                  <LabelList dataKey="facilities" position="right" formatter={(value) => fmt.format(Number(value ?? 0))} fill="currentColor" fontSize={10} stroke="var(--background)" strokeWidth={3} paintOrder="stroke" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
        <span>Sources: public/data/BudgetUtilization.csv · FacilityEdl.csv · IndentRecieveIssue.csv</span>
        <span>{lastUpdated ? `Last refreshed: ${lastUpdated.toLocaleTimeString("en-IN")}` : "Waiting for data"} · Auto-refresh every 60 seconds</span>
      </div>
    </div>
  )
}

export default DvdmsDashboard
