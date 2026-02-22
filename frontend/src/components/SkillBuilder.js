import { useEffect, useState } from "react";
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Step,
  StepLabel,
  Stepper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CloseIcon from "@mui/icons-material/Close";
import DeleteIcon from "@mui/icons-material/Delete";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import DescriptionIcon from "@mui/icons-material/Description";
import TuneIcon from "@mui/icons-material/Tune";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import AssignmentIcon from "@mui/icons-material/Assignment";
import { getSkillVariables } from "../services/api";

const SKILL_DEFAULTS = {
  name: "",
  description: "",
  icon_color: "#7C5CFC",
  channels: [],
  trigger_type: "scan",
  trigger_conditions: {
    match: "all",
    rules: [],
  },
  trigger_schedule: "",
  prompt_template: "",
  suggested_actions: [],
  default_priority: "medium",
  output_chips: [],
  recommendation_template: "",
};

const CHANNEL_OPTIONS = [
  "collections",
  "leasing",
  "maintenance",
  "bookkeeping",
  "compliance",
  "marketing",
];

const TRIGGER_ENTITY_OPTIONS = [
  "lease",
  "tenant",
  "property",
  "unit",
  "payment",
  "maintenance_request",
];

const TRIGGER_OPERATOR_OPTIONS = [
  "equals",
  "not_equals",
  "greater_than",
  "less_than",
  "within_days",
  "contains",
  "is_empty",
  "is_not_empty",
];

const ACTION_TYPES = ["api", "message", "navigate", "dismiss"];

const API_METHODS = ["GET", "POST", "PATCH", "DELETE"];

const CONDITION_DEFAULT = {
  entity: "",
  field: "",
  operator: "equals",
  value: "",
};

const ACTION_DEFAULT = {
  label: "",
  type: "dismiss",
  method: "POST",
  endpoint: "",
  payload: "",
  template: "",
  route: "",
  is_primary: false,
};

const clone = (obj) => JSON.parse(JSON.stringify(obj));

const normalizeChannels = (value) => (Array.isArray(value) ? value : []);

const normalizeRules = (value) => (Array.isArray(value) ? value : []);

const normalizeActions = (value) => (Array.isArray(value) ? value : []);

const normalizeOutputChips = (value) =>
  Array.isArray(value) ? value : [];

const normalizeVariables = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value;
};

const parseOutputChipText = (value) =>
  value
    .split(",")
    .map((chip) => chip.trim())
    .filter(Boolean);

const getVariableFields = (fields) => {
  if (!fields) {
    return [];
  }

  if (Array.isArray(fields)) {
    return fields.filter((field) => typeof field === "string" && field.trim());
  }

  if (typeof fields === "object") {
    return Object.keys(fields).filter((field) => typeof field === "string" && field.trim());
  }

  return [];
};

const CONFIG_SECTIONS = [
  { key: "basics", label: "Basics", Icon: SmartToyIcon },
  { key: "trigger", label: "Triggers", Icon: TuneIcon },
  { key: "prompt", label: "Prompt", Icon: DescriptionIcon },
  { key: "actions", label: "Actions", Icon: PlayArrowIcon },
  { key: "output", label: "Output", Icon: AssignmentIcon },
];

const ConfigSectionHeader = ({ icon: Icon, label }) => (
  <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
    <Icon sx={{ fontSize: 16, color: "text.disabled" }} />
    <Typography sx={{ fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "text.disabled" }}>
      {label}
    </Typography>
    <Box sx={{ flex: 1, height: "1px", bgcolor: "divider", ml: 0.5 }} />
  </Box>
);

export default function SkillBuilder({
  open,
  onClose,
  onSave,
  skill,
  saving,
}) {
  const [form, setForm] = useState(clone(SKILL_DEFAULTS));
  const [variables, setVariables] = useState({});
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const loadVariables = async () => {
      try {
        const response = await getSkillVariables();
        setVariables(normalizeVariables(response?.data));
      } catch (error) {
        console.error("Failed to load skill variables", error);
        setVariables({});
      }
    };

    loadVariables();
  }, []);

  useEffect(() => {
    if (skill) {
      setForm({
        name: skill?.name || "",
        description: skill?.description || "",
        icon_color: skill?.icon_color || "#7C5CFC",
        channels: normalizeChannels(skill?.channels),
        trigger_type: skill?.trigger_type || "scan",
        trigger_conditions: {
          match: skill?.trigger_conditions?.match || "all",
          rules: normalizeRules(skill?.trigger_conditions?.rules).map((rule) => ({
            ...CONDITION_DEFAULT,
            ...rule,
          })),
        },
        trigger_schedule: skill?.trigger_schedule || "",
        prompt_template: skill?.prompt_template || "",
        suggested_actions: normalizeActions(skill?.suggested_actions).map((action) => ({
          ...clone(ACTION_DEFAULT),
          ...action,
        })),
        default_priority: skill?.default_priority || "medium",
        output_chips: normalizeOutputChips(skill?.output_chips),
        recommendation_template: skill?.recommendation_template || "",
      });
      return;
    }

    setForm(clone(SKILL_DEFAULTS));
  }, [skill]);

  useEffect(() => {
    if (open) {
      setActiveStep(0);
    }
  }, [open, skill]);

  const handleFieldChange = (key, value) => {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const updateCondition = (index, key, value) => {
    setForm((previous) => {
      const rules = [...previous.trigger_conditions.rules];
      rules[index] = {
        ...rules[index],
        [key]: value,
      };
      return {
        ...previous,
        trigger_conditions: {
          ...previous.trigger_conditions,
          rules,
        },
      };
    });
  };

  const addCondition = () => {
    setForm((previous) => ({
      ...previous,
      trigger_conditions: {
        ...previous.trigger_conditions,
        rules: [...(previous.trigger_conditions.rules || []), clone(CONDITION_DEFAULT)],
      },
    }));
  };

  const removeCondition = (index) => {
    setForm((previous) => ({
      ...previous,
      trigger_conditions: {
        ...previous.trigger_conditions,
        rules: previous.trigger_conditions.rules.filter((_, i) => i !== index),
      },
    }));
  };

  const addAction = () => {
    setForm((previous) => ({
      ...previous,
      suggested_actions: [...previous.suggested_actions, clone(ACTION_DEFAULT)],
    }));
  };

  const removeAction = (index) => {
    setForm((previous) => ({
      ...previous,
      suggested_actions: previous.suggested_actions.filter((_, i) => i !== index),
    }));
  };

  const updateAction = (index, key, value) => {
    setForm((previous) => {
      const suggestedActions = [...previous.suggested_actions];
      const next = {
        ...suggestedActions[index],
        [key]: value,
      };
      suggestedActions[index] = next;
      return {
        ...previous,
        suggested_actions: suggestedActions,
      };
    });
  };

  const toggleActionPrimary = (index, isPrimary) => {
    updateAction(index, "is_primary", isPrimary);
  };

  const setTriggerType = (value) => {
    setForm((previous) => ({
      ...previous,
      trigger_type: value,
      trigger_schedule: value === "schedule" ? previous.trigger_schedule : "",
    }));
  };

  const insertVariable = (entity, field) => {
    const tag = `{{${entity}.${field}}}`;
    setForm((previous) => {
      const current = previous.prompt_template || "";
      const prefix = current && !/\s$/.test(current) ? " " : "";
      return {
        ...previous,
        prompt_template: `${current}${prefix}${tag}`,
      };
    });
  };

  const handleOutputChipInput = (value) => {
    setForm((previous) => ({
      ...previous,
      output_chips: parseOutputChipText(value),
    }));
  };

  const canContinue = () => {
    if (activeStep === 0) {
      return Boolean(form.name?.trim());
    }
    return true;
  };

  const goToNextStep = () => {
    if (!canContinue()) {
      return;
    }
    setActiveStep((previous) => Math.min(previous + 1, CONFIG_SECTIONS.length - 1));
  };

  const goToPreviousStep = () => {
    setActiveStep((previous) => Math.max(previous - 1, 0));
  };

  const onSaveClick = () => {
    onSave(form);
  };

  const renderCurrentSection = () => {
    const section = CONFIG_SECTIONS[activeStep];
    if (!section) {
      return null;
    }

    if (section.key === "basics") {
      return (
        <Stack spacing={2}>
          <ConfigSectionHeader icon={section.Icon} label={section.label} />
          <TextField
            fullWidth
            required
            label="Name"
            value={form.name}
            onChange={(event) => handleFieldChange("name", event.target.value)}
          />
          <TextField
            fullWidth
            label="Description"
            value={form.description}
            onChange={(event) => handleFieldChange("description", event.target.value)}
            multiline
            minRows={2}
          />
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
            <TextField
              label="Icon Color"
              type="color"
              value={form.icon_color}
              onChange={(event) => handleFieldChange("icon_color", event.target.value)}
              sx={{ width: 130 }}
              inputProps={{ "aria-label": "skill icon color" }}
            />
            <Box
              sx={{
                width: 28,
                height: 28,
                borderRadius: 1,
                bgcolor: form.icon_color,
                border: 1,
                borderColor: "divider",
              }}
            />
          </Box>
          <FormControl fullWidth>
            <InputLabel id="skill-channels-label">Channels</InputLabel>
            <Select
              labelId="skill-channels-label"
              multiple
              value={form.channels}
              onChange={(event) => handleFieldChange("channels", event.target.value)}
              label="Channels"
              renderValue={(selected) => (
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                  {(selected || []).map((value) => (
                    <Chip key={value} size="small" label={value} />
                  ))}
                </Box>
              )}
            >
              {CHANNEL_OPTIONS.map((channel) => (
                <MenuItem key={channel} value={channel}>
                  {channel}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Stack>
      );
    }

    if (section.key === "trigger") {
      return (
        <Stack spacing={2}>
          <ConfigSectionHeader icon={section.Icon} label={section.label} />
          <FormControl fullWidth>
            <InputLabel id="skill-trigger-type-label">Trigger Type</InputLabel>
            <Select
              labelId="skill-trigger-type-label"
              value={form.trigger_type}
              onChange={(event) => setTriggerType(event.target.value)}
              label="Trigger Type"
            >
              <MenuItem value="scan">scan</MenuItem>
              <MenuItem value="schedule">schedule</MenuItem>
              <MenuItem value="event">event</MenuItem>
              <MenuItem value="manual">manual</MenuItem>
            </Select>
          </FormControl>
          {form.trigger_type === "schedule" ? (
            <TextField
              fullWidth
              label="Schedule"
              placeholder="0 8 * * 1 (cron)"
              value={form.trigger_schedule}
              onChange={(event) => handleFieldChange("trigger_schedule", event.target.value)}
            />
          ) : null}
          <FormControl fullWidth>
            <InputLabel id="skill-trigger-match-label">Condition Match</InputLabel>
            <Select
              labelId="skill-trigger-match-label"
              value={form.trigger_conditions.match}
              onChange={(event) =>
                setForm((previous) => ({
                  ...previous,
                  trigger_conditions: {
                    ...previous.trigger_conditions,
                    match: event.target.value,
                  },
                }))
              }
              label="Condition Match"
            >
              <MenuItem value="all">all</MenuItem>
              <MenuItem value="any">any</MenuItem>
            </Select>
          </FormControl>

          <Stack spacing={1.5}>
            {form.trigger_conditions.rules.map((rule, index) => (
              <Box key={`rule-${index}`} sx={{ p: 1.5, border: 1, borderColor: "divider", borderRadius: 1 }}>
                <Stack spacing={1.5}>
                  <FormControl fullWidth>
                    <InputLabel id={`rule-entity-label-${index}`}>Entity</InputLabel>
                    <Select
                      labelId={`rule-entity-label-${index}`}
                      value={rule.entity}
                      onChange={(event) => updateCondition(index, "entity", event.target.value)}
                      label="Entity"
                    >
                      {TRIGGER_ENTITY_OPTIONS.map((entity) => (
                        <MenuItem key={entity} value={entity}>
                          {entity}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <TextField
                    fullWidth
                    label="Field"
                    value={rule.field}
                    onChange={(event) => updateCondition(index, "field", event.target.value)}
                  />
                  <FormControl fullWidth>
                    <InputLabel id={`rule-operator-label-${index}`}>Operator</InputLabel>
                    <Select
                      labelId={`rule-operator-label-${index}`}
                      value={rule.operator}
                      onChange={(event) => updateCondition(index, "operator", event.target.value)}
                      label="Operator"
                    >
                      {TRIGGER_OPERATOR_OPTIONS.map((operator) => (
                        <MenuItem key={operator} value={operator}>
                          {operator}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <TextField
                    fullWidth
                    label="Value"
                    value={rule.value}
                    onChange={(event) => updateCondition(index, "value", event.target.value)}
                  />
                </Stack>
                <Stack alignItems="flex-end" sx={{ mt: 1 }}>
                  <IconButton size="small" onClick={() => removeCondition(index)} aria-label="remove condition">
                    <DeleteIcon />
                  </IconButton>
                </Stack>
              </Box>
            ))}
            <Button
              variant="outlined"
              startIcon={<AddRoundedIcon />}
              onClick={addCondition}
              sx={{ alignSelf: "flex-start" }}
            >
              Add Condition
            </Button>
          </Stack>
        </Stack>
      );
    }

    if (section.key === "prompt") {
      return (
        <Stack spacing={2}>
          <ConfigSectionHeader icon={section.Icon} label={section.label} />
          <TextField
            fullWidth
            multiline
            minRows={6}
            label="Prompt Template"
            placeholder="Analyze the following lease for renewal:\nTenant: {{tenant.name}}\nCurrent rent: {{lease.monthly_rent}}\nDays until expiry: {{lease.days_remaining}}"
            value={form.prompt_template}
            onChange={(event) => handleFieldChange("prompt_template", event.target.value)}
          />
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
            {Object.entries(variables).map(([entity, rawFields]) => {
              const fields = getVariableFields(rawFields);
              if (!fields.length) {
                return null;
              }
              return (
                <Box key={entity} sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
                  <Typography variant="subtitle2" sx={{ textTransform: "capitalize" }}>
                    {entity}
                  </Typography>
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                    {fields.map((field) => (
                      <Chip
                        size="small"
                        key={`${entity}-${field}`}
                        label={field}
                        onClick={() => insertVariable(entity, field)}
                        variant="outlined"
                        clickable
                      />
                    ))}
                  </Box>
                </Box>
              );
            })}
          </Box>
        </Stack>
      );
    }

    if (section.key === "actions") {
      return (
        <Stack spacing={2}>
          <ConfigSectionHeader icon={section.Icon} label={section.label} />
          <Stack spacing={2}>
            {form.suggested_actions.map((action, index) => {
              const isApi = action.type === "api";
              const isMessage = action.type === "message";
              const isNavigate = action.type === "navigate";
              return (
                <Box key={`action-${index}`} sx={{ p: 1.5, border: 1, borderColor: "divider", borderRadius: 1 }}>
                  <Stack spacing={1.5}>
                    <TextField
                      fullWidth
                      label="Label"
                      value={action.label}
                      onChange={(event) => updateAction(index, "label", event.target.value)}
                    />
                    <FormControl fullWidth>
                      <InputLabel id={`action-type-label-${index}`}>Type</InputLabel>
                      <Select
                        labelId={`action-type-label-${index}`}
                        value={action.type}
                        onChange={(event) => updateAction(index, "type", event.target.value)}
                        label="Type"
                      >
                        {ACTION_TYPES.map((type) => (
                          <MenuItem key={type} value={type}>
                            {type}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>

                    {isApi ? (
                      <>
                        <FormControl fullWidth>
                          <InputLabel id={`action-method-label-${index}`}>Method</InputLabel>
                          <Select
                            labelId={`action-method-label-${index}`}
                            value={action.method}
                            onChange={(event) => updateAction(index, "method", event.target.value)}
                            label="Method"
                          >
                            {API_METHODS.map((method) => (
                              <MenuItem key={method} value={method}>
                                {method}
                              </MenuItem>
                            ))}
                          </Select>
                        </FormControl>
                        <TextField
                          fullWidth
                          label="Endpoint"
                          value={action.endpoint}
                          onChange={(event) => updateAction(index, "endpoint", event.target.value)}
                        />
                        <TextField
                          fullWidth
                          multiline
                          minRows={2}
                          label="Payload"
                          value={action.payload}
                          onChange={(event) => updateAction(index, "payload", event.target.value)}
                        />
                      </>
                    ) : null}

                    {isMessage ? (
                      <TextField
                        fullWidth
                        multiline
                        minRows={2}
                        label="Template"
                        value={action.template}
                        onChange={(event) => updateAction(index, "template", event.target.value)}
                      />
                    ) : null}

                    {isNavigate ? (
                      <TextField
                        fullWidth
                        label="Route"
                        value={action.route}
                        onChange={(event) => updateAction(index, "route", event.target.value)}
                      />
                    ) : null}

                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <Chip
                        label="Primary"
                        color={action.is_primary ? "primary" : "default"}
                        variant={action.is_primary ? "filled" : "outlined"}
                        onClick={() => toggleActionPrimary(index, !action.is_primary)}
                      />
                      <IconButton onClick={() => removeAction(index)} aria-label="remove action">
                        <DeleteIcon />
                      </IconButton>
                    </Box>
                  </Stack>
                </Box>
              );
            })}

            <Button
              variant="outlined"
              startIcon={<AddRoundedIcon />}
              onClick={addAction}
              sx={{ alignSelf: "flex-start" }}
            >
              Add Action
            </Button>
          </Stack>
        </Stack>
      );
    }

    return (
      <Stack spacing={2}>
        <ConfigSectionHeader icon={section.Icon} label={section.label} />
        <FormControl fullWidth>
          <InputLabel id="skill-priority-label">Default Priority</InputLabel>
          <Select
            labelId="skill-priority-label"
            value={form.default_priority}
            onChange={(event) => handleFieldChange("default_priority", event.target.value)}
            label="Default Priority"
          >
            <MenuItem value="low">low</MenuItem>
            <MenuItem value="medium">medium</MenuItem>
            <MenuItem value="high">high</MenuItem>
            <MenuItem value="ai_decide">ai_decide</MenuItem>
          </Select>
        </FormControl>
        <TextField
          fullWidth
          multiline
          minRows={2}
          label="Recommendation Template"
          placeholder="{{ai.recommendation}}"
          value={form.recommendation_template}
          onChange={(event) => handleFieldChange("recommendation_template", event.target.value)}
        />
        <TextField
          fullWidth
          label="Output Chips"
          value={form.output_chips.join(", ")}
          onChange={(event) => handleOutputChipInput(event.target.value)}
          helperText="Enter chip names separated by commas."
        />
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {form.output_chips.map((chip) => (
            <Chip key={chip} label={chip} size="small" />
          ))}
        </Box>
      </Stack>
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="md"
      scroll="paper"
      PaperProps={{
        sx: {
          borderRadius: "14px",
          bgcolor: "background.paper",
          backgroundImage: "none",
        },
      }}
    >
      <DialogTitle sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          {skill ? "Edit Skill" : "Create Custom Skill"}
        </Typography>
        <IconButton onClick={onClose} size="small" edge="end" aria-label="close">
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ px: 3, py: 2 }}>
        <Stepper activeStep={activeStep} alternativeLabel sx={{ mb: 2 }}>
          {CONFIG_SECTIONS.map((step) => (
            <Step key={step.key}>
              <StepLabel>{step.label}</StepLabel>
            </Step>
          ))}
        </Stepper>
        <Divider sx={{ mb: 2 }} />
        {renderCurrentSection()}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2, justifyContent: "space-between" }}>
        <Button onClick={onClose} sx={{ color: "text.secondary", textTransform: "none", fontWeight: 600 }}>
          Cancel
        </Button>
        <Box sx={{ display: "inline-flex", gap: 1 }}>
          {activeStep > 0 ? (
            <Button
              onClick={goToPreviousStep}
              sx={{ textTransform: "none", fontWeight: 600 }}
            >
              Back
            </Button>
          ) : (
            <Box sx={{ width: 0 }} />
          )}
          {activeStep === CONFIG_SECTIONS.length - 1 ? (
            <Button
              variant="contained"
              disabled={saving || !form.name.trim()}
              onClick={onSaveClick}
              size="small"
              sx={{
                textTransform: "none",
                fontWeight: 600,
                bgcolor: "#7C5CFC",
                "&:hover": { bgcolor: "#6a4de0" },
                boxShadow: "none",
                px: 2.5,
              }}
            >
              {saving ? "Saving..." : skill ? "Save Changes" : "Create Skill"}
            </Button>
          ) : (
            <Button
              variant="contained"
              disabled={!canContinue()}
              onClick={goToNextStep}
              size="small"
              sx={{
                textTransform: "none",
                fontWeight: 600,
                bgcolor: "#7C5CFC",
                "&:hover": { bgcolor: "#6a4de0" },
                boxShadow: "none",
                px: 2.5,
              }}
            >
              Next
            </Button>
          )}
        </Box>
      </DialogActions>
    </Dialog>
  );
}
