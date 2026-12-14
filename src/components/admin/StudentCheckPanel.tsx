import { useEffect, useState } from "react";
import type { ChangeEvent } from "react";
import { adminRosterImport, adminRosterSearch, adminRosterSummary } from "../../lib/api";
import type { RosterRowInput, RosterSearch } from "../../lib/api";
import "../../styles/account.css";

const NL = String.fromCharCode(10);
const CR = String.fromCharCode(13);

// Minimal CSV reader: handles quoted cells, commas inside quotes, and Windows line endings.
function parseCsv(input: string): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (quoted) {
      if (ch === '"') {
        if (text.charAt(i + 1) === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === NL || ch === CR) {
      if (ch === CR && text.charAt(i + 1) === NL) i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

function key(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function rowsFromCsv(content: string): RosterRowInput[] {
  const table = parseCsv(content);
  const head = (table[0] ?? []).map(key);
  const find = (names: string[]) => head.findIndex((h) => names.includes(h));
  const idCol = find(["studentid", "id", "idnumber", "studentnumber", "idno"]);
  const nameCol = find(["fullname", "name", "studentname"]);
  const firstCol = find(["firstname", "first", "givenname"]);
  const lastCol = find(["lastname", "last", "surname", "familyname"]);
  const midCol = find(["middlename", "middle", "middleinitial"]);
  const schoolCol = find(["school", "campus", "schoolcampus"]);
  const courseCol = find(["course", "program", "degree"]);
  const yearCol = find(["yearlevel", "year"]);
  if (idCol < 0 || (nameCol < 0 && (firstCol < 0 || lastCol < 0))) return [];
  const get = (r: string[], c: number) => (c >= 0 ? (r[c] ?? "").trim() : "");
  return table.slice(1).map((r) => ({
    studentId: get(r, idCol),
    fullName:
      nameCol >= 0
        ? get(r, nameCol)
        : [get(r, firstCol), get(r, midCol), get(r, lastCol)].filter(Boolean).join(" "),
    school: get(r, schoolCol),
    course: get(r, courseCol),
    yearLevel: get(r, yearCol),
  }));
}

const STATUS_TEXT: Record<string, string> = {
  pending: "Registered, pending approval",
  active: "Registered (active)",
  rejected: "Registered, rejected",
  suspended: "Registered, suspended",
};

function badgeFor(status: string): string {
  return status === "active" ? "answered" : status === "pending" ? "open" : "closed";
}

export default function StudentCheckPanel() {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<RosterSearch | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [total, setTotal] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState("");
  const [importErr, setImportErr] = useState("");

  const loadSummary = async () => {
    try {
      setTotal((await adminRosterSummary()).total);
    } catch {
      setTotal(null);
    }
  };

  useEffect(() => {
    void loadSummary();
  }, []);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResult(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      adminRosterSearch(term)
        .then((r) => {
          if (cancelled) return;
          setResult(r);
          setError("");
        })
        .catch((err) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "Search failed.");
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportMsg("");
    setImportErr("");
    setImporting(true);
    try {
      const rows = rowsFromCsv(await file.text());
      if (rows.length === 0) {
        throw new Error("No student rows found. The first line must name the columns, such as student_id and full_name.");
      }
      let saved = 0;
      let skipped = 0;
      for (let i = 0; i < rows.length; i += 400) {
        const r = await adminRosterImport(rows.slice(i, i + 400));
        saved += r.saved;
        skipped += r.skipped;
        setImportMsg("Importing... " + Math.min(i + 400, rows.length) + " of " + rows.length);
      }
      setImportMsg(
        "Done. " + saved + " students saved" + (skipped > 0 ? ", " + skipped + " rows skipped (missing ID or name)." : ".")
      );
      await loadSummary();
    } catch (err) {
      setImportMsg("");
      setImportErr(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  const term = query.trim();
  const searched = result !== null && term.length >= 2;

  return (
    <>
      <h2 className="section-title">Student check</h2>
      <p className="page-subtitle">
        Search the school roster by name or student ID to confirm that someone is a real student, even if they have
        not registered on ISMS.
      </p>

      <div className="panel-block panel-block--wide">
        <div className="field">
          <label htmlFor="student-check-q">Name or student ID</label>
          <input
            id="student-check-q"
            type="search"
            placeholder="e.g. Valencia or 2023-00123"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className="field-note">
            {total === null
              ? "Roster not loaded."
              : total === 0
                ? "The roster is empty. Import the school list below first."
                : total + " students on the roster."}
          </span>
        </div>

        {error && <p className="app-error">{error}</p>}
        {searching && <p className="field-note">Searching...</p>}

        {searched && !searching && result.results.length === 0 && (
          <p className="form-message form-message--error">
            Not found on the school roster. Check the spelling or ID, or treat this person as unverified.
          </p>
        )}

        {searched && result.results.length > 0 && (
          <>
            <p className="form-message form-message--success">
              Found on the school roster ({result.results.length} {result.results.length === 1 ? "match" : "matches"}).
            </p>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Student ID</th>
                    <th>Name</th>
                    <th>School / course</th>
                    <th>ISMS account</th>
                  </tr>
                </thead>
                <tbody>
                  {result.results.map((s) => (
                    <tr key={s.id}>
                      <td>{s.studentId}</td>
                      <td>{s.fullName}</td>
                      <td>
                        {[s.school, s.course, s.yearLevel].filter(Boolean).join(" | ") || "-"}
                      </td>
                      <td>
                        {s.account ? (
                          <>
                            <span className={"badge badge--" + badgeFor(s.account.status)}>
                              {STATUS_TEXT[s.account.status] ?? s.account.status}
                            </span>
                            <div className="field-note">
                              {s.account.fullName} | {s.account.email}
                            </div>
                          </>
                        ) : (
                          <span className="badge badge--closed">Not registered on ISMS</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {searched && result.unlisted.length > 0 && (
          <>
            <h3 className="section-title">Registered on ISMS but not on the roster</h3>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>School</th>
                    <th>Student ID</th>
                    <th>Account</th>
                  </tr>
                </thead>
                <tbody>
                  {result.unlisted.map((u) => (
                    <tr key={u.id}>
                      <td>{u.fullName}</td>
                      <td>{u.email}</td>
                      <td>{u.school || "-"}</td>
                      <td>{u.studentId || "-"}</td>
                      <td>
                        <span className={"badge badge--" + badgeFor(u.status)}>
                          {STATUS_TEXT[u.status] ?? u.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="panel-block panel-block--wide">
        <h3 className="panel-title">Import the school roster</h3>
        <p className="panel-subtitle">
          Upload a CSV file (in Excel, use Save As, CSV). The first line must name the columns. Needed: student_id and
          full_name (or first_name and last_name). Optional: school, course, year_level. Importing again updates
          students that are already there.
        </p>
        <label className="btn-small btn-small--outline">
          {importing ? "Importing..." : "Choose CSV file"}
          <input type="file" accept=".csv,text/csv" hidden disabled={importing} onChange={(e) => void importFile(e)} />
        </label>
        {importMsg && <p className="form-message form-message--success">{importMsg}</p>}
        {importErr && <p className="form-message form-message--error">{importErr}</p>}
      </div>
    </>
  );
}
