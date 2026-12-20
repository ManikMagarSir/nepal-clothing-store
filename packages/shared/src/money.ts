/** Convert a decimal NPR amount to integer paisa for exact arithmetic. */
export function toPaisa(amount: number): number {
  return Math.round(amount * 100);
}

export function fromPaisa(paisa: number): number {
  return Math.round(paisa) / 100;
}

/** Format an NPR amount, e.g. 1500 -> "NPR 1,500", 1500.5 -> "NPR 1,500.50". */
export function formatNpr(amount: number | string): string {
  const value = typeof amount === 'string' ? Number(amount) : amount;
  const safe = Number.isFinite(value) ? value : 0;
  const hasPaisa = Math.round(safe * 100) % 100 !== 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: hasPaisa ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safe);
  return `NPR ${formatted}`;
}

/** Format a timestamp in Asia/Kathmandu for display. */
export function formatKathmanduDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kathmandu',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}
