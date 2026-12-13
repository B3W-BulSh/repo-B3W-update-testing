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
      {loading ? "…" : en ? "Goods protection & receipts" : "Bảo hiểm và chứng từ hàng hóa"}
    </button>
    {item && (item.available ? <div className="mt-2 space-y-2">
      <p>{names[item.planCode]} · {formatCurrency(item.premium)}</p>
      <p>{en?"Declared value":"Giá trị khai báo"} · {formatCurrency(item.declaredValue)}</p>
      <p>{en?"Coverage cap":"Trần bồi thường dự kiến"} · {formatCurrency(item.coverageCap)}</p>
      <div className="flex flex-wrap gap-2">{item.images.map((_,i) => <button key={i} type="button" className="rounded border p-2 aria-pressed:font-bold" onClick={()=>setIndex(i)} aria-pressed={i===index}>{en?"Image":"Ảnh"} {i+1}</button>)}</div>
      <img className="max-h-[65vh] w-full object-contain" alt={en?"Proof of value":"Chứng từ"} src={"data:image/jpeg;base64,"+item.images[index]}/>
    </div> : <p>{item.error ? (en?"Unable to load receipts.":"Không tải được chứng từ.") : (en?"No declaration.":"Đơn này không có khai báo.")}</p>)}
  </div>;
}
