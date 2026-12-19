import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, HardDrive, Loader2, Pencil, Plus, RotateCw, Search, Trash2, X } from "lucide-react";
import { api } from "../api.js";
import { useApp } from "../ctx.js";
import { Badge, FB, fmt, GD, IG, PageHead, Plats, PostTypeBadge, relTime, TT, VideoTile, YT } from "../ui.jsx";
import EditVideoModal from "../components/EditVideoModal.jsx";

const ACTIVE = ["scheduled", "posting"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function fmtCompact(n) {
  if (n === null || n === undefined) return "—";
  return Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

function QueueRow({ p, reload, onEdit }) {
  const { user, toast, confirm } = useApp();
  const [busy, setBusy] = useState(null);

  const handleRetry = async () => {
    setBusy("retry");
    try {
      await api.retry(p.id);
      await reload();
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
      message: `"${p.title}" will be permanently removed from your queue.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    setBusy("delete");
    try {
      await api.del(p.id);
      await reload();
      toast(`Deleted "${p.title}".`, "info");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(null);
    }
  };

  const isUpcoming = ACTIVE.includes(p.status);
  const canEdit = p.status === "scheduled" || p.status === "failed";
  const resultEntries = Object.entries(p.results || {});

  return (
    <article className="group flex flex-col gap-3 border-t border-line px-4 py-4 transition-colors duration-150 first:border-0 hover:bg-elev/35 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
      <div className="flex min-w-0 flex-1 items-start gap-3.5 sm:items-center">
        <VideoTile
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

          {(() => {
            const ytTargets = p.yt_targets?.length
              ? p.yt_targets
              : p.platforms.includes("youtube") && p.yt_channel_title
              ? [{ id: p.yt_channel_id || "yt", title: p.yt_channel_title }]
              : [];
            const fbTargets = p.fb_targets?.length
              ? p.fb_targets
              : p.platforms.includes("facebook") && p.fb_page_name
              ? [{ id: p.fb_page_id || "fb", name: p.fb_page_name }]
              : [];
            const igTargets = p.ig_targets?.length ? p.ig_targets : [];
            const showYt = ytTargets.length > 1 || (ytTargets.length === 1 && (user.yt_channels?.length || 0) > 1);
            const showFb = fbTargets.length > 1 || (fbTargets.length === 1 && (user.fb_pages?.length || 0) > 1);
            const showIg = igTargets.length > 1 || (igTargets.length === 1 && (user.ig_accounts?.length || 0) > 1);
            if (!showYt && !showFb && !showIg) return null;
            return (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-subtle">
                {showYt &&
                  ytTargets.map((t) => (
                    <span
                      key={`yt:${t.id}`}
                      className="inline-flex max-w-[180px] items-center gap-1 truncate rounded border border-line bg-bg px-1.5 py-0.5 text-mute"
                    >
                      <YT s={10} />
                      <span className="truncate">{t.title}</span>
                    </span>
                  ))}
                {showFb &&
                  fbTargets.map((t) => (
                    <span
                      key={`fb:${t.id}`}
                      className="inline-flex max-w-[180px] items-center gap-1 truncate rounded border border-line bg-bg px-1.5 py-0.5 text-mute"
                    >
                      <FB s={11} />
                      <span className="truncate">{t.name}</span>
                    </span>
                  ))}
                {showIg &&
                  igTargets.map((t) => (
                    <span
                      key={`ig:${t.id}`}
                      className="inline-flex max-w-[180px] items-center gap-1 truncate rounded border border-line bg-bg px-1.5 py-0.5 text-mute"
                    >
                      <IG s={11} />
                      <span className="truncate">{t.username ? `@${t.username}` : t.name}</span>
                    </span>
                  ))}
              </div>
            );
          })()}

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
            {canEdit && (
              <button
                type="button"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-elev hover:text-ink disabled:opacity-50"
                disabled={busy !== null}
                onClick={() => onEdit(p)}
                aria-label={`Edit ${p.title}`}
                title="Edit scheduled video"
              >
                <Pencil size={14} />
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

export default function Dashboard() {
  const { user, posts, loadPosts } = useApp();
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(null);

  const act = useMemo(
    () => posts.filter((p) => ACTIVE.includes(p.status)).sort((a, b) => a.publish_at.localeCompare(b.publish_at)),
    [posts]
  );
  const doneList = useMemo(
    () => posts.filter((p) => p.status === "done").sort((a, b) => b.publish_at.localeCompare(a.publish_at)),
    [posts]
  );
  const failedList = useMemo(
    () => posts.filter((p) => p.status === "failed").sort((a, b) => b.publish_at.localeCompare(a.publish_at)),
    [posts]
  );

  const visiblePosts = useMemo(() => {
    let list;
    if (filter === "upcoming") list = act;
    else if (filter === "done") list = doneList;
    else if (filter === "failed") list = failedList;
    else {
      const past = posts
        .filter((p) => !ACTIVE.includes(p.status))
        .sort((a, b) => b.publish_at.localeCompare(a.publish_at));
      list = [...act, ...past];
    }
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) => p.title.toLowerCase().includes(q));
  }, [filter, query, posts, act, doneList, failedList]);

  const nextPost = act[0] || null;
  const h = new Date().getHours();
  const hi = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  const name = user.username ? user.username[0].toUpperCase() + user.username.slice(1) : "";

  const { week, maxBar, todayIdx, weekTotal } = useMemo(() => {
    const now = new Date();
    const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    const counts = [0, 0, 0, 0, 0, 0, 0];
    posts.forEach((p) => {
      const d = new Date(p.publish_at + "Z");
      const i = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - mon) / 864e5);
      if (i >= 0 && i < 7) counts[i]++;
    });
    return {
      week: counts,
      maxBar: Math.max(1, ...counts),
      todayIdx: (now.getDay() + 6) % 7,
      weekTotal: counts.reduce((a, b) => a + b, 0),
    };
  }, [posts]);

  const noAccounts = !user.youtube && !user.facebook && !user.instagram && !user.tiktok;
  const yt = user.yt_channel;
  const fb = user.fb_page;
  const igAccounts = user.ig_accounts || [];
  const ig = igAccounts[0] || null;
  const tt = user.tiktok_profile;

  const tabs = [
    { id: "all", label: "All", count: posts.length },
    { id: "upcoming", label: "Scheduled", count: act.length },
    { id: "done", label: "Published", count: doneList.length },
    { id: "failed", label: "Failed", count: failedList.length },
  ];

  return (
    <>
      <PageHead
        eyebrow="Overview"
        title={name ? `${hi}, ${name}` : hi}
        sub="Upcoming and recent uploads across your connected channels."
      >
        <Link to="/new" className="btn">
          <Plus size={15} strokeWidth={2.2} />
          New video
        </Link>
      </PageHead>

      {noAccounts && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel px-4 py-3.5 sm:px-5">
          <p className="text-sm text-mute">
            Connect your YouTube channel, Facebook Page, Instagram account, or TikTok account before scheduling your first video.
          </p>
          <Link to="/accounts" className="text-sm font-medium text-ink underline underline-offset-4 hover:opacity-80">
            Connect accounts
          </Link>
        </div>
      )}

      <div className="panel mb-6 grid grid-cols-2 divide-y divide-line overflow-hidden sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <button
          type="button"
          onClick={() => setFilter(filter === "upcoming" ? "all" : "upcoming")}
          className={`min-w-0 p-4 text-left transition-colors duration-150 hover:bg-elev/40 sm:p-5 ${
            filter === "upcoming" ? "bg-elev/50" : ""
          }`}
        >
          <div className="text-xs font-medium text-mute">Scheduled</div>
          <div className="mt-2 font-mono text-2xl font-medium tracking-tight text-ink sm:text-3xl">
            {act.length}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter(filter === "done" ? "all" : "done")}
          className={`min-w-0 border-l border-line p-4 text-left transition-colors duration-150 hover:bg-elev/40 sm:border-l-0 sm:p-5 ${
            filter === "done" ? "bg-elev/50" : ""
          }`}
        >
          <div className="text-xs font-medium text-mute">Published</div>
          <div className="mt-2 font-mono text-2xl font-medium tracking-tight text-ink sm:text-3xl">
            {doneList.length}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter(filter === "failed" ? "all" : "failed")}
          className={`min-w-0 p-4 text-left transition-colors duration-150 hover:bg-elev/40 sm:p-5 ${
            filter === "failed" ? "bg-elev/50" : ""
          }`}
        >
          <div className="flex items-center gap-1.5 text-xs font-medium text-mute">
            <span>Failed</span>
            {failedList.length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-bad" />}
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-medium tracking-tight sm:text-3xl ${
              failedList.length > 0 ? "text-bad" : "text-ink"
            }`}
          >
            {failedList.length}
          </div>
        </button>

        <div className="min-w-0 border-l border-line p-4 sm:border-l-0 sm:p-5">
          <div className="text-xs font-medium text-mute">Next publish</div>
          {nextPost ? (
            <div className="mt-2 min-w-0">
              <div className="truncate font-mono text-lg font-medium text-ink sm:text-xl">
                {relTime(nextPost.publish_at)}
              </div>
              <div className="mt-0.5 truncate text-xs text-subtle" title={nextPost.title}>
                {nextPost.title}
              </div>
            </div>
          ) : (
            <div className="mt-2 font-mono text-2xl font-medium text-subtle sm:text-3xl">—</div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.75fr_1fr]">

        <section className="panel min-w-0 overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-line px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="no-scrollbar flex items-center gap-4 overflow-x-auto">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 py-1 text-[13px] font-medium transition-colors duration-150 ${
                    filter === t.id ? "text-ink" : "text-mute hover:text-ink"
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="font-mono text-[11px] text-subtle">{t.count}</span>
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-52">
              <Search
                size={13}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by title…"
                aria-label="Filter videos by title"
                className="inp py-1.5 pl-8 pr-7 text-sm sm:text-xs"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear filter"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-subtle hover:text-ink"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <div key={filter} className="animate-fadeIn">
            {visiblePosts.length > 0 ? (
              visiblePosts.map((p) => (
                <QueueRow key={p.id} p={p} reload={loadPosts} onEdit={setEditing} />
              ))
            ) : posts.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <p className="text-sm font-medium text-ink">No videos scheduled</p>
                <p className="mt-1 text-xs text-mute">
                  Upload a video or import from Google Drive to start your publishing schedule.
                </p>
                <Link to="/new" className="btn btn-sm mt-5">
                  Schedule video
                </Link>
              </div>
            ) : (
              <div className="px-6 py-12 text-center">
                <p className="text-sm text-mute">No matching videos.</p>
                <button
                  type="button"
                  onClick={() => {
                    setFilter("all");
                    setQuery("");
                  }}
                  className="mt-2 text-xs font-medium text-ink underline underline-offset-4"
                >
                  Clear filters
                </button>
              </div>
            )}
          </div>
        </section>

        <div className="grid min-w-0 gap-6">

          <section className="panel min-w-0 overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <h2 className="text-[13px] font-medium text-ink">Channels</h2>
              <Link to="/accounts" className="text-xs font-medium text-mute transition-colors hover:text-ink">
                Details
              </Link>
            </div>

            <div className="divide-y divide-line">

              <div className="flex items-center gap-3 px-5 py-3.5">
                {user.youtube && (user.yt_channels?.length || 0) <= 1 && yt?.avatar ? (
                  <img
                    src={yt.avatar}
                    alt={yt.title}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 shrink-0 rounded-full border border-line object-cover"
                  />
                ) : (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-bg">
                    <YT s={13} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-ink">
                      {user.youtube
                        ? (user.yt_channels?.length || 0) > 1
                          ? "YouTube"
                          : yt?.title || "YouTube"
                        : "YouTube"}
                    </span>
                    {(user.yt_channels?.length || 0) > 1 && (
                      <span className="shrink-0 rounded border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] text-mute">
                        {user.yt_channels.length} channels
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-mute">
                    {user.youtube
                      ? (user.yt_channels?.length || 0) > 1
                        ? user.yt_channels.map((c) => c.title).join(", ")
                        : [
                            yt?.handle,
                            yt?.subscribers != null ? `${fmtCompact(yt.subscribers)} subs` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Channel connected"
                      : "Not connected"}
                  </div>
                </div>
                {user.youtube ? (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-ok" title="Connected" />
                ) : (
                  <a href="/connect/google" className="btn-ghost btn-sm shrink-0">
                    Connect
                  </a>
                )}
              </div>

              <div className="flex items-center gap-3 px-5 py-3.5">
                {user.facebook && (user.fb_pages?.length || 0) <= 1 && fb?.avatar ? (
                  <img
                    src={fb.avatar}
                    alt={fb.name}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 shrink-0 rounded-full border border-line object-cover"
                  />
                ) : (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-bg">
                    <FB s={15} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-ink">
                      {user.facebook
                        ? (user.fb_pages?.length || 0) > 1
                          ? "Facebook Pages"
                          : fb?.name || user.fb_page_name || "Facebook Page"
                        : "Facebook Pages"}
                    </span>
                    {(user.fb_pages?.length || 0) > 1 && (
                      <span className="shrink-0 rounded border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] text-mute">
                        {user.fb_pages.length} Pages
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-mute">
                    {user.facebook
                      ? (user.fb_pages?.length || 0) > 1
                        ? user.fb_pages.map((p) => p.name).join(", ")
                        : [
                            fb?.category,
                            fb?.followers != null ? `${fmtCompact(fb.followers)} followers` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Page connected"
                      : "Not connected"}
                  </div>
                </div>
                {user.facebook ? (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-ok" title="Connected" />
                ) : (
                  <a href="/connect/facebook" className="btn-ghost btn-sm shrink-0">
                    Connect
                  </a>
                )}
              </div>

              <div className="flex items-center gap-3 px-5 py-3.5">
                {user.instagram && igAccounts.length <= 1 && ig?.avatar ? (
                  <img
                    src={ig.avatar}
                    alt={ig.name || ig.username || "Instagram"}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 shrink-0 rounded-full border border-line object-cover"
                  />
                ) : (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-bg">
                    <IG s={15} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-ink">
                      {user.instagram
                        ? igAccounts.length > 1
                          ? "Instagram"
                          : ig?.username
                          ? `@${ig.username}`
                          : ig?.name || "Instagram"
                        : "Instagram"}
                    </span>
                    {igAccounts.length > 1 && (
                      <span className="shrink-0 rounded border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] text-mute">
                        {igAccounts.length} accounts
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-mute">
                    {user.instagram
                      ? igAccounts.length > 1
                        ? igAccounts.map((a) => (a.username ? `@${a.username}` : a.name)).join(", ")
                        : [
                            ig?.followers != null ? `${fmtCompact(ig.followers)} followers` : null,
                            ig?.page_name ? `via ${ig.page_name}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Reels connected"
                      : "Not connected"}
                  </div>
                </div>
                {user.instagram ? (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-ok" title="Connected" />
                ) : (
                  <a href="/connect/instagram" className="btn-ghost btn-sm shrink-0">
                    Connect
                  </a>
                )}
              </div>

              <div className="flex items-center gap-3 px-5 py-3.5">
                {user.tiktok && tt?.avatar ? (
                  <img
                    src={tt.avatar}
                    alt={tt.display_name || "TikTok"}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 shrink-0 rounded-full border border-line object-cover"
                  />
                ) : (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-bg">
                    <TT s={15} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-ink">
                    {user.tiktok ? tt?.display_name || "TikTok" : "TikTok"}
                  </div>
                  <div className="truncate text-xs text-mute">
                    {user.tiktok
                      ? [
                          tt?.username,
                          tt?.followers != null ? `${fmtCompact(tt.followers)} followers` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Account connected"
                      : "Not connected"}
                  </div>
                </div>
                {user.tiktok ? (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-ok" title="Connected" />
                ) : (
                  <a href="/connect/tiktok" className="btn-ghost btn-sm shrink-0">
                    Connect
                  </a>
                )}
              </div>

              <div className="flex items-center gap-3 px-5 py-3.5">
                {user.drive && user.drive_account?.avatar ? (
                  <img
                    src={user.drive_account.avatar}
                    alt={user.drive_account.name || "Google Drive"}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 shrink-0 rounded-full border border-line object-cover"
                  />
                ) : (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-bg">
                    <GD s={15} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-ink">Google Drive</div>
                  <div className="truncate text-xs text-mute">
                    {user.drive
                      ? user.drive_account?.email || user.drive_account?.name || "Connected"
                      : "Not connected"}
                  </div>
                </div>
                {user.drive ? (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-ok" title="Connected" />
                ) : (
                  <a href="/connect/drive" className="btn-ghost btn-sm shrink-0">
                    Connect
                  </a>
                )}
              </div>
            </div>
          </section>

          <section className="panel min-w-0 p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[13px] font-medium text-ink">This week</h2>
                <p className="mt-0.5 text-xs text-mute">
                  {weekTotal} video{weekTotal === 1 ? "" : "s"} this week
                </p>
              </div>
              <Link to="/calendar" className="text-xs font-medium text-mute transition-colors hover:text-ink">
                Calendar
              </Link>
            </div>

            <div className="mt-6 flex h-32 items-end gap-2">
              {week.map((n, i) => {
                const isToday = i === todayIdx;
                const pctHeight = n === 0 ? 6 : Math.max(18, Math.round((n / maxBar) * 100));
                return (
                  <div
                    key={DAYS[i]}
                    className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
                  >
                    <span className={`font-mono text-[11px] ${n > 0 ? "text-mute" : "text-subtle/50"}`}>
                      {n}
                    </span>
                    <div className="flex h-20 w-full items-end">
                      <div
                        title={`${DAYS[i]}: ${n} video(s)`}
                        style={{ height: `${pctHeight}%` }}
                        className={`w-full rounded-[4px] transition-colors duration-150 ${
                          isToday
                            ? "bg-accent"
                            : n > 0
                            ? "bg-[#3b4254] hover:bg-[#4e576e]"
                            : "bg-elev"
                        }`}
                      />
                    </div>
                    <span className={`text-[11px] font-medium ${isToday ? "text-ink" : "text-subtle"}`}>
                      {DAYS[i][0]}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {editing && (
        <EditVideoModal
          post={editing}
          onClose={() => setEditing(null)}
          onSaved={loadPosts}
        />
      )}
    </>
  );
}
