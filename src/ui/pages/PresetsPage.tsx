import { useState } from 'react';
import type { GlobalPresets, Unit } from '../../domain/types';
import { useAppState } from '../../state/AppContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { NumericInput } from '../components/NumericInput';

interface PresetsPageProps {
  onToast: (msg: string) => void;
}

export function PresetsPage({ onToast }: PresetsPageProps) {
  const { globalPresets, updateGlobalPresets, resetGlobalPresets } = useAppState();
  const [confirmReset, setConfirmReset] = useState(false);

  const patch = (updater: (draft: GlobalPresets) => void) => {
    const next = structuredClone(globalPresets);
    updater(next);
    updateGlobalPresets(next);
  };

  return (
    <>
      <header className="page-header">
        <h1>工地參數預設</h1>
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setConfirmReset(true)}
          >
            恢復出廠
          </button>
        </div>
      </header>

      <main className="container">
        <div className="alert-info">
          <strong>快照原則：</strong>修改此頁預設值只會套用到<strong>之後新建的案場與工項</strong>，不會回溯改動已留底的舊案場（個別工項內可手動點「套用目前全域預設」）。
        </div>

        <section className="card">
          <h2>基本顯示單位</h2>
          <div className="field">
            <label htmlFor="preset-unit">新案場預設長度輸入單位</label>
            <select
              id="preset-unit"
              className="select"
              value={globalPresets.defaultUnit}
              onChange={(e) =>
                patch((d) => {
                  d.defaultUnit = e.target.value as Unit;
                })
              }
            >
              <option value="cm">公分 (cm) — 台灣現場推薦</option>
              <option value="m">公尺 (m)</option>
            </select>
          </div>
        </section>

        <section className="card">
          <h2>1. 砌磚預設參數</h2>
          <div className="grid-2">
            <NumericInput
              label="紅磚 1/2B 每 m² 塊數"
              value={globalPresets.brick.halfBrickPerSqm}
              unitLabel="塊/m²"
              onChange={(v) => patch((d) => { d.brick.halfBrickPerSqm = v; })}
            />
            <NumericInput
              label="紅磚 1B 每 m² 塊數"
              value={globalPresets.brick.fullBrickPerSqm}
              unitLabel="塊/m²"
              onChange={(v) => patch((d) => { d.brick.fullBrickPerSqm = v; })}
            />
            <NumericInput
              label="1/2B 砂漿用量"
              value={globalPresets.brick.halfBrickMortarPerSqm}
              unitLabel="m³/m²"
              onChange={(v) => patch((d) => { d.brick.halfBrickMortarPerSqm = v; })}
            />
            <NumericInput
              label="砌磚預設損耗"
              value={Number((globalPresets.brick.wasteRate * 100).toFixed(1))}
              unitLabel="%"
              onChange={(v) => patch((d) => { d.brick.wasteRate = v / 100; })}
            />
          </div>
        </section>

        <section className="card">
          <h2>2. 粉刷打底／粉光預設</h2>
          <div className="grid-2">
            <NumericInput
              label="牆面打底預設厚度"
              value={globalPresets.plaster.wallThicknessCm}
              unitLabel="cm"
              onChange={(v) => patch((d) => { d.plaster.wallThicknessCm = v; })}
            />
            <NumericInput
              label="地坪打底預設厚度"
              value={globalPresets.plaster.floorThicknessCm}
              unitLabel="cm"
              onChange={(v) => patch((d) => { d.plaster.floorThicknessCm = v; })}
            />
            <NumericInput
              label="袋裝砂漿每 cm 用量"
              value={globalPresets.plaster.bagKgPerSqmPerCm}
              unitLabel="kg/m²"
              onChange={(v) => patch((d) => { d.plaster.bagKgPerSqmPerCm = v; })}
            />
            <NumericInput
              label="粉刷預設損耗"
              value={Number((globalPresets.plaster.wasteRate * 100).toFixed(1))}
              unitLabel="%"
              onChange={(v) => patch((d) => { d.plaster.wasteRate = v / 100; })}
            />
          </div>
        </section>

        <section className="card">
          <h2>3. 貼磁磚預設</h2>
          <p className="muted" style={{ margin: 0 }}>
            損耗門檻：兩邊皆 ≥ 60cm 採大板損耗；益膠泥門檻：任一邊 ≥ 60cm（含 30×60）採雙面上膠覆蓋率。
          </p>
          <div className="grid-2">
            <NumericInput
              label="一般磚正貼損耗"
              value={Number((globalPresets.tile.standardWasteRate * 100).toFixed(1))}
              unitLabel="%"
              onChange={(v) => patch((d) => { d.tile.standardWasteRate = v / 100; })}
            />
            <NumericInput
              label="大板磚(≥60×60)損耗"
              value={Number((globalPresets.tile.largeWasteRate * 100).toFixed(1))}
              unitLabel="%"
              onChange={(v) => patch((d) => { d.tile.largeWasteRate = v / 100; })}
            />
            <NumericInput
              label="益膠泥（一般磚）"
              value={globalPresets.tile.adhesiveStandardCoverage}
              unitLabel="m²/包"
              onChange={(v) => patch((d) => { d.tile.adhesiveStandardCoverage = v; })}
            />
            <NumericInput
              label="益膠泥（任邊≥60cm）"
              value={globalPresets.tile.adhesiveLargeCoverage}
              unitLabel="m²/包"
              onChange={(v) => patch((d) => { d.tile.adhesiveLargeCoverage = v; })}
            />
            <NumericInput
              label="填縫劑(2kg)覆蓋率"
              value={globalPresets.tile.groutCoverage}
              unitLabel="m²/包"
              onChange={(v) => patch((d) => { d.tile.groutCoverage = v; })}
            />
          </div>
        </section>

        <section className="card">
          <h2>4. 地坪墊高／澆置預設</h2>
          <div className="grid-2">
            <NumericInput
              label="預設墊高厚度"
              value={globalPresets.concrete.defaultThicknessCm}
              unitLabel="cm"
              onChange={(v) => patch((d) => { d.concrete.defaultThicknessCm = v; })}
            />
            <NumericInput
              label="澆置預設損耗"
              value={Number((globalPresets.concrete.wasteRate * 100).toFixed(1))}
              unitLabel="%"
              onChange={(v) => patch((d) => { d.concrete.wasteRate = v / 100; })}
            />
          </div>
        </section>

        <section className="card">
          <h2>5. 防水塗佈預設</h2>
          <div className="grid-2">
            <NumericInput
              label="預設牆面翻高"
              value={globalPresets.waterproof.defaultRiseHeightCm}
              unitLabel="cm"
              onChange={(v) => patch((d) => { d.waterproof.defaultRiseHeightCm = v; })}
            />
            <NumericInput
              label="預設塗佈道數"
              value={globalPresets.waterproof.defaultCoats}
              unitLabel="道"
              onChange={(v) => patch((d) => { d.waterproof.defaultCoats = Math.max(1, Math.round(v)); })}
            />
            <NumericInput
              label="單道覆蓋面積"
              value={globalPresets.waterproof.coveragePerBucketPerCoat}
              unitLabel="m²/桶"
              onChange={(v) => patch((d) => { d.waterproof.coveragePerBucketPerCoat = v; })}
            />
            <NumericInput
              label="抗裂不織布規格"
              value={globalPresets.waterproof.meshRollSqm}
              unitLabel="m²/捲"
              onChange={(v) => patch((d) => { d.waterproof.meshRollSqm = v; })}
            />
            <NumericInput
              label="牆地角加強帶規格"
              value={globalPresets.waterproof.tapeRollM}
              unitLabel="m/捲"
              onChange={(v) => patch((d) => { d.waterproof.tapeRollM = v; })}
            />
          </div>
        </section>

        <section className="card">
          <h2>6. 樓梯預設參數</h2>
          <div className="grid-2">
            <NumericInput
              label="樓梯磁磚預設損耗"
              value={Number((globalPresets.stair.tileWasteRate * 100).toFixed(1))}
              unitLabel="%"
              onChange={(v) => patch((d) => { d.stair.tileWasteRate = v / 100; })}
            />
            <NumericInput
              label="止滑條預設單支長度"
              value={globalPresets.stair.nosingLengthM}
              unitLabel="m/支"
              onChange={(v) => patch((d) => { d.stair.nosingLengthM = v; })}
            />
          </div>
        </section>

        <section className="card">
          <h2>7. 油漆預設參數（1 加侖基準）</h2>
          <div className="grid-2">
            <NumericInput
              label="水泥漆單道覆蓋"
              value={globalPresets.paint.cement1GalCoverage}
              unitLabel="m²/桶"
              onChange={(v) => patch((d) => { d.paint.cement1GalCoverage = v; })}
            />
            <NumericInput
              label="乳膠漆單道覆蓋"
              value={globalPresets.paint.latex1GalCoverage}
              unitLabel="m²/桶"
              onChange={(v) => patch((d) => { d.paint.latex1GalCoverage = v; })}
            />
            <NumericInput
              label="批土(20kg)覆蓋"
              value={globalPresets.paint.puttyCoverage}
              unitLabel="m²/桶"
              onChange={(v) => patch((d) => { d.paint.puttyCoverage = v; })}
            />
            <NumericInput
              label="預設塗刷道數"
              value={globalPresets.paint.defaultCoats}
              unitLabel="道"
              onChange={(v) => patch((d) => { d.paint.defaultCoats = Math.max(1, Math.round(v)); })}
            />
          </div>
        </section>
      </main>

      <ConfirmDialog
        open={confirmReset}
        title="恢復台灣工地出廠預設"
        message="確定將所有全域預設參數恢復為台灣工地標準值嗎？（不會影響既有案場的歷史紀錄）"
        confirmLabel="恢復出廠預設"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          resetGlobalPresets();
          setConfirmReset(false);
          onToast('已恢復台灣工地出廠預設參數');
        }}
      />
    </>
  );
}
