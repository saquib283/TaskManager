import { useCallback } from 'react';

// Canonical task statuses used across the app
export const STATUS = {
  PENDING: 'pending',
  IN_PROGRESS: 'inprogress',
  COMPLETED: 'completed',
  REJECTED: 'rejected',
};

export const TASK_STATUSES = [STATUS.PENDING, STATUS.IN_PROGRESS, STATUS.COMPLETED, STATUS.REJECTED];

// Map of legacy/synonym statuses to canonical values
const STATUS_ALIASES = {
  'in-progress': 'inprogress',
  'in_progress': 'inprogress',
  'in progress': 'inprogress',
  'inprogress': STATUS.IN_PROGRESS,
  'pending': STATUS.PENDING,
  'todo': 'pending',
  'done': 'completed',
  'complete': STATUS.COMPLETED,
  'completed': STATUS.COMPLETED,
  'rejected': STATUS.REJECTED,
  'reject': STATUS.REJECTED,
};

export const normalizeStatus = (value) => {
  if (!value) return 'pending';
  const key = String(value).trim().toLowerCase();
  return STATUS_ALIASES[key] || key;
};

export const STATUS_COLORS = {
  [STATUS.PENDING]: '#f1c40f',
  [STATUS.IN_PROGRESS]: '#2980b9',
  [STATUS.COMPLETED]: '#27ae60',
  [STATUS.REJECTED]: '#e74c3c',
  default: '#999',
};

export const STATUS_LABELS = {
  [STATUS.PENDING]: 'Pending',
  [STATUS.IN_PROGRESS]: 'In Progress',
  [STATUS.COMPLETED]: 'Completed',
  [STATUS.REJECTED]: 'Rejected',
  default: 'Unknown',
};

export const isValidStatus = (v) => TASK_STATUSES.includes(normalizeStatus(v));

export const statusLabel = (value) => {
  const s = normalizeStatus(value);
  return STATUS_LABELS[s] || STATUS_LABELS.default;
};

export const useStatusColor = () => {
  return useCallback((status) => {
    const s = normalizeStatus(status);
    return STATUS_COLORS[s] || STATUS_COLORS.default;
  }, []);
};


// Convenient list for dropdowns/filters
export const STATUS_OPTIONS = [
  { value: STATUS.PENDING, label: STATUS_LABELS[STATUS.PENDING] },
  { value: STATUS.IN_PROGRESS, label: STATUS_LABELS[STATUS.IN_PROGRESS] },
  { value: STATUS.COMPLETED, label: STATUS_LABELS[STATUS.COMPLETED] },
  { value: STATUS.REJECTED, label: STATUS_LABELS[STATUS.REJECTED] },
];
