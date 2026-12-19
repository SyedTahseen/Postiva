import { useEffect, useState } from "react";
import { AlertCircle, Check, Eye, FileVideo, HardDrive, ImagePlus, Link2, Loader2, Trash2, Upload, X } from "lucide-react";
import { api, updatePostForm } from "../api.js";
import { useApp } from "../ctx.js";
import { FB, FormatBadge, IG, PostTypeBadge, TT, YT, detectVideoFormat, thumbBoxClass } from "../ui.jsx";
import DrivePicker from "./DrivePicker.jsx";

const isPublishable = (acct) => Boolean(acct && acct.can_publish !== false);

function MetaAccessPills({ acct }) {
  if (!acct) return null;
  const canPub = isPublishable(acct);
  const fromBiz = acct.source === "business_portfolio";
  const isPartial = acct.access_type === "partial";
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1">
      <span
        className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium leading-none ${
          canPub
            ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
            : "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30"
        }`}
      >
        {!canPub && <Eye size={9} aria-hidden="true" />}
        {canPub ? "Publish" : "View only"}
      </span>
      {fromBiz && (
        <span
          className="inline-flex max-w-[140px] items-center truncate rounded bg-elev px-1.5 py-0.5 text-[10px] leading-none text-mute ring-1 ring-line"
          title={acct.business_name || "Meta Business Portfolio"}
        >
          {acct.business_name || "Business Portfolio"}
        </span>
      )}
      {isPartial && (
        <span className="inline-flex items-center rounded bg-elev px-1.5 py-0.5 text-[10px] leading-none text-mute ring-1 ring-line">
          Partial
        </span>
      )}
    </span>
  );
}

const p2 = (n) => String(n).padStart(2, "0");
const ALLOWED_EXT = [".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v"];
const ALLOWED_THUMB_EXT = [".jpg", ".jpeg", ".png", ".webp"];
const MAX_THUMB_BYTES = 2 * 1024 * 1024;

function formatBytes(b) {
  if (!Number.isFinite(b) || b <= 0) return "";
  if (b >= 1048576) return `${(b / 1048576).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(b / 1024))} KB`;
}

function toLocalDate(d) {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}
function toLocalTime(d) {
  return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

export default function EditVideoModal({ post, onClose, onSaved }) {
  const { user, toast } = useApp();
  const initialWhen = new Date(post.publish_at + "Z");

  const postType = post.post_type || "video";
  const carouselHasVideo =
    postType === "carousel" &&
    Array.isArray(post.media_items) &&
    post.media_items.some((it) => it.kind === "video");
  const allowsYt = postType === "video";
  const allowsTt = postType === "video";
  const allowsIg = postType === "video" || postType === "image" || postType === "carousel";
  const allowsFb = !carouselHasVideo;

  const [title, setTitle] = useState(post.title || "");
  const [description, setDescription] = useState(post.description || "");
  const [fbLink, setFbLink] = useState(post.fb_link || "");
  const [date, setDate] = useState(() => toLocalDate(initialWhen));
  const [time, setTime] = useState(() => toLocalTime(initialWhen));
  const ytChannels = user.yt_channels?.length ? user.yt_channels : user.yt_channel ? [user.yt_channel] : [];
  const fbPages = user.fb_pages?.length ? user.fb_pages : user.fb_page ? [user.fb_page] : [];
  const igAccounts = user.ig_accounts || [];
  const publishableFbPages = fbPages.filter(isPublishable);
  const publishableIgAccounts = igAccounts.filter(isPublishable);
  const validYtIds = new Set(ytChannels.map((c) => c.id));
  const validFbIds = new Set(publishableFbPages.map((p) => p.id));
  const validIgIds = new Set(publishableIgAccounts.map((a) => a.id));

  const [selectedYtIds, setSelectedYtIds] = useState(() => {
    if (!allowsYt) return [];
    if (post.yt_targets?.length) return post.yt_targets.map((t) => t.id).filter((id) => validYtIds.has(id));
    if (post.yt_channel_id && validYtIds.has(post.yt_channel_id)) return [post.yt_channel_id];
    if ((post.platforms || []).includes("youtube") && ytChannels[0]) return [ytChannels[0].id];
    return [];
  });
  const [selectedFbIds, setSelectedFbIds] = useState(() => {
    if (!allowsFb) return [];
    if (post.fb_targets?.length) return post.fb_targets.map((t) => t.id).filter((id) => validFbIds.has(id));
    if (post.fb_page_id && validFbIds.has(post.fb_page_id)) return [post.fb_page_id];
    if ((post.platforms || []).includes("facebook") && publishableFbPages[0]) return [publishableFbPages[0].id];
    return [];
  });
  const [selectedIgIds, setSelectedIgIds] = useState(() => {
    if (!allowsIg) return [];
    if (post.ig_targets?.length) return post.ig_targets.map((t) => t.id).filter((id) => validIgIds.has(id));
    if ((post.platforms || []).includes("instagram") && publishableIgAccounts[0]) return [publishableIgAccounts[0].id];
    return [];
  });
  const [igShareToFeed, setIgShareToFeed] = useState(() =>
    post.ig_share_to_feed === undefined ? true : Boolean(post.ig_share_to_feed)
  );
  const [tiktokOn, setTiktokOn] = useState(() => allowsTt && (post.platforms || []).includes("tiktok"));
  const [tiktokPrivacy, setTiktokPrivacy] = useState(post.tiktok_privacy || "PUBLIC_TO_EVERYONE");

  const toggleYtId = (id) =>
    setSelectedYtIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const toggleFbId = (id) =>
    setSelectedFbIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const toggleIgId = (id) =>
    setSelectedIgIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const effYtIds = allowsYt ? selectedYtIds : [];
  const effFbIds = allowsFb ? selectedFbIds : [];
  const effIgIds = allowsIg ? selectedIgIds : [];
  const effTiktokOn = allowsTt && tiktokOn;
  const selectedTotal = effYtIds.length + effFbIds.length + effIgIds.length + (effTiktokOn ? 1 : 0);

  const [replaceMode, setReplaceMode] = useState("keep");
  const [file, setFile] = useState(null);
  const [fileMeta, setFileMeta] = useState(null);
  const [driveFile, setDriveFile] = useState(null);
  const [thumbFile, setThumbFile] = useState(null);
  const [thumbPreviewUrl, setThumbPreviewUrl] = useState(null);
  const [thumbDims, setThumbDims] = useState(null);
  const [removeThumb, setRemoveThumb] = useState(false);
  const [pct, setPct] = useState(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!file) {
      setFileMeta(null);
      return;
    }
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      setFileMeta({
        width: v.videoWidth || null,
        height: v.videoHeight || null,
        duration_sec: Number.isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration) : null,
      });
      URL.revokeObjectURL(url);
    };
    v.onerror = () => URL.revokeObjectURL(url);
    v.src = url;
    return () => {
      v.onloadedmetadata = null;
      v.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    if (!thumbFile) {
      setThumbPreviewUrl(null);
      setThumbDims(null);
      return;
    }
    const url = URL.createObjectURL(thumbFile);
    setThumbPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [thumbFile]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  const applyPreset = (type) => {
    const d = new Date();
    if (type === "15m") d.setMinutes(d.getMinutes() + 15);
    else if (type === "1h") d.setHours(d.getHours() + 1);
    else if (type === "tmrw9") {
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
    } else if (type === "tmrw18") {
      d.setDate(d.getDate() + 1);
      d.setHours(18, 0, 0, 0);
    }
    setDate(toLocalDate(d));
    setTime(toLocalTime(d));
  };

  const pickFile = (v) => {
    if (!v) return;
    const dot = v.name.lastIndexOf(".");
    const ext = dot >= 0 ? v.name.slice(dot).toLowerCase() : "";
    if (!ALLOWED_EXT.includes(ext)) {
      setErr("Unsupported video format. Choose MP4, MOV, AVI, MKV, WEBM, or M4V.");
      return;
    }
    setErr("");
    setFile(v);
  };

  const pickThumb = (img) => {
    if (!img) return;
    const dot = img.name.lastIndexOf(".");
    const ext = dot >= 0 ? img.name.slice(dot).toLowerCase() : "";
    if (!ALLOWED_THUMB_EXT.includes(ext)) {
      setErr("Unsupported thumbnail format. Choose JPG, PNG, or WEBP.");
      return;
    }
    if (img.size > MAX_THUMB_BYTES) {
      setErr("Thumbnail must be 2 MB or smaller.");
      return;
    }
    setErr("");
    setThumbFile(img);
    setRemoveThumb(false);
  };

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    const platforms = [];
    if (effYtIds.length > 0) platforms.push("youtube");
    if (effFbIds.length > 0) platforms.push("facebook");
    if (effIgIds.length > 0) platforms.push("instagram");
    if (effTiktokOn) platforms.push("tiktok");
    const when = new Date(`${date}T${time}`);

    if (!title.trim()) return setErr("Add a title.");
    if (!platforms.length) return setErr("Pick at least one compatible destination with publishing access.");
    if (Number.isNaN(when.getTime())) return setErr("Pick a valid date and time.");
    if (postType === "video") {
      if (replaceMode === "upload" && !file) return setErr("Choose a replacement video file or switch back to Keep current.");
      if (replaceMode === "drive" && !driveFile) return setErr("Select a Google Drive video or switch back to Keep current.");
    }
    if (postType === "text" && !description.trim() && !fbLink.trim()) {
      return setErr("Write a post message or add a link URL.");
    }

    setSaving(true);
    try {
      const needsMultipart = postType === "video" && ((replaceMode === "upload" && file) || Boolean(thumbFile));
      if (needsMultipart) {
        const fd = new FormData();
        fd.append("title", title.trim());
        fd.append("description", description);
        platforms.forEach((p) => fd.append("platforms", p));
        effYtIds.forEach((id) => fd.append("yt_channel_ids", id));
        effFbIds.forEach((id) => fd.append("fb_page_ids", id));
        effIgIds.forEach((id) => fd.append("ig_account_ids", id));
        if (effIgIds.length > 0 && postType === "video") fd.append("ig_share_to_feed", igShareToFeed ? "true" : "false");
        if (effTiktokOn) fd.append("tiktok_privacy", tiktokPrivacy);
        fd.append("publish_at_utc", when.toISOString());
        if (replaceMode === "upload" && file) {
          fd.append("video", file);
          if (fileMeta?.width && fileMeta?.height) {
            fd.append("video_width", String(fileMeta.width));
            fd.append("video_height", String(fileMeta.height));
          }
          if (fileMeta?.duration_sec) {
            fd.append("duration_sec", String(fileMeta.duration_sec));
          }
          fd.append("video_format", activeFormat);
        } else if (replaceMode === "drive" && driveFile) {
          fd.append("drive_file_id", driveFile.id);
          if (driveFile.width && driveFile.height) {
            fd.append("video_width", String(driveFile.width));
            fd.append("video_height", String(driveFile.height));
          }
          if (driveFile.duration_sec) {
            fd.append("duration_sec", String(driveFile.duration_sec));
          }
        }
        if (thumbFile) {
          fd.append("thumbnail", thumbFile);
        } else if (removeThumb) {
          fd.append("remove_thumbnail", "true");
        }
        setPct(0);
        await updatePostForm(post.id, fd, setPct);
      } else {
        const payload = {
          title: title.trim(),
          description,
          platforms,
          yt_channel_ids: effYtIds,
          fb_page_ids: effFbIds,
          ig_account_ids: effIgIds,
          publish_at_utc: when.toISOString(),
        };
        if (postType === "text") {
          payload.fb_link = fbLink.trim();
        }
        if (effIgIds.length > 0 && postType === "video") {
          payload.ig_share_to_feed = igShareToFeed;
        }
        if (effTiktokOn) {
          payload.tiktok_privacy = tiktokPrivacy;
        }
        if (postType === "video" && replaceMode === "drive" && driveFile) {
          payload.drive_file_id = driveFile.id;
          if (driveFile.width && driveFile.height) {
            payload.video_width = driveFile.width;
            payload.video_height = driveFile.height;
          }
          if (driveFile.duration_sec) {
            payload.duration_sec = driveFile.duration_sec;
          }
        }
        if (postType === "video" && removeThumb) {
          payload.remove_thumbnail = true;
        }
        await api.updatePost(post.id, payload);
      }
      await onSaved();
      toast(`Updated "${title.trim()}".`);
      onClose();
    } catch (x) {
      setErr(x.message);
      setPct(null);
      setSaving(false);
    }
  };

  const effectiveThumbUrl = thumbPreviewUrl || (!removeThumb ? post.thumbnail_url : null);
  const activeWidth =
    replaceMode === "upload" && file
      ? fileMeta?.width
      : replaceMode === "drive" && driveFile
      ? driveFile.width
      : post.video_width;
  const activeHeight =
    replaceMode === "upload" && file
      ? fileMeta?.height
      : replaceMode === "drive" && driveFile
      ? driveFile.height
      : post.video_height;
  const activeFormat = detectVideoFormat(
    activeWidth,
    activeHeight,
    replaceMode === "keep" ? post.video_format : replaceMode === "drive" ? driveFile?.format : null,
    post.platforms
  );
  const thumbFormat = detectVideoFormat(thumbDims?.width, thumbDims?.height, activeFormat);

  const busy = saving;

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fadeIn items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      onClick={() => !busy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-video-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-lg animate-modalIn flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="edit-video-title" className="text-base font-medium text-ink">
                {postType === "video" ? "Edit scheduled video" : "Edit scheduled post"}
              </h2>
              <PostTypeBadge postType={postType} videoFormat={activeFormat} mediaCount={post.media_count} />
              {postType === "video" && <FormatBadge format={activeFormat} showRatio />}
            </div>
            {post.original_name && (
              <p className="mt-0.5 truncate text-xs text-mute">
                Current file: {post.original_name}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-mute transition-colors hover:bg-elev hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={submit} className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="lbl mb-0" htmlFor="edit-title">
                Title*
              </label>
              <span className="font-mono text-[11px] text-subtle">{title.length}/100</span>
            </div>
            <input
              id="edit-title"
              className="inp"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={100}
              required
              disabled={busy}
            />
          </div>

          <div>
            <label className="lbl" htmlFor="edit-desc">
              {postType === "text" ? "Post message" : "Description / Caption"}
            </label>
            <textarea
              id="edit-desc"
              className="inp min-h-[80px] resize-y"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={busy}
              maxLength={5000}
              placeholder={postType === "text" ? "Write your Facebook post…" : "Optional description…"}
            />
          </div>

          {postType === "text" && (
            <div>
              <label className="lbl" htmlFor="edit-fb-link">
                Link URL (optional)
              </label>
              <div className="relative">
                <Link2 size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
                <input
                  id="edit-fb-link"
                  type="url"
                  className="inp pl-9"
                  value={fbLink}
                  onChange={(e) => setFbLink(e.target.value)}
                  disabled={busy}
                  placeholder="https://example.com/article"
                />
              </div>
            </div>
          )}

          <div>
            <span className="lbl">
              Post to*{selectedTotal > 0 ? ` (${selectedTotal} selected)` : ""}
            </span>

            <div className="space-y-3">
              {ytChannels.length > 1 && allowsYt && (
                <div className="rounded-lg border border-line bg-bg p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                      <YT s={13} />
                      YouTube channels
                      {selectedYtIds.length > 0 && (
                        <span className="font-mono text-[11px] text-mute">
                          ({selectedYtIds.length}/{ytChannels.length})
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setSelectedYtIds(
                          selectedYtIds.length === ytChannels.length ? [] : ytChannels.map((c) => c.id)
                        )
                      }
                      className="text-[11px] font-medium text-mute underline underline-offset-2 hover:text-ink"
                    >
                      {selectedYtIds.length === ytChannels.length ? "Clear" : "Select all"}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {ytChannels.map((ch) => {
                      const checked = selectedYtIds.includes(ch.id);
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          disabled={busy}
                          onClick={() => toggleYtId(ch.id)}
                          aria-pressed={checked}
                          className={`flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                            checked
                              ? "border-ink/60 bg-elev"
                              : "border-line bg-panel hover:border-subtle"
                          }`}
                        >
                          {ch.avatar ? (
                            <img
                              src={ch.avatar}
                              alt={ch.title}
                              referrerPolicy="no-referrer"
                              className="h-5 w-5 shrink-0 rounded-full border border-line object-cover"
                            />
                          ) : (
                            <YT s={13} />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-medium text-ink">{ch.title}</span>
                            {ch.handle && (
                              <span className="block truncate font-mono text-[10px] text-mute">{ch.handle}</span>
                            )}
                          </span>
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? "border-white bg-white text-[#0c0d0f]"
                                : "border-line bg-bg text-transparent"
                            }`}
                          >
                            <Check size={11} strokeWidth={3} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {fbPages.length > 1 && (
                <div className="rounded-lg border border-line bg-bg p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                      <FB s={14} />
                      Facebook Pages
                      <span className="font-mono text-[11px] text-mute">
                        ({effFbIds.length}/{publishableFbPages.length} publishable)
                      </span>
                    </span>
                    {allowsFb && publishableFbPages.length > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setSelectedFbIds(
                            effFbIds.length === publishableFbPages.length
                              ? []
                              : publishableFbPages.map((p) => p.id)
                          )
                        }
                        className="text-[11px] font-medium text-mute underline underline-offset-2 hover:text-ink"
                      >
                        {effFbIds.length === publishableFbPages.length ? "Clear" : "Select all"}
                      </button>
                    )}
                  </div>
                  {carouselHasVideo && (
                    <p className="mb-2 text-[11px] text-amber-300">
                      Facebook multi-photo carousels support images only.
                    </p>
                  )}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {fbPages.map((pg) => {
                      const canPub = isPublishable(pg);
                      const disabled = busy || !allowsFb || !canPub;
                      const checked = allowsFb && canPub && selectedFbIds.includes(pg.id);
                      return (
                        <button
                          key={pg.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => toggleFbId(pg.id)}
                          aria-pressed={checked}
                          title={!canPub ? "Viewing access only — ask a Business admin for Create Content" : undefined}
                          className={`flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                            !allowsFb || !canPub
                              ? "cursor-not-allowed border-line/60 bg-bg/40 opacity-60"
                              : checked
                              ? "border-ink/60 bg-elev"
                              : "border-line bg-panel hover:border-subtle"
                          }`}
                        >
                          {pg.avatar ? (
                            <img
                              src={pg.avatar}
                              alt={pg.name}
                              referrerPolicy="no-referrer"
                              className="h-5 w-5 shrink-0 rounded-full border border-line object-cover"
                            />
                          ) : (
                            <FB s={14} />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-medium text-ink">{pg.name}</span>
                            {pg.category && (
                              <span className="block truncate text-[10px] text-mute">{pg.category}</span>
                            )}
                            <MetaAccessPills acct={pg} />
                          </span>
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? "border-white bg-white text-[#0c0d0f]"
                                : "border-line bg-bg text-transparent"
                            }`}
                          >
                            <Check size={11} strokeWidth={3} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {igAccounts.length > 1 && allowsIg && (
                <div className="rounded-lg border border-line bg-bg p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                      <IG s={14} />
                      Instagram accounts
                      <span className="font-mono text-[11px] text-mute">
                        ({effIgIds.length}/{publishableIgAccounts.length} publishable)
                      </span>
                    </span>
                    {publishableIgAccounts.length > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setSelectedIgIds(
                            effIgIds.length === publishableIgAccounts.length
                              ? []
                              : publishableIgAccounts.map((a) => a.id)
                          )
                        }
                        className="text-[11px] font-medium text-mute underline underline-offset-2 hover:text-ink"
                      >
                        {effIgIds.length === publishableIgAccounts.length ? "Clear" : "Select all"}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {igAccounts.map((acct) => {
                      const canPub = isPublishable(acct);
                      const disabled = busy || !canPub;
                      const checked = canPub && selectedIgIds.includes(acct.id);
                      return (
                        <button
                          key={acct.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => toggleIgId(acct.id)}
                          aria-pressed={checked}
                          title={!canPub ? "Viewing access only — ask a Business admin for Create Content" : undefined}
                          className={`flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                            !canPub
                              ? "cursor-not-allowed border-line/60 bg-bg/40 opacity-60"
                              : checked
                              ? "border-ink/60 bg-elev"
                              : "border-line bg-panel hover:border-subtle"
                          }`}
                        >
                          {acct.avatar ? (
                            <img
                              src={acct.avatar}
                              alt={acct.username || acct.name}
                              referrerPolicy="no-referrer"
                              className="h-5 w-5 shrink-0 rounded-full border border-line object-cover"
                            />
                          ) : (
                            <IG s={14} />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-medium text-ink">
                              {acct.username ? `@${acct.username}` : acct.name}
                            </span>
                            {acct.page_name && (
                              <span className="block truncate text-[10px] text-mute">via {acct.page_name}</span>
                            )}
                            <MetaAccessPills acct={acct} />
                          </span>
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? "border-white bg-white text-[#0c0d0f]"
                                : "border-line bg-bg text-transparent"
                            }`}
                          >
                            <Check size={11} strokeWidth={3} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {[
                  ...(ytChannels.length <= 1 || !allowsYt
                    ? [
                        {
                          k: "youtube",
                          label: "YouTube",
                          sub: !allowsYt
                            ? "Video posts only"
                            : user.youtube
                            ? ytChannels[0]?.title || "Connected"
                            : "Not connected",
                          icon: <YT s={15} />,
                          on: allowsYt && user.youtube,
                          selected: allowsYt && ytChannels.length === 1 && selectedYtIds.includes(ytChannels[0].id),
                          toggle: () => ytChannels[0] && toggleYtId(ytChannels[0].id),
                        },
                      ]
                    : []),
                  ...(fbPages.length <= 1
                    ? [
                        {
                          k: "facebook",
                          label: "Facebook Page",
                          sub: carouselHasVideo
                            ? "Images only for FB carousels"
                            : user.facebook
                            ? fbPages[0] && !isPublishable(fbPages[0])
                              ? "Viewing access only"
                              : fbPages[0]?.name || user.fb_page_name || "Connected"
                            : "Not connected",
                          icon: <FB s={16} />,
                          on: allowsFb && user.facebook && fbPages.length === 1 && isPublishable(fbPages[0]),
                          selected: allowsFb && fbPages.length === 1 && selectedFbIds.includes(fbPages[0].id),
                          toggle: () => fbPages[0] && toggleFbId(fbPages[0].id),
                          meta: fbPages[0] ? <MetaAccessPills acct={fbPages[0]} /> : null,
                        },
                      ]
                    : []),
                  ...(igAccounts.length <= 1 || !allowsIg
                    ? [
                        {
                          k: "instagram",
                          label: postType === "video" ? "Instagram Reels" : postType === "carousel" ? "Instagram Carousel" : "Instagram",
                          sub: !allowsIg
                            ? "Media posts only"
                            : user.instagram
                            ? igAccounts[0] && !isPublishable(igAccounts[0])
                              ? "Viewing access only"
                              : igAccounts[0]?.username
                              ? `@${igAccounts[0].username}`
                              : igAccounts[0]?.name || "Connected"
                            : "Not connected",
                          icon: <IG s={16} />,
                          on: allowsIg && user.instagram && igAccounts.length === 1 && isPublishable(igAccounts[0]),
                          selected: allowsIg && igAccounts.length === 1 && selectedIgIds.includes(igAccounts[0].id),
                          toggle: () => igAccounts[0] && toggleIgId(igAccounts[0].id),
                          meta: igAccounts[0] ? <MetaAccessPills acct={igAccounts[0]} /> : null,
                        },
                      ]
                    : []),
                  {
                    k: "tiktok",
                    label: "TikTok",
                    sub: !allowsTt
                      ? "Video posts only"
                      : user.tiktok
                      ? user.tiktok_profile?.username || user.tiktok_profile?.display_name || "Connected"
                      : "Not connected",
                    icon: <TT s={16} />,
                    on: allowsTt && user.tiktok,
                    selected: effTiktokOn,
                    toggle: () => setTiktokOn((v) => !v),
                  },
                ].map((item) => (
                  <button
                    key={item.k}
                    type="button"
                    disabled={!item.on || busy}
                    onClick={item.toggle}
                    aria-pressed={item.selected}
                    className={`flex min-w-0 items-center gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
                      !item.on
                        ? "cursor-not-allowed border-line/60 bg-bg/40 opacity-60"
                        : item.selected
                        ? "border-ink/60 bg-elev"
                        : "border-line bg-bg hover:border-subtle"
                    }`}
                  >
                    {item.icon}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-ink">{item.label}</span>
                      <span className="block truncate text-[11px] text-mute">{item.sub}</span>
                      {item.meta}
                    </span>
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        item.selected
                          ? "border-white bg-white text-[#0c0d0f]"
                          : "border-line bg-bg text-transparent"
                      }`}
                    >
                      <Check size={11} strokeWidth={3} />
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {effIgIds.length > 0 && postType === "video" && (
              <div className="mt-3 rounded-lg border border-line bg-bg px-3 py-2.5">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-ink">
                      Share Reel to main Instagram grid
                    </span>
                    <span className="block text-[11px] text-mute">
                      Standalone Instagram videos publish as Reels per Meta Graph API v21. Uncheck to publish to the Reels tab only.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={igShareToFeed}
                    disabled={busy}
                    onChange={(e) => setIgShareToFeed(e.target.checked)}
                    className="h-4 w-4 rounded border-line accent-white"
                  />
                </label>
              </div>
            )}

            {effTiktokOn && (
              <div className="mt-3 rounded-lg border border-line bg-bg p-3">
                <label className="lbl mb-1" htmlFor="edit-tt-priv">
                  TikTok delivery &amp; privacy
                </label>
                <select
                  id="edit-tt-priv"
                  className="inp py-1.5 text-xs"
                  value={tiktokPrivacy}
                  disabled={busy}
                  onChange={(e) => setTiktokPrivacy(e.target.value)}
                >
                  <option value="PUBLIC_TO_EVERYONE">Direct post — Public</option>
                  <option value="MUTUAL_FOLLOW_FRIENDS">Direct post — Friends</option>
                  <option value="SELF_ONLY">Direct post — Only me (Private)</option>
                  <option value="INBOX">Send to TikTok Drafts (Inbox)</option>
                </select>
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="lbl mb-0">Publish time*</span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ["15m", "+15m"],
                  ["1h", "+1h"],
                  ["tmrw9", "Tmrw 9 AM"],
                  ["tmrw18", "Tmrw 6 PM"],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    disabled={busy}
                    onClick={() => applyPreset(id)}
                    className="rounded border border-line bg-bg px-2 py-0.5 text-[11px] text-mute transition-colors hover:border-subtle hover:text-ink"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <label className="lbl" htmlFor="edit-date">
                  Date
                </label>
                <input
                  id="edit-date"
                  type="date"
                  className="inp"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  disabled={busy}
                />
              </div>
              <div className="min-w-0">
                <label className="lbl" htmlFor="edit-time">
                  Time
                </label>
                <input
                  id="edit-time"
                  type="time"
                  className="inp"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  required
                  disabled={busy}
                />
              </div>
            </div>
          </div>

          {postType === "video" && (
          <>
          <div className="border-t border-line pt-4">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="lbl mb-0">Video file</span>
              <div className="inline-flex rounded-lg border border-line bg-bg p-0.5 text-xs">
                {[
                  ["keep", "Keep current"],
                  ["upload", "Upload new"],
                  ["drive", "Google Drive"],
                ].map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setReplaceMode(m);
                      setErr("");
                    }}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      replaceMode === m ? "bg-elev text-ink" : "text-mute hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {replaceMode === "upload" && (
              !file ? (
                <div className="relative flex flex-col items-center justify-center rounded-lg border border-dashed border-line bg-bg px-4 py-5 text-center transition-colors hover:border-subtle">
                  <input
                    type="file"
                    accept="video/*"
                    disabled={busy}
                    onChange={(e) => pickFile(e.target.files?.[0])}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                  <Upload size={16} className="text-mute" />
                  <p className="mt-1.5 text-xs font-medium text-ink">Choose replacement video</p>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 rounded-lg border border-line bg-bg p-3">
                  <FileVideo size={16} className="shrink-0 text-ink" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-ink">{file.name}</div>
                    <div className="font-mono text-[10px] text-mute">
                      {(file.size / 1048576).toFixed(1)} MB
                    </div>
                  </div>
                  {!busy && (
                    <button
                      type="button"
                      onClick={() => setFile(null)}
                      className="p-1 text-mute hover:text-bad"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              )
            )}

            {replaceMode === "drive" && (
              <DrivePicker
                selected={driveFile}
                onSelect={setDriveFile}
                disabled={busy}
              />
            )}
          </div>

          <div className="border-t border-line pt-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="lbl mb-0">Custom thumbnail</span>
              <span className="font-mono text-[10px] text-subtle">JPG, PNG, WEBP · 2 MB max</span>
            </div>

            {effectiveThumbUrl ? (
              <div className="flex items-center gap-3 rounded-lg border border-line bg-bg p-2.5">
                <img
                  src={effectiveThumbUrl}
                  alt="Video thumbnail"
                  onLoad={(e) =>
                    setThumbDims({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })
                  }
                  className={`shrink-0 rounded border border-line bg-black object-cover ${thumbBoxClass(thumbFormat, "md")}`}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-ink">
                    {thumbFile ? thumbFile.name : "Current custom thumbnail"}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-mute">
                    {thumbFile ? formatBytes(thumbFile.size) : "YouTube, Facebook & Instagram"}
                  </div>
                </div>
                {!busy && (
                  <div className="flex shrink-0 items-center gap-1">
                    <label className="cursor-pointer rounded border border-line bg-panel px-2 py-1 text-[11px] font-medium text-ink transition-colors hover:border-subtle">
                      Replace
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          pickThumb(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setThumbFile(null);
                        setRemoveThumb(true);
                      }}
                      aria-label="Remove thumbnail"
                      className="rounded p-1.5 text-mute transition-colors hover:text-bad"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative flex items-center gap-3 rounded-lg border border-dashed border-line bg-bg px-3.5 py-3 transition-colors hover:border-subtle">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={busy}
                    onChange={(e) => {
                      pickThumb(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                  <div className={`grid shrink-0 place-items-center rounded border border-line bg-panel text-mute ${thumbBoxClass(activeFormat, "sm")}`}>
                    <ImagePlus size={15} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-ink">Upload custom thumbnail</div>
                    <div className="text-[11px] text-mute">Applies to YouTube, Facebook &amp; Instagram Reels</div>
                  </div>
                </div>
                {removeThumb && post.thumbnail_url && !busy && (
                  <div className="flex items-center justify-between text-[11px] text-mute">
                    <span>Current thumbnail will be removed when you save.</span>
                    <button
                      type="button"
                      onClick={() => setRemoveThumb(false)}
                      className="font-medium text-ink underline underline-offset-2"
                    >
                      Keep current
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          </>
          )}

          {err && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-xs text-bad"
            >
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
              <span className="min-w-0 break-words">{err}</span>
            </div>
          )}

          {pct !== null && (
            <div className="rounded-lg border border-line bg-bg p-3">
              <div className="flex items-center justify-between text-xs text-ink">
                <span>{pct < 1 ? "Uploading replacement…" : "Saving…"}</span>
                <span className="font-mono">{Math.round(pct * 100)}%</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-elev">
                <div
                  className="h-full rounded-full bg-white transition-all duration-150"
                  style={{ width: `${Math.round(pct * 100)}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
            <button type="button" className="btn-ghost" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn" disabled={busy}>
              {busy ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  {replaceMode === "drive" ? "Verifying Drive file…" : "Saving…"}
                </>
              ) : (
                "Save changes"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
