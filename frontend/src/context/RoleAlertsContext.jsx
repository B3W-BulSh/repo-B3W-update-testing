import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "./LanguageContext";
import { useSignalR } from "./SignalRContext";
import staffFacilityService from "../api/staffFacilityService";
import staffReservationService from "../api/staffReservationService";
import staffSupportService from "../api/staffSupportService";
import staffInspectionService from "../api/staffInspectionService";
import staffAgreementService from "../api/staffAgreementService";
import staffRentalApi from "../services/api/staffRentalApi";
import adminOpsExtrasService from "../api/adminOpsExtrasService";
import adminPoliciesService from "../api/adminPoliciesService";
import adminFacilityService from "../api/adminFacilityService";
import adminDashboardService from "../api/adminDashboardService";
import adminAuditLogService from "../api/adminAuditLogService";
import adminUserService from "../api/adminUserService";
import {
  buildAdminAlerts,
  buildBomAlerts,
  buildStaffAlerts,
  getVietnamTodayIso,
  resolveNotificationPortal,
} from "../domain/usecases/roleAlerts";

const RoleAlertsContext = createContext(null);

const toList = (value) => (Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : []);
const settledValue = (result, fallback) => (result?.status === "fulfilled" ? result.value : fallback);

async function fetchRemainingPages(firstPage, fetchPage, pageSize = 100, maxPages = 5) {
  const firstItems = toList(firstPage);
  const totalCount = Number(firstPage?.totalCount ?? firstItems.length);
  if (totalCount <= firstItems.length || firstItems.length === 0) {
    return firstItems;
  }
  const totalPages = Math.min(maxPages, Math.ceil(totalCount / pageSize));
  const rest = await Promise.allSettled(
    Array.from({ length: totalPages - 1 }, (_, index) => fetchPage(index + 2)),
  );
  const combined = [...firstItems];
  for (const res of rest) {
    if (res.status === "fulfilled") {
      combined.push(...toList(res.value));
    }
  }
  return combined;
}

const EMPTY_STATE = Object.freeze({
  portal: null,
  snapshot: {},
  partial: false,
  loading: false,
  updatedAt: null,
});

export function RoleAlertsProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const { lang } = useLanguage();
  const { pathname } = useLocation();
  const { subscribe, joinFacility } = useSignalR();

  const portal = useMemo(
    () => (isAuthenticated ? resolveNotificationPortal(pathname, user) : null),
    [isAuthenticated, pathname, user],
  );

  const fallbackFacilityId = user?.facilityId ? Number(user.facilityId) : null;
  const sequence = useRef(0);
  const [state, setState] = useState(EMPTY_STATE);

  const load = useCallback(async () => {
    if (!portal) {
      sequence.current += 1;
      setState(EMPTY_STATE);
      return;
    }

    const requestId = ++sequence.current;
    setState((prev) => ({
      ...prev,
      portal,
      loading: true,
    }));

    const todayStr = getVietnamTodayIso();

    if (portal === "staff") {
      let facilityId = fallbackFacilityId;
      try {
        const myFac = await staffFacilityService.getMyFacility();
        if (myFac?.facilityId) facilityId = Number(myFac.facilityId);
      } catch {
        // Keep fallback user.facilityId if available
      }
      if (requestId !== sequence.current) return;
      if (!facilityId) {
        setState({
          portal,
          snapshot: {},
          partial: false,
          loading: false,
          updatedAt: Date.now(),
        });
        return;
      }

      joinFacility?.(facilityId);

      const results = await Promise.allSettled([
        staffReservationService.lookup("", facilityId, "all"),
        staffSupportService.getTickets({ facilityId, onlyAssignedToMe: true }),
        staffInspectionService.getAssignedInspections({ facilityId }),
        staffRentalApi.getRefundsQueue(facilityId),
        staffAgreementService.getOverdueAgreements(facilityId),
      ]);
      if (requestId !== sequence.current) return;

      const partial = results.some((r) => r.status === "rejected");
      setState({
        portal,
        partial,
        loading: false,
        updatedAt: Date.now(),
        snapshot: {
          reservations: settledValue(results[0], []),
          tickets: settledValue(results[1], []),
          inspections: settledValue(results[2], []),
          refundsQueue: settledValue(results[3], []),
          overdueAgreements: settledValue(results[4], []),
        },
      });
      return;
    }

    if (portal === "bom") {
      const results = await Promise.allSettled([
        adminOpsExtrasService.getDelinquentCases(),
        adminOpsExtrasService.getCompensationClaims(),
        adminPoliciesService.getPolicies(),
        adminFacilityService.getFacilities({ PageNumber: 1, PageSize: 100 }),
        adminOpsExtrasService.getUnitTypes(),
        adminOpsExtrasService.getPricingRates(undefined, { EffectiveOn: todayStr, PageNumber: 1, PageSize: 100 }),
        adminOpsExtrasService.getPricingFees({ FeeType: "late_fee", PageNumber: 1, PageSize: 100 }),
        adminDashboardService.getOverview(),
      ]);
      if (requestId !== sequence.current) return;

      let rates = settledValue(results[5], []);
      if (results[5].status === "fulfilled" && Number(results[5].value?.totalCount || 0) > 100) {
        rates = await fetchRemainingPages(
          results[5].value,
          (page) => adminOpsExtrasService.getPricingRates(undefined, { EffectiveOn: todayStr, PageNumber: page, PageSize: 100 }),
          100,
        );
        if (requestId !== sequence.current) return;
      }

      const partial = results.some((r) => r.status === "rejected");
      setState({
        portal,
        partial,
        loading: false,
        updatedAt: Date.now(),
        snapshot: {
          delinquentCases: settledValue(results[0], []),
          compensationClaims: settledValue(results[1], []),
          policies: settledValue(results[2], []),
          facilities: settledValue(results[3], []),
          unitTypes: settledValue(results[4], []),
          rates,
          fees: settledValue(results[6], []),
          overview: settledValue(results[7], null),
          unavailable: {
            facilities: results[3].status === "rejected",
            unitTypes: results[4].status === "rejected",
            rates: results[5].status === "rejected",
            fees: results[6].status === "rejected",
            overview: results[7].status === "rejected",
          },
        },
      });
      return;
    }

    if (portal === "admin") {
      const fromDate24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const results = await Promise.allSettled([
        adminAuditLogService.getLoginHistory({ IsSuspiciousOnly: true, PageNumber: 1, PageSize: 20 }),
        adminUserService.getUsers({ Status: "locked", PageNumber: 1, PageSize: 20 }),
        adminUserService.getUsers({ Status: "disabled", PageNumber: 1, PageSize: 20 }),
        adminUserService.getUsers({ Status: "active", PageNumber: 1, PageSize: 100 }),
        adminFacilityService.getFacilities({ PageNumber: 1, PageSize: 100 }),
        adminAuditLogService.getLogs({ FromDate: fromDate24h, PageNumber: 1, PageSize: 50 }),
      ]);
      if (requestId !== sequence.current) return;

      let activeUsers = settledValue(results[3], []);
      if (results[3].status === "fulfilled" && Number(results[3].value?.totalCount || 0) > 100) {
        activeUsers = await fetchRemainingPages(
          results[3].value,
          (page) => adminUserService.getUsers({ Status: "active", PageNumber: page, PageSize: 100 }),
          100,
        );
        if (requestId !== sequence.current) return;
      }

      const lockedRes = settledValue(results[1], null);
      const disabledRes = settledValue(results[2], null);
      const partial = results.some((r) => r.status === "rejected");

      setState({
        portal,
        partial,
        loading: false,
        updatedAt: Date.now(),
        snapshot: {
          loginHistoryReport: settledValue(results[0], null),
          lockedUsersCount: Number(lockedRes?.totalCount ?? toList(lockedRes).length ?? 0),
          disabledUsersCount: Number(disabledRes?.totalCount ?? toList(disabledRes).length ?? 0),
          activeUsers,
          facilities: settledValue(results[4], []),
          auditLogs24h: settledValue(results[5], []),
        },
      });
    }
  }, [portal, fallbackFacilityId, joinFacility]);

  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!portal || !subscribe) return undefined;
    let debounceTimer = null;
    const scheduleReload = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        load();
      }, 400);
    };

    const eventsByPortal = {
      staff: ["TaskAssigned", "NotificationReceived", "TicketUpdated", "UnitStatusChanged", "RefundUpdated"],
      bom: ["NotificationReceived", "UnitStatusChanged"],
      admin: ["NotificationReceived"],
    };

    const unsubscribers = (eventsByPortal[portal] || []).map((eventName) =>
      subscribe(eventName, scheduleReload),
    );

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      for (const unsub of unsubscribers) {
        if (typeof unsub === "function") unsub();
      }
    };
  }, [portal, subscribe, load]);

  const alerts = useMemo(() => {
    if (!portal || state.portal !== portal) return [];
    if (portal === "staff") return buildStaffAlerts(state.snapshot, lang);
    if (portal === "bom") return buildBomAlerts(state.snapshot, lang);
    if (portal === "admin") return buildAdminAlerts(state.snapshot, lang);
    return [];
  }, [portal, state.portal, state.snapshot, lang]);

  const value = useMemo(
    () => ({
      portal,
      alerts,
      partial: state.partial,
      loading: state.loading,
      updatedAt: state.updatedAt,
      load,
    }),
    [portal, alerts, state.partial, state.loading, state.updatedAt, load],
  );

  return <RoleAlertsContext.Provider value={value}>{children}</RoleAlertsContext.Provider>;
}

export function useRoleAlerts() {
  return useContext(RoleAlertsContext);
}
