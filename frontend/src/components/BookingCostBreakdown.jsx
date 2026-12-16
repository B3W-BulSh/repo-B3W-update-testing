import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

export default function BookingCostBreakdown({ isEn, total, children }) {
  const id = useId();
  const [costsOpen, setCostsOpen] = useState(true);
  return (
    <div className="pc-costs">
      <button type="button" className="pc-cost-toggle" aria-expanded={costsOpen}
        aria-controls={id}
        onClick={() => setCostsOpen(open => !open)}>
        {isEn ? "Cost breakdown" : "Chi tiết chi phí"}
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      <div id={id} className="pc-breakdown" aria-hidden={!costsOpen}>
        <dl>
          {children}
        </dl>
      </div>
      <dl className="pc-sum is-total"><dt>{isEn ? "Contract total" : "Tổng hợp đồng"}</dt><dd>{total}</dd></dl>
    </div>
  );
}
