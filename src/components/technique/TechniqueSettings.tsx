import { useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import { AlignLeft, ChevronRight } from 'lucide-react';
import type { AppNode } from '../../nodes/types';
import { isTechnique, type TechniqueData } from '../../nodes/technique';
import { NumberControl } from '../../nodes/actionNode/shared/NumberControl';
import { MediaModelPicker } from '../../nodes/MediaModelPicker';
import { deepSeekFlashModel } from '../../nodes/textGeneration';
import { defaultPinnedImageModelIds } from '../image-prompt-node/imagePromptModels';
import { GenerationOptionSelect } from '../image-prompt-node/GenerationOptionSelect';
import { GenerationOptionsPanel } from '../image-prompt-node/GenerationOptionsPanel';
import { settingName } from './model';
import { changeOutputSetting, outputSettings, textStepSettings, type OutputRow } from './outputSettings';
import { rememberTechniqueSettings } from './techniquePreferences';

export function TechniqueSettings({ id, data, disabled }: { id: string; data: TechniqueData; disabled: boolean }) {
  const { getNode, updateNodeData } = useReactFlow<AppNode>();
  const [pinned, setPinned] = useState<string[]>(() => [...defaultPinnedImageModelIds, deepSeekFlashModel]);
  const { groups, shared } = outputSettings(data);
  const textSteps = textStepSettings(data);

  function renderRow(row: OutputRow) {
    const { label, scope, range, choices, labels, value, modelMenu } = row;
    const key = label + '/' + scope;
    const displayLabel = settingName(label);
    const change = (next: string) => {
      if (disabled) return;
      const current = getNode(id);
      if (!current || !isTechnique(current) || current.data.locked) return;
      const graph = changeOutputSetting(current.data, row, next);
      updateNodeData(id, { graph });
      rememberTechniqueSettings(id, { ...current.data, graph }, 'selection');
    };
    if (modelMenu) {
      const model = modelMenu.models.find(item => item.id === value);
      return (
        <div key={key}>
          {scope && <h4>{scope}</h4>}
          <MediaModelPicker
            appearance="inspector"
            label={modelMenu.label === '选择文本模型' ? modelMenu.label : '选择生成模型'}
            menuLabel={modelMenu.label}
            name={model?.name ?? '各自设置'}
            brand={model?.brand}
            models={modelMenu.models}
            selection={{ modelIds: value ? [value] : [], autoSelect: false, multiple: false }}
            singleSelection
            disabled={disabled}
            pinned={pinned}
            onPinnedChange={setPinned}
            onChange={({ modelIds }) => change(modelIds[0])}
          />
        </div>
      );
    }
    if (range) {
      return (
        <div className="generation-ranges tb-setting-range" key={key}>
          <NumberControl
            field={scope ? { ...range, label: range.label + ' · ' + scope } : range}
            value={value === undefined ? range.min : Number(value)}
            mixed={value === undefined}
            change={(v) => change(String(v))}
          />
        </div>
      );
    }
    return (
      <div className="generation-option-row" key={key}>
        <span>{displayLabel}{scope && <small>{scope}</small>}</span>
        <GenerationOptionSelect
          label={scope ? displayLabel + ' · ' + scope : displayLabel}
          value={value ?? ''}
          placeholder="各自设置"
          choices={choices}
          labels={labels}
          disabled={disabled}
          onChange={change}
        />
      </div>
    );
  }

  function renderGroups(items: { id: string; name: string; rows: OutputRow[] }[]) {
    return items.map(({ id, name, rows }) => (
      <fieldset key={id} className="tb-runtime-settings" aria-label={name} disabled={disabled}>
        {items.length > 1 && <h4>{name}</h4>}
        {rows.map(renderRow)}
      </fieldset>
    ));
  }
  const individual = renderGroups(groups);
  const outputs = groups.length > 0 && (
    <GenerationOptionsPanel label="输出设置" className="tb-settings-card tb-fold-card">
      {shared.length ? (
        <>
          <fieldset className="tb-runtime-settings" aria-label="统一设置" disabled={disabled}>
            {shared.map(renderRow)}
          </fieldset>
          <details className="tb-individual-settings">
            <summary>单独设置输出（{groups.length}）<ChevronRight size={14} aria-hidden="true" /></summary>
            {individual}
          </details>
        </>
      ) : individual}
    </GenerationOptionsPanel>
  );
  return (
    <>
      {textSteps.length > 0 && (
        <GenerationOptionsPanel label="文本生成" icon={<AlignLeft size={14} />} className="tb-settings-card tb-fold-card">
          {renderGroups(textSteps)}
        </GenerationOptionsPanel>
      )}
      {outputs}
    </>
  );
}
