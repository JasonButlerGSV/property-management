import axios from "axios";
import {
  getAccessToken,
  getRefreshToken,
  logout,
  refreshAccessToken,
} from "./auth";

/**
 * Extract array data from API responses that may be paginated or raw arrays.
 * Handles: { results: [...] }, [...], or null/undefined
 */
export function extractList(data) {
  if (!data) return [];
  const payload = data?.data !== undefined ? data.data : data;
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.results)) return payload.results;
  if (payload && typeof payload === "object") {
    for (const key of Object.keys(payload)) {
      if (key !== "errors" && Array.isArray(payload[key])) {
        return payload[key];
      }
    }
  }
  return [];
}

const API_BASE_URL = (process.env.REACT_APP_API_URL || "http://localhost:8000/api/").replace(/\/?$/, "/");

const api = axios.create({
  baseURL: API_BASE_URL,
});

let isRefreshing = false;
let failedQueue = [];
const API_ERROR_EVENT = "api-error";

const processQueue = (error, token = null) => {
  failedQueue.forEach((pending) => {
    if (error) {
      pending.reject(error);
    } else {
      pending.resolve(token);
    }
  });
  failedQueue = [];
};

const emitApiError = (message, severity = "error") => {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(API_ERROR_EVENT, {
      detail: { message, severity },
    })
  );
};

const redirectToLogin = () => {
  if (typeof window === "undefined") return;
  const onLoginPage = window.location.pathname.startsWith("/login");
  if (!onLoginPage) {
    window.location.assign("/login");
  }
};

api.interceptors.request.use(
  (config) => {
    const token = getAccessToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;
    const suppressGlobalError = Boolean(
      originalRequest?.suppressGlobalError || originalRequest?.metadata?.suppressGlobalError
    );

    if (error?.code === "ERR_CANCELED") {
      return Promise.reject(error);
    }

    if (!error.response) {
      if (process.env.NODE_ENV === "development") {
        console.error("[API network error]", originalRequest?.method, originalRequest?.url);
      }
      if (!suppressGlobalError) {
        emitApiError("Unable to connect to server. Check your connection.");
      }
      return Promise.reject(error);
    }

    if (status !== 401) {
      if (process.env.NODE_ENV === "development" && status >= 500) {
        console.error("[API server error]", status, originalRequest?.method, originalRequest?.url);
      }
      if (!suppressGlobalError) {
        if (status === 403) {
          emitApiError("You don't have permission to perform this action", "warning");
        } else if (status >= 500) {
          emitApiError("Something went wrong. Please try again.");
        }
      }
      return Promise.reject(error);
    }

    if (!originalRequest || originalRequest._retry) {
      logout();
      redirectToLogin();
      return Promise.reject(error);
    }

    if (!getRefreshToken()) {
      logout();
      redirectToLogin();
      return Promise.reject(error);
    }

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        failedQueue.push({ resolve, reject });
      })
        .then((token) => {
          originalRequest.headers.Authorization = `Bearer ${token}`;
          return api(originalRequest);
        })
        .catch((queueError) => {
          logout();
          redirectToLogin();
          return Promise.reject(queueError);
        });
    }

    originalRequest._retry = true;
    isRefreshing = true;

    try {
      const newAccessToken = await refreshAccessToken();
      processQueue(null, newAccessToken);
      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
      return api(originalRequest);
    } catch (refreshError) {
      processQueue(refreshError, null);
      logout();
      redirectToLogin();
      return Promise.reject(refreshError);
    } finally {
      isRefreshing = false;
    }
  }
);

export const getProperties = () => api.get("properties/");
export const getProperty = (id) => api.get(`properties/${id}/`);
export const createProperty = (data) => api.post("properties/", data);
export const updateProperty = (id, data) => api.put(`properties/${id}/`, data);
export const deleteProperty = (id) => api.delete(`properties/${id}/`);

export const getUnits = (params = {}) => api.get("units/", { params });
export const getUnit = (id) => api.get(`units/${id}/`);
export const createUnit = (data) => api.post("units/", data);
export const updateUnit = (id, data) => api.put(`units/${id}/`, data);
export const deleteUnit = (id) => api.delete(`units/${id}/`);

export const getSyndications = (params = {}) => api.get("syndication/", { params });
export const createSyndication = (data) => api.post("syndication/", data);
export const updateSyndication = (id, data) => api.patch(`syndication/${id}/`, data);
export const deleteSyndication = (id) => api.delete(`syndication/${id}/`);
export const activateSyndication = (id) => api.post(`syndication/${id}/activate/`);
export const pauseSyndication = (id) => api.post(`syndication/${id}/pause/`);
export const bulkPublish = (data) => api.post("syndication/bulk-publish/", data);
export const bulkUpdateSyndication = (payload) => api.post("syndication/listings/bulk-update/", payload);
export const syncSyndication = (payload = {}) => api.post("syndication/listings/sync/", payload);
export const getSyndicationFeed = (params = {}) =>
  api.get("syndication/feed/", { params });
export const getSyndicationAnalytics = () => api.get("syndication/analytics/");

export const agentChat = (message, { messages = [], context = null } = {}) =>
  api.post("agent/chat/", { message, messages, ...(context && typeof context === "object" ? { context } : {}) });
export const sendAgentChat = (message) => api.post("agent-chat/", { message });
export const getAgentChatHistory = (limit = 50) =>
  api.get(`agent/chat/history/?limit=${limit}`);
export const clearAgentChatHistory = () => api.delete("agent/chat/history/");
export const getAgentSkills = () => api.get("agent/skills/");
export const getAgentChannels = () => api.get("agent/channels/");
export const updateAgentChannel = (id, data) => api.patch(`agent/channels/${id}/`, data);
export const reorderAgentChannels = (orderedIds) => api.post("agent/channels/reorder/", { ordered_ids: orderedIds });
export const getAgentProfiles = () => api.get("agent-profiles/");
export const createAgentProfile = (data) => api.post("agent-profiles/", data);
export const updateAgentProfile = (id, data) => api.patch(`agent-profiles/${id}/`, data);
export const deleteAgentProfile = (id) => api.delete(`agent-profiles/${id}/`);
export const getSkillsLibrary = () => api.get("agent/skills-library/");
export const getAgentTasks = (params = {}, config = {}) =>
  api.get("agent/tasks/", { ...config, params });
export const scanAgentTasks = (channel = "all") => api.post("agent-tasks/scan/", { channel });
export const getAgentTaskDetail = (id) => api.get(`agent/tasks/${id}/`);
export const approveAgentTask = (id) => api.post(`agent/tasks/${id}/approve/`);
export const dismissAgentTask = (id) => api.post(`agent/tasks/${id}/dismiss/`);
export const executeAgentTask = (id) => api.post(`agent/tasks/${id}/execute/`);
export const normalizeAgentTaskBatchResult = (payload = {}) => {
  const normalized = payload && typeof payload === "object" ? payload : {};
  const toInt = (value, fallback = 0) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isNaN(parsed) ? fallback : parsed;
  };
  return {
    action: `${normalized.action || ""}`.trim().toLowerCase(),
    requested_count: toInt(normalized.requested_count),
    processed_count: toInt(normalized.processed_count),
    processed_ids: Array.isArray(normalized.processed_ids)
      ? normalized.processed_ids.map((id) => toInt(id, null)).filter((id) => id !== null)
      : [],
    skipped: Array.isArray(normalized.skipped) ? normalized.skipped : [],
    errors: Array.isArray(normalized.errors) ? normalized.errors : [],
  };
};
export const batchAgentTaskAction = (taskIds, action, options = {}) => {
  const normalizedTaskIds = Array.isArray(taskIds)
    ? taskIds
        .map((id) => Number.parseInt(id, 10))
        .filter((id) => Number.isFinite(id) && id > 0)
    : [];
  const payload = {
    task_ids: normalizedTaskIds,
    action: `${action || ""}`.trim().toLowerCase(),
  };
  if (payload.action === "dismiss") {
    payload.reason = `${options?.reason || ""}`.trim();
  }
  return api.post("agent/tasks/batch/", payload).then((response) => ({
    ...response,
    data: normalizeAgentTaskBatchResult(response?.data),
  }));
};
export const executeTaskAction = (taskId, actionIndex) =>
  api.post(`agent-tasks/${taskId}/execute-action/`, { action_index: actionIndex });
export const provideAgentTaskInput = (id, input) =>
  api.post(`agent/tasks/${id}/provide-input/`, { input });
export const getAgentTaskSummary = () => api.get("agent/tasks/summary/");
export const runAgentSkill = (id) => api.post(`agent/skills/${id}/run/`);
export const getCustomSkills = () => api.get("agent/custom-skills/");
export const getCustomSkill = (id) => api.get(`agent/custom-skills/${id}/`);
export const createCustomSkill = (data) => api.post("agent/custom-skills/", data);
export const updateCustomSkill = (id, data) => api.patch(`agent/custom-skills/${id}/`, data);
export const deleteCustomSkill = (id) => api.delete(`agent/custom-skills/${id}/`);
export const getSkillVariables = () => api.get("agent/custom-skills/variables/");
export const getSkillEntities = () => api.get("agent/custom-skills/entities/");
export const getAgentActivityLog = (params = {}) => api.get("agent/activity-log/", { params });

export const getWorkflows = () => api.get("workflows/");
export const getWorkflowTriggerOptions = () => api.get("workflows/trigger-options/");
export const getWorkflow = (id) => api.get(`workflows/${id}/`);
export const createWorkflow = (data) => api.post("workflows/", data);
export const updateWorkflow = (id, data) => api.put(`workflows/${id}/`, data);
export const deleteWorkflow = (id) => api.delete(`workflows/${id}/`);
export const runWorkflow = (id, input_data = {}) => api.post(`workflows/${id}/run/`, { input_data });
export const getWorkflowRuns = (id) => api.get(`workflows/${id}/runs/`);
export const getWorkflowRun = (runId) => api.get(`workflow-runs/${runId}/`);
export const cancelWorkflowRun = (runId) => api.post(`workflow-runs/${runId}/cancel/`);

export const getLeads = (params = {}) => api.get("leads/", { params });
export const getLead = (id) => api.get(`leads/${id}/`);
export const createLead = (data) => api.post("leads/", data);
export const updateLead = (id, data) => api.patch(`leads/${id}/`, data);
export const deleteLead = (id) => api.delete(`leads/${id}/`);
export const addLeadActivity = (id, data) => api.post(`leads/${id}/add_activity/`, data);
export const scheduleTour = (id, data) => api.post(`leads/${id}/schedule_tour/`, data);
export const completeTour = (id, data) => api.post(`leads/${id}/complete_tour/`, data);
export const markLeadLost = (id, data) => api.post(`leads/${id}/mark_lost/`, data);
export const sendLeadEmail = (id, data) => api.post(`leads/${id}/send-email/`, data);
export const convertLeadToApplication = (id) => api.post(`leads/${id}/convert_to_application/`);
export const getLeadSummary = () => api.get("leads/summary/");
export const getLeadPipeline = () => api.get("leads/pipeline/");

export const getCustomers = () => api.get("fs/customers/");
export const getReviews = () => api.get("fs/reviews/");
export const getReviewSummary = () => api.get("fs/reviews/summary/");
export const respondToReview = (id, data) => api.post(`fs/reviews/${id}/respond/`, data);
export const requestReview = async (data) => {
  try {
    return await api.post("fs/reviews/request_review/", data);
  } catch (error) {
    if (error?.response?.status === 404) {
      return api.post("fs/reviews/request-review/", data);
    }
    throw error;
  }
};
export const createCustomer = (data) => api.post("fs/customers/", data);
export const updateCustomer = (id, data) => api.patch(`fs/customers/${id}/`, data);
export const getCampaigns = () => api.get("fs/campaigns/");
export const getCampaignSummary = () => api.get("fs/campaigns/summary/");
export const createCampaign = (data) => api.post("fs/campaigns/", data);
export const updateCampaign = (id, data) => api.patch(`fs/campaigns/${id}/`, data);
export const sendCampaign = (id) => api.post(`fs/campaigns/${id}/send/`);
export const duplicateCampaign = (id) => api.post(`fs/campaigns/${id}/duplicate/`);
export const getCampaignTemplates = () => api.get("fs/campaigns/templates/");
export const deleteCampaign = (id) => api.delete(`fs/campaigns/${id}/`);
export const getDispatchBoard = (params = {}) => api.get("fs/work-orders/dispatch_board/", { params });
export const getFSWorkOrders = (params = {}) => api.get("fs/work-orders/", { params });
export const assignWorkOrder = (id, data) => api.post(`fs/work-orders/${id}/assign/`, data);
export const startWorkOrder = (id) => api.post(`fs/work-orders/${id}/start-work/`);
export const completeWorkOrder = (id, data) => api.post(`fs/work-orders/${id}/complete/`, data);
export const getTechnicians = () => api.get("fs/work-orders/technicians/");

export const getEstimates = () => api.get("fs/estimates/");
export const getEstimate = (id) => api.get(`fs/estimates/${id}/`);
export const createEstimate = (data) => api.post("fs/estimates/", data);
export const updateEstimate = (id, data) => api.patch(`fs/estimates/${id}/`, data);
export const deleteEstimate = (id) => api.delete(`fs/estimates/${id}/`);
export const sendEstimate = (id) => api.post(`fs/estimates/${id}/send/`);
export const approveEstimate = (id) => api.post(`fs/estimates/${id}/approve/`);
export const declineEstimate = (id) => api.post(`fs/estimates/${id}/decline/`);
export const convertEstimateToJob = (id) => api.post(`fs/estimates/${id}/convert-to-job/`);
export const addEstimateLine = (id, data) => api.post(`fs/estimates/${id}/add-line/`, data);
export const removeEstimateLine = (id, lineId) => api.delete(`fs/estimates/${id}/remove-line/`, { data: { line_id: lineId } });
export const getEstimateSummary = () => api.get("fs/estimates/summary/");
export const getServiceAgreements = () => api.get("fs/service-agreements/");
export const getServiceAgreement = (id) => api.get(`fs/service-agreements/${id}/`);
export const createServiceAgreement = (data) => api.post("fs/service-agreements/", data);
export const updateServiceAgreement = (id, data) => api.patch(`fs/service-agreements/${id}/`, data);
export const deleteServiceAgreement = (id) => api.delete(`fs/service-agreements/${id}/`);
export const activateServiceAgreement = (id) => api.post(`fs/service-agreements/${id}/activate/`);
export const pauseServiceAgreement = (id) => api.post(`fs/service-agreements/${id}/pause/`);
export const resumeServiceAgreement = (id) => api.post(`fs/service-agreements/${id}/resume/`);
export const cancelServiceAgreement = (id) => api.post(`fs/service-agreements/${id}/cancel/`);
export const addServiceAgreementLine = (id, data) => api.post(`fs/service-agreements/${id}/add-line/`, data);
export const removeServiceAgreementLine = (id, lineId) =>
  api.delete(`fs/service-agreements/${id}/remove-line/${lineId}/`);
export const getServiceAgreementSummary = () => api.get("fs/service-agreements/summary/");
export const getTenants = () => api.get("tenants/");
export const getTenant = (id) => api.get(`tenants/${id}/`);
export const createTenant = (data) => api.post("tenants/", data);
export const updateTenant = (id, data) => api.put(`tenants/${id}/`, data);
export const deleteTenant = (id) => api.delete(`tenants/${id}/`);
export const bulkEmailTenants = (payload) => api.post("tenants/bulk-email/", payload);

export const getLeases = () => api.get("leases/");
export const getLease = (id) => api.get(`leases/${id}/`);
export const createLease = (data) => api.post("leases/", data);
export const updateLease = (id, data) => api.put(`leases/${id}/`, data);
export const deleteLease = (id) => api.delete(`leases/${id}/`);
export const bulkLeaseAction = (payload) => api.post("leases/bulk-action/", payload);
export const requestLeaseRenewal = (id) => api.post(`leases/${id}/request-renewal/`);
export const offerLeaseRenewal = (id, data) => api.post(`leases/${id}/offer-renewal/`, data);
export const acceptLeaseRenewal = (id) => api.post(`leases/${id}/accept-renewal/`);
export const declineLeaseRenewal = (id) => api.post(`leases/${id}/decline-renewal/`);
export const getScreenings = () => api.get("screenings/");
export const getScreening = (id) => api.get(`screenings/${id}/`);
export const createScreening = (data) => api.post("screenings/", data);
export const updateScreening = (id, data) => api.patch(`screenings/${id}/`, data);
export const deleteScreening = (id) => api.delete(`screenings/${id}/`);
export const runScreening = (id) => api.post(`screenings/${id}/run-screening/`);
export const sendScreeningConsent = (id) => api.post(`screenings/${id}/send-consent/`);
export const getScreeningConsentDetails = (token) => api.get(`screening/consent/${token}/`);
export const submitScreeningConsent = (token, payload) =>
  api.post(`screening/consent/${token}/`, payload);
export const getDocuments = (params = {}) => api.get("documents/", { params });
export const getDocument = (id) => api.get(`documents/${id}/`);
export const uploadDocument = (formData, onUploadProgress) =>
  api.post("documents/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    onUploadProgress,
  });
export const updateDocument = (id, data) => api.patch(`documents/${id}/`, data);
export const deleteDocument = (id) => api.delete(`documents/${id}/`);
export const downloadDocument = (id) =>
  api.get(`documents/${id}/download/`, { responseType: "blob" });
export const getDocumentTemplates = (params = {}) =>
  api.get("document-templates/", { params });
export const createDocumentTemplate = (data) =>
  api.post("document-templates/", data);
export const updateDocumentTemplate = (id, data) =>
  api.patch(`document-templates/${id}/`, data);
export const deleteDocumentTemplate = (id) =>
  api.delete(`document-templates/${id}/`);
export const generateFromTemplate = (payload) =>
  api.post("documents/generate-from-template/", payload);

export const getExpenses = (params = {}) => api.get("expenses/", { params });
export const getExpense = (id) => api.get(`expenses/${id}/`);
export const createExpense = (data) => api.post("expenses/", data);
export const updateExpense = (id, data) => api.patch(`expenses/${id}/`, data);
export const deleteExpense = (id) => api.delete(`expenses/${id}/`);

export const getRentLedgerEntries = (params = {}) =>
  api.get("rent-ledger/", { params });
export const getLateFeeRules = () => api.get("accounting/late-fee-rules/");
export const createLateFeeRule = (data) => api.post("accounting/late-fee-rules/", data);
export const updateLateFeeRule = (id, data) =>
  api.patch(`accounting/late-fee-rules/${id}/`, data);
export const deleteLateFeeRule = (id) => api.delete(`accounting/late-fee-rules/${id}/`);

export const generateAccountingCharges = (payload = {}) =>
  api.post("accounting/generate-charges/", payload);
export const bulkApplyLateFees = (payload) =>
  api.post("accounting/bulk-late-fees/", payload);
export const getAccountingDashboard = (params = {}) =>
  api.get("accounting/dashboard/", { params });
export const getAccountingPnL = (params = {}) =>
  api.get("accounting/pnl/", { params });
export const getAccountingCashflow = (params = {}) =>
  api.get("accounting/cashflow/", { params });
export const getAccountingRentRoll = (params = {}) =>
  api.get("accounting/rent-roll/", { params });
export const getAccountingTaxReport = (params = {}) =>
  api.get("accounting/tax-report/", { params });
export const getAccountingCategories = (params = {}) =>
  api.get("accounting/categories/", { params });
export const getAccountingCategoryTree = (params = {}) =>
  api.get("accounting/categories/", { params: { ...params, tree: true } });
export const getAccountingCategoryLedger = (categoryId, params = {}) =>
  api.get(`accounting/categories/${categoryId}/ledger/`, { params });
export const createAccountingCategory = (data) =>
  api.post("accounting/categories/", data);
export const updateAccountingCategory = (id, data) =>
  api.patch(`accounting/categories/${id}/`, data);
export const deleteAccountingCategory = (id) =>
  api.delete(`accounting/categories/${id}/`);
export const getReconciliations = () => api.get("accounting/reconciliations/");
export const createReconciliation = (data) =>
  api.post("accounting/reconciliations/", data);
export const getReconciliation = (id) =>
  api.get(`accounting/reconciliations/${id}/`);
export const completeReconciliation = (id) =>
  api.post(`accounting/reconciliations/${id}/complete/`);
export const closeReconciliation = (id) =>
  api.post(`accounting/reconciliations/${id}/close/`);
export const autoMatchReconciliation = (id) =>
  api.post(`accounting/reconciliations/${id}/auto-match/`);
export const addReconciliationMatch = (id, payload) =>
  api.post(`accounting/reconciliations/${id}/add-match/`, payload);
export const removeReconciliationMatch = (id, payload) =>
  api.post(`accounting/reconciliations/${id}/remove-match/`, payload);
export const excludeReconciliationItem = (id, payload) =>
  api.post(`accounting/reconciliations/${id}/exclude/`, payload);
export const getBankReconciliations = () => api.get("banking/reconciliations/");
export const createBankReconciliation = (data) => api.post("banking/reconciliations/", data);
export const getBankReconciliation = (id) => api.get(`banking/reconciliations/${id}/`);
export const finishReconciliation = (id) => api.post(`banking/reconciliations/${id}/finish/`);
export const matchBankReconciliation = (id, payload) =>
  api.post(`banking/reconciliations/${id}/match/`, payload);
export const unmatchBankReconciliation = (id, payload) =>
  api.post(`banking/reconciliations/${id}/unmatch/`, payload);
export const autoMatchBankReconciliation = (id) =>
  api.post(`banking/reconciliations/${id}/auto-match/`);
export const getTransactions = (params = {}) =>
  api.get("accounting/transactions/", { params });
export const createTransaction = (data) => api.post("accounting/transactions/", data);
export const updateTransaction = (id, data) => api.patch(`accounting/transactions/${id}/`, data);
export const deleteTransaction = (id) => api.delete(`accounting/transactions/${id}/`);

export const getJournalEntries = (params = {}) =>
  api.get("accounting/journal-entries/", { params });
export const createJournalEntry = (data) =>
  api.post("accounting/journal-entries/", data);
export const getJournalEntry = (id) =>
  api.get(`accounting/journal-entries/${id}/`);
export const postJournalEntry = (id) =>
  api.post(`accounting/journal-entries/${id}/post/`);
export const reverseJournalEntry = (id) =>
  api.post(`accounting/journal-entries/${id}/reverse/`);
export const voidJournalEntry = (id) =>
  api.post(`accounting/journal-entries/${id}/void/`);
export const recordIncome = (payload) =>
  api.post("accounting/record-income/", payload);
export const recordExpense = (payload) =>
  api.post("accounting/record-expense/", payload);
export const recordTransfer = (payload) =>
  api.post("accounting/record-transfer/", payload);
export const recordDistribution = (payload) =>
  api.post("accounting/record-distribution/", payload);
export const getJournalEntryTemplates = (params = {}) =>
  api.get("accounting/je-templates/", { params });
export const createJournalEntryTemplate = (payload) =>
  api.post("accounting/je-templates/", payload);
export const deleteJournalEntryTemplate = (id) =>
  api.delete(`accounting/je-templates/${id}/`);
export const getTransactionImports = () => api.get("accounting/imports/");
export const createTransactionImport = (formData) =>
  api.post("accounting/imports/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
export const getTransactionImport = (id) => api.get(`accounting/imports/${id}/`);
export const confirmImportMapping = (id, mapping) =>
  api.post(`accounting/imports/${id}/confirm-mapping/`, mapping);
export const bookImport = (id) => api.post(`accounting/imports/${id}/book/`);
export const getImportedTransactions = (importId) =>
  api.get(`accounting/imported-transactions/?import_id=${importId}`);
export const updateImportedTransaction = (id, payload) =>
  api.patch(`accounting/imported-transactions/${id}/`, payload);
export const bulkApproveTransactions = (payload) =>
  api.post("accounting/imported-transactions/bulk-approve/", payload);
export const getClassificationRules = () => api.get("accounting/classification-rules/");
export const createClassificationRule = (payload) =>
  api.post("accounting/classification-rules/", payload);
export const updateClassificationRule = (id, payload) =>
  api.patch(`accounting/classification-rules/${id}/`, payload);
export const deleteClassificationRule = (id) =>
  api.delete(`accounting/classification-rules/${id}/`);
export const createRuleFromTransaction = (payload) =>
  api.post("accounting/classification-rules/create-from-transaction/", payload);
export const testClassificationRule = (payload) =>
  api.post("accounting/classification-rules/test/", payload);

export const getBankAccounts = (params = {}) => api.get("banking/accounts/", { params });
export const createBankAccount = (payload) => api.post("banking/accounts/", payload);
export const updateBankAccount = (id, payload) => api.patch(`banking/accounts/${id}/`, payload);
export const deleteBankAccount = (id) => api.delete(`banking/accounts/${id}/`);
export const syncBankAccount = (id) => api.post(`banking/accounts/${id}/sync/`);
export const createPlaidLinkToken = () => api.post("banking/plaid/create-link-token/");
export const exchangePlaidToken = (publicToken, institutionName = "") =>
  api.post("banking/plaid/exchange-token/", {
    public_token: publicToken,
    institution_name: institutionName,
  });

export const getBankingTransactions = (params = {}) =>
  api.get("banking/transactions/", { params });
export const createBankingTransaction = (payload) =>
  api.post("banking/transactions/", payload);
export const updateBankingTransaction = (id, payload) =>
  api.patch(`banking/transactions/${id}/`, payload);
export const categorizeBankingTransaction = (id, payload) =>
  api.post(`banking/transactions/${id}/categorize/`, payload);
export const excludeBankingTransaction = (id) =>
  api.post(`banking/transactions/${id}/exclude/`);
export const bulkCategorizeBankingTransactions = (payload) =>
  api.post("banking/transactions/bulk-categorize/", payload);

export const importBankingCSV = (formData) =>
  api.post("banking/import-csv/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

export const previewCSVImport = (file, importType) => {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("import_type", importType);
  return api.post("import/preview/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
};

export const confirmCSVImport = (file, importType, columnMapping) => {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("import_type", importType);
  formData.append("column_mapping", JSON.stringify(columnMapping || {}));
  return api.post("import/confirm/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
};

export const getBankingRules = (params = {}) => api.get("banking/rules/", { params });
export const createBankingRule = (payload) => api.post("banking/rules/", payload);
export const updateBankingRule = (id, payload) => api.patch(`banking/rules/${id}/`, payload);
export const deleteBankingRule = (id) => api.delete(`banking/rules/${id}/`);
export const runBankingAutoClassify = () => api.post("banking/auto-classify/");

export const getTrialBalanceReport = (params = {}) =>
  api.get("accounting/reports/trial-balance/", { params });
export const getBalanceSheetReport = (params = {}) =>
  api.get("accounting/reports/balance-sheet/", { params });
export const getGeneralLedgerReport = (params = {}) =>
  api.get("accounting/reports/general-ledger/", { params });
export const downloadPnLPdfReport = (params = {}) =>
  api.get("accounting/reports/pnl/pdf/", { params, responseType: "blob" });
export const downloadTrialBalancePdfReport = (params = {}) =>
  api.get("accounting/reports/trial-balance/pdf/", { params, responseType: "blob" });
export const downloadBalanceSheetPdfReport = (params = {}) =>
  api.get("accounting/reports/balance-sheet/pdf/", { params, responseType: "blob" });
export const downloadGeneralLedgerPdfReport = (params = {}) =>
  api.get("accounting/reports/general-ledger/pdf/", { params, responseType: "blob" });
export const downloadRentRollPdfReport = (params = {}) =>
  api.get("accounting/rent-roll/pdf/", { params, responseType: "blob" });
export const downloadTaxReportPdf = (params = {}) =>
  api.get("accounting/tax-report/pdf/", { params, responseType: "blob" });
export const downloadOwnerStatementsPdfReport = (params = {}) =>
  api.get("owner/statements/pdf/", { params, responseType: "blob" });

export const getAccountingPeriods = (params = {}) =>
  api.get("accounting/periods/", { params });
export const createAccountingPeriod = (data) =>
  api.post("accounting/periods/", data);
export const lockAccountingPeriod = (id) =>
  api.post(`accounting/periods/${id}/lock/`);
export const unlockAccountingPeriod = (id) =>
  api.post(`accounting/periods/${id}/unlock/`);

export const getRecurringTransactions = (params = {}) =>
  api.get("accounting/recurring/", { params });
export const createRecurringTransaction = (data) =>
  api.post("accounting/recurring/", data);
export const updateRecurringTransaction = (id, data) =>
  api.patch(`accounting/recurring/${id}/`, data);
export const deleteRecurringTransaction = (id) =>
  api.delete(`accounting/recurring/${id}/`);
export const runRecurringTransaction = (id) =>
  api.post(`accounting/recurring/${id}/run/`);
export const runAllRecurring = () => api.post("accounting/recurring/run-all/");
export const previewRecurringTransaction = (id) =>
  api.post(`accounting/recurring/${id}/preview/`);
export const getAccountingPnLComparative = (params = {}) =>
  api.get("accounting/reports/pnl-comparative/", { params });
export const getAccounting1099Summary = (params = {}) =>
  api.get("accounting/reports/1099-summary/", { params });
export const getAccountingBudgets = (params = {}) =>
  api.get("accounting/budgets/", { params });
export const createAccountingBudget = (data) =>
  api.post("accounting/budgets/", data);
export const updateAccountingBudget = (id, data) =>
  api.put(`accounting/budgets/${id}/`, data);
export const deleteAccountingBudget = (id) =>
  api.delete(`accounting/budgets/${id}/`);
export const getBudgetVsActualReport = (params = {}) =>
  api.get("accounting/reports/budget-vs-actual/", { params });
export const getAccountingBudgetVsActual = (params = {}) =>
  getBudgetVsActualReport(params);

export const getAccountingOwnerStatements = (params = {}) =>
  api.get("accounting/owner-statements/", { params });
export const generateOwnerStatement = (data) =>
  api.post("accounting/owner-statements/generate/", data);
export const getOwnerDashboard = (params = {}) =>
  api.get("owner/dashboard/", { params });
export const getOwnerProperties = (params = {}) =>
  api.get("owner/properties/", { params });
export const getOwnerFinancials = (params = {}) =>
  api.get("owner/financials/", { params });
export const getOwnerStatements = (params = {}) =>
  api.get("owner/statements/", { params });
export const getOwnerDocuments = (params = {}) =>
  api.get("owner/documents/", { params });

export const getPayments = () => api.get("payments/");
export const getPayment = (id) => api.get(`payments/${id}/`);
export const createPayment = (data) => api.post("payments/", data);
export const updatePayment = (id, data) => api.put(`payments/${id}/`, data);
export const deletePayment = (id) => api.delete(`payments/${id}/`);
export const createPaymentIntent = (leaseId, paymentMethodType = "card") =>
  api.post("payments/create-intent/", {
    lease_id: leaseId,
    payment_method_type: paymentMethodType || "card",
  });
export const confirmStripePayment = (data) =>
  api.post("payments/confirm/", data);
export const getPaymentHistory = () => api.get("payments/history/");
export const getMyLease = () => api.get("my-lease/");
export const getMyPayments = (params = {}) => api.get("my-payments/", { params });
export const downloadPaymentReceipt = (id) =>
  api.get(`my-payments/${id}/receipt/`, { responseType: "blob" });
export const verifyEmail = (token) => api.get(`verify-email/${token}/`);
export const resendVerification = (email) => api.post("resend-verification/", { email });
export const requestPasswordReset = (email) => api.post("password-reset/", { email });
export const validateResetToken = (uid, token) =>
  api.post("password-reset/validate/", { uid, token });
export const confirmPasswordReset = (uid, token, new_password) =>
  api.post("password-reset/confirm/", { uid, token, new_password });
export const stripeConnectCreate = () => api.post("stripe/connect/create-account/");
export const stripeConnectStatus = () => api.get("stripe/connect/status/");
export const stripeConnectLoginLink = () => api.post("stripe/connect/create-login-link/");
export const stripeCustomerSetupIntent = () => api.post("stripe/customer/setup-intent/");
export const stripeCustomerSavePaymentMethod = (data) =>
  api.post("stripe/customer/save-payment-method/", data);
export const stripeCustomerPaymentMethod = () => api.get("stripe/customer/payment-method/");
export const stripeFeeSettings = () => api.get("stripe/fee-settings/");
export const updateStripeFeeSettings = (data) => api.patch("stripe/fee-settings/", data);
export const updateFeeSettings = (data) => api.patch("stripe/fee-settings/", data);
export const getAutoPayStatus = () => api.get("payments/auto-pay-status/");
export const setupAutoPay = () => api.post("payments/setup-auto-pay/");
export const confirmAutoPay = (data) => api.post("payments/confirm-auto-pay/", data);
export const cancelAutoPay = () => api.post("payments/cancel-auto-pay/");
export const autoPayStatus = getAutoPayStatus;
export const getAutoPaySetupIntent = () => api.post("autopay/setup-intent/");
export const autoPaySetupIntent = getAutoPaySetupIntent;
export const autoPayEnroll = (data) => api.post("autopay/enroll/", data);
export const getAutoPayEnroll = (data) => autoPayEnroll(data);
export const autoPayCancel = () => api.post("autopay/cancel/");
export const getAutoPayCancel = () => autoPayCancel();
export const autoPayUpdate = (data) => api.patch("autopay/update/", data);
export const getAutoPayUpdate = (data) => autoPayUpdate(data);
export const getAutoPayEnrollments = () => api.get("autopay/enrollments/");
export const getAutopayEnrollments = () => api.get("autopay/enrollments/");

export const getVendors = (params = {}) => api.get("vendors/", { params });
export const getVendor = (id) => api.get(`vendors/${id}/`);
export const createVendor = (data) => api.post("vendors/", data);
export const updateVendor = (id, data) => api.patch(`vendors/${id}/`, data);
export const deleteVendor = (id) => api.delete(`vendors/${id}/`);
export const inviteVendor = (payloadOrVendorId) => {
  if (
    typeof payloadOrVendorId === "number" ||
    (typeof payloadOrVendorId === "string" && /^\d+$/.test(payloadOrVendorId))
  ) {
    return api.post(`vendors/${payloadOrVendorId}/invite/`);
  }
  return api.post("vendors/invite/", payloadOrVendorId);
};
export const getVendorInvitations = () => api.get("vendors/invitations/");
export const getVendorBills = (id) => api.get(`vendors/${id}/bills/`);
export const getVendorSummary = () => api.get("vendors/summary/");
export const getVendorInvoices = () => api.get("vendor-invoices/");
export const approveVendorInvoice = (id) => api.post(`vendor-invoices/${id}/approve/`);
export const rejectVendorInvoice = (id, reason) =>
  api.post(`vendor-invoices/${id}/reject/`, { reason });
export const markVendorInvoicePaid = (id) => api.post(`vendor-invoices/${id}/mark-paid/`);
export const getMyInvoices = () => api.get("vendor-portal/invoices/");
export const submitInvoice = (data) => api.post("vendor-portal/invoices/", data);

export const getBills = (params) => api.get("bills/", { params });
export const getBill = (id) => api.get(`bills/${id}/`);
export const createBill = (data) => api.post("bills/", data);
export const updateBill = (id, data) => api.patch(`bills/${id}/`, data);
export const deleteBill = (id) => api.delete(`bills/${id}/`);
export const approveBill = (id) => api.post(`bills/${id}/approve/`);
export const payBill = (id, data) => api.post(`bills/${id}/pay/`, data);
export const cancelBill = (id, data) => api.post(`bills/${id}/cancel/`, data);
export const getBillSummary = () => api.get("bills/summary/");
export const getBillAging = () => api.get("bills/aging/");

export const getBillPayments = (params) => api.get("bill-payments/", { params });

export const generateLeaseDocument = (id, payload = {}) => api.post(`leases/${id}/generate-document/`, payload);
export const sendLeaseForSigning = (id) => api.post(`leases/${id}/send-for-signing/`);
export const landlordSignLease = (id, payload) =>
  api.post(`leases/${id}/landlord-sign/`, payload);
export const seedDefaultTemplates = () => api.post("templates/seed-defaults/");
export const createLeaseFromApplication = (id) =>
  api.post(`applications/${id}/create-lease/`);
export const getLeaseSigningDetails = (token) => api.get(`lease/sign/${token}/`);
export const submitLeaseSigning = (token, payload) => api.post(`lease/sign/${token}/`, payload);

export const getMaintenanceRequests = () => api.get("maintenance-requests/");
export const getMaintenanceRequest = (id) => api.get(`maintenance-requests/${id}/`);
export const createMaintenanceRequest = (data) =>
  api.post("maintenance-requests/", data);
export const completeMaintenanceRequest = (id) =>
  api.post(`maintenance-requests/${id}/complete/`);
export const updateMaintenanceRequest = (id, data) =>
  api.put(`maintenance-requests/${id}/`, data);
export const patchMaintenanceRequest = (id, data) =>
  api.patch(`maintenance-requests/${id}/`, data);
export const deleteMaintenanceRequest = (id) =>
  api.delete(`maintenance-requests/${id}/`);
export const bulkUpdateMaintenance = (payload) =>
  api.post("maintenance-requests/bulk-update/", payload);
export const assignMaintenanceVendor = (id, data) =>
  api.post(`maintenance-requests/${id}/assign/`, data);
export const getMyMaintenance = (params = {}) => api.get("my-maintenance/", { params });
export const getMyMaintenanceDetail = (id) => api.get(`my-maintenance/${id}/`);
export const submitMaintenance = (data) => api.post("my-maintenance/", data);
export const addMaintenanceComment = (id, comment) =>
  api.post(`my-maintenance/${id}/comment/`, { comment });

export const getWorkOrderSchedule = (params = {}) => api.get("work-orders/", { params });
export const getWorkOrders = (params = {}, options = {}) =>
  api.get("work-orders/", { params, ...options });
export const getWorkOrder = (id) => api.get(`work-orders/${id}/`);
export const createWorkOrder = (data) => api.post("work-orders/", data);
export const updateWorkOrder = (id, data) => api.patch(`work-orders/${id}/`, data);
export const deleteWorkOrder = (id) => api.delete(`work-orders/${id}/`);
export const completeMaintenanceWorkOrder = (id, data = {}) =>
  api.post(`work-orders/${id}/complete/`, data);
export const addWorkOrderNote = (id, data) => api.post(`work-orders/${id}/add_note/`, data);
export const getWorkOrderSummary = () => api.get("work-orders/summary/");
export const mapLeadTourToScheduleItem = (rawLead) => {
  if (!rawLead || !rawLead.id) return null;
  const tourDate = rawLead.tour_date;
  if (!tourDate) return null;
  const contactName = `${rawLead.first_name || ""} ${rawLead.last_name || ""}`.trim();
  const assigneeFromLead =
    rawLead.assigned_to_name ||
    rawLead.assigned_to ||
    `${rawLead.assigned_to_first_name || ""} ${rawLead.assigned_to_last_name || ""}`.trim();
  const propertyId =
    rawLead.property_id != null ? Number(rawLead.property_id) : Number(rawLead.property?.id || 0) || null;

  return {
    id: `tour:${rawLead.id}`,
    kind: "tour",
    source_id: Number(rawLead.id),
    title: `Tour - ${contactName || "Prospective Tenant"}`,
    start_at: tourDate,
    end_at: null,
    status: rawLead.stage || rawLead.status || null,
    priority: rawLead.priority || null,
    property_id: propertyId,
    property_name: rawLead.property_name || rawLead.property?.name || null,
    assignee_name: assigneeFromLead || "",
    vendor_name: null,
    notes: rawLead.tour_notes || rawLead.notes || "",
    contact_name: contactName || null,
    unit: rawLead.unit?.unit_number || rawLead.unit_number || null,
    action_urls: {
      detail: `/api/leads/${rawLead.id}/`,
      update: `/api/leads/${rawLead.id}/schedule_tour/`,
      complete: `/api/leads/${rawLead.id}/complete_tour/`,
    },
  };
};

export const mapWorkOrderToScheduleItem = (rawWorkOrder) => {
  if (!rawWorkOrder || !rawWorkOrder.id) return null;
  const scheduledDate = rawWorkOrder.scheduled_date;
  if (!scheduledDate) return null;
  const assigneeFromOrder =
    rawWorkOrder.assigned_to_name ||
    `${rawWorkOrder.assigned_to_first_name || ""} ${rawWorkOrder.assigned_to_last_name || ""}`.trim();
  const propertyId =
    rawWorkOrder.property_id != null
      ? Number(rawWorkOrder.property_id)
      : Number(rawWorkOrder.property?.id || 0) || null;

  return {
    id: `work_order:${rawWorkOrder.id}`,
    kind: "work_order",
    source_id: Number(rawWorkOrder.id),
    title: rawWorkOrder.title || `Work Order #${rawWorkOrder.id}`,
    start_at: scheduledDate,
    end_at: rawWorkOrder.scheduled_end || rawWorkOrder.end_at || null,
    status: rawWorkOrder.status || null,
    priority: rawWorkOrder.priority || null,
    property_id: propertyId,
    property_name: rawWorkOrder.property_name || rawWorkOrder.property?.name || null,
    assignee_name: assigneeFromOrder || "",
    vendor_name: rawWorkOrder.vendor_name || rawWorkOrder.vendor?.name || null,
    notes: rawWorkOrder.description || rawWorkOrder.notes || "",
    contact_name: rawWorkOrder.contact_name || null,
    unit: rawWorkOrder.unit?.unit_number || rawWorkOrder.unit_number || null,
    action_urls: {
      detail: `/api/work-orders/${rawWorkOrder.id}/`,
      update: `/api/work-orders/${rawWorkOrder.id}/`,
      complete: `/api/work-orders/${rawWorkOrder.id}/complete/`,
    },
  };
};

export const mapMaintenanceRequestToScheduleItem = (rawRequest) => {
  if (!rawRequest || !rawRequest.id) return null;
  const scheduledDate = rawRequest.scheduled_date;
  if (!scheduledDate) return null;

  const propertyObj = rawRequest.unit?.property;
  const tenant = rawRequest.tenant || {};
  const contactName =
    `${tenant.first_name || ""} ${tenant.last_name || ""}`.trim() ||
    rawRequest.contact_name ||
    null;
  const assigneeFromRequest =
    rawRequest.assigned_vendor_name ||
    rawRequest.assigned_vendor?.name ||
    `${rawRequest.assigned_vendor_first_name || ""} ${rawRequest.assigned_vendor_last_name || ""}`.trim();

  const propertyId =
    rawRequest.unit?.property_id != null
      ? Number(rawRequest.unit.property_id)
      : rawRequest.property_id != null
      ? Number(rawRequest.property_id)
      : Number(propertyObj?.id || 0) || null;

  return {
    id: `maintenance_request:${rawRequest.id}`,
    kind: "maintenance_request",
    source_id: Number(rawRequest.id),
    title: rawRequest.title || `Maintenance Request #${rawRequest.id}`,
    start_at: scheduledDate,
    end_at: null,
    status: rawRequest.status || null,
    priority: rawRequest.priority || null,
    property_id: propertyId,
    property_name: rawRequest.property_name || propertyObj?.name || null,
    assignee_name: assigneeFromRequest || "",
    vendor_name: rawRequest.assigned_vendor?.name || rawRequest.assigned_vendor_name || null,
    notes: rawRequest.description || rawRequest.notes || "",
    contact_name: contactName || null,
    unit: rawRequest.unit?.unit_number || rawRequest.unit_number || null,
    action_urls: {
      detail: `/api/maintenance-requests/${rawRequest.id}/`,
      update: `/api/maintenance-requests/${rawRequest.id}/`,
      complete: `/api/maintenance-requests/${rawRequest.id}/complete/`,
    },
  };
};

const _splitCSVParam = (raw) => {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .flatMap((entry) =>
        `${entry}`
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      )
      .map((value) => `${value}`);
  }
  return `${raw}`
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
};

const _normalizeDate = (value) => {
  if (!value) return null;
  const asDate = value instanceof Date ? value : new Date(value);
  return Number.isNaN(asDate.getTime()) ? null : asDate;
};

const _formatDateForFilter = (value) => {
  const date = _normalizeDate(value);
  if (!date) return "";
  const pad = (entry) => `${Math.abs(entry)}`.padStart(2, "0");
  const offsetMinutes = date.getTimezoneOffset();
  const sign = offsetMinutes <= 0 ? "+" : "-";
  const absoluteOffset = Math.abs(offsetMinutes);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}:${pad(date.getSeconds())}${sign}${pad(Math.floor(absoluteOffset / 60))}:${pad(absoluteOffset % 60)}`;
};

const _inDateWindow = (value, start, end) => {
  const date = _normalizeDate(value);
  if (!date) return false;
  if (start && date < start) return false;
  if (end && date > end) return false;
  return true;
};

const _containsSearchTerm = (value, searchTerms) => {
  if (!searchTerms.length) return true;
  const haystack = `${value || ""}`.toLowerCase();
  return searchTerms.every((term) => haystack.includes(term));
};

const _matchFilterValue = (value, selectedValues, allowEmpty = false) => {
  if (!selectedValues.length) return true;
  if (!value && allowEmpty) return selectedValues.includes("unassigned");
  if (!value) return false;
  return selectedValues.includes(`${value}`);
};

export const getScheduleItems = async ({
  start,
  end,
  types = ["tour", "work_order", "maintenance_request"],
  status = [],
  priority = [],
  property_id = [],
  search = "",
  page = 1,
  page_size = 200,
} = {}) => {
  const payload = {
    start: _formatDateForFilter(start),
    end: _formatDateForFilter(end),
    types: _splitCSVParam(types).join(","),
    status: _splitCSVParam(status).join(","),
    priority: _splitCSVParam(priority).join(","),
    property_id: _splitCSVParam(property_id).join(","),
    search: search || "",
    page,
    page_size,
  };

  if (!payload.start) delete payload.start;
  if (!payload.end) delete payload.end;
  if (!payload.types) delete payload.types;
  if (!payload.status) delete payload.status;
  if (!payload.priority) delete payload.priority;
  if (!payload.property_id) delete payload.property_id;
  if (!payload.search) delete payload.search;

  try {
    const response = await api.get("schedule/items/", { params: payload });
    const resultData = response?.data || {};
    return {
      count: resultData.count || 0,
      results: Array.isArray(resultData.results) ? resultData.results : extractList(resultData),
      next: resultData.next || null,
      previous: resultData.previous || null,
      page: resultData.page || page,
      page_size: resultData.page_size || page_size,
      raw: resultData,
    };
  } catch (error) {
    const statusCode = error?.response?.status;
    if (statusCode === 404 || statusCode === 410) {
      const startDate = _normalizeDate(start);
      const endDate = _normalizeDate(end);
      const normalizedTypes = _splitCSVParam(types);
      const normalizedStatus = _splitCSVParam(status).map((value) => value.toLowerCase());
      const normalizedPriority = _splitCSVParam(priority).map((value) => value.toLowerCase());
      const normalizedProperties = _splitCSVParam(property_id)
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value) && value > 0);
      const normalizedTerms = `${search || ""}`
        .toLowerCase()
        .split(" ")
        .map((term) => term.trim())
        .filter(Boolean);

      const [leadsResponse, workOrdersResponse, maintenanceResponse] = await Promise.all([
        normalizedTypes.includes("tour") ? getLeads({ page_size: 400 }) : Promise.resolve({ data: [] }),
        normalizedTypes.includes("work_order")
          ? getWorkOrders({ page_size: 400 })
          : Promise.resolve({ data: [] }),
        normalizedTypes.includes("maintenance_request")
          ? getMaintenanceRequests()
          : Promise.resolve({ data: [] }),
      ]);

      const leads = normalizedTypes.includes("tour") ? extractList(leadsResponse).filter(Boolean) : [];
      const workOrders = normalizedTypes.includes("work_order")
        ? extractList(workOrdersResponse).filter(Boolean)
        : [];
      const maintenanceRequests = normalizedTypes.includes("maintenance_request")
        ? extractList(maintenanceResponse).filter(Boolean)
        : [];

      const candidates = [];
      if (normalizedTypes.includes("tour")) {
        leads.forEach((lead) => {
          const mapped = mapLeadTourToScheduleItem(lead);
          if (mapped) {
            candidates.push(mapped);
          }
        });
      }
      if (normalizedTypes.includes("work_order")) {
        workOrders.forEach((workOrder) => {
          const mapped = mapWorkOrderToScheduleItem(workOrder);
          if (mapped) {
            candidates.push(mapped);
          }
        });
      }
      if (normalizedTypes.includes("maintenance_request")) {
        maintenanceRequests.forEach((requestItem) => {
          const mapped = mapMaintenanceRequestToScheduleItem(requestItem);
          if (mapped) {
            candidates.push(mapped);
          }
        });
      }

      const fallbackItems = candidates.filter((item) => {
        const statusMatch = _matchFilterValue(
          String(item.status || "").toLowerCase(),
          normalizedStatus.length ? normalizedStatus : [],
        );
        const priorityMatch = _matchFilterValue(
          String(item.priority || "").toLowerCase(),
          normalizedPriority.length ? normalizedPriority : [],
        );
        const propertyMatch = _matchFilterValue(
          `${item.property_id || ""}`,
          normalizedProperties.map((value) => `${value}`),
          true,
        );
        const searchMatch =
          _containsSearchTerm(`${item.title || ""} ${item.notes || ""} ${item.contact_name || ""} ${item.property_name || ""}`, normalizedTerms);
        const inWindow = _inDateWindow(item.start_at, startDate, endDate);
        return inWindow && statusMatch && priorityMatch && propertyMatch && searchMatch;
      });

      const results = fallbackItems.sort(
        (left, right) => `${left.start_at || ""}`.localeCompare(`${right.start_at || ""}`),
      );

      return {
        count: results.length,
        results,
        next: null,
        previous: null,
        page,
        page_size,
      };
    }
    throw error;
  }
};

export const getPricebookCategories = () => api.get("fs/pricebook/categories/");
export const createPricebookCategory = (data) => api.post("fs/pricebook/categories/", data);
export const updatePricebookCategory = (id, data) => api.patch(`fs/pricebook/categories/${id}/`, data);
export const deletePricebookCategory = (id) => api.delete(`fs/pricebook/categories/${id}/`);
export const getPricebookItems = () => api.get("fs/pricebook/items/");
export const createPricebookItem = (data) => api.post("fs/pricebook/items/", data);
export const updatePricebookItem = (id, data) => api.patch(`fs/pricebook/items/${id}/`, data);
export const deletePricebookItem = (id) => api.delete(`fs/pricebook/items/${id}/`);

export const getVendorPortalWorkOrders = () => api.get("vendor-portal/work-orders/");
export const getVendorPortalWorkOrder = (id) => api.get(`vendor-portal/work-orders/${id}/`);
export const vendorAcceptWorkOrder = (id) => api.post(`vendor-portal/work-orders/${id}/accept/`);
export const vendorStartWork = (id) => api.post(`vendor-portal/work-orders/${id}/start_work/`);
export const vendorCompleteWork = (id, data) => api.post(`vendor-portal/work-orders/${id}/complete/`, data);
export const vendorRejectWorkOrder = (id, data) => api.post(`vendor-portal/work-orders/${id}/reject/`, data);
export const updateVendorPortalWorkOrder = (id, data) => api.patch(`vendor-portal/work-orders/${id}/`, data);
export const vendorAddNote = (id, data) => api.post(`vendor-portal/work-orders/${id}/add_note/`, data);
export const vendorSubmitInvoice = (id, data) => api.post(`vendor-portal/work-orders/${id}/submit_invoice/`, data);
export const getVendorPortalProfile = () => api.get("vendor-portal/profile/");
export const updateVendorPortalProfile = (data) => api.patch("vendor-portal/profile/", data);
export const getVendorPortalDashboard = () => api.get("vendor-portal/dashboard/");

export const vendorRegister = (token, data) => api.post(`vendor-portal/register/${token}/`, data);

export const getListings = (params = {}) => api.get("listings/", { params });
export const getListingBySlug = (slug) => api.get(`listings/${slug}/`);
export const submitListingApplication = (slug, data) =>
  api.post(`listings/${slug}/apply/`, data);
export const uploadListingPhoto = (unitId, file, caption = "") => {
  const formData = new FormData();
  formData.append("unit", unitId);
  formData.append("image", file);
  if (caption) formData.append("caption", caption);
  return api.post("listing-photos/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
};
export const getListingPhotos = (unitId) => api.get(`listing-photos/?unit=${unitId}`);
export const deleteListingPhoto = (photoId) => api.delete(`listing-photos/${photoId}/`);

export const getPropertyPhotos = (propertyId) => api.get(`property-photos/?property=${propertyId}`);
export const uploadPropertyPhoto = (propertyId, file, caption = "", isPrimary = false) => {
  const formData = new FormData();
  formData.append("property", propertyId);
  formData.append("image", file);
  if (caption) formData.append("caption", caption);
  if (isPrimary) formData.append("is_primary", "true");
  return api.post("property-photos/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
};
export const deletePropertyPhoto = (photoId) => api.delete(`property-photos/${photoId}/`);

export const getBlogPosts = (params) => api.get("blog/", { params });
export const getBlogPost = (slug) => api.get(`blog/${slug}/`);

export const getApplications = (params = {}) => api.get("applications/", { params });
export const getApplication = (id) => api.get(`applications/${id}/`);
export const updateApplication = (id, data) => api.patch(`applications/${id}/`, data);
export const approveApplication = (id, data = {}) => api.post(`applications/${id}/approve/`, data);
export const denyApplication = (id, data = {}) => api.post(`applications/${id}/deny/`, data);
export const runApplicationScreening = (id) => api.post(`applications/${id}/run-screening/`);

export const getMe = () => api.get("me/");
export const getOrganization = () => api.get("organization/");
export const updateOrganization = (data) => api.patch("organization/", data);
export const getPlans = () => api.get("plans/");
export const createCheckoutSession = (data) => api.post("billing/checkout/", data);
export const createCustomerPortal = () => api.post("billing/portal/");
export const getAIUsageSummary = () => api.get("ai-usage/summary/");
export const inviteMember = (email, role) =>
  api.post("organization/invite/", { email, role });
export const getOrgMembers = () => api.get("organization/members/");
export const removeOrgMember = (userId) =>
  api.delete(`organization/members/${userId}/`);
export const updateMemberRole = (userId, data) =>
  api.patch(`organization/members/${userId}/`, data);
export const getOrgInvitations = () => api.get("organization/invitations/");

export const getNotifications = () => api.get("notifications/");
export const markNotificationRead = (id) =>
  api.patch(`notifications/${id}/`, { is_read: true });
export const markAllNotificationsRead = () =>
  api.patch("notifications/mark-all-read/");
export const deleteNotification = (id) => api.delete(`notifications/${id}/`);
export const getUnreadNotificationsCount = () =>
  api.get("notifications/unread-count/");

export const getInboxMessages = () => api.get("messages/");
export const getSentMessages = () => api.get("messages/sent/");
export const getMessageRecipients = () => api.get("messages/users/");
export const getOrganizationUsers = () => api.get("organization/users/");
export const sendMessage = (data) => api.post("messages/", data);
export const markMessageRead = (id) => api.patch(`messages/${id}/mark-read/`);
export const replyMessage = (id, data) => api.post(`messages/${id}/reply/`, data);

export default api;


