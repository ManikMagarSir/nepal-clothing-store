/** Normalize a Nepali phone number to a 10-digit local mobile number, or return null if invalid. */
export function normalizeNepalPhone(input: string): string | null {
  const cleaned = input.trim().replace(/[\s\-()]/g, '');
  let digits = cleaned;
  if (digits.startsWith('+977')) digits = digits.slice(4);
  else if (digits.startsWith('00977')) digits = digits.slice(5);
  else if (digits.startsWith('977') && digits.length === 13) digits = digits.slice(3);
  if (!/^9[6-8]\d{8}$/.test(digits)) return null;
  return digits;
}

export function isValidNepalPhone(input: string): boolean {
  return normalizeNepalPhone(input) !== null;
}
