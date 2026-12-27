import { useEffect, useState } from "react";
import { api, getErrorMessage, isUnauthorized } from "../api/client";
import "../styles/community-admin.css";

interface Props {
  onLoggedOut: () => void;
}

interface AdminMap {
  id: number;
  slug: string;
  title: string;
  visibility: "unlisted" | "public";
  hidden_by_admin: boolean;
  views: number;
  shape_count: number;
  published_at: string | null;
  username: string;
}

interface AdminMapper {
  id: number;
  username: string;
  email: string;
  display_name: string | null;
  email_verified_at: string | null;
  disabled: boolean;
  created_at: string;
  last_login_at: string | null;
  maps: number;
}

const day = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";

// Admin: the map makers community. Take down a map that breaks the rules, or switch off an account.
export default function CommunityAdmin({ onLoggedOut }: Props) {
  const [view, setView] = useState<"maps" | "mappers">("maps");
  const [maps, setMaps] = useState<AdminMap[]>([]);
  const [mappers, setMappers] = useState<AdminMapper[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);

  function fail(err: unknown) {
    if (isUnauthorized(err)) onLoggedOut();
    else setError(getErrorMessage(err));
  }

  async function load(search = q) {
    setError(null);
    try {
      const params = { q: search.trim() || undefined };
      const [m, u] = await Promise.all([
        api.get<AdminMap[]>("/community/admin/maps", { params }),
        api.get<AdminMapper[]>("/community/admin/mappers", { params }),
      ]);
      setMaps(m.data);
      setMappers(u.data);
    } catch (err) {
      fail(err);
    }
  }

  useEffect(() => {
    const params = { q: undefined };
    Promise.all([
      api.get<AdminMap[]>("/community/admin/maps", { params }),
      api.get<AdminMapper[]>("/community/admin/mappers", { params }),
    ])
      .then(([m, u]) => {
        setMaps(m.data);
        setMappers(u.data);
      })
      .catch(fail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function toggleMap(m: AdminMap) {
    if (
      !m.hidden_by_admin &&
      !window.confirm(
        `Take down "${m.title}" by @${m.username}? Nobody but its maker will see it.`,
      )
    )
      return;
    try {
      await api.patch(`/community/admin/maps/${m.id}/hidden`, {
        hidden: !m.hidden_by_admin,
      });
      await load();
    } catch (err) {
      fail(err);
    }
  }

  async function toggleMapper(u: AdminMapper) {
    if (
      !u.disabled &&
      !window.confirm(
        `Switch off @${u.username}? They are logged out, cannot log in, and all their maps are hidden.`,
      )
    )
      return;
    try {
      await api.patch(`/community/admin/mappers/${u.id}/disabled`, {
        disabled: !u.disabled,
      });
      await load();
    } catch (err) {
      fail(err);
    }
  }

  return (
    <div className="card wide">
      <div className="list-header">
        <h2>Community</h2>
        <a
          className="btn btn-small btn-ghost"
          href="/community"
          target="_blank"
          rel="noreferrer"
        >
          Open the gallery ↗
        </a>
      </div>
      <p className="muted">
        Maps that map makers share, and their accounts. Take down a map or
        switch off an account that breaks the rules.
      </p>
      <div className="status-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={view === "maps"}
          className={view === "maps" ? "status-tab active" : "status-tab"}
          onClick={() => setView("maps")}
        >
          Shared maps <span className="status-count">{maps.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "mappers"}
          className={view === "mappers" ? "status-tab active" : "status-tab"}
          onClick={() => setView("mappers")}
        >
          Map makers <span className="status-count">{mappers.length}</span>
        </button>
      </div>
      <form
        className="filter-bar"
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
      >
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search a title, user or email, then press Enter"
          aria-label="Search"
        />
      </form>
      {error && <p className="error">{error}</p>}

      <div className="base-table-wrap">
        {view === "maps" ? (
          <table className="base-table community-table">
            <thead>
              <tr>
                <th>Map</th>
                <th>By</th>
                <th>Shared as</th>
                <th>Views</th>
                <th>Since</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {maps.map((m) => (
                <tr key={m.id} className={m.hidden_by_admin ? "row-off" : ""}>
                  <td>
                    <a
                      href={`/m/${m.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      dir="auto"
                    >
                      {m.title}
                    </a>{" "}
                    <span className="muted">({m.shape_count} shapes)</span>
                  </td>
                  <td>@{m.username}</td>
                  <td>
                    {m.hidden_by_admin
                      ? "Taken down"
                      : m.visibility === "public"
                        ? "Public (gallery)"
                        : "Link only"}
                  </td>
                  <td>{m.views}</td>
                  <td className="muted">{day(m.published_at)}</td>
                  <td>
                    <button
                      className={
                        m.hidden_by_admin
                          ? "btn btn-small btn-ghost"
                          : "btn btn-small btn-danger"
                      }
                      onClick={() => toggleMap(m)}
                    >
                      {m.hidden_by_admin ? "Put back" : "Take down"}
                    </button>
                  </td>
                </tr>
              ))}
              {maps.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">
                    No shared maps.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        ) : (
          <table className="base-table community-table">
            <thead>
              <tr>
                <th>Map maker</th>
                <th>Email</th>
                <th>Maps</th>
                <th>Joined</th>
                <th>Last login</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {mappers.map((u) => (
                <tr key={u.id} className={u.disabled ? "row-off" : ""}>
                  <td>
                    <a
                      href={`/u/${u.username}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      @{u.username}
                    </a>
                    {u.display_name && u.display_name !== u.username && (
                      <div className="muted">{u.display_name}</div>
                    )}
                  </td>
                  <td>
                    {u.email}{" "}
                    {!u.email_verified_at && (
                      <span className="muted">(not confirmed)</span>
                    )}
                  </td>
                  <td>{u.maps}</td>
                  <td className="muted">{day(u.created_at)}</td>
                  <td className="muted">{day(u.last_login_at)}</td>
                  <td>
                    <button
                      className={
                        u.disabled
                          ? "btn btn-small btn-ghost"
                          : "btn btn-small btn-danger"
                      }
                      onClick={() => toggleMapper(u)}
                    >
                      {u.disabled ? "Switch on" : "Switch off"}
                    </button>
                  </td>
                </tr>
              ))}
              {mappers.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">
                    No map makers yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
