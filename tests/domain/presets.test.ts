import { describe, it, expect } from 'vitest';
import {
  PING_PER_SQM,
  DEFAULT_GLOBAL_PRESETS,
  isLargeTileForWaste,
  isLargeTileForAdhesive,
  createDefaultWorkItemParams,
} from '../../src/domain/presets';

describe('presets & tile size thresholds', () => {
  it('defines exact Taiwan ping conversion constant', () => {
    expect(PING_PER_SQM).toBeCloseTo(0.3025, 6);
  });

  it('treats 30x60 and 15x90 as standard for waste (5%) but large for adhesive (3.0 m2/bag)', () => {
    expect(isLargeTileForWaste(30, 60)).toBe(false);
    expect(isLargeTileForAdhesive(30, 60)).toBe(true);
    expect(isLargeTileForWaste(15, 90)).toBe(false);
    expect(isLargeTileForAdhesive(15, 90)).toBe(true);
  });

  it('treats 60x60 and 60x120 as large for both waste (8%) and adhesive (3.0 m2/bag)', () => {
    expect(isLargeTileForWaste(60, 60)).toBe(true);
    expect(isLargeTileForAdhesive(60, 60)).toBe(true);
    expect(isLargeTileForWaste(60, 120)).toBe(true);
    expect(isLargeTileForAdhesive(60, 120)).toBe(true);
  });

  it('treats 30x30 and 20x20 as standard for both', () => {
    expect(isLargeTileForWaste(30, 30)).toBe(false);
    expect(isLargeTileForAdhesive(30, 30)).toBe(false);
    expect(isLargeTileForWaste(20, 20)).toBe(false);
    expect(isLargeTileForAdhesive(20, 20)).toBe(false);
  });

  it('returns deep-copied snapshot params unaffected by mutating global presets', () => {
    const presets = structuredClone(DEFAULT_GLOBAL_PRESETS);
    const brickParams = createDefaultWorkItemParams('brick', presets);
    presets.brick.halfBrickPerSqm = 999;
    expect(brickParams.type === 'brick' && brickParams.bricksPerSqm).toBe(68);
  });
});
