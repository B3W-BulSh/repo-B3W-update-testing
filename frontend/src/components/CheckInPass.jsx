import { useEffect, useRef, useState } from "react";
import { Check, Copy, TicketCheck, X } from "lucide-react";
import rentalApi from "../services/api/rentalApi";
import { useStorageNames } from "../hooks/useStorageNames";

export default function CheckInPass({ rental, date, text, onRefresh }) {
  const names = useStorageNames();
  const dialog = useRef(null);
  const [copied, setCopied] = useState(0);
  const copyAttempt = useRef(0);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(0), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  function resetCopy() {
    copyAttempt.current++;
    setCopied(0);
  }
  const [pass, setPass] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const reservationId = rental.checkInReservationId;

  useEffect(() => {
    if (!pass) return;
    const tick = () => setSeconds(Math.max(0, Math.ceil((Date.parse(pass.expiresAt) - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [pass]);

  useEffect(() => {
    let active = true;
    let fetching = false;
    async function refresh() {
      if (document.hidden || fetching) return;
      fetching = true;
      try {
        const list = await rentalApi.getMyRentals();
        if (active) onRefresh(list);
      } catch {
        // A transient refresh failure should not erase the pass.
      } finally {
        fetching = false;
      }
    }
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 15000);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [onRefresh, reservationId]);

  async function issue(renew = false) {
    if (busy) return;
    if (!dialog.current.open) dialog.current.showModal();
    resetCopy();
    setMessage("");
    if (!renew && seconds > 0) return;
    setSeconds(0);
    setBusy(true);
    setPass(null);
    try {
      setPass(await rentalApi.issueCheckInCode(reservationId));
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    const attempt = ++copyAttempt.current;
    setMessage("");
    try {
      await navigator.clipboard.writeText(pass.code);
      if (attempt === copyAttempt.current) setCopied(attempt);
    } catch {
      if (attempt !== copyAttempt.current) return;
      setCopied(0);
      setMessage(text("Hãy chọn mã để sao chép thủ công.", "Select the code to copy it manually."));
    }
  }

  return <>
    <button type="button" className="checkin-pass-button unit-action-wave inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#0e3f35] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 cursor-pointer" onClick={() => issue()} aria-haspopup="dialog">
      <TicketCheck size={20} /> {text("Mã Check-in", "Check-in code")}
    </button>
    <dialog ref={dialog} onClose={resetCopy} aria-labelledby="pass-title" className="checkin-pass-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-[#dfe7f5] bg-ds-surface p-6 text-ds-ink shadow-2xl backdrop:bg-slate-900/45 dark:bg-zinc-900 dark:text-zinc-100">
      <header className="flex items-center justify-between">
        <h2 id="pass-title" className="text-xl font-bold">{text("Mã Check-in", "Check-in code")}</h2>
        <button type="button" onClick={() => dialog.current.close()} aria-label={text("Đóng", "Close")}><X /></button>
      </header>
      <div className="mt-5 space-y-1 break-words">
        {rental.checkInReservationCode && <p className="text-sm">
          {text("Mã này chỉ dùng cho đơn", "This code is only valid for reservation")}{" "}
          <strong className="inline-block text-base">{rental.checkInReservationCode}</strong>
        </p>}
        <p className="font-semibold">{names.facility(rental.facilityName)} · {rental.unitCode}</p>
      </div>
      <p>{text("Ngày nhận kho", "Move-in date")} · {date}</p>
      {busy ? <p role="status">{text("Đang tạo mã…", "Generating…")}</p> :
        pass && seconds > 0 ? <>
          <div className="relative my-5 flex items-center justify-center gap-3 rounded-xl bg-amber-100 py-4 text-amber-950">
            <strong className="select-all font-mono text-2xl tracking-widest">{pass.code}</strong>
            <button type="button" onClick={copy} aria-label={text("Sao chép mã", "Copy code")}
              className="inline-flex size-10 items-center justify-center rounded-full hover:bg-white/50">
              {copied ? <Check size={22} strokeWidth={3} className="text-emerald-800" /> : <Copy size={20} />}
            </button>
            <span role="status" aria-atomic="true" className="pointer-events-none absolute inset-x-0 -bottom-3 flex justify-center">
              {copied > 0 && <span key={copied} className="checkin-copy-notice rounded-full bg-emerald-800 px-3 py-1 text-xs font-bold text-white shadow-sm">
                {text("Đã sao chép mã", "Code copied")}
              </span>}
            </span>
          </div>
          <p className="font-semibold tabular-nums">{text("Còn hiệu lực", "Valid for")} {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</p>
          <button type="button" onClick={() => issue(true)} className="my-2 text-sm font-semibold underline">
            {text("Lấy mã mới và hủy mã cũ", "Replace this code")}
          </button>
          <p className="mt-2 text-sm">{text("Chỉ đưa mã và giấy tờ gốc cho nhân viên tại quầy. Mã dùng một lần, không dùng để mở kho.", "Show this single-use code and your original ID at the desk. This code cannot open your unit.")}</p>
        </> : <button type="button" className="mt-4 font-bold underline" onClick={() => issue(true)}>
          {pass ? text("Mã hết hạn · Lấy mã mới", "Expired · Get new code") : text("Thử lại", "Retry")}
        </button>}
      <p role="status" className="mt-2 text-sm">{message}</p>
    </dialog>
  </>;
}
