/**
 * Store phone numbers in a stable searchable form.
 * Nigerian local numbers (080..., 081...) and +234/234 formatting
 * resolve to the same normalized value.
 */
export function normalizeCustomerPhone(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  const digits = value.replace(/[^0-9]/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  if (digits.length === 11 && digits.startsWith('0')) return '234' + digits.slice(1);
  if (digits.length === 13 && digits.startsWith('234')) return digits;
  if (digits.length === 10) return '234' + digits;
  return digits;
}
