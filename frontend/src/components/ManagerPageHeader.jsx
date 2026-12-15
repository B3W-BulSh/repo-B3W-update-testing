import { RefreshCw } from "lucide-react";

export default function ManagerPageHeader({ title, en, refresh, loading, updatedAt }) {
  return (
    <div className="fm-heading fm-page-head">
      <h1>{title}</h1>
      <div className="fm-sync">
        {updatedAt && <time key={updatedAt.getTime()} dateTime={updatedAt.toISOString()} aria-live="polite">
          {en ? "Updated" : "Cập nhật lúc"}
          <strong>{updatedAt.toLocaleTimeString(en ? "en-GB" : "vi-VN", {hour:"2-digit", minute:"2-digit"})}</strong>
        </time>}
        <button type="button" disabled={loading} onClick={refresh}>
          <RefreshCw size={15} className={loading ? "motion-safe:animate-spin" : ""}/>
          {en ? "Refresh" : "Làm mới"}
        </button>
      </div>
    </div>
  );
}
