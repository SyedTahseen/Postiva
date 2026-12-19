import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  HardDrive,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  RotateCw,
  Search,
  Trash2,
  Unlink,
  UserPlus,
  X,
} from "lucide-react";
import { api } from "../api.js";
import { useApp } from "../ctx.js";
import { Badge, FB, fmt, GD, IG, Logo, Plats, PostTypeBadge, relTime, TT, VideoTile, YT } from "../ui.jsx";

function ModalFrame({ title, subtitle, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fadeIn items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md animate-modalIn rounded-xl border border-line bg-panel shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-base font-medium text-ink">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-mute">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-mute transition-colors hover:bg-elev hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function CreateUserModal({ onClose, onCreated }) {
  const { toast } = useApp();
  const [f, setF] = useState({ username: "", password: "", status: "approved" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const created = await api.adminCreateUser(f);
      toast(`Created user "${created.username}".`);
      await onCreated();
      onClose();
    } catch (x) {
      setErr(x.message);
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title="Add user"
      subtitle="Create a user account with chosen access status."
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        {err && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-bad/30 bg-bad/10 px-3 py-2.5 text-xs font-medium text-bad"
          >
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            <span className="min-w-0 break-words">{err}</span>
          </div>
        )}

        <div>
          <label className="lbl" htmlFor="new-u">
            Username
          </label>
          <input
            id="new-u"
            className="inp"
            value={f.username}
            onChange={(e) => setF({ ...f, username: e.target.value })}
            placeholder="e.g. alex.media"
            required
            autoFocus
          />
          <p className="mt-1 text-[11px] text-subtle">3–32 characters: letters, numbers, ., _, -</p>
        </div>

        <div>
          <label className="lbl" htmlFor="new-p">
            Password
          </label>
          <input
            id="new-p"
            type="password"
            className="inp"
            value={f.password}
            onChange={(e) => setF({ ...f, password: e.target.value })}
            placeholder="At least 8 characters"
            required
          />
        </div>

        <div>
          <label className="lbl" htmlFor="new-status">
            Access status
          </label>
          <select
            id="new-status"
            className="inp"
            value={f.status}
            onChange={(e) => setF({ ...f, status: e.target.value })}
          >
            <option value="approved">Approved</option>
            <option value="pending">Pending</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={busy}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
            Create user
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

function ResetPasswordModal({ target, onClose, onSaved }) {
  const { toast } = useApp();
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await api.adminUpdateUser(target.id, { password });
      toast(`Password updated for "${target.username}".`);
      await onSaved();
      onClose();
    } catch (x) {
      setErr(x.message);
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title="Reset password"
      subtitle={`Set a new password for ${target.username}.`}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        {err && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-bad/30 bg-bad/10 px-3 py-2.5 text-xs font-medium text-bad"
          >
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            <span className="min-w-0 break-words">{err}</span>
          </div>
        )}

        <div>
          <label className="lbl" htmlFor="reset-pw">
            New password
          </label>
          <input
            id="reset-pw"
            type="password"
            className="inp"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters"
            required
            autoFocus
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={busy}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
            Save password
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

function UserRow({ u, onRefresh, onResetPassword }) {
  const { toast, confirm } = useApp();
  const [busy, setBusy] = useState(null);

  const run = async (key, fn, successMsg) => {
    setBusy(key);
    try {
      await fn();
      await onRefresh();
      if (successMsg) toast(successMsg);
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(null);
    }
  };

  const handleStatus = (status) => {
    const label = status === "approved" ? `Approved "${u.username}".` : `Suspended "${u.username}".`;
    return run(`status:${status}`, () => api.adminUpdateUser(u.id, { status }), label);
  };

  const handleDisconnect = async (platform) => {
    const label =
      platform === "youtube"
        ? "YouTube"
        : platform === "drive"
        ? "Google Drive"
        : platform === "facebook"
        ? "Facebook"
        : platform === "instagram"
        ? "Instagram"
        : "TikTok";
    const ok = await confirm({
      title: `Disconnect ${label} for ${u.username}?`,
      message: `Their ${label} tokens will be cleared immediately.`,
      confirmLabel: "Disconnect",
      danger: true,
    });
    if (!ok) return;
    await run(
      `dc:${platform}`,
      () => api.adminDisconnectUser(u.id, platform),
      `Disconnected ${label} for "${u.username}".`
    );
  };

  const handleDelete = async () => {
    const ok = await confirm({
      title: `Delete ${u.username}?`,
      message: `This permanently deletes the account and all ${u.post_counts?.total || 0} associated video(s).`,
      confirmLabel: "Delete user",
      danger: true,
    });
    if (!ok) return;
    await run("delete", () => api.adminDeleteUser(u.id), `Deleted user "${u.username}".`);
  };

  const counts = u.post_counts || { total: 0, scheduled: 0, done: 0, failed: 0 };
  const ytExtra = Math.max(0, (u.yt_channels?.length || 0) - 1);
  const fbExtra = Math.max(0, (u.fb_pages?.length || 0) - 1);
  const igExtra = Math.max(0, (u.ig_accounts?.length || 0) - 1);
  const firstIg = u.ig_accounts?.[0];
  const ytTitle = (u.yt_channel?.title || "YouTube connected") + (ytExtra ? ` (+${ytExtra})` : "");
  const fbTitle = (u.fb_page?.name || u.fb_page_name || "Facebook Page connected") + (fbExtra ? ` (+${fbExtra})` : "");
  const igTitle =
    (firstIg?.username ? `@${firstIg.username}` : firstIg?.name || "Instagram connected") +
    (igExtra ? ` (+${igExtra})` : "");
  const ttTitle = u.tiktok_profile?.username || u.tiktok_profile?.display_name || "TikTok connected";

  return (
    <article className="flex flex-col gap-3.5 border-t border-line px-4 py-4 transition-colors duration-150 first:border-0 hover:bg-elev/30 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-bg font-mono text-xs font-medium uppercase text-ink">
            {u.username.slice(0, 2)}
          </span>
          <span className="truncate text-sm font-medium text-ink">{u.username}</span>
          <span className="ml-1">
            <Badge s={u.status} />
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-mute">
          <span>
            Joined{" "}
            {u.created_at
              ? fmt(u.created_at, { day: "numeric", month: "short", year: "numeric" })
              : "—"}
          </span>
          <span className="text-subtle">·</span>
          <span>
            Last active{" "}
            {u.last_login_at
              ? fmt(u.last_login_at, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
              : "never"}
          </span>
          <span className="text-subtle">·</span>
          <span className="font-mono text-[11px] text-ink/80">
            {counts.scheduled} queued · {counts.done} published
            {counts.failed > 0 ? ` · ${counts.failed} failed` : ""}
          </span>
        </div>

        {(u.youtube || u.drive || u.facebook || u.instagram || u.tiktok) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {u.youtube && (
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-line bg-bg px-2 py-1 text-xs text-mute">
                <YT s={12} />
                <span className="max-w-[180px] truncate text-ink/90">{ytTitle}</span>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => handleDisconnect("youtube")}
                  title={`Disconnect YouTube for ${u.username}`}
                  aria-label={`Disconnect YouTube for ${u.username}`}
                  className="ml-0.5 rounded p-0.5 text-subtle transition-colors hover:text-bad"
                >
                  {busy === "dc:youtube" ? (
                    <Loader2 size={11} className="animate-spin" />
                  ) : (
                    <Unlink size={11} />
                  )}
                </button>
              </span>
            )}
            {u.facebook && (
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-line bg-bg px-2 py-1 text-xs text-mute">
                <FB s={13} />
                <span className="max-w-[180px] truncate text-ink/90">{fbTitle}</span>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => handleDisconnect("facebook")}
                  title={`Disconnect Facebook for ${u.username}`}
                  aria-label={`Disconnect Facebook for ${u.username}`}
                  className="ml-0.5 rounded p-0.5 text-subtle transition-colors hover:text-bad"
                >
                  {busy === "dc:facebook" ? (
                    <Loader2 size={11} className="animate-spin" />
                  ) : (
                    <Unlink size={11} />
                  )}
                </button>
              </span>
            )}
            {u.instagram && (
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-line bg-bg px-2 py-1 text-xs text-mute">
                <IG s={13} />
                <span className="max-w-[180px] truncate text-ink/90">{igTitle}</span>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => handleDisconnect("instagram")}
                  title={`Disconnect Instagram for ${u.username}`}
                  aria-label={`Disconnect Instagram for ${u.username}`}
                  className="ml-0.5 rounded p-0.5 text-subtle transition-colors hover:text-bad"
                >
                  {busy === "dc:instagram" ? (
                    <Loader2 size={11} className="animate-spin" />
                  ) : (
                    <Unlink size={11} />
                  )}
                </button>
              </span>
            )}
            {u.tiktok && (
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-line bg-bg px-2 py-1 text-xs text-mute">
                <TT s={13} />
                <span className="max-w-[180px] truncate text-ink/90">{ttTitle}</span>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => handleDisconnect("tiktok")}
                  title={`Disconnect TikTok for ${u.username}`}
                  aria-label={`Disconnect TikTok for ${u.username}`}
                  className="ml-0.5 rounded p-0.5 text-subtle transition-colors hover:text-bad"
                >
                  {busy === "dc:tiktok" ? (
                    <Loader2 size={11} className="animate-spin" />
                  ) : (
                    <Unlink size={11} />
                  )}
                </button>
              </span>
            )}
            {u.drive && (
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-line bg-bg px-2 py-1 text-xs text-mute">
                <GD s={13} />
                <span className="max-w-[180px] truncate text-ink/90">
                  {u.drive_account?.email || u.drive_account?.name || "Google Drive"}
                </span>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => handleDisconnect("drive")}
                  title={`Disconnect Google Drive for ${u.username}`}
                  aria-label={`Disconnect Google Drive for ${u.username}`}
                  className="ml-0.5 rounded p-0.5 text-subtle transition-colors hover:text-bad"
                >
                  {busy === "dc:drive" ? (
                    <Loader2 size={11} className="animate-spin" />
                  ) : (
                    <Unlink size={11} />
                  )}
                </button>
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5 lg:justify-end">
        {u.status !== "approved" && (
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy !== null}
            onClick={() => handleStatus("approved")}
          >
            {busy === "status:approved" ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
            Approve
          </button>
        )}

        {u.status === "approved" && (
          <button
            type="button"
            className="btn-ghost btn-sm"
            disabled={busy !== null}
            onClick={() => handleStatus("suspended")}
          >
            {busy === "status:suspended" && <Loader2 size={12} className="animate-spin" />}
            Suspend
          </button>
        )}

        <button
          type="button"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-elev hover:text-ink disabled:opacity-50"
          disabled={busy !== null}
          onClick={() => onResetPassword(u)}
          aria-label={`Reset password for ${u.username}`}
          title="Reset password"
        >
          <KeyRound size={14} />
        </button>

        <button
          type="button"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-elev hover:text-bad disabled:opacity-50"
          disabled={busy !== null}
          onClick={handleDelete}
          aria-label={`Delete ${u.username}`}
          title="Delete user"
        >
          {busy === "delete" ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
        </button>
      </div>
    </article>
  );
}

function AdminPostRow({ p, onRefresh }) {
  const { toast, confirm } = useApp();
  const [busy, setBusy] = useState(null);

  const handleRetry = async () => {
    setBusy("retry");
    try {
      await api.adminRetryPost(p.id);
      await onRefresh();
      toast(`Re-queued "${p.title}".`);
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async () => {
    const ok = await confirm({
      title: "Delete video?",
      message: `"${p.title}" (owned by ${p.owner_username || "unknown"}) will be permanently removed.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    setBusy("delete");
    try {
      await api.adminDeletePost(p.id);
      await onRefresh();
      toast(`Deleted "${p.title}".`, "info");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(null);
    }
  };

  const isUpcoming = p.status === "scheduled" || p.status === "posting";
  const resultEntries = Object.entries(p.results || {});

  return (
    <article className="group flex flex-col gap-3 border-t border-line px-4 py-4 transition-colors duration-150 first:border-0 hover:bg-elev/30 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
      <div className="flex min-w-0 flex-1 items-start gap-3.5 sm:items-center">
        <VideoTile
          size="sm"
          src={p.thumbnail_url}
          alt={p.title}
          format={p.video_format}
          width={p.video_width}
          height={p.video_height}
          postType={p.post_type}
          mediaCount={p.media_count}
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-medium text-ink">{p.title}</span>
            <PostTypeBadge postType={p.post_type} videoFormat={p.video_format} mediaCount={p.media_count} />
            <span className="rounded border border-line bg-bg px-1.5 py-0.5 font-mono text-[11px] text-mute">
              @{p.owner_username || "unknown"}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-mute">
            <span>{fmt(p.publish_at)}</span>
            {isUpcoming && (
              <>
                <span className="text-subtle">·</span>
                <span className="font-mono text-[11px] text-ink/80">{relTime(p.publish_at)}</span>
              </>
            )}
            <span className="text-subtle">·</span>
            <Plats p={p.platforms} />
            {p.source === "drive" && (
              <>
                <span className="text-subtle">·</span>
                <span className="inline-flex items-center gap-1 text-[11px] text-subtle">
                  <HardDrive size={11} /> Drive
                </span>
              </>
            )}
          </div>

          {((p.yt_targets?.length || 0) > 1 || (p.fb_targets?.length || 0) > 1 || (p.ig_targets?.length || 0) > 1) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-subtle">
              {(p.yt_targets || []).map((t) => (
                <span
                  key={`yt:${t.id}`}
                  className="inline-flex max-w-[180px] items-center gap-1 truncate rounded border border-line bg-bg px-1.5 py-0.5 text-mute"
                >
                  <YT s={10} />
                  <span className="truncate">{t.title}</span>
                </span>
              ))}
              {(p.fb_targets || []).map((t) => (
                <span
                  key={`fb:${t.id}`}
                  className="inline-flex max-w-[180px] items-center gap-1 truncate rounded border border-line bg-bg px-1.5 py-0.5 text-mute"
                >
                  <FB s={11} />
                  <span className="truncate">{t.name}</span>
                </span>
              ))}
              {(p.ig_targets || []).map((t) => (
                <span
                  key={`ig:${t.id}`}
                  className="inline-flex max-w-[180px] items-center gap-1 truncate rounded border border-line bg-bg px-1.5 py-0.5 text-mute"
                >
                  <IG s={11} />
                  <span className="truncate">{t.username ? `@${t.username}` : t.name}</span>
                </span>
              ))}
            </div>
          )}

          {resultEntries.some(([, v]) => v.ok && v.link) && (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              {resultEntries
                .filter(([, v]) => v.ok && v.link)
                .map(([k, v]) => {
                  const base = k.split(":")[0];
                  const label =
                    v.label ||
                    (base === "youtube"
                      ? "YouTube"
                      : base === "facebook"
                      ? "Facebook"
                      : base === "instagram"
                      ? "Instagram"
                      : base === "tiktok"
                      ? "TikTok"
                      : base);
                  return (
                    <a
                      key={k}
                      href={v.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent transition-opacity hover:opacity-80"
                    >
                      View on {label}
                      <ArrowUpRight size={12} />
                    </a>
                  );
                })}
            </div>
          )}

          {resultEntries
            .filter(([, v]) => !v.ok && v.error)
            .map(([k, v]) => {
              const base = k.split(":")[0];
              const label =
                v.label ||
                (base === "youtube"
                  ? "YouTube"
                  : base === "facebook"
                  ? "Facebook"
                  : base === "instagram"
                  ? "Instagram"
                  : base === "tiktok"
                  ? "TikTok"
                  : base);
              return (
                <div key={k} className="mt-2 break-words text-xs text-bad">
                  <span className="font-medium">{label}:</span> {v.error}
                </div>
              );
            })}
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
        <Badge s={p.status} />

        {p.status !== "posting" && (
          <div className="flex items-center gap-1">
            {p.status === "failed" && (
              <button
                type="button"
                className="btn-secondary btn-sm mr-1"
                disabled={busy !== null}
                onClick={handleRetry}
              >
                {busy === "retry" ? <Loader2 size={12} className="animate-spin" /> : <RotateCw size={12} />}
                Retry
              </button>
            )}
            <button
              type="button"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-elev hover:text-bad disabled:opacity-50"
              disabled={busy !== null}
              onClick={handleDelete}
              aria-label={`Delete ${p.title}`}
              title="Delete video"
            >
              {busy === "delete" ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

export default function Admin() {
  const navigate = useNavigate();
  const { toast } = useApp();
  const [adminUser, setAdminUser] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState("");
  const [section, setSection] = useState("users");
  const [userFilter, setUserFilter] = useState("all");
  const [postFilter, setPostFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [resetTarget, setResetTarget] = useState(null);

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setErr("");
      try {
        const meRes = await api.adminMe();
        if (!meRes.authenticated) {
          navigate("/admin/login", { replace: true });
          return;
        }
        setAdminUser(meRes.username);
        const overview = await api.adminOverview();
        setData(overview);
      } catch (e) {
        if (e.status === 401) {
          navigate("/admin/login", { replace: true });
          return;
        }
        setErr(e.message);
        toast(e.message, "error");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [navigate, toast]
  );

  useEffect(() => {
    load();
  }, [load]);

  const handleLogout = async () => {
    await api.adminLogout().catch(() => {});
    toast("Signed out of Admin.", "info");
    navigate("/admin/login", { replace: true });
  };

  const usersList = data?.users || [];
  const postsList = data?.posts || [];
  const stats = data?.stats || {
    total_users: 0,
    pending_users: 0,
    approved_users: 0,
    suspended_users: 0,
    connected_youtube: 0,
    connected_facebook: 0,
    connected_instagram: 0,
    connected_tiktok: 0,
    total_posts: 0,
    scheduled_posts: 0,
    done_posts: 0,
    failed_posts: 0,
  };

  const filteredUsers = useMemo(() => {
    let list = usersList;
    if (userFilter === "pending") list = list.filter((u) => u.status === "pending");
    else if (userFilter === "approved") list = list.filter((u) => u.status === "approved");
    else if (userFilter === "suspended") list = list.filter((u) => u.status === "suspended");

    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        (u.yt_channel?.title || "").toLowerCase().includes(q) ||
        (u.yt_channels || []).some((c) => (c.title || "").toLowerCase().includes(q)) ||
        (u.fb_page?.name || u.fb_page_name || "").toLowerCase().includes(q) ||
        (u.fb_pages || []).some((p) => (p.name || "").toLowerCase().includes(q)) ||
        (u.ig_accounts || []).some(
          (a) => (a.username || "").toLowerCase().includes(q) || (a.name || "").toLowerCase().includes(q)
        ) ||
        (u.tiktok_profile?.username || u.tiktok_profile?.display_name || "").toLowerCase().includes(q)
    );
  }, [usersList, userFilter, query]);

  const filteredPosts = useMemo(() => {
    let list = postsList;
    if (postFilter === "scheduled") list = list.filter((p) => p.status === "scheduled" || p.status === "posting");
    else if (postFilter === "done") list = list.filter((p) => p.status === "done");
    else if (postFilter === "failed") list = list.filter((p) => p.status === "failed");

    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.owner_username || "").toLowerCase().includes(q)
    );
  }, [postsList, postFilter, query]);

  if (loading && !data) {
    return (
      <div className="grid min-h-screen place-items-center bg-bg px-6">
        <div className="flex items-center gap-2.5 text-sm font-medium text-mute">
          <Logo s={22} />
          <span>Loading Admin…</span>
        </div>
      </div>
    );
  }

  const userTabs = [
    { id: "all", label: "All", count: stats.total_users },
    { id: "pending", label: "Pending", count: stats.pending_users },
    { id: "approved", label: "Approved", count: stats.approved_users },
    { id: "suspended", label: "Suspended", count: stats.suspended_users },
  ];

  const postTabs = [
    { id: "all", label: "All", count: stats.total_posts },
    { id: "scheduled", label: "Scheduled", count: stats.scheduled_posts },
    { id: "done", label: "Published", count: stats.done_posts },
    { id: "failed", label: "Failed", count: stats.failed_posts },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-bg">

      <header className="sticky top-0 z-30 border-b border-line/80 bg-bg/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1040px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-2.5 text-[14px] font-semibold tracking-[-0.01em] text-ink">
            <Logo s={20} />
            <span>Postiva</span>
            <span className="rounded border border-line bg-elev px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-mute">
              Admin
            </span>
          </div>

          <div className="flex items-center gap-4">
            {adminUser && (
              <span className="hidden font-mono text-xs text-mute sm:inline">{adminUser}</span>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[34px] items-center gap-1.5 text-xs font-medium text-mute transition-colors hover:text-ink"
            >
              <LogOut size={13} />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1040px] flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
        <div className="animate-pageEnter">

          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-[24px] font-medium tracking-[-0.025em] text-ink sm:text-[28px]">
                Users & queue
              </h1>
              <p className="mt-1 text-xs text-mute">
                Approve signups, manage access, and monitor scheduled videos.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={refreshing}
                onClick={() => load({ silent: true })}
              >
                <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
                Refresh
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setShowCreate(true)}>
                <UserPlus size={13} />
                Add user
              </button>
            </div>
          </div>

          {err && (
            <div
              role="alert"
              className="mb-6 flex items-center gap-2 rounded-xl border border-bad/30 bg-bad/10 px-4 py-3 text-sm text-bad"
            >
              <AlertCircle size={15} />
              <span>{err}</span>
            </div>
          )}

          <div className="panel mb-6 grid grid-cols-2 divide-y divide-line overflow-hidden sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <button
              type="button"
              onClick={() => {
                setSection("users");
                setUserFilter(userFilter === "pending" && section === "users" ? "all" : "pending");
              }}
              className={`min-w-0 p-4 text-left transition-colors duration-150 hover:bg-elev/40 ${
                section === "users" && userFilter === "pending" ? "bg-elev/50" : ""
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-mute">
                <span>Pending</span>
                {stats.pending_users > 0 && <span className="h-1.5 w-1.5 rounded-full bg-warn" />}
              </div>
              <div
                className={`mt-1.5 font-mono text-2xl font-medium tracking-tight ${
                  stats.pending_users > 0 ? "text-warn" : "text-ink"
                }`}
              >
                {stats.pending_users}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setSection("users");
                setUserFilter("approved");
              }}
              className={`min-w-0 border-l border-line p-4 text-left transition-colors duration-150 hover:bg-elev/40 sm:border-l-0 ${
                section === "users" && userFilter === "approved" ? "bg-elev/50" : ""
              }`}
            >
              <div className="text-xs font-medium text-mute">Approved</div>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-medium tracking-tight text-ink">
                  {stats.approved_users}
                </span>
                <span className="font-mono text-xs text-subtle">/ {stats.total_users}</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setSection("posts");
                setPostFilter("scheduled");
              }}
              className={`min-w-0 p-4 text-left transition-colors duration-150 hover:bg-elev/40 ${
                section === "posts" && postFilter === "scheduled" ? "bg-elev/50" : ""
              }`}
            >
              <div className="text-xs font-medium text-mute">Scheduled</div>
              <div className="mt-1.5 font-mono text-2xl font-medium tracking-tight text-ink">
                {stats.scheduled_posts}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setSection("posts");
                setPostFilter(stats.failed_posts > 0 ? "failed" : "done");
              }}
              className={`min-w-0 border-l border-line p-4 text-left transition-colors duration-150 hover:bg-elev/40 sm:border-l-0 ${
                section === "posts" && (postFilter === "failed" || postFilter === "done") ? "bg-elev/50" : ""
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-mute">
                <span>Published / Failed</span>
                {stats.failed_posts > 0 && <span className="h-1.5 w-1.5 rounded-full bg-bad" />}
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5 font-mono text-2xl font-medium tracking-tight">
                <span className="text-ink">{stats.done_posts}</span>
                <span className="text-sm text-subtle">/</span>
                <span className={stats.failed_posts > 0 ? "text-bad" : "text-subtle"}>
                  {stats.failed_posts}
                </span>
              </div>
            </button>
          </div>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center rounded-full border border-line bg-panel p-1">
              <button
                type="button"
                onClick={() => {
                  setSection("users");
                  setQuery("");
                }}
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-medium transition-colors duration-150 ${
                  section === "users" ? "bg-elev text-ink" : "text-mute hover:text-ink"
                }`}
              >
                <span>Users</span>
                <span className="font-mono text-[11px] text-subtle">{stats.total_users}</span>
                {stats.pending_users > 0 && (
                  <span className="rounded-full bg-warn/20 px-1.5 font-mono text-[10px] text-warn">
                    {stats.pending_users}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setSection("posts");
                  setQuery("");
                }}
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-medium transition-colors duration-150 ${
                  section === "posts" ? "bg-elev text-ink" : "text-mute hover:text-ink"
                }`}
              >
                <span>Videos</span>
                <span className="font-mono text-[11px] text-subtle">{stats.total_posts}</span>
              </button>
            </div>

            <div className="flex items-center gap-4 text-xs text-mute">
              <span className="inline-flex items-center gap-1.5">
                <YT s={12} />
                <span className="font-mono">{stats.connected_youtube}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <FB s={13} />
                <span className="font-mono">{stats.connected_facebook}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <IG s={13} />
                <span className="font-mono">{stats.connected_instagram || 0}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <TT s={13} />
                <span className="font-mono">{stats.connected_tiktok || 0}</span>
              </span>
            </div>
          </div>

          <section className="panel min-w-0 overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="no-scrollbar flex items-center gap-4 overflow-x-auto">
                {(section === "users" ? userTabs : postTabs).map((t) => {
                  const active = section === "users" ? userFilter === t.id : postFilter === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => (section === "users" ? setUserFilter(t.id) : setPostFilter(t.id))}
                      className={`inline-flex shrink-0 items-center gap-1.5 py-1 text-[13px] font-medium transition-colors duration-150 ${
                        active ? "text-ink" : "text-mute hover:text-ink"
                      }`}
                    >
                      <span>{t.label}</span>
                      <span className="font-mono text-[11px] text-subtle">{t.count}</span>
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full sm:w-56">
                <Search
                  size={13}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={section === "users" ? "Search users…" : "Search title or @user…"}
                  aria-label={section === "users" ? "Search users" : "Search videos"}
                  className="inp py-1.5 pl-8 pr-7 text-sm sm:text-xs"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-subtle hover:text-ink"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            {section === "users" ? (
              <div key={`users-${userFilter}`} className="animate-fadeIn">
                {filteredUsers.length > 0 ? (
                  filteredUsers.map((u) => (
                    <UserRow
                      key={u.id}
                      u={u}
                      onRefresh={() => load({ silent: true })}
                      onResetPassword={setResetTarget}
                    />
                  ))
                ) : (
                  <div className="px-6 py-12 text-center">
                    <p className="text-sm text-mute">
                      {usersList.length === 0 ? "No users have registered yet." : "No users match this filter."}
                    </p>
                    {(userFilter !== "all" || query) && (
                      <button
                        type="button"
                        onClick={() => {
                          setUserFilter("all");
                          setQuery("");
                        }}
                        className="mt-2 text-xs font-medium text-ink underline underline-offset-4"
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div key={`posts-${postFilter}`} className="animate-fadeIn">
                {filteredPosts.length > 0 ? (
                  filteredPosts.map((p) => (
                    <AdminPostRow key={p.id} p={p} onRefresh={() => load({ silent: true })} />
                  ))
                ) : (
                  <div className="px-6 py-12 text-center">
                    <p className="text-sm text-mute">
                      {postsList.length === 0 ? "No videos scheduled yet." : "No videos match this filter."}
                    </p>
                    {(postFilter !== "all" || query) && (
                      <button
                        type="button"
                        onClick={() => {
                          setPostFilter("all");
                          setQuery("");
                        }}
                        className="mt-2 text-xs font-medium text-ink underline underline-offset-4"
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>

      {showCreate && (
        <CreateUserModal onClose={() => setShowCreate(false)} onCreated={() => load({ silent: true })} />
      )}

      {resetTarget && (
        <ResetPasswordModal
          target={resetTarget}
          onClose={() => setResetTarget(null)}
          onSaved={() => load({ silent: true })}
        />
      )}
    </div>
  );
}
