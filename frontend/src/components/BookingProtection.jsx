import { useEffect, useRef, useState } from "react";
import apiClient from "../api/apiClient";
import { ShieldCheck, Upload, X, CheckCircle2 } from "lucide-react";
import { Calendar } from "./ui/Calendar";
import { PRICING_DURATION_OPTIONS } from "../domain/usecases/pricingBookingFlow";
import { useLanguage } from "../context/LanguageContext";
import { coverageOptions, plans } from "../domain/usecases/bookingProtection";
import "../styles/booking-protection.css";

export function BookingDate({ date, today, onChange, en }) {
  return <div className="start-picker">
    <Calendar mode="single" required selected={date} defaultMonth={date || today}
      onSelect={onChange} disabled={{before:today}} startMonth={today} today={today}
      footer={date ? (en ? "Selected date: " : "Ngày đã chọn: ") + date.toLocaleDateString("en-GB") : null}/>
  </div>;
}

const proofTypes = ["jpg","jpeg","jfif","png","webp","avif","gif","bmp","heic","heif","pdf"];
const acceptProof = proofTypes.map(ext => "." + ext).join(",") + ",image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,image/heic,image/heif,application/pdf";

async function encodeProof(blob,name) {
  const src = await new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  const digest = await crypto.subtle.digest("SHA-256",await blob.arrayBuffer());
  const fingerprint = Array.from(new Uint8Array(digest),b => b.toString(16).padStart(2,"0")).join("");
  return {id:crypto.randomUUID(),src,fingerprint,name};
}

// Decode one file at a time. Redraw from the original at every size to keep small text legible.
async function prepareProof(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (ext === "pdf" || file.type === "application/pdf") {
    if (file.size > 3_000_000) throw new Error("pdfSize");
    const content = await file.text();
    if (file.size < 100 || !content.startsWith("%PDF-") || !content.includes("startxref") ||
        !/%%EOF[ \t\r\n]*$/.test(content.slice(-1024))) throw new Error("pdfFormat");
    return encodeProof(file.slice(0,file.size,"application/pdf"),file.name);
  }
  if (!proofTypes.includes(ext) || file.type === "image/svg+xml") throw new Error("format");
  const image = await createImageBitmap(file,{imageOrientation:"from-image"});
  const canvas = document.createElement("canvas");
  try {
    for (const limit of [2560,2048,1600,1280,1024]) {
      const scale = Math.min(1,limit/Math.max(image.width,image.height));
      canvas.width = Math.max(1,Math.round(image.width*scale));
      canvas.height = Math.max(1,Math.round(image.height*scale));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      for (const quality of [.9,.78,.65]) {
        const blob = await new Promise(resolve => canvas.toBlob(resolve,"image/jpeg",quality));
        if (!blob || blob.size > 600*1024) continue;
        return encodeProof(blob,file.name);
      }
    }
    throw new Error("size");
  } finally { image.close(); canvas.width = canvas.height = 0; }
}

export function BookingProtection({draft, patch, rate, proofs, setProofs, busy, setBusy, en, showMissing = false}) {
  const {formatCurrency:money} = useLanguage();
  const [error,setError] = useState("");
  const input = useRef(null);
  const valueInputRef = useRef(null);
  const {selected, recommended, maximum} = coverageOptions(draft.declaredValue, draft.insurancePlan);
  const fullMoney = amount => en ? amount.toLocaleString("en-US")+" VND" : amount.toLocaleString("vi-VN")+" đồng";
  function changeValue(e) {
    const el = e.target;
    const raw = el.value;
    const caret = el.selectionStart ?? raw.length;
    const digitsBeforeRaw = raw.slice(0, caret).replace(/\D/g, "");
    const leadingZerosRemoved = raw.replace(/\D/g, "").length - raw.replace(/\D/g, "").replace(/^0+/, "").length;
    const digitsBeforeCaret = Math.max(0, digitsBeforeRaw.length - Math.min(digitsBeforeRaw.length, leadingZerosRemoved));
    const declaredValue = raw.replace(/\D/g, "").replace(/^0+/, "").slice(0, 15);
    const current = coverageOptions(declaredValue, draft.insurancePlan).selected;
    patch({declaredValue, insurancePlan: current?.code ?? null});
    const formatted = declaredValue ? Number(declaredValue).toLocaleString(en ? "en-US" : "vi-VN") : "";
    requestAnimationFrame(() => {
      const node = valueInputRef.current;
      if (!node || document.activeElement !== node) return;
      let pos = 0;
      let seen = 0;
      while (pos < formatted.length && seen < digitsBeforeCaret) {
        if (/\d/.test(formatted[pos])) seen++;
        pos++;
      }
      node.setSelectionRange(pos, pos);
    });
  }
  // Formatted values contain separators ("300,000"). Step the caret over a separator so
  // Backspace/Delete removes the neighbouring digit instead of doing nothing.
  function skipSeparator(e) {
    const el = e.target;
    const {selectionStart: start, selectionEnd: end, value: shown} = el;
    if (start !== end || start == null) return;
    if (e.key === "Backspace" && start > 0 && /\D/.test(shown[start - 1])) el.setSelectionRange(start - 1, start - 1);
    else if (e.key === "Delete" && start < shown.length && /\D/.test(shown[start])) el.setSelectionRange(start + 1, start + 1);
  }
  const value = Number(draft.declaredValue);
  const [dynamicPlans, setDynamicPlans] = useState(plans);
  useEffect(() => {
    let active = true;
    apiClient.get("/v1/insurance-plans")
      .then((res) => {
        const list = res?.data;
        if (active && Array.isArray(list) && list.length > 0) {
          setDynamicPlans(list.map((p) => ({
            code: p.code,
            vi: p.label,
            en: p.label,
            fee: Number(p.monthlyFee || 0),
            limit: Number(p.coverCap || 0),
          })));
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const text = (vi,eng) => en ? eng : vi;
  const proofMissing = showMissing && !busy && proofs.length === 0;
  async function choose(e) {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length || busy) return;
    if (files.length+proofs.length>5) {
      setError(text("Chỉ chọn tối đa 5 tệp.","Select up to five files.")); return;
    }
    setError("");
    setBusy(true);
    try {
      for (const file of files) {
        try {
          const proof = await prepareProof(file);
          setProofs(old => [...old,proof]);
        } catch (err) {
          const reason = err.message === "pdfSize" ? text("PDF vượt quá 3 MB.","PDF exceeds 3 MB.") :
            err.message === "pdfFormat" ? text("PDF không hợp lệ.","Invalid PDF.") :
            text("Không đọc được ảnh. Hãy thử JPG hoặc PNG.","Cannot read image. Try JPG or PNG.");
          setError(previous => [previous, file.name + " — " + reason].filter(Boolean).join(" · "));
        }
      }
    } finally { setBusy(false); }
  }
  return <div className="booking-protection">
    <div className="term-cards" role="group" aria-label={text("Thời hạn thuê","Rental duration")}>
      {PRICING_DURATION_OPTIONS.map(({months,vi,en:label,percent}) =>
        <button type="button" key={months} aria-pressed={draft.durationMonths === months} onClick={() => patch({durationMonths:months})}>
          {percent>0 && <span className={"sale-ticker"+(months===3?" popular":"")}><span>−{percent}%</span><span aria-hidden="true">−{percent}%</span></span>}
          <b>{en ? label : vi}</b>
          <small className={months===3 ? "popular-label" : ""}>{months===3 ? text("Phổ biến nhất","Most popular") : months===1 ? text("Tiêu chuẩn","Standard") : months===6 ? text("Trung hạn","Mid-term") : text("Dài hạn","Long-term")}</small>
          {percent>0 && rate>0 && <strong>{text("Giảm ","Save ")}{money(Math.round(rate*percent/100)*months)}</strong>}
        </button>)}
    </div>
    <h3><ShieldCheck size={19}/>{text("Bảo hiểm hàng hóa","Goods protection")}</h3>
    <p>{text("Gói cơ bản do cơ sở chịu trách nhiệm. Phí bảo hiểm được thu một lần cho cả kỳ thuê.","The facility covers the basic plan. Paid plans are charged once for the full term.")}</p>
    <div className="plan-cards" role="group" aria-label={text("Gói bảo hiểm","Protection plan")}>
      {dynamicPlans.map(plan => {
        const unavailable = value > plan.limit;
        const suggested = recommended?.code === plan.code;
        return (
          <button key={plan.code} type="button" disabled={unavailable}
            className={suggested ? "is-recommended" : undefined}
            aria-pressed={selected?.code === plan.code} onClick={() => patch({insurancePlan:plan.code})}>
            <b>{text(plan.vi,plan.en)}</b>
            {suggested && <span className="plan-badge">{text("Đề xuất","Recommended")}</span>}
            <strong>{plan.fee ? fullMoney(plan.fee) : text("Miễn phí","Free")}</strong>
            <small>{unavailable ? text("Không khả dụng","Unavailable") : plan.fee ? text("mỗi tháng","per month") : text("Có sẵn","Included")}</small>
            <small className="plan-limit">{text("Tối đa ","Up to ")}{fullMoney(plan.limit)}</small>
          </button>
        );
      })}
    </div>
    <p className="plan-sum">{text("Phí bảo hiểm","Insurance")} · {draft.durationMonths} {text("tháng","months")} <b>{selected ? fullMoney(selected.fee*draft.durationMonths) : "—"}</b></p>
    <label htmlFor="stored-value">{text("Giá trị hàng gửi kho","Declared goods value")} *</label>
    <div className="proof-value">
      <input ref={valueInputRef} id="stored-value" required inputMode="numeric" autoComplete="off" placeholder={text("Ví dụ 300.000","Example 300,000")}
        aria-describedby="coverage-feedback" aria-invalid={value > maximum}
        value={value ? value.toLocaleString(en?"en-US":"vi-VN") : ""} onKeyDown={skipSeparator} onChange={changeValue}/>
      <b>₫</b>
    </div>
    <p id="coverage-feedback" aria-live="polite">
      {value > maximum ? (
        <span className="coverage-excess">{text("Không có gói phù hợp. Giá trị hàng tối đa là ","No eligible plan. Maximum goods value is ")}{fullMoney(maximum)}.</span>
      ) : selected ? (
        <>{text("Trần bồi thường dự kiến","Estimated coverage cap")} <b>{fullMoney(value)}</b> · {text("Theo giá trị được xác nhận và giới hạn gói.","Subject to verified value and plan limit.")}</>
      ) : text("Vui lòng chọn một gói bảo hiểm khả dụng.","Please select an available plan.")}
    </p>
    <div className="proof-upload" data-missing={proofMissing || undefined}>
      <b>{text("Chứng từ giá trị hàng hóa","Proof of value")} *</b>
      <p>{text("Chọn 1–5 tệp hóa đơn hoặc biên lai. Ảnh tự nén, PDF tối đa 3 MB mỗi tệp.","Choose 1–5 receipts. Images are compressed automatically. PDFs up to 3 MB each.")}</p>
      <input type="file" ref={input} className="proof-file" multiple accept={acceptProof} onChange={choose}/>
      <button type="button" className="proof-add" aria-invalid={proofMissing || undefined}
        aria-describedby={proofMissing ? "proof-missing" : undefined}
        disabled={busy || proofs.length>=5} onClick={() => input.current.click()}><Upload size={16}/>{busy ? text("Đang xử lý…","Processing…") : text("Tải tệp","Add files")} ({proofs.length}/5)</button>
      {/* A file error already says what went wrong, so the area shows one alert at a time. */}
      {!proofs.length && !busy && (proofMissing && !error
        ? <p id="proof-missing" role="alert" className="proof-missing">{text("Chưa có chứng từ. Hãy tải lên ít nhất 1 ảnh hoặc PDF hóa đơn.","No proof uploaded yet. Add at least one receipt photo or PDF.")}</p>
        : <p>{text("Cần ít nhất 1 chứng từ.","At least one file is required.")}</p>)}
      {error && <p role="alert">{error}</p>}
      <div className="proof-strip">{proofs.map(({src,id,name},i) => <div key={id} title={name}>
        {src.startsWith("data:application/pdf") ?
          <a className="proof-pdf" download={name} href={src} aria-label={name}>PDF</a> :
          <img src={src} alt={text("Chứng từ ","Receipt ")+(i+1)}/>}
        <button type="button" aria-label={text("Xóa tệp ","Remove file ")+(i+1)} onClick={() => {setError("");setProofs(old => old.filter(p => p.id!==id));}}><X size={14}/></button>
      </div>)}</div>
      {proofs.length>0 && !busy && <p role="status"><CheckCircle2 size={14}/> {text("Chứng từ đã sẵn sàng","Files ready")}</p>}
    </div>
  </div>;
}
