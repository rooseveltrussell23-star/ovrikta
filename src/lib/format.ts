/** Formats an integer amount of minor units (cents) for display. Safe on client and server. */
export function formatMoney(cents: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

/** Parses a user-entered decimal amount such as "1500" or "1500.5" into integer cents. */
export function parseMoneyToCents(value: string): number {
  if (!value.trim()) return 0;
  return Math.round(Number.parseFloat(value) * 100);
}
