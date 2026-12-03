import { describe, expect, it } from 'vitest';
import { orderFailureMessage } from '../../services/supabaseRepository';

describe('orderFailureMessage', () => {
  it('names the product when stock runs out', () => {
    expect(orderFailureMessage({ reason: 'out_of_stock', productName: 'بودرة' })).toContain('"بودرة"');
  });
  it('explains unavailable products and bad quantities', () => {
    expect(orderFailureMessage({ reason: 'product_unavailable' })).toContain('غير متاح');
    expect(orderFailureMessage({ reason: 'quantity_invalid' })).toContain('99');
  });
  it('falls back to a generic retry message', () => {
    expect(orderFailureMessage({})).toContain('حاول مرة أخرى');
  });
});
