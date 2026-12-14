import { useCallback, useEffect, useState } from "react";
import AppHeader from "../components/AppHeader";
import TicketsPanel from "../components/admin/TicketsPanel";
import RatingsPanel from "../components/admin/RatingsPanel";
import VouchersAdminPanel from "../components/admin/VouchersAdminPanel";
import StoresAdminPanel from "../components/admin/StoresAdminPanel";
import StudentCheckPanel from "../components/admin/StudentCheckPanel";
import {
  adminApprove,
  adminListPending,
  adminReject,
  adminStats,
  idPhotoUrl,
} from "../lib/api";
import type { AdminStats, PendingUser } from "../lib/api";
import "../styles/account.css";

type AdminTab = "registrations" | "students" | "stores" | "tickets" | "ratings" | "vouchers";

const ADMIN_TABS: { id: AdminTab; label: string }[] = [
  { id: "registrations", label: "Registrations" },
  { id: "students", label: "Student check" },
  { id: "stores", label: "Stores" },
  { id: "tickets", label: "Support tickets" },
  { id: "ratings", label: "Ratings" },
  { id: "vouchers", label: "Vouchers" },
];

export default function AdminPage() {
  const [tab, setTab] = useState<AdminTab>("registrations");
  const [pending, setPending] = useState<PendingUser[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, counts] = await Promise.all([adminListPending(), adminStats()]);
      setPending(list);
      setStats(counts);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = "Admin | ISMS";
    void load();
  }, [load]);

  const run = async (id: number, action: () => Promise<void>) => {
    setBusyId(id);
    setError("");
    try {
      await action();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = (u: PendingUser) => {
    const reason = window.prompt(
      `Reject ${u.fullName}? Enter a reason the student will see:`
    );
    if (reason === null) return; // admin pressed Cancel
    void run(u.id, () => adminReject(u.id, reason.trim()));
  };

  return (
    <>
      <AppHeader variant="admin" />
      <main className="app-main">
        <h1 className="page-title">Admin dashboard</h1>
        <p className="page-subtitle">
          Verify registrations, answer students, and review feedback.
        </p>

        {error && <p className="app-error">{error}</p>}

        <div className="stat-row">
          <div className="stat-card">
            <div className="stat-card__value">{stats?.pending ?? "-"}</div>
            <div className="stat-card__label">Waiting for approval</div>
          </div>
          <div className="stat-card">
            <div className="stat-card__value">{stats?.active ?? "-"}</div>
            <div className="stat-card__label">Active students</div>
          </div>
          <div className="stat-card">
            <div className="stat-card__value">{stats?.rejected ?? "-"}</div>
            <div className="stat-card__label">Rejected</div>
          </div>
        </div>

        <div className="chips" role="group" aria-label="Admin sections">
          {ADMIN_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`chip${t.id === tab ? " chip--active" : ""}`}
              aria-pressed={t.id === tab}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "tickets" && <TicketsPanel />}
        {tab === "ratings" && <RatingsPanel />}
        {tab === "vouchers" && <VouchersAdminPanel />}
        {tab === "stores" && <StoresAdminPanel />}
        {tab === "students" && <StudentCheckPanel />}

        {tab === "registrations" && (
          <>
            <h2 className="section-title">Pending registrations</h2>

            {loading ? (
              <p className="page-subtitle">Loading...</p>
            ) : pending.length === 0 ? (
              <section className="empty-state">
                <h2>All caught up</h2>
                <p>No registrations are waiting for approval.</p>
              </section>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>School / campus</th>
                      <th>Student ID</th>
                      <th>Roster check</th>
                      <th>ID photo</th>
                      <th>Registered</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {pending.map((u) => (
                      <tr key={u.id}>
                        <td>{u.fullName}</td>
                        <td>{u.email}</td>
                        <td>{u.school}</td>
                        <td>{u.studentId}</td>
                        <td>
                          {u.rosterName ? (
                            <span className="badge badge--answered" title={u.rosterName}>
                              On roster: {u.rosterName}
                            </span>
                          ) : u.rosterOtherSchool ? (
                            <span className="badge badge--open" title="This ID number is on the roster, but for a different school.">
                              ID is from another school
                            </span>
                          ) : (
                            <span className="badge badge--closed">Not on roster</span>
                          )}
                        </td>
                        <td>
                          {u.hasIdPhoto ? (
                            <a href={idPhotoUrl(u.id)} target="_blank" rel="noreferrer" title="Open the ID photo">
                              <img
                                src={idPhotoUrl(u.id)}
                                alt={"Student ID of " + u.fullName}
                                style={{ width: 84, height: 56, objectFit: "cover", borderRadius: 6, display: "block" }}
                              />
                            </a>
                          ) : (
                            <span className="badge badge--closed">No photo</span>
                          )}
                        </td>
                        <td>{new Date(u.createdAt).toLocaleDateString()}</td>
                        <td>
                          <div className="data-table__actions">
                            <button
                              type="button"
                              className="btn-small btn-small--solid"
                              disabled={busyId === u.id}
                              onClick={() => void run(u.id, () => adminApprove(u.id))}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="btn-small btn-small--outline"
                              disabled={busyId === u.id}
                              onClick={() => handleReject(u)}
                            >
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}