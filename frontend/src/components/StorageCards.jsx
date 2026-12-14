import { useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { ChevronDown, Plus, ArrowRight } from "lucide-react";
import { useCustomerActivity } from "../context/CustomerActivityContext";
import { useCustomerText } from "../hooks/useCustomerText";
import { UNIT_TYPE_PHOTOS } from "../constants/unitTypePhotos";
import warehouse from "../assets/about/warehouse-warm.webp";
import courtyard from "../assets/customer/warehouse-courtyard.png";
import voucherPhoto from "../assets/audience/explore.webp";
import VoucherList from "./VoucherList";
import { useVouchers } from "../hooks/useVouchers";

function ExpandCard({ id, label, count, image, active, toggle, children }) {
  const reduced = useReducedMotion();
  const expanded = active === id;
  const hidden = active !== null && !expanded;
  const spring = (stiffness, damping) => reduced ? { duration: 0 } : { type: "spring", stiffness, damping };
  return (
    <motion.section className={`storage-card storage-card-${id}`} inert={hidden}
      initial={false} animate={{ height: hidden ? 0 : "auto", opacity: hidden ? 0 : 1, scale: hidden ? .94 : 1 }}
      transition={{ height: spring(240, 21), opacity: spring(300, 30), scale: spring(300, 26) }}>
      <button type="button" className="storage-toggle" aria-expanded={expanded}
        aria-controls={`storage-panel-${id}`} onClick={() => toggle(expanded ? null : id)}>
        <motion.img alt="" src={image} initial={false} transition={spring(240, 21)}
          animate={{ width: expanded ? "100%" : "48px", height: expanded ? 124 : 48, borderRadius: expanded ? 14 : 12 }} />
        <motion.span className="storage-title" initial={false} transition={spring(300, 26)}
          animate={{ marginLeft: expanded ? 0 : 62, marginTop: expanded ? 136 : 0, height: expanded ? 30 : 48 }}>
          <span>{label}</span><strong>{count}</strong><ChevronDown size={18} aria-hidden="true" />
        </motion.span>
      </button>
      <motion.div id={`storage-panel-${id}`} hidden={!expanded} className="storage-extra"
        initial={false} animate={{ opacity: expanded ? 1 : 0, y: expanded ? 0 : 10 }}
        transition={{ ...spring(260, 28), delay: expanded && !reduced ? .16 : 0 }}>
        {children}
      </motion.div>
    </motion.section>
  );
}

export default function StorageCards({ units, previewEmpty }) {
  const { lang, tx } = useCustomerText();
  const en = lang === "en";
  const { caseCount, refundError, refresh } = useCustomerActivity();
  const [active, setActive] = useState(null);
  const wallet = useVouchers();
  const photo = UNIT_TYPE_PHOTOS[units[0]?.unitTypeCode];
  const count = previewEmpty ? 0 : caseCount;
  const unitCount = en ? `${units.length} ${units.length === 1 ? "unit" : "units"}` : `${units.length} kho`;

  return (
    <div className="storage-cards" onKeyDown={event => {
      if (event.key === "Escape" && active) {
        event.currentTarget.querySelector('[aria-expanded="true"]')?.focus();
        setActive(null);
      }
    }}>
      <ExpandCard id="rentals" label={en ? "Renting" : "Đang thuê"} count={unitCount}
        image={photo || warehouse} active={active} toggle={setActive}>
        <p>{en ? `You are renting ${unitCount}.` : `Bạn đang thuê ${unitCount}.`}</p>
        <div className="storage-links">
          <Link to="/customer/my-units">{en ? "Manage units" : "Quản lý kho"}</Link>
          <Link to="/storage"><Plus size={15} />{tx("Thuê thêm kho")}</Link>
        </div>
      </ExpandCard>
      <ExpandCard id="alerts" label={en ? "Storage alerts" : "Thông báo kho"} count={count ?? (refundError ? "!" : "…")}
        image={courtyard} active={active} toggle={setActive}>
        {count == null ? (refundError
          ? <button type="button" onClick={refresh}>{tx("Thử lại")}</button>
          : <p>{en ? "Loading…" : "Đang tải…"}</p>)
          : count === 0 ? <p>{en ? "No open cases." : "Bạn không có vấn đề nào cần xử lý."}</p>
          : <p>{en ? `You have ${count} open cases.` : `Bạn có ${count} vấn đề cần xử lý.`}</p>}
        <div className="storage-links"><Link to="/customer/billing?tab=returns">{en ? "Refunds and returns" : "Hoàn cọc và trả kho"}<ArrowRight size={15} /></Link></div>
      </ExpandCard>
      <ExpandCard id="vouchers" label={en ? "My vouchers" : "Voucher của tôi"}
        count={wallet.items ? wallet.available.length : wallet.failed ? "!" : "…"}
        image={voucherPhoto} active={active} toggle={setActive}>
        <VoucherList wallet={wallet} compact />
        <Link className="voucher-manage" to="/customer/vouchers">
          {en ? "Manage my vouchers" : "Quản lý voucher của tôi"} <ArrowRight size={15} />
        </Link>
      </ExpandCard>
    </div>
  );
}
