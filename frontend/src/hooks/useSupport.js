import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { isEndedAgreementStatus } from "../domain/usecases/storageEntryAccess";
import rentalService from "../api/customerRentalService";
import { SUPPORT_CATEGORIES } from "../data/supportCategories";

import supportService from "../api/customerSupportService";
import { useAuth } from "./useAuth";

function toTicketView(ticket) {
  const status = (ticket.status || "open").toLowerCase();
  const group = ["open", "pending_manager_review", "pending"].includes(status) ? "pending"
    : ["resolved", "closed", "cancelled"].includes(status) ? "finished" : "processing";
  return {
    id: ticket.id,
    ticketNo: ticket.ticketNo || String(ticket.id),
    status,
    group,
    title: ticket.subject,
    createdAt: ticket.createdAt,
  };
}

// Application layer: encapsulates Support page state, filtering and data wiring.
export function useSupport() {
  const { user } = useAuth();
  const [activeRentals, setActiveRentals] = useState([]);
  const [rentalsLoading, setRentalsLoading] = useState(true);
  const { lang, t } = useLanguage();

  const [tickets, setTickets] = useState([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [ticketsError, setTicketsError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submitLock = useRef(false);

  useEffect(() => {
    if (!user) {
      setTickets([]);
      setTicketsLoading(false);
      return;
    }
    let active = true;
    supportService.getTickets()
      .then((data) => { if (active) setTickets(data.map(toTicketView)); })
      .catch((error) => { if (active) setTicketsError(error.message || "Unable to load tickets."); })
      .finally(() => { if (active) setTicketsLoading(false); });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!user) {
      setActiveRentals([]);
      setRentalsLoading(false);
      return;
    }
    let active = true;
    rentalService
      .getMyRentals()
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : [];
        const activeList = list.filter((r) => !isEndedAgreementStatus(r.status) && r.agreementId != null && !r.isReservationFallback);
        setActiveRentals(activeList);

      })
      .catch((err) => {
        if (active) setSubmitError(err.message || "Unable to load your rentals.");
      })
      .finally(() => {
        if (active) setRentalsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  const [activeTicketTab, setActiveTicketTab] = useState("all");
  const [priority, setPriority] = useState("normal");
  const [allowMasterKey, setAllowMasterKey] = useState(false);
  const [selectedUnitCode, setSelectedUnitCode] = useState("");
  const [category, setCategory] = useState("access");
  const [description, setDescription] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  useEffect(() => {
    if (activeRentals.length && !selectedUnitCode) {
      setSelectedUnitCode(String(activeRentals[0].agreementId));
    }
  }, [activeRentals, selectedUnitCode]);

  const ticketTabs = useMemo(() => [
    { id: "all", label: lang === "vi" ? "Tất cả" : "All" },
    { id: "pending", label: lang === "vi" ? "Chờ xử lý" : "Pending" },
    { id: "processing", label: lang === "vi" ? "Đang xử lý" : "In progress" },
    { id: "finished", label: lang === "vi" ? "Đã kết thúc" : "Finished" },
  ].map(tab => ({
    ...tab,
    count: tab.id === "all" ? tickets.length : tickets.filter(ticket => ticket.group === tab.id).length,
  })), [tickets, lang]);

  const filteredTickets = activeTicketTab === "all"
    ? tickets : tickets.filter(ticket => ticket.group === activeTicketTab);
  const rental = activeRentals.find(r => String(r.agreementId) === selectedUnitCode);

  const addTicket = async () => {
    if (submitLock.current) return;
    setSubmitSuccess(false);
    setSubmitError("");
    if (!rental?.facilityId) {
      setSubmitError(lang === "vi" ? "Vui lòng chọn ô kho còn hợp đồng." : "Please select an active rental before submitting a request.");
      return;
    }
    if (!description.trim()) {
      setSubmitError(lang === "vi" ? "Vui lòng mô tả vấn đề." : "Please describe the issue.");
      return;
    }
    const selectedCategory = SUPPORT_CATEGORIES.find((item) => item.value === category);
    if (!selectedCategory) {
      setSubmitError(lang === "vi" ? "Vui lòng chọn loại vấn đề." : "Please select a valid issue category.");
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    try {
      const ticket = await supportService.createTicket({
        facilityId: rental.facilityId,
        agreementId: rental.agreementId,
        storageUnitId: rental.storageUnitId,
        category,
        priority: priority === "urgent" ? "urgent" : "normal",
        subject: t("support.cat_" + category, selectedCategory.label) + " · " + rental.unitCode,
        description: description.trim() + (allowMasterKey ? "\n\nCustomer allows master key access while away." : ""),
        attachments: attachments.map((file) => ({
          fileName: file.fileName || file.originalName,
          mimeType: file.mimeType || file.contentType,
          fileSizeBytes: file.fileSizeBytes,
          objectUrl: file.objectUrl || file.url,
        })),
      });
      setTickets((current) => [toTicketView(ticket), ...current]);
      setActiveTicketTab("all");
      setSubmitSuccess(true);
      setDescription("");
      setAttachments([]);
      setAllowMasterKey(false);
      setPriority("normal");
    } catch (error) {
      setSubmitError(error.message || "Unable to submit the request. Please try again.");
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  return {
    ticketTabs,
    activeTicketTab,
    setActiveTicketTab,
    priority,
    setPriority,
    allowMasterKey,
    setAllowMasterKey,
    filteredTickets,
    facilityName: rental?.facilityName,
    hasSelectedRental: Boolean(rental?.facilityId),
    activeRentals,
    rentalsLoading,
    selectedUnitCode,
    setSelectedUnitCode,
    category,
    setCategory,
    description,
    setDescription,
    attachments,
    addAttachment: (file) => setAttachments((current) => [...current, file]),
    removeAttachment: (url) => setAttachments((current) => current.filter((file) => file.url !== url)),
    submitSuccess,
    submitError,
    submitting,
    ticketsLoading,
    ticketsError,
    addTicket,
    tickets,
    updateTicket: (ticket) => setTickets((current) => current.map((item) => item.id === ticket.id ? toTicketView(ticket) : item)),
  };
}
