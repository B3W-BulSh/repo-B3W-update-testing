import { useLanguage } from "../../context/LanguageContext";
import React, { useState, useRef, useEffect, useId, useCallback } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check } from "lucide-react";

export interface SelectOption {
  value: string | number;
  label: React.ReactNode;
  disabled?: boolean;
}

export interface SelectDropdownProps {
  portalContainerRef?: React.RefObject<HTMLElement | null>;
  id?: string;
  name?: string;
  label?: string;
  value?: string | number | null;
  defaultValue?: string | number | null;
  options?: SelectOption[];
  onChange?: (val: any) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
  children?: React.ReactNode;
}

export const SelectDropdown: React.FC<SelectDropdownProps> = ({
  portalContainerRef,
  id,
  name,
  label,
  value,
  defaultValue,
  options = [],
  onChange,
  placeholder,

  disabled = false,
  required = false,
  className = "",
  triggerClassName = "",
  menuClassName = "",
  children,
}) => {
  const { t } = useLanguage();
  const effectivePlaceholder = placeholder ?? t("common.select_option", "Chọn một tùy chọn...");
  const generatedId = useId();
  const selectId = id || generatedId;
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [portalStyle, setPortalStyle] = useState<React.CSSProperties | null>(null);

  const updateMenuPosition = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const shouldOpenUpward = spaceBelow < 240 && spaceAbove > spaceBelow;
    setOpenUpward(shouldOpenUpward);

    const target = portalContainerRef?.current ?? null;
    setPortalTarget(target);

    if (target) {
      const maxWidth = Math.min(window.innerWidth - 24, 416);
      const minWidth = Math.min(rect.width, maxWidth);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - minWidth - 12));
      setPortalStyle({
        position: "fixed",
        left: `${left}px`,
        minWidth: `${minWidth}px`,
        maxWidth: `${maxWidth}px`,
        ...(shouldOpenUpward
          ? { bottom: `${Math.max(12, window.innerHeight - rect.top + 6)}px` }
          : { top: `${Math.min(window.innerHeight - 12, rect.bottom + 6)}px` }),
      });
    } else {
      setPortalStyle(null);
    }
  }, [portalContainerRef]);

  useEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();
    if (!portalContainerRef?.current) return;

    const handleScrollOrResize = (event: Event) => {
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) {
        return;
      }
      setIsOpen(false);
    };

    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);
    return () => {
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [isOpen, portalContainerRef, updateMenuPosition]);

  // Extract options from props or children (<option value="xyz">Label</option>)
  const parsedOptions: SelectOption[] = React.useMemo(() => {
    if (options && options.length > 0) {
      return options;
    }
    const extracted: SelectOption[] = [];
    React.Children.forEach(children, (child) => {
      if (React.isValidElement(child) && (child.type === "option" || (child.props && "value" in (child.props as object)))) {
        const props = child.props as any;
        const val = props.value;
        const lbl = props.children || props.label || String(val);
        extracted.push({
          value: val,
          label: lbl,
          disabled: props.disabled,
        });
      }
    });
    return extracted;
  }, [options, children]);

  // Handle uncontrolled vs controlled
  const [internalValue, setInternalValue] = useState<string | number>(
    value ?? defaultValue ?? ""
  );

  useEffect(() => {
    if (value !== undefined && value !== null) {
      setInternalValue(value);
    }
  }, [value]);

  // Find currently selected option
  const selectedOption = parsedOptions.find(
    (opt) => String(opt.value) === String(internalValue)
  );

  // Close when clicking outside
  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  // Keyboard navigation
  function handleKeyDown(e: React.KeyboardEvent) {
    if (disabled) return;
    if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
      e.preventDefault();
      setIsOpen(true);
    } else if (e.key === "Escape" && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
      triggerRef.current?.focus();
    }
  }

  function handleSelect(option: SelectOption) {
    if (option.disabled || disabled) return;
    setInternalValue(option.value);
    setIsOpen(false);

    if (onChange) {
      try {
        onChange({
          target: { value: option.value, name: name || selectId },
          currentTarget: { value: option.value, name: name || selectId },
        });
      } catch {
        onChange(option.value);
      }
    }
  }

  return (
    <div
      ref={containerRef}
      className={`relative inline-block w-full ${className}`}
    >
      {label && (
        <label
          htmlFor={selectId}
          className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
        >
          {label}
          {required && <span className="text-rose-500 ml-0.5">*</span>}
        </label>
      )}

      {/* Hidden input for HTML form compliance */}
      <input
        type="hidden"
        id={selectId}
        name={name}
        value={String(internalValue ?? "")}
        required={required}
      />

      <button
        ref={triggerRef}
        id={label ? undefined : `${selectId}-trigger`}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-zinc-100 shadow-xs hover:bg-zinc-50/80 dark:hover:bg-zinc-800/80 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer ${
          disabled ? "opacity-50 cursor-not-allowed" : ""
        } ${isOpen ? "ring-2 ring-blue-500/20 border-blue-500" : ""} ${triggerClassName}`}
      >
        <span
          className={`truncate ${
            selectedOption
              ? "text-zinc-900 dark:text-zinc-100 font-medium"
              : "text-zinc-400 dark:text-zinc-500"
          }`}
        >
          {selectedOption ? selectedOption.label : effectivePlaceholder}
        </span>

        <ChevronDown
          size={15}
          className={`text-zinc-400 shrink-0 transition-transform duration-200 ${
            isOpen ? "rotate-180 text-zinc-700 dark:text-zinc-300" : ""
          }`}
        />
      </button>

      {isOpen &&
        (() => {
          const menuNode = (
            <div
              ref={menuRef}
              role="listbox"
              data-lenis-prevent
              tabIndex={-1}
              style={portalStyle ?? undefined}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsOpen(false);
                  triggerRef.current?.focus();
                }
              }}
              className={`${
                portalStyle
                  ? "w-max"
                  : `absolute left-0 min-w-full w-max max-w-[min(90vw,26rem)] ${openUpward ? "bottom-full mb-1.5" : "top-full mt-1.5"}`
              } max-h-60 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-1 shadow-xl backdrop-blur-md z-[99999] animate-in fade-in-0 zoom-in-95 ${menuClassName}`}
            >
              {parsedOptions.length === 0 ? (
                <div className="px-3 py-2 text-xs text-zinc-400 text-center">
                  {t("common.no_options", "Không có tùy chọn nào")}
                </div>
              ) : (
                parsedOptions.map((opt) => {
                  const isSelected = String(opt.value) === String(internalValue);
                  return (
                    <div
                      key={String(opt.value)}
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelect(opt)}
                      className={`flex items-center justify-between px-3 py-2 text-sm rounded-xl cursor-pointer transition-colors ${
                        opt.disabled
                          ? "opacity-40 cursor-not-allowed"
                          : isSelected
                          ? "bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 font-semibold"
                          : "text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
                      }`}
                    >
                      <span className="whitespace-nowrap pr-2">{opt.label}</span>
                      {isSelected && (
                        <Check
                          size={14}
                          className="text-blue-600 dark:text-blue-400 shrink-0 ml-2"
                        />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          );

          return portalTarget
            ? createPortal(menuNode, portalTarget)
            : menuNode;
        })()}
    </div>
  );
};

export default SelectDropdown;
