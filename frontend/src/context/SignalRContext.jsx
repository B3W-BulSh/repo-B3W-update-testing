import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import signalRService from "../services/signalrService";
import { useAuth } from "./AuthContext";
import { notificationText } from "../domain/usecases/notificationText";
import { ticketSubject } from "../domain/usecases/supportTicketText";

// SignalRProvider sits outside LanguageProvider (App.jsx), so read the language LanguageProvider
// writes to <html lang> at the time each event arrives.
const pick = (vi, en) => (typeof document !== "undefined" && document.documentElement.lang === "en" ? en : vi);
const lang = () => pick("vi", "en");
const money = (amount) => pick(
  `${Number(amount || 0).toLocaleString("vi-VN")} đ`,
  `${Number(amount || 0).toLocaleString("en-US")} VND`
);

const SignalRContext = createContext({
  connected: false,
  joinFacility: () => {},
  leaveFacility: () => {},
  subscribe: () => () => {},
  recentEvent: null,
});

export function SignalRProvider({ children }) {
  const { user } = useAuth();
  const [connected, setConnected] = useState(false);
  const [recentEvent, setRecentEvent] = useState(null);
  const [liveToast, setLiveToast] = useState(null);

  useEffect(() => {
    if (!user) {
      signalRService.stop();
      setConnected(false);
      return;
    }

    let cancelled = false;
    const unsubConnection = signalRService.onConnectionChange((isConnected) => {
      if (!cancelled) setConnected(Boolean(isConnected));
    });
    signalRService.start().then((isConnected) => {
      if (!cancelled) {
        setConnected(Boolean(isConnected));
      }
    });

    const handleNotification = (data) => {
      setRecentEvent({ type: "notification", data, time: Date.now() });
      setLiveToast({
        title: notificationText(data?.title, lang()) || pick("Thông báo mới", "New notification"),
        message: notificationText(data?.message, lang()),
        type: "info",
      });
    };

    const unsubs = [
      signalRService.on("NotificationReceived", handleNotification),
      signalRService.on("ReceiveNotification", handleNotification),
      signalRService.on("PaymentPartialReceived", (data) => {
        setRecentEvent({ type: "payment_partial", data, time: Date.now() });
        setLiveToast({
          title: pick("Đã nhận thanh toán một phần", "Partial payment received"),
          message: pick(
            `Đã nhận ${money(data?.paidAmount)} / ${money(data?.totalAmount)}.`,
            `Received ${money(data?.paidAmount)} of ${money(data?.totalAmount)}.`
          ),
          type: "warning",
        });
      }),
      signalRService.on("PaymentSucceeded", (data) => {
        setRecentEvent({ type: "payment_succeeded", data, time: Date.now() });
        setLiveToast({
          title: pick("Thanh toán thành công", "Payment successful"),
          message: pick("Giao dịch VietQR đã được xác nhận.", "Your VietQR transfer has been confirmed."),
          type: "success",
        });
      }),
      signalRService.on("ReservationConfirmed", (data) => {
        setRecentEvent({ type: "reservation_confirmed", data, time: Date.now() });
        setLiveToast({
          title: pick("Đơn đặt chỗ đã xác nhận", "Booking confirmed"),
          message: data?.reservationCode
            ? pick(`Đơn ${data.reservationCode} đã sẵn sàng check-in.`, `Booking ${data.reservationCode} is ready for check-in.`)
            : pick("Đặt chỗ đã được xác nhận.", "Your booking has been confirmed."),
          type: "success",
        });
      }),
      signalRService.on("TicketUpdated", (data) => {
        setRecentEvent({ type: "ticket", data, time: Date.now() });
        setLiveToast({
          title: pick("Cập nhật Ticket", "Ticket updated"),
          message: data?.title
            ? `Ticket #${data.ticketCode || data.id}: ${ticketSubject(data.title, lang())}`
            : pick("Một ticket vừa được cập nhật", "A ticket has just been updated"),
          type: "warning",
        });
      }),
      signalRService.on("TransferRequestUpdated", (data) => {
        setRecentEvent({ type: "transfer", data, time: Date.now() });
        setLiveToast({
          title: pick("Yêu cầu chuyển kho", "Unit transfer request"),
          message: data?.agreementNo
            ? pick(`Hợp đồng ${data.agreementNo} có thay đổi yêu cầu chuyển kho.`, `The transfer request for agreement ${data.agreementNo} has changed.`)
            : pick("Có yêu cầu chuyển kho mới.", "There is a new unit transfer request."),
          type: "info",
        });
      }),
      signalRService.on("TaskAssigned", (data) => {
        setRecentEvent({ type: "task", data, time: Date.now() });
        setLiveToast({
          title: pick("Phân công công việc mới", "New task assigned"),
          message: data?.title || pick("Bạn vừa được phân công một nhiệm vụ mới.", "You have been assigned a new task."),
          type: "success",
        });
      }),
      signalRService.on("RefundUpdated", (data) => {
        setRecentEvent({ type: "refund", data, time: Date.now() });
        setLiveToast({
          title: pick("Cập nhật hoàn cọc", "Deposit refund updated"),
          message: data?.status
            ? pick(`Yêu cầu hoàn cọc của bạn đã chuyển sang trạng thái: ${data.status}`, `Your deposit refund request is now: ${data.status}`)
            : pick("Trạng thái hoàn cọc đã thay đổi.", "Your deposit refund status has changed."),
          type: "success",
        });
      }),
      signalRService.on("UnitStatusChanged", (data) => {
        setRecentEvent({ type: "unit", data, time: Date.now() });
      }),
    ];

    return () => {
      cancelled = true;
      unsubConnection();
      unsubs.forEach((unsub) => unsub());
    };
  }, [user]);

  // Auto-dismiss live toast after 5s
  useEffect(() => {
    if (!liveToast) return;
    const timer = setTimeout(() => {
      setLiveToast(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [liveToast]);

  const joinFacility = useCallback((facilityId) => {
    signalRService.joinFacility(facilityId);
  }, []);

  const leaveFacility = useCallback((facilityId) => {
    signalRService.leaveFacility(facilityId);
  }, []);

  const subscribe = useCallback((eventName, callback) => {
    return signalRService.on(eventName, callback);
  }, []);

  return (
    <SignalRContext.Provider value={{ connected, joinFacility, leaveFacility, subscribe, recentEvent }}>
      {children}
      {liveToast && (
        <div className="fixed bottom-5 right-5 z-[9999] max-w-sm animate-in slide-in-from-bottom-5 duration-300">
          <div className="flex items-start gap-3 rounded-2xl border border-blue-200 bg-white/95 p-4 shadow-2xl backdrop-blur-md">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <span className="material-symbols-outlined text-[18px]">notifications_active</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-900">{liveToast.title}</div>
              <div className="mt-0.5 text-[11px] text-slate-600 line-clamp-2">{liveToast.message}</div>
            </div>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              aria-label={pick("Đóng thông báo", "Dismiss notification")}
              className="text-slate-400 hover:text-slate-600 transition -mr-1 -mt-1 p-1"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
        </div>
      )}
    </SignalRContext.Provider>
  );
}

export function useSignalR() {
  return useContext(SignalRContext);
}
