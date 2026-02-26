import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Autocomplete, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Select, TextField, Typography } from "@mui/material";
import { useRef } from "react";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import EventNoteRoundedIcon from "@mui/icons-material/EventNoteRounded";
import SaveRoundedIcon from "@mui/icons-material/SaveRounded";
import ScheduleOutlinedIcon from "@mui/icons-material/ScheduleOutlined";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import {
  completeMaintenanceWorkOrder,
  completeMaintenanceRequest,
  completeTour,
  getProperties,
  getScheduleItems,
  patchMaintenanceRequest,
  scheduleTour,
  updateWorkOrder,
} from "../services/api";
import { getNeutral, getProduct, priority as priorityTokens, status as statusTokens } from "../onyx-tokens";
import { useThemeMode } from "../services/themeContext";
import "./Schedule.css";

const VIEW_OPTIONS = [
  { value: "month", label: "Month" },
  { value: "week", label: "Week" },
  { value: "list", label: "Agenda" },
];

const KIND_OPTIONS = [
  { value: "tour", label: "Tours" },
  { value: "work_order", label: "Work Orders" },
  { value: "maintenance_request", label: "Requests" },
];

const MONTH_DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const STATUS_DEFAULTS = ["scheduled", "assigned", "accepted", "in_progress", "completed", "cancelled", "canceled", "rejected", "open", "pending"];
const DEFAULT_EMPTY_WINDOW_MESSAGE = "No schedule items match this view.";
const WEEK_START_HOUR = 7;
const WEEK_END_HOUR = 19;
const WEEK_HOUR_HEIGHT = 48;

const DAYS_WITHOUT_TIME = /^\d{4}-\d{2}-\d{2}$/;
const toClean = (value) => `${value || ""}`.trim();
const toNormalized = (value) => toClean(value).toLowerCase();
const toTwoDigits = (value) => `${Math.abs(value)}`.padStart(2, "0");

const toLocalDateTimeWithOffset = (date) => {
  if (!date || Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = toTwoDigits(date.getMonth() + 1);
  const day = toTwoDigits(date.getDate());
  const hour = toTwoDigits(date.getHours());
  const minute = toTwoDigits(date.getMinutes());
  const second = toTwoDigits(date.getSeconds());
  const offsetMinutes = date.getTimezoneOffset();
  const sign = offsetMinutes <= 0 ? "+" : "-";
  const absoluteOffset = Math.abs(offsetMinutes);
  const offsetHours = toTwoDigits(Math.floor(absoluteOffset / 60));
  const offsetRemainder = toTwoDigits(absoluteOffset % 60);

  return `${year}-${month}-${day}T${hour}:${minute}:${second}${sign}${offsetHours}:${offsetRemainder}`;
};

const asDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const raw = `${value}`.trim();
  if (!raw) return null;
  if (DAYS_WITHOUT_TIME.test(raw)) {
    const [year, month, day] = raw.split("-").map((part) => Number.parseInt(part, 10));
    if ([year, month, day].some((value) => Number.isNaN(value))) return null;
    const date = new Date(year, month - 1, day, 0, 0, 0, 0);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const asDateKey = (value) => {
  if (!value) return "";
  const year = value.getFullYear();
  const month = `${value.getMonth() + 1}`.padStart(2, "0");
  const day = `${value.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const toDateOnlyInput = (value) => {
  if (!value) return "";
  const date = asDate(value);
  if (!date) return "";
  return `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, "0")}-${`${date.getDate()}`.padStart(2, "0")}`;
};

const parseNextPage = (value) => {
  if (!value || typeof value !== "string") {
    return null;
  }
  const match = value.match(/[?&]page=(\d+)/);
  if (!match) {
    return null;
  }
  const nextPage = Number.parseInt(match[1], 10);
  return Number.isNaN(nextPage) || nextPage <= 0 ? null : nextPage;
};

const startOfDay = (value) => {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
};

const endOfDay = (value) => {
  const date = new Date(value);
  date.setHours(23, 59, 59, 999);
  return date;
};

const addDays = (value, count) => {
  const date = new Date(value);
  date.setDate(date.getDate() + count);
  return date;
};

const addMonths = (value, count) => {
  const date = new Date(value);
  date.setDate(1);
  date.setMonth(date.getMonth() + count);
  return date;
};

const startOfWeek = (value) => {
  const date = startOfDay(value);
  const day = date.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  return addDays(date, offset);
};

const monthStart = (value) => {
  const date = new Date(value);
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  return date;
};

const monthEnd = (value) => {
  const date = monthStart(value);
  date.setMonth(date.getMonth() + 1);
  date.setDate(0);
  return endOfDay(date);
};

const formatDateTimeDisplay = (value) =>
  `${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(value)} - ${new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(value)}`;

const formatShortDate = (value) =>
  new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(value);
const formatMonth = (value) =>
  new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(value);
const formatWeekDay = (value) =>
  new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "numeric",
    day: "numeric",
  }).format(value);
const formatTime = (value) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(value);

const toInputDate = (value) => {
  const date = asDate(value);
  if (!date) return "";
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const toInputTime = (value) => {
  const date = asDate(value);
  if (!date) return "";
  return `${`${date.getHours()}`.padStart(2, "0")}:${`${date.getMinutes()}`.padStart(2, "0")}`;
};

const toIsoDateTime = (dateValue, timeValue) => {
  if (!dateValue) return null;
  const [year, month, day] = `${dateValue}`.split("-").map((entry) => Number.parseInt(entry, 10));
  const [hour, minute] = `${timeValue}`.split(":").map((entry) => Number.parseInt(entry, 10));
  if ([year, month, day, hour, minute].some((entry) => Number.isNaN(entry))) return null;
  const next = new Date(year, month - 1, day, hour, minute, 0, 0);
  return Number.isNaN(next.getTime()) ? null : toLocalDateTimeWithOffset(next);
};

const kindStyle = (rawKind, productColor) => {
  const normalized = toNormalized(rawKind);
  if (normalized === "tour") {
    return {
      label: "Tour",
      color: productColor,
    };
  }
  if (normalized === "work_order") {
    return {
      label: "Work Order",
      color: statusTokens.warning.color,
    };
  }
  if (normalized === "maintenance_request") {
    return {
      label: "Request",
      color: priorityTokens.urgent.color,
    };
  }
  return {
    label: kindName(rawKind),
    color: statusTokens.info.color,
  };
};

const dedupe = (items) => {
  const values = Array.isArray(items) ? items : Array.from(items || []);
  return values
    .filter((entry) => entry && `${entry}`.trim())
    .map((entry) => `${entry}`.trim())
    .filter((entry, index, list) => list.indexOf(entry) === index);
};

const statusStyle = (raw) => {
  const value = toNormalized(raw);
  if (!value) {
    return {
      color: statusTokens.info.color,
      bg: statusTokens.info.bg,
      border: statusTokens.info.color,
      label: "Planned",
    };
  }
  if (["completed", "done", "resolved", "closed"].includes(value)) {
    return {
      color: statusTokens.success.color,
      bg: statusTokens.success.bg,
      border: statusTokens.success.color,
      label: "Completed",
    };
  }
  if (["cancelled", "canceled", "rejected"].includes(value)) {
    return {
      color: statusTokens.error.color,
      bg: statusTokens.error.bg,
      border: statusTokens.error.color,
      label: "Cancelled",
    };
  }
  if (["in_progress", "in progress", "assigned", "accepted", "open", "pending", "scheduled"].includes(value)) {
    return {
      color: statusTokens.warning.color,
      bg: statusTokens.warning.bg,
      border: statusTokens.warning.color,
      label:
        value === "in_progress" || value === "in progress"
          ? "In Progress"
          : `${value.charAt(0).toUpperCase()}${value.slice(1).replace("_", " ")}`,
    };
  }
  return {
    color: statusTokens.info.color,
    bg: statusTokens.info.bg,
    border: statusTokens.info.color,
    label: `${value.charAt(0).toUpperCase()}${value.slice(1).replace("_", " ")}`,
  };
};

const isStatusCompleted = (rawStatus) => {
  const value = toNormalized(rawStatus);
  return value === "completed" || value === "done" || value === "resolved" || value === "closed";
};

const priorityStyle = (raw) => {
  const value = toNormalized(raw);
  if (["urgent", "critical", "critical_urgent"].includes(value)) {
    return { color: priorityTokens.urgent.color, label: "Urgent", fallback: "urgent", bar: "3px" };
  }
  if (["high", "emergency"].includes(value)) {
    return { color: priorityTokens.high.color, label: "High", fallback: "high", bar: "3px" };
  }
  if (["low", "minor"].includes(value)) {
    return { color: priorityTokens.low.color, label: "Low", fallback: "low", bar: "0px" };
  }
  return { color: priorityTokens.medium.color, label: "Medium", fallback: "medium", bar: "2px" };
};

const kindName = (value) => {
  const normalized = toNormalized(value);
  if (normalized === "tour") return "Tour";
  if (normalized === "work_order") return "Work Order";
  if (normalized === "maintenance_request") return "Request";
  return normalized || "Item";
};

const formatCountLabel = (count) => `${count} ${count === 1 ? "item" : "items"}`;

function Schedule({ embedded = false } = {}) {
  const { mode } = useThemeMode();
  const productColors = getProduct("pm");
  const neutralColors = getNeutral(mode);

  const [viewMode, setViewMode] = useState("month");
  const [anchorDate, setAnchorDate] = useState(() => startOfDay(new Date()));
  const [items, setItems] = useState([]);
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilters] = useState([]);
  const [priorityFilters] = useState([]);
  const [selectedPropertyIds, setSelectedPropertyIds] = useState([]);
  const [selectedTypes, setSelectedTypes] = useState(new Set(KIND_OPTIONS.map((option) => option.value)));
  const [selectedItem, setSelectedItem] = useState(null);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleTime, setRescheduleTime] = useState("09:00");
  const [rescheduleError, setRescheduleError] = useState("");
  const [statusUpdateValue, setStatusUpdateValue] = useState("");
  const timeGridBodyRef = useRef(null);

  const today = useMemo(() => startOfDay(new Date()), []);
  const styleVars = useMemo(() => {
    const muted = neutralColors.muted || neutralColors.surface;
    const surfaceHover = neutralColors.surfaceHover || neutralColors.surface;
    const borderStrong = neutralColors.borderStrong || neutralColors.border;
    const borderSubtle = neutralColors.borderSubtle || neutralColors.border;
    return {
      "--pm-page": neutralColors.page,
      "--pm-surface": neutralColors.surface,
      "--pm-muted": muted,
      "--pm-surface-soft": muted,
      "--pm-surface-hover": surfaceHover,
      "--pm-border": neutralColors.border,
      "--pm-border-strong": borderStrong,
      "--pm-border-subtle": borderSubtle,
      "--pm-text": neutralColors.textPrimary,
      "--pm-text-secondary": neutralColors.textSecondary,
      "--pm-text-tertiary": neutralColors.textTertiary,
      "--pm-text-disabled": neutralColors.textDisabled,
      "--pm-accent-primary": productColors.hex,
      "--pm-item-priority": neutralColors.textSecondary,
      "--pm-item-kind": neutralColors.textPrimary,
      "--pm-item-status-text": neutralColors.textPrimary,
      "--pm-item-status-bg": neutralColors.surface,
      "--pm-item-status-border": neutralColors.border,
      "--pm-status-error": statusTokens.error.color,
    };
  }, [neutralColors, productColors]);

  const viewWindow = useMemo(() => {
    if (viewMode === "week" || viewMode === "list") {
      const start = startOfWeek(anchorDate);
      const week = Array.from({ length: 7 }, (_, index) => addDays(start, index));
      return {
        start,
        end: endOfDay(week[6]),
        week,
        label: `${formatWeekDay(week[0])} - ${formatWeekDay(week[6])}`,
      };
    }
    const monthStartDate = monthStart(anchorDate);
    const monthGridStart = new Date(monthStartDate);
    monthGridStart.setDate(monthGridStart.getDate() - monthGridStart.getDay());

    const monthGridEnd = new Date(monthEnd(anchorDate));
    const daysAfterEnd = 6 - monthGridEnd.getDay();
    monthGridEnd.setDate(monthGridEnd.getDate() + daysAfterEnd);

    const totalDays = Math.round((monthGridEnd - monthGridStart) / (1000 * 60 * 60 * 24)) + 1;
    const days = Array.from({ length: totalDays }, (_, index) => addDays(monthGridStart, index));
    return {
      start: monthGridStart,
      end: monthGridEnd,
      days,
      monthStart: monthStartDate,
      label: formatMonth(monthStartDate),
    };
  }, [anchorDate, viewMode]);

  const propertyOptions = useMemo(
    () =>
      properties
        .map((property) => ({
          id: `${property?.id || ""}`.trim(),
          label: toClean(property?.name || property?.address || `Property ${property?.id || ""}`),
        }))
        .filter((entry) => entry.id && entry.label),
    [properties],
  );

  const visiblePropertyOptions = useMemo(() => {
    const extra = items
      .map((item) => ({
        id: `${item?.property_id || ""}`.trim(),
        label: toClean(item?.property_name || ""),
      }))
      .filter((entry) => entry.id && entry.label);
    const merged = new Map();
    [...propertyOptions, ...extra].forEach((entry) => merged.set(entry.id, entry));
    return Array.from(merged.values()).sort((left, right) => left.label.localeCompare(right.label));
  }, [items, propertyOptions]);

  const selectedProperties = useMemo(
    () =>
      selectedPropertyIds
        .map((id) => visiblePropertyOptions.find((option) => option.id === `${id}`))
        .filter(Boolean),
    [selectedPropertyIds, visiblePropertyOptions],
  );

  const statusOptions = useMemo(() => {
    const values = new Set([].concat(STATUS_DEFAULTS, items.map((item) => toNormalized(item.status))));
    return dedupe(values).map((value) => ({
      value,
      label: `${value.charAt(0).toUpperCase()}${value.slice(1).replace("_", " ")}`,
    }));
  }, [items]);

  const loadProperties = useCallback(async () => {
    try {
      const response = await getProperties();
      const payload = response?.data || [];
      const list = Array.isArray(payload) ? payload : payload?.results || [];
      setProperties(Array.isArray(list) ? list : []);
    } catch (propertiesError) {
      console.error("Failed to load properties", propertiesError);
    }
  }, []);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError("");
    const requestStart = toLocalDateTimeWithOffset(viewWindow.start);
    const requestEnd = toLocalDateTimeWithOffset(viewWindow.end);
    try {
      const requestParams = {
        start: requestStart,
        end: requestEnd,
        types: Array.from(selectedTypes),
        status: statusFilters,
        priority: priorityFilters,
        property_id: selectedPropertyIds,
        search,
        page_size: 250,
      };

      let page = 1;
      let totalCalls = 0;
      const allItems = [];

      while (true) {
        totalCalls += 1;
        if (totalCalls > 128) {
          throw new Error("Pagination cap exceeded while loading schedule items.");
        }

        const response = await getScheduleItems({ ...requestParams, page });
        const batch = Array.isArray(response?.results) ? response.results : [];
        allItems.push(...batch);

        const doneByCount =
          typeof response?.count === "number" &&
          typeof response?.page_size === "number" &&
          allItems.length >= response.count;

        const nextPage = parseNextPage(response?.next);
        if (nextPage && nextPage > page) {
          page = nextPage;
          continue;
        }

        if (!doneByCount && batch.length === requestParams.page_size) {
          page += 1;
          continue;
        }

        break;
      }

      setItems(allItems);
    } catch (requestError) {
      console.error("Failed to load schedule", requestError);
      setError("Unable to load schedule items. Please try again.");
      setItems([]);
      setSelectedItem(null);
    } finally {
      setLoading(false);
    }
  }, [search, selectedTypes, selectedPropertyIds, statusFilters, priorityFilters, viewWindow.end, viewWindow.start]);

  useEffect(() => {
    void loadProperties();
  }, [loadProperties]);

  useEffect(() => {
    const handle = setTimeout(() => {
      void loadItems();
    }, 220);
    return () => clearTimeout(handle);
  }, [loadItems]);

  const parsedItems = useMemo(() => {
    return items
      .map((item) => {
        const start = asDate(item.start_at);
        if (!start) return null;
        return {
          ...item,
          _startAt: start,
          _endAt: asDate(item.end_at),
          _status: toNormalized(item.status),
          _priority: toNormalized(item.priority),
          _kind: toNormalized(item.kind),
          dayKey: asDateKey(start),
        };
      })
      .filter((item) => item && Number(item._startAt) >= Number(viewWindow.start) && Number(item._startAt) <= Number(viewWindow.end))
      .sort((left, right) => Number(left._startAt) - Number(right._startAt));
  }, [items, viewWindow.end, viewWindow.start]);

  const itemsByDay = useMemo(() => {
    const groups = new Map();
    parsedItems.forEach((item) => {
      const key = item.dayKey;
      const list = groups.get(key) || [];
      list.push(item);
      groups.set(key, list);
    });
    return groups;
  }, [parsedItems]);

  const scheduleSummary = useMemo(() => formatCountLabel(parsedItems.length), [parsedItems.length]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, []);

  useEffect(() => {
    const currentId = selectedItem?.id;
    if (!currentId) {
      setSelectedItem(null);
      return;
    }
    const found = parsedItems.find((item) => item.id === currentId);
    setSelectedItem(found || null);
  }, [parsedItems, selectedItem?.id]);

  useEffect(() => {
    if (viewMode !== "week") return;
    const body = timeGridBodyRef.current;
    if (!body) return;
    const currentHour = new Date().getHours();
    const scrollTo = Math.max(0, (currentHour - WEEK_START_HOUR - 1) * WEEK_HOUR_HEIGHT);
    window.requestAnimationFrame(() => {
      body.scrollTop = scrollTo;
    });
  }, [viewMode, anchorDate]);

  const goToday = useCallback(() => setAnchorDate(today), [today]);
  const goPrevious = useCallback(() => {
    if (viewMode === "month") {
      setAnchorDate((previous) => addMonths(previous, -1));
      return;
    }
    setAnchorDate((previous) => addDays(previous, -7));
  }, [viewMode]);
  const goNext = useCallback(() => {
    if (viewMode === "month") {
      setAnchorDate((previous) => addMonths(previous, 1));
      return;
    }
    setAnchorDate((previous) => addDays(previous, 7));
  }, [viewMode]);

  const toggleKind = useCallback((value) => {
    setSelectedTypes((current) => {
      const next = new Set(current);
      if (next.has(value)) {
        next.delete(value);
      } else {
        next.add(value);
      }
      if (next.size === 0) {
        return current;
      }
      return next;
    });
    setSelectedItem(null);
  }, []);

  const chooseItem = useCallback((item) => {
    setSelectedItem(item);
    setStatusUpdateValue("");
  }, []);

  const openReschedule = useCallback((item) => {
    if (!item || isStatusCompleted(item._status)) {
      return;
    }
    setSelectedItem(item);
    setRescheduleDate(toInputDate(item._startAt));
    setRescheduleTime(toInputTime(item._startAt) || "09:00");
    setRescheduleError("");
    setRescheduleOpen(true);
  }, []);

  const closeReschedule = useCallback(() => setRescheduleOpen(false), []);

  const onSaveReschedule = useCallback(async () => {
    if (!selectedItem) return;
    if (isStatusCompleted(selectedItem._status)) {
      setRescheduleError("Cannot reschedule a completed item.");
      return;
    }

    if (!rescheduleDate) {
      setRescheduleError("Please provide a date.");
      return;
    }

    const isMaintenanceRequest = selectedItem._kind === "maintenance_request";
    const scheduleDateOnly = toDateOnlyInput(rescheduleDate);
    if (!DAYS_WITHOUT_TIME.test(scheduleDateOnly)) {
      setRescheduleError("Date is invalid.");
      return;
    }

    if (!isMaintenanceRequest && !rescheduleTime) {
      setRescheduleError("Please provide both date and time.");
      return;
    }

    const nextStart = isMaintenanceRequest ? null : toIsoDateTime(rescheduleDate, rescheduleTime);
    if (!isMaintenanceRequest && !nextStart) {
      setRescheduleError("Date and time are invalid.");
      return;
    }

    try {
      setSaving("reschedule");
      if (selectedItem._kind === "tour") {
        await scheduleTour(selectedItem.source_id, { tour_date: nextStart });
      } else if (selectedItem._kind === "work_order") {
        await updateWorkOrder(selectedItem.source_id, { scheduled_date: nextStart });
      } else if (selectedItem._kind === "maintenance_request") {
        await patchMaintenanceRequest(selectedItem.source_id, { scheduled_date: scheduleDateOnly });
      } else {
        throw new Error("Unsupported kind");
      }
      await loadItems();
      closeReschedule();
    } catch (rescheduleErr) {
      console.error("Reschedule failed", rescheduleErr);
      setRescheduleError("Unable to reschedule. Try a different date/time.");
    } finally {
      setSaving("");
    }
  }, [closeReschedule, loadItems, rescheduleDate, rescheduleTime, selectedItem]);

  const markComplete = useCallback(
    async (item) => {
      if (!item) return;
      try {
        setSaving(item.id);
        if (item._kind === "tour") {
          await completeTour(item.source_id);
        } else if (item._kind === "work_order") {
          await completeMaintenanceWorkOrder(item.source_id, {});
        } else if (item._kind === "maintenance_request") {
          await completeMaintenanceRequest(item.source_id);
        } else {
          throw new Error("Unsupported kind");
        }
        await loadItems();
      } catch (completeErr) {
        console.error("Complete failed", completeErr);
        setError("Unable to mark complete. Please try again.");
      } finally {
        setSaving("");
      }
    },
    [loadItems],
  );

  const setItemStatus = useCallback(
    async (item, nextStatus) => {
      if (!item) return;
      if (!nextStatus || nextStatus === item._status) return;
      try {
        setSaving(`status-${item.id}`);
        if (item._kind === "work_order") {
          await updateWorkOrder(item.source_id, { status: nextStatus });
        } else if (item._kind === "maintenance_request") {
          await patchMaintenanceRequest(item.source_id, { status: nextStatus });
        } else {
          return;
        }
        await loadItems();
      } catch (statusErr) {
        console.error("Status update failed", statusErr);
        setError("Unable to update status.");
      } finally {
        setSaving("");
      }
    },
    [loadItems],
  );

  const renderScheduleCard = useCallback(
    (item) => {
      const pStyle = priorityStyle(item._priority);
      const isSelected = selectedItem?.id === item.id;
      return (
        <button
          key={item.id}
          type="button"
          className={`pm-schedule-item ${isSelected ? "pm-schedule-item-selected" : ""}`}
          style={{
            "--pm-item-priority": pStyle.color,
            "--pm-item-priority-width": pStyle.bar,
            justifyContent: "flex-start",
          }}
          onClick={() => chooseItem(item)}
        >
          <span className="pm-schedule-item-time">
            {formatTime(item._startAt)}
          </span>
          <span className="pm-schedule-item-title" title={item.title}>
            {item.title}
          </span>
          <span className="pm-schedule-item-meta pm-schedule-item-property" title={item.property_name || "Unassigned property"}>
            {item.property_name || "Unassigned property"}
          </span>
        </button>
      );
    },
    [chooseItem, selectedItem?.id],
  );

  const renderMonthEvent = useCallback(
    (item) => {
      const pStyle = priorityStyle(item._priority);
      const isSelected = selectedItem?.id === item.id;
      return (
        <button
          key={item.id}
          type="button"
          className={`pm-schedule-month-event ${isSelected ? "pm-schedule-month-event-selected" : ""}`}
          style={{ "--pm-item-priority": pStyle.color, "--pm-item-priority-width": pStyle.bar }}
          onClick={() => chooseItem(item)}
        >
          <span className="pm-schedule-month-event-time">{formatTime(item._startAt)}</span>
          <span className="pm-schedule-month-event-title" title={item.title}>
            {item.title}
          </span>
        </button>
      );
    },
    [chooseItem, selectedItem?.id],
  );

  const renderMonth = () => {
    const days = viewWindow.days || [];
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
            gap: 6,
            color: neutralColors.textSecondary,
            fontSize: 11.5,
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          {MONTH_DAY_LABELS.map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>
        <div className="pm-schedule-month-grid">
          {days.map((date) => {
            const key = asDateKey(date);
            const dayItems = itemsByDay.get(key) || [];
            const isCurrent = date.getMonth() === viewWindow.monthStart?.getMonth();
            const isToday = asDateKey(date) === asDateKey(today);
            const preview = dayItems.slice(0, 3);
            return (
              <div
                key={key}
                className={`pm-schedule-month-day ${isCurrent ? "" : "pm-schedule-month-day-muted"} ${isToday ? "pm-schedule-month-day-today" : ""}`}
              >
                <span className="pm-schedule-month-day-number">{date.getDate()}</span>
              <div className="pm-schedule-month-events">
                  {preview.map((item) => renderMonthEvent(item))}
                  {dayItems.length > preview.length ? (
                    <span className="pm-schedule-month-overflow">+{dayItems.length - preview.length} more</span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderWeek = () => {
    const hours = Array.from({ length: WEEK_END_HOUR - WEEK_START_HOUR }, (_, index) => WEEK_START_HOUR + index);
    const week = viewWindow.week || [];
    const weekDays = week.map((date) => {
      const dayKey = asDateKey(date);
      return {
        date,
        dayKey,
        isToday: dayKey === asDateKey(today),
        items: (itemsByDay.get(dayKey) || [])
          .slice()
          .sort((a, b) => Number(a._startAt) - Number(b._startAt)),
      };
    });
    const totalHeight = (WEEK_END_HOUR - WEEK_START_HOUR) * WEEK_HOUR_HEIGHT;

    return (
      <div className="pm-schedule-timegrid">
        <div className="pm-schedule-timegrid-header">
          <div className="pm-schedule-timegrid-gutter" />
          {weekDays.map(({ date, isToday }) => {
            const dayName = new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(date);
            return (
              <div key={asDateKey(date)} className={`pm-schedule-timegrid-day-header ${isToday ? "pm-schedule-timegrid-day-today" : ""}`}>
                <span className="pm-schedule-timegrid-day-name">{dayName}</span>
                <span className={`pm-schedule-timegrid-day-number ${isToday ? "pm-schedule-timegrid-today-number" : ""}`}>{date.getDate()}</span>
              </div>
            );
          })}
        </div>
        <div className="pm-schedule-timegrid-body" ref={timeGridBodyRef} style={{ maxHeight: 520 }}>
          <div className="pm-schedule-timegrid-gutter">
            {hours.map((hour) => (
              <div key={hour} className="pm-schedule-timegrid-hour-label" style={{ height: WEEK_HOUR_HEIGHT }}>
                <span>{hour === 12 ? "12 PM" : hour > 12 ? `${hour - 12} PM` : `${hour} AM`}</span>
              </div>
            ))}
          </div>
          {weekDays.map(({ date, dayKey, isToday, items }) => (
            <div
              key={dayKey}
              className={`pm-schedule-timegrid-col ${isToday ? "pm-schedule-timegrid-col-today" : ""}`}
              style={{ height: totalHeight, position: "relative" }}
            >
              {hours.map((hour) => (
                <div
                  key={hour}
                  className="pm-schedule-timegrid-gridline"
                  style={{ top: (hour - WEEK_START_HOUR) * WEEK_HOUR_HEIGHT, height: WEEK_HOUR_HEIGHT }}
                />
              ))}
              {items.map((item) => {
                const itemHour = item._startAt.getHours();
                const itemMinute = item._startAt.getMinutes();
                const topOffset = (itemHour - WEEK_START_HOUR + itemMinute / 60) * WEEK_HOUR_HEIGHT;
                const rawDuration =
                  item._endAt && Number(item._endAt) > Number(item._startAt)
                    ? (Number(item._endAt) - Number(item._startAt)) / (1000 * 60 * 60)
                    : 0.75;
                const height = Math.max(24, rawDuration * WEEK_HOUR_HEIGHT);
                if (topOffset < 0 || topOffset >= totalHeight) {
                  return null;
                }
                const pStyle = priorityStyle(item._priority);
                const isSelected = selectedItem?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`pm-schedule-timegrid-event ${isSelected ? "pm-schedule-timegrid-event-selected" : ""}`}
                    style={{
                      top: Math.max(0, topOffset),
                      height: Math.min(height, totalHeight - topOffset),
                      "--pm-item-priority": pStyle.color,
                    }}
                    onClick={() => chooseItem(item)}
                  >
                    <span className="pm-schedule-timegrid-event-time">{formatTime(item._startAt)}</span>
                    <span className="pm-schedule-timegrid-event-title" title={item.title}>
                      {item.title}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderAgenda = () => {
    const dayKeys = Array.from(itemsByDay.keys()).sort((left, right) => left.localeCompare(right));
    return (
      <div className="pm-schedule-agenda">
        {dayKeys.length === 0 ? <span className="pm-schedule-week-empty">No items in this range.</span> : null}
        {dayKeys.map((key) => {
          const list = (itemsByDay.get(key) || []).slice().sort((a, b) => Number(a._startAt) - Number(b._startAt));
          const date = asDate(key);
          return (
          <div key={key} className="pm-schedule-agenda-day">
              <div className="pm-schedule-agenda-day-label">{date ? formatShortDate(date) : key}</div>
              <div className="pm-schedule-agenda-items">{list.map((item) => renderScheduleCard(item))}</div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderedBoard = loading
    ? (
      <div className="pm-schedule-state">
        <CircularProgress size={20} />
        <span>Loading schedule...</span>
      </div>
    )
    : error
      ? (
        <div className="pm-schedule-state">
          <Typography color="error" sx={{ fontSize: 13 }}>
            {error}
          </Typography>
          <Button size="small" onClick={() => void loadItems()}>
            Retry
          </Button>
        </div>
      )
      : parsedItems.length === 0
        ? (
          <div className="pm-schedule-state">
            <EventNoteRoundedIcon />
            <span>{DEFAULT_EMPTY_WINDOW_MESSAGE}</span>
          </div>
        )
        : viewMode === "month"
          ? renderMonth()
          : viewMode === "week"
            ? renderWeek()
            : renderAgenda();

  const selectedKindKey = selectedItem ? toNormalized(selectedItem._kind || selectedItem.kind) : "";
  const selectedStatusKey = selectedItem ? toNormalized(selectedItem._status || selectedItem.status) : "";
  const selectedPriorityKey = selectedItem ? toNormalized(selectedItem._priority || selectedItem.priority) : "";
  const selectedKind = kindStyle(selectedKindKey, productColors.hex);
  const selectedStatus = statusStyle(selectedStatusKey);
  const selectedPriority = priorityStyle(selectedPriorityKey);
  const selectedItemStartAt = selectedItem ? asDate(selectedItem._startAt || selectedItem.start_at) : null;

  return (
    <section className={`pm-schedule-page ${embedded ? "pm-schedule-page-embedded" : ""}`} style={styleVars}>
      <div className="pm-schedule-shell">
        <div className="pm-schedule-title-wrap">
          <div>
            <Typography variant="h6" className="pm-schedule-title">
              Schedule
            </Typography>
            <Typography className="pm-schedule-subtitle">{today.toLocaleDateString("en-US", { dateStyle: "full" })}</Typography>
          </div>
        </div>

        <div className="pm-schedule-toolbar-row">
          <div className="pm-schedule-navigator">
            <Button
              size="small"
              className="pm-schedule-btn"
              onClick={goToday}
              sx={{
                color: neutralColors.textPrimary,
                borderColor: neutralColors.border,
                "&:hover": {
                  backgroundColor: neutralColors.surfaceHover || neutralColors.surface,
                  borderColor: neutralColors.borderStrong || neutralColors.border,
                },
              }}
            >
              Today
            </Button>
            <IconButton
              size="small"
              className="pm-schedule-btn-icon"
              onClick={goPrevious}
              sx={{
                "&:hover": {
                  backgroundColor: neutralColors.surfaceHover || neutralColors.surface,
                },
              }}
            >
              <ChevronLeftRoundedIcon fontSize="small" />
            </IconButton>
            <IconButton
              size="small"
              className="pm-schedule-btn-icon"
              onClick={goNext}
              sx={{
                "&:hover": {
                  backgroundColor: neutralColors.surfaceHover || neutralColors.surface,
                },
              }}
            >
              <ChevronRightRoundedIcon fontSize="small" />
            </IconButton>
            <CalendarMonthIcon fontSize="small" sx={{ color: neutralColors.textTertiary }} />
          </div>
        </div>

        <div className="pm-schedule-filters">
          <div className="pm-schedule-filter-chip-group">
            {KIND_OPTIONS.map((option) => {
              const checked = selectedTypes.has(option.value);
              return (
                <Chip
                  key={option.value}
                  size="small"
                  label={option.label}
                  variant={checked ? "filled" : "outlined"}
                  sx={
                    checked
                      ? {
                          backgroundColor: `${neutralColors.textPrimary} !important`,
                          color: "#fff !important",
                          borderColor: `${neutralColors.textPrimary} !important`,
                          "& .MuiChip-label": {
                            color: "#fff",
                          },
                          "&:hover": {
                            backgroundColor: `${neutralColors.textSecondary} !important`,
                          },
                        }
                      : {
                          borderColor: neutralColors.border,
                          color: neutralColors.textSecondary,
                          backgroundColor: "transparent",
                          "&:hover": {
                            backgroundColor: neutralColors.surfaceHover || neutralColors.surface,
                            borderColor: neutralColors.borderStrong || neutralColors.border,
                          },
                        }
                  }
                  onClick={() => toggleKind(option.value)}
                />
              );
            })}
          </div>
          <span className="pm-schedule-filter-divider" />
          <Autocomplete
            className="pm-schedule-filter-field"
            multiple
            size="small"
            options={visiblePropertyOptions}
            value={selectedProperties}
            onChange={(_, value) => setSelectedPropertyIds(value.map((entry) => entry.id))}
            getOptionLabel={(option) => option.label}
            renderInput={(params) => <TextField {...params} size="small" label="Properties" />}
            renderTags={() => null}
          />
          <TextField
            className="pm-schedule-filter-field pm-schedule-search-field"
            size="small"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search contact, property, notes"
            InputProps={{
              startAdornment: <ScheduleOutlinedIcon sx={{ mr: 1, color: neutralColors.textTertiary, fontSize: 16 }} />,
              endAdornment: search ? (
                <IconButton size="small" onClick={() => setSearch("")} sx={{ color: neutralColors.textTertiary, p: 0.5 }}>
                  <CloseRoundedIcon fontSize="small" />
                </IconButton>
              ) : null,
            }}
          />
          <div className="pm-schedule-view-pills pm-schedule-view-pills-inline">
            {VIEW_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`pm-schedule-view-pill ${viewMode === option.value ? "pm-schedule-view-pill-active" : ""}`}
                onClick={() => setViewMode(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <span className="pm-schedule-item-count">{scheduleSummary}</span>
        </div>

        <div className={`pm-schedule-layout ${selectedItem ? "pm-schedule-layout-with-sidebar" : ""}`}>
          <div className="pm-schedule-board">
            <div className="pm-schedule-board-header">
              <span className="pm-schedule-board-date-label">{viewWindow.label}</span>
            </div>
            {renderedBoard}
          </div>

          {selectedItem && !embedded ? (
            <aside className="pm-schedule-details">
              <div className="pm-schedule-detail-head">
                <div>
                  <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                    {selectedItem.title}
                  </Typography>
                  <Typography sx={{ fontSize: 12, color: "text.secondary", mt: 0.3 }}>
                    {selectedItemStartAt ? formatDateTimeDisplay(selectedItemStartAt) : "--"}
                  </Typography>
                </div>
                <IconButton
                  size="small"
                  className="pm-schedule-detail-close"
                  onClick={() => setSelectedItem(null)}
                  sx={{ color: neutralColors.textTertiary }}
                >
                  <CloseRoundedIcon fontSize="small" />
                </IconButton>
              </div>

              <Typography sx={{ fontSize: 11.5, color: neutralColors.textTertiary, mt: 0.5 }}>
                {selectedKind.label} · {selectedPriority.label} · {selectedStatus.label}
              </Typography>

              <div className="pm-schedule-detail-body">
                <div className="pm-schedule-detail-meta">
                  <div>
                    <strong>Property:</strong> {selectedItem.property_name || "Unassigned"}
                  </div>
                  <div>
                    <strong>Unit:</strong> {selectedItem.unit || "No unit"}
                  </div>
                  <div>
                    <strong>Contact:</strong> {selectedItem.contact_name || "No contact"}
                  </div>
                  <div>
                    <strong>Assignee:</strong> {selectedItem.assignee_name || "Unassigned"}
                  </div>
                  <div>
                    <strong>Vendor:</strong> {selectedItem.vendor_name || "N/A"}
                  </div>
                </div>
                <div className="pm-schedule-detail-notes">{selectedItem.notes || "No notes."}</div>

                {(selectedItem._kind === "work_order" || selectedItem._kind === "maintenance_request") ? (
                  <div className="pm-schedule-detail-meta">
                    <strong>Update status</strong>
                    <Select
                      size="small"
                      value={statusUpdateValue || selectedStatusKey}
                      onChange={(event) => setStatusUpdateValue(event.target.value)}
                      displayEmpty
                    >
                      {statusOptions.map((entry) => (
                        <MenuItem key={entry.value} value={entry.value}>
                          {entry.label}
                        </MenuItem>
                      ))}
                    </Select>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<SaveRoundedIcon />}
                      disabled={
                        isStatusCompleted(selectedStatusKey) ||
                        !statusUpdateValue ||
                        statusUpdateValue === selectedStatusKey
                      }
                      onClick={() => void setItemStatus(selectedItem, statusUpdateValue)}
                    >
                      Save
                    </Button>
                  </div>
                ) : null}
              </div>

              <div className="pm-schedule-detail-actions">
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<EventNoteRoundedIcon />}
                  disabled={isStatusCompleted(selectedStatusKey)}
                  onClick={() => openReschedule(selectedItem)}
                  sx={{
                    borderColor: neutralColors.border,
                    color: neutralColors.textSecondary,
                    "&:hover": {
                      borderColor: neutralColors.borderStrong || neutralColors.border,
                      backgroundColor: neutralColors.surfaceHover || neutralColors.surface,
                    },
                  }}
                >
                  Reschedule
                </Button>
                {(selectedItem._kind === "tour" || selectedItem._kind === "work_order" || selectedItem._kind === "maintenance_request") &&
                !isStatusCompleted(selectedStatusKey) ? (
                  <Button
                    size="small"
                    variant="contained"
                    color="success"
                    startIcon={<CheckRoundedIcon />}
                    disabled={Boolean(saving)}
                    onClick={() => void markComplete(selectedItem)}
                  >
                    Complete
                  </Button>
                ) : null}
              </div>
            </aside>
          ) : null}
        </div>
      </div>

      <Dialog open={rescheduleOpen} onClose={closeReschedule} fullWidth maxWidth="sm">
        <DialogTitle>Reschedule {kindName(selectedItem?._kind)}</DialogTitle>
        <DialogContent className="pm-schedule-dialog-content">
          <div className="pm-schedule-detail-meta">
            <TextField
              label="Date"
              type="date"
              value={rescheduleDate}
              onChange={(event) => setRescheduleDate(event.target.value)}
              InputLabelProps={{ shrink: true }}
              size="small"
            />
            {selectedItem?._kind !== "maintenance_request" ? (
              <TextField
                label="Time"
                type="time"
                value={rescheduleTime}
                onChange={(event) => setRescheduleTime(event.target.value)}
                InputLabelProps={{ shrink: true }}
                size="small"
              />
            ) : null}
          </div>
          {rescheduleError ? <Alert className="pm-schedule-error" severity="error">{rescheduleError}</Alert> : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeReschedule}>Cancel</Button>
          <Button
            onClick={() => void onSaveReschedule()}
            disabled={saving === "reschedule" || isStatusCompleted(selectedItem?._status)}
            variant="contained"
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </section>
  );
}

export default Schedule;


