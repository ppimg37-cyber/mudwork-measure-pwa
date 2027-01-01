import type { Room, Unit, WorkItem, WorkItemCalcResult } from '../types';
import { calculateBrick } from './brick';
import { calculateConcrete } from './concrete';
import { calculatePlaster } from './plaster';
import { calculateTile } from './tile';
import { calculateWaterproof } from './waterproof';

export { calculateBrick, calculateConcrete, calculatePlaster, calculateTile, calculateWaterproof };
export { roundByStrategy } from './rounding';

export function calculateWorkItem(
  room: Room,
  item: WorkItem,
  unit: Unit,
): WorkItemCalcResult {
  switch (item.params.type) {
    case 'brick':
      return calculateBrick(room, item as WorkItem & { params: typeof item.params }, unit);
    case 'plaster':
      return calculatePlaster(room, item as WorkItem & { params: typeof item.params }, unit);
    case 'tile':
      return calculateTile(room, item as WorkItem & { params: typeof item.params }, unit);
    case 'concrete':
      return calculateConcrete(room, item as WorkItem & { params: typeof item.params }, unit);
    case 'waterproof':
      return calculateWaterproof(room, item as WorkItem & { params: typeof item.params }, unit);
  }
}
