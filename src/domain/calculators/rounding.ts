import type { RoundingStrategy } from '../types';

const EPSILON = 1e-9;

export function roundByStrategy(rawQty: number, strategy: RoundingStrategy): number {
  if (!Number.isFinite(rawQty) || rawQty <= EPSILON) return 0;
  switch (strategy) {
    case 'ceil_int':
      return Math.ceil(rawQty - EPSILON);
    case 'ceil_0_1':
      return Math.ceil(rawQty * 10 - EPSILON) / 10;
    case 'ceil_0_5':
      return Math.ceil(rawQty * 2 - EPSILON) / 2;
  }
}
