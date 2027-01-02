export type Unit = 'cm' | 'm';

export type OpeningType = 'door' | 'window' | 'other';

export type WorkItemType =
  | 'brick'
  | 'plaster'
  | 'tile'
  | 'concrete'
  | 'waterproof'
  | 'stair_plaster'
  | 'stair_tile'
  | 'paint'
  | 'wall_finish'
  | 'floor_tile_system'
  | 'window_waterproof';

export type StairLayout = 'straight' | 'u_turn' | 'l_turn';

export interface StairFlight {
  id: string;
  name: string;
  /** Stair clear width in meters */
  widthM: number;
  /** Number of steps (risers) in this flight */
  steps: number;
  /** Single step tread depth in meters */
  treadM: number;
  /** Single step riser height in meters */
  riserM: number;
  /** Inclined slab waist thickness in meters (used for side-face calculation) */
  waistThicknessM: number;
}

export interface StairLanding {
  id: string;
  name: string;
  lengthM: number;
  widthM: number;
}

export type UnderWallMode = 'auto_triangle' | 'custom' | 'none';

export interface StairConfig {
  layout: StairLayout;
  /** Floor-to-floor height in meters (assists riser & stairwell wall generation) */
  floorHeightM: number;
  flights: StairFlight[];
  landings: StairLanding[];
  underWallMode: UnderWallMode;
  customUnderWallWidthM: number;
  customUnderWallHeightM: number;
  underWallDoorDeductSqm: number;
}

export interface WallSurface {
  id: string;
  name: string;
  /** Length in meters */
  lengthM: number;
  /** Height in meters */
  heightM: number;
  /** Wall construction material: RC (default) or drywall (輕隔間) */
  structure?: 'rc' | 'drywall';
}

export interface FloorSurface {
  id: string;
  name: string;
  /** Length in meters */
  lengthM: number;
  /** Width in meters */
  widthM: number;
}

export type BeamType = 'long_edge' | 'long_middle' | 'short_edge' | 'short_middle';

export interface BeamSurface {
  id: string;
  type: BeamType;
  name: string;
  /** Beam length in meters */
  lengthM: number;
  /** Beam soffit width in meters (樑寬) */
  widthM: number;
  /** Beam drop height below slab in meters (樑深／下垂高) */
  dropHeightM: number;
  /** Number of beams */
  count: number;
}

export type ColumnType = 'corner' | 'edge';

export interface ColumnSurface {
  id: string;
  type: ColumnType;
  name: string;
  /** Column width along the wall in meters (柱寬) */
  widthM: number;
  /** Column protrusion depth into the room in meters (凸出深度) */
  depthM: number;
  /** Column height in meters (defaults to room clear/wall height) */
  heightM: number;
  /** Number of columns */
  count: number;
}

export interface Opening {
  id: string;
  type: OpeningType;
  name: string;
  /** Width in meters */
  widthM: number;
  /** Height in meters */
  heightM: number;
  count: number;
  /** Height from floor to bottom of opening in meters (door default 0, window default 0.9) */
  sillHeightM: number;
  /** Specific wall ID or 'all_walls' */
  wallId: string | 'all_walls';
  /** Whether the exterior/opposite side of this opening needs perimeter waterproofing (e.g. windows) */
  waterproofFrame?: boolean;
  /** Perimeter waterproofing band width around all 4 edges in meters (default 0.3m = 30cm) */
  waterproofBandWidthM?: number;
}

export type BrickType = 'red_half' | 'red_full' | 'light_brick' | 'custom';
export type MortarMode = 'self_mix' | 'bagged';
export type MixRatioKey = '1:2' | '1:3' | '1:4';

export interface BrickParams {
  type: 'brick';
  selectedWallIds: string[] | 'all';
  brickType: BrickType;
  bricksPerSqm: number;
  mortarMode: MortarMode;
  mortarM3PerSqm: number;
  baggedMortarBagsPerSqm: number;
  mixRatio: MixRatioKey;
  wasteRate: number;
}

export interface PlasterParams {
  type: 'plaster';
  surfaceTarget: 'wall' | 'floor' | 'both';
  selectedWallIds: string[] | 'all';
  selectedFloorIds: string[] | 'all';
  doubleSided: boolean;
  /** Wall thickness (or single-surface thickness when surfaceTarget is 'floor') in cm */
  thicknessCm: number;
  /** Floor thickness in cm when surfaceTarget is 'both' */
  floorThicknessCm?: number;
  mortarMode: MortarMode;
  mixRatio: MixRatioKey;
  bagKgPerSqmPerCm: number;
  bagWeightKg: number;
  wasteRate: number;
}

export type TilePlacement = 'wall' | 'floor' | 'both';
export type TilePattern = 'straight' | 'stagger' | 'diagonal';

export interface TileSpec {
  brandName?: string;
  modelName: string;
  tileWidthCm: number;
  tileHeightCm: number;
  piecesPerBox?: number;
  pattern: TilePattern;
  wasteRate: number;
  adhesiveCoverageSqmPerBag: number;
}

export interface TileParams extends TileSpec {
  type: 'tile';
  placement: TilePlacement;
  selectedWallIds: string[] | 'all';
  selectedFloorIds: string[] | 'all';
  /** Wall tiling height limit in meters or 'full' (e.g. 1.8m wall tile + paint above) */
  wallHeightLimitM?: number | 'full';
  /** When placement === 'both', true means wall & floor share the exact same tile spec */
  sameTileForFloor?: boolean;
  /** Independent floor tile spec when placement === 'both' and sameTileForFloor === false */
  floorTile?: TileSpec;
  includeAdhesive: boolean;
  adhesiveWasteRate: number;
  includeGrout: boolean;
  groutCoverageSqmPerBag: number;
  /** Optional floor mortar bed (地坪打底) calculated together with floor tiling */
  includeFloorBed?: boolean;
  /** Floor mortar bed thickness in cm (default 3.0cm) */
  floorBedThicknessCm?: number;
  /** Floor mortar bed mode (self_mix or bagged) */
  floorBedMortarMode?: MortarMode;
  /** Floor mortar bed mix ratio when self_mix (default '1:3') */
  floorBedMixRatio?: MixRatioKey;
  /** Floor mortar bed waste rate (default 0.05) */
  floorBedWasteRate?: number;
  /** Optional wall tile metal edge trim (金屬收邊條: door frames, window frames, column corners) */
  includeMetalTrim?: boolean;
  metalTrimIncludeDoors?: boolean;
  metalTrimIncludeWindows?: boolean;
  metalTrimIncludeColumns?: boolean;
  metalTrimExtraLengthM?: number;
  metalTrimWasteRate?: number;
}

export type ConcreteThicknessMode = 'fixed' | 'slope';
export type ConcreteMaterialMode = 'ready_mix' | 'self_mix_1_3' | 'self_mix_1_2_4';

export interface ConcreteParams {
  type: 'concrete';
  selectedFloorIds: string[] | 'all';
  thicknessMode: ConcreteThicknessMode;
  thicknessCm: number;
  minThicknessCm: number;
  maxThicknessCm: number;
  wasteRate: number;
  materialMode: ConcreteMaterialMode;
  readyMixStepM3: 0.5 | 0.1;
}

export interface WaterproofParams {
  type: 'waterproof';
  includeFloor: boolean;
  includeWall: boolean;
  /** Include perimeter waterproofing around openings marked with waterproofFrame (default true) */
  includeOpeningFrames?: boolean;
  selectedFloorIds: string[] | 'all';
  selectedWallIds: string[] | 'all';
  /** Rise height in meters or 'full' */
  riseHeightM: number | 'full';
  coats: number;
  materialName: string;
  coverageSqmPerBucketPerCoat: number;
  wasteRate: number;
  includeMesh: boolean;
  meshRollSqm: number;
  meshWasteRate: number;
  includeCornerTape: boolean;
  tapeRollM: number;
  tapeWasteRate: number;
}

export interface StairPlasterParams {
  type: 'stair_plaster';
  includeTreadRiser: boolean;
  includeLandingTop: boolean;
  includeSoffit: boolean;
  includeLandingBottom: boolean;
  sideFaces: 0 | 1 | 2;
  includeUnderWall: boolean;
  includeStairwellWalls: boolean;
  selectedWallIds: string[] | 'all';
  thicknessCm: number;
  mortarMode: MortarMode;
  mixRatio: MixRatioKey;
  bagKgPerSqmPerCm: number;
  bagWeightKg: number;
  wasteRate: number;
}

export type StairTileCalcMode = 'area' | 'per_step';

export interface StairTileParams extends TileSpec {
  type: 'stair_tile';
  calcMode: StairTileCalcMode;
  includeTreadRiser: boolean;
  includeLandingTop: boolean;
  sideFaces: 0 | 1 | 2;
  includeStairwellWalls: boolean;
  selectedWallIds: string[] | 'all';
  wallHeightLimitM?: number | 'full';
  sameTileForRiser: boolean;
  riserTile?: TileSpec;
  includeAdhesive: boolean;
  adhesiveWasteRate: number;
  includeGrout: boolean;
  groutCoverageSqmPerBag: number;
  includeNosing: boolean;
  nosingLengthPerPieceM: number;
  nosingWasteRate: number;
}

export type PaintCategory = 'cement' | 'latex' | 'exterior_waterproof';
export type PaintBucketSize = '1gal' | '5gal';

export interface PaintParams {
  type: 'paint';
  includeWalls: boolean;
  selectedWallIds: string[] | 'all';
  /** Start painting height from floor in meters (0 = full wall, 1.8 = above 180cm wall tile) */
  wallStartHeightM: number;
  includeCeiling: boolean;
  selectedFloorIds: string[] | 'all';
  includeStairSoffit: boolean;
  stairSideFaces: 0 | 1 | 2;
  includeStairUnderWall: boolean;
  paintType: PaintCategory;
  colorName: string;
  bucketSize: PaintBucketSize;
  coverageSqmPerBucketPerCoat: number;
  coats: number;
  wasteRate: number;
  includePutty: boolean;
  puttyCoverageSqmPerBucket: number;
  includePrimer: boolean;
  primerCoverageSqmPerBucket: number;
  /** Optional cement skim coat (水泥粉光) before putty & painting */
  includeSkimCoat?: boolean;
  /** Skim coat thickness in cm (typical 0.3~0.5cm, default 0.4cm) */
  skimCoatThicknessCm?: number;
  /** Skim coat mortar mode: self_mix (1:2 fine mortar) or bagged skim coat */
  skimCoatMode?: MortarMode;
}

export type WallFinishMode = 'paint_full' | 'tile_full' | 'tile_and_paint';
export type WallStructureType = 'auto' | 'rc' | 'drywall';
export type WaterproofMaterialKind = 'elastic_cement' | 'pu';
export type WallWaterproofHeightMode = '180cm' | 'ceiling' | 'full' | 'custom';
export type FloorBedMethod = 'hard' | 'soft';

export interface WallFinishParams {
  type: 'wall_finish';
  selectedWallIds: string[] | 'all';
  finishMode: WallFinishMode;
  wallStructure: WallStructureType;
  /** Wall tile height limit in meters when finishMode === 'tile_and_paint' (default 1.8m) */
  tileHeightM: number;
  /** When room has ceilingHeightM, default false uses ceiling+10cm; true uses full slab height for RC plaster */
  plasterToFullHeight: boolean;
  /** RC plaster base coat */
  includePlaster: boolean;
  plasterThicknessCm: number;
  plasterMortarMode: MortarMode;
  plasterMixRatio: MixRatioKey;
  plasterWasteRate: number;
  /** RC cement skim coat (for paint section) */
  includeSkimCoat: boolean;
  skimCoatThicknessCm: number;
  skimCoatMode: MortarMode;
  /** Drywall AB glue (1 vertical joint per 120cm) */
  includeAbGlue: boolean;
  abGlueJointSpacingCm: number;
  abGlueCoverageMPerSet: number;
  abGlueWasteRate: number;
  /** Optional wall waterproofing */
  includeWaterproof: boolean;
  waterproofHeightMode: WallWaterproofHeightMode;
  waterproofCustomHeightM: number;
  waterproofMaterial: WaterproofMaterialKind;
  waterproofCoats: number;
  waterproofCoverageSqmPerBucket: number;
  waterproofWasteRate: number;
  /** Putty & Paint (for paint section) */
  includePutty: boolean;
  puttyCoverageSqmPerBucket: number;
  includePaint: boolean;
  paintType: PaintCategory;
  paintColorName: string;
  paintBucketSize: PaintBucketSize;
  paintCoverageSqmPerBucket: number;
  paintCoats: number;
  paintWasteRate: number;
  includePrimer: boolean;
  primerCoverageSqmPerBucket: number;
  /** Wall tiling (for tile section) */
  includeTile: boolean;
  tileSpec: TileSpec;
  includeAdhesive: boolean;
  adhesiveWasteRate: number;
  includeGrout: boolean;
  groutCoverageSqmPerBag: number;
  /** Optional wall tile metal edge trim (金屬收邊條: door frames, window frames, column corners) */
  includeMetalTrim?: boolean;
  metalTrimIncludeDoors?: boolean;
  metalTrimIncludeWindows?: boolean;
  metalTrimIncludeColumns?: boolean;
  metalTrimExtraLengthM?: number;
  metalTrimWasteRate?: number;
}

export interface FloorTileSystemParams {
  type: 'floor_tile_system';
  selectedFloorIds: string[] | 'all';
  selectedWallIds: string[] | 'all';
  bedMethod: FloorBedMethod;
  /** Optional floor waterproofing + wall upturn */
  includeWaterproof: boolean;
  waterproofMaterial: WaterproofMaterialKind;
  /** Wall upturn rise height in meters (default 0.3m = 30cm) */
  waterproofRiseHeightM: number;
  waterproofCoats: number;
  waterproofCoverageSqmPerBucket: number;
  waterproofWasteRate: number;
  /** Optional wall-floor corner reinforcing tape (50m/roll, total wall base length + 5%, no door deduction) */
  includeCornerTape: boolean;
  tapeRollM: number;
  tapeWasteRate: number;
  /** Floor mortar bed (hard default 3cm, soft default 5cm) */
  includeBed: boolean;
  bedThicknessCm: number;
  bedMortarMode: MortarMode;
  bedMixRatio: MixRatioKey;
  bedWasteRate: number;
  /** Floor tiling */
  includeTile: boolean;
  tileSpec: TileSpec;
  includeAdhesive: boolean;
  adhesiveWasteRate: number;
  includeGrout: boolean;
  groutCoverageSqmPerBag: number;
}

export interface WindowWaterproofParams {
  type: 'window_waterproof';
  selectedWallIds: string[] | 'all';
  waterproofMaterial: WaterproofMaterialKind;
  coats: number;
  coverageSqmPerBucketPerCoat: number;
  wasteRate: number;
  /** Optional wall-floor corner reinforcing tape (50m/roll, total wall base length + 5%, no door deduction) */
  includeCornerTape: boolean;
  tapeRollM: number;
  tapeWasteRate: number;
}

export type WorkItemParams =
  | BrickParams
  | PlasterParams
  | TileParams
  | ConcreteParams
  | WaterproofParams
  | StairPlasterParams
  | StairTileParams
  | PaintParams
  | WallFinishParams
  | FloorTileSystemParams
  | WindowWaterproofParams;

export interface WorkItem {
  id: string;
  type: WorkItemType;
  label?: string;
  enabled: boolean;
  params: WorkItemParams;
}

export interface Room {
  id: string;
  name: string;
  note: string;
  /** Optional floor label, e.g. '1F', '2F', '3F', 'RF', 'B1' */
  floorLevel?: string;
  /** Optional floor clear height / slab-to-slab height in meters (樓層淨高) */
  floorClearHeightM?: number;
  /** Optional ceiling height in meters; when set, wall tile/paint/default plaster cap at ceilingHeightM + 0.1m */
  ceilingHeightM?: number;
  walls: WallSurface[];
  floors: FloorSurface[];
  openings: Opening[];
  /** Optional structural beams (長邊樑/長中間樑/短邊樑/短中間樑); included in wall plaster/paint when no wood ceiling */
  beams?: BeamSurface[];
  /** Optional structural columns (角柱/邊柱): corner deducts floor only; edge adds 2*depth*H to wall/perimeter & deducts floor */
  columns?: ColumnSurface[];
  stair?: StairConfig;
  workItems: WorkItem[];
}

export interface Project {
  id: string;
  name: string;
  siteDate: string;
  note: string;
  defaultUnit: Unit;
  updatedAt: string;
  rooms: Room[];
}

export interface MixRatioPreset {
  cementBags: number;
  sandM3: number;
}

export interface GlobalPresets {
  defaultUnit: Unit;
  brick: {
    halfBrickPerSqm: number;
    halfBrickMortarPerSqm: number;
    halfBrickBagPerSqm: number;
    fullBrickPerSqm: number;
    fullBrickMortarPerSqm: number;
    fullBrickBagPerSqm: number;
    lightBrickPerSqm: number;
    lightBrickAdhesivePerSqm: number;
    wasteRate: number;
  };
  plaster: {
    wallThicknessCm: number;
    floorThicknessCm: number;
    wasteRate: number;
    mixRatios: Record<MixRatioKey, MixRatioPreset>;
    bagKgPerSqmPerCm: number;
    bagWeightKg: number;
    sandBagsPerM3: number;
  };
  tile: {
    standardWasteRate: number;
    largeWasteRate: number;
    staggerWasteRate: number;
    diagonalWasteRate: number;
    adhesiveStandardCoverage: number;
    adhesiveLargeCoverage: number;
    adhesiveWasteRate: number;
    groutCoverage: number;
  };
  concrete: {
    defaultThicknessCm: number;
    wasteRate: number;
    readyMixStepM3: 0.5 | 0.1;
    mix124: {
      cementBags: number;
      sandM3: number;
      gravelM3: number;
    };
  };
  waterproof: {
    defaultRiseHeightCm: number;
    defaultCoats: number;
    coveragePerBucketPerCoat: number;
    wasteRate: number;
    meshRollSqm: number;
    meshWasteRate: number;
    tapeRollM: number;
    tapeWasteRate: number;
  };
  stair: {
    defaultFloorHeightCm: number;
    defaultWidthCm: number;
    defaultTreadCm: number;
    defaultRiserCm: number;
    defaultWaistCm: number;
    tileWasteRate: number;
    nosingLengthM: number;
    nosingWasteRate: number;
  };
  paint: {
    defaultCoats: number;
    cement1GalCoverage: number;
    latex1GalCoverage: number;
    exterior1GalCoverage: number;
    wasteRate: number;
    puttyCoverage: number;
    primer1GalCoverage: number;
  };
}

export type RoundingStrategy = 'ceil_int' | 'ceil_0_1' | 'ceil_0_5';

export interface TileMaterialMeta {
  placement: TilePlacement;
  widthCm: number;
  heightCm: number;
  modelName: string;
  piecesPerBox?: number;
  wasteRate: number;
}

export interface MaterialLine {
  aggregationKey: string;
  category: string;
  name: string;
  spec: string;
  rawQty: number;
  displayQty: number;
  unit: string;
  rounding: RoundingStrategy;
  formulaNote: string;
  /** Optional single-coat application area in m² (used to display total waterproofing area) */
  areaSqm?: number;
  tileMeta?: TileMaterialMeta;
}

export interface WorkItemCalcResult {
  workItemId: string;
  type: WorkItemType;
  title: string;
  grossAreaSqm: number;
  deductionAreaSqm: number;
  netAreaSqm: number;
  netPing: number;
  volumeM3?: number;
  formulaText: string;
  materials: MaterialLine[];
  deductionExceedsGross: boolean;
  unassignedOpeningsWarningCount: number;
  warnings: string[];
}

export interface RoomCalcResult {
  roomId: string;
  roomName: string;
  wallGrossSqm: number;
  wallDeductionSqm: number;
  wallNetSqm: number;
  wallNetPing: number;
  wallFormulaText?: string;
  floorNetSqm: number;
  floorNetPing: number;
  floorFormulaText?: string;
  beamFormulaText?: string;
  itemResults: WorkItemCalcResult[];
}

export interface MaterialSourceBreakdown {
  roomId: string;
  roomName: string;
  workItemId: string;
  workItemTitle: string;
  rawQty: number;
  unit: string;
  areaSqm?: number;
  formulaNote?: string;
}

export interface AggregatedMaterial {
  key: string;
  category: string;
  name: string;
  spec: string;
  totalRawQty: number;
  orderQty: number;
  unit: string;
  secondaryText?: string;
  rounding: RoundingStrategy;
  sources: MaterialSourceBreakdown[];
  hasBoxConflict?: boolean;
  conflictMessage?: string;
}

export interface ProjectSummary {
  projectId: string;
  roomResults: RoomCalcResult[];
  aggregatedMaterials: AggregatedMaterial[];
}

export interface BackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  globalPresets: GlobalPresets;
  projects: Project[];
}
