import { useCallback, useEffect, useMemo, useState } from "react";

type Facility = {
  location: string;
  facilityName: string;
  facilityType: string;
  numberOfEDL: number;
  activeStockCount: number;
  availability: number;
};

const CSV_URL = `${import.meta.env.BASE_URL}data/FacilityEdl.csv`;
const REFRESH_INTERVAL_MS = 60_000;

function parseCSVLine(line: string): string[] {
  const values: string[] = [];
  let value = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];

    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        value += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      values.push(value.trim());
      value = "";
    } else {
      value += char;
    }
  }

  values.push(value.trim());
  return values;
}

function parseFacilities(csvText: string): Facility[] {
  const lines = csvText.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return [];

  const headers = parseCSVLine(lines[0]).map((header) => header.trim().toLowerCase());
  const column = (name: string) => headers.indexOf(name.toLowerCase());

  const locationIndex = column("Location");
  const nameIndex = column("Facility Name");
  const typeIndex = column("Facility Type");
  const edlIndex = column("Number of EDL");
  const stockIndex = column("Active Stock Count");
  const availabilityIndex = column("% Availability");

  const required = [locationIndex, nameIndex, typeIndex, edlIndex, stockIndex, availabilityIndex];
  if (required.some((index) => index < 0)) {
    throw new Error(
      "CSV headers do not match the expected FacilityEdl.csv columns: Location, Facility Name, Facility Type, Number of EDL, Active Stock Count, % Availability."
    );
  }

  return lines.slice(1).map((line) => {
    const cells = parseCSVLine(line);
    const number = (index: number) => Number(String(cells[index] ?? "").replace(/,/g, "").trim());
    const availability = Number(String(cells[availabilityIndex] ?? "").replace("%", "").trim());

    return {
      location: cells[locationIndex] ?? "",
      facilityName: cells[nameIndex] ?? "",
      facilityType: cells[typeIndex] ?? "",
      numberOfEDL: number(edlIndex),
      activeStockCount: number(stockIndex),
      availability: Number.isFinite(availability) ? availability : 0,
    };
  }).filter((facility) => facility.facilityName);
}

const numberFormat = new Intl.NumberFormat("en-IN");

export function FacilityEdl() {
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [location, setLocation] = useState("All");
  const [facilityType, setFacilityType] = useState("All");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const loadCSV = useCallback(async () => {
    try {
      setError("");
      const separator = CSV_URL.includes("?") ? "&" : "?";
      const response = await fetch(`${CSV_URL}${separator}t=${Date.now()}`, {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`Could not load CSV (${response.status}). Check that FacilityEdl.csv is in public/data/.`);
      }

      const csvText = await response.text();
      const parsed = parseFacilities(csvText);
      if (!parsed.length) throw new Error("The CSV file was loaded, but it contains no facility records.");

      setFacilities(parsed);
      setLastUpdated(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load FacilityEdl.csv.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCSV();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") loadCSV();
    }, REFRESH_INTERVAL_MS);

    const handleFocus = () => loadCSV();
    window.addEventListener("focus", handleFocus);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", handleFocus);
    };
  }, [loadCSV]);

  const locations = useMemo(
    () => [...new Set(facilities.map((item) => item.location))].sort((a, b) => a.localeCompare(b)),
    [facilities]
  );

  const filtered = useMemo(() => facilities
    .filter((item) => location === "All" || item.location === location)
    .filter((item) => facilityType === "All" || item.facilityType === facilityType)
    .filter((item) => item.facilityName.toLowerCase().includes(search.toLowerCase().trim()))
    .sort((a, b) => b.availability - a.availability || a.facilityName.localeCompare(b.facilityName)),
  [facilities, location, facilityType, search]);

  const averageAvailability = filtered.length
    ? filtered.reduce((total, item) => total + item.availability, 0) / filtered.length
    : 0;

  const resetFilters = () => {
    setLocation("All");
    setFacilityType("All");
    setSearch("");
  };

  return (
    <main className="min-h-screen bg-slate-50 p-3 text-slate-800 sm:p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        <header className="rounded-xl bg-[#10243b] px-5 py-6 text-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-300">
                Ayodhya District · Health Department
              </p>
              <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Facility EDL Dashboard</h1>
              <p className="mt-1 text-sm text-slate-300">Essential Drug List Monitoring</p>
            </div>
            <div className="rounded-lg border border-white/20 px-3 py-2 text-sm text-slate-100">
              Facility-wise Report
            </div>
          </div>
        </header>

        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Key Performance Indicators</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-sm text-slate-500">Total Facilities</p>
              <p className="mt-2 text-3xl font-bold text-[#2781c8]">{numberFormat.format(filtered.length)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-sm text-slate-500">Average Availability</p>
              <p className="mt-2 text-3xl font-bold text-amber-600">{averageAvailability.toFixed(1)}%</p>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-lg font-semibold">Facility Type – EDL</h2>
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Facility Type</th>
                  <th className="px-4 py-3 text-right font-semibold">EDL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[["PHC", 197], ["CHC", 243], ["DH", 394]].map(([type, edl]) => (
                  <tr key={type}>
                    <td className="px-4 py-3 font-medium">{type}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{edl}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Dashboard Filters</h2>
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
            >
              Reset filters
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <label className="block text-sm font-medium text-slate-600">
              Location / Block
              <select
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-800"
              >
                <option value="All">All Locations</option>
                {locations.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-600">
              Facility Type
              <select
                value={facilityType}
                onChange={(event) => setFacilityType(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-800"
              >
                <option value="All">All Facility Types</option>
                <option value="PHC">PHC</option>
                <option value="CHC">CHC</option>
                <option value="DH">DH</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-600">
              Search Facility
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Enter facility name..."
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-800"
              />
            </label>
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-4">
            <div>
              <h2 className="text-lg font-semibold">Facility-wise Report</h2>
              <p className="mt-1 text-xs text-slate-500">
                {loading ? "Loading CSV..." : `Showing ${filtered.length} of ${facilities.length} facilities · Availability: highest to lowest`}
              </p>
            </div>
            <button
              type="button"
              onClick={loadCSV}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
            >
              Refresh data
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-3 text-center">#</th>
                  <th className="px-3 py-3">Facility Name / Location</th>
                  <th className="px-3 py-3 text-right">EDL</th>
                  <th className="px-3 py-3 text-right">Active Stock</th>
                  <th className="px-3 py-3 text-right">Availability</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item, index) => (
                  <tr key={`${item.location}-${item.facilityName}`} className="hover:bg-slate-50">
                    <td className="px-3 py-3 text-center text-slate-500">{index + 1}</td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-800">{item.facilityName}</div>
                      <div className="mt-0.5 text-xs text-slate-500">{item.location} · {item.facilityType}</div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">{numberFormat.format(item.numberOfEDL)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{numberFormat.format(item.activeStockCount)}</td>
                    <td className="px-3 py-3 text-right">
                      <span className={`font-semibold tabular-nums ${item.availability >= 80 ? "text-emerald-700" : item.availability >= 60 ? "text-amber-700" : "text-red-700"}`}>
                        {item.availability}%
                      </span>
                    </td>
                  </tr>
                ))}
                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">No matching facilities found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
            <span>{filtered.length} matching records · No pagination</span>
            <span>
              {lastUpdated ? `Last updated: ${lastUpdated.toLocaleTimeString()}` : "Waiting for CSV"}
              {" · "}Automatic refresh every 60 seconds
            </span>
          </div>
        </section>
      </div>
    </main>
  );
}


export default FacilityEdl;
