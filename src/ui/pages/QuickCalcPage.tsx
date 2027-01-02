import { useMemo, useState } from 'react';
import { calculateWorkItem } from '../../domain/calculators';
import { formatNumber } from '../../domain/geometry';
import { createDefaultWorkItemParams, WORK_ITEM_LABELS } from '../../domain/presets';
import type { Room, Unit, WorkItem, WorkItemParams, WorkItemType } from '../../domain/types';
import { useAppState } from '../../state/AppContext';
import { generateId } from '../../storage/repository';
import { LengthInput, NumericInput } from '../components/NumericInput';
import { QuickChips } from '../components/QuickChips';
import { WorkItemParamsForm } from '../sections/WorkItemParamsForm';
import { copyToClipboard } from '../utils/clipboard';

interface QuickCalcPageProps {
  onSavedToProject: (projectId: string) => void;
  onToast: (msg: string) => void;
}

const WORK_TYPES: WorkItemType[] = ['brick', 'plaster', 'tile', 'concrete', 'waterproof', 'paint'];

export function QuickCalcPage({ onSavedToProject, onToast }: QuickCalcPageProps) {
  const { projects, globalPresets, createProject, addRoomToProject } = useAppState();
  const [unit, setUnit] = useState<Unit>(globalPresets.defaultUnit);
  const [workType, setWorkType] = useState<WorkItemType>('brick');
  const [params, setParams] = useState<WorkItemParams>(() =>
    createDefaultWorkItemParams('brick', globalPresets),
  );

  // Quick single-surface inputs
  const [lenM, setLenM] = useState(3.5);
  const [heightOrWidthM, setHeightOrWidthM] = useState(2.8);
  const [wpWallPerimeterM, setWpWallPerimeterM] = useState(8.4);
  const [wpWallHeightM, setWpWallHeightM] = useState(2.6);
  const [hasOpening, setHasOpening] = useState(false);
  const [openW, setOpenW] = useState(0.9);
  const [openH, setOpenH] = useState(2.1);
  const [openCount, setOpenCount] = useState(1);

  // Save-to-project panel
  const [showSavePanel, setShowSavePanel] = useState(false);
  const [targetProjectId, setTargetProjectId] = useState<string>(projects[0]?.id ?? '__new__');
  const [roomName, setRoomName] = useState('現場快算區');
  const [newProjectName, setNewProjectName] = useState('');

  const handleSelectType = (nextType: WorkItemType) => {
    setWorkType(nextType);
    setParams(createDefaultWorkItemParams(nextType, globalPresets));
  };

  const usesFloor =
    params.type === 'concrete' ||
    (params.type === 'plaster' &&
      (params.surfaceTarget === 'floor' || params.surfaceTarget === 'both')) ||
    (params.type === 'tile' &&
      (params.placement === 'floor' || params.placement === 'both')) ||
    (params.type === 'waterproof' && params.includeFloor) ||
    (params.type === 'paint' && params.includeCeiling);

  const usesWall =
    params.type === 'brick' ||
    (params.type === 'plaster' &&
      (params.surfaceTarget === 'wall' || params.surfaceTarget === 'both')) ||
    (params.type === 'tile' &&
      (params.placement === 'wall' || params.placement === 'both')) ||
    (params.type === 'waterproof' && params.includeWall) ||
    (params.type === 'paint' && params.includeWalls);

  const usesBothSurfaces = usesWall && usesFloor;

  const tempRoom = useMemo<Room>(() => {
    const splitWallFloor = params.type === 'waterproof' || usesBothSurfaces;
    return {
      id: 'quick-room',
      name: roomName.trim() || '現場快算區',
      note: '由單筆快算建立',
      walls: usesWall
        ? [
            {
              id: 'qw1',
              name: splitWallFloor ? '快算牆面總周長' : '快算牆面',
              lengthM: splitWallFloor ? wpWallPerimeterM : lenM,
              heightM: splitWallFloor ? wpWallHeightM : heightOrWidthM,
            },
          ]
        : [],
      floors: usesFloor
        ? [{ id: 'qf1', name: '快算地坪', lengthM: lenM, widthM: heightOrWidthM }]
        : [],
      openings:
        hasOpening && usesWall
          ? [
              {
                id: 'qo1',
                type: 'door',
                name: '扣減洞口',
                widthM: openW,
                heightM: openH,
                count: openCount,
                sillHeightM: 0,
                wallId: 'all_walls',
              },
            ]
          : [],
      workItems: [],
    };
  }, [
    params.type,
    usesBothSurfaces,
    roomName,
    usesWall,
    usesFloor,
    lenM,
    heightOrWidthM,
    wpWallPerimeterM,
    wpWallHeightM,
    hasOpening,
    openW,
    openH,
    openCount,
  ]);

  const tempItem = useMemo<WorkItem>(
    () => ({ id: 'quick-wi', type: workType, enabled: true, params }),
    [workType, params],
  );

  const result = useMemo(
    () => calculateWorkItem(tempRoom, tempItem, unit),
    [tempRoom, tempItem, unit],
  );

  const handleCopyResult = async () => {
    const lines = [
      `【泥作單筆快算】${result.title}`,
      `計算式：${result.formulaText}`,
      '---',
      ...result.materials.map(
        (m) =>
          `・${m.name}：${m.unit === 'm³' ? formatNumber(m.displayQty, 1) : formatNumber(m.displayQty, 0)} ${m.unit}（實際 ${formatNumber(m.rawQty, 2)}）`,
      ),
    ];
    const ok = await copyToClipboard(lines.join('\n'));
    onToast(ok ? '已複製快算結果到剪貼簿' : '複製失敗');
  };

  const handleSaveToProject = (e: React.FormEvent) => {
    e.preventDefault();
    const roomToSave: Room = {
      ...structuredClone(tempRoom),
      id: generateId('room'),
      name: roomName.trim() || '現場快算區',
      workItems: [
        {
          id: generateId('wi'),
          type: workType,
          enabled: true,
          params: structuredClone(params),
        },
      ],
    };

    let destProjectId = targetProjectId;
    if (destProjectId === '__new__' || !projects.some((p) => p.id === destProjectId)) {
      const created = createProject(newProjectName.trim() || '現場快算案場', '', '', unit);
      destProjectId = created.id;
    }

    addRoomToProject(destProjectId, roomToSave);
    setShowSavePanel(false);
    onToast(`已存入案場空間「${roomToSave.name}」`);
    onSavedToProject(destProjectId);
  };

  return (
    <>
      <header className="page-header">
        <h1>單筆快算</h1>
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setUnit((u) => (u === 'cm' ? 'm' : 'cm'))}
          >
            單位：{unit}
          </button>
        </div>
      </header>

      <main className="container">
        <section className="card">
          <h2>選擇工項</h2>
          <QuickChips
            ariaLabel="單筆快算工項選擇"
            options={WORK_TYPES.map((t) => ({
              label: WORK_ITEM_LABELS[t],
              value: t,
              active: workType === t,
            }))}
            onSelect={handleSelectType}
          />
        </section>

        <section className="card">
          <h2>快速輸入尺寸（{unit}）</h2>
          {params.type === 'waterproof' || usesBothSurfaces ? (
            <>
              <div className="alert-info">
                牆＋地合算支援分開輸入<strong>地坪長×寬</strong>與<strong>牆面總周長（例如 4 面牆加總）</strong>；若需逐牆扣門窗請至「案場」使用矩形快建。
              </div>
              {usesFloor && (
                <div className="grid-2">
                  <LengthInput label="地坪長" meters={lenM} unit={unit} onChangeMeters={setLenM} />
                  <LengthInput
                    label="地坪寬"
                    meters={heightOrWidthM}
                    unit={unit}
                    onChangeMeters={setHeightOrWidthM}
                  />
                </div>
              )}
              {usesWall && (
                <div className="grid-2">
                  <LengthInput
                    label="牆面總周長"
                    meters={wpWallPerimeterM}
                    unit={unit}
                    onChangeMeters={setWpWallPerimeterM}
                  />
                  <LengthInput
                    label="牆面實高"
                    meters={wpWallHeightM}
                    unit={unit}
                    onChangeMeters={setWpWallHeightM}
                  />
                </div>
              )}
            </>
          ) : (
            <div className="grid-2">
              <LengthInput
                label="長度"
                meters={lenM}
                unit={unit}
                onChangeMeters={setLenM}
              />
              <LengthInput
                label={usesFloor && !usesWall ? '寬度' : '高度'}
                meters={heightOrWidthM}
                unit={unit}
                onChangeMeters={setHeightOrWidthM}
              />
            </div>
          )}

          {usesWall && (
            <>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={hasOpening}
                  onChange={(e) => setHasOpening(e.target.checked)}
                />
                <span>扣除門窗洞口</span>
              </label>
              {hasOpening && (
                <div className="grid-3">
                  <LengthInput label="洞寬" meters={openW} unit={unit} onChangeMeters={setOpenW} />
                  <LengthInput label="洞高" meters={openH} unit={unit} onChangeMeters={setOpenH} />
                  <NumericInput
                    label="數量"
                    value={openCount}
                    unitLabel="處"
                    onChange={(v) => setOpenCount(Math.max(1, Math.round(v || 1)))}
                  />
                </div>
              )}
            </>
          )}
        </section>

        {/* Live Result Card */}
        <section className="card" style={{ borderColor: 'var(--accent)' }}>
          <h2>即時算量結果</h2>
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <div>
              <span className="kpi-primary">{formatNumber(result.netAreaSqm, 2)} m²</span>{' '}
              <span className="muted">({formatNumber(result.netPing, 2)} 坪)</span>
            </div>
            {result.volumeM3 !== undefined && (
              <div className="kpi-primary">{formatNumber(result.volumeM3, 3)} m³</div>
            )}
          </div>

          <div className="formula-box">{result.formulaText}</div>

          {result.warnings.map((w) => (
            <div key={w} className="alert-warn">
              ⚠️ {w}
            </div>
          ))}

          {result.materials.map((m) => (
            <div key={m.aggregationKey + m.name} className="alert-info">
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <strong>{m.name}</strong>
                <span className="kpi-number">
                  {m.unit === 'm³' ? formatNumber(m.displayQty, 1) : formatNumber(m.displayQty, 0)}{' '}
                  {m.unit}
                </span>
              </div>
              <div className="muted">
                實際 {formatNumber(m.rawQty, 2)} {m.unit} ・ {m.formulaNote}
              </div>
            </div>
          ))}

          <div className="grid-2">
            <button type="button" className="btn btn-primary" onClick={() => void handleCopyResult()}>
              複製結果
            </button>
            <button
              type="button"
              className="btn btn-accent"
              onClick={() => setShowSavePanel((v) => !v)}
            >
              存入案場
            </button>
          </div>

          {showSavePanel && (
            <form
              className="card"
              style={{ background: 'var(--surface-alt)', borderWidth: 1 }}
              onSubmit={handleSaveToProject}
            >
              <h3>轉存為案場空間</h3>
              <div className="field">
                <label htmlFor="quick-target-proj">選擇目標案場</label>
                <select
                  id="quick-target-proj"
                  className="select"
                  value={targetProjectId}
                  onChange={(e) => setTargetProjectId(e.target.value)}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.siteDate})
                    </option>
                  ))}
                  <option value="__new__">＋建立新案場並存入</option>
                </select>
              </div>
              {(targetProjectId === '__new__' || projects.length === 0) && (
                <div className="field">
                  <label htmlFor="quick-new-proj">新案場名稱</label>
                  <input
                    id="quick-new-proj"
                    className="input"
                    type="text"
                    placeholder="例如：中和工地現場"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                  />
                </div>
              )}
              <div className="field">
                <label htmlFor="quick-room-name">空間名稱</label>
                <input
                  id="quick-room-name"
                  className="input"
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-block">
                確認存入案場
              </button>
            </form>
          )}
        </section>

        <section className="card">
          <h2>工項參數調整</h2>
          <WorkItemParamsForm
            room={tempRoom}
            unit={unit}
            params={params}
            globalPresets={globalPresets}
            onChange={setParams}
          />
        </section>
      </main>
    </>
  );
}
