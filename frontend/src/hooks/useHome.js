import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  getRentalTerms,
  getSizeGuideTabs,
  getHomeHighlights,
  getStorageTypeFilters,
  getSizeFilters,
} from "../data/homeRepository";
import facilityService from "../api/facilityService";
import { DEFAULT_STORAGE_UNIT_IMAGE as STANDARD_IMAGE, getStorageUnitPhoto } from "../constants/assets";
import { storageSizeCode, storageSizeLabel } from "../domain/usecases/storageSize.js";



function getUnitStorageType(unitType) {
  const code = String(unitType?.code || "").toUpperCase();
  const name = String(unitType?.name || "").toLowerCase();

  if (code.includes("MINI") || code.includes("LOCKER") || name.includes("locker")) {
    return "locker";
  }
  if (code.includes("SEAFOOD") || name.includes("freeze") || name.includes("cold") || name.includes("seafood")) {
    return "cold";
  }
  if (code.includes("WARM") || name.includes("warm") || name.includes("heat")) {
    return "warm";
  }
  if (code.includes("CLIMATE") || name.includes("climate")) {
    return "climate";
  }
  return "dry";
}
function shortUnitTypeLabel(unitType) {
  const code = String(unitType?.code || "").toUpperCase();
  const name = String(unitType?.name || "").toLowerCase();
  const area = Number(unitType?.areaM2);
  let condition = "Storage";

  if (code.includes("SEAFOOD") || name.includes("seafood") || name.includes("freeze")) {
    condition = "Cold";
  } else if (code.includes("WARM") || name.includes("warm") || name.includes("heat")) {
    condition = "Warm";
  } else if (code.includes("CLIMATE") || name.includes("climate")) {
    condition = "Climate";
  } else if (code.includes("DRY") || name.includes("dry")) {
    condition = "Dry";
  } else if (code.includes("MINI") || name.includes("locker")) {
    condition = "Locker";
  }

  const size = storageSizeLabel(unitType?.sizeCode);
  return Number.isFinite(area) ? `${size}-${condition}-${area}m²` : `${size}-${condition}`;
}

// Application layer: encapsulates Home (storage search & reservation) page state and data wiring.
export function useHome() {
  const navigate = useNavigate();

  // Search Criteria (Step i)
  const [selectedLocation, setSelectedLocation] = useState("all");
  const [selectedType, setSelectedType] = useState("all");
  const [selectedSize, setSelectedSize] = useState("all");
  const [selectedTerm, setSelectedTerm] = useState("month");
  const [searchKeyword, setSearchKeyword] = useState("");

  // UI state (Step ii)
  const [activeTab, setActiveTab] = useState("units"); // 'units' (ô kho trống) or 'facilities' (điểm kho)
  const [sortBy, setSortBy] = useState("recommended");
  const [activeSizeTab, setActiveSizeTab] = useState("small");

  // Backend-sourced data
  const [facilities, setFacilities] = useState([]);
  const [unitTypes, setUnitTypes] = useState([]);
  const [rawUnits, setRawUnits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [loadAttempt, setLoadAttempt] = useState(0);
  const retry = () => {
    setLoading(true);
    setError("");
    setLoadAttempt((attempt) => attempt + 1);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      facilityService.getFacilities(),
      facilityService.getUnitTypes(),
    ])
      .then(async ([facilitiesRes, unitTypesRes]) => {
        // Propagate availability failures instead of treating them as empty inventory.
        const unitsRes = (await Promise.all(
          facilitiesRes.map((facility) => facilityService.getAvailableUnits(facility.id))
        )).flat();
        if (!active) return;
        setFacilities(facilitiesRes);
        setUnitTypes(unitTypesRes);
        setRawUnits(unitsRes);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || "Không thể tải dữ liệu điểm kho. Vui lòng thử lại.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  // Static UI reference data (not backend-driven)
  const rentalTerms = useMemo(() => getRentalTerms(), []);
  const sizeGuideTabs = useMemo(() => getSizeGuideTabs(unitTypes), [unitTypes]);
  const highlights = useMemo(() => getHomeHighlights(), []);

  const facilityById = useMemo(() => new Map(facilities.map((f) => [f.id, f])), [facilities]);
  const unitTypeById = useMemo(() => new Map(unitTypes.map((t) => [t.id, t])), [unitTypes]);

  const availableFacilityIds = useMemo(
    () => new Set(rawUnits.map((unit) => String(unit.facilityId))),
    [rawUnits]
  );

  const availableUnitTypeIds = useMemo(
    () => new Set(rawUnits.map((unit) => String(unit.unitTypeId))),
    [rawUnits]
  );

  const locations = useMemo(
    () => [
      { id: "all", label: "All Locations" },
      ...facilities
        .filter((facility) => availableFacilityIds.has(String(facility.id)))
        .map((facility) => ({
          id: String(facility.id),
          label: facility.city ? `${facility.name} · ${facility.city}` : facility.name,
        })),
    ],
    [facilities, availableFacilityIds]
  );

  // Adapt raw storage units (backend shape) into the shape the UI cards expect
  const allUnits = useMemo(() => {
    return rawUnits.map((u) => {
      const facility = facilityById.get(u.facilityId);
      const unitType = unitTypeById.get(u.unitTypeId);

      let climateNote = "Ambient Dry Storage";
      const typeCode = String(unitType?.code || "").toUpperCase();
      const typeNameLower = String(unitType?.name || "").toLowerCase();
      if (typeCode === "XL-CLIMATE" || typeNameLower.includes("dual")) {
        climateNote = "Dual Climate Controlled";
      } else if (typeCode === "M-SEAFOOD" || typeNameLower.includes("freeze")) {
        climateNote = "Sub-Zero Deep Freeze";
      } else if (typeCode === "S-SEAFOOD" || typeNameLower.includes("chilled")) {
        climateNote = "Chilled Cold Storage";
      } else if (typeCode.includes("WARM") || typeNameLower.includes("warm")) {
        climateNote = "Heated (22°C–26°C)";
      } else if (typeCode === "MINI-DRY") {
        climateNote = "Smart Dry Locker";
      }

      const categoryName = u.storageCategory || u.categoryName || unitType?.categoryName || unitType?.name || "Kho hàng khô";
      const length = u.customLengthM ?? u.length ?? unitType?.lengthM ?? 2;
      const width = u.customWidthM ?? u.width ?? unitType?.widthM ?? 1.5;
      const height = u.customHeightM ?? u.height ?? unitType?.heightM ?? 2.5;
      const area = u.customAreaM2 ?? u.area ?? u.areaM2 ?? unitType?.areaM2 ?? Number((length * width).toFixed(1));
      const dimension = `${length}m × ${width}m`;

      return {
        id: u.id,
        unitCode: u.unitCode,
        facilityId: u.facilityId,
        facilityName: facility?.name || "",
        address: facility?.address || "",
        floorLabel: u.floorLabel || "1",
        zoneLabel: u.zoneLabel || "A",
        floor: [u.floorLabel && `Tầng ${u.floorLabel}`, u.zoneLabel && `Khu ${u.zoneLabel}`]
          .filter(Boolean)
          .join(" • "),
        unitTypeId: u.unitTypeId,
        typeCode: u.typeCode || unitType?.code || "",
        categoryName,
        typeName: categoryName,
        climateControlled: Boolean(unitType?.climateControlled),
        storageType: getUnitStorageType(unitType),
        climateNote,
        type: unitType?.climateControlled ? "climate" : "standard",
        sizeCategory: storageSizeCode(unitType),
        dimension,
        sizeLabel: dimension,
        length,
        width,
        height: `${height}m`,
        area,
        areaM2: area,
        volume: u.volume ?? `${(area * height).toFixed(1)} m³`,
        fitNote: unitType?.description || "",
        rentPrice: u.monthlyRate ?? u.monthlyPrice ?? 0,
        depositPrice: null,
        image: u.imageUrl || getStorageUnitPhoto(unitType?.code, u.id),
      };
    });
  }, [rawUnits, facilityById, unitTypeById]);

  const sizeFilters = useMemo(() => getSizeFilters(unitTypes), [unitTypes]);

  // Dynamic storage categories derived from actual units in the system
  const storageTypes = useMemo(() => {
    const seen = new Set();
    const types = [
      { id: "all", label: "All Categories", desc: "Tất cả loại kho", icon: "warehouse" },
    ];

    allUnits.forEach((u) => {
      const cat = (u.categoryName || "").trim();
      if (cat && !seen.has(cat)) {
        seen.add(cat);
        types.push({
          id: cat,
          label: cat,
          desc: cat,
          icon: "inventory_2",
        });
      }
    });

    return types;
  }, [allUnits]);

  const facilitiesWithFromPrice = useMemo(() => {
    return facilities.map((f) => {
      const unitsAtFacility = allUnits.filter((u) => u.facilityId === f.id);
      const minPrice = unitsAtFacility.reduce(
        (min, u) => (min == null || u.rentPrice < min ? u.rentPrice : min),
        null
      );
      return {
        id: f.id,
        locationId: String(f.id),
        name: f.name,
        address: f.address,
        city: f.city || "",
        badge: f.code,
        note: f.availableUnitCount > 0 ? `Còn ${f.availableUnitCount} ô kho trống` : "Hiện đã hết chỗ",
        noteTone: f.availableUnitCount > 0 ? "text-[#0e7b4c]" : "text-[#b45309]",
        availableCount: f.availableUnitCount,
        fromValue: minPrice,
        perks: [`Giờ mở cửa ${(f.openingTime || "").slice(0, 5)} - ${(f.closingTime || "").slice(0, 5)}`],
        image: STANDARD_IMAGE,
      };
    });
  }, [facilities, allUnits]);

  // Filter and sort available units
  const filteredUnits = useMemo(() => {
    return allUnits
      .filter((unit) => {
        // Location filter
        if (selectedLocation !== "all" && String(unit.facilityId) !== selectedLocation) {
          return false;
        }

        // Storage Type (Preservation Condition / Category) filter
        if (selectedType !== "all" && unit.categoryName !== selectedType && unit.storageType !== selectedType) {
          return false;
        }

        // Size filter
        if (selectedSize !== "all" && unit.sizeCategory !== selectedSize) {
          return false;
        }

        // Keyword filter
        if (searchKeyword.trim()) {
          const query = searchKeyword.toLowerCase();
          const matchCode = unit.unitCode.toLowerCase().includes(query);
          const matchFac = unit.facilityName.toLowerCase().includes(query);
          const matchAddr = unit.address.toLowerCase().includes(query);
          const matchType = unit.typeName.toLowerCase().includes(query);
          const matchTypeCode = (unit.typeCode || "").toLowerCase().includes(query);
          const matchClimate = (unit.climateNote || "").toLowerCase().includes(query);
          if (!matchCode && !matchFac && !matchAddr && !matchType && !matchTypeCode && !matchClimate) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === "price-asc") return a.rentPrice - b.rentPrice;
        if (sortBy === "price-desc") return b.rentPrice - a.rentPrice;
        if (sortBy === "size") return (b.areaM2 ?? 0) - (a.areaM2 ?? 0);
        // Default: recommended (medium sizes / top discount first)
        return a.rentPrice - b.rentPrice;
      });
  }, [allUnits, selectedLocation, selectedType, selectedSize, searchKeyword, sortBy]);

  // Filter facilities
  const filteredFacilities = useMemo(() => {
    return facilitiesWithFromPrice.filter((f) => {
      if (selectedLocation !== "all" && f.locationId !== selectedLocation) {
        return false;
      }
      if (searchKeyword.trim()) {
        const query = searchKeyword.toLowerCase();
        return f.name.toLowerCase().includes(query) || f.address.toLowerCase().includes(query);
      }
      return true;
    });
  }, [facilitiesWithFromPrice, selectedLocation, searchKeyword]);

  // Navigate to storage reservation detail with chosen unit
  const handleSelectUnit = (unit) => {
    navigate("/customer/storage-detail", { state: { unit } });
  };

  const goToStorageDetail = () => {
    // If user clicked general reserve, pick the first available unit or default
    const fallbackUnit = filteredUnits[0] || allUnits[0];
    navigate("/customer/storage-detail", { state: { unit: fallbackUnit } });
  };

  const resetFilters = () => {
    setSelectedLocation("all");
    setSelectedType("all");
    setSelectedSize("all");
    setSelectedTerm("month");
    setSearchKeyword("");
    setSortBy("recommended");
  };

  return {
    // Filter controls
    selectedLocation,
    setSelectedLocation,
    selectedType,
    setSelectedType,
    selectedSize,
    setSelectedSize,
    selectedTerm,
    setSelectedTerm,
    searchKeyword,
    setSearchKeyword,
    resetFilters,

    // UI state
    activeTab,
    setActiveTab,
    sortBy,
    setSortBy,
    activeSizeTab,
    setActiveSizeTab,

    // Collections
    locations,
    storageTypes,
    sizeFilters,
    rentalTerms,
    allUnits,
    allFacilities: facilitiesWithFromPrice,
    filteredUnits,
    filteredFacilities,
    sizeGuideTabs,
    highlights,

    // Data loading state
    loading,
    error,
    retry,

    // Navigation
    handleSelectUnit,
    goToStorageDetail,
  };
}
