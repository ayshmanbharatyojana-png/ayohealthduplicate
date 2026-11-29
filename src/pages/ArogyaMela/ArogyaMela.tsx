import { useCallback, useEffect, useMemo, useState } from "react"
import {
  ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  LineChart, Line, LabelList,
} from "recharts"
import { Users, Building2, MapPin, Download, Search, RefreshCw, Printer } from "lucide-react"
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

// Load the source CSV from public/data. The parser supports quoted CSV fields.
const CSV_PATH = `${import.meta.env.BASE_URL}data/ArogyaMela.csv`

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
