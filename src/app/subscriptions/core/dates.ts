const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Calendar day in Cairo as yyyy-MM-dd. Redemption and cancellation rules follow this day. */
export function cairoDate(at: Date = new Date()): string {
  return dateFormat.format(at);
}

/** Adds (or subtracts) whole days to a yyyy-MM-dd day. */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
