import { useState } from "react";
import apiClient from "../api/apiClient";
import { useLanguage } from "../context/LanguageContext";

export default function CoverageReceipt({id}) {
  const {lang,formatCurrency} = useLanguage();
  const en = lang === "en";
  const [result,setResult] = useState(null);
  const [index,setIndex] = useState(0);
  const [loading,setLoading] = useState(false);
  const item = result?.id === id ? result.data : null;
  async function toggle() {
    if (item) { setResult(null); return; }
    setLoading(true);
    setIndex(0);
    try {
      const res = await apiClient.get("/v1/reservations/"+id+"/coverage",{timeout:60000});
      setResult({id,data:res.data.data});
    } catch { setResult({id,data:{error:true}}); }
    finally { setLoading(false); }
  }
  if (!id) return null;
  const names = en ? {BASIC:"Basic",ADVANCED:"Advanced",PREMIUM:"Premium"} : {BASIC:"Cơ bản",ADVANCED:"Nâng cao",PREMIUM:"Cao cấp"};
  return <div className="my-3 text-sm">
    <button type="button" disabled={loading} aria-expanded={!!item} className="font-semibold underline" onClick={toggle}>
      {loading ? "…" : en ? "Booking contact, protection & receipts" : "Thông tin theo đơn, bảo hiểm và chứng từ"}
    </button>
    {item?.contact && <div className="my-2 break-words">
      <strong>{en ? "Booking contact" : "Liên hệ theo đơn"}</strong>
      <p>{item.contact.fullName} · {item.contact.phoneNumber}</p>
      <p>{item.contact.email} · {item.contact.address}</p>
      <p>{en ? "ID / Passport" : "CCCD / Hộ chiếu"} · ••••{item.contact.identityLastFour}</p>
    </div>}
    {item && (item.available ? <div className="mt-2 space-y-2">
      <p>{names[item.planCode]} · {formatCurrency(item.premium)}</p>
      <p>{en?"Declared value":"Giá trị khai báo"} · {formatCurrency(item.declaredValue)}</p>
      <p>{en?"Coverage cap":"Trần bồi thường dự kiến"} · {formatCurrency(item.coverageCap)}</p>
      <div className="flex flex-wrap gap-2">{item.images.map((data,i) => <button key={i} type="button" className="rounded border p-2 aria-pressed:font-bold" onClick={()=>setIndex(i)} aria-pressed={i===index}>{data.startsWith("JVBERi0") ? "PDF" : en?"Image":"Ảnh"} {i+1}</button>)}</div>
      {item.images[index]?.startsWith("JVBERi0") ?
        <a className="block underline" download={`receipt-${id}-${index+1}.pdf`} href={"data:application/pdf;base64,"+item.images[index]}>
          {en?"Download PDF":"Tải chứng từ PDF"}
        </a> :
      <img className="max-h-[65vh] w-full object-contain" alt={en?"Proof of value":"Chứng từ"} src={"data:image/jpeg;base64,"+item.images[index]}/>}
    </div> : <p>{item.error ? (en?"Unable to load receipts.":"Không tải được chứng từ.") : (en?"No declaration.":"Đơn này không có khai báo.")}</p>)}
  </div>;
}
