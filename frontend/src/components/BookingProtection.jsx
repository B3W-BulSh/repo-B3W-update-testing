import { useRef, useState } from "react";
import { ShieldCheck, Upload, X, CheckCircle2 } from "lucide-react";
import { Calendar } from "./ui/Calendar";
import { PRICING_DURATION_OPTIONS } from "../domain/usecases/pricingBookingFlow";
import { useLanguage } from "../context/LanguageContext";
import "../styles/booking-protection.css";

const plans = [
  ["BASIC","Cơ bản","Basic",0,20000000],
  ["ADVANCED","Nâng cao","Advanced",50000,200000000],
  ["PREMIUM","Cao cấp","Premium",120000,500000000],
];

export function BookingDate({ date, today, onChange, en }) {
  return <div className="start-picker">
    <Calendar mode="single" required selected={date} defaultMonth={date || today}
      onSelect={onChange} disabled={{before:today}} startMonth={today} today={today}
      footer={date ? (en ? "Selected date: " : "Ngày đã chọn: ") + date.toLocaleDateString("en-GB") : null}/>
  </div>;
}

// Decode one file at a time. Redraw from the original at every size to keep small text legible.
async function prepareProof(file) {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") throw new Error("format");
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
        const src = await new Promise((resolve,reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        const digest = await crypto.subtle.digest("SHA-256",await blob.arrayBuffer());
        const fingerprint = Array.from(new Uint8Array(digest),b => b.toString(16).padStart(2,"0")).join("");
        return {id:crypto.randomUUID(),src,fingerprint};
      }
    }
    throw new Error("size");
  } finally { image.close(); canvas.width = canvas.height = 0; }
}

export function BookingProtection({draft, patch, rate, proofs, setProofs, busy, setBusy, en}) {
  const {formatCurrency:money} = useLanguage();
  const [error,setError] = useState("");
  const input = useRef(null);
  const [,,,fee,limit] = plans.find(p => p[0] === draft.insurancePlan);
  const value = Number(draft.declaredValue);
  const text = (vi,eng) => en ? eng : vi;
  async function choose(e) {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length || busy) return;
    if (files.length+proofs.length>5) {
      setError(text("Chỉ chọn tối đa 5 ảnh.","Select up to five images.")); return;
    }
    setError("");
    setBusy(true);
    try {
      for (const file of files) {
        try {
          const photo = await prepareProof(file);
          setProofs(old => [...old,photo]);
        } catch {
          setError(text("Không đọc được ảnh. Hãy thử xuất sang JPG hoặc PNG.","Cannot read image. Try JPG or PNG.")+" "+file.name);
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
      {plans.map(([code,vi,eng,cost,cap]) =>
        <button key={code} type="button" aria-pressed={draft.insurancePlan===code} onClick={() => patch({insurancePlan:code})}>
          <b>{text(vi,eng)}</b>
          <strong>{cost ? money(cost) : text("Miễn phí","Free")}</strong>
          <small>{cost ? text("mỗi tháng","per month") : text("Có sẵn","Included")}</small>
          <small>{text("Trần ","Up to ")}{cap/1e6}{text(" triệu đ","M VND")}</small>
        </button>)}
    </div>
    <p className="plan-sum">{text("Phí bảo hiểm","Insurance")} · {draft.durationMonths} {text("tháng","months")} <b>{money(fee*draft.durationMonths)}</b></p>
    <label htmlFor="stored-value">{text("Giá trị hàng gửi kho","Declared goods value")} *</label>
    <div className="proof-value">
      <input id="stored-value" required inputMode="numeric" autoComplete="off" placeholder={text("VD 30.000.000","e.g. 30,000,000")}
        value={value ? value.toLocaleString(en?"en-US":"vi-VN") : ""}
        onChange={e => patch({declaredValue:e.target.value.replace(/\D/g,"").replace(/^0+/,"").slice(0,15)})}/>
      <b>₫</b>
    </div>
    <p aria-live="polite">{text("Trần bồi thường dự kiến","Estimated coverage cap")} <b>{money(Math.min(value,limit))}</b> · {text("Theo giá trị được xác nhận và giới hạn gói.","Subject to verified value and plan limit.")}</p>
    <div className="proof-upload">
      <b>{text("Ảnh chứng minh giá trị hàng","Proof of value")} *</b>
      <p>{text("Hóa đơn hoặc biên lai để đối chiếu khi nhận kho. Ảnh tự nén và gửi khi tạo đơn. Tải lại trang sẽ cần chọn lại ảnh.","Add receipts for check-in. They are compressed and sent at booking. Reloading clears selected images.")}</p>
      <input type="file" ref={input} className="proof-file" multiple accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif" onChange={choose}/>
      <button type="button" disabled={busy || proofs.length>=5} onClick={() => input.current.click()}><Upload size={16}/>{busy ? text("Đang xử lý…","Processing…") : text("Tải ảnh","Add images")} ({proofs.length}/5)</button>
      {!proofs.length && !busy && <p>{text("Cần ít nhất 1 ảnh chứng từ.","At least one image is required.")}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="proof-strip">{proofs.map(({src,id},i) => <div key={id}>
        <img src={src} alt={text("Chứng từ ","Receipt ")+(i+1)}/>
        <button type="button" aria-label={text("Xóa ảnh ","Remove image ")+(i+1)} onClick={() => {setError("");setProofs(old => old.filter(p => p.id!==id));}}><X size={14}/></button>
      </div>)}</div>
      {proofs.length>0 && !busy && <p role="status"><CheckCircle2 size={14}/> {text("Ảnh đã sẵn sàng","Images ready")}</p>}
    </div>
  </div>;
}
