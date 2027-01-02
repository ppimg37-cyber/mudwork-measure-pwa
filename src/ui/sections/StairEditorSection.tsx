import { useState } from 'react';
import { formatNumber } from '../../domain/geometry';
import { reconcileRoomWallReferences } from '../../domain/roomHelpers';
import {
  computeRiserFromFloorHeight,
  computeStairGeometry,
  createDefaultStairConfig,
  generateStairwellWalls,
} from '../../domain/stairGeometry';
import type {
  Room,
  StairConfig,
  StairFlight,
  StairLanding,
  StairLayout,
  UnderWallMode,
  Unit,
} from '../../domain/types';
import { generateId } from '../../storage/repository';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { LengthInput, NumericInput } from '../components/NumericInput';
import { QuickChips } from '../components/QuickChips';

interface StairEditorSectionProps {
  room: Room;
  unit: Unit;
  onChangeRoom: (updater: (prev: Room) => Room) => void;
  onToast: (msg: string) => void;
}

const FLOOR_HEIGHT_CHIPS = [
  { label: '280cm', value: 2.8 },
  { label: '300cm', value: 3.0 },
  { label: '320cm', value: 3.2 },
  { label: '340cm', value: 3.4 },
  { label: '360cm', value: 3.6 },
];

export function StairEditorSection({
  room,
  unit,
  onChangeRoom,
  onToast,
}: StairEditorSectionProps) {
  const [confirmOverwriteWalls, setConfirmOverwriteWalls] = useState(false);
  const stair = room.stair;

  if (!stair) {
    return (
      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        <span className="muted">此空間尚未啟用樓梯尺寸</span>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => {
            onChangeRoom((prev) => ({
              ...prev,
              stair: createDefaultStairConfig('u_turn'),
            }));
            onToast('已啟用樓梯尺寸區塊（預設 U 型雙跑梯）');
          }}
        >
          ＋啟用樓梯尺寸
        </button>
      </div>
    );
  }

  const g = computeStairGeometry(stair, unit);

  const updateStair = (updater: (prev: StairConfig) => StairConfig) => {
    onChangeRoom((prev) => ({
      ...prev,
      stair: prev.stair ? updater(prev.stair) : createDefaultStairConfig('u_turn'),
    }));
  };

  const handleLayoutChange = (layout: StairLayout) => {
    const fresh = createDefaultStairConfig(layout);
    fresh.floorHeightM = stair.floorHeightM;
    updateStair(() => fresh);
    onToast(
      `已切換梯型：${layout === 'u_turn' ? 'U 型折返 (2段)' : layout === 'l_turn' ? 'L 型轉折 (2段)' : '直梯 (1段)'}`,
    );
  };

  const handleAutoRiser = () => {
    const totalSteps = stair.flights.reduce((s, f) => s + Math.max(0, Math.floor(f.steps)), 0);
    const riserM = computeRiserFromFloorHeight(stair.floorHeightM, totalSteps);
    if (riserM <= 0) {
      onToast('請先確認樓高與總階數大於 0');
      return;
    }
    const rounded = Number(riserM.toFixed(4));
    updateStair((prev) => ({
      ...prev,
      flights: prev.flights.map((f) => ({ ...f, riserM: rounded })),
    }));
    onToast(`已依樓高反推每階踢高：${formatNumber(rounded * 100, 1)} cm`);
  };

  const commitGenerateWalls = () => {
    const newWalls = generateStairwellWalls(stair);
    onChangeRoom((prev) => reconcileRoomWallReferences(prev, newWalls));
    setConfirmOverwriteWalls(false);
    onToast(`已依樓高自動帶入 ${newWalls.length} 面樓梯間牆面，可至上方補扣門窗`);
  };

  const handleGenerateWalls = () => {
    if (room.walls.length > 0) {
      setConfirmOverwriteWalls(true);
      return;
    }
    commitGenerateWalls();
  };

  const addFlight = () => {
    const last = stair.flights[stair.flights.length - 1];
    const next: StairFlight = {
      id: generateId('fl'),
      name: `第${stair.flights.length + 1}段`,
      widthM: last?.widthM ?? 1.1,
      steps: last?.steps ?? 9,
      treadM: last?.treadM ?? 0.28,
      riserM: last?.riserM ?? 0.18,
      waistThicknessM: last?.waistThicknessM ?? 0.15,
    };
    updateStair((prev) => ({ ...prev, flights: [...prev.flights, next] }));
  };

  const updateFlight = (id: string, patch: Partial<StairFlight>) => {
    updateStair((prev) => ({
      ...prev,
      flights: prev.flights.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    }));
  };

  const removeFlight = (id: string) => {
    updateStair((prev) => ({
      ...prev,
      flights: prev.flights.filter((f) => f.id !== id),
    }));
  };

  const addLanding = () => {
    const next: StairLanding = {
      id: generateId('ld'),
      name: `轉台 ${stair.landings.length + 1}`,
      lengthM: 2.2,
      widthM: 1.1,
    };
    updateStair((prev) => ({ ...prev, landings: [...prev.landings, next] }));
  };

  const updateLanding = (id: string, patch: Partial<StairLanding>) => {
    updateStair((prev) => ({
      ...prev,
      landings: prev.landings.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));
  };

  const removeLanding = (id: string) => {
    updateStair((prev) => ({
      ...prev,
      landings: prev.landings.filter((l) => l.id !== id),
    }));
  };

  return (
    <div
      className="card"
      style={{ background: 'var(--surface-alt)', borderColor: 'var(--primary)' }}
    >
      <div className="card-title-row">
        <h3>樓梯尺寸（量一次自動推算底面與側邊）</h3>
        <button
          type="button"
          className="btn btn-danger btn-sm"
          onClick={() => onChangeRoom((prev) => ({ ...prev, stair: undefined }))}
        >
          移除樓梯
        </button>
      </div>

      {/* Live preview metrics */}
      <div className="grid-2">
        <div className="alert-info" style={{ background: 'var(--surface)' }}>
          <div className="muted">踏＋踢正面 / 轉台</div>
          <strong>
            {formatNumber(g.frontStepAreaSqm, 2)} / {formatNumber(g.landingTopAreaSqm, 2)} m²
          </strong>
          <div className="muted">總計 {g.totalSteps} 階 ・ 止滑條 {formatNumber(g.nosingTotalLengthM, 1)} m</div>
        </div>
        <div className="alert-info" style={{ background: 'var(--surface)' }}>
          <div className="muted">梯底斜面 / 單側側邊</div>
          <strong>
            {formatNumber(g.soffitSlopeAreaSqm, 2)} / {formatNumber(g.sideSingleAreaSqm, 2)} m²
          </strong>
          <div className="muted">斜長 {formatNumber(g.totalSlopeLengthM, 2)} m ・ 封牆 {formatNumber(g.underWallAreaSqm, 2)} m²</div>
        </div>
      </div>

      {/* Layout & floor height */}
      <div className="field">
        <label>樓梯形式快選</label>
        <QuickChips
          options={[
            { label: 'U型折返(2段)', value: 'u_turn' as StairLayout, active: stair.layout === 'u_turn' },
            { label: '直梯(1段)', value: 'straight' as StairLayout, active: stair.layout === 'straight' },
            { label: 'L型轉折(2段)', value: 'l_turn' as StairLayout, active: stair.layout === 'l_turn' },
          ]}
          onSelect={handleLayoutChange}
        />
      </div>

      <LengthInput
        label="樓高（層高，可反推踢高與帶入梯間牆面）"
        meters={stair.floorHeightM}
        unit={unit}
        onChangeMeters={(val) => updateStair((prev) => ({ ...prev, floorHeightM: val }))}
      />
      <QuickChips
        ariaLabel="常用樓高快選"
        options={FLOOR_HEIGHT_CHIPS.map((c) => ({
          ...c,
          active: Math.abs(stair.floorHeightM - c.value) < 0.005,
        }))}
        onSelect={(val) => updateStair((prev) => ({ ...prev, floorHeightM: val }))}
      />

      <div className="grid-2">
        <button type="button" className="btn btn-outline btn-sm" onClick={handleAutoRiser}>
          依樓高反推踢高
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={handleGenerateWalls}>
          依樓高帶入梯間牆面
        </button>
      </div>

      {/* Flights */}
      <div className="card-title-row">
        <strong>梯段（{stair.flights.length} 段）</strong>
        <button type="button" className="btn btn-outline btn-sm" onClick={addFlight}>
          ＋新增梯段
        </button>
      </div>
      {stair.flights.map((fl) => (
        <div key={fl.id} className="card" style={{ padding: 10, borderWidth: 1 }}>
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <input
              className="input"
              style={{ flex: 1, minHeight: 38, padding: '6px 10px', fontSize: 15 }}
              value={fl.name}
              aria-label="梯段名稱"
              onChange={(e) => updateFlight(fl.id, { name: e.target.value })}
            />
            {stair.flights.length > 1 && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => removeFlight(fl.id)}
              >
                刪
              </button>
            )}
          </div>
          <div className="grid-2">
            <LengthInput
              label="梯寬 (W)"
              meters={fl.widthM}
              unit={unit}
              onChangeMeters={(val) => updateFlight(fl.id, { widthM: val })}
            />
            <NumericInput
              label="階數 (N)"
              value={fl.steps}
              unitLabel="階"
              onChange={(val) => updateFlight(fl.id, { steps: Math.max(1, Math.round(val || 1)) })}
            />
            <LengthInput
              label="單階踏深 (T)"
              meters={fl.treadM}
              unit={unit}
              onChangeMeters={(val) => updateFlight(fl.id, { treadM: val })}
            />
            <LengthInput
              label="單階踢高 (R)"
              meters={fl.riserM}
              unit={unit}
              onChangeMeters={(val) => updateFlight(fl.id, { riserM: val })}
            />
          </div>
          <LengthInput
            label="梯板厚度 (d，算外露側邊用，常見 15cm)"
            meters={fl.waistThicknessM}
            unit={unit}
            onChangeMeters={(val) => updateFlight(fl.id, { waistThicknessM: val })}
          />
        </div>
      ))}

      {/* Landings */}
      <div className="card-title-row">
        <strong>轉台／平台（{stair.landings.length} 塊）</strong>
        <button type="button" className="btn btn-outline btn-sm" onClick={addLanding}>
          ＋新增轉台
        </button>
      </div>
      {stair.landings.map((ld) => (
        <div key={ld.id} className="card" style={{ padding: 10, borderWidth: 1 }}>
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <input
              className="input"
              style={{ flex: 1, minHeight: 38, padding: '6px 10px', fontSize: 15 }}
              value={ld.name}
              aria-label="轉台名稱"
              onChange={(e) => updateLanding(ld.id, { name: e.target.value })}
            />
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => removeLanding(ld.id)}
            >
              刪
            </button>
          </div>
          <div className="grid-2">
            <LengthInput
              label="長"
              meters={ld.lengthM}
              unit={unit}
              onChangeMeters={(val) => updateLanding(ld.id, { lengthM: val })}
            />
            <LengthInput
              label="寬"
              meters={ld.widthM}
              unit={unit}
              onChangeMeters={(val) => updateLanding(ld.id, { widthM: val })}
            />
          </div>
        </div>
      ))}

      {/* Under-stair triangular enclosure wall */}
      <div className="field">
        <label>梯下三角封牆／後方背牆（例如梯下儲藏室）</label>
        <QuickChips
          options={[
            { label: '自動依首段推算', value: 'auto_triangle' as UnderWallMode, active: stair.underWallMode === 'auto_triangle' },
            { label: '自訂底×高÷2', value: 'custom' as UnderWallMode, active: stair.underWallMode === 'custom' },
            { label: '無封牆', value: 'none' as UnderWallMode, active: stair.underWallMode === 'none' },
          ]}
          onSelect={(mode) => updateStair((prev) => ({ ...prev, underWallMode: mode }))}
        />
      </div>
      {stair.underWallMode === 'custom' && (
        <div className="grid-2">
          <LengthInput
            label="封牆底長"
            meters={stair.customUnderWallWidthM}
            unit={unit}
            onChangeMeters={(val) => updateStair((prev) => ({ ...prev, customUnderWallWidthM: val }))}
          />
          <LengthInput
            label="封牆高度"
            meters={stair.customUnderWallHeightM}
            unit={unit}
            onChangeMeters={(val) => updateStair((prev) => ({ ...prev, customUnderWallHeightM: val }))}
          />
        </div>
      )}
      {stair.underWallMode !== 'none' && (
        <NumericInput
          label="梯下封牆扣門面積（選填，如儲藏室小門約 1.4 m²）"
          value={stair.underWallDoorDeductSqm}
          unitLabel="m²"
          onChange={(val) => updateStair((prev) => ({ ...prev, underWallDoorDeductSqm: val }))}
        />
      )}

      <ConfirmDialog
        open={confirmOverwriteWalls}
        title="覆寫現有牆面確認"
        message="此空間已有牆面資料，點選「依樓高帶入梯間牆面」將以樓梯間圍牆取代現有牆面（舊綁定洞口自動轉為全牆通用）。確定帶入嗎？"
        confirmLabel="確認帶入梯間牆面"
        onCancel={() => setConfirmOverwriteWalls(false)}
        onConfirm={commitGenerateWalls}
      />
    </div>
  );
}
