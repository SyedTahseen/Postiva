import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertCircle, ArrowUpRight, CheckCircle2, Loader2, Plus, Trash2 } from "lucide-react";
import { api } from "../api.js";
import { useApp } from "../ctx.js";
import { Badge, FB, fmt, GD, IG, PageHead, TT, YT } from "../ui.jsx";

function fmtNum(n) {
  if (n === null || n === undefined) return "—";
  return Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

function fmtExact(n) {
  if (n === null || n === undefined) return "";
  return Intl.NumberFormat().format(n);
}

function fmtStorage(bytes) {
  if (bytes === null || bytes === undefined) return "—";
  if (bytes >= 1099511627776) return `${(bytes / 1099511627776).toFixed(2)} TB`;
  if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(1)} GB`;
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(0)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function Accounts() {
  const { user, setUser, posts, toast, confirm } = useApp();
  const [params, setParams] = useSearchParams();
  const [busyPlatform, setBusyPlatform] = useState(null);
  const autoRefreshed = useRef(false);

  const connectedMsg = params.get("connected");
  const errorMsg = params.get("error");

  useEffect(() => {
    if (autoRefreshed.current) return;
    const needsYt = user.youtube && user.yt_read && !user.yt_channel;
    const needsDrive = user.drive && !user.drive_account;
    const needsFb = user.facebook && !user.fb_page;
    const needsTt = user.tiktok && !user.tiktok_profile;
    if (needsYt || needsDrive || needsFb || needsTt) {
      autoRefreshed.current = true;
      api.refreshAccounts().then(setUser).catch(() => {});
    }
  }, [user, setUser]);

  const clearBanner = () => setParams({}, { replace: true });

  const [busyAction, setBusyAction] = useState(null);

  const handleDisconnect = async (platform, displayName) => {
    const ok = await confirm({
      title: `Disconnect ${displayName}?`,
      message: `Scheduled videos won't publish to ${displayName} until you reconnect it.`,
      confirmLabel: "Disconnect",
      danger: true,
    });
    if (!ok) return;

    setBusyPlatform(platform);
    try {
      setUser(await api.disconnect(platform));
      toast(`${displayName} disconnected.`, "info");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusyPlatform(null);
    }
  };

  const handleRemoveYoutube = async (ch) => {
    const ok = await confirm({
      title: `Remove "${ch.title}"?`,
      message: "Videos scheduled for this channel won't publish to it unless you reconnect it.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    setBusyAction(`yt:rm:${ch.id}`);
    try {
      setUser(await api.removeYoutubeChannel(ch.id));
      toast(`Removed "${ch.title}".`, "info");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusyAction(null);
    }
  };

  const yt = user.yt_channel;
  const ytChannels = user.yt_channels?.length ? user.yt_channels : yt ? [yt] : [];
  const driveAcct = user.drive_account;
  const fb = user.fb_page;
  const fbPages = user.fb_pages?.length ? user.fb_pages : fb ? [fb] : [];
  const igAccounts = user.ig_accounts || [];
  const ig = igAccounts[0] || null;
  const tt = user.tiktok_profile;
  const connectedCount =
    (user.youtube ? 1 : 0) + (user.facebook ? 1 : 0) + (user.instagram ? 1 : 0) + (user.tiktok ? 1 : 0);
  const scheduledCount = posts.filter((p) => p.status === "scheduled" || p.status === "posting").length;
  const publishedCount = posts.filter((p) => p.status === "done").length;

  return (
    <div className="max-w-4xl">
      <PageHead
        eyebrow="Accounts"
        title="Accounts & channels"
        sub="Manage your Postiva account, connected publishing channels, and Google Drive access."
      />

      {connectedMsg && (
        <div
          role="status"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ok/30 bg-ok/10 px-4 py-3 text-sm text-ok"
        >
          <div className="flex min-w-0 items-center gap-2">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{connectedMsg} connected.</span>
          </div>
          <button type="button" onClick={clearBanner} className="text-xs underline opacity-80 hover:opacity-100">
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bad/30 bg-bad/10 px-4 py-3 text-sm text-bad"
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span className="break-words">{errorMsg}</span>
          </div>
          <button type="button" onClick={clearBanner} className="text-xs underline opacity-80 hover:opacity-100">
            Dismiss
          </button>
        </div>
      )}

      <section className="panel mb-6 grid grid-cols-2 divide-y divide-line overflow-hidden sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="min-w-0 p-4 sm:p-5">
          <div className="text-xs text-mute">Account</div>
          <div className="mt-1.5 truncate text-sm font-medium text-ink">{user.username}</div>
          {user.created_at && (
            <div className="mt-0.5 truncate font-mono text-[11px] text-subtle">
              Joined {fmt(user.created_at, { month: "short", year: "numeric" })}
            </div>
          )}
        </div>

        <div className="min-w-0 border-l border-line p-4 sm:border-l-0 sm:p-5">
          <div className="text-xs text-mute">Connected</div>
          <div className="mt-1.5 font-mono text-xl font-medium text-ink">{connectedCount}/4</div>
          <div className="mt-0.5 text-[11px] text-subtle">
            {user.drive ? "Drive enabled" : "Drive not linked"}
          </div>
        </div>

        <div className="min-w-0 p-4 sm:p-5">
          <div className="text-xs text-mute">Scheduled</div>
          <div className="mt-1.5 font-mono text-xl font-medium text-ink">{scheduledCount}</div>
          <div className="mt-0.5 text-[11px] text-subtle">In queue</div>
        </div>

        <div className="min-w-0 border-l border-line p-4 sm:border-l-0 sm:p-5">
          <div className="text-xs text-mute">Published</div>
          <div className="mt-1.5 font-mono text-xl font-medium text-ink">{publishedCount}</div>
          <div className="mt-0.5 text-[11px] text-subtle">All time</div>
        </div>
      </section>

      <div className="space-y-5">

        <section className="panel overflow-hidden">
          <div className="flex flex-col justify-between gap-4 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
            <div className="flex min-w-0 items-center gap-4">
              {user.youtube && ytChannels.length === 1 && yt?.avatar ? (
                <img
                  src={yt.avatar}
                  alt={yt.title}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-full border border-line object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-bg">
                  <YT s={18} />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="truncate text-base font-medium text-ink">
                    {user.youtube && ytChannels.length === 1 && yt?.title ? yt.title : "YouTube"}
                  </h2>
                  <Badge s={user.youtube ? "connected" : "disconnected"} />
                  {ytChannels.length > 1 && (
                    <span className="rounded-full border border-line bg-bg px-2 py-0.5 font-mono text-[11px] text-mute">
                      {ytChannels.length} channels
                    </span>
                  )}
                </div>

                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-mute">
                  {user.youtube ? (
                    ytChannels.length > 1 ? (
                      <span>Choose any combination of channels when scheduling a video.</span>
                    ) : (
                      <>
                        {yt?.handle && <span className="font-mono">{yt.handle}</span>}
                        {yt?.url && (
                          <a
                            href={yt.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-accent hover:opacity-80"
                          >
                            Open channel <ArrowUpRight size={11} />
                          </a>
                        )}
                        {!yt && <span>Channel authorized for uploads</span>}
                      </>
                    )
                  ) : (
                    <span>Connect one or more YouTube channels to schedule and publish videos.</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {user.youtube ? (
                <>
                  {!user.yt_read ? (
                    <a href="/connect/google" className="btn btn-sm">
                      Reconnect for stats
                    </a>
                  ) : (
                    <a href="/connect/google" className="btn-secondary btn-sm">
                      <Plus size={13} />
                      Add channel
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={busyPlatform === "youtube"}
                    onClick={() => handleDisconnect("youtube", ytChannels.length > 1 ? "all YouTube channels" : "YouTube")}
                    className="btn-ghost btn-sm hover:border-bad/40 hover:text-bad"
                  >
                    {busyPlatform === "youtube" && <Loader2 size={13} className="animate-spin" />}
                    {ytChannels.length > 1 ? "Disconnect all" : "Disconnect"}
                  </button>
                </>
              ) : (
                <a href="/connect/google" className="btn btn-sm w-full sm:w-auto">
                  Connect YouTube
                </a>
              )}
            </div>
          </div>

          {user.youtube && ytChannels.length === 1 && (
            <div className="grid grid-cols-2 divide-x divide-line border-t border-line bg-bg/40">
              <div className="px-5 py-3.5">
                <div className="text-[11px] text-mute">Subscribers</div>
                <div className="mt-1 font-mono text-sm font-medium text-ink" title={fmtExact(yt?.subscribers)}>
                  {fmtNum(yt?.subscribers)}
                </div>
              </div>
              <div className="border-l border-line px-5 py-3.5 sm:border-l-0">
                <div className="text-[11px] text-mute">Videos</div>
                <div className="mt-1 font-mono text-sm font-medium text-ink" title={fmtExact(yt?.videos)}>
                  {fmtNum(yt?.videos)}
                </div>
              </div>
              <div className="col-span-2 px-5 py-3.5 sm:col-span-1">
                <div className="text-[11px] text-mute">Total views</div>
                <div className="mt-1 font-mono text-sm font-medium text-ink" title={fmtExact(yt?.views)}>
                  {fmtNum(yt?.views)}
                </div>
              </div>
            </div>
          )}

          {user.youtube && ytChannels.length > 1 && (
            <div className="divide-y divide-line border-t border-line">
              {ytChannels.map((ch) => {
                const removing = busyAction === `yt:rm:${ch.id}`;
                return (
                  <div
                    key={ch.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {ch.avatar ? (
                        <img
                          src={ch.avatar}
                          alt={ch.title}
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 shrink-0 rounded-full border border-line object-cover"
                        />
                      ) : (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-bg">
                          <YT s={13} />
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-ink">{ch.title}</div>
                        <div className="truncate text-xs text-mute">
                          {[
                            ch.handle,
                            ch.subscribers != null ? `${fmtNum(ch.subscribers)} subs` : null,
                            ch.videos != null ? `${fmtNum(ch.videos)} videos` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Authorized channel"}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {ch.url && (
                        <a
                          href={ch.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${ch.title}`}
                          title="Open channel"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-elev hover:text-ink"
                        >
                          <ArrowUpRight size={14} />
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => handleRemoveYoutube(ch)}
                        aria-label={`Remove ${ch.title}`}
                        title="Remove channel"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-elev hover:text-bad disabled:opacity-50"
                      >
                        {removing ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="panel overflow-hidden">
          <div className="flex flex-col justify-between gap-4 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
            <div className="flex min-w-0 items-center gap-4">
              {user.facebook && fbPages.length === 1 && fb?.avatar ? (
                <img
                  src={fb.avatar}
                  alt={fb.name}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-full border border-line object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-bg">
                  <FB s={20} />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="truncate text-base font-medium text-ink">
                    {user.facebook && fbPages.length === 1
                      ? fb?.name || user.fb_page_name || "Facebook Page"
                      : "Facebook Pages"}
                  </h2>
                  <Badge s={user.facebook ? "connected" : "disconnected"} />
                  {fbPages.length > 1 && (
                    <span className="rounded-full border border-line bg-bg px-2 py-0.5 font-mono text-[11px] text-mute">
                      {fbPages.length} Pages · {fbPages.filter((p) => p.can_publish !== false).length} publishable
                    </span>
                  )}
                  {fbPages.length === 1 && fb && (
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                        fb.can_publish === false
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                          : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      }`}
                    >
                      {fb.can_publish === false ? "View only" : "Publish access"}
                    </span>
                  )}
                  {fbPages.length === 1 && fb?.source === "business_portfolio" && (
                    <span className="rounded-full border border-line bg-bg px-2 py-0.5 font-mono text-[10px] text-mute">
                      {fb.business_name ? `Portfolio: ${fb.business_name}` : "Business Portfolio"}
                    </span>
                  )}
                  {fbPages.length === 1 && fb?.access_type === "partial" && (
                    <span className="rounded-full border border-line bg-bg px-2 py-0.5 font-mono text-[10px] text-subtle">
                      Partial access
                    </span>
                  )}
                </div>

                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-mute">
                  {user.facebook ? (
                    fbPages.length > 1 ? (
                      <span>Includes direct Page roles and Meta Business Portfolio assignments.</span>
                    ) : (
                      <>
                        {fb?.category && <span>{fb.category}</span>}
                        {fb?.can_publish === false && (
                          <span className="text-amber-300/90">
                            Viewing access only — ask a Business admin for Create Content permission to publish.
                          </span>
                        )}
                        {fb?.link && (
                          <a
                            href={fb.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-accent hover:opacity-80"
                          >
                            Open Page <ArrowUpRight size={11} />
                          </a>
                        )}
                        {!fb && <span>Page authorized for publishing</span>}
                      </>
                    )
                  ) : (
                    <span>Publish posts, photos, and videos to Pages you manage directly or via Meta Business Portfolio.</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {user.facebook ? (
                <>
                  <a href="/connect/facebook" className="btn-secondary btn-sm">
                    Manage Pages
                  </a>
                  <button
                    type="button"
                    disabled={busyPlatform === "facebook"}
                    onClick={() => handleDisconnect("facebook", fbPages.length > 1 ? "all Facebook Pages" : "Facebook Page")}
                    className="btn-ghost btn-sm hover:border-bad/40 hover:text-bad"
                  >
                    {busyPlatform === "facebook" && <Loader2 size={13} className="animate-spin" />}
                    Disconnect
                  </button>
                </>
              ) : (
                <a href="/connect/facebook" className="btn btn-sm w-full sm:w-auto">
                  Connect Facebook
                </a>
              )}
            </div>
          </div>

          {user.facebook && fbPages.length === 1 && (
            <div className="grid grid-cols-2 divide-x divide-line border-t border-line bg-bg/40">
              <div className="px-5 py-3.5">
                <div className="text-[11px] text-mute">Followers</div>
                <div className="mt-1 font-mono text-sm font-medium text-ink" title={fmtExact(fb?.followers)}>
                  {fmtNum(fb?.followers)}
                </div>
              </div>
              <div className="border-l border-line px-5 py-3.5 sm:border-l-0">
                <div className="text-[11px] text-mute">Page likes</div>
                <div className="mt-1 font-mono text-sm font-medium text-ink" title={fmtExact(fb?.likes)}>
                  {fmtNum(fb?.likes)}
                </div>
              </div>
              <div className="col-span-2 px-5 py-3.5 sm:col-span-1">
                <div className="text-[11px] text-mute">Page ID</div>
                <div className="mt-1 truncate font-mono text-xs text-ink/85">{fb?.id || "—"}</div>
              </div>
            </div>
          )}

          {user.facebook && fbPages.length > 1 && (
            <div className="divide-y divide-line border-t border-line">
              {fbPages.map((pg) => (
                <div
                  key={pg.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {pg.avatar ? (
                      <img
                        src={pg.avatar}
                        alt={pg.name}
                        referrerPolicy="no-referrer"
                        className="h-9 w-9 shrink-0 rounded-full border border-line object-cover"
                      />
                    ) : (
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-bg">
                        <FB s={15} />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-ink">{pg.name}</span>
                        <span
                          className={`rounded-full border px-1.5 py-0.5 font-mono text-[10px] leading-none ${
                            pg.can_publish === false
                              ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                              : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                          }`}
                        >
                          {pg.can_publish === false ? "View only" : "Publish"}
                        </span>
                        {pg.source === "business_portfolio" && (
                          <span className="rounded-full border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] leading-none text-mute">
                            {pg.business_name || "Business Portfolio"}
                          </span>
                        )}
                        {pg.access_type === "partial" && (
                          <span className="rounded-full border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] leading-none text-subtle">
                            Partial
                          </span>
                        )}
                      </div>
                      <div className="truncate text-xs text-mute">
                        {[
                          pg.category,
                          pg.followers != null ? `${fmtNum(pg.followers)} followers` : null,
                          pg.likes != null ? `${fmtNum(pg.likes)} likes` : null,
                          pg.can_publish === false ? "Ask admin for Create Content to publish" : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || `Page ID ${pg.id}`}
                      </div>
                    </div>
                  </div>

                  {pg.link && (
                    <a
                      href={pg.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${pg.name}`}
                      title="Open Page"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-elev hover:text-ink"
                    >
                      <ArrowUpRight size={14} />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel overflow-hidden">
          <div className="flex flex-col justify-between gap-4 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
            <div className="flex min-w-0 items-center gap-4">
              {user.instagram && igAccounts.length === 1 && ig?.avatar ? (
                <img
                  src={ig.avatar}
                  alt={ig.name || ig.username || "Instagram"}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-full border border-line object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-bg">
                  <IG s={20} />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="truncate text-base font-medium text-ink">
                    {user.instagram && igAccounts.length === 1
                      ? ig?.name || (ig?.username ? `@${ig.username}` : "Instagram")
                      : "Instagram"}
                  </h2>
                  <Badge s={user.instagram ? "connected" : "disconnected"} />
                  {igAccounts.length > 1 && (
                    <span className="rounded-full border border-line bg-bg px-2 py-0.5 font-mono text-[11px] text-mute">
                      {igAccounts.length} accounts · {igAccounts.filter((a) => a.can_publish !== false).length} publishable
                    </span>
                  )}
                  {igAccounts.length === 1 && ig && (
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                        ig.can_publish === false
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                          : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      }`}
                    >
                      {ig.can_publish === false ? "View only" : "Publish access"}
                    </span>
                  )}
                  {igAccounts.length === 1 && ig?.source === "business_portfolio" && (
                    <span className="rounded-full border border-line bg-bg px-2 py-0.5 font-mono text-[10px] text-mute">
                      {ig.business_name ? `Portfolio: ${ig.business_name}` : "Business Portfolio"}
                    </span>
                  )}
                  {igAccounts.length === 1 && ig?.access_type === "partial" && (
                    <span className="rounded-full border border-line bg-bg px-2 py-0.5 font-mono text-[10px] text-subtle">
                      Partial access
                    </span>
                  )}
                </div>

                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-mute">
                  {user.instagram ? (
                    igAccounts.length > 1 ? (
                      <span>Includes direct Page links and Meta Business Portfolio Instagram accounts.</span>
                    ) : (
                      <>
                        {ig?.username && <span className="font-mono">@{ig.username}</span>}
                        {ig?.can_publish === false && (
                          <span className="text-amber-300/90">
                            Viewing access only — ask a Business admin for content publishing access.
                          </span>
                        )}
                        {ig?.url && (
                          <a
                            href={ig.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-accent hover:opacity-80"
                          >
                            Open profile <ArrowUpRight size={11} />
                          </a>
                        )}
                        {!ig && <span>Account authorized for publishing</span>}
                      </>
                    )
                  ) : (
                    <span>Publish images, Reels, and carousels to Instagram Business or Creator accounts via Pages or Business Portfolio.</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {user.instagram ? (
                <>
                  <a href="/connect/instagram" className="btn-secondary btn-sm">
                    Manage accounts
                  </a>
                  <button
                    type="button"
                    disabled={busyPlatform === "instagram"}
                    onClick={() =>
                      handleDisconnect(
                        "instagram",
                        igAccounts.length > 1 ? "all Instagram accounts" : "Instagram"
                      )
                    }
                    className="btn-ghost btn-sm hover:border-bad/40 hover:text-bad"
                  >
                    {busyPlatform === "instagram" && <Loader2 size={13} className="animate-spin" />}
                    Disconnect
                  </button>
                </>
              ) : (
                <a href="/connect/instagram" className="btn btn-sm w-full sm:w-auto">
                  Connect Instagram
                </a>
              )}
            </div>
          </div>

          {user.instagram && igAccounts.length === 1 && (
            <div className="grid grid-cols-2 divide-x divide-line border-t border-line bg-bg/40">
              <div className="px-5 py-3.5">
                <div className="text-[11px] text-mute">Followers</div>
                <div className="mt-1 font-mono text-sm font-medium text-ink" title={fmtExact(ig?.followers)}>
                  {fmtNum(ig?.followers)}
                </div>
              </div>
              <div className="border-l border-line px-5 py-3.5 sm:border-l-0">
                <div className="text-[11px] text-mute">Posts</div>
                <div className="mt-1 font-mono text-sm font-medium text-ink" title={fmtExact(ig?.media_count)}>
                  {fmtNum(ig?.media_count)}
                </div>
              </div>
              <div className="col-span-2 px-5 py-3.5 sm:col-span-1">
                <div className="text-[11px] text-mute">Linked Facebook Page</div>
                <div className="mt-1 truncate text-xs text-ink/85">{ig?.page_name || ig?.business_name || "—"}</div>
              </div>
            </div>
          )}

          {user.instagram && igAccounts.length > 1 && (
            <div className="divide-y divide-line border-t border-line">
              {igAccounts.map((acct) => (
                <div
                  key={acct.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {acct.avatar ? (
                      <img
                        src={acct.avatar}
                        alt={acct.name || acct.username}
                        referrerPolicy="no-referrer"
                        className="h-9 w-9 shrink-0 rounded-full border border-line object-cover"
                      />
                    ) : (
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-bg">
                        <IG s={15} />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-ink">
                          {acct.username ? `@${acct.username}` : acct.name}
                        </span>
                        <span
                          className={`rounded-full border px-1.5 py-0.5 font-mono text-[10px] leading-none ${
                            acct.can_publish === false
                              ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                              : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                          }`}
                        >
                          {acct.can_publish === false ? "View only" : "Publish"}
                        </span>
                        {acct.source === "business_portfolio" && (
                          <span className="rounded-full border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] leading-none text-mute">
                            {acct.business_name || "Business Portfolio"}
                          </span>
                        )}
                        {acct.access_type === "partial" && (
                          <span className="rounded-full border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] leading-none text-subtle">
                            Partial
                          </span>
                        )}
                      </div>
                      <div className="truncate text-xs text-mute">
                        {[
                          acct.name && acct.username && acct.name !== `@${acct.username}` ? acct.name : null,
                          acct.followers != null ? `${fmtNum(acct.followers)} followers` : null,
                          acct.media_count != null ? `${fmtNum(acct.media_count)} posts` : null,
                          acct.page_name ? `via ${acct.page_name}` : null,
                          acct.can_publish === false ? "Ask admin for publish access" : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || `Account ID ${acct.id}`}
                      </div>
                    </div>
                  </div>

                  {acct.url && (
                    <a
                      href={acct.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${acct.username ? `@${acct.username}` : acct.name}`}
                      title="Open profile"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-elev hover:text-ink"
                    >
                      <ArrowUpRight size={14} />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel overflow-hidden">
          <div className="flex flex-col justify-between gap-4 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
            <div className="flex min-w-0 items-center gap-4">
              {user.tiktok && tt?.avatar ? (
                <img
                  src={tt.avatar}
                  alt={tt.display_name || "TikTok"}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-full border border-line object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-bg">
                  <TT s={22} />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="truncate text-base font-medium text-ink">
                    {user.tiktok ? tt?.display_name || "TikTok" : "TikTok"}
                  </h2>
                  <Badge s={user.tiktok ? "connected" : "disconnected"} />
                </div>

                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-mute">
                  {user.tiktok ? (
                    <>
                      {tt?.username && <span className="font-mono">{tt.username}</span>}
                      {tt?.url && (
                        <a
                          href={tt.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-accent hover:opacity-80"
                        >
                          Open profile <ArrowUpRight size={11} />
                        </a>
                      )}
                      {!tt && <span>Account authorized for uploads</span>}
                    </>
                  ) : (
                    <span>Publish scheduled videos directly to your TikTok account or TikTok Drafts.</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {user.tiktok ? (
                <button
                  type="button"
                  disabled={busyPlatform === "tiktok"}
                  onClick={() => handleDisconnect("tiktok", "TikTok")}
                  className="btn-ghost btn-sm hover:border-bad/40 hover:text-bad"
                >
                  {busyPlatform === "tiktok" && <Loader2 size={13} className="animate-spin" />}
                  Disconnect
                </button>
              ) : (
                <a href="/connect/tiktok" className="btn btn-sm w-full sm:w-auto">
                  Connect TikTok
                </a>
              )}
            </div>
          </div>

          {user.tiktok && (
            <div className="grid grid-cols-2 divide-y divide-line border-t border-line bg-bg/40 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="px-5 py-3.5">
                <div className="text-[11px] text-mute">Followers</div>
                <div className="mt-1 font-mono text-sm font-medium text-ink" title={fmtExact(tt?.followers)}>
                  {fmtNum(tt?.followers)}
                </div>
              </div>
              <div className="border-l border-line px-5 py-3.5 sm:border-l-0">
                <div className="text-[11px] text-mute">Likes</div>
                <div className="mt-1 font-mono text-sm font-medium text-ink" title={fmtExact(tt?.likes)}>
                  {fmtNum(tt?.likes)}
                </div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-[11px] text-mute">Videos</div>
                <div className="mt-1 font-mono text-sm font-medium text-ink" title={fmtExact(tt?.videos)}>
                  {fmtNum(tt?.videos)}
                </div>
              </div>
              <div className="border-l border-line px-5 py-3.5 sm:border-l-0">
                <div className="text-[11px] text-mute">Handle</div>
                <div className="mt-1 truncate font-mono text-xs text-ink/85">{tt?.username || "—"}</div>
              </div>
            </div>
          )}
        </section>

        <div className="pt-2">
          <div className="eyebrow mb-3">Media source</div>
          <section className="panel overflow-hidden">
            <div className="flex flex-col justify-between gap-4 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
              <div className="flex min-w-0 items-center gap-4">
                {user.drive && driveAcct?.avatar ? (
                  <img
                    src={driveAcct.avatar}
                    alt={driveAcct.name || "Google Drive"}
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 shrink-0 rounded-full border border-line object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-bg">
                    <GD s={22} />
                  </div>
                )}

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="truncate text-base font-medium text-ink">Google Drive</h2>
                    <Badge s={user.drive ? "connected" : "disconnected"} />
                  </div>

                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-mute">
                    {user.drive ? (
                      <>
                        {driveAcct?.name && <span className="text-ink/90">{driveAcct.name}</span>}
                        {driveAcct?.email && <span className="font-mono">{driveAcct.email}</span>}
                        {!driveAcct && <span>Read-only video access authorized</span>}
                      </>
                    ) : (
                      <span>
                        Connect Google Drive independently from YouTube to schedule videos directly from Drive without using server storage.
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {user.drive ? (
                  <>
                    <a href="/connect/drive" className="btn-secondary btn-sm">
                      Switch account
                    </a>
                    <button
                      type="button"
                      disabled={busyPlatform === "drive"}
                      onClick={() => handleDisconnect("drive", "Google Drive")}
                      className="btn-ghost btn-sm hover:border-bad/40 hover:text-bad"
                    >
                      {busyPlatform === "drive" && <Loader2 size={13} className="animate-spin" />}
                      Disconnect
                    </button>
                  </>
                ) : (
                  <a href="/connect/drive" className="btn btn-sm w-full sm:w-auto">
                    Connect Google Drive
                  </a>
                )}
              </div>
            </div>

            {user.drive && (
              <div className="grid grid-cols-2 divide-x divide-line border-t border-line bg-bg/40">
                <div className="px-5 py-3.5">
                  <div className="text-[11px] text-mute">Google account</div>
                  <div className="mt-1 truncate font-mono text-xs text-ink">
                    {driveAcct?.email || driveAcct?.name || "Connected"}
                  </div>
                </div>
                <div className="px-5 py-3.5">
                  <div className="text-[11px] text-mute">Drive storage</div>
                  <div className="mt-1 font-mono text-sm font-medium text-ink">
                    {driveAcct?.storage_used != null
                      ? driveAcct.storage_limit
                        ? `${fmtStorage(driveAcct.storage_used)} / ${fmtStorage(driveAcct.storage_limit)}`
                        : fmtStorage(driveAcct.storage_used)
                      : "—"}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-subtle">
        YouTube channels and Google Drive are connected independently—adding YouTube channels from other Google
        accounts will never replace your connected Google Drive.
      </p>
    </div>
  );
}
