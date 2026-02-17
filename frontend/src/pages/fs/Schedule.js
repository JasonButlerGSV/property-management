import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import EventIcon from "@mui/icons-material/Event";

import {
  createWorkOrder,
  getFSWorkOrders,
  getOrgMembers,
  getTechnicians,
  getVendors,
  updateWorkOrder,
} from "../../services/api";

const VIEW_OPTIONS = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

const DAY_START_HOUR = 7;
const DAY_END_HOUR = 19;
const SLOT_MINUTES = 30;
const DAY_SLOT_COUNT = (DAY_END_HOUR - DAY_START_HOUR) * (60 / SLOT_MINUTES);
const DAY_SLOT_HEIGHT = 44;

const JOB_TYPES = [
  { value: "service", label: "Service" },
  { value: "install", label: "Install" },
  { value: "repair", label: "Repair" },
  { value: "maintenance", label: "Maintenance" },
  { value: "inspection", label: "Inspection" },
  { value: "estimate_followup", label: "Estimate Follow-up" },
];

const PRIORITIES = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "emergency", label: "Emergency" },
];

const STATUS_STYLES = {
  scheduled: {
    label: "Scheduled",
    border: "#3b82f6",
    background: "rgba(59, 130, 246, 0.16)",
    chip: "#93c5fd",
  },
  assigned: {
    label: "Assigned",
    border: "#3b82f6",
    background: "rgba(59, 130, 246, 0.16)",
    chip: "#93c5fd",
  },
  accepted: {
    label: "Accepted",
    border: "#3b82f6",
    background: "rgba(59, 130, 246, 0.16)",
    chip: "#93c5fd",
  },
  in_progress: {
    label: "In Progress",
    border: "#f59e0b",
    background: "rgba(245, 158, 11, 0.16)",
    chip: "#fde68a",
  },
  completed: {
    label: "Completed",
    border: "#16a34a",
    background: "rgba(34, 197, 94, 0.16)",
    chip: "#86efac",
  },
  cancelled: {
    label: "Cancelled",
    border: "#64748b",
    background: "rgba(100, 116, 139, 0.16)",
    chip: "#cbd5e1",
  },
  rejected: {
    label: "Rejected",
    border: "#ef4444",
    background: "rgba(239, 68, 68, 0.16)",
    chip: "#fecaca",
  },
};

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const parseList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const asId = (value) => {
  if (value == null) return "";
  if (typeof value === "object") {
    if (value.id != null) return value.id;
    if (value.user_id != null) return value.user_id;
    if (value.user?.id != null) return value.user.id;
    return "";
  }
  return value;
};

const toIdString = (value) => {
  const id = asId(value);
  return id === "" ? "" : String(id);
};

const parseDate = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const toMinutesFromDate = (date) => date.getHours() * 60 + date.getMinutes();

const toDateKey = (date) => {
  if (!date) return "";
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const toDateInput = (date) => {
  if (!date) return "";
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) return "";
  const year = value.getFullYear();
  const month = `${value.getMonth() + 1}`.padStart(2, "0");
  const day = `${value.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const toTimeInput = (date) => {
  if (!date) return "09:00";
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) return "09:00";
  return `${`${value.getHours()}`.padStart(2, "0")}:${`${value.getMinutes()}`.padStart(2, "0")}`;
};

const formatTime = (value) =>
  new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(value);

const formatMonthName = (date) =>
  new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(date);

const formatWeekDay = (date) =>
  new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);

const formatShortDate = (date) =>
  new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "numeric",
    day: "numeric",
  }).format(date);

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const normalizeStatus = (status) => {
  const normalized = String(status || "").trim().toLowerCase();
  if (
    normalized === "assigned" ||
    normalized === "accepted" ||
    normalized === "scheduled" ||
    normalized === "open" ||
    normalized === "pending"
  ) {
    return "scheduled";
  }
  if (normalized === "in_progress" || normalized === "in progress") {
    return "in_progress";
  }
  if (normalized === "completed" || normalized === "done" || normalized === "resolved") {
    return "completed";
  }
  if (normalized === "cancelled" || normalized === "canceled" || normalized === "rejected") {
    return "rejected";
  }
  return normalized || "scheduled";
};

const startOfDay = (date) => {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value;
};

const startOfWeek = (date) => {
  const value = startOfDay(date);
  const day = value.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  value.setDate(value.getDate() + offset);
  return value;
};

const addDays = (date, days) => {
  const value = new Date(date);
  value.setDate(value.getDate() + days);
  return value;
};

const addMonths = (date, months) => {
  const value = new Date(date);
  value.setDate(1);
  value.setMonth(value.getMonth() + months);
  return value;
};

const fromDateAndTime = (dateValue, timeValue) => {
  if (!dateValue) return null;
  const [year, month, day] = String(dateValue).split("-").map((part) => Number.parseInt(part, 10));
  if ([year, month, day].some(Number.isNaN)) return null;
  const safeHour = Number.parseInt(String(timeValue || "00:00").split(":")[0], 10);
  const safeMinute = Number.parseInt(String(timeValue || "00:00").split(":")[1], 10);
  const validHour = Number.isFinite(safeHour) ? safeHour : 0;
  const validMinute = Number.isFinite(safeMinute) ? safeMinute : 0;
  return new Date(year, month - 1, day, validHour, validMinute, 0, 0);
};

const toIso = (dateValue, timeValue) => {
  const date = fromDateAndTime(dateValue, timeValue);
  return date ? date.toISOString() : "";
};

const roundToNearestSlot = (date) => {
  const rounded = new Date(date);
  const minutes = rounded.getMinutes();
  const snapped = Math.round(minutes / SLOT_MINUTES) * SLOT_MINUTES;
  rounded.setMinutes(0, 0, 0);
  rounded.setHours(rounded.getHours() + Math.floor(snapped / 60));
  rounded.setMinutes(snapped % 60);
  return rounded;
};

function FSSchedule({ onOpenJobDetails } = {}) {
  const [viewMode, setViewMode] = useState("week");
  const [cursorDate, setCursorDate] = useState(new Date());
  const [jobs, setJobs] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [technicians, setTechnicians] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const filteredTechnicians = useMemo(() => technicians.filter((technician) => technician.type !== "vendor"), [technicians]);

  const [selectedTechnicianIds, setSelectedTechnicianIds] = useState([]);
  const [isUnassignedPanelOpen, setIsUnassignedPanelOpen] = useState(true);

  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickCreateSaving, setQuickCreateSaving] = useState(false);
  const [quickCreateError, setQuickCreateError] = useState("");
  const [quickCreateForm, setQuickCreateForm] = useState({
    customer: "",
    title: "",
    jobType: "service",
    priority: "medium",
    assignedTo: "",
    duration: 60,
    description: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    zipCode: "",
    scheduledDate: "",
    scheduledTime: "09:00",
  });

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleSaving, setRescheduleSaving] = useState(false);
  const [rescheduleError, setRescheduleError] = useState("");
  const [rescheduleJob, setRescheduleJob] = useState(null);
  const [rescheduleForm, setRescheduleForm] = useState({
    date: "",
    time: "09:00",
    duration: 60,
  });

  const todayKey = useMemo(() => toDateKey(startOfDay(new Date())), []);

  const weekStart = useMemo(() => startOfWeek(cursorDate), [cursorDate]);
  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)),
    [weekStart],
  );
  const weekDateKeys = useMemo(() => weekDates.map(toDateKey), [weekDates]);

  const dayStart = useMemo(() => startOfDay(cursorDate), [cursorDate]);
  const dayKey = useMemo(() => toDateKey(dayStart), [dayStart]);

  const monthStart = useMemo(
    () => new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1),
    [cursorDate],
  );
  const monthStartOffset = useMemo(() => {
    const weekday = monthStart.getDay();
    return weekday === 0 ? -6 : 1 - weekday;
  }, [monthStart]);
  const monthDays = useMemo(() => {
    const start = new Date(monthStart);
    start.setDate(start.getDate() + monthStartOffset);
    return Array.from({ length: 42 }, (_, index) => addDays(start, index));
  }, [monthStart, monthStartOffset]);

  const rangeLabel = useMemo(() => {
    if (viewMode === "day") {
      return new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      }).format(cursorDate);
    }
    if (viewMode === "week") {
      return `${formatWeekDay(weekDates[0])} - ${formatWeekDay(weekDates[6])}`;
    }
    return formatMonthName(monthStart);
  }, [cursorDate, viewMode, weekDates, monthStart]);

  const daySlots = useMemo(
    () => Array.from({ length: DAY_SLOT_COUNT }, (_, index) => index),
    [],
  );

  const customerOptions = useMemo(() => {
    return parseList(customers)
      .map((customer) => {
        const id = toIdString(customer.id);
        if (!id) return null;
        const first = String(customer.first_name || "").trim();
        const last = String(customer.last_name || "").trim();
        const full = `${first} ${last}`.trim();
        const label = full || String(customer.name || customer.email || `Customer ${id}`);
        return { id, label, raw: customer };
      })
      .filter(Boolean)
      .sort((left, right) => left.label.localeCompare(right.label));
  }, [customers]);

  const customerById = useMemo(() => {
    const map = new Map();
    customerOptions.forEach((option) => {
      map.set(option.id, option.raw);
    });
    return map;
  }, [customerOptions]);

  const requestsByCustomer = useMemo(() => {
    const map = new Map();
    parseList(requests).forEach((request) => {
      const requestId = toIdString(request.id);
      if (!requestId) return;
      const customerId = toIdString(request.customer || request.customer_id || request.tenant || request.tenant_id);
      if (!customerId) return;
      const list = map.get(customerId) || [];
      list.push(request);
      map.set(customerId, list);
    });
    return map;
  }, [requests]);

  const technicianOptions = useMemo(() => {
    const map = new Map();

    parseList(filteredTechnicians).forEach((technician) => {
      const id = toIdString(technician.id);
      if (!id) return;
      if (map.has(id)) return;
      const name = String(
        technician.name ||
          technician.full_name ||
          `${String(technician.first_name || "").trim()} ${String(technician.last_name || "").trim()}`.trim() ||
          `Technician ${id}`,
      ).trim();
      map.set(id, {
        id,
        name,
        type: String(technician.type || "member"),
      });
    });

    parseList(vendors).forEach((vendor) => {
      const id = toIdString(vendor.id);
      if (!id) return;
      const vendorTechId = `vendor-${id}`;
      if (map.has(vendorTechId)) return;
      const name = String(
        vendor.name ||
          vendor.company_name ||
          `${String(vendor.first_name || "").trim()} ${String(vendor.last_name || "").trim()}`.trim() ||
          `Vendor ${id}`,
      ).trim();
      map.set(vendorTechId, {
        id: vendorTechId,
        name,
        type: "vendor",
      });
    });

    return Array.from(map.values()).sort((left, right) => {
      if (left.type !== right.type) return left.type.localeCompare(right.type);
      return left.name.localeCompare(right.name);
    });
  }, [filteredTechnicians, vendors]);

  const allTechSelected = selectedTechnicianIds.length === 0;

  const normalizedJobs = useMemo(() => {
    return parseList(jobs).map((job) => {
      const scheduledAt = parseDate(job.scheduled_date);
      const requestId = toIdString(job.maintenance_request || job.maintenance_request_id);
      const rawCustomerId = toIdString(job.customer || job.customer_id || job.customer_detail?.id);
      const customerRecord = customerById.get(rawCustomerId) || null;
      const customerLabelFromRecord = customerRecord
        ? `${String(customerRecord.first_name || "").trim()} ${String(customerRecord.last_name || "").trim()}`.trim() ||
            String(customerRecord.name || customerRecord.email || "").trim()
        : "";
      const customerName = String(job.customer_name || customerLabelFromRecord || "Unassigned Customer").trim();
      const requestedDuration = Number(job.estimated_duration_minutes);
      const durationMinutes =
        Number.isFinite(requestedDuration) && requestedDuration > 0 ? Math.round(requestedDuration) : 60;
      const assignedToId = toIdString(job.assigned_to);
      const vendorRawId = toIdString(job.vendor || job.vendor_id);
      const vendorId = vendorRawId ? Number(vendorRawId) : NaN;
      const vendorTechId = Number.isFinite(vendorId) ? `vendor-${vendorId}` : "";
      const assignedToName = String(
        job.assigned_to_name ||
          job.assigned_to_full_name ||
          (typeof job.assigned_to === "object" && job.assigned_to != null
            ? `${String(job.assigned_to.first_name || "").trim()} ${String(job.assigned_to.last_name || "").trim()}`.trim()
            : ""),
      ).trim();
      const vendorName = String(
        job.vendor_name ||
          (typeof job.vendor === "object" && job.vendor != null && typeof job.vendor.name !== "undefined"
            ? `${String(job.vendor.name || "").trim()}`
            : ""),
      ).trim();
      const technicianKey = assignedToId || vendorTechId || "unassigned";
      const technicianName = assignedToName || vendorName || (technicianKey === "unassigned" ? "Unassigned" : technicianKey);
      const filterIds = [];
      if (assignedToId) filterIds.push(assignedToId);
      if (vendorTechId) filterIds.push(vendorTechId);
      if (!filterIds.length) filterIds.push("unassigned");
      const statusKey = normalizeStatus(job.status);
      const style = STATUS_STYLES[statusKey] || STATUS_STYLES.scheduled;
      const addressParts = [
        job.job_address,
        job.job_address_line1,
        job.job_address_line2,
        job.job_city,
        job.job_state,
        job.job_zip_code,
      ]
        .filter(Boolean)
        .join(", ");
      const title = String(job.title || "Work Order").trim();
      const serviceType = String(job.job_type || job.service_type || "service").trim();
      const timeRange = scheduledAt
        ? `${formatTime(scheduledAt)} - ${formatTime(
            new Date(scheduledAt.getTime() + durationMinutes * 60 * 1000),
          )}`
        : "Unscheduled";

      return {
        ...job,
        status: String(job.status || "scheduled").trim(),
        scheduledAt,
        scheduledDateKey: scheduledAt ? toDateKey(scheduledAt) : "",
        title,
        serviceType,
        technicianKey,
        technicianGridId: technicianKey,
        requestId,
        customerId: rawCustomerId,
        customerName,
        durationMinutes,
        assignedToId,
        vendorId: Number.isFinite(vendorId) ? vendorId : null,
        vendorTechId,
        technicianName,
        filterTechnicianIds: filterIds,
        address: addressParts,
        statusKey,
        statusLabel: style.label,
        statusStyle: style,
        timeRange,
        timeLabel: timeRange,
        isUnassigned: technicianKey === "unassigned" || !scheduledAt,
      };
    });
  }, [jobs, customerById]);

  const filterableTechnicians = useMemo(() => {
    const map = new Map();

    technicianOptions.forEach((technician) => {
      const tid = String(technician.id);
      map.set(tid, { ...technician, id: tid });
    });

    normalizedJobs.forEach((job) => {
      const ids = job.filterTechnicianIds || [];
      ids.forEach((id) => {
        if (!id || id === "unassigned") return;
        if (id.startsWith("vendor-")) {
          const numericId = id.replace("vendor-", "");
          map.set(id, {
            id,
            name: `Vendor ${numericId}`,
            type: "vendor",
          });
          return;
        }
        if (map.has(id)) return;
        map.set(id, {
          id,
          name: `Technician ${id}`,
          type: "member",
        });
      });
    });

    return Array.from(map.values()).sort((left, right) => {
      if (left.type !== right.type) return left.type.localeCompare(right.type);
      return left.name.localeCompare(right.name);
    }).filter((technician) => technician.type !== "vendor");
  }, [normalizedJobs, technicianOptions]);

  const filteredJobs = useMemo(() => {
    if (allTechSelected) return normalizedJobs;
    return normalizedJobs.filter((job) =>
      (job.filterTechnicianIds || []).some((id) => selectedTechnicianIds.includes(id)),
    );
  }, [normalizedJobs, allTechSelected, selectedTechnicianIds]);

  const displayedJobs = useMemo(() => {
    if (viewMode === "day") {
      return filteredJobs.filter((job) => job.scheduledDateKey === dayKey);
    }
    if (viewMode === "week") {
      const weekSet = new Set(weekDateKeys);
      return filteredJobs.filter((job) => weekSet.has(job.scheduledDateKey));
    }
    const monthDateSet = new Set(monthDays.map(toDateKey));
    return filteredJobs.filter((job) => monthDateSet.has(job.scheduledDateKey));
  }, [filteredJobs, viewMode, dayKey, weekDateKeys, monthDays]);

  const technicianOptionsMap = useMemo(() => {
    const map = new Map();
    technicianOptions.forEach((technician) => {
      map.set(technician.id, technician);
    });
    return map;
  }, [technicianOptions]);

  const weekViewTechnicians = useMemo(() => {
    const technicianIdsWithJobs = new Set(
      displayedJobs
        .filter((job) => job.technicianGridId && job.technicianGridId !== "unassigned")
        .map((job) => job.technicianGridId),
    );

    return filterableTechnicians.filter((technician) => technicianIdsWithJobs.has(technician.id));
  }, [displayedJobs, filterableTechnicians]);

  const unassignedJobs = useMemo(() => {
    return normalizedJobs.filter((job) => job.isUnassigned).sort((left, right) => {
      const leftText = (left.customerName || "").toLowerCase();
      const rightText = (right.customerName || "").toLowerCase();
      return leftText.localeCompare(rightText);
    });
  }, [normalizedJobs]);

  const dayBuckets = useMemo(() => {
    const buckets = new Map();
    filterableTechnicians.forEach((technician) => buckets.set(technician.id, []));

    displayedJobs.forEach((job) => {
      if (!job.scheduledAt) return;
      if (job.scheduledDateKey !== dayKey) return;
      const key = job.technicianGridId;
      if (!buckets.has(key)) {
        buckets.set(key, []);
      }
      const list = buckets.get(key);
      if (list) list.push(job);
    });

    buckets.forEach((list) =>
      list.sort((left, right) =>
        (left.scheduledAt ? left.scheduledAt.getTime() : 0) - (right.scheduledAt ? right.scheduledAt.getTime() : 0),
      ),
    );

    return buckets;
  }, [dayKey, displayedJobs, filterableTechnicians]);

  const weekBuckets = useMemo(() => {
    const keys = new Set(weekDateKeys);
    const map = new Map();

    filterableTechnicians.forEach((technician) => {
      const dayMap = new Map();
      weekDates.forEach((date) => dayMap.set(toDateKey(date), []));
      map.set(technician.id, dayMap);
    });

    displayedJobs.forEach((job) => {
      if (!job.scheduledAt) return;
      const key = job.scheduledDateKey;
      if (!keys.has(key)) return;
      const byDay = map.get(job.technicianGridId);
      if (!byDay) return;
      const list = byDay.get(key);
      if (list) list.push(job);
    });

    map.forEach((byDay) => {
      byDay.forEach((jobsForDay) => {
        jobsForDay.sort(
          (left, right) =>
            (left.scheduledAt ? left.scheduledAt.getTime() : 0) -
            (right.scheduledAt ? right.scheduledAt.getTime() : 0),
        );
      });
    });

    return map;
  }, [displayedJobs, weekDateKeys, weekDates, filterableTechnicians]);

  const weekViewData = weekBuckets;

  const monthBuckets = useMemo(() => {
    const keys = new Set(monthDays.map(toDateKey));
    const map = new Map();
    monthDays.forEach((date) => map.set(toDateKey(date), []));

    displayedJobs.forEach((job) => {
      if (!job.scheduledAt) return;
      const key = job.scheduledDateKey;
      if (!keys.has(key)) return;
      const list = map.get(key);
      if (list) list.push(job);
    });

    map.forEach((jobsForDay) =>
      jobsForDay.sort(
        (left, right) =>
          (left.scheduledAt ? left.scheduledAt.getTime() : 0) -
          (right.scheduledAt ? right.scheduledAt.getTime() : 0),
      ),
    );

    return map;
  }, [displayedJobs, monthDays]);

  const getMaintenanceRequestForCustomer = useCallback(
    (customerId) => {
      const list = requestsByCustomer.get(String(customerId || "")) || [];
      if (!list.length) return "";
      const openRequest = list.find((request) => {
        const status = String(request.status || "").trim().toLowerCase();
        return ![
          "completed",
          "closed",
          "resolved",
          "canceled",
          "cancelled",
          "rejected",
        ].includes(status);
      });
      const selected = openRequest || list[0];
      return toIdString(selected?.id || "");
    },
    [requestsByCustomer],
  );

  const parseAssignmentValue = useCallback((value) => {
    const raw = String(value || "").trim();
    if (!raw) return { assignedTo: null, vendorId: null };
    if (raw.startsWith("vendor-")) {
      const vendorId = Number(raw.replace("vendor-", ""));
      return { assignedTo: null, vendorId: Number.isFinite(vendorId) ? vendorId : null };
    }
    const assignedTo = Number(raw);
    return { assignedTo: Number.isFinite(assignedTo) ? assignedTo : null, vendorId: null };
  }, []);

  const getTechnicianOptionById = useCallback(
    (id) => {
      if (!id) return null;
      const key = String(id);
      if (key.startsWith("vendor-")) {
        const label = key.replace("vendor-", "Vendor ");
        return technicianOptionsMap.get(key) || { id: key, name: label };
      }
      return technicianOptionsMap.get(key) || { id: key, name: `Technician ${key}` };
    },
    [technicianOptionsMap],
  );

  const selectedCustomer = useMemo(
    () => customerOptions.find((customer) => customer.id === quickCreateForm.customer) || null,
    [customerOptions, quickCreateForm.customer],
  );

  const selectedQuickCreateTechnician = useMemo(
    () => getTechnicianOptionById(quickCreateForm.assignedTo),
    [getTechnicianOptionById, quickCreateForm.assignedTo],
  );

  const selectedRescheduleTechnician = useMemo(
    () => getTechnicianOptionById(rescheduleJob?.assignedToId || ""),
    [getTechnicianOptionById, rescheduleJob],
  );

  const loadSchedule = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [ordersRes, techniciansRes, customersRes] = await Promise.all([
        getFSWorkOrders({ ordering: "scheduled_date" }),
        getTechnicians(),
        getOrgMembers(),
      ]);
      let vendorsData = [];
      try {
        const vendorsRes = await getVendors();
        vendorsData = parseList(vendorsRes?.data || vendorsRes);
      } catch (err) {
        console.warn("Vendors not available:", err.message);
      }
      setJobs(parseList(ordersRes?.data || ordersRes));
      setTechnicians(parseList(techniciansRes?.data || techniciansRes));
      setCustomers(parseList(customersRes?.data || customersRes));
      setVendors(vendorsData);
      setRequests(parseList(ordersRes?.data || ordersRes));
    } catch (err) {
      console.error(err);
      setError("Unable to load schedule data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSchedule();
  }, [loadSchedule]);

  const goPrevious = () => {
    if (viewMode === "day") {
      setCursorDate((value) => addDays(value, -1));
      return;
    }
    if (viewMode === "week") {
      setCursorDate((value) => addDays(value, -7));
      return;
    }
    setCursorDate((value) => addMonths(value, -1));
  };

  const goNext = () => {
    if (viewMode === "day") {
      setCursorDate((value) => addDays(value, 1));
      return;
    }
    if (viewMode === "week") {
      setCursorDate((value) => addDays(value, 7));
      return;
    }
    setCursorDate((value) => addMonths(value, 1));
  };

  const goToday = () => {
    setCursorDate(new Date());
  };

  const toggleTechnicianFilter = (technicianId) => {
    const selected = String(technicianId);
    setSelectedTechnicianIds((previous) => {
      if (previous.includes(selected)) {
        return previous.filter((value) => value !== selected);
      }
      return [...previous, selected];
    });
  };

  const clearTechnicianFilters = () => {
    setSelectedTechnicianIds([]);
  };

  const resetQuickCreateForm = () => {
    setQuickCreateForm({
      customer: "",
      title: "",
      jobType: "service",
      priority: "medium",
      assignedTo: "",
      duration: 60,
      description: "",
      addressLine1: "",
      addressLine2: "",
      city: "",
      state: "",
      zipCode: "",
      scheduledDate: "",
      scheduledTime: "09:00",
    });
    setQuickCreateError("");
  };

  const openQuickCreateFromSlot = (date, slotIndex, technicianId = "") => {
    const startDate = new Date(date);
    const totalMinutes = DAY_START_HOUR * 60 + slotIndex * SLOT_MINUTES;
    startDate.setHours(Math.floor(totalMinutes / 60), totalMinutes % 60, 0, 0);
    setQuickCreateForm((previous) => ({
      ...previous,
      scheduledDate: toDateInput(startDate),
      scheduledTime: toTimeInput(startDate),
      assignedTo: technicianId,
    }));
    setQuickCreateError("");
    setQuickCreateOpen(true);
  };

  const closeQuickCreate = () => {
    setQuickCreateOpen(false);
    resetQuickCreateForm();
  };

  const openRescheduleDialog = (job) => {
    const base = job?.scheduledAt ? new Date(job.scheduledAt) : roundToNearestSlot(new Date());
    setRescheduleJob(job);
    setRescheduleForm({
      date: toDateInput(base),
      time: toTimeInput(base),
      duration: job?.durationMinutes || 60,
    });
    setRescheduleError("");
    setRescheduleOpen(true);
  };

  const openRescheduleFromUnassigned = (job) => {
    const base = roundToNearestSlot(new Date());
    setRescheduleJob(job);
    setRescheduleForm({
      date: toDateInput(base),
      time: toTimeInput(base),
      duration: job?.durationMinutes || 60,
    });
    setRescheduleError("");
    setRescheduleOpen(true);
  };

  const openJobDetailsView = (job) => {
    if (typeof onOpenJobDetails === "function") {
      onOpenJobDetails(job);
      return;
    }
    openRescheduleDialog(job);
  };

  const closeReschedule = () => {
    setRescheduleOpen(false);
    setRescheduleJob(null);
    setRescheduleError("");
  };

  const saveQuickCreate = async () => {
    if (!quickCreateForm.customer) {
      setQuickCreateError("Select a customer.");
      return;
    }

    if (!String(quickCreateForm.title || "").trim()) {
      setQuickCreateError("Title is required.");
      return;
    }

    const maintenanceRequestId = getMaintenanceRequestForCustomer(quickCreateForm.customer);
    if (!maintenanceRequestId) {
      setQuickCreateError("No maintenance request found for selected customer.");
      return;
    }

    const scheduleIso = toIso(quickCreateForm.scheduledDate, quickCreateForm.scheduledTime);
    if (!scheduleIso) {
      setQuickCreateError("Invalid schedule date/time.");
      return;
    }

    setQuickCreateSaving(true);
    setQuickCreateError("");

    try {
      const { assignedTo, vendorId } = parseAssignmentValue(quickCreateForm.assignedTo);
      const createPayload = {
        maintenance_request: Number(maintenanceRequestId),
        title: quickCreateForm.title.trim(),
        description: quickCreateForm.description || "",
        priority: quickCreateForm.priority || "medium",
        landlord_notes: quickCreateForm.description || "",
        scheduled_date: scheduleIso,
      };
      if (vendorId) createPayload.vendor = vendorId;

      const created = await createWorkOrder(createPayload);
      const createdJob = created?.data || created || {};
      const createdJobId = toIdString(createdJob.id);

      if (!createdJobId) {
        throw new Error("Unable to create work order.");
      }

      const updatePayload = {
        job_type: quickCreateForm.jobType || "service",
        priority: quickCreateForm.priority || "medium",
        estimated_duration_minutes: Number(quickCreateForm.duration || 60),
        job_address_line1: quickCreateForm.addressLine1 || "",
        job_address_line2: quickCreateForm.addressLine2 || "",
        job_city: quickCreateForm.city || "",
        job_state: quickCreateForm.state || "",
        job_zip_code: quickCreateForm.zipCode || "",
      };

      if (assignedTo) {
        updatePayload.assigned_to = assignedTo;
      }
      if (vendorId) {
        updatePayload.vendor = vendorId;
      }

      await updateWorkOrder(createdJobId, updatePayload);
      closeQuickCreate();
      await loadSchedule();
    } catch (error) {
      console.error(error);
      setQuickCreateError(
        error?.response?.data?.detail ||
          error?.response?.data?.message ||
          error?.message ||
          "Unable to create work order.",
      );
    } finally {
      setQuickCreateSaving(false);
    }
  };

  const saveReschedule = async () => {
    if (!rescheduleJob?.id) {
      return;
    }

    const iso = toIso(rescheduleForm.date, rescheduleForm.time);
    if (!iso) {
      setRescheduleError("Invalid date or time.");
      return;
    }

    setRescheduleSaving(true);
    setRescheduleError("");

    try {
      await updateWorkOrder(rescheduleJob.id, {
        scheduled_date: iso,
        estimated_duration_minutes: Number(rescheduleForm.duration || 60),
      });
      closeReschedule();
      await loadSchedule();
    } catch (error) {
      console.error(error);
      setRescheduleError(
        error?.response?.data?.detail ||
          error?.response?.data?.message ||
          error?.message ||
          "Unable to reschedule job.",
      );
    } finally {
      setRescheduleSaving(false);
    }
  };

  const daySlotTop = (job) => {
    if (!job?.scheduledAt) return null;
    const startOffset =
      (toMinutesFromDate(job.scheduledAt) - DAY_START_HOUR * 60) / SLOT_MINUTES;
    const endOffset = (toMinutesFromDate(job.scheduledAt) + job.durationMinutes - DAY_START_HOUR * 60) / SLOT_MINUTES;
    const clampedStart = clamp(startOffset, 0, DAY_SLOT_COUNT);
    const clampedEnd = clamp(endOffset, 0, DAY_SLOT_COUNT);

    if (clampedEnd <= 0 || clampedStart >= DAY_SLOT_COUNT) {
      return null;
    }

    return {
      top: clampedStart * DAY_SLOT_HEIGHT + 1,
      height: Math.max((clampedEnd - clampedStart) * DAY_SLOT_HEIGHT - 2, 18),
    };
  };

  const renderSlotContainer = (
    day,
    jobsInCell,
    onClickSlot,
    leftAccent = false,
    includeRightSpace = false,
    onClickJob = openJobDetailsView,
  ) => {
    return (
      <Box
        sx={{
          position: "relative",
          minHeight: DAY_SLOT_COUNT * DAY_SLOT_HEIGHT,
          borderBottom: "1px solid rgba(148, 163, 184, 0.28)",
          borderRight: includeRightSpace
            ? undefined
            : "1px solid rgba(148, 163, 184, 0.28)",
          borderLeft: leftAccent ? "4px solid rgba(59, 130, 246, 0.6)" : "1px solid rgba(148, 163, 184, 0.28)",
          overflow: "hidden",
        }}
      >
        {daySlots.map((slot) => {
          const slotDate = new Date(day);
          const minuteValue = DAY_START_HOUR * 60 + slot * SLOT_MINUTES;
          slotDate.setHours(Math.floor(minuteValue / 60), minuteValue % 60, 0, 0);
          return (
            <Box
              key={`${day.toISOString()}-${slot}`}
              onClick={() => onClickSlot(slot)}
              sx={{
                height: DAY_SLOT_HEIGHT,
                borderBottom:
                  slot < daySlots.length - 1
                    ? "1px dashed rgba(148, 163, 184, 0.2)"
                    : "none",
              }}
            />
          );
        })}

        {(jobsInCell || []).map((job) => {
          const position = daySlotTop(job);
          if (!position) return null;
          const statusStyle = job.statusStyle || STATUS_STYLES.scheduled;
          return (
            <Paper
              key={job.id}
              elevation={0}
              onClick={(event) => {
                event.stopPropagation();
                onClickJob(job);
              }}
              sx={{
                position: "absolute",
                left: 4,
                right: 4,
                top: position.top,
                height: Math.max(position.height, 20),
                p: 0.65,
                borderRadius: 1,
                backgroundColor: statusStyle.background,
                border: `1px solid ${statusStyle.border}`,
                borderLeft: `4px solid ${statusStyle.border}`,
                cursor: "pointer",
                overflow: "hidden",
              }}
            >
              <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: "text.primary" }}>
                {job.title}
              </Typography>
              <Typography sx={{ fontSize: 10.8, color: "text.secondary" }}>
                {job.customerName}
              </Typography>
              <Typography sx={{ fontSize: 10.4, color: "text.secondary" }}>
                {job.timeLabel}
              </Typography>
              <Stack direction="row" alignItems="center" spacing={0.6} mt={0.3}>
                <Chip
                  size="small"
                  label={statusStyle.label}
                  sx={{
                    height: 16,
                    fontSize: 9,
                    backgroundColor: `${statusStyle.border}22`,
                    color: statusStyle.chip,
                  }}
                />
              </Stack>
            </Paper>
          );
        })}
      </Box>
    );
  };

  const renderDayView = () => {
    const techRows = filterableTechnicians.length
      ? filterableTechnicians
      : [{ id: "unassigned", name: "Unassigned", type: "member" }];

    return (
      <Box sx={{ width: "100%", overflowX: "auto" }}>
        <Box sx={{ minWidth: `${Math.max(techRows.length, 1) * 220 + 110}px` }}>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: `100px repeat(${Math.max(techRows.length, 1)}, minmax(190px, 1fr))`,
              border: "1px solid rgba(71, 85, 105, 0.3)",
              backgroundColor: "rgba(15, 23, 42, 0.3)",
            }}
          >
            <Box sx={{ p: 1, borderRight: "1px solid rgba(148, 163, 184, 0.28)" }}>
              <Typography sx={{ fontSize: 12, fontWeight: 700 }}>Time</Typography>
            </Box>
            {techRows.map((technician) => (
              <Box
                key={technician.id}
                sx={{
                  p: 1,
                  borderRight: "1px solid rgba(148, 163, 184, 0.28)",
                  backgroundColor: "rgba(15, 23, 42, 0.2)",
                }}
              >
                <Typography sx={{ fontSize: 12, fontWeight: 700 }}>{technician.name}</Typography>
                <Typography sx={{ fontSize: 10.6, color: "text.secondary" }}>{technician.type}</Typography>
              </Box>
            ))}
          </Box>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: `100px repeat(${Math.max(techRows.length, 1)}, minmax(190px, 1fr))`,
            }}
          >
            <Box sx={{ borderLeft: "1px solid rgba(148, 163, 184, 0.28)" }}>
              {daySlots.map((slot) => {
                const totalMinutes = DAY_START_HOUR * 60 + slot * SLOT_MINUTES;
                const hour = Math.floor(totalMinutes / 60);
                const minute = totalMinutes % 60;
                const label = `${`${hour}`.padStart(2, "0")} : ${`${minute}`.padStart(2, "0")}`;
                return (
                  <Box
                    key={`label-${slot}`}
                    sx={{
                      height: DAY_SLOT_HEIGHT,
                      borderBottom:
                        slot < daySlots.length - 1
                          ? "1px dashed rgba(148, 163, 184, 0.2)"
                          : "none",
                      display: "grid",
                      alignItems: "center",
                      justifyItems: "end",
                      p: 0.5,
                    }}
                  >
                    <Typography sx={{ color: "text.secondary", fontSize: 10.5 }}>{slot % 2 === 0 ? label : ""}</Typography>
                  </Box>
                );
              })}
            </Box>

            {techRows.map((technician) => {
              const jobsForTechnician = dayBuckets.get(technician.id) || [];
              return (
                <Box
                  key={technician.id}
                  sx={{ borderRight: "1px solid rgba(148, 163, 184, 0.28)" }}
                >
                  {renderSlotContainer(
                    dayStart,
                    jobsForTechnician,
                    (slot) => openQuickCreateFromSlot(dayStart, slot, technician.id),
                    false,
                    true,
                    openJobDetailsView,
                  )}
                </Box>
              );
            })}
          </Box>
        </Box>
      </Box>
    );
  };

  const renderWeekView = () => {
    const weekDays = [];
    for (let i = 0; i < 7; i++) {
      weekDays.push(addDays(weekStart, i));
    }
    const techMap = {};
    displayedJobs.forEach((job) => {
      if (!job?.technicianKey || job.technicianKey === "unassigned") return;
      if (!techMap[job.technicianKey]) {
        techMap[job.technicianKey] = {
          key: job.technicianKey,
          name: job.technicianName || "Unknown",
          type: job.technicianKey.startsWith("vendor-") ? "vendor" : "member",
        };
      }
    });
    const techs = Object.values(techMap);

    const jobGrid = {};
    displayedJobs.forEach((job) => {
      if (!job.scheduledAt || job.technicianKey === "unassigned") return;
      const key = `${job.technicianKey}|${toDateKey(job.scheduledAt)}`;
      if (!jobGrid[key]) jobGrid[key] = [];
      jobGrid[key].push(job);
    });

    const todayKey = toDateKey(new Date());

    return (
      <Box sx={{ overflowX: "auto" }}>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "180px repeat(7, 1fr)",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 1,
            minWidth: 900,
          }}
        >
          <Box sx={{ p: 1.5, borderBottom: "1px solid rgba(255,255,255,0.08)", fontWeight: 600, fontSize: 13, color: "text.secondary" }}>
            Technician
          </Box>
          {weekDays.map((day) => {
            const dk = toDateKey(day);
            const isToday = dk === todayKey;
            return (
              <Box
                key={dk}
                sx={{
                  p: 1.5,
                  borderBottom: "1px solid rgba(255,255,255,0.08)",
                  borderLeft: "1px solid rgba(255,255,255,0.08)",
                  fontWeight: 600,
                  fontSize: 13,
                  color: isToday ? "#f59e0b" : "text.primary",
                  backgroundColor: isToday ? "rgba(245, 158, 11, 0.06)" : "transparent",
                }}
              >
                {new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(day)} {day.getMonth() + 1}/{day.getDate()}
              </Box>
            );
          })}

          {techs.map((tech) => {
            const rowCells = [];

            rowCells.push(
              <Box
                key={`name-${tech.key}`}
                sx={{
                  p: 1.5,
                  borderBottom: "1px solid rgba(255,255,255,0.08)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-start",
                  borderRight: "1px solid rgba(255,255,255,0.08)",
                }}
              >
                <Typography sx={{ fontSize: 13, fontWeight: 600, color: "text.primary" }}>{tech.name}</Typography>
                <Typography sx={{ fontSize: 11, color: "text.secondary" }}>{tech.type}</Typography>
              </Box>,
            );

            weekDays.forEach((day) => {
              const dk = toDateKey(day);
              const isToday = dk === todayKey;
              const cellJobs = jobGrid[`${tech.key}|${dk}`] || [];
              const sortedCellJobs = [...cellJobs].sort(
                (left, right) =>
                  (left.scheduledAt ? left.scheduledAt.getTime() : 0) -
                  (right.scheduledAt ? right.scheduledAt.getTime() : 0),
              );

              rowCells.push(
                <Box
                  key={`${tech.key}-${dk}`}
                  onClick={() => openQuickCreateFromSlot(day, 4, tech.key)}
                  sx={{
                    p: 0.5,
                    borderBottom: "1px solid rgba(255,255,255,0.08)",
                    borderLeft: "1px solid rgba(255,255,255,0.08)",
                    backgroundColor: isToday ? "rgba(245, 158, 11, 0.04)" : "transparent",
                    minHeight: 80,
                    display: "flex",
                    flexDirection: "column",
                    gap: 0.5,
                    cursor: "pointer",
                  }}
                >
                  {sortedCellJobs.map((job) => {
                    const style = STATUS_STYLES[job.statusKey] || STATUS_STYLES.scheduled;
                    return (
                      <Box
                        key={job.id}
                        sx={{
                          p: 0.75,
                          borderRadius: 1,
                          fontSize: 11,
                          backgroundColor: style.background,
                          border: `1px solid ${style.border}`,
                          cursor: "pointer",
                        }}
                        onClick={(event) => {
                          event.stopPropagation();
                          openJobDetailsView(job);
                        }}
                      >
                        <Typography sx={{ fontSize: 10, fontWeight: 600, color: style.chip }}>
                          {job.timeRange}
                        </Typography>
                        <Typography sx={{ fontSize: 11, fontWeight: 500, color: "text.primary" }} noWrap>
                          {job.title}
                        </Typography>
                        <Typography sx={{ fontSize: 10, color: "text.secondary" }} noWrap>
                          {job.customerName}
                        </Typography>
                      </Box>
                    );
                  })}
                </Box>,
              );
            });

            return rowCells;
          })}

          {techs.length === 0 && (
            <Box
              sx={{
                gridColumn: "1 / -1",
                p: 4,
                textAlign: "center",
                color: "text.secondary",
                borderTop: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              No technicians with scheduled jobs this week.
            </Box>
          )}
        </Box>
      </Box>
    );
  };

  const renderMonthView = () => {
    return (
      <Box sx={{ width: "100%" }}>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
            border: "1px solid rgba(71, 85, 105, 0.3)",
            backgroundColor: "rgba(15, 23, 42, 0.3)",
          }}
        >
          {DAY_NAMES.map((day) => (
            <Box
              key={day}
              sx={{
                p: 1,
                borderRight: "1px solid rgba(148, 163, 184, 0.35)",
                textAlign: "center",
              }}
            >
              <Typography sx={{ fontWeight: 700, fontSize: 12 }}>{day}</Typography>
            </Box>
          ))}
        </Box>

        <Box
          sx={{
            mt: 0.75,
            display: "grid",
            gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
            gridAutoRows: "minmax(130px, auto)",
            gap: 0.75,
          }}
        >
          {monthDays.map((date) => {
            const key = toDateKey(date);
            const dateJobs = monthBuckets.get(key) || [];
            const isCurrentMonth = date.getMonth() === monthStart.getMonth();
            const isToday = key === todayKey;
            const previewJobs = dateJobs.slice(0, 2);
            return (
              <Paper
                key={key}
                elevation={0}
                onClick={() => {
                  setCursorDate(startOfDay(date));
                  setViewMode("day");
                }}
                sx={{
                  minHeight: 130,
                  borderRadius: 1.5,
                  border: "1px solid rgba(148, 163, 184, 0.35)",
                  p: 0.85,
                  backgroundColor: isToday
                    ? "rgba(59, 130, 246, 0.16)"
                    : isCurrentMonth
                      ? "rgba(15, 23, 42, 0.15)"
                      : "rgba(15, 23, 42, 0.05)",
                  opacity: isCurrentMonth ? 1 : 0.5,
                  borderColor: isToday ? "rgba(59, 130, 246, 0.85)" : "rgba(148, 163, 184, 0.35)",
                  cursor: "pointer",
                }}
              >
                <Typography sx={{ fontWeight: 700, fontSize: 12, color: "text.primary" }}>
                  {date.getDate()}
                </Typography>
                <Stack direction="column" spacing={0.4} mt={0.6} flexWrap="wrap">
                  {previewJobs.map((job) => (
                    <Typography
                      key={job.id}
                      sx={{ fontSize: 10.5, color: "text.primary", lineHeight: 1.2 }}
                      noWrap
                    >
                      - {job.title}
                    </Typography>
                  ))}
                  {dateJobs.length > previewJobs.length ? (
                    <Typography sx={{ fontSize: 10.2, color: "text.secondary", lineHeight: 1.2 }}>
                      +{dateJobs.length - previewJobs.length} more
                    </Typography>
                  ) : null}
                </Stack>
                <Typography sx={{ mt: 0.5, color: "text.secondary", fontSize: 11 }}>
                  {dateJobs.length} {dateJobs.length === 1 ? "job" : "jobs"}
                </Typography>
              </Paper>
            );
          })}
        </Box>
      </Box>
    );
  };

  const activeView = useMemo(() => {
    if (viewMode === "day") return renderDayView();
    if (viewMode === "week") return renderWeekView();
    return renderMonthView();
  }, [renderDayView, renderMonthView, renderWeekView, viewMode]);

  return (
    <Box sx={{ width: "100%", display: "flex", flexDirection: "column", gap: 2 }}>
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          gap: 1,
          pb: 1,
          borderBottom: "1px solid rgba(148, 163, 184, 0.25)",
        }}
      >
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1 }}>
          <Typography variant="h4" fontWeight={700}>
            Schedule
          </Typography>
          <Stack direction="row" spacing={0.8} alignItems="center">
            <Button size="small" startIcon={<CalendarMonthIcon />} onClick={goToday}>
              Today
            </Button>
            <IconButton size="small" onClick={goPrevious}>
              <ChevronLeftRoundedIcon />
            </IconButton>
            <IconButton size="small" onClick={goNext}>
              <ChevronRightRoundedIcon />
            </IconButton>
          </Stack>
        </Box>

        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
          <ToggleButtonGroup
            size="small"
            color="primary"
            value={viewMode}
            exclusive
            onChange={(event, value) => {
              if (!value) return;
              setViewMode(value);
            }}
          >
            {VIEW_OPTIONS.map((option) => (
              <ToggleButton key={option.value} value={option.value}>
                {option.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <Typography sx={{ color: "text.secondary", fontSize: 14 }}>{rangeLabel}</Typography>
        </Stack>

        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Chip
              size="small"
              label="All Technicians"
              color={allTechSelected ? "primary" : "default"}
              onClick={clearTechnicianFilters}
              sx={{ fontWeight: 600 }}
            />
            {filterableTechnicians.map((technician) => {
              const selected = selectedTechnicianIds.includes(technician.id);
              return (
                <Chip
                  key={technician.id}
                  size="small"
                  label={technician.name}
                  color={selected ? "primary" : "default"}
                  variant={selected ? "filled" : "outlined"}
                  onClick={() => toggleTechnicianFilter(technician.id)}
                />
              );
            })}
          </Stack>
          <Box />
        </Box>
      </Box>

      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 12 }}>
          <CircularProgress />
        </Box>
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : (
        <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2 }}>
          <Paper
            sx={{
              flex: 1,
              p: 1,
              border: "1px solid rgba(148, 163, 184, 0.22)",
              minHeight: 0,
              overflow: "hidden",
            }}
            elevation={0}
          >
            {activeView}
          </Paper>

          <Paper
            sx={{
              width: isUnassignedPanelOpen ? 300 : 44,
              minWidth: isUnassignedPanelOpen ? 300 : 44,
              transition: "width 0.2s",
              border: "1px solid rgba(148, 163, 184, 0.22)",
              overflow: "hidden",
              position: "relative",
            }}
            elevation={0}
          >
            <Stack
              direction="row"
              justifyContent={isUnassignedPanelOpen ? "space-between" : "center"}
              alignItems="center"
              px={isUnassignedPanelOpen ? 1.1 : 0.5}
              py={0.9}
              sx={{ borderBottom: isUnassignedPanelOpen ? "1px solid rgba(148, 163, 184, 0.22)" : "none" }}
            >
              {isUnassignedPanelOpen ? (
                <Typography sx={{ fontWeight: 700, fontSize: 14 }}>Unassigned Jobs</Typography>
              ) : null}
              <IconButton
                size="small"
                onClick={() => setIsUnassignedPanelOpen((previous) => !previous)}
              >
                {isUnassignedPanelOpen ? <ChevronRightRoundedIcon /> : <ChevronLeftRoundedIcon />}
              </IconButton>
            </Stack>

            {isUnassignedPanelOpen ? (
              <Box sx={{ p: 1 }}>
                {unassignedJobs.length === 0 ? (
                  <Typography sx={{ color: "text.secondary", fontSize: 13 }}>
                    No unassigned jobs.
                  </Typography>
                ) : (
                  <Stack spacing={1}>
                    {unassignedJobs.map((job) => (
                      <Card key={job.id} variant="outlined" sx={{ backgroundColor: "rgba(15, 23, 42, 0.2)" }}>
                        <CardContent sx={{ p: 1.2 }}>
                          <Typography sx={{ fontSize: 12.5, fontWeight: 700 }}>
                            {job.title}
                          </Typography>
                          <Typography sx={{ fontSize: 11.5, color: "text.secondary" }}>{job.customerName}</Typography>
                          <Typography sx={{ fontSize: 11, color: "text.secondary", mt: 0.5 }}>{job.timeLabel}</Typography>
                          <Typography sx={{ fontSize: 11, color: "text.secondary" }}>
                            {job.job_address || "No address"}
                          </Typography>
                          <Chip
                            size="small"
                            label={job.statusLabel}
                            sx={{
                              mt: 0.7,
                              height: 17,
                              fontSize: 10,
                              backgroundColor: `${job.statusStyle.border}22`,
                              color: job.statusStyle.chip,
                            }}
                          />
                        </CardContent>
                        <Divider />
                        <CardActions sx={{ p: 0.8, justifyContent: "flex-end" }}>
                          <Button
                            size="small"
                            startIcon={<EventIcon />}
                            onClick={() => openRescheduleFromUnassigned(job)}
                          >
                            Schedule
                          </Button>
                        </CardActions>
                      </Card>
                    ))}
                  </Stack>
                )}
              </Box>
            ) : (
              <Box sx={{ px: 1, py: 2, textAlign: "center" }}>
                <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
                  {unassignedJobs.length} unassigned
                </Typography>
              </Box>
            )}
          </Paper>
        </Box>
      )}

      <Dialog open={quickCreateOpen} onClose={closeQuickCreate} fullWidth maxWidth="md">
        <DialogTitle>New Job</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.6} sx={{ pt: 0.4 }}>
            <Autocomplete
              value={selectedCustomer}
              options={customerOptions}
              getOptionLabel={(option) => option.label || ""}
              onChange={(event, value) => {
                setQuickCreateForm((previous) => ({
                  ...previous,
                  customer: value ? value.id : "",
                }));
              }}
              renderInput={(params) => (
                <TextField {...params} label="Customer" size="small" fullWidth />
              )}
            />

            <TextField
              fullWidth
              size="small"
              label="Title"
              value={quickCreateForm.title}
              onChange={(event) =>
                setQuickCreateForm((previous) => ({ ...previous, title: event.target.value }))
              }
            />

            <Stack direction="row" spacing={1}>
              <FormControl size="small" fullWidth>
                <Typography sx={{ fontSize: 12, mb: 0.4, color: "text.secondary" }}>Job Type</Typography>
                <Select
                  value={quickCreateForm.jobType}
                  onChange={(event) =>
                    setQuickCreateForm((previous) => ({ ...previous, jobType: event.target.value }))
                  }
                >
                  {JOB_TYPES.map((type) => (
                    <MenuItem key={type.value} value={type.value}>
                      {type.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <FormControl size="small" fullWidth>
                <Typography sx={{ fontSize: 12, mb: 0.4, color: "text.secondary" }}>Priority</Typography>
                <Select
                  value={quickCreateForm.priority}
                  onChange={(event) =>
                    setQuickCreateForm((previous) => ({ ...previous, priority: event.target.value }))
                  }
                >
                  {PRIORITIES.map((priority) => (
                    <MenuItem key={priority.value} value={priority.value}>
                      {priority.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Stack>

            <Autocomplete
              value={selectedQuickCreateTechnician}
              options={filterableTechnicians}
              getOptionLabel={(option) => option.name || ""}
              onChange={(event, value) => {
                setQuickCreateForm((previous) => ({
                  ...previous,
                  assignedTo: value?.id || "",
                }));
              }}
              renderInput={(params) => (
                <TextField {...params} label="Assigned To" size="small" fullWidth />
              )}
              isOptionEqualToValue={(option, value) => option.id === value.id}
            />

            <Stack direction="row" spacing={1}>
              <TextField
                fullWidth
                size="small"
                label="Duration (minutes)"
                type="number"
                value={quickCreateForm.duration}
                onChange={(event) =>
                  setQuickCreateForm((previous) => ({ ...previous, duration: Number(event.target.value) || 0 }))
                }
              />
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Date"
                value={quickCreateForm.scheduledDate}
                onChange={(event) =>
                  setQuickCreateForm((previous) => ({ ...previous, scheduledDate: event.target.value }))
                }
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                fullWidth
                size="small"
                type="time"
                label="Time"
                value={quickCreateForm.scheduledTime}
                onChange={(event) =>
                  setQuickCreateForm((previous) => ({ ...previous, scheduledTime: event.target.value }))
                }
                InputLabelProps={{ shrink: true }}
              />
            </Stack>

            <TextField
              fullWidth
              size="small"
              multiline
              minRows={2}
              label="Description"
              value={quickCreateForm.description}
              onChange={(event) =>
                setQuickCreateForm((previous) => ({ ...previous, description: event.target.value }))
              }
            />

            <Typography sx={{ fontSize: 12, color: "text.secondary" }}>Address</Typography>
            <TextField
              fullWidth
              size="small"
              label="Address Line 1"
              value={quickCreateForm.addressLine1}
              onChange={(event) =>
                setQuickCreateForm((previous) => ({ ...previous, addressLine1: event.target.value }))
              }
            />
            <TextField
              fullWidth
              size="small"
              label="Address Line 2"
              value={quickCreateForm.addressLine2}
              onChange={(event) =>
                setQuickCreateForm((previous) => ({ ...previous, addressLine2: event.target.value }))
              }
            />
            <Stack direction="row" spacing={1}>
              <TextField
                fullWidth
                size="small"
                label="City"
                value={quickCreateForm.city}
                onChange={(event) =>
                  setQuickCreateForm((previous) => ({ ...previous, city: event.target.value }))
                }
              />
              <TextField
                fullWidth
                size="small"
                label="State"
                value={quickCreateForm.state}
                onChange={(event) =>
                  setQuickCreateForm((previous) => ({ ...previous, state: event.target.value }))
                }
              />
              <TextField
                fullWidth
                size="small"
                label="ZIP"
                value={quickCreateForm.zipCode}
                onChange={(event) =>
                  setQuickCreateForm((previous) => ({ ...previous, zipCode: event.target.value }))
                }
              />
            </Stack>

            {quickCreateError ? <Alert severity="error">{quickCreateError}</Alert> : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeQuickCreate}>Cancel</Button>
          <Button
            variant="contained"
            onClick={saveQuickCreate}
            disabled={quickCreateSaving}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={rescheduleOpen} onClose={closeReschedule} fullWidth maxWidth="xs">
        <DialogTitle>Reschedule Job</DialogTitle>
        <DialogContent dividers sx={{ pt: 1 }}>
          <Stack spacing={1.4}>
            <Typography sx={{ fontWeight: 700 }}>{rescheduleJob?.title || "Job"}</Typography>
            <Stack direction="row" spacing={1}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Date"
                value={rescheduleForm.date}
                onChange={(event) =>
                  setRescheduleForm((previous) => ({ ...previous, date: event.target.value }))
                }
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                fullWidth
                size="small"
                type="time"
                label="Time"
                value={rescheduleForm.time}
                onChange={(event) =>
                  setRescheduleForm((previous) => ({ ...previous, time: event.target.value }))
                }
                InputLabelProps={{ shrink: true }}
              />
            </Stack>
            <TextField
              fullWidth
              size="small"
              label="Duration (minutes)"
              type="number"
              value={rescheduleForm.duration}
              onChange={(event) =>
                setRescheduleForm((previous) => ({ ...previous, duration: Number(event.target.value) || 0 }))
              }
            />
            {selectedRescheduleTechnician ? (
              <TextField
                fullWidth
                size="small"
                label="Current assignee"
                value={selectedRescheduleTechnician.name}
                disabled
              />
            ) : null}
            {rescheduleError ? <Alert severity="error">{rescheduleError}</Alert> : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeReschedule}>Cancel</Button>
          <Button variant="contained" onClick={saveReschedule} disabled={rescheduleSaving}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export default FSSchedule;

