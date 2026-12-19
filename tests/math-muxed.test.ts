import { describe, expect, it } from 'vitest';
import { deriveMuxedVaultAddress, inspectMuxedVaultAddress } from '../src/shared/muxed';
import { fromStroops, toStroops } from '../src/shared/math';

const TEST_BASE = 'GBUFQC2CGY7HBY7RT2NDCPL6RPNSHCXN3FTV7ZUD7OYYLGXAAUBYX6RK';

describe('TideMark shared math & muxed routing', () => {
  it('converts token amounts to and from 7-decimal stroops', () => {
    expect(toStroops(100)).toBe('1000000000');
    expect(fromStroops('1000000000')).toBe(100);
  });

  it('derives and decodes Protocol 30 M... muxed vault addresses', () => {
    const muxed = deriveMuxedVaultAddress(TEST_BASE, 1001);
    expect(muxed.startsWith('M')).toBe(true);
    const decoded = inspectMuxedVaultAddress(muxed);
    expect(decoded.baseAddress).toBe(TEST_BASE);
    expect(decoded.memoId).toBe('1001');
  });
});
