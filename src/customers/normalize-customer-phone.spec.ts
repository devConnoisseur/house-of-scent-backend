import { normalizeCustomerPhone } from './normalize-customer-phone';

describe('normalizeCustomerPhone', () => {
  it('normalizes Nigerian local and international formats to the same value', () => {
    expect(normalizeCustomerPhone('08157742598')).toBe('2348157742598');
    expect(normalizeCustomerPhone('+234 815 774 2598')).toBe('2348157742598');
    expect(normalizeCustomerPhone('815-774-2598')).toBe('2348157742598');
  });

  it('keeps other valid international numbers searchable after removing punctuation', () => {
    expect(normalizeCustomerPhone('+44 7700 900123')).toBe('447700900123');
  });

  it('rejects values outside the supported phone digit range', () => {
    expect(normalizeCustomerPhone('12345')).toBeNull();
    expect(normalizeCustomerPhone('1'.repeat(16))).toBeNull();
  });

  it('returns null for an empty value', () => {
    expect(normalizeCustomerPhone('   ')).toBeNull();
  });
});
