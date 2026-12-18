/** Shared literal contracts asserted by tests so silent mutations are caught. */
export const DATA_ENCODING = "utf8";

export const LOCK_RESOURCES = {
  actionsLog: "actions_log",
  reset: "reset",
  sessions: "sessions",
  escalations: "escalations",
  feedback: "feedback",
} as const;
