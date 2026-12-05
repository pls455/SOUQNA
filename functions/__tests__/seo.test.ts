import { describe, it, expect } from 'vitest';
import { shippingLd, RETURN_POLICY_LD, type StoreRow } from '../_seo';

const base: StoreRow = { id: 's', name: 'متجر', username: 'm', description: null, region: null, cover_image_url: null };

describe('product structured data', () => {
  it('builds shippingDetails from the stores real per-region fees', () => {
    const ld = shippingLd({ ...base, delivery_fees: { 'مدينة غزة': 10, رفح: 0 } });
    expect(ld.shippingDetails).toHaveLength(2);
    expect(ld.shippingDetails![0].shippingRate).toEqual({ '@type': 'MonetaryAmount', value: '10.00', currency: 'ILS' });
    expect(ld.shippingDetails![0].shippingDestination).toEqual({ '@type': 'DefinedRegion', addressCountry: 'PS', addressRegion: 'مدينة غزة' });
    expect(ld.shippingDetails![1].shippingRate.value).toBe('0.00');
  });
  it('emits nothing when the store has no fees (never invents shipping)', () => {
    expect(shippingLd({ ...base, delivery_fees: null })).toEqual({});
    expect(shippingLd({ ...base, delivery_fees: {} })).toEqual({});
    expect(shippingLd(base)).toEqual({});
  });
  it('ignores invalid fees', () => {
    expect(shippingLd({ ...base, delivery_fees: { a: NaN as unknown as number, b: -3 } })).toEqual({});
  });
  it('return policy says unspecified and links to the terms (no invented window)', () => {
    const p = RETURN_POLICY_LD.hasMerchantReturnPolicy;
    expect(p.returnPolicyCategory).toBe('https://schema.org/MerchantReturnUnspecified');
    expect(p.applicableCountry).toBe('PS');
    expect(p.merchantReturnLink).toBe('https://souqnaps.com/terms');
    expect(JSON.stringify(p)).not.toMatch(/merchantReturnDays|ReturnFees/);
  });
});
