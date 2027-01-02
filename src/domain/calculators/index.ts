import type { Room, Unit, WorkItem, WorkItemCalcResult } from '../types';
import { calculateBrick } from './brick';
import { calculateConcrete } from './concrete';
import { calculateFloorTileSystem } from './floorTileSystem';
import { calculatePaint } from './paint';
import { calculatePlaster } from './plaster';
import { calculateStairPlaster } from './stairPlaster';
import { calculateStairTile } from './stairTile';
import { calculateTile } from './tile';
import { calculateWallFinish } from './wallFinish';
import { calculateWaterproof } from './waterproof';
import { calculateWindowWaterproof } from './windowWaterproof';

export {
  calculateBrick,
  calculateConcrete,
  calculateFloorTileSystem,
  calculatePaint,
  calculatePlaster,
  calculateStairPlaster,
  calculateStairTile,
  calculateTile,
  calculateWallFinish,
  calculateWaterproof,
  calculateWindowWaterproof,
};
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
    case 'stair_plaster':
      return calculateStairPlaster(room, item as WorkItem & { params: typeof item.params }, unit);
    case 'stair_tile':
      return calculateStairTile(room, item as WorkItem & { params: typeof item.params }, unit);
    case 'paint':
      return calculatePaint(room, item as WorkItem & { params: typeof item.params }, unit);
    case 'wall_finish':
      return calculateWallFinish(room, item as WorkItem & { params: typeof item.params }, unit);
    case 'floor_tile_system':
      return calculateFloorTileSystem(
        room,
        item as WorkItem & { params: typeof item.params },
        unit,
      );
    case 'window_waterproof':
      return calculateWindowWaterproof(
        room,
        item as WorkItem & { params: typeof item.params },
        unit,
      );
  }
}
