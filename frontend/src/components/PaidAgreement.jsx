import { useEffect, useState } from "react";
import { useCustomerText } from "../hooks/useCustomerText";
import rentalApi from "../services/api/rentalApi";
import RentalContractDialog from "./RentalContractDialog";

export default function PaidAgreement({ order }) {
  const { lang, money } = useCustomerText();
  const en = lang === "en";
  const [agreement, setAgreement] = useState(null);
  const [loading, setLoading] = useState(true);
  const [revision, retry] = useState(0);
  const [contractOpen, setContractOpen] = useState(false);
  const { reservationId, code } = order;

  useEffect(() => {
    let active = true;
    let timer;
    async function load(attempt) {
      let match;
      try {
        const rentals = await rentalApi.getMyRentals();
        match = rentals.find(rental =>
          reservationId && rental.checkInReservationId
            ? String(rental.checkInReservationId) === String(reservationId)
            : code && rental.checkInReservationCode === code
        );
      } catch {
        // Payment is confirmed independently of agreement availability.
      }
      if (!active) return;
      if (!match && attempt < 2) {
        timer = setTimeout(() => load(attempt + 1), 2000);
        return;
      }
      setAgreement(match);
      setLoading(false);
    }
    load(0);
    return () => { active = false; clearTimeout(timer); };
  }, [reservationId, code, revision]);

  const date = value => value ? new Date(value + "T00:00:00").toLocaleDateString(en ? "en-GB" : "vi-VN") : "—";
  return (
    <section className="paid-agreement">
      <h2>{en ? "Rental agreement" : "Hợp đồng thuê kho"}</h2>
      {agreement ? (
        <>
        <dl className="qr-summary-list">
          <div><dt>{en ? "Agreement no." : "Mã hợp đồng"}</dt><dd>{agreement.agreementNo}</dd></div>
          <div><dt>{en ? "Unit" : "Ô kho"}</dt><dd>{agreement.unitCode}</dd></div>
          <div><dt>{en ? "Rental period" : "Thời hạn thuê"}</dt><dd>{date(agreement.startDate)} – {date(agreement.endDate)}</dd></div>
          <div><dt>{en ? "Monthly rent" : "Tiền thuê mỗi tháng"}</dt><dd>{money(agreement.monthlyRate)}</dd></div>
          <div><dt>{en ? "Deposit" : "Tiền cọc"}</dt><dd>{money(agreement.depositBalance)}</dd></div>
        </dl>
        <button type="button" className="underline" data-testid="btn-open-contract" onClick={() => setContractOpen(true)}>
          {en ? "View & print agreement" : "Xem & in hợp đồng"}
        </button>
        {contractOpen && <RentalContractDialog rental={agreement} approved onClose={() => setContractOpen(false)} />}
        </>
      ) : loading ? (
        <p>{en ? "Loading agreement…" : "Đang tải hợp đồng…"}</p>
      ) : (
        <p>{en ? "Agreement unavailable. " : "Chưa tải được hợp đồng. "}
          <button type="button" className="underline" onClick={() => { setLoading(true); retry(n => n + 1); }}>
            {en ? "Try again" : "Thử lại"}
          </button>
        </p>
      )}
    </section>
  );
}
